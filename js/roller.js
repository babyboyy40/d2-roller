// Build Roller: picks an exotic armor piece, then a subclass, aspects,
// fragments, abilities, 3 weapons and armor mods that line up with it.
//
// How synergy is scored: every exotic, aspect, fragment, ability and weapon
// perk has description text in Bungie's database. We look for shared
// keywords (Scorch, Jolt, Volatile, Sever, Freeze, grenade, melee, ...).
// The exotic sets the "theme"; everything else is scored by how many theme
// keywords its text shares. Picks are weighted-random among the top options
// so rerolls give different but still coherent builds.

import { fullText } from './manifest.js';
import { BUCKETS, WEAPON_BUCKETS, ARMOR_BUCKETS, DAMAGE, SLOT_NAMES } from './profile.js';

export const ELEMENT_WORDS = {
  solar: ['solar', 'scorch', 'ignit', 'radiant', 'restoration', ' cure', 'sunspot', 'firesprite'],
  arc: ['arc ', 'jolt', 'blind', 'amplified', 'ionic trace', 'bolt charge'],
  void: ['void', 'volatile', 'weaken', 'suppress', 'devour', 'invisib', 'overshield'],
  stasis: ['stasis', 'slow', 'freez', 'shatter', 'crystal', 'frost armor'],
  strand: ['strand', 'sever', 'suspend', 'unravel', 'threadling', 'tangle', 'woven mail'],
};
const PRISMATIC_WORDS = ['prismatic', 'transcendence', 'light and darkness'];
const ABILITY_WORDS = [
  'grenade', 'melee', 'class ability', 'super', 'rift', 'barricade', 'dodge',
  'finisher', 'orb of power', 'orbs of power', 'armor charge', 'healing', 'precision',
  'rapid', 'reload', 'ability energy',
];
const ALL_WORDS = [...Object.values(ELEMENT_WORDS).flat(), ...PRISMATIC_WORDS, ...ABILITY_WORDS];
const ELEMENT_LABEL = { solar: 'Solar', arc: 'Arc', void: 'Void', stasis: 'Stasis', strand: 'Strand', prismatic: 'Prismatic' };

const lc = (s) => ` ${(s || '').toLowerCase()} `;

function wordsIn(text, words) {
  const t = lc(text);
  return words.filter((w) => t.includes(w));
}

function pickWeighted(list, scoreOf, topN = 4) {
  const scored = list.map((x) => ({ x, s: scoreOf(x) })).sort((a, b) => b.s - a.s);
  if (!scored.length) return null;
  const pool = scored.slice(0, topN);
  const weights = pool.map((p) => Math.pow(Math.max(p.s, 0) + 0.5, 2));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i].x;
  }
  return pool[0].x;
}

function pickTopDistinct(list, scoreOf, count, topN) {
  const chosen = [];
  let remaining = [...list];
  for (let i = 0; i < count && remaining.length; i++) {
    const pick = pickWeighted(remaining, scoreOf, topN);
    chosen.push(pick);
    remaining = remaining.filter((x) => x !== pick);
  }
  return chosen;
}

// Text of the perks actually on an item right now (exotic perk, weapon traits...)
function itemPerkText(item, manifest) {
  const parts = [fullText(manifest, item.hash)];
  for (const s of item.sockets) {
    const d = manifest.items[s.plug];
    if (!d || !s.enabled) continue;
    if (/shader|ornament|tracker|memento|masterwork/i.test(d.typeName + ' ' + (d.pc || ''))) continue;
    parts.push(fullText(manifest, s.plug));
  }
  return parts.join(' ');
}

function perkNamesMatching(item, manifest, words) {
  const names = [];
  for (const s of item.sockets) {
    const d = manifest.items[s.plug];
    if (!d || !d.name || !s.enabled) continue;
    if (/shader|ornament|tracker|memento|masterwork|intrinsic/i.test(d.typeName + ' ' + (d.pc || ''))) continue;
    const hits = wordsIn(fullText(manifest, s.plug), words);
    if (hits.length) names.push(d.name);
  }
  return [...new Set(names)];
}

function subclassElement(def) {
  if (/prismatic/i.test(def.name) || /prism/i.test(def.pc || '')) return 'prismatic';
  return DAMAGE[def.hud] || DAMAGE[def.dmg] || null;
}

// Group a subclass's sockets by what they hold (aspects, fragments, super...).
export function subclassSockets(subclass, manifest) {
  const groups = {};
  for (const [idx, plugs] of Object.entries(subclass.reusable)) {
    const usable = plugs.filter((p) => p.canInsert !== false && p.enabled !== false)
      .map((p) => manifest.items[p.plugItemHash]).filter(Boolean);
    const kinds = usable.map((d) => {
      const m = (d.pc || '').match(/\.(aspects|fragments|supers|grenades|melee|class_abilities|movement)$/);
      return m ? m[1] : null;
    }).filter(Boolean);
    if (!kinds.length) continue;
    const kind = kinds.sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0];
    if (!groups[kind]) groups[kind] = { indexes: [], options: new Map() };
    groups[kind].indexes.push(Number(idx));
    for (const d of usable) {
      if (d.name && !/^empty/i.test(d.name) && (d.pc || '').endsWith(kind)) groups[kind].options.set(d.hash, d);
    }
  }
  for (const g of Object.values(groups)) {
    g.indexes.sort((a, b) => a - b);
    g.options = [...g.options.values()];
  }
  return groups;
}

function armorModSockets(item, manifest) {
  const out = [];
  (item.def.sockets || []).forEach((s, idx) => {
    if (!s.plugSet) return;
    const mods = (manifest.plugSets[s.plugSet] || []).map((h) => manifest.items[h])
      .filter((d) => d && d.type === 19 && (d.pc || '').startsWith('enhancements.v2_') && d.name && !/^empty/i.test(d.name));
    if (mods.length) out.push({ index: idx, mods });
  });
  return out;
}

const canUse = (item, charId) => !item.equipped || item.owner === charId;

/**
 * Roll a build.
 * inv: { characters, items }  charId: target character
 * locks: { exotic, subclass, kinetic, energy, power } booleans
 * previous: last build (used for locked slots)
 * score: wishlist scorer
 */
export function rollBuild({ inv, manifest, charId, locks = {}, previous = null, score }) {
  const char = inv.characters.find((c) => c.id === charId);
  if (!char) throw new Error('Character not found');
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const keep = (key) => locks[key] && previous && previous.charId === charId;

  // ---- 1. Exotic armor anchor
  let exotic = keep('exotic') ? byId.get(previous.exoticId) : null;
  if (!exotic) {
    const exotics = inv.items.filter((i) => i.def.type === 2 && i.exotic && i.classType === char.classType && canUse(i, charId));
    if (!exotics.length) throw new Error(`No exotic armor found for your ${char.className}.`);
    // Dedupe by name so a duplicate exotic doesn't double its chances
    const byName = new Map();
    for (const e of exotics) if (!byName.has(e.name) || e.gearTier > byName.get(e.name).gearTier) byName.set(e.name, e);
    const list = [...byName.values()];
    exotic = list[Math.floor(Math.random() * list.length)];
  }
  const exoticText = itemPerkText(exotic, manifest);
  const theme = wordsIn(exoticText, ALL_WORDS);

  // ---- 2. Subclass
  const subclasses = inv.items.filter((i) => i.def.type === 16 && i.owner === charId)
    .map((s) => ({ item: s, element: subclassElement(s.def) })).filter((s) => s.element);
  let sub = keep('subclass') ? subclasses.find((s) => s.item.id === previous.subclass?.id) : null;
  if (!sub) {
    const scoreEl = (el) => el === 'prismatic'
      ? wordsIn(exoticText, PRISMATIC_WORDS).length * 3 + 0.6
      : wordsIn(exoticText, ELEMENT_WORDS[el]).length * 2;
    sub = pickWeighted(subclasses, (s) => scoreEl(s.element), 2);
    if (!sub) throw new Error('No subclasses found on this character.');
  }
  const element = sub.element;
  const elementWords = element === 'prismatic'
    ? [...PRISMATIC_WORDS, ...Object.values(ELEMENT_WORDS).flat()]
    : ELEMENT_WORDS[element];
  const themeWords = [...new Set([...theme, ...elementWords])];
  const textScore = (text) => {
    let s = 0;
    for (const w of wordsIn(text, themeWords)) s += theme.includes(w) ? 2 : 1;
    return s;
  };

  let subclassPlan;
  if (keep('subclass') && previous.subclass) {
    subclassPlan = previous.subclass;
  } else {
    const groups = subclassSockets(sub.item, manifest);
    const plan = { id: sub.item.id, name: sub.item.name, element, abilities: [], aspects: [], fragments: [], groups: {} };
    for (const [kind, g] of Object.entries(groups)) {
      plan.groups[kind] = g.indexes;
      if (kind === 'aspects') {
        const picks = pickTopDistinct(g.options, (d) => textScore(fullText(manifest, d.hash)), g.indexes.length, 5);
        plan.aspects = picks.map((d) => ({ hash: d.hash, name: d.name, cap: d.cap || 0 }));
      } else if (kind !== 'fragments') {
        const idx = g.indexes[0];
        const current = sub.item.sockets[idx]?.plug;
        const best = pickWeighted(g.options, (d) => textScore(fullText(manifest, d.hash)) + (d.hash === current ? 0.5 : 0), 3);
        if (best) plan.abilities.push({ kind, index: idx, hash: best.hash, name: best.name });
      }
    }
    const frag = groups.fragments;
    if (frag) {
      const capacity = Math.min(plan.aspects.reduce((a, b) => a + b.cap, 0) || frag.indexes.length, frag.indexes.length);
      const picks = pickTopDistinct(frag.options, (d) => textScore(fullText(manifest, d.hash)), capacity, 7);
      plan.fragments = picks.map((d) => ({ hash: d.hash, name: d.name }));
      plan.fragmentCapacity = capacity;
      plan.emptyFragment = sub.item.def.sockets?.[frag.indexes[0]]?.initial || 0;
    }
    subclassPlan = plan;
  }

  // ---- 3. Weapons (one per slot, max one exotic)
  const weapons = {};
  const reasons = {};
  let exoticWeaponTaken = false;
  const weaponScore = (w) => {
    let s = textScore(itemPerkText(w, manifest)) * 1.2;
    const el = DAMAGE[w.damage];
    if (element === 'prismatic') { if (el && el !== 'kinetic') s += 1.5; }
    else if (el === element) s += 3;
    const wl = score ? score(w) : { score: 0 };
    s += wl.score * 2 + w.gearTier * 0.3 + (w.masterwork ? 0.3 : 0) + (w.crafted ? 0.4 : 0);
    return s;
  };
  const slotKeys = ['kinetic', 'energy', 'power'];
  // Locked slots first so the exotic-weapon limit respects them
  for (const key of slotKeys) {
    if (keep(key) && previous.weapons?.[key]) {
      const w = byId.get(previous.weapons[key]);
      if (w) { weapons[key] = w; if (w.exotic) exoticWeaponTaken = true; }
    }
  }
  for (const key of slotKeys.sort(() => Math.random() - 0.5)) {
    if (weapons[key]) continue;
    const pool = inv.items.filter((i) => i.def.type === 3 && i.bucket === BUCKETS[key] && canUse(i, charId) && !(exoticWeaponTaken && i.exotic));
    const w = pickWeighted(pool, weaponScore, 5);
    if (w) { weapons[key] = w; if (w.exotic) exoticWeaponTaken = true; }
  }
  for (const [key, w] of Object.entries(weapons)) {
    const matched = perkNamesMatching(w, manifest, themeWords);
    const wl = score ? score(w) : null;
    const bits = [];
    if (DAMAGE[w.damage] === element) bits.push(`${ELEMENT_LABEL[element]} damage`);
    if (matched.length) bits.push(matched.join(', '));
    if (wl?.score >= 0.75) bits.push('god roll');
    reasons[key] = bits.join(' · ');
  }

  // ---- 4. Armor: exotic + current legendary pieces (swap any other exotic out)
  const armor = {};
  for (const b of ARMOR_BUCKETS) {
    if (b === exotic.bucket) { armor[b] = exotic; continue; }
    let piece = inv.items.find((i) => i.owner === charId && i.equipped && i.bucket === b);
    if (!piece || piece.exotic) {
      const options = inv.items.filter((i) => i.def.type === 2 && i.bucket === b && !i.exotic && i.classType === char.classType && canUse(i, charId))
        .sort((a, c) => (c.gearTier - a.gearTier) || (c.power - a.power));
      piece = options[0] || piece;
    }
    if (piece) armor[b] = piece;
  }

  // ---- 5. Armor mods that fit the weapons and element
  const weaponTypes = Object.values(weapons).map((w) => w.def.typeName).filter(Boolean);
  const elementName = ELEMENT_LABEL[element];
  const modScore = (d) => {
    let s = 0;
    if (weaponTypes.some((t) => d.name.includes(t))) s += 3;
    if (element !== 'prismatic' && d.name.includes(elementName)) s += 2;
    if (/harmonic/i.test(d.name)) s += 1.5;
    s += Math.min(textScore(fullText(manifest, d.hash)), 3) * 0.5;
    return s;
  };
  const mods = [];
  for (const piece of Object.values(armor)) {
    const slots = armorModSockets(piece, manifest);
    if (!slots.length) continue;
    const targetCost = slots.reduce((a, s) => a + (manifest.items[piece.sockets[s.index]?.plug]?.cost || 0), 0);
    const cap = piece.energy?.energyCapacity;
    let budget = cap ? cap - Math.max(0, (piece.energy.energyUsed || 0) - targetCost) : 99;
    const used = new Set();
    for (const slot of slots) {
      const ranked = slot.mods.filter((d) => !used.has(d.name) && (d.cost || 0) <= budget)
        .map((d) => ({ d, s: modScore(d) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s);
      if (!ranked.length) continue;
      const pick = ranked[0].d;
      used.add(pick.name);
      budget -= pick.cost || 0;
      if (piece.sockets[slot.index]?.plug !== pick.hash) {
        mods.push({ itemId: piece.id, piece: SLOT_NAMES[piece.bucket], index: slot.index, hash: pick.hash, name: pick.name });
      }
    }
  }

  const exoticBlurb = (exoticText.trim().split(/(?<=\.)\s/)[0] || '').slice(0, 220);

  return {
    charId,
    createdAt: Date.now(),
    element,
    elementLabel: ELEMENT_LABEL[element],
    theme: [...new Set(theme)],
    exoticId: exotic.id,
    exoticName: exotic.name,
    exoticSlot: SLOT_NAMES[exotic.bucket],
    exoticBlurb,
    subclass: subclassPlan,
    weapons: Object.fromEntries(Object.entries(weapons).map(([k, w]) => [k, w.id])),
    weaponReasons: reasons,
    armor: Object.fromEntries(Object.entries(armor).map(([b, a]) => [b, a.id])),
    mods,
  };
}

export { WEAPON_BUCKETS };
