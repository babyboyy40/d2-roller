// Solid Builds: the list of real Warlock builds that people posted, from your Google Sheet.
// You download the sheet's "Warlock builds" tab as a CSV and load it once. It stays on this device
// (IndexedDB) and is never part of the public site.

import { getBig, setBig } from './store.js?v=1798435601';
import { subclassSockets, armorModSockets, subclassElement, canUse, ELEMENT_LABEL } from './roller.js?v=1798435601';
import { fullText } from './manifest.js?v=1798435601';
import { ARMOR_BUCKETS, SLOT_NAMES, BUCKETS } from './profile.js?v=1798435601';

const KEY = 'solidBuilds';
export const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// ---------- reading the CSV ----------
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
// "Super Font x2, Void Siphon" -> three mods
const mods = (s) => list(s).flatMap((x) => { const m = x.match(/^(.*) x(\d)$/); return m ? Array(Number(m[2])).fill(m[1]) : [x]; });
// "4x Atheon's Memory" -> { count: 4, name }
const sets = (s) => list(s).map((x) => x.match(/^(\d)x (.+)$/)).filter(Boolean).map((m) => ({ count: Number(m[1]), name: m[2] }));
// Links are shown as buttons, so only the three sites the sheet uses are allowed through
const link = (s) => {
  try { const u = new URL(String(s).trim()); return u.protocol === 'https:' && /^(www\.youtube\.com|youtube\.com|youtu\.be|dim\.gg|builders\.gg)$/.test(u.hostname) ? u.href : ''; } catch { return ''; }
};

const COLUMNS = {
  name: 'Build name', subclass: 'Subclass', tags: 'Activity tags', date: 'Date', author: 'Author',
  exotic: 'Exotic armor', exoticWeapon: 'Exotic weapon', weapon2: 'Weapon 2', weapon3: 'Weapon 3',
  super: 'Super', grenade: 'Grenade', melee: 'Melee', class: 'Class ability', movement: 'Movement',
  aspects: 'Aspects', fragments: 'Fragments', sets: 'Armor sets',
  helmet: 'Helmet mods', arms: 'Arms mods', chest: 'Chest mods', legs: 'Leg mods', classItem: 'Class item mods',
  artifact: 'Artifact perks', why: 'Why it works', videoTitle: 'Video title', video: 'YouTube link', dim: 'DIM link', page: 'builders.gg link', rank: 'Popular rank',
};
const NEEDED = ['name', 'subclass', 'exotic', 'exoticWeapon', 'aspects', 'fragments', 'sets', 'dim'];

export function readBuilds(text) {
  const table = parseCsv(text);
  const head = (table[0] || []).map(fold);
  if (head.includes("what's missing")) throw new Error('That is the "Missing pieces" tab. Open the "Warlock builds" tab in the sheet and download that one.');
  // Some headers carry a note after the name, like "Date on builders.gg"
  const find = (label) => (head.includes(label) ? head.indexOf(label) : head.findIndex((h) => h.startsWith(label)));
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, label]) => [k, find(fold(label))]));
  const lost = NEEDED.filter((k) => at[k] === -1);
  if (lost.length) throw new Error(`This file is missing these columns: ${lost.map((k) => COLUMNS[k]).join(', ')}. Download the "Warlock builds" tab as CSV.`);
  const seen = new Set();
  const builds = [];
  let skipped = 0;
  for (const r of table.slice(1)) {
    const get = (k) => (at[k] === -1 ? '' : String(r[at[k]] || '').trim());
    const dim = link(get('dim'));
    const id = dim.split('/').filter(Boolean)[2] || '';
    if (!id || seen.has(id) || NEEDED.some((k) => !get(k))) { skipped++; continue; }
    seen.add(id);
    builds.push({
      id, name: get('name'), subclass: get('subclass'), tags: list(get('tags')), date: get('date'), author: get('author'),
      exotic: get('exotic'), weapons: [get('exoticWeapon'), get('weapon2'), get('weapon3')].filter(Boolean),
      super: get('super'), grenade: get('grenade'), melee: get('melee'), class: get('class'), movement: get('movement'),
      aspects: list(get('aspects')), fragments: list(get('fragments')), sets: sets(get('sets')),
      mods: ['helmet', 'arms', 'chest', 'legs', 'classItem'].map((k) => mods(get(k))),
      artifact: list(get('artifact')), why: get('why'), videoTitle: get('videoTitle'), video: link(get('video')), dim, page: link(get('page')),
      rank: Number(get('rank')) || 99999,
    });
  }
  if (!builds.length) throw new Error('No complete builds found in that file.');
  builds.sort((a, b) => a.rank - b.rank);
  return { builds, skipped };
}

export async function loadList() { return (await getBig(KEY)) || null; }
export async function saveList(builds, importedAt = Date.now()) {
  const data = { builds, importedAt };
  await setBig(KEY, data);
  return data;
}

// ---------- matching to your gear ----------
export const DEFAULT_SOLID_FILTERS = { exotic: 'any', exoticWeapon: 'any', element: 'any', own: 'exotics', activity: 'any', artifact: 'any', q: '' };

// Names of the armor and weapons this character can use right now
export function ownedNames(inv, charId) {
  const char = inv.characters.find((c) => c.id === charId);
  const usable = inv.items.filter((i) => !i.equipped || i.owner === charId);
  return {
    exoticArmor: new Set(usable.filter((i) => i.def.type === 2 && i.exotic && i.classType === char?.classType).map((i) => fold(i.name))),
    weapons: new Set(usable.filter((i) => i.def.type === 3).map((i) => fold(i.name))),
  };
}

export function filterBuilds(builds, f, owned) {
  const q = fold(f.q);
  return builds.filter((b) => {
    if (!owned.exoticArmor.has(fold(b.exotic))) return false; // nothing can stand in for the exotic armor
    if (f.own === 'exotics' && !owned.weapons.has(fold(b.weapons[0]))) return false;
    if (f.own === 'weapons' && !b.weapons.every((w) => owned.weapons.has(fold(w)))) return false;
    if (f.exotic !== 'any' && fold(b.exotic) !== f.exotic) return false;
    if (f.exoticWeapon !== 'any' && fold(b.weapons[0]) !== f.exoticWeapon) return false;
    if (f.element !== 'any' && fold(b.subclass) !== f.element) return false;
    if (f.activity !== 'any' && !b.tags.includes(f.activity)) return false;
    if (f.artifact === 'listed' && !b.artifact.length) return false;
    return !q || fold([b.name, b.author, b.exotic, ...b.weapons, b.super, ...b.aspects, ...b.sets.map((s) => s.name), ...b.artifact].join(' ')).includes(q);
  });
}

// The exotics to offer for one filter: those in builds that pass every other filter, most used first
export function exoticChoices(builds, f, owned, key) {
  const count = new Map();
  for (const b of filterBuilds(builds, { ...f, [key]: 'any' }, owned)) {
    const name = key === 'exotic' ? b.exotic : b.weapons[0];
    const c = count.get(fold(name)) || { id: fold(name), name, n: 0 };
    c.n++;
    count.set(c.id, c);
  }
  return [...count.values()].sort((a, b) => Number(b.id === f[key]) - Number(a.id === f[key]) || b.n - a.n || a.name.localeCompare(b.name));
}

// ---------- putting a posted build together ----------
// Uses only what the creator posted. A piece you can't use is marked missing, never replaced, and
// anything the post leaves blank stays blank. The only choice made here is which of your own copies
// of a named piece to use.
const SUBCLASS = { solar: 'dawnblade', arc: 'stormcaller', void: 'voidwalker', stasis: 'shadebinder', strand: 'broodweaver', prismatic: 'prismatic' };
const total = (i) => Object.values(i.stats || {}).reduce((a, v) => a + v, 0);
const wornFirst = (a, b) => Number(b.equipped) - Number(a.equipped) || b.gearTier - a.gearTier || total(b) - total(a) || b.power - a.power;

// Name -> game definitions, so a piece you don't have still gets its picture and text
const nameIndex = new WeakMap();
function lookup(manifest, name, test) {
  let ix = nameIndex.get(manifest);
  if (!ix) {
    ix = new Map();
    for (const d of Object.values(manifest.items)) if (d.name) { const k = fold(d.name); if (ix.has(k)) ix.get(k).push(d); else ix.set(k, [d]); }
    nameIndex.set(manifest, ix);
  }
  return (ix.get(fold(name)) || []).find(test);
}

// Put the build's sets ("4x Atheon's Memory", or 2x + 2x) on the slots you own pieces for.
// Tries every split of the 4 open slots and keeps the one that covers the most. Ties go to what you're wearing.
function planSets({ sets, inv, manifest, charId, char, exotic }) {
  const slots = ARMOR_BUCKETS.filter((b) => b !== exotic.bucket);
  const pool = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && i.def.set && canUse(i, charId));
  const wants = sets.map((s) => {
    // One name can belong to more than one set version: use the one you own the most slots of
    const versions = Object.entries(manifest.sets || {}).filter(([, d]) => fold(d.name) === fold(s.name))
      .map(([h]) => ({ h, owned: slots.filter((b) => pool.some((i) => String(i.def.set) === h && i.bucket === b)) }))
      .sort((a, b) => b.owned.length - a.owned.length);
    return { name: s.name, want: Math.min(s.count, slots.length), h: versions[0]?.h, owned: versions[0]?.owned || [] };
  });
  let best = null;
  const walk = (i, pick) => {
    if (i === slots.length) {
      const n = wants.map((_, k) => pick.filter((p) => p === k).length);
      // Whole bonuses first (2 and 4 pieces), then sheer coverage
      const worn = pick.filter((k, x) => k >= 0 && pool.some((p) => p.equipped && p.bucket === slots[x] && String(p.def.set) === wants[k].h)).length;
      const v = n.reduce((a, c) => a + 10 * Math.floor(c / 2) + c, 0) + 0.1 * worn;
      if (!best || v > best.v) best = { v, n, pick: [...pick] };
      return;
    }
    walk(i + 1, [...pick, -1]);
    wants.forEach((w, k) => { if (w.owned.includes(slots[i]) && pick.filter((p) => p === k).length < w.want) walk(i + 1, [...pick, k]); });
  };
  walk(0, []);
  return {
    plan: wants.map((w, k) => ({ h: Number(w.h), slots: slots.filter((_, i) => best.pick[i] === k) })).filter((p) => p.slots.length),
    have: wants.map((w, k) => ({ name: w.name, want: w.want, have: best.n[k] })),
  };
}

export function assembleBuild({ row, inv, manifest, charId, score }) {
  const char = inv.characters.find((c) => c.id === charId);
  if (!char) throw new Error('Character not found');
  const mine = inv.items.filter((i) => canUse(i, charId));
  const sub = mine.find((i) => i.def.type === 16 && i.owner === charId && fold(i.name).includes(SUBCLASS[fold(row.subclass)] || fold(row.subclass)));
  if (!sub) throw new Error(`This build needs ${row.subclass}, and this character doesn't have it.`);
  const element = subclassElement(sub.def);
  const exotic = mine.filter((i) => i.def.type === 2 && i.exotic && i.classType === char.classType && fold(i.name) === fold(row.exotic)).sort(wornFirst)[0];
  if (!exotic) throw new Error(`This build needs ${row.exotic}, and this character can't use one right now.`);

  // Subclass
  const groups = subclassSockets(sub, manifest, inv, charId);
  const posted = (name, kind, have, note = 'not unlocked') => {
    const d = have || lookup(manifest, name, (x) => (x.pc || '').endsWith({ aspects: 'aspects', fragments: 'fragments' }[kind] || kind)) || lookup(manifest, name, (x) => x.type === 19);
    return { kind, name, hash: d?.hash || 0, cap: d?.cap || 0, missing: have && !note.startsWith('no slot') ? '' : note };
  };
  const find = (kind, name) => groups[kind]?.options.find((d) => fold(d.name) === fold(name));
  const abilities = [['supers', row.super], ['grenades', row.grenade], ['melee', row.melee], ['class_abilities', row.class], ['movement', row.movement]]
    .filter(([, name]) => name).map(([kind, name]) => ({ ...posted(name, kind, find(kind, name)), index: groups[kind]?.indexes[0] }));
  const aspects = row.aspects.map((n) => posted(n, 'aspects', find('aspects', n)));
  const fragIdx = groups.fragments?.indexes || [];
  // With an aspect missing we can't know how many fragment slots you'll have, so allow them all
  const capacity = aspects.some((a) => a.missing) ? fragIdx.length : Math.min(aspects.reduce((a, x) => a + x.cap, 0) || fragIdx.length, fragIdx.length);
  let slotsUsed = 0;
  const fragments = row.fragments.map((n) => {
    const d = find('fragments', n);
    return posted(n, 'fragments', d, d && ++slotsUsed > capacity ? 'no slot for it' : 'not unlocked');
  });
  const usable = (list) => list.filter((x) => !x.missing);

  // Weapons
  const slotKeys = ['kinetic', 'energy', 'power'];
  const rollScore = (w) => { try { return score?.(w, 'pve')?.score || 0; } catch { return 0; } };
  const weapons = {};
  const guns = row.weapons.map((name) => {
    const copy = mine.filter((i) => i.def.type === 3 && fold(i.name) === fold(name)).sort((a, b) => rollScore(b) - rollScore(a) || wornFirst(a, b))[0];
    const def = copy?.def || lookup(manifest, name, (d) => d.type === 3);
    const slot = slotKeys.find((k) => BUCKETS[k] === (copy?.bucket ?? def?.bucket));
    if (copy && slot && !weapons[slot]) weapons[slot] = copy.id;
    return { name, slot, hash: def?.hash || 0, id: copy?.id || null };
  }).sort((a, b) => slotKeys.indexOf(a.slot) - slotKeys.indexOf(b.slot));

  // Armor: the exotic plus the named sets
  const split = planSets({ sets: row.sets, inv, manifest, charId, char, exotic });
  const armor = { [exotic.bucket]: exotic };
  for (const part of split.plan) for (const b of part.slots) armor[b] = mine.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && i.bucket === b && String(i.def.set) === String(part.h)).sort(wornFirst)[0];
  const sets = split.have.map((x) => {
    const def = Object.values(manifest.sets || {}).find((d) => fold(d.name) === fold(x.name));
    return { name: x.name, want: x.want, pieces: x.have, perks: (def?.perks || []).filter((p) => p.count <= x.want).map((p) => ({ ...p, active: x.have >= p.count })) };
  });

  // Armor mods. A slot the post names no armor for keeps what you're wearing, and the posted mods go on that.
  const mods = [], modList = {};
  ARMOR_BUCKETS.forEach((bucket, i) => {
    const names = row.mods[i] || [];
    const piece = armor[bucket] || inv.items.find((x) => x.owner === charId && x.equipped && x.bucket === bucket && !x.exotic);
    const slots = piece ? armorModSockets(piece, manifest, inv, charId) : [];
    const plugIn = (s) => manifest.items[piece.sockets[s.index]?.plug];
    const cost = (d) => d?.cost || 0;
    const inUse = slots.reduce((a, s) => a + cost(plugIn(s)), 0);
    const budget = piece?.energy?.energyCapacity ? piece.energy.energyCapacity - Math.max(0, (piece.energy.energyUsed || 0) - inUse) : 99;
    const planned = new Map();
    let spent = 0;
    modList[bucket] = names.map((name) => {
      const fits = slots.filter((s) => !planned.has(s.index)).map((s) => ({ s, d: s.mods.find((d) => fold(d.name) === fold(name)) })).filter((x) => x.d);
      const at = fits.find((x) => plugIn(x.s)?.hash === x.d.hash) || fits[0];
      const d = at?.d || lookup(manifest, name, (x) => (x.pc || '').startsWith('enhancements.v2_'));
      const missing = !piece ? 'no armor in this slot' : !at ? "can't go on this piece" : spent + cost(d) > budget ? 'not enough armor energy' : '';
      if (!missing) { planned.set(at.s.index, d); spent += cost(d); }
      return { name, hash: d?.hash || 0, icon: d?.icon || '', cost: cost(d), missing, changed: !missing && plugIn(at.s)?.hash !== d.hash };
    });
    // Your other mods stay in, unless the posted ones need their energy
    const others = slots.filter((s) => !planned.has(s.index) && cost(plugIn(s))).sort((a, b) => cost(plugIn(b)) - cost(plugIn(a)));
    let left = others.reduce((a, s) => a + cost(plugIn(s)), 0);
    for (const s of others) {
      if (spent + left <= budget) break;
      const empty = manifest.items[piece.def.sockets?.[s.index]?.initial];
      if (!empty || !/^empty/i.test(empty.name)) continue;
      left -= cost(plugIn(s));
      mods.push({ itemId: piece.id, piece: SLOT_NAMES[bucket], index: s.index, hash: empty.hash, name: `Taking out ${plugIn(s).name} to make room` });
    }
    for (const [index, d] of planned) if (piece.sockets[index]?.plug !== d.hash) mods.push({ itemId: piece.id, piece: SLOT_NAMES[bucket], index, hash: d.hash, name: d.name });
  });

  return {
    mode: 'pve', charId, createdAt: Date.now(), solid: sourceOf(row),
    element, elementLabel: ELEMENT_LABEL[element],
    exoticId: exotic.id, exoticName: exotic.name, exoticSlot: SLOT_NAMES[exotic.bucket], exoticBlurb: fullText(manifest, exotic.hash),
    art: sub.def.shot || exotic.def.shot || '',
    // What Equip puts on
    subclass: {
      id: sub.id, name: sub.name, element,
      abilities: usable(abilities).map(({ kind, index, hash, name }) => ({ kind, index, hash, name })),
      aspects: usable(aspects).map(({ hash, name, cap }) => ({ hash, name, cap })),
      fragments: usable(fragments).map(({ hash, name }) => ({ hash, name })),
      groups: Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.indexes])),
      fragmentCapacity: capacity, keepExtra: true, emptyFragment: sub.def.sockets?.[fragIdx[0]]?.initial || 0,
    },
    weapons, mods, weaponMods: [], armor: Object.fromEntries(Object.entries(armor).map(([b, a]) => [b, a.id])),
    // What the page shows: every posted piece, with a reason on the ones you can't use
    posted: { abilities, aspects, fragments, guns, sets, mods: modList },
  };
}

// The game allows one exotic weapon and one exotic armor piece. If you're wearing another one in a
// slot this build doesn't fill, it has to come off first.
export function exoticInTheWay(b, inv) {
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const wearing = inv.items.filter((i) => i.owner === b.charId && i.equipped && i.exotic);
  const guns = Object.values(b.weapons).map((id) => byId.get(id)).filter(Boolean);
  const gun = guns.some((w) => w.exotic) && wearing.find((i) => i.def.type === 3 && !guns.some((w) => w.bucket === i.bucket));
  const armor = Object.values(b.armor).map((id) => byId.get(id)).filter(Boolean);
  const piece = armor.some((a) => a.exotic) && wearing.find((i) => i.def.type === 2 && !b.armor[i.bucket]);
  return [gun, piece].filter(Boolean).map((i) => i.name);
}

// What the build card shows about where it came from
export const sourceOf = ({ id, name, author, date, tags, artifact, why, video, videoTitle, dim, page, rank }) => ({ id, name, author, date, tags, artifact, why, video, videoTitle, dim, page, rank });
