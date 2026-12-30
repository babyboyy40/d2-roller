// Seasonal artifact. Since Edge of Fate the artifact is an equipped item (bucket 1506418338) with
// mod sockets grouped in tiers (e.g. 2 + 3 + 2 + 1); each socket's plug set is the perks it can take.
// This picks perks that fit a rolled build, and Equip inserts them like weapon mods (DIM does the same).
// Perk names, text and icons come from the manifest.
import { api } from './bungie.js?v=1798609900';
import { getBig, getLocal, setLocal } from './store.js?v=1798609900';
import { fullText } from './manifest.js?v=1798609900';
import { perkNote } from './artifactneeds.js?v=1798609900';
import { linksOf, ruleNotes, IMPLIES } from './rules.js?v=1798609900';
import { availablePlugs } from './profile.js?v=1798609900';

export const ARTIFACT_BUCKET = 1506418338;

// Reads the artifact equipped on a character from the cached profile + its item definition.
export async function loadArtifact(charId, inv, manifest) {
  const prof = await getBig('profile');
  const eq = prof?.characterEquipment?.data?.[charId]?.items || [];
  const a = eq.find((i) => i.bucketHash === ARTIFACT_BUCKET);
  if (!a) return null;
  let def = getLocal('artifactItemDef', null);
  if (!def || def.hash !== a.itemHash) {
    const d = await api(`/Destiny2/Manifest/DestinyInventoryItemDefinition/${a.itemHash}/`, { auth: false });
    def = {
      hash: a.itemHash, name: d.displayProperties?.name || 'Artifact', icon: d.displayProperties?.icon || '',
      sockets: (d.sockets?.socketEntries || []).map((e) => ({ plugSet: e.reusablePlugSetHash || e.randomizedPlugSetHash || 0, empty: e.singleInitialItemHash || 0 })),
      groups: (d.sockets?.socketCategories || []).map((c) => c.socketIndexes),
    };
    setLocal('artifactItemDef', def);
  }
  const live = prof?.itemComponents?.sockets?.data?.[a.itemInstanceId]?.sockets || [];
  const groups = (def.groups.length ? def.groups : [def.sockets.map((_, i) => i)]).map((idxs) => idxs.map((i) => ({
    index: i,
    current: live[i]?.plugHash || 0,
    enabled: live[i]?.isEnabled !== false,
    // Unlocked choices: the character/profile plug lists; else the socket's full list
    options: ((inv && availablePlugs(inv, charId, def.sockets[i]?.plugSet)) || manifest?.plugSets?.[def.sockets[i]?.plugSet] || [])
      .filter((h) => manifest?.items?.[h]?.name && !/^empty/i.test(manifest.items[h].name)),
  })).filter((sk) => sk.enabled && sk.options.length));
  return { itemId: a.itemInstanceId, hash: def.hash, name: def.name, icon: def.icon, groups: groups.filter((g) => g.length), charId };
}

const lc = (s) => String(s || '').toLowerCase();
const STUN = ['', 'barrier', 'overload', 'unstoppable'];

// ---------- What works in this build ----------
// live = what the build can do (rollBuild's b.live). art = the artifact's name: the same perk name can
// be a different perk on another artifact. at = { gm, party, reach }.
const gunOk = (g, ws) => ws.some((w) => (!g.type || (w.types || [w.type]).some((t) => g.type.includes(t))) && (!g.el || g.el.includes(w.el)) && !(g.legendary && w.exotic));
function linkOk(l, live) {
  const c = live.ctx, n = l.needs || {};
  if (n.gun && c.weapons && !gunOk(n.gun, c.weapons)) return false;
  if (l.ability && !l.ability.some((e) => [c.gren, c.mel, c.superEl].includes(e))) return false;
  if (l.focus && live.focus && !live.focus.includes(l.focus)) return false;
  return true;
}
const forSuper = (l, el) => (l.needs?.wepel?.includes('$super') ? { ...l, needs: { ...l.needs, wepel: [el || 'none'] } } : l);
// The perk's links that happen, as graph edges ({ req, to })
function liveLinks(note, live, reach) {
  const ctx = { ...live.ctx, names: new Set(live.ctx.names || []) };
  const ls = note.links.filter((l) => linkOk(l, live)).map((l) => forSuper(l, ctx.superEl));
  return linksOf({ links: ls }, ctx).filter((x) => x.req.every((p) => p.some((n) => reach.has(n))));
}
// Things a roll can't promise. '' = fine, else what the player would have to bring.
const ONLY = {
  champion: (live, at) => (at.gm ? '' : 'you fight Champions'),
  solo: (live, at) => (at.party === 'solo' ? '' : 'you play alone'),
  team: (live, at) => (at.party === 'team' ? '' : 'you play with a fireteam'),
  shield: () => 'the enemies have elemental shields',
  finisher: (live) => (live.finisher ? '' : 'you use finishers a lot'),
};
// { ok, links, if }: `if` is set when only the player's situation is missing
export function readPerk(name, artifact, live, at = {}) {
  const note = perkNote(name, artifact);
  if (!note) return { ok: false, links: [], unknown: true };
  if (note.off) return { ok: false, links: [], off: note.off };
  const reach = at.reach || new Set(live.reach);
  if (note.spend && live.charge === 'hold') return { ok: false, links: [], spend: true };
  const links = liveLinks(note, live, reach);
  if (!links.length) return { ok: false, links };
  const miss = note.only ? ONLY[note.only](live, at) : note.links.some((l) => l.finisher) ? ONLY.finisher(live) : '';
  return miss ? { ok: false, links, if: miss } : { ok: true, links, note };
}
// Short tag under a perk that only works some of the time
const TAG = { champion: 'only vs Champions', solo: 'only when alone', team: 'only in a fireteam', shield: 'only vs shields', finisher: 'only with finishers' };
export const perkWorks = (name, live, artifact, at) => readPerk(name, artifact, live, at).ok;

// Everything that follows once the picked perks are on: a perk that makes you radiant sets off one that needs it.
function grow(live, picked) {
  const reach = new Set(live.reach);
  const ctx = { ...live.ctx, names: new Set(live.ctx.names || []) };
  const rules = [...ruleNotes().flatMap((n) => linksOf(n, ctx)),
    ...Object.entries(IMPLIES).flatMap(([a, gives]) => linksOf({ links: [{ when: a, gives }] }, ctx))];
  const edges = [...picked.flatMap((p) => p.links), ...rules];
  for (let more = true; more;) { more = false; for (const e of edges) if (!reach.has(e.to) && e.req.every((p) => p.some((n) => reach.has(n)))) { reach.add(e.to); more = true; } }
  return reach;
}

// Which socket each perk goes in, or null if they can't all fit. A perk already in a socket it fits stays there.
function seat(perks, sockets) {
  const at = new Map(); // socket -> perk
  const fits = (h) => sockets.filter((sk) => sk.options.includes(h)).sort((a, b) => Number(b.current === h) - Number(a.current === h));
  const put = (h, seen) => {
    for (const sk of fits(h)) {
      if (seen.has(sk)) continue; seen.add(sk);
      if (!at.has(sk) || put(at.get(sk), seen)) { at.set(sk, h); return true; }
    }
    return false;
  };
  for (const h of [...perks].sort((a, b) => Number(sockets.some((sk) => sk.current === b)) - Number(sockets.some((sk) => sk.current === a)))) if (!put(h, new Set())) return null;
  return at;
}

const WORD = { ionic: 'Ionic Traces', frostArmor: 'Frost Armor', ignition: 'ignitions', armorCharge: 'Armor Charge', bolt: 'Bolt Charge', orb: 'orbs', invis: 'Invisibility', breach: 'Void Breaches', shard: 'Stasis Shards', crystal: 'Stasis crystals', woven: 'Woven Mail', threadling: 'Threadlings', tangle: 'Tangles', firesprite: 'Firesprites', transcend: 'Transcendence' };
const PLAIN = new Set(['always', 'weapon', 'grenade', 'melee', 'classAb', 'super', 'finisher', 'none']);

export function pickArtifactPerks(art, manifest, ctx) {
  if (!art) return null;
  // A build saved before the roller kept `live`: only its guns are known, so only gun perks can be judged
  const live = ctx.live || { reach: ['always', 'weapon'], ctx: { el: ctx.element, superEl: ctx.element === 'prismatic' ? null : ctx.element, gren: 'none', mel: 'none', sup: 'none', names: [],
    weapons: ctx.weapons.map((w) => ({ el: w.element, type: w.typeName, ammo: w.ammo, exotic: w.exotic })) } };
  const at = { gm: Boolean(ctx.gm), party: ctx.party || (ctx.gm ? 'team' : null) };
  const champs = ctx.gm ? (ctx.gm.champions?.length ? ctx.gm.champions : STUN.slice(1)) : [];
  const base = new Set(live.reach), wants = new Set(live.wants || []);
  const sockets = art.groups.flatMap((g, ti) => g.map((sk) => ({ ...sk, ti })));
  // Only what this artifact's own sockets take. Never "Reset Artifact" (it refunds every point).
  const pool = [...new Set(sockets.flatMap((sk) => sk.options))].map((h) => ({ h, name: manifest.items[h]?.name || '' })).filter((p) => p.name && !/reset|^empty/i.test(p.name));
  const listed = (n) => (ctx.forcePerks || []).some((x) => lc(x) === lc(n));

  const picked = [];
  const canAdd = (p) => seat([...picked.map((x) => x.h), p.h], sockets);
  // A posted build's own list goes in as posted. The simulator's list was made for its own guns, so it still has to work here.
  if (ctx.forceAll) for (const p of pool) if (listed(p.name) && canAdd(p)) { const r = readPerk(p.name, art.name, live, at); picked.push({ ...p, links: r.links, s: 20, why: [ctx.forceWhy] }); }
  const score = (p, r, reach) => {
    let s = r.note.rate + (sockets.some((sk) => sk.current === p.h) ? 0.3 : 0); const why = [];
    if (listed(p.name)) { s += 10; why.push(ctx.forceWhy || 'the simulator\'s artifact pick for this solo dungeon build'); }
    // Set off by the build's own keywords, or by a perk already picked
    const trig = [...new Set(r.links.flatMap((l) => l.req.flat()))].filter((n) => !PLAIN.has(n) && reach.has(n));
    if (trig.length) {
      s += 1.5;
      const own = trig.filter((n) => base.has(n)), src = own.length ? null : picked.find((x) => x.links.some((l) => trig.includes(l.to)));
      why.push(src ? `${src.name} sets it off` : `your build has ${(own.length ? own : trig).slice(0, 2).map((n) => WORD[n] || n).join(' and ')}`);
    }
    const guns = [...new Set((r.note.links.flatMap((l) => [...(l.needs?.wep || []), ...(l.needs?.gun?.type || [])])))].filter((t) => (live.ctx.weapons || []).some((w) => (w.types || [w.type]).includes(t)));
    if (guns.length) { s += 1; why.push(`you have ${/^[AEIOU]/.test(guns[0]) ? 'an' : 'a'} ${guns[0]}`); }
    // Gives something the rest of the build runs on, more so if nothing else makes it
    const feeds = [...new Set(r.links.map((l) => l.to))].filter((n) => wants.has(n));
    s += feeds.reduce((a, n) => a + (reach.has(n) ? 0.5 : 1.5), 0);
    const fresh = feeds.filter((n) => !base.has(n));
    if (fresh.length) why.push(`adds ${WORD[fresh[0]] || manifestWord(fresh[0])}`);
    if (r.note.stun && champs.includes(r.note.stun) && !(ctx.covered || {})[r.note.stun]) { s += 5; why.push(`stuns ${r.note.stun} Champions`); }
    if (r.note.only === 'champion') { s += 1; why.push('Champions are up'); }
    if (r.note.only === 'solo') why.push('you are alone');
    if (!why.length) why.push('works with this build');
    return { s, why };
  };
  // One at a time, best first, because each pick can set off the next
  while (picked.length < sockets.length) {
    const reach = grow(live, picked);
    const next = pool.filter((p) => !picked.some((x) => x.h === p.h)).map((p) => {
      const r = readPerk(p.name, art.name, live, { ...at, reach });
      return r.ok ? { ...p, links: r.links, ...score(p, r, reach) } : null;
    }).filter(Boolean).sort((a, b) => b.s - a.s).find(canAdd);
    if (!next) break;
    picked.push(next);
  }

  // Every slot gets filled: the game opens a tier only once enough of the one before it is picked, and an
  // empty slot gives nothing. Next best is a perk that works some of the time, then one that only fills the slot.
  const reach = grow(live, picked);
  const rest = pool.filter((p) => !picked.some((x) => x.h === p.h)).map((p) => {
    const r = readPerk(p.name, art.name, live, { ...at, reach }), note = perkNote(p.name, art.name);
    const s = (r.off ? -1 : note?.rate || 0) + (listed(p.name) ? 10 : 0) + (sockets.some((sk) => sk.current === p.h) ? 0.3 : 0);
    if (!r.if) return { ...p, links: [], s, filler: true, tag: 'filler', why: ['nothing here for this build, but filling the slot keeps the later tiers open'] };
    return { ...p, links: [], s: s + 100, tag: note.only ? TAG[note.only] : TAG.finisher, why: [`helps if ${r.if}`] };
  }).sort((a, b) => b.s - a.s);
  for (const p of rest) if (picked.length < sockets.length && canAdd(p)) picked.push(p);

  const seats = seat(picked.map((p) => p.h), sockets) || new Map();
  const slots = sockets.map((sk) => {
    const p = picked.find((x) => x.h === seats.get(sk));
    if (!p) return { tier: sk.ti, socket: sk.index, empty: true };
    return { hash: p.h, name: p.name, icon: manifest.items[p.h].icon, tier: sk.ti, socket: sk.index, changed: sk.current !== p.h, text: fullText(manifest, p.h), why: p.why.slice(0, 3), tag: p.tag || '', filler: Boolean(p.filler), score: +p.s.toFixed(1) };
  });
  const perks = slots.filter((x) => !x.empty), empty = slots.filter((x) => x.empty);
  const mod = (index, hash, name) => ({ itemId: art.itemId, piece: art.name, index, hash, name });
  return {
    name: art.name, icon: art.icon, itemId: art.itemId, points: perks.length,
    perks, empty,
    tiers: art.groups.map((g, i) => `Tier ${i + 1}`),
    // Lowest tier first, so the tier before is always in place when the next one goes in
    mods: perks.filter((p) => p.changed).map((p) => mod(p.socket, p.hash, p.name)),
  };
}
const manifestWord = (n) => ({ grenadeEn: 'grenade energy', meleeEn: 'melee energy', classEn: 'class ability energy', superEn: 'Super energy', abilityEn: 'ability energy', heal: 'healing' })[n] || n;
