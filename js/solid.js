// Solid Builds: the list of real Warlock builds that people posted, from your Google Sheet.
// You download the sheet's "Warlock builds" tab as a CSV and load it once. It stays on this device
// (IndexedDB) and is never part of the public site.

import { getBig, setBig } from './store.js?v=1798609575';
import { ARMOR_BUCKETS } from './profile.js?v=1798609575';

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
const MAY_BE_BLANK = ['sets']; // the site suggests a set when the post has none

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
    if (!id || seen.has(id) || NEEDED.some((k) => !get(k) && !MAY_BE_BLANK.includes(k))) { skipped++; continue; }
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
export const DEFAULT_SOLID_FILTERS = { exotic: 'any', exoticWeapon: 'any', armorSet: 'any', element: 'any', have: 'any', activity: 'any', artifact: 'any', q: '' };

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
    // Show everything unless asked: a piece you don't own leaves its slot blank
    if (f.have !== 'any' && !owned.exoticArmor.has(fold(b.exotic))) return false;
    if (f.have === 'exotics' && !owned.weapons.has(fold(b.weapons[0]))) return false;
    if (f.have === 'weapons' && !b.weapons.every((w) => owned.weapons.has(fold(w)))) return false;
    if (f.exotic !== 'any' && fold(b.exotic) !== f.exotic) return false;
    if (f.exoticWeapon !== 'any' && fold(b.weapons[0]) !== f.exoticWeapon) return false;
    if (f.armorSet !== 'any' && !b.sets.some((s) => fold(s.name) === f.armorSet)) return false;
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
    const c = count.get(fold(name)) || { id: fold(name), name, n: 0, owned: (key === 'exotic' ? owned.exoticArmor : owned.weapons).has(fold(name)) };
    c.n++;
    count.set(c.id, c);
  }
  return [...count.values()].sort((a, b) => Number(b.id === f[key]) - Number(a.id === f[key]) || b.n - a.n || a.name.localeCompare(b.name));
}

// The armor sets named in builds that pass every other filter, A to Z, with how many builds name each
export function setChoices(builds, f, owned) {
  const count = new Map();
  for (const b of filterBuilds(builds, { ...f, armorSet: 'any' }, owned)) {
    for (const id of new Set(b.sets.map((s) => fold(s.name)))) {
      const c = count.get(id) || { id, name: b.sets.find((s) => fold(s.name) === id).name, n: 0 };
      c.n++;
      count.set(id, c);
    }
  }
  return [...count.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- handing a build to the roller ----------
const SUBCLASS = { solar: 'dawnblade', arc: 'stormcaller', void: 'voidwalker', stasis: 'shadebinder', strand: 'broodweaver', prismatic: 'prismatic' };

// Which sets creators of similar builds wear: same exotic, subclass, guns and kit count most.
// `four` and `two` are 0 to 1 (1 = the top pick at that size). `n` of `of` = builds with the same exotic that use it.
export function setSupport(b, builds) {
  const both = (x, y) => { const s = new Set(y.map(fold)); return x.filter((n) => s.has(fold(n))).length; };
  const out = {};
  const at = (name) => (out[fold(name)] ||= { four: 0, two: 0, n: 0, of: 0 });
  let of = 0;
  for (const o of builds) {
    if (o.id === b.id || !o.sets.length) continue;
    const sameExotic = fold(o.exotic) === fold(b.exotic);
    if (sameExotic) of++;
    const like = (sameExotic ? 3 : 0) + (fold(o.subclass) === fold(b.subclass) ? 2 : 0) + 2 * both(b.weapons, o.weapons)
      + 0.7 * both([b.super, b.grenade, b.melee], [o.super, o.grenade, o.melee]) + 0.6 * both(b.aspects, o.aspects) + 0.3 * both(b.fragments, o.fragments);
    for (const s of o.sets) {
      const x = at(s.name);
      x[s.count >= 4 ? 'four' : 'two'] += like ** 4;
      if (sameExotic) x.n++;
    }
  }
  const top = Math.max(1, ...Object.values(out).flatMap((x) => [x.four, x.two]));
  for (const x of Object.values(out)) { x.four /= top; x.two /= top; x.of = of; }
  return out;
}

export function toForced(b, builds = []) {
  return {
    setSupport: setSupport(b, builds),
    strict: true,
    reason: `it's in ${b.author ? `${b.author}'s` : 'the posted'} build`,
    subclass: SUBCLASS[fold(b.subclass)] || b.subclass,
    exotic: b.exotic, weapons: b.weapons, sets: b.sets,
    super: b.super, grenade: b.grenade, melee: b.melee, class: b.class, movement: b.movement,
    aspects: b.aspects, fragments: b.fragments,
    armorMods: Object.fromEntries(ARMOR_BUCKETS.map((bucket, i) => [bucket, b.mods[i] || []])),
  };
}

// Exotics you're wearing in a slot this build leaves blank, when it brings its own exotic of that kind.
// The game allows one exotic weapon and one exotic armor piece, so these have to come off first.
export function exoticInTheWay(b, inv) {
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const wearing = inv.items.filter((i) => i.owner === b.charId && i.equipped && i.exotic);
  const guns = Object.values(b.weapons).map((id) => byId.get(id)).filter(Boolean);
  const armor = Object.values(b.armor).map((id) => byId.get(id)).filter(Boolean);
  const gun = guns.some((w) => w.exotic) && wearing.find((i) => i.def.type === 3 && !guns.some((w) => w.bucket === i.bucket));
  const piece = armor.some((a) => a.exotic) && wearing.find((i) => i.def.type === 2 && !armor.some((a) => a.bucket === i.bucket));
  return [gun, piece].filter(Boolean).map((i) => i.name);
}

// What the build card shows about where it came from
export const sourceOf = ({ id, name, author, date, tags, artifact, why, video, videoTitle, dim, page, rank }) => ({ id, name, author, date, tags, artifact, why, video, videoTitle, dim, page, rank });
