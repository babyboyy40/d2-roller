// Applies a rolled build to a character: moves items over, equips them,
// sets subclass aspects/fragments/abilities, then armor mods.
// Works only while you're in orbit or a social space (Bungie rule).

import { transferItem, equipItems, insertPlugFree } from './bungie.js?v=1798431830';
import { BUCKETS } from './profile.js?v=1798431830';

const MAX_UNEQUIPPED_PER_BUCKET = 9;

export async function applyBuild(build, inv, log) {
  const charId = build.charId;
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const wanted = [
    ...Object.values(build.weapons),
    ...Object.values(build.armor),
  ].map((id) => byId.get(id)).filter(Boolean);
  const wantedIds = new Set(wanted.map((i) => i.id));
  const problems = [];

  // 1. Move items to the character
  for (const item of wanted) {
    if (item.owner === charId) continue;
    if (item.equipped) { problems.push(`${item.name} is equipped on another character`); continue; }
    try {
      // Make room if this slot is full on the target character
      const inBucket = inv.items.filter((i) => i.owner === charId && !i.equipped && i.bucket === item.bucket);
      if (inBucket.length >= MAX_UNEQUIPPED_PER_BUCKET) {
        const evict = inBucket.find((i) => !wantedIds.has(i.id));
        if (evict) {
          log(`Making room: ${evict.name} → vault`);
          await transferItem(evict, true, charId);
          evict.owner = 'vault';
        }
      }
      if (item.owner !== 'vault') {
        log(`${item.name} → vault`);
        await transferItem(item, true, item.owner);
        item.owner = 'vault';
      }
      log(`${item.name} → character`);
      await transferItem(item, false, charId);
      item.owner = charId;
    } catch (e) {
      problems.push(`Move ${item.name}: ${e.message}`);
    }
  }

  // 2. Equip (legendaries first, exotics last so swaps don't collide)
  const subclass = byId.get(build.subclass?.id);
  const order = [...wanted.filter((i) => !i.exotic), ...wanted.filter((i) => i.exotic)]
    .filter((i) => i.owner === charId);
  const ids = order.map((i) => i.id);
  if (subclass) ids.unshift(subclass.id);
  log('Equipping gear...');
  try {
    const res = await equipItems(ids, charId);
    for (const r of res?.equipResults || []) {
      if (r.equipStatus !== 1) {
        const it = byId.get(r.itemInstanceId);
        problems.push(`Equip ${it ? it.name : r.itemInstanceId} failed (code ${r.equipStatus})`);
      }
    }
  } catch (e) {
    problems.push('Equip: ' + e.message);
    // If equipping failed outright (e.g. in an activity), stop here
    return problems;
  }

  // 3. Subclass setup
  if (subclass && build.subclass) {
    await applySubclass(subclass, build.subclass, charId, log, problems);
  }

  // 4. Armor mods, then weapon mods. Bungie checks armor energy at each insert while the
  // old mods are still in, so a swap can fail until a cheaper one goes in first: retry failures.
  let pending = [...(build.mods || []), ...(build.weaponMods || []), ...(build.artifact?.mods || []).filter((m) => !/reset/i.test(m.name))];
  for (let pass = 0; pass < 3 && pending.length; pass++) {
    const failed = [];
    for (const m of pending) {
      if (pass === 0) log(m.clear ? `Clearing a slot on ${m.piece}` : `Mod: ${m.name} on ${m.piece}`);
      try {
        await insertPlugFree(m.itemId, charId, m.index, m.hash);
      } catch (e) {
        failed.push({ ...m, err: e.message });
      }
    }
    if (failed.length && pass < 2) log(`Retrying ${failed.length} mod${failed.length > 1 ? 's' : ''}...`);
    pending = failed;
  }
  for (const m of pending) problems.push(m.clear ? `Couldn't clear a slot on ${m.piece}, so its old perk stays on: ${m.err}` : `Mod ${m.name} on ${m.piece}: ${m.err}`);

  // 5. Check. Profile reads lag behind for up to a minute, so instead of reading, ask Bungie to
  // insert every planned plug again: "socket already has plug" is Bungie confirming it's on.
  // Anything that was somehow missing gets put on right here.
  const expected = [
    ...(subclass ? subclassTargets(subclass, build.subclass) : []),
    ...(build.mods || []).map((m) => ({ itemId: m.itemId, index: m.index, hash: m.hash, label: `${m.name} on ${m.piece}` })),
    ...(build.weaponMods || []).map((m) => ({ itemId: m.itemId, index: m.index, hash: m.hash, label: `${m.name} on ${m.piece}` })),
    ...(build.artifact?.mods || []).filter((m) => !m.clear && !/reset/i.test(m.name)).map((m) => ({ itemId: m.itemId, index: m.index, hash: m.hash, label: `${m.name} on ${m.piece}` })),
  ];
  if (expected.length) {
    log(`Checking ${expected.length} plugs with Bungie...`);
    let confirmed = 0, fixed = 0;
    const missing = [];
    for (const x of expected) {
      if (x.reportOnly) { missing.push(x.label); continue; }
      try {
        await insertPlugFree(x.itemId, charId, x.index, x.hash);
        fixed++; // it wasn't on; it is now
      } catch (e) {
        if (/AlreadyHasPlug/i.test(e.message)) confirmed++;
        else missing.push(`${x.label}: ${e.message}`);
      }
    }
    log(`Check: ${confirmed + fixed}/${expected.length} confirmed on your character${fixed ? ` (${fixed} put on during the check)` : ''}.`);
    for (const m of missing) problems.push(`Not on after check: ${m}`);
  }

  return problems;
}

// Every subclass plug the plan wants, with the socket it ended up in.
function subclassTargets(subclass, plan) {
  const out = [];
  for (const a of plan.abilities || []) out.push({ itemId: subclass.id, index: a.index, hash: a.hash, label: a.name });
  const groups = plan.groups || {};
  for (const [key, list] of [['aspects', plan.aspects || []], ['fragments', plan.fragments || []]]) {
    const idx = groups[key] || [];
    const want = list.map((x) => x.hash);
    const names = new Map(list.map((x) => [x.hash, x.name]));
    for (const i of idx) {
      const h = subclass.sockets[i]?.plug;
      if (want.includes(h)) { out.push({ itemId: subclass.id, index: i, hash: h, label: names.get(h) }); want.splice(want.indexOf(h), 1); }
    }
    for (const h of want) out.push({ reportOnly: true, label: `${names.get(h)} isn't slotted` });
  }
  return out;
}

async function plug(subclass, charId, index, hash, label, log, problems) {
  if (subclass.sockets[index]?.plug === hash) return;
  log(label);
  try {
    await insertPlugFree(subclass.id, charId, index, hash);
    subclass.sockets[index] = { plug: hash, enabled: true };
  } catch (e) {
    problems.push(`${label}: ${e.message}`);
  }
}

// Same idea as DIM: keep anything already in place, fill the gaps, and empty
// extra fragment slots so lower-capacity aspects don't get rejected.
function assign(indexes, wantedHashes, current) {
  const result = new Map();
  const left = [...wantedHashes];
  for (const idx of indexes) {
    const at = left.indexOf(current[idx]?.plug);
    if (at !== -1) { result.set(idx, current[idx].plug); left.splice(at, 1); }
  }
  for (const idx of indexes) {
    if (result.has(idx)) continue;
    if (left.length) result.set(idx, left.shift());
  }
  return result;
}

async function applySubclass(subclass, plan, charId, log, problems) {
  const groups = plan.groups || {};

  // Abilities (super, grenade, melee, class ability, jump)
  for (const a of plan.abilities || []) {
    await plug(subclass, charId, a.index, a.hash, `${a.kind}: ${a.name}`, log, problems);
  }

  const fragIdx = groups.fragments || [];
  const capacity = plan.fragmentCapacity ?? fragIdx.length;
  const fragAssign = assign(fragIdx.slice(0, capacity), plan.fragments.map((f) => f.hash), subclass.sockets);
  const fragName = new Map(plan.fragments.map((f) => [f.hash, f.name]));

  // Empty fragment sockets we won't use (beyond capacity or unneeded)
  if (plan.emptyFragment) {
    for (const idx of fragIdx) {
      if (fragAssign.has(idx)) continue; // will be overwritten directly
      if (subclass.sockets[idx]?.plug && subclass.sockets[idx].plug !== plan.emptyFragment) {
        await plug(subclass, charId, idx, plan.emptyFragment, 'Clearing a fragment slot', log, problems);
      }
    }
  }

  // Aspects
  const aspIdx = groups.aspects || [];
  const aspAssign = assign(aspIdx, plan.aspects.map((a) => a.hash), subclass.sockets);
  const aspName = new Map(plan.aspects.map((a) => [a.hash, a.name]));
  for (const [idx, hash] of aspAssign) {
    await plug(subclass, charId, idx, hash, `Aspect: ${aspName.get(hash)}`, log, problems);
  }

  // Fragments
  for (const [idx, hash] of fragAssign) {
    await plug(subclass, charId, idx, hash, `Fragment: ${fragName.get(hash)}`, log, problems);
  }
}

export { BUCKETS };
