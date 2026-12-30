// Build Roller.
//
// Order of decisions (each step feeds the next):
//   1. Exotic armor (or the one you picked in Filters) sets the starting theme.
//   2. Subclass element that best fits the exotic (or your element filter).
//   3. Abilities, aspects and fragments that share the exotic's keywords.
//   4. The "kit theme" = keywords from the exotic + chosen aspects/fragments/abilities.
//   5. Armor: picks set combos (4-piece, 2+2, 2+best) whose set bonus text fits the kit.
//   6. Weapons: element match, perk keywords, weapon types the kit names, god roll quality.
//   7. Armor mods: weapon-type and element mods plus anything whose text fits the kit.
// Every step is weighted-random among the top choices, so rerolls vary but stay coherent.
// The build also records "links": which keyword ties which pieces together.

import { exoticModeWeight } from './exoticmode.js?v=1798609900';
import { fullText } from './manifest.js?v=1798609900';
import { mergeProfiles } from './goals.js?v=1798609900';
import { linksOf, noteFor, gunTypes, gunIs } from './rules.js?v=1798609900';
import { exoticStat } from './playcard.js?v=1798609900';
import { buildChains, analyzeLoop, buildEdges, judgeBuild, nodeLabel } from './loop.js?v=1798609900';
import { BUCKETS, ARMOR_BUCKETS, DAMAGE, SLOT_NAMES, ARMOR_STATS, availablePlugs } from './profile.js?v=1798609900';

export const ELEMENTS = ['solar', 'arc', 'void', 'stasis', 'strand', 'prismatic'];
export const ELEMENT_WORDS = {
  solar: ['solar', 'scorch', 'ignit', 'radiant', 'restoration', ' cure', 'sunspot', 'firesprite'],
  arc: ['arc ', 'jolt', 'blind', 'amplified', 'ionic trace', 'bolt charge'],
  void: ['void', 'volatile', 'weaken', 'suppress', 'devour', 'invisib', 'overshield'],
  stasis: ['stasis', ' slow', 'freez', 'shatter', 'crystal', 'frost armor'],
  strand: ['strand', 'sever', 'suspend', 'unravel', 'threadling', 'tangle', 'woven mail'],
};
const PRISMATIC_WORDS = ['prismatic', 'transcendence', 'light and darkness'];
const ABILITY_WORDS = [
  'grenade', 'melee', 'class ability', 'super', 'rift', 'barricade', 'dodge',
  'finisher', 'orb of power', 'orbs of power', 'armor charge', 'healing', 'heal',
  'precision', 'reload', 'ability energy', 'damage resistance', 'heavy ammo',
  'special ammo', 'weapon damage', 'surge', 'charged with light', 'powered melee',
];
const ALL_WORDS = [...Object.values(ELEMENT_WORDS).flat(), ...PRISMATIC_WORDS, ...ABILITY_WORDS];
export const ELEMENT_LABEL = { solar: 'Solar', arc: 'Arc', void: 'Void', stasis: 'Stasis', strand: 'Strand', prismatic: 'Prismatic' };

export const DEFAULT_FILTERS = {
  exotic: 'any',          // 'any' or an exotic armor item hash
  element: 'any',         // 'any' or one of ELEMENTS
  exoticWeapon: 'any',    // 'any' | 'none' | 'only' | an exotic weapon item hash
  goal: 'all',            // build goal from js/goals.js (Add clear, Boss DPS, Melee...)
  excludeTypes: [],       // weapon type names, e.g. 'Sword'
  godRollsOnly: false,    // only weapons that are 75%+ of a community god roll
  armorMode: 'sets',      // 'sets' = build around set bonuses, 'current' = keep equipped armor
  mode: 'pve',            // 'pve' (default) or 'pvp'
};

// Primary-style weapons that do well in Crucible; a small nudge in PvP mode only.
const PVP_TYPES = ['Hand Cannon', 'Pulse Rifle', 'Scout Rifle', 'Sniper Rifle', 'Shotgun', 'Submachine Gun', 'Sidearm', 'Fusion Rifle', 'Auto Rifle', 'Bow'];

const lc = (s) => ` ${(s || '').toLowerCase()} `;
// A keyword has to start a word: "void" is not in "avoiding"
const wordRe = new Map();
const wordsIn = (text, words) => {
  const t = lc(text);
  return words.filter((w) => {
    if (!t.includes(w)) return false;
    let re = wordRe.get(w);
    if (!re) wordRe.set(w, (re = new RegExp(`(?:^|[^a-z])${w.trimStart().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)));
    return re.test(t);
  });
};
const plural = (t) => (t ? [t.toLowerCase(), t.toLowerCase() + 's'] : []);

function pickWeighted(list, scoreOf, topN = 4) {
  const scored = list.map((x) => ({ x, s: scoreOf(x) })).sort((a, b) => b.s - a.s);
  if (!scored.length) return null;
  const pool = scored.slice(0, topN);
  const weights = pool.map((p) => Math.pow(Math.max(p.s, 0) + 0.5, 2));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i].x; }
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

// ---- Why each pick was made (Colin 2026-12-22): written down when the pick happens, in the
// roller's own terms. Random picks and filler say so.
const quoteWord = (w) => `“${w.trim()}”`;
const wordList = (text, words) => words.slice(0, 2).map(quoteWord).join(' and ');

const COSMETIC = /shader|ornament|skins|tracker|memento|masterwork|transmog|enhancements|armor_stats|tuning|archetype/i;

// Text of the perks actually on an item right now
const perkTextMemo = new WeakMap();
// God-roll score per weapon doesn't change between rolls
const wlMemo = new WeakMap();
function wlScore(score, w, mode) {
  let m = wlMemo.get(w);
  if (!m || m.fn !== score) { m = { fn: score }; wlMemo.set(w, m); }
  return (m[mode] ||= score(w, mode));
}
function itemPerkText(item, manifest) {
  const hit = perkTextMemo.get(item);
  if (hit !== undefined) return hit;
  const parts = [fullText(manifest, item.hash)];
  for (const s of item.sockets) {
    const d = manifest.items[s.plug];
    if (!d || !s.enabled || /^empty|no mod/i.test(d.name) || COSMETIC.test(d.typeName + ' ' + (d.pc || ''))) continue;
    parts.push(fullText(manifest, s.plug));
  }
  const out = parts.join(' ').trim();
  perkTextMemo.set(item, out);
  return out;
}

function perkNamesMatching(item, manifest, words) {
  const names = [];
  for (const s of item.sockets) {
    const d = manifest.items[s.plug];
    if (!d || !d.name || !s.enabled) continue;
    if (COSMETIC.test(d.typeName + ' ' + (d.pc || ''))) continue;
    // An exotic weapon's main perk is its intrinsic (Ager's Call); on other guns it's just the frame
    if (!item.exotic && /intrinsic/i.test(d.typeName + (d.pc || ''))) continue;
    if (wordsIn(fullText(manifest, s.plug), words).length) names.push(d.name);
  }
  return [...new Set(names)];
}

// Names of an item's perks that the notes cover (js/notes.js): the part the loop can use
const notedMemo = new WeakMap();
export function notedPerks(item, manifest) {
  let out = notedMemo.get(item);
  if (!out) {
    const names = item.sockets.filter((s) => s.enabled !== false).map((s) => manifest.items[s.plug]).filter((d) => d?.name && !COSMETIC.test(d.typeName + ' ' + (d.pc || ''))).map((d) => d.name);
    out = [...new Set(names)].filter((n) => noteFor(n)?.links.length);
    notedMemo.set(item, out);
  }
  return out;
}

// The exotic's own perk(s): "Name: what it does"
function exoticPerks(item, manifest) {
  const out = [];
  for (const s of item.sockets) {
    const d = manifest.items[s.plug];
    if (!d || !/intrinsic/i.test((d.pc || '') + d.typeName) || !d.name) continue;
    const t = fullText(manifest, s.plug);
    if (t) out.push(`${d.name}: ${t}`);
  }
  return out.join('\n');
}

export function subclassElement(def) {
  if (/prismatic/i.test(def.name) || /prism/i.test(def.pc || '')) return 'prismatic';
  return DAMAGE[def.hud] || DAMAGE[def.dmg] || null;
}

// Group a subclass's sockets by what they hold (aspects, fragments, super...).
// Options come from the socket's plug set, filtered to what you've unlocked.
export function subclassSockets(subclass, manifest, inv, charId) {
  const groups = {};
  // Stasis names its aspects "totems" and fragments "trinkets", so map those too.
  const kindOf = (d) => {
    const k = (d?.pc || '').match(/\.(aspects|fragments|supers|grenades|melee|class_abilities|movement|totems|trinkets)$/)?.[1];
    return k === 'totems' ? 'aspects' : k === 'trinkets' ? 'fragments' : k;
  };
  (subclass.def.sockets || []).forEach((sock, idx) => {
    const current = manifest.items[subclass.sockets[idx]?.plug];
    const initial = manifest.items[sock.initial];
    // Some sockets (Shadebinder's Super) have no plug set: the equipped plug is the only option.
    const unlocked = sock.plugSet ? (availablePlugs(inv, charId, sock.plugSet) || manifest.plugSets[sock.plugSet] || []) : [];
    const usable = unlocked.map((h) => manifest.items[h]).filter(Boolean);
    if (!usable.length && current) usable.push(current);
    const kind = kindOf(current) || kindOf(initial) || kindOf(usable.find((d) => kindOf(d)));
    if (!kind) return;
    if (!groups[kind]) groups[kind] = { indexes: [], options: new Map() };
    groups[kind].indexes.push(idx);
    for (const d of usable) {
      // Everything in this socket's own plug set belongs to this socket, whatever its category is called
      const dk = kindOf(d);
      if (d.name && !/^empty/i.test(d.name) && (!dk || dk === kind)) groups[kind].options.set(d.hash, d);
    }
  });
  for (const g of Object.values(groups)) {
    g.indexes.sort((a, b) => a - b);
    g.options = [...g.options.values()];
  }
  return groups;
}

function armorModSockets(item, manifest, inv = null, charId = null) {
  const out = [];
  const isMod = (d) => d && d.type === 19 && (d.pc || '').startsWith('enhancements.v2_') && d.name && !/^empty/i.test(d.name);
  (item.def.sockets || []).forEach((s, idx) => {
    if (!s.plugSet) return;
    // Bungie's set lists some mods twice (e.g. Super Mod at 3 and at 1 energy) and only one copy
    // can be inserted. The character/profile plug lists name the real, insertable copy, so use those.
    const unlocked = inv ? (availablePlugs(inv, charId, s.plugSet) || []).map((h) => manifest.items[h]).filter(isMod) : [];
    const listedNames = new Set(unlocked.map((d) => d.name));
    const byName = new Map(unlocked.map((d) => [d.name, d]));
    // Fall back to the full set only for names the lists don't mention (keep the most common cost there)
    for (const h of manifest.plugSets[s.plugSet] || []) {
      const d = manifest.items[h];
      if (!isMod(d) || listedNames.has(d.name)) continue;
      const p = byName.get(d.name);
      if (!p || (d.cost || 0) > (p.cost || 0)) byName.set(d.name, d);
    }
    if (byName.size) out.push({ index: idx, mods: [...byName.values()] });
  });
  return out;
}

const canUse = (item, charId) => !item.equipped || item.owner === charId;

// Exotic armor available to a character (used by Filters too)
export function exoticArmorFor(inv, charId) {
  const char = inv.characters.find((c) => c.id === charId);
  if (!char) return [];
  const byName = new Map();
  for (const e of inv.items) {
    if (e.def.type !== 2 || !e.exotic || e.classType !== char.classType || !canUse(e, charId)) continue;
    const prev = byName.get(e.name);
    if (!prev || e.gearTier > prev.gearTier || (e.owner === charId && prev.owner !== charId)) byName.set(e.name, e);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function weaponTypesOwned(inv) {
  return [...new Set(inv.items.filter((i) => i.def.type === 3).map((i) => i.def.typeName).filter(Boolean))].sort();
}

// Which armor stats this kit cares about, from its keywords.
const STAT_WORDS = {
  Grenade: ['grenade'],
  Melee: ['melee', 'finisher', 'powered melee'],
  Class: ['class ability', 'rift', 'barricade', 'dodge'],
  Super: ['super', 'transcendence'],
  Weapons: ['weapon damage', 'reload', 'heavy ammo', 'special ammo', 'surge', 'precision', 'handling'],
  Health: ['heal', 'healing', 'damage resistance', 'overshield', 'restoration', 'woven mail', 'frost armor', 'cure'],
};
// ---- Keyword themes (Colin 2026-12-16): a build is about a verb (jolt, devour, woven mail...)
// and the abilities are tools that make it or cash it in. The roll picks a theme first, then
// fills every slot with pieces that make or use it; the main stat goes to the ability that
// drives the theme, not the one whose name shows up most.
// Things only a subclass creates: an exotic built on one needs that subclass (or a Prismatic
// that has the piece making it).
const SUBCLASS_MECHANICS = [
  ['void soul', 'void'], ['threadling', 'strand'], ['tangle', 'strand'], ['woven mail', 'strand'],
  ['ionic trace', 'arc'], ['bolt charge', 'arc'], ['firesprite', 'solar'], ['sunspot', 'solar'],
  ['stasis crystal', 'stasis'], ['stasis shard', 'stasis'], ['frost armor', 'stasis'], ['void breach', 'void'],
];
const THEME_GOALS = {
  jolt: "Keep packs jolted so every hit chains lightning through the group.",
  blind: "Blind groups so they can't fight back, then clean them up.",
  amplified: "Stay amplified for the speed and damage resistance, and keep it rolling with Arc kills.",
  ionic: "Turn Arc kills into Ionic Traces that pour energy back into your abilities.",
  bolt: "Build Bolt Charge and let the lightning strikes do the work.",
  scorch: "Stack scorch until targets ignite, and let the ignitions clear the room.",
  ignition: "Chain ignitions so each explosion sets up the next one.",
  radiant: "Stay radiant for the weapon damage bonus and keep refreshing it.",
  restoration: "Stay in restoration and heal through damage while you keep shooting.",
  cure: "Lean on cure bursts to heal you and your team mid-fight.",
  sunspot: "Drop sunspots and fight on top of them.",
  firesprite: "Make Firesprites and grab them to feed your abilities.",
  volatile: "Spread volatile so every hit makes enemies blow up into each other.",
  weaken: "Weaken priority targets so everything you throw at them hits harder.",
  suppress: "Suppress the dangerous enemies to shut their abilities down.",
  devour: "Stay in Devour so every kill heals you and keeps it going.",
  invis: "Go invisible to reposition, revive and reset fights on your terms.",
  overshield: "Keep an overshield up and play aggressive behind it.",
  breach: "Make Void Breaches and grab them for their bonuses.",
  slow: "Slow everything near you and control the pace of the fight.",
  freeze: "Freeze groups solid, then shatter them.",
  shatter: "Freeze or crystallize targets and shatter them for big area damage.",
  crystal: "Grow Stasis crystals and shatter them into groups.",
  frost: "Stack Frost Armor and shrug off damage up close.",
  unravel: "Unravel targets so damage spreads from one to the rest.",
  suspend: "Suspend groups to lift them out of the fight.",
  sever: "Sever enemies to cut their damage output.",
  woven: "Keep Woven Mail up and fight close behind its damage resistance.",
  threadling: "Flood the room with Threadlings that hunt enemies for you.",
  tangle: "Make Tangles and throw or shoot them into groups.",
};
export const THEMES = [
  ['jolt', 'Jolt', /\bjolt/, 'arc'], ['blind', 'Blind', /\bblind/, 'arc'], ['amplified', 'Amplified', /amplif/, 'arc'],
  ['ionic', 'Ionic Traces', /ionic trace/, 'arc'], ['bolt', 'Bolt Charge', /bolt charge/, 'arc'],
  ['scorch', 'Scorch', /scorch/, 'solar'], ['ignition', 'Ignitions', /ignit/, 'solar'], ['radiant', 'Radiant', /radiant/, 'solar'],
  ['restoration', 'Restoration', /restoration/, 'solar'], ['cure', 'Cure', /\bcure/, 'solar'], ['sunspot', 'Sunspots', /sunspot/, 'solar'],
  ['firesprite', 'Firesprites', /firesprite/, 'solar'],
  ['volatile', 'Volatile', /volatile/, 'void'], ['weaken', 'Weaken', /weaken/, 'void'], ['suppress', 'Suppression', /suppress/, 'void'],
  ['devour', 'Devour', /devour/, 'void'], ['invis', 'Invisibility', /invisib/, 'void'], ['overshield', 'Overshield', /overshield/, 'void'],
  ['breach', 'Void Breaches', /void breach/, 'void'],
  ['slow', 'Slow', /\bslow(?:s|ed|ing)?\b/, 'stasis'], ['freeze', 'Freeze', /freez|frozen/, 'stasis'], ['shatter', 'Shatter', /shatter/, 'stasis'],
  ['crystal', 'Stasis Crystals', /stasis crystal|\bcrystals?\b/, 'stasis'], ['frost', 'Frost Armor', /frost armor/, 'stasis'],
  ['unravel', 'Unravel', /unravel/, 'strand'], ['suspend', 'Suspend', /suspend/, 'strand'], ['sever', 'Sever', /\bsever/, 'strand'],
  ['woven', 'Woven Mail', /woven mail/, 'strand'], ['threadling', 'Threadlings', /threadling/, 'strand'], ['tangle', 'Tangles', /tangle/, 'strand'],
].map(([id, label, re, el]) => ({ id, label, re, el, goal: THEME_GOALS[id] }));
// One rulebook (Colin 2026-12-27): theme roles come from the notes, the same ones the play loop
// card uses. A piece is { name or names, text, kind }; text only picks the Prismatic version.
const themeNode = (theme) => (theme.id === 'frost' ? 'frostArmor' : theme.id);
const edgeMemo = new Map();
export function pieceEdges(piece, abilities = null) {
  const names = piece.names || [piece.name];
  const key = `${names.join('+')}|${abilities ? [...abilities.equipped].sort().join(',') : '-'}|${noteFor(names[0])?.forms ? piece.text : ''}`;
  let e = edgeMemo.get(key);
  if (!e) {
    e = buildEdges([{ name: names[0], names, kind: piece.kind, text: piece.text || '' }], null, abilities);
    if (edgeMemo.size > 4000) edgeMemo.clear();
    edgeMemo.set(key, e);
  }
  return e;
}
// make: links that end at the theme; use: links that start from it.
export function themeRole(piece, theme, abilities = null) {
  if (!theme) return { make: 0, use: 0 };
  const n = themeNode(theme);
  const es = pieceEdges(piece, abilities);
  return { make: Math.min(es.filter((e) => e.to === n).length, 2), use: Math.min(es.filter((e) => e.from === n).length, 2) };
}
// The same, but counting only links the build sets off. A payoff behind a missing trigger is worth nothing
// (Colin 2026-12-28: Thread of Transmutation was picked for its Tangles with no Woven Mail to start it).
function liveRole(note, theme, ctx, reach) {
  if (!theme) return { make: 0, use: 0 };
  const n = themeNode(theme); const ls = linksOf(note, ctx).filter((l) => happens(l, reach));
  const count = (k) => Math.min(new Set(ls.filter((l) => l[k] === n).map((l) => l.from + l.to)).size, 2);
  return { make: count('to'), use: count('from') };
}
const themeFit = (piece, theme, abilities = null) => { const r = themeRole(piece, theme, abilities); return r.make * 3 + r.use * 1.5; };
// Which ability stat drives the theme: links from an ability (its own text, or kit lines like
// "Arc grenades jolt targets") into the theme. Finishers and air dodge are not stats.
// A piece that refunds an ability no longer counts against its stat (Colin 2026-12-22): that
// punished the very ability the build feeds, which is how a grenade exotic got 150 Melee.
const ACTION_STAT = { grenade: 'Grenade', melee: 'Melee', classAb: 'Class', super: 'Super' };
export function themeEngine(pieces, theme, abilities = null) {
  const eng = { Grenade: 0, Melee: 0, Class: 0, Super: 0 };
  if (!theme) return eng;
  const n = themeNode(theme);
  const KIND_STAT = { Grenade: 'Grenade', Melee: 'Melee', 'Class ability': 'Class', Super: 'Super' };
  for (const p of pieces) {
    const own = KIND_STAT[p.kind];
    for (const e of pieceEdges(p, abilities)) {
      const st = ACTION_STAT[e.from];
      if (st && e.to === n) eng[st] += (own === st ? 3 : 1.5) * (st === 'Super' ? 0.3 : 1); // a Super is cast rarely
    }
  }
  return eng;
}
// PvP nudges Weapons and Health up a little; the kit still decides the top stat.
export function autoStatPriority(kitText, mode = 'pve', extra = null) {
  const t = lc(kitText);
  const bonus = { ...(mode === 'pvp' ? { Weapons: 1.5, Health: 1 } : {}) };
  for (const [k, v] of Object.entries(extra || {})) bonus[k] = (bonus[k] || 0) + v;
  const score = (stat) => STAT_WORDS[stat].reduce((a, w) => a + (t.split(w).length - 1), 0) + (bonus[stat] || 0);
  return [...ARMOR_STATS].sort((a, b) => score(b) - score(a) || ARMOR_STATS.indexOf(a) - ARMOR_STATS.indexOf(b));
}
// Priority order -> weights. Balanced: 6,5,4,3,2,1. Focus: dump into the top stat.
const FOCUS_WEIGHTS = [12, 2, 1.5, 1, 0.5, 0.25];
const weightsFor = (order, focus) => Object.fromEntries(order.map((st, i) => [st, focus ? FOCUS_WEIGHTS[i] : ARMOR_STATS.length - i]));
const statValue = (item, weights) => ARMOR_STATS.reduce((a, st) => a + (item.stats?.[st] || 0) * (weights[st] || 0), 0);

// ---- PvE stat plan (Colin, 2026-12-15, from the Data Compendium breakdown):
// abilities 0-70 = most of the cooldown value, 70-100 small, 100-200 = multiplicative damage (only
// worth it for the ability the build leans on). Weapons 0-100 is weak, 100-200 is one of the best
// stats (boss/major damage + bigger ammo bricks); double special wants ~140-160. Health: never in PvE.
const ABILITY_STATS = ['Grenade', 'Melee', 'Class', 'Super'];
const CURVES = {
  main: [[100, 1], [200, 0.9]],
  mainEven: [[70, 1], [100, 0.6], [200, 0.3]],
  cycle: [[70, 1], [100, 0.35], [200, 0.05]],
  minor: [[70, 0.4], [100, 0.12], [200, 0.02]],
  weaponsMain: [[100, 0.25], [200, 1]],
  weaponsDS: [[100, 0.2], [150, 1], [200, 0.2]],
  weaponsLow: [[100, 0.1], [200, 0.3]],
  none: [[200, 0.01]],
};
const curveValue = (x, curve) => {
  let v = 0, prev = 0;
  for (const [upto, slope] of curve) { if (x <= prev) break; v += (Math.min(x, upto) - prev) * slope; prev = upto; }
  return v;
};
// roles: stat -> curve name. order: for display (main first, Health last).
export function pveStatPlan({ kitText, enc, statPriority, focus = true, doubleSpecial = false, engine = null, lead = null }) {
  const t = lc(kitText);
  const words = (st) => STAT_WORDS[st].reduce((a, w) => a + (t.split(w).length - 1), 0);
  // With a theme, the ability that drives it leads; word counts only break ties.
  const hasEngine = engine && Object.values(engine).some((v) => v > 0);
  const kit = (st) => (hasEngine ? (engine[st] || 0) + 0.05 * words(st) : words(st));
  const J = enc?.jobs || {};
  const topJob = enc ? Object.entries(J).sort((a, b) => b[1] - a[1])[0]?.[0] : null;
  const roles = { Health: 'none', Weapons: doubleSpecial ? 'weaponsDS' : 'weaponsLow' };
  let mains = [];
  if (statPriority?.length === ARMOR_STATS.length) {
    mains = [statPriority[0]];
    const rest = statPriority.slice(1).filter((st) => ABILITY_STATS.includes(st));
    rest.forEach((st, i) => { roles[st] = i < 2 ? 'cycle' : 'minor'; });
  } else {
    const byKit = [...ABILITY_STATS].sort((a, b) => kit(b) - kit(a) || ABILITY_STATS.indexOf(a) - ABILITY_STATS.indexOf(b));
    const top = enc?.topStat && enc.topStat !== 'Health' ? enc.topStat : null;
    if (top === 'Weapons' || topJob === 'dps') mains = ['Weapons', 'Super'];
    else if (top) mains = [top];
    else if (ABILITY_STATS.includes(lead)) mains = [lead]; // the ability the exotic runs on
    else {
      mains = [byKit[0]];
      // Two abilities that drive the theme about equally: run both high instead of one dump stat
      if (hasEngine && kit(byKit[1]) >= 3 && kit(byKit[1]) >= 0.8 * kit(byKit[0])) { mains = [byKit[0], byKit[1]]; focus = false; }
    }
    const others = byKit.filter((st) => !mains.includes(st));
    others.forEach((st, i) => { roles[st] = i < 2 && (i === 0 || kit(st) > 0) ? 'cycle' : 'minor'; });
  }
  for (const st of mains) roles[st] = st === 'Weapons' ? 'weaponsMain' : st === 'Health' ? 'main' : (focus ? 'main' : 'mainEven');
  for (const st of ARMOR_STATS) roles[st] ||= 'minor';
  const rank = { main: 0, mainEven: 0, weaponsMain: 0, weaponsDS: 1, cycle: 2, minor: 3, weaponsLow: 4, none: 5 };
  const order = [...ARMOR_STATS].sort((a, b) => rank[roles[a]] - rank[roles[b]] || (mains.indexOf(a) + 9) % 10 - (mains.indexOf(b) + 9) % 10 || kit(b) - kit(a));
  const utility = (totals) => ARMOR_STATS.reduce((a, st) => a + curveValue(Math.max(0, totals[st] || 0), CURVES[roles[st]]), 0);
  // Linear weights to seed the armor pick before the utility refinement
  const SEED = { main: 10, mainEven: 6, weaponsMain: 10, weaponsDS: 6, cycle: 4, minor: 1.5, weaponsLow: 0.8, none: 0.1 };
  const weights = Object.fromEntries(ARMOR_STATS.map((st) => [st, SEED[roles[st]]]));
  return { roles, order, utility, weights, mains, engine: hasEngine ? engine : null };
}

// Swap armor copies slot by slot while the total stat utility goes up.
function refineArmor(armor, candidates, utility, offset) {
  const total = () => {
    const t = { ...offset };
    for (const p of Object.values(armor)) for (const st of ARMOR_STATS) t[st] = (t[st] || 0) + (p.stats?.[st] || 0);
    return t;
  };
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const [b, list] of Object.entries(candidates)) {
      let bestP = armor[b], bestU = utility(total());
      for (const c of list) {
        if (c === armor[b]) continue;
        const keep = armor[b]; armor[b] = c;
        const u = utility(total());
        if (u > bestU + 1e-6) { bestU = u; bestP = c; }
        armor[b] = keep;
      }
      if (bestP !== armor[b]) { armor[b] = bestP; changed = true; }
    }
    if (!changed) break;
  }
  return armor;
}

// Put a community build's sets ("4x Atheon's Memory", or 2x + 2x) on the slots you own pieces for.
// Tries every split of the 4 open slots and keeps the one that covers the most.
function planSets({ sets, inv, manifest, charId, char, exotic, deburr }) {
  const slots = ARMOR_BUCKETS.filter((b) => b !== exotic.bucket);
  const pool = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && i.def.set && canUse(i, charId));
  const wants = sets.map((s) => {
    // One name can belong to more than one set version: use the one you own the most slots of
    const versions = Object.entries(manifest.sets || {}).filter(([, d]) => deburr(d.name) === deburr(s.name))
      .map(([h]) => ({ h, owned: slots.filter((b) => pool.some((i) => String(i.def.set) === h && i.bucket === b)) }))
      .sort((a, b) => b.owned.length - a.owned.length);
    return { name: s.name, want: Math.min(s.count, slots.length), h: versions[0]?.h, owned: versions[0]?.owned || [] };
  });
  let best = null;
  const walk = (i, pick) => {
    if (i === slots.length) {
      const n = wants.map((_, k) => pick.filter((p) => p === k).length);
      // Whole bonuses first (2 and 4 pieces), then sheer coverage
      const v = n.reduce((a, c) => a + 10 * Math.floor(c / 2) + c, 0);
      if (!best || v > best.v) best = { v, n, pick: [...pick] };
      return;
    }
    walk(i + 1, [...pick, -1]);
    wants.forEach((w, k) => { if (w.owned.includes(slots[i]) && pick.filter((p) => p === k).length < w.want) walk(i + 1, [...pick, k]); });
  };
  walk(0, []);
  return {
    plan: wants.map((w, k) => ({ h: Number(w.h), slots: slots.filter((_, i) => best.pick[i] === k) })).filter((p) => p.slots.length),
    wants: wants.map((w, k) => ({ name: w.name, count: sets[k].count, h: w.h, have: best.n[k] })),
    short: wants.map((w, k) => ({ name: w.name, want: w.want, have: best.n[k] })).filter((x) => x.have < x.want),
  };
}

// The site's own pick for armor slots a posted build leaves open (or that you can't fill with its sets):
// a set you own whose bonuses this build sets off. `posted` is the plan from planSets.
// A posted 2 or 3 pieces can also grow to 4 of the same set. Returns parts like `posted`, marked `site`.
function suggestSets({ posted, inv, manifest, charId, char, exotic, fit, support = () => 0, weights, refine }) {
  const open = ARMOR_BUCKETS.filter((b) => b !== exotic.bucket && !posted.some((p) => p.slots.includes(b)));
  const best = (list) => [...list].sort((a, b) => (statValue(b, weights) - statValue(a, weights)) || (b.gearTier - a.gearTier) || (b.power - a.power))[0];
  const pool = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && canUse(i, charId));
  const pieceOf = new Map(); // set -> slot -> your best copy
  for (const b of ARMOR_BUCKETS) {
    if (b === exotic.bucket) continue;
    for (const h of new Set(pool.filter((i) => i.bucket === b && manifest.sets?.[i.def.set]).map((i) => Number(i.def.set)))) {
      if (!pieceOf.has(h)) pieceOf.set(h, new Map());
      pieceOf.get(h).set(b, best(pool.filter((i) => i.bucket === b && Number(i.def.set) === h)));
    }
  }
  const have = (h) => posted.filter((p) => p.h === h).reduce((a, p) => a + p.slots.length, 0);
  // What going from the posted pieces to `more` extra pieces of a set switches on
  const gain = (h, more) => manifest.sets[h].perks.filter((p) => p.count > have(h) && p.count <= have(h) + more).map((p) => fit(h, p));
  const subsets = (list, n) => (n === 0 ? [[]] : list.flatMap((x, i) => subsets(list.slice(i + 1), n - 1).map((r) => [x, ...r])));
  const singles = [];
  for (const [h, slots] of pieceOf) {
    const free = open.filter((b) => slots.has(b));
    for (let n = 1; n <= free.length; n++) {
      const g = gain(h, n);
      // Every size has to switch on something new, and the last bonus it buys has to work here
      if (!g.length || g[g.length - 1] <= 0 || (n > 1 && gain(h, n - 1).length === g.length)) continue;
      // Bonuses that work here, plus how often creators of similar builds wear that many pieces
      const value = g.reduce((a, v) => a + (v > 0 ? 1 + v : 0), 0) + 12 * support(h, have(h) + n);
      for (const at of subsets(free, n)) singles.push({ parts: [{ h, slots: at, site: true }], value });
    }
  }
  const base = Object.fromEntries(ARMOR_BUCKETS.map((b) => [b, b === exotic.bucket ? exotic : posted.some((p) => p.slots.includes(b))
    ? pieceOf.get(posted.find((p) => p.slots.includes(b)).h)?.get(b) : best(pool.filter((i) => i.bucket === b))]));
  const total = (plan) => {
    const t = { ...(refine?.offset || {}) };
    for (const b of ARMOR_BUCKETS) {
      const part = plan.parts.find((p) => p.slots.includes(b));
      const piece = part ? pieceOf.get(part.h).get(b) : base[b];
      for (const st of ARMOR_STATS) t[st] = (t[st] || 0) + (piece?.stats?.[st] || 0);
    }
    return refine ? refine.utility(t) / 30 : ARMOR_STATS.reduce((a, st) => a + (t[st] || 0) * (weights[st] || 0), 0) / 450;
  };
  let top = null;
  const look = (plan) => { const v = plan.value + total(plan); if (!top || v > top.v) top = { v, plan }; };
  for (const [i, a] of singles.entries()) {
    look(a);
    for (const b of singles.slice(i + 1)) {
      if (a.parts[0].h === b.parts[0].h || a.parts[0].slots.some((s) => b.parts[0].slots.includes(s))) continue;
      look({ parts: [a.parts[0], b.parts[0]], value: a.value + b.value });
    }
  }
  return top?.plan.parts || [];
}

// Slots filled for stats can still land on a set: count what is really worn, so no live bonus goes unlisted.
function countWornSets(res, manifest) {
  const worn = new Map();
  for (const i of Object.values(res.armor)) if (i && !i.exotic && manifest.sets?.[i.def.set]) worn.set(i.def.set, [...(worn.get(i.def.set) || []), i]);
  for (const [h, list] of worn) {
    const set = manifest.sets[h];
    let info = res.setInfo.find((s) => Number(s.h) === Number(h));
    if (!info && list.length < 2) continue;
    if (!info) res.setInfo.push((info = { h, name: set.name, icon: set.icon || list[0].def.icon }));
    info.pieces = list.length;
    info.perks = set.perks.map((p) => ({ ...p, active: list.length >= p.count }));
  }
}

// Pick armor for the 4 non-exotic slots, built around set bonuses.
function chooseArmor(args) {
  const res = chooseArmorBase(args);
  const { refine, exoticCopies, inv, charId, char } = args;
  if (!refine || args.filters.armorMode === 'current') return res;
  const pool = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && canUse(i, charId));
  const candidates = {};
  for (const [b, piece] of Object.entries(res.armor)) {
    if (piece.exotic) { candidates[b] = exoticCopies?.length ? exoticCopies : [piece]; continue; }
    // Stay inside the set plan: a set slot only swaps to another copy from the same set
    const setHash = (res.plan || []).find((part) => part.slots.map(String).includes(String(b)))?.h;
    const list = pool.filter((i) => String(i.bucket) === String(b) && (!setHash || String(i.def.set) === String(setHash)));
    candidates[b] = list.sort((x, y) => statValue(y, args.weights) - statValue(x, args.weights)).slice(0, 40);
  }
  refineArmor(res.armor, candidates, refine.utility, refine.offset);
  countWornSets(res, args.manifest);
  return res;
}
// What the notes check their needs against: elements of the abilities, names equipped, guns (null until picked)
function kitCtx(element, abilities, pieces) {
  const elOf = (kind) => noteFor(abilities.find((a) => a.kind === kind)?.name)?.el || null;
  const names = new Set(pieces.flatMap((p) => p.names || [p.name]).map((n) => n.toLowerCase()));
  const g = noteFor(abilities.find((a) => a.kind === 'grenades')?.name);
  // A grenade that becomes a turret, or only heals, never lands grenade hits or kills
  const conv = pieces.some((p) => (p.names || [p.name]).some((n) => { const x = noteFor(n); return x?.conv && x.links.some((l) => (l.needs?.has || []).every((q) => q.some((y) => names.has(y.toLowerCase())))); }));
  return { el: element, grenThrown: !conv, grenHits: !(g?.nodmg || conv), grenKills: !(g?.nodmg || g?.unsure || conv), gren: elOf('grenades'), mel: elOf('melee'), sup: elOf('supers'), superEl: elOf('supers') || (element === 'prismatic' ? null : element),
    weapons: null, names, start: ['orb', 'armorCharge'] };
}
// What the artifact pick needs to know: everything the build does, what its pieces run on, which way it
// uses Armor Charge, its two main stats, and whether anything in it rewards finishers.
function artifactLive(pieces, reach, ctx, charge, statOrder) {
  const req = pieces.flatMap((p) => (p.names || [p.name]).flatMap((n) => linksOf(noteFor(n, p.text), ctx))).filter((l) => happens(l, reach)).flatMap((l) => l.req);
  return { reach: [...reach], wants: [...new Set(req.flat())].filter((n) => !/^(always|weapon|grenade|melee|super|classAb|finisher)$/.test(n)), charge, focus: statOrder.slice(0, 2),
    finisher: req.some((part) => part.length === 1 && part[0] === 'finisher'), ctx: { ...ctx, names: [...ctx.names] } };
}
const happens = (l, reach) => l.req.every((part) => part.some((n) => reach.has(n)));

function chooseArmorBase({ inv, manifest, charId, char, exotic, filters, kitScore, setFit = () => null, weights, forcedPlan, refine, recentSets = {}, blanks = false }) {
  const slots = ARMOR_BUCKETS.filter((b) => b !== exotic.bucket);
  const equipped = (b) => inv.items.find((i) => i.owner === charId && i.equipped && i.bucket === b);
  const pool = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && canUse(i, charId));
  // Best copy for the stat priorities (ties: higher tier, then power)
  const best = (list) => [...list].sort((a, b) => (statValue(b, weights) - statValue(a, weights)) || (b.gearTier - a.gearTier) || (b.power - a.power))[0];
  const filler = (b) => { if (blanks) return null; const e = equipped(b); return e && !e.exotic ? e : best(pool.filter((i) => i.bucket === b)); };

  const fallback = () => {
    const armor = { [exotic.bucket]: exotic };
    for (const b of slots) { const p = filler(b); if (p) armor[b] = p; }
    return { armor, setInfo: [], plan: null };
  };
  if (filters.armorMode === 'current') return fallback();

  // Which set pieces do we own, per slot?
  const bySet = new Map();
  for (const p of pool) {
    const setHash = p.def.set;
    if (!setHash || !manifest.sets?.[setHash] || !slots.includes(p.bucket)) continue;
    if (!bySet.has(setHash)) bySet.set(setHash, new Map());
    const slotMap = bySet.get(setHash);
    if (!slotMap.has(p.bucket)) slotMap.set(p.bucket, []);
    slotMap.get(p.bucket).push(p);
  }
  if (!bySet.size) return fallback();

  const setValue = (setHash, pieces) => {
    let v = 0;
    for (const perk of manifest.sets[setHash].perks) if (pieces >= perk.count) v += 1 + (setFit(setHash, perk) ?? kitScore(perk.name + ' ' + perk.desc));
    return v;
  };

  // Candidate plans: 4-piece, 2+2, 2+filler
  // A kept or preset set split skips the search
  const forcedOk = forcedPlan && forcedPlan.every((part) => part.slots.every((b) => bySet.get(part.h)?.has(b)));
  const plans = [];
  const entries = forcedOk ? [] : [...bySet.entries()];
  for (const [h, slotMap] of entries) {
    const covered = [...slotMap.keys()];
    if (covered.length >= 4) plans.push({ parts: [{ h, slots: covered.slice(0, 4) }], value: setValue(h, 4) + 1 });
    for (let i = 0; i < covered.length; i++) {
      for (let j = i + 1; j < covered.length; j++) {
        const two = [covered[i], covered[j]];
        plans.push({ parts: [{ h, slots: two }], value: setValue(h, 2) });
        for (const [h2, slotMap2] of entries) {
          if (h2 === h) continue;
          const rest = [...slotMap2.keys()].filter((b) => !two.includes(b));
          if (rest.length >= 2) plans.push({ parts: [{ h, slots: two }, { h: h2, slots: rest.slice(0, 2) }], value: setValue(h, 2) + setValue(h2, 2) });
        }
      }
    }
  }
  if (!plans.length && !forcedOk) return fallback();
  // PvE: a no-set outfit competes too, so a weak set bonus can't drag the stats down
  if (refine && !forcedOk) plans.push({ parts: [], value: 0 });
  // Add how well the actual pieces fit the stat priorities
  for (const plan of plans) {
    if (refine) {
      // PvE: judge the whole outfit by the stat plan (main stat high, cycled ~70, Health worthless)
      const arm = { [exotic.bucket]: exotic };
      for (const part of plan.parts) for (const b of part.slots) arm[b] = best(bySet.get(part.h).get(b));
      for (const b of slots) if (!arm[b]) arm[b] = best(pool.filter((i) => i.bucket === b));
      const t = { ...refine.offset };
      for (const p of Object.values(arm)) if (p) for (const st of ARMOR_STATS) t[st] = (t[st] || 0) + (p.stats?.[st] || 0);
      plan.statU = refine.utility(t);
    } else {
      let fit = 0;
      for (const part of plan.parts) for (const b of part.slots) fit += statValue(best(bySet.get(part.h).get(b)), weights);
      plan.value += fit / 150;
    }
  }
  if (refine && !forcedOk) {
    // Stats decide which plans are allowed (within ~40 utility of the best); set bonuses and a bit of luck pick among them
    const top = Math.max(...plans.map((p) => p.statU));
    for (const p of plans) p.value += (p.statU - top) / 10 - (p.statU < top - 40 ? 100 : 0);
  }
  // Variety: sets used in recent rolls lose a little value
  for (const p of plans) for (const part of p.parts) p.value -= 0.9 * (recentSets[manifest.sets[part.h]?.name] || 0);
  let plan = forcedOk ? { parts: forcedPlan } : pickWeighted(plans, (p) => p.value, refine ? 5 : 6);
  // Luck can land on a plan with slots to spare. If filling them with a set you own (a second pair, or
  // 2 grown to 4) scores at least as well, take it, so a lone set piece never sits where a bonus could.
  if (!forcedOk && !blanks) {
    const holds = (q) => plan.parts.every((a) => q.parts.some((x) => x.h === a.h && a.slots.every((b) => x.slots.includes(b))));
    const size = (q) => q.parts.reduce((a, x) => a + x.slots.length, 0);
    const fuller = plans.filter((q) => size(q) > size(plan) && q.value >= plan.value && holds(q));
    if (fuller.length) plan = pickWeighted(fuller, (q) => q.value, 5);
  }

  const armor = { [exotic.bucket]: exotic };
  const setInfo = [];
  for (const part of plan.parts) {
    const slotMap = bySet.get(part.h);
    for (const b of part.slots) armor[b] = best(slotMap.get(b));
    const set = manifest.sets[part.h];
    // The site can add pieces to a posted set: count them together
    const same = setInfo.find((s) => s.h === part.h);
    if (same) {
      same.pieces += part.slots.length;
      same.perks = set.perks.map((p) => ({ ...p, active: same.pieces >= p.count }));
      continue;
    }
    setInfo.push({
      h: part.h,
      name: set.name,
      icon: set.icon || armor[part.slots[0]]?.def.icon,
      pieces: part.slots.length,
      perks: set.perks.map((p) => ({ ...p, active: part.slots.length >= p.count })),
    });
  }
  for (const b of slots) if (!armor[b]) { const p = filler(b); if (p) armor[b] = p; }
  return { armor, setInfo, plan: plan.parts };
}

// ---- Play loop summary ----
// For a keyword, decide if a piece MAKES it (creates/applies/grants) or USES it (while/against/when).
const MAKE = /(creat|grant|appl|caus|spawn|becom|make|inflict|leav|emit|releas|unleash|gain|trigger)\w*/;
const USE = /(while|when|against|on|defeat\w*|final blows?|kills?|damag\w* to|hits? on)\s+(\w+\s+){0,3}$/;
function roleFor(text, word) {
  const sentences = (text || '').toLowerCase().split(/(?<=[.!?])\s+/);
  let made = false;
  let used = false;
  for (const sen of sentences) {
    const i = (' ' + sen + ' ').indexOf(word);
    if (i === -1) continue;
    const before = (' ' + sen + ' ').slice(0, i);
    if (USE.test(before)) used = true;
    else if (MAKE.test(before)) made = true;
    else used = true;
  }
  return { made, used };
}
const listNames = (arr) => (arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1]);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const STAT_ABILITY = { Grenade: 'grenade', Melee: 'melee', Class: 'class ability', Super: 'super', Weapons: 'weapons', Health: 'survivability' };

function buildSummary({ exotic, element, subclassPlan, links, linkPieces, weapons, reasons, statOrder, setInfo }) {
  const top = links.slice(0, 3);
  const words = top.map((l) => cap(l.word));
  const headline = `${ELEMENT_LABEL[element]} ${words.length ? words.slice(0, 2).join(' + ') + ' ' : ''}build around ${exotic.name}.`;
  const steps = [];

  // 1. Opener: the ability the stats lean into
  const lead = statOrder[0];
  const kindFor = { Grenade: 'grenades', Melee: 'melee', Class: 'class_abilities', Super: 'supers' };
  const ability = subclassPlan.abilities.find((a) => a.kind === kindFor[lead]);
  if (ability) steps.push(`Lead with ${ability.name}. Your stats lean ${lead}, so it comes back fast.`);
  else steps.push(`Your stats lean ${lead} and ${statOrder[1]}, so play around your ${STAT_ABILITY[lead]}.`);

  // 2-4. Keyword chains: who makes it, who cashes in
  const byName = new Map(linkPieces.map((p) => [p.name, p.text]));
  for (const l of top) {
    const makers = [];
    const users = [];
    for (const name of l.pieces) {
      const r = roleFor(byName.get(name), ' ' + l.word.toLowerCase());
      if (r.made) makers.push(name); else if (r.used) users.push(name);
    }
    const K = cap(l.word);
    const isAbility = ['grenade', 'melee', 'super', 'class ability', 'powered melee', 'finisher', 'rift', 'barricade', 'dodge', 'ability energy'].includes(l.word.toLowerCase());
    if (isAbility) steps.push(`${K} is a hub: ${listNames(l.pieces.slice(0, 4))} all key off it, so spam it whenever it's up.`);
    else if (makers.length && users.length) steps.push(`${listNames(makers.slice(0, 3))} ${makers.length > 1 ? 'apply' : 'applies'} ${K}; ${listNames(users.slice(0, 3))} cash${users.length > 1 ? '' : 'es'} in on it.`);
    else if (makers.length) steps.push(`${K} comes from ${listNames(makers.slice(0, 4))}, so it's up almost all the time.`);
    else steps.push(`${listNames(users.slice(0, 4))} all scale off ${K}.`);
  }

  // Weapons
  const ws = Object.entries(weapons);
  const perkWeapon = ws.find(([k]) => reasons[k] && !/^(\w+ damage|god roll)$/.test(reasons[k]));
  const heavy = weapons.power;
  if (perkWeapon) steps.push(`Add-clear with ${perkWeapon[1].name} (${reasons[perkWeapon[0]]}) to keep the loop fed${heavy && heavy !== perkWeapon[1] ? `; swap to ${heavy.name} for majors and bosses` : ''}.`);
  else if (heavy) steps.push(`${heavy.name} handles majors and bosses.`);

  // Sustain
  const sustainWords = ['heal', 'restoration', 'overshield', 'devour', 'woven mail', 'frost armor', 'damage resistance', ' cure'];
  const sustain = linkPieces.filter((p) => wordsIn(p.text, sustainWords).length).map((p) => p.name);
  if (sustain.length) steps.push(`Staying alive: ${listNames([...new Set(sustain)].slice(0, 3))}.`);

  // Set bonus note
  const activeSets = setInfo.filter((s) => s.perks.some((p) => p.active));
  if (activeSets.length) steps.push(`Set bonuses: ${activeSets.map((s) => `${s.name} ${s.pieces}pc (${s.perks.filter((p) => p.active).map((p) => p.name).join(', ')})`).join('; ')}.`);

  return { headline, steps };
}

// Which subclasses an exotic works with. Reads the exotic's own perk for element abilities
// ("Solar grenade"), named abilities/aspects, and mechanics only one subclass makes.
export function makeExoticFit(inv, manifest, charId) {
  const deburr = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ABILITY_KINDS = ['supers', 'grenades', 'melee', 'class_abilities', 'aspects'];
  const abilityEl = new Map(); // ability name -> element (from the elemental subclasses)
  const prismaticOpts = []; // [{ name, kind }]
  let prismaticText = '';
  const shared = new Set(); // in several elements (Empowering Rift, glides): says nothing
  for (const x of inv.items.filter((i) => i.def.type === 16 && i.owner === charId)) {
    const el = subclassElement(x.def);
    let g = {};
    try { g = subclassSockets(x, manifest, inv, charId); } catch { g = {}; }
    for (const kind of ABILITY_KINDS) for (const d of g[kind]?.options || []) {
      if (el === 'prismatic') { prismaticOpts.push({ name: lc(d.name).trim(), kind }); prismaticText += ' ' + lc(fullText(manifest, d.hash)); }
      else if (el && d.name) { const k = lc(d.name).trim(); if (shared.has(k) || (abilityEl.has(k) && abilityEl.get(k) !== el)) { shared.add(k); abilityEl.delete(k); } else abilityEl.set(k, el); }
    }
    if (el === 'prismatic') for (const d of g.fragments?.options || []) prismaticText += ' ' + lc(fullText(manifest, d.hash));
  }
  const KIND_WORD = { grenade: 'grenades', melee: 'melee', super: 'supers', 'class abilit': 'class_abilities', aspect: 'aspects' };
  const exoticNeeds = new Map();
  const needsOf = (ex) => {
    if (exoticNeeds.has(ex.hash)) return exoticNeeds.get(ex.hash);
    const t = lc(exoticPerks(ex, manifest) || itemPerkText(ex, manifest));
    const reqs = [];
    for (const m of t.matchAll(/\b(arc|solar|void|stasis|strand)\s+(grenade|melee|super|class abilit|abilit|aspect|subclass)/g)) reqs.push({ el: m[1], kind: KIND_WORD[m[2]] || null });
    for (const [name, el] of abilityEl) if (name.length > 4 && t.includes(' ' + name)) reqs.push({ el, name });
    // Hand-checked overrides (Colin): Nezarec's Sin = Void, or Prismatic built around Void
    const OVERRIDE = { "nezarec's sin": [{ el: 'void', kind: null }] };
    const ov = OVERRIDE[deburr(ex.name)];
    if (ov) { exoticNeeds.set(ex.hash, ov); return ov; }
    // Mechanics only one subclass makes (Briarbinds = Void Souls from Child of the Old Gods)
    for (const [word, el] of SUBCLASS_MECHANICS) if (t.includes(word)) reqs.push({ el, word });
    // Every effect waits on going invisible (Gyrfalcon's Hauberk): the subclass has to make you invisible
    const ls = notedPerks(ex, manifest).concat(ex.name).flatMap((n) => noteFor(n)?.links || []);
    if (ls.length && ls.every((l) => l.when.split('+').includes('invis'))) reqs.push({ el: 'void', word: 'invisib' });
    exoticNeeds.set(ex.hash, reqs);
    return reqs;
  };
  const exoticFits = (ex, x) => {
    const reqs = needsOf(ex);
    if (!reqs.length) return true;
    if (x.element !== 'prismatic') return reqs.some((r) => r.el === x.element);
    // Prismatic: has the named ability, or an ability of that element and kind
    return reqs.some((r) => (r.word ? prismaticText.includes(r.word) : prismaticOpts.some((o) => (r.name ? o.name === r.name : abilityEl.get(o.name) === r.el && (!r.kind || o.kind === r.kind)))));
  };
  exoticFits.needs = needsOf;
  return exoticFits;
}

// Known vs equipped ability names (lowercase) for the loop parser.
export function abilityNamesFor(subItem, plan, manifest, inv, charId) {
  let g = {};
  try { g = subclassSockets(subItem, manifest, inv, charId); } catch { g = {}; }
  const known = new Set(['grapple']);
  for (const k of ['grenades', 'melee', 'class_abilities', 'supers']) for (const d of g[k]?.options || []) if (d.name) known.add(d.name.toLowerCase());
  const equipped = new Set([...(plan.abilities || []), ...(plan.aspects || [])].map((a) => (a.name || '').toLowerCase()));
  // "Grapple" is a grenade; "your grapple melee" needs it equipped
  return { known: [...known], equipped };
}

/**
 * Roll a build.
 * inv: { characters, items }  charId: target character
 * locks: { exotic, subclass, kinetic, energy, power } booleans
 * previous: last build (used for locked slots)
 * score: wishlist scorer   filters: see DEFAULT_FILTERS
 */
// Map a weapon to the sim's type ids and look up its fit (0..1) for this boss.
const SIM_IDS = { 'rocket launcher': 'rocket', 'linear fusion rifle': 'linearfusion', 'machine gun': 'machinegun', 'sword': 'sword',
  'grenade launcher': 'grenadelauncher', 'sniper rifle': 'sniper', 'shotgun': 'shotgun', 'fusion rifle': 'fusion', 'trace rifle': 'trace',
  'glaive': 'glaive', 'combat bow': 'bow' };
export function weaponFitFor(w, weaponFit) {
  if (!weaponFit) return null;
  const ammo = w.def.ammo;
  let id = SIM_IDS[(w.def.typeName || '').toLowerCase()];
  if (!id) return null;
  if (ammo === 3) {
    if (['bow', 'fusion', 'sniper', 'trace'].includes(id)) id = 'heavy' + id;
    return weaponFit.heavy?.[id] ?? 0.3;
  }
  if (ammo === 2) return weaponFit.special?.[id] ?? 0.3;
  return null;
}

export function rollBuild({ inv, manifest, charId, locks = {}, previous = null, score, filters = DEFAULT_FILTERS, statPriority = null, keepSets = false, statFocus = true, encounter = null, goal = null, forced = null, recentSets = {}, recentThemes = {} }) {
  filters = { ...DEFAULT_FILTERS, ...filters };
  const mode = filters.mode === 'pvp' ? 'pvp' : 'pve';
  // Encounter tuning (Activities tab): what the fight needs pulls the whole roll toward it.
  // A build goal (Add clear, Boss DPS, Melee...) works in PvE and PvP.
  const enc = mergeProfiles(mode === 'pve' ? encounter : null, goal);
  const J = enc?.jobs || { dps: 0, adclear: 0, survival: 0 };
  const deburr = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ENC_WORDS = {
    survival: ['heal', 'restoration', ' cure', 'overshield', 'woven mail', 'frost armor', 'damage resistance', 'well of radiance', 'ward of dawn', 'barricade', 'rift', 'invisib', 'devour'],
    adclear: ['volatile', 'jolt', 'chain', 'ignit', 'scorch', 'unravel', 'shatter', 'explo', 'threadling', 'sunspot', 'kills', 'nearby', 'area'],
    dps: ['weapon damage', 'radiant', 'amplified', 'weaken', 'super damage', 'damage bonus', 'increased damage', 'boss'],
  };
  const encScore = (text) => {
    if (!enc) return 0;
    const t = lc(text);
    let v = 0;
    for (const [job, words] of Object.entries(ENC_WORDS)) v += J[job] * words.filter((w) => t.includes(w)).length;
    v += (enc.words || []).filter((w) => t.includes(w)).length * 3;
    return v;
  };
  const DPS_TYPES = ['Rocket Launcher', 'Linear Fusion Rifle', 'Sniper Rifle', 'Grenade Launcher', 'Sword', 'Fusion Rifle'];
  const CLEAR_TYPES = ['Auto Rifle', 'Submachine Gun', 'Machine Gun', 'Trace Rifle', 'Pulse Rifle', 'Grenade Launcher', 'Hand Cannon', 'Sidearm'];
  const encWeaponScore = (w) => {
    if (!enc) return 0;
    const t = w.def.typeName;
    let v = 0;
    if (DPS_TYPES.includes(t)) v += 3 * J.dps * (w.bucket === BUCKETS.power ? 1.5 : 1);
    if (CLEAR_TYPES.includes(t)) v += 2.5 * J.adclear;
    if (enc.prefer.includes(t)) v += enc.preferBoost || 3;
    if (enc.avoid.includes(t)) v -= 6;
    if (w.exotic && enc.exotics.some((n) => deburr(w.name) === deburr(n))) v += 5;
    // Boss-specific damage fit (sim thread's encounter-weapons table), heavy and special
    const fit = weaponFitFor(w, enc.weaponFit);
    if (fit != null) v += (w.def.ammo === 3 ? 9 : 5) * fit - (fit < 0.5 ? 2 : 0);
    return v;
  };
  const char = inv.characters.find((c) => c.id === charId);
  if (!char) throw new Error('Character not found');
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const keep = (key) => locks[key] && previous && previous.charId === charId;
  // A preset build (e.g. the simulator's solo-dungeon pick) names the pieces it wants
  const FORCE_KEYS = { supers: 'super', grenades: 'grenade', melee: 'melee', class_abilities: 'class', movement: 'movement' };
  // strict = a full community build (Solid Builds tab): use exactly its pieces. A gun or armor slot it doesn't cover
  // (not posted, or you don't own the piece) stays blank. `swaps` records what couldn't be used, for tests; it isn't shown.
  const strict = Boolean(forced?.strict);
  const presetWhy = forced?.reason || 'the preset you picked uses it';
  const swaps = [];
  const swap = (slot, want, got, note) => swaps.push({ slot, want, got: got || '', note });
  const forcedNames = (kind) => {
    if (!forced) return [];
    if (kind === 'aspects' || kind === 'fragments') return (forced[kind] || []).map(deburr);
    return forced[FORCE_KEYS[kind]] ? [deburr(forced[FORCE_KEYS[kind]])] : [];
  };
  const forcedBonus = (kind, d) => (forcedNames(kind).includes(deburr(d.name)) ? 1e5 : 0);

  // ---- 0. Subclasses on this character, and which element each ability belongs to
  let subclasses = inv.items.filter((i) => i.def.type === 16 && i.owner === charId)
    .map((s) => ({ item: s, element: subclassElement(s.def) })).filter((s) => s.element);
  if (filters.element !== 'any') subclasses = subclasses.filter((s) => s.element === filters.element);
  if (forced?.subclass) {
    const want = deburr(forced.subclass).replace(/ (warlock|hunter|titan)$/, '');
    const f = subclasses.filter((s) => deburr(s.item.name).includes(want));
    if (f.length) subclasses = f;
    else if (strict) throw new Error(`This build needs ${forced.subclass}, and this character doesn't have it.`);
  }
  const exoticFits = makeExoticFit(inv, manifest, charId);

  // Reasons by piece name. A kept piece keeps its old reason (armor re-pick) or says it was locked.
  const why = {};
  const because = (name, reason) => { if (name && reason) (why[name] ||= new Set()).add(reason); };
  const kept = (name) => because(name, keepSets ? (previous?.why?.[name] || 'kept from your last roll') : 'you locked it');

  // ---- 1. Exotic armor anchor
  let exotic = keep('exotic') ? byId.get(previous.exoticId) : null;
  if (exotic) kept(exotic.name);
  if (!exotic) {
    let list = exoticArmorFor(inv, charId);
    if (filters.exotic !== 'any') {
      const wantName = manifest.items[filters.exotic]?.name;
      list = list.filter((e) => String(e.hash) === String(filters.exotic) || e.name === wantName);
    }
    if (forced?.exotic) { const f = list.filter((e) => deburr(e.name) === deburr(forced.exotic)); if (f.length) list = f; }
    // Subclass already settled (fresh-subclass reroll or a preset): only exotics that work with it
    if (forced?.subclass && subclasses.length === 1) { const f = list.filter((e) => exoticFits(e, subclasses[0])); if (f.length) list = f; }
    else if (filters.element !== 'any') { const f = list.filter((e) => subclasses.some((x) => exoticFits(e, x))); if (f.length) list = f; }
    if (strict && !list.some((e) => deburr(e.name) === deburr(forced.exotic))) throw new Error(`This build needs ${forced.exotic}, and this character can't use one right now.`);
    if (!list.length) throw new Error(filters.exotic !== 'any' ? 'That exotic isn\'t available to this character.' : `No exotic armor found for your ${char.className}.`);
    // Community PvE/PvP lean scales every candidate (Nighthawk leans PvE, Knucklehead PvP)
    const mw = (e) => exoticModeWeight(e.name, mode);
    exotic = enc
      ? pickWeighted(list, (e) => (encScore(itemPerkText(e, manifest)) + 1) * mw(e) + (enc.exotics.some((n) => deburr(e.name) === deburr(n)) ? 8 : 0), 6) || list[0]
      : (() => { const ws = list.map(mw); let r = Math.random() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; } return list[0]; })();
    const rated = mode === 'pvp' ? 'PvP' : 'PvE';
    because(exotic.name, list.length === 1 ? (filters.exotic !== 'any' ? 'you chose it in Filters' : forced?.exotic ? presetWhy : 'the only exotic you own that works here')
      : `random out of ${list.length}${forced?.subclass && subclasses.length === 1 ? ` that work with ${subclasses[0].item.name}` : ''}, weighted toward exotics rated well for ${rated}${enc ? ` and suited to ${encounter && mode === 'pve' ? encounter.label || 'this fight' : goal?.label || 'your goal'}` : ''}`);
  }
  const exoticText = itemPerkText(exotic, manifest);
  const exoticWords = wordsIn(exoticText, ALL_WORDS);
  // A class item's effects are its two spirits, so their notes count as the exotic's own
  const exoticPiece = { name: exotic.name, names: [...new Set([exotic.name, ...notedPerks(exotic, manifest)])], kind: 'Exotic armor', text: exoticText };
  // Exotics that name a specific ability (Sanguine Alchemy -> Rift) must get it.
  const exoticCore = (fullText(manifest, exotic.hash) + ' ' + exoticPerks(exotic, manifest)).toLowerCase();
  const namedOptions = (kind, options) => {
    const hit = (needle) => needle && new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(exoticCore);
    return options.filter((d) => {
      const n = (d.name || '').toLowerCase();
      if (hit(n)) return true;
      if (kind === 'class_abilities') { const last = n.split(/\s+/).pop(); return ['rift', 'barricade', 'dodge'].includes(last) && hit(last); }
      return false;
    });
  };

  // ---- 2. Subclass
  // Only subclasses the exotic actually works with (Sunbracers = Solar grenades: Solar, or
  // Prismatic if it has a Solar grenade). Exotics that name no element ability fit anything.
  { const fit = subclasses.filter((x) => exoticFits(exotic, x)); if (fit.length) subclasses = fit; }
  if (exotic.bucket === BUCKETS.classItem) {
    // Exotic class items (Solipsism) are Prismatic's own exotic
    const pr = subclasses.filter((x) => x.element === 'prismatic');
    if (pr.length && Math.random() < 0.75) subclasses = pr;
  }
  let sub = keep('subclass') ? subclasses.find((s) => s.item.id === previous.subclass?.id) : null;
  if (!sub) {
    const scoreEl = (el) => el === 'prismatic'
      ? wordsIn(exoticText, PRISMATIC_WORDS).length * 3 + 0.6
      : wordsIn(exoticText, ELEMENT_WORDS[el]).length * 2;
    const namesAbility = (s) => {
      try {
        return Object.entries(subclassSockets(s.item, manifest, inv, charId))
          .some(([k, g]) => k !== 'fragments' && namedOptions(k, g.options).length);
      } catch { return false; }
    };
    sub = pickWeighted(subclasses, (s) => scoreEl(s.element) + (namesAbility(s) ? 6 : 0), 2);
    if (!sub) throw new Error(filters.element !== 'any' ? `No ${ELEMENT_LABEL[filters.element]} subclass on this character.` : 'No subclasses found on this character.');
  }
  const element = sub.element;
  const elementWords = element === 'prismatic'
    ? [...PRISMATIC_WORDS, ...Object.values(ELEMENT_WORDS).flat()]
    : ELEMENT_WORDS[element];

  // ---- 2b. Keyword theme: something this subclass can make, ideally what the exotic talks about
  let keyTheme = keep('subclass') && previous.keyTheme ? THEMES.find((t) => t.id === previous.keyTheme.id) : null;
  if (!keyTheme) {
    let groupsT = {};
    try { groupsT = subclassSockets(sub.item, manifest, inv, charId); } catch { groupsT = {}; }
    const KINDL = { grenades: 'Grenade', melee: 'Melee', class_abilities: 'Class ability', supers: 'Super', aspects: 'Aspect', fragments: 'Fragment' };
    const optText = (kind) => (groupsT[kind]?.options || []).map((d) => ({ name: d.name, kind: KINDL[kind], text: fullText(manifest, d.hash) }));
    const core = ['grenades', 'melee', 'class_abilities', 'aspects', 'supers'].flatMap(optText);
    const frags = optText('fragments');
    const exRole = (t) => themeRole(exoticPiece, t);
    const cands = THEMES.filter((t) => element === 'prismatic' || t.el === element || exRole(t).make + exRole(t).use > 0).map((t) => {
      const makers = core.filter((o) => themeRole(o, t).make).length;
      const fragMakers = frags.filter((o) => themeRole(o, t).make).length;
      const users = [...core, ...frags].filter((o) => themeRole(o, t).use).length;
      const ex = exRole(t);
      const encFit = enc ? encScore(t.label) * 0.5 : 0;
      // Needs a real source (an ability/aspect, or the exotic) and something that pays it off
      if (!makers && !ex.make && fragMakers < 2) return null;
      const exEls = element === 'prismatic' ? new Set((exoticFits.needs(exotic) || []).map((r) => r.el)) : null;
      const elLean = exEls?.has(t.el) ? 3 : 0; // Prismatic + Void exotic -> Void themes
      const sc = elLean + Math.min(makers, 4) * 1.2 + Math.min(fragMakers, 3) * 0.5 + Math.min(users, 4) * 0.6 + ex.make * 3 + ex.use * 2.5 + encFit - 1.5 * (recentThemes[t.id] || 0);
      return { t, sc };
    }).filter(Boolean);
    // A full preset (solo pick) brings its own kit; a subclass-only nudge still gets a theme
    // The exotic steers (Colin 2026-12-17): mostly pick a theme the exotic's own perk makes or uses
    const exCands = cands.filter((c) => { const r = exRole(c.t); return r.make + r.use > 0; });
    const pool = exCands.length && Math.random() < 0.8 ? exCands : cands;
    keyTheme = (forced?.aspects?.length ? null : pickWeighted(pool, (c) => c.sc, 4)?.t) || null;
  }

  const exoticThemeWords = [...new Set([...exoticWords, ...elementWords])];
  const exoticScore = (text) => {
    let s = 0;
    for (const w of wordsIn(text, exoticThemeWords)) s += exoticWords.includes(w) ? 2 : 1;
    return s;
  };

  // ---- 3. Subclass kit
  let subclassPlan;
  if (keep('subclass') && previous.subclass) {
    subclassPlan = previous.subclass;
    for (const x of [...(subclassPlan.abilities || []), ...(subclassPlan.aspects || []), ...(subclassPlan.fragments || [])]) kept(x.name);
  } else {
    const groups = subclassSockets(sub.item, manifest, inv, charId);
    const knownAb = ['grapple', ...['grenades', 'melee', 'class_abilities', 'supers'].flatMap((k) => (groups[k]?.options || []).map((d) => (d.name || '').toLowerCase()))];
    const soFar = () => ({ known: knownAb, equipped: new Set([...plan.abilities, ...plan.aspects].map((a) => (a.name || '').toLowerCase())) });
    const KINDL = { grenades: 'Grenade', melee: 'Melee', class_abilities: 'Class ability', supers: 'Super' };
    // The parts of the score that actually counted for this piece, biggest first
    const kitReason = (d, kind, { named = false, options = 2, topN = 3, extra = [], abilities = null, current = false } = {}) => {
      const t = fullText(manifest, d.hash);
      if (forcedBonus(kind, d)) return presetWhy;
      if (named) return `${exotic.name} names it`;
      if (options <= 1) return 'the only option';
      const parts = [];
      const r = themeRole({ name: d.name, text: t }, keyTheme, abilities);
      if (r.make || r.use) parts.push([1.5 * (r.make * 3 + r.use * 1.5), `${r.make && r.use ? 'makes and uses' : r.make ? 'makes' : 'uses'} ${keyTheme.label}, the theme the roller chose`]);
      const ex = wordsIn(t, exoticWords); if (ex.length) parts.push([2 * ex.length, `mentions ${wordList(t, ex)}, like ${exotic.name} does`]);
      const el = wordsIn(t, exoticThemeWords).filter((w) => !exoticWords.includes(w)); if (el.length) parts.push([el.length, `mentions ${wordList(t, el)}, ${element === 'prismatic' ? 'which counts for Prismatic' : `which counts as ${ELEMENT_LABEL[element]}`}`]);
      const ax = wordsIn(t, extra); if (ax.length) parts.push([ax.length, `shares ${wordList(t, ax)} with your aspects`]);
      const e = encScore(t); if (e > 0) parts.push([e, `suits ${encounter && mode === 'pve' ? encounter.label || 'this fight' : goal?.label || 'your goal'}`]);
      parts.sort((a, b) => b[0] - a[0]);
      if (!parts.length) return current ? 'random, and it was already equipped. Nothing matched' : `random out of ${Math.min(options, topN)}, nothing matched`;
      return parts.slice(0, 2).map((x) => x[1]).join(', and ');
    };
    // A community build's own aspects and fragments, in its order. One you haven't unlocked is
    // replaced by the option that fits the exotic best.
    const exactPicks = (kind, label, options, max) => {
      const names = [...new Set((forced[kind] || []).map(deburr))];
      const got = names.map((n) => options.find((d) => deburr(d.name) === n));
      const out = got.filter(Boolean).slice(0, max);
      names.forEach((n, i) => {
        const want = forced[kind].find((x) => deburr(x) === n);
        if (got[i]) { if (!out.includes(got[i])) swap(label, want, '', 'your aspects have no slot left for it'); return; }
        const next = out.length < max ? options.filter((d) => !out.includes(d) && !got.includes(d)).sort((a, b) => exoticScore(fullText(manifest, b.hash)) - exoticScore(fullText(manifest, a.hash)))[0] : null;
        if (next) out.push(next);
        swap(label, want, next?.name, 'not unlocked on your subclass');
      });
      return out;
    };
    const plan = { id: sub.item.id, name: sub.item.name, element, abilities: [], aspects: [], fragments: [], groups: {} };
    for (const [kind, g] of Object.entries(groups)) {
      plan.groups[kind] = g.indexes;
      const named = kind === 'fragments' ? [] : namedOptions(kind, g.options);
      if (kind === 'aspects') {
        const picks = strict ? exactPicks('aspects', 'Aspect', g.options, g.indexes.length) : pickTopDistinct(g.options, (d) => { const t = fullText(manifest, d.hash); return exoticScore(t) + encScore(t) + 1.5 * themeFit({ name: d.name, text: t }, keyTheme, plan.abilities.length ? soFar() : null) + (named.includes(d) ? 50 : 0) + forcedBonus('aspects', d); }, g.indexes.length, 5);
        for (const d of picks) because(d.name, kitReason(d, 'aspects', { named: named.includes(d), options: g.options.length, topN: 5, abilities: plan.abilities.length ? soFar() : null }));
        plan.aspects = picks.map((d) => ({ hash: d.hash, name: d.name, cap: d.cap || 0 }));
      } else if (kind !== 'fragments') {
        const idx = g.indexes[0];
        const current = sub.item.sockets[idx]?.plug;
        const forcedOne = g.options.find((d) => forcedBonus(kind, d));
        const wantOne = strict && FORCE_KEYS[kind] && forced[FORCE_KEYS[kind]];
        const best = forcedOne || pickWeighted(named.length ? named : g.options, (d) => { const t = fullText(manifest, d.hash); return exoticScore(t) + encScore(t) + 1.5 * themeFit({ name: d.name, text: t }, keyTheme) + (d.hash === current ? 0.5 : 0); }, 3);
        if (best) because(best.name, kitReason(best, kind, { named: named.includes(best), options: (named.length ? named : g.options).length, current: best.hash === current }));
        if (best) plan.abilities.push({ kind, index: idx, hash: best.hash, name: best.name });
        if (wantOne && !forcedOne) swap(KINDL[kind] || 'Movement', wantOne, best?.name, 'not unlocked on your subclass');
      }
    }
    const frag = groups.fragments;
    if (frag) {
      const capacity = Math.min(plan.aspects.reduce((a, b) => a + b.cap, 0) || frag.indexes.length, frag.indexes.length);
      // Fragments are scored against the exotic AND the chosen aspects
      const aspectWords = wordsIn(plan.aspects.map((a) => fullText(manifest, a.hash)).join(' '), ALL_WORDS);
      // Picked one at a time: a fragment only counts if the exotic, abilities, aspects or an earlier
      // fragment sets it off. Orbs are assumed (every build gets a mod that makes them).
      const have = [exoticPiece, ...plan.aspects, ...plan.abilities].map((x) => ({ name: x.name, names: x.names, text: x.hash ? fullText(manifest, x.hash) : x.text || '', kind: x.kind }));
      const c0 = kitCtx(element, plan.abilities, have);
      const reachWith = (extra) => buildEdges([...have, ...extra], null, null, c0).reach;
      const noteOf = (d) => noteFor(d.name, fullText(manifest, d.hash));
      const isDead = (n, reach) => Boolean(n?.links.length) && !linksOf(n, c0).some((l) => happens(l, reach));
      const pickLive = () => {
        const out = []; let left = [...frag.options];
        while (out.length < capacity && left.length) {
          const got = out.map((d) => ({ name: d.name, text: fullText(manifest, d.hash), kind: 'Fragment' }));
          const reach = reachWith(got);
          const stuck = have.filter((p) => p.name !== exoticPiece.name && isDead(noteFor(p.name, p.text), reach)); // aspects still waiting for a trigger
          const live = left.filter((d) => !isDead(noteOf(d), reach) || forcedBonus('fragments', d));
          const pick = pickWeighted(live.length ? live : left, (d) => {
            const t = fullText(manifest, d.hash); const n = noteOf(d); const r = n ? liveRole(n, keyTheme, c0, reach) : { make: 0, use: 0 };
            let s = exoticScore(t) + wordsIn(t, aspectWords).length + encScore(t) + 1.2 * (r.make * 3 + r.use * 1.5) + forcedBonus('fragments', d);
            if (stuck.length) { const more = reachWith([...got, { name: d.name, text: t, kind: 'Fragment' }]); if (stuck.some((p) => !isDead(noteFor(p.name, p.text), more))) s += 12; }
            return s;
          }, 7);
          out.push(pick); left = left.filter((x) => x !== pick);
        }
        return out;
      };
      const picks = strict ? exactPicks('fragments', 'Fragment', frag.options, capacity) : pickLive();
      for (const d of picks) because(d.name, kitReason(d, 'fragments', { options: frag.options.length, topN: 7, extra: aspectWords.filter((w) => !exoticThemeWords.includes(w)), abilities: soFar() }));
      plan.fragments = picks.map((d) => ({ hash: d.hash, name: d.name }));
      plan.fragmentCapacity = capacity;
      plan.emptyFragment = sub.item.def.sockets?.[frag.indexes[0]]?.initial || 0;
    }
    subclassPlan = plan;
  }

  // ---- 4. Kit theme: everything the exotic + subclass kit talks about
  const iconOf = (h) => manifest.items[h]?.icon;
  const KIND = { supers: 'Super', grenades: 'Grenade', melee: 'Melee', class_abilities: 'Class ability', movement: 'Movement' };
  const kitPieces = [
    { ...exoticPiece, icon: exotic.def.icon },
    ...subclassPlan.aspects.map((a) => ({ name: a.name, text: fullText(manifest, a.hash), icon: iconOf(a.hash), kind: 'Aspect' })),
    ...subclassPlan.fragments.map((f) => ({ name: f.name, text: fullText(manifest, f.hash), icon: iconOf(f.hash), kind: 'Fragment' })),
    ...subclassPlan.abilities.map((a) => ({ name: a.name, text: fullText(manifest, a.hash), icon: iconOf(a.hash), kind: KIND[a.kind] || 'Ability' })),
  ];
  const kitText = kitPieces.map((p) => p.text).join(' ');
  const kitWords = [...new Set([...wordsIn(kitText, ALL_WORDS), ...elementWords])];
  const kitScore = (text) => {
    let s = 0;
    for (const w of wordsIn(text, kitWords)) s += exoticWords.includes(w) ? 2 : 1;
    return s;
  };

  // What this kit can set off, before guns are known. ctx is what the notes check their needs against.
  const ctx = kitCtx(element, subclassPlan.abilities, kitPieces);
  const kitReach = buildEdges(kitPieces, null, null, ctx).reach;
  // A set bonus the kit sets off is worth more; one that never triggers is worth less.
  const COMFORT = new Set(['handling', 'reload', 'swap', 'radar', 'flinch', 'move']);
  const modByName = (name) => Object.values(manifest.items).find((d) => d.type === 19 && /^enhancements/.test(d.pc || '') && deburr(d.name) === deburr(name));
  const setFit = (setHash, perk) => {
    const n = noteFor(`${manifest.sets[setHash].name} ${perk.count}pc`);
    if (!n?.links.length) return null; // no definition: fall back to matching words
    const ls = linksOf(n, ctx).filter((l) => happens(l, kitReach) || (l.req.flat().some((x) => x === 'orb' || x === 'armorCharge')));
    if (!ls.length) return -2;
    // Faster handling, radar and the like are nice to have, never a reason to pick a set
    if (ls.every((l) => COMFORT.has(l.to))) return 0;
    // Only works with a gun of an element this build has no other reason to carry
    const anyType = { ...n, links: n.links.map((l) => ({ ...l, needs: Object.fromEntries(Object.entries(l.needs || {}).filter(([k]) => k !== 'wep')) })) };
    if (!linksOf(anyType, { ...ctx, weapons: [{ el: ctx.superEl || element, ammo: 1 }] }).length) return -1;
    const node = keyTheme && themeNode(keyTheme);
    const plain = /^(always|weapon|grenade|melee|super|classAb|finisher|orb|armorCharge)$/;
    const own = ls.some((l) => l.req.flat().some((x) => !plain.test(x) && kitReach.has(x))); // set off by this kit's own keywords
    const refills = ls.some((l) => /En$/.test(l.to));
    return 1 + (own ? 2 : 0) + (refills ? 2 : 0) + (ls.some((l) => l.to === node || l.from === node) ? 3 : 0);
  };

  // ---- 5. Armor with set bonuses, best copies for the stat priorities
  // The encounter's main job always sets the #1 stat; the rest follow the kit.
  const topJob = enc ? Object.entries(J).sort((a, b) => b[1] - a[1])[0][0] : null;
  const fragOffset = {};
  for (const f of subclassPlan.fragments || []) for (const [st, v] of Object.entries(manifest.items[f.hash]?.stats || {})) fragOffset[st] = (fragOffset[st] || 0) + v;
  const kitAbilities = abilityNamesFor(sub.item, subclassPlan, manifest, inv, charId);
  const engine = themeEngine(kitPieces, keyTheme, kitAbilities);
  const exPerks = exotic.sockets.map((s) => manifest.items[s.plug]).filter((d) => d?.name && (/intrinsics$/.test(d.pc || '') || /^Spirit of/.test(d.name))).map((d) => d.name);
  const lead = mode === 'pve' ? exoticStat({ name: exotic.name, perks: exPerks }, kitPieces.filter((p) => p.name !== exotic.name).map((p) => ({ name: p.name, kind: p.kind })), element) : null;
  let pvePlan = mode === 'pve' ? pveStatPlan({ kitText, enc, statPriority: statPriority && statPriority.length === ARMOR_STATS.length ? statPriority : null, focus: statFocus, engine, lead }) : null;
  const autoOrder = pvePlan ? pvePlan.order : autoStatPriority(kitText, mode, enc ? {
    Weapons: 6 * J.dps + 1.5 * J.adclear + (topJob === 'dps' ? 100 : 0),
    Super: 3 * J.dps,
    Grenade: 4 * J.adclear + (topJob === 'adclear' ? 100 : 0),
    Class: 2.5 * J.adclear + 1.5 * J.survival,
    Health: 5 * J.survival + (topJob === 'survival' ? 100 : 0),
    ...(enc.topStat ? { [enc.topStat]: 250 } : {}),
  } : null);
  const statOrder = pvePlan ? pvePlan.order : (statPriority && statPriority.length === ARMOR_STATS.length ? statPriority : autoOrder);
  // Why the top stat is on top (shown next to the stat mods)
  const top = statOrder[0];
  const statWhy = statPriority && statPriority.length === ARMOR_STATS.length ? `you put ${top} first`
    : enc?.topStat === top ? `${encounter && mode === 'pve' ? encounter.label || 'this fight' : goal?.label || 'your goal'} puts ${top} first`
      : topJob === 'dps' && ['Weapons', 'Super'].includes(top) ? `boss damage puts ${top} first`
        : pvePlan && lead === top ? `${exotic.name} runs on ${top}`
        : pvePlan?.engine ? `the roller chose ${keyTheme.label} as the theme and ranked ${top} first for it`
          : `the kit's text mentions ${top} most`;
  const weights = pvePlan ? pvePlan.weights : weightsFor(statOrder, statFocus);
  const exoticCopies = inv.items.filter((i) => i.name === exotic.name && i.def.type === 2 && canUse(i, charId));
  if (!keep('exotic') || keepSets) {
    exotic = [...exoticCopies].sort((a, b) => statValue(b, weights) - statValue(a, weights))[0] || exotic;
  }
  const refineFor = (plan) => (plan ? { utility: plan.utility, offset: fragOffset } : null);
  let presetPlan = null;
  let setBox = null; // the Armor set card: what the creator posted, and what the site adds
  if (strict) {
    const p = planSets({ sets: forced.sets || [], inv, manifest, charId, char, exotic, deburr });
    // The posted guns decide which set bonuses can go off
    const guns = (forced.weapons || []).filter(Boolean).map((name) => {
      const mine = inv.items.find((i) => i.def.type === 3 && deburr(i.name) === deburr(name));
      const def = mine?.def || Object.values(manifest.items).find((d) => d.type === 3 && deburr(d.name) === deburr(name));
      return def && { el: DAMAGE[mine?.damage ?? def.dmg] || 'kinetic', type: def.typeName, types: mine ? gunTypes(mine, manifest) : [def.typeName], ammo: def.ammo };
    }).filter(Boolean);
    const gunCtx = { ...ctx, weapons: guns.length ? guns : null };
    const goes = (l) => happens(l, kitReach) || l.req.flat().some((x) => x === 'orb' || x === 'armorCharge');
    const fit = (h, perk) => {
      const n = noteFor(`${manifest.sets[h].name} ${perk.count}pc`);
      if (n?.links.length && !linksOf(n, gunCtx).some(goes)) return -2;
      return setFit(h, perk) ?? kitScore(perk.name + ' ' + perk.desc);
    };
    const usedBy = (h) => forced.setSupport?.[deburr(manifest.sets[h].name)];
    const support = (h, pieces) => (pieces >= 4 ? usedBy(h)?.four : usedBy(h)?.two) || 0;
    const extra = suggestSets({ posted: p.plan, inv, manifest, charId, char, exotic, fit, support, weights, refine: refineFor(pvePlan) });
    presetPlan = p.plan; // the site's suggestion stays a suggestion: it's never worn
    const nameOf = (h) => manifest.sets[h].name;
    for (const x of p.short) swap('Armor set', `${x.want}x ${x.name}`, x.have ? `${x.have}x ${x.name}` : '', x.have ? `you can fill ${x.have} of ${x.want} slots with it` : 'you have no usable pieces');
    const iconFor = (h) => manifest.sets[h]?.icon || Object.values(manifest.items).find((d) => Number(d.set) === Number(h) && d.type === 2 && d.classType === char.classType && d.icon)?.icon || '';
    const count = (plan, h) => plan.filter((x) => Number(x.h) === Number(h)).reduce((a, x) => a + x.slots.length, 0);
    const perksOf = (h) => (manifest.sets[h]?.perks || []).map((k) => ({ count: k.count, name: k.name, desc: k.desc }));
    // Pieces of a posted set you own but can't wear here, and what is in the way
    const stuck = (w) => {
      const mine = inv.items.filter((i) => i.def.type === 2 && !i.exotic && i.classType === char.classType && manifest.sets?.[i.def.set] && deburr(manifest.sets[i.def.set].name) === deburr(w.name));
      return ARMOR_BUCKETS.filter((b) => mine.some((i) => i.bucket === b) && !p.plan.some((x) => Number(x.h) === Number(w.h) && x.slots.includes(b))).map((b) => {
        const other = p.plan.find((x) => x.slots.includes(b));
        return { slot: b, by: b === exotic.bucket ? exotic.name : other ? nameOf(other.h) : '' };
      }).filter((x) => x.by);
    };
    setBox = {
      posted: p.wants.map((w) => ({ stuck: w.have < w.count ? stuck(w) : [], name: w.name, count: w.count, have: w.have, wearing: count(p.plan, w.h), icon: iconFor(w.h), perks: perksOf(w.h) })),
      site: extra.map((x) => ({ name: nameOf(x.h), pieces: x.slots.length, slots: x.slots, total: count([...p.plan, ...extra], x.h), used: usedBy(x.h)?.n ? { n: usedBy(x.h).n, of: usedBy(x.h).of } : null, icon: iconFor(x.h), perks: perksOf(x.h) })),
      open: ARMOR_BUCKETS.filter((b) => b !== exotic.bucket && !p.plan.some((x) => x.slots.includes(b))).length,
    };
  }
  const forcedPlan = presetPlan || (keepSets && previous?.charId === charId && previous.exoticName === exotic.name ? previous.setPlan : null);
  let { armor, setInfo, plan: setPlan } = chooseArmor({ inv, manifest, charId, char, exotic, filters, kitScore, setFit, weights, forcedPlan, refine: refineFor(pvePlan), recentSets, blanks: strict, exoticCopies: (!keep('exotic') || keepSets) ? exoticCopies : [exotic] });
  const totalsOf = (arm) => {
    const t = Object.fromEntries(ARMOR_STATS.map((st) => [st, Object.values(arm).reduce((a, p) => a + (p.stats?.[st] || 0), 0)]));
    // Fragments can cost stats (Ember of Empyrean -10 Health), so count them like the game does
    for (const [st, v] of Object.entries(fragOffset)) if (st in t) t[st] += v;
    return t;
  };
  exotic = armor[exotic.bucket] || exotic;
  for (const st of setInfo) because(st.name, presetPlan ? presetWhy : keepSets ? (previous?.why?.[st.name] || 'kept from your last roll') : pvePlan ? 'its pieces fit the stat plan, then luck among the best few sets' : 'its bonus matched the kit, then luck among the best few sets');
  let statTotals = totalsOf(armor);
  const setText = setInfo.flatMap((s) => s.perks.filter((p) => p.active).map((p) => p.name + ' ' + p.desc)).join(' ');
  const fullKitLc = lc(kitText + ' ' + setText);
  const kitNamesType = (typeName) => plural(typeName).some((t) => fullKitLc.includes(' ' + t + ' ') || fullKitLc.includes(' ' + t + ','));

  // ---- 6. Weapons
  const weapons = {};
  const reasons = {};
  let exoticWeaponTaken = false;
  const excluded = new Set(filters.excludeTypes || []);
  // How much the kit leans on weapons of a given element (Strand weapon final blows
  // make threadlings, Solar weapon kills cause Ignitions, etc). Counted per piece.
  const WEAPON_ELEMS = ['arc', 'solar', 'void', 'stasis', 'strand', 'kinetic'];
  const weaponDemand = Object.fromEntries(WEAPON_ELEMS.map((el) => [el, []]));
  for (const p of kitPieces) for (const n of p.names || [p.name]) for (const l of noteFor(n, p.text)?.links || []) {
    if (l.needs?.has && !l.needs.has.every((g) => g.some((x) => ctx.names.has(x.toLowerCase())))) continue;
    // Volatile Rounds only load Void guns, Unraveling Rounds only Strand ones
    const els = [...(l.gives.includes('volrounds') ? ['void'] : []), ...(l.gives.includes('unrounds') ? ['strand'] : []), ...(l.needs?.wepel || []), ...l.when.split(/[|+]/).map((t) => t.replace('$grenade', ctx.gren || '').replace('$super', ctx.superEl || '').replace('$sub', ctx.superEl || element).match(/^kill\.(?:wep\.)?(\w+)$/)?.[1])];
    for (const el of els) if (weaponDemand[el] && !weaponDemand[el].includes(p.name)) weaponDemand[el].push(p.name);
  }
  // Active set bonuses that only work with certain guns
  const setGuns = setInfo.flatMap((x) => x.perks.filter((p) => p.active).flatMap((p) => (noteFor(`${x.name} ${p.count}pc`)?.links || []).filter((l) => l.needs?.wep || l.needs?.wepel).map((l) => ({ name: x.name, needs: l.needs }))));
  const setWanting = (w) => setGuns.find((g) => (!g.needs.wep || gunIs({ types: gunTypes(w, manifest) }, g.needs.wep)) && (!g.needs.wepel || g.needs.wepel.includes(DAMAGE[w.damage] || 'kinetic')));
  const demandOf = (el) => weaponDemand[el]?.length || 0;
  // What each gun perk does here, with this gun in hand and the kit doing its thing
  const gunMemo = new Map();
  const gunLinks = (w) => {
    if (!gunMemo.has(w)) {
      const names = notedPerks(w, manifest); const g = { el: DAMAGE[w.damage] || 'kinetic', type: w.def.typeName, types: gunTypes(w, manifest), ammo: w.def.ammo };
      const c = { ...ctx, weapons: [g] };
      const ls = names.flatMap((n) => linksOf(noteFor(n), c)); const reach = new Set(kitReach);
      for (let grew = true; grew;) { grew = false; for (const l of ls) if (!reach.has(l.to) && happens(l, reach)) { reach.add(l.to); grew = true; } }
      gunMemo.set(w, { c, reach, names, dead: names.filter((n) => !linksOf(noteFor(n), c).some((l) => happens(l, reach))) });
    }
    return gunMemo.get(w);
  };
  const gunRole = (w) => { const g = gunLinks(w); return g.names.map((n) => liveRole(noteFor(n), keyTheme, g.c, g.reach)); };
  const gunSum = (w) => gunRole(w).reduce((a, r) => ({ make: Math.min(a.make + r.make, 2), use: Math.min(a.use + r.use, 2) }), { make: 0, use: 0 });
  const gunFit = (w) => { const r = gunSum(w); return r.make * 3 + r.use * 1.5; };
  const weaponScore = (w) => {
    let s = kitScore(itemPerkText(w, manifest)) * 1.2;
    // Weapon perks that make or use the theme (Voltshot -> jolt), and the theme's element
    if (keyTheme) { s += 1.5 * gunFit(w); if (DAMAGE[w.damage] === keyTheme.el) s += 1.5; }
    const el = DAMAGE[w.damage];
    if (element === 'prismatic') { if (el && el !== 'kinetic') s += 1.5; }
    else if (el === element) s += 3;
    // Kit pieces that only work with this element's weapons: weigh hard, so most slots match
    if (el && demandOf(el)) s += Math.min(4 * demandOf(el), 12);
    if (kitNamesType(w.def.typeName)) s += 4;
    s -= 4 * gunLinks(w).dead.length; // a perk nothing here sets off
    // A set bonus still waiting for its gun type comes first
    if (setWanting(w)) s += Object.values(weapons).some((x) => setWanting(x)?.name === setWanting(w).name) ? 0 : 10;
    const wl = score ? wlScore(score, w, mode) : { score: 0 };
    if (mode === 'pvp' && PVP_TYPES.includes(w.def.typeName)) s += 1.5;
    s += encWeaponScore(w);
    if (w.exotic) s += 4 * (exoticModeWeight(w.name, mode) - 1); // community PvE/PvP lean
    s += wl.score * 2 + w.gearTier * 0.3 + (w.masterwork ? 0.3 : 0) + (w.crafted ? 0.4 : 0);
    return s;
  };
  const allowed = (w) => {
    if (excluded.has(w.def.typeName)) return false;
    if (filters.exoticWeapon === 'none' && w.exotic) return false;
    if (filters.godRollsOnly && !w.exotic && score && score(w, mode).score < 0.75) return false;
    return true;
  };
  const slotKeys = ['kinetic', 'energy', 'power'];
  for (const key of slotKeys) {
    if (keep(key) && previous.weapons?.[key]) {
      const w = byId.get(previous.weapons[key]);
      if (w) { weapons[key] = w; kept(w.name); if (w.exotic) exoticWeaponTaken = true; }
    }
  }
  // The parts of weaponScore that counted for this gun, biggest first
  const weaponReason = (w) => {
    const t = itemPerkText(w, manifest); const el = DAMAGE[w.damage]; const parts = [];
    if (el && demandOf(el)) parts.push([Math.min(4 * demandOf(el), 12), `${ELEMENT_LABEL[el]}, to feed ${listNames(weaponDemand[el].slice(0, 2))}`]);
    else if (el === element) parts.push([3, `${ELEMENT_LABEL[el]}, like your subclass`]);
    const r = gunSum(w);
    if (r.make || r.use) parts.push([1.5 * (r.make * 3 + r.use * 1.5), `its perks ${r.make ? 'make' : 'use'} ${keyTheme.label}, the theme the roller chose`]);
    if (setWanting(w)) parts.push([2, `${setWanting(w).name} works with it`]);
    if (kitNamesType(w.def.typeName)) parts.push([4, `the kit names ${w.def.typeName}s`]);
    const enS = encWeaponScore(w); if (enS > 1) parts.push([enS, `suits ${encounter && mode === 'pve' ? encounter.label || 'this fight' : goal?.label || 'your goal'}`]);
    if (score && wlScore(score, w, mode).score >= 0.75) parts.push([4 * wlScore(score, w, mode).score, 'a god roll']);
    const ks = kitScore(t) * 1.2; const words = wordsIn(t, kitWords);
    if (words.length && !parts.length) parts.push([ks, `its text shares ${wordList(t, words)} with the build`]);
    parts.sort((a, b) => b[0] - a[0]);
    return parts.length ? parts.slice(0, 2).map((x) => x[1]).join(', and ') : 'filled an empty slot, nothing matched';
  };
  const pickedExotic = !['any', 'none', 'only'].includes(String(filters.exoticWeapon)) ? String(filters.exoticWeapon) : null;
  if (pickedExotic && !exoticWeaponTaken) {
    const wantName = manifest.items[pickedExotic]?.name;
    const choices = inv.items.filter((i) => i.def.type === 3 && i.exotic && canUse(i, charId) &&
      (String(i.hash) === pickedExotic || i.name === wantName));
    const w = choices.sort((a, b) => weaponScore(b) - weaponScore(a))[0];
    if (w) {
      weapons[slotKeys.find((k) => BUCKETS[k] === w.bucket)] = w;
      because(w.name, 'you chose it in Filters');
      exoticWeaponTaken = true;
    }
  }
  if (filters.exoticWeapon === 'only' && !exoticWeaponTaken) {
    const exoticPool = inv.items.filter((i) => i.def.type === 3 && i.exotic && canUse(i, charId) && allowed(i) &&
      slotKeys.some((k) => !weapons[k] && BUCKETS[k] === i.bucket));
    const w = pickWeighted(exoticPool, weaponScore, 6);
    if (w) {
      because(w.name, `${weaponReason(w)}. Your exotic weapon filter is on Must have`);
      weapons[slotKeys.find((k) => BUCKETS[k] === w.bucket)] = w;
      exoticWeaponTaken = true;
    }
  }
  // A community build names its guns: your best copy of each. One you don't own leaves its slot blank.
  const blankGuns = {};
  if (strict) {
    const wants = (forced.weapons || []).filter(Boolean).map((name) => {
      const n = deburr(name);
      const copies = inv.items.filter((i) => i.def.type === 3 && canUse(i, charId) && deburr(i.name) === n);
      return { name, copies, def: copies[0]?.def || Object.values(manifest.items).find((d) => d.type === 3 && deburr(d.name) === n) };
    });
    const byScore = (list) => [...list].sort((a, b) => weaponScore(b) - weaponScore(a))[0];
    const missing = [];
    for (const x of wants) {
      const key = slotKeys.find((k) => BUCKETS[k] === (x.copies[0]?.bucket ?? x.def?.bucket));
      const w = byScore(x.copies);
      if (w && !weapons[key] && !(w.exotic && exoticWeaponTaken)) { weapons[key] = w; because(w.name, presetWhy); if (w.exotic) exoticWeaponTaken = true; }
      else missing.push({ ...x, key });
    }
    for (const x of missing) {
      const slot = x.key && !weapons[x.key] && !blankGuns[x.key];
      if (slot) { blankGuns[x.key] = { name: x.name, icon: x.def?.icon || '', typeName: x.def?.typeName || '', damage: x.def?.dmg, ammo: x.def?.ammo, exotic: x.def?.tier === 6 }; because(x.name, presetWhy); }
      swap('Weapon', x.name, '', slot ? "you don't own a usable copy" : 'no free slot for it');
    }
  }
  // Ammo rule (Colin): never two primaries. Primary + special is the norm; double special is rare.
  const doubleSpecial = Math.random() < 0.12;
  const ammoOk = (key, i) => {
    if (key === 'power') return true;
    const other = weapons[key === 'kinetic' ? 'energy' : 'kinetic'];
    if (!other) return true;
    if (other.def.ammo === 1) return i.def.ammo !== 1;          // other is primary: this one is special
    if (other.def.ammo === 2) return doubleSpecial ? i.def.ammo === 2 : i.def.ammo === 1;
    return true;
  };
  for (const key of [...slotKeys].sort(() => Math.random() - 0.5)) {
    if (weapons[key] || strict) continue;
    const base = inv.items.filter((i) => i.def.type === 3 && i.bucket === BUCKETS[key] && canUse(i, charId) && allowed(i) && !(exoticWeaponTaken && i.exotic));
    const ruled = base.filter((i) => ammoOk(key, i));
    const pool = ruled.length ? ruled : base;
    const takenTypes = new Set(Object.values(weapons).map((x) => x.def.typeName));
    const w = pickWeighted(pool, (x) => weaponScore(x) - (takenTypes.has(x.def.typeName) ? 4 : 0), 5);
    if (w) { weapons[key] = w; because(w.name, weaponReason(w)); if (w.exotic) exoticWeaponTaken = true; }
  }
  // Double special loadout: Weapons wants ~140-160 for the bigger ammo bricks. Re-pick the copies (same sets).
  const dsNow = weapons.kinetic?.def.ammo === 2 && weapons.energy?.def.ammo === 2;
  if (pvePlan && dsNow && pvePlan.roles.Weapons !== 'weaponsMain') {
    pvePlan = pveStatPlan({ kitText, enc, statPriority: statPriority && statPriority.length === ARMOR_STATS.length ? statPriority : null, focus: statFocus, doubleSpecial: true, engine, lead });
    ({ armor, setInfo, plan: setPlan } = chooseArmor({ inv, manifest, charId, char, exotic, filters, kitScore, setFit, weights: pvePlan.weights, forcedPlan: setPlan, refine: refineFor(pvePlan), blanks: strict, exoticCopies: (!keep('exotic') || keepSets) ? exoticCopies : [exotic] }));
    exotic = armor[exotic.bucket] || exotic;
    statTotals = totalsOf(armor);
  }
  for (const [key, w] of Object.entries(weapons)) {
    const matched = perkNamesMatching(w, manifest, kitWords);
    const wl = score ? score(w, mode) : null;
    const bits = [];
    const wel = DAMAGE[w.damage];
    if (wel && demandOf(wel)) bits.push(`${ELEMENT_LABEL[wel]} weapon feeds ${weaponDemand[wel].slice(0, 2).join(', ')}`);
    else if (wel === element) bits.push(`${ELEMENT_LABEL[element]} damage`);
    if (kitNamesType(w.def.typeName)) bits.push(`kit buffs ${w.def.typeName}s`);
    if (matched.length) bits.push(matched.join(', '));
    const bf = enc?.weaponFit ? weaponFitFor(w, enc.weaponFit) : null;
    if (bf != null) bits.push(`${bf >= 0.9 ? 'top pick' : bf >= 0.7 ? 'good fit' : 'weak fit'} for ${enc.weaponFit.boss} (${Math.round(bf * 100)}%)`);
    if (wl?.score >= 0.75) bits.push(mode === 'pvp' ? 'PvP god roll' : 'god roll');
    reasons[key] = bits.join(' · ');
  }

  // ---- 7. Armor mods
  const weaponTypes = Object.values(weapons).map((w) => w.def.typeName).filter(Boolean);
  const MOD_KINDS = ['siphon', 'surge', 'loader', 'dexterity', 'scavenger', 'targeting', 'reserves', 'holster', 'finder', 'resistance', 'ammo generation', 'aim'];
  const modKind = (d) => MOD_KINDS.find((k) => d.name.toLowerCase().includes(k)) || d.name;
  // Everything the build does with its guns in, and what each picked mod adds to it
  ctx.weapons = Object.values(weapons).map((w) => ({ el: DAMAGE[w.damage] || 'kinetic', type: w.def.typeName, types: gunTypes(w, manifest), ammo: w.def.ammo, exotic: Boolean(w.exotic) }))
    // A posted gun you don't own still shapes the build, so mods and the play loop count it
    .concat(Object.values(blankGuns).filter((g) => g.ammo).map((g) => ({ el: DAMAGE[g.damage] || 'kinetic', type: g.typeName, types: [g.typeName], ammo: g.ammo, exotic: Boolean(g.exotic) })));
  const gunPieces = Object.values(weapons).flatMap((w) => notedPerks(w, manifest).map((n) => ({ name: `${n} (${w.name})`, names: [n], kind: 'Weapon perk', text: '' })));
  const setPieces = setInfo.flatMap((x) => x.perks.filter((p) => p.active).map((p) => ({ name: `${x.name} ${p.count}pc`, kind: 'Set bonus', text: p.desc })));
  const modPieces = [];
  const reachNow = () => buildEdges([...kitPieces, ...gunPieces, ...setPieces, ...modPieces], null, null, ctx).reach;
  let reach = reachNow();
  // Helmet to class item: a mod that spends orbs can come before the one that makes them, so orbs
  // count as made if any mod on this armor could make them here.
  const orbMods = Object.values(armor).flatMap((p) => armorModSockets(p, manifest, inv, charId)).flatMap((x) => x.mods);
  const orbs = reach.has('orb') || orbMods.some((d) => /Siphon|Firepower|Heavy Handed|Reaper/.test(d.name) && linksOf(noteFor(d.name), ctx).some((l) => l.to === 'orb' && happens(l, reach)));
  if (orbs) reach.add('orb').add('armorCharge');
  const addMod = (d) => { modPieces.push({ name: d.name, kind: 'Armor mod', text: '' }); reach = reachNow(); if (orbs) reach.add('orb').add('armorCharge'); };
  // Armor Charge is saved (Fonts, Surges) or spent (finishers, Kickstarts), never both in one build
  let chargeSide = null;
  // What the build is short of: the energy that drives it is worth the most
  const LEAD_EN = { Grenade: 'grenadeEn', Melee: 'meleeEn', Class: 'classEn', Super: 'superEn' }[statOrder[0]];
  const VALUE = { orb: 1, armorCharge: 1, superEn: 1, weaponDmg: 1, heal: 0.6, overshield: 0.6, resist: 0.6, ammo: 0.6, abilityEn: 1.2, grenadeEn: 0.8, meleeEn: 0.8, classEn: 0.8 };
  // null = the notes give this mod no trigger; negative = nothing in this build sets it off
  const modFit = (d) => {
    const n = noteFor(d.name);
    if (/^(Arc|Solar|Void|Stasis|Strand|Kinetic) (Loader|Targeting|Scavenger|Dexterity|Holster|Ammo Generation)$/.test(d.name) || /^Unflinching (Arc|Solar|Void|Stasis|Strand|Kinetic) Aim$/.test(d.name)) {
      const el = d.name.toLowerCase().match(/arc|solar|void|stasis|strand|kinetic/)[0];
      return ctx.weapons.some((w) => w.el === el) ? 1 : -8;
    }
    if (/Harmonic/.test(d.name) && !/Siphon|Resistance/.test(d.name)) return !ctx.superEl || ctx.weapons.some((w) => w.el === ctx.superEl) ? 1 : -8;
    if (!n?.links.length) return null;
    if (n.charge && chargeSide && n.charge !== chargeSide) return -8;
    const ls = linksOf(n, ctx).filter((l) => happens(l, reach));
    if (!ls.length) return -8;
    const best = Math.max(...ls.map((l) => (l.to === LEAD_EN || (l.to === `stat.${statOrder[0].toLowerCase()}`) ? 2 : VALUE[l.to] || 0.4)));
    // A trigger that comes from the build's own keywords (Stasis Shards, Bolt Charge...) is a real tie-in
    const own = ls.some((l) => l.req.flat().some((x) => !['weapon', 'grenade', 'melee', 'super', 'classAb', 'finisher', 'orb', 'armorCharge', 'always'].includes(x) && reach.has(x)));
    return best + (own ? 1.5 : 0);
  };
  const modScore = (d) => {
    const n = d.name.toLowerCase();
    const fit = modFit(d);
    if (fit !== null && fit < 0) return fit;
    let s = fit || 0;
    if (weaponTypes.some((t) => n.includes(t.toLowerCase()))) s += 4;          // e.g. Fusion Rifle Loader
    if (/siphon|surge/.test(n)) {
      // The more of your guns it covers the better, and a gun in your subclass's element counts extra
      const els = new Set((noteFor(d.name)?.links || []).flatMap((l) => [...(l.needs?.wepel || []), ...l.when.split('|').map((t) => (t === 'kill.wep.$sub' ? ctx.superEl : t.match(/^kill\.wep\.(\w+)$/)?.[1]))]));
      for (const w of ctx.weapons) if (els.has(w.el)) s += (w.ammo === 1 ? 1.5 : 1) + (w.el === ctx.superEl ? 0.5 : 0);
    }
    else if (fit) s += 0.5;
    if (enc?.mods.some((m) => n.includes(m))) s += 3;
    return s;
  };
  // Staples so every socket gets something useful even when nothing ties to the kit.
  // Matched by name words against the mods Colin actually has; a word that matches nothing is ignored.
  const STAPLES = mode === 'pvp'
    ? ['targeting', 'dexterity', 'loader', 'ammo finder', 'scavenger', 'reserves', 'recuperation', 'better already', 'firepower', 'heavy handed', 'distribution', 'outreach', 'bomber', 'sniper damage resistance', 'melee damage resistance', 'innervation', 'absolution']
    : ['siphon', 'heavy ammo finder', 'ammo finder', 'ashes to assets', 'hands-on', 'loader', 'firepower', 'heavy handed', 'concussive dampener', 'reserves', 'surge', 'recuperation', 'innervation', 'absolution', 'invigoration', 'bomber', 'outreach', 'distribution', 'powerful attraction', 'time dilation', 'scavenger', 'targeting', 'dexterity'];
  const stapleScore = (d) => {
    const n = d.name.toLowerCase();
    const i = STAPLES.findIndex((w) => n.includes(w));
    if (i === -1) return /resistance$/.test(n) && !n.includes('damage') ? -5 : 0; // plain element resist last
    return 2 - i * 0.05;
  };
  const modReason = (d) => {
    const n = d.name.toLowerCase();
    if (enc?.mods.some((m) => n.includes(m))) return 'your activity or goal asks for it';
    if (weaponTypes.some((ty) => n.includes(ty.toLowerCase()))) return 'names a weapon type you have';
    if (/siphon|surge/.test(n)) return 'you have a gun of its element';
    const link = linksOf(noteFor(d.name), ctx).find((l) => happens(l, reach));
    if (link) { const from = link.req.flat().find((x) => reach.has(x)); return `${{ always: 'it works on its own', weapon: 'weapon kills set it off', finisher: 'finishers set it off', orb: 'your orbs set it off', armorCharge: 'you have Armor Charge for it' }[from] || `your ${nodeLabel(from)} sets it off`}`; }
    return 'the best match left';
  };
  const mods = [];
  // Stat mods (+10 Super etc.) go where the PvE stat plan gains the most; running totals follow each pick
  const running = { ...statTotals };
  const statDelta = (d, cur) => {
    if (!pvePlan || !d.stats) return 0;
    const after = { ...running };
    for (const [st, v] of Object.entries(cur?.stats || {})) after[st] = (after[st] || 0) - v;
    for (const [st, v] of Object.entries(d.stats)) after[st] = (after[st] || 0) + v;
    return (pvePlan.utility(after) - pvePlan.utility(running)) * 0.4;
  };
  for (const piece of Object.values(armor)) {
    const slots = armorModSockets(piece, manifest, inv, charId);
    if (!slots.length) {
      if (strict && forced.armorMods?.[piece.bucket]?.length) swap(`${SLOT_NAMES[piece.bucket]} mod`, [...new Set(forced.armorMods[piece.bucket])].join(', '), '', `your ${piece.name} has no mod slots`);
      continue;
    }
    const targetCost = slots.reduce((a, s) => a + (manifest.items[piece.sockets[s.index]?.plug]?.cost || 0), 0);
    const cap = piece.energy?.energyCapacity;
    let budget = cap ? cap - Math.max(0, (piece.energy.energyUsed || 0) - targetCost) : 99;
    const used = new Set();
    // A community build's mods for this piece go in first; the loop below fills whatever is left.
    const planned = new Map();
    if (strict) {
      for (const name of forced.armorMods?.[piece.bucket] || []) {
        const n = deburr(name);
        const fits = slots.filter((s) => !planned.has(s.index)).map((s) => ({ s, d: s.mods.find((d) => deburr(d.name) === n) })).filter((x) => x.d);
        if (!fits.length) { swap(`${SLOT_NAMES[piece.bucket]} mod`, name, '', 'not available for this piece'); continue; }
        // Prefer the socket that already holds it, so Equip changes less
        const at = fits.find((x) => piece.sockets[x.s.index]?.plug === x.d.hash) || fits[0];
        const spent = [...planned.values()].reduce((a, d) => a + (d.cost || 0), 0);
        if (spent + (at.d.cost || 0) > budget) { swap(`${SLOT_NAMES[piece.bucket]} mod`, name, '', 'not enough armor energy'); continue; }
        planned.set(at.s.index, at.d);
        used.add(modKind(at.d));
      }
      budget -= [...planned.values()].reduce((a, d) => a + (d.cost || 0), 0);
    }
    const setMod = (slot, d) => { if (piece.sockets[slot.index]?.plug !== d.hash) mods.push({ itemId: piece.id, piece: SLOT_NAMES[piece.bucket], index: slot.index, hash: d.hash, name: d.name }); };
    slots.forEach((slot, si) => {
      if (planned.has(slot.index)) {
        const d = planned.get(slot.index);
        because(d.name, presetWhy);
        const curStats = manifest.items[piece.sockets[slot.index]?.plug]?.stats || {};
        for (const [st, v] of Object.entries(curStats)) running[st] = (running[st] || 0) - v;
        for (const [st, v] of Object.entries(d.stats || {})) running[st] = (running[st] || 0) + v;
        chargeSide ||= noteFor(d.name)?.charge || null; addMod(d);
        setMod(slot, d);
        return;
      }
      // keep enough energy for the remaining sockets' cheapest options
      const reserve = slots.slice(si + 1).filter((s2) => !planned.has(s2.index)).reduce((a, s2) => a + Math.min(...s2.mods.map((d) => d.cost || 0)), 0);
      const affordable = slot.mods.filter((d) => !used.has(modKind(d)) && (d.cost || 0) <= budget - reserve);
      const pool = affordable.length ? affordable : slot.mods.filter((d) => (d.cost || 0) <= budget);
      if (!pool.length) return;
      const curPlug = manifest.items[piece.sockets[slot.index]?.plug];
      const ranked = pool.map((d) => ({ d, s: modScore(d) + statDelta(d, curPlug) })).sort((a, b) => b.s - a.s);
      let pick = ranked[0].s >= 2.5 ? ranked[0].d : null;
      const matched = Boolean(pick);
      if (!pick) {
        // nothing ties to the kit: keep a decent mod that is already there, else a staple
        const cur = manifest.items[piece.sockets[slot.index]?.plug];
        const curOk = cur && cur.name && !/^empty/i.test(cur.name) && pool.includes(cur) && stapleScore(cur) >= 0 && modScore(cur) >= 0;
        pick = curOk && statDelta(cur, cur) >= 0 && !(cur.stats && pool.some((d) => statDelta(d, cur) > 0.5)) ? cur : pool.map((d) => ({ d, s: stapleScore(d) + modScore(d) + statDelta(d, curPlug) })).sort((a, b) => b.s - a.s)[0].d;
      }
      if (pick.stats && Object.keys(pick.stats).length) {
        const st = Object.keys(pick.stats)[0];
        because(`${st} Mod`, pick === curPlug ? 'already on the armor' : statOrder[0] === st ? statWhy : `the last few points did more in ${st} than anywhere else`);
      } else because(pick.name, matched ? modReason(pick) : pick === curPlug ? 'already on the armor' : 'filled an empty slot');
      if (pick.stats || curPlug?.stats) {
        for (const [st, v] of Object.entries(curPlug?.stats || {})) running[st] = (running[st] || 0) - v;
        for (const [st, v] of Object.entries(pick.stats || {})) running[st] = (running[st] || 0) + v;
      }
      used.add(modKind(pick));
      if (!pick.stats || !Object.keys(pick.stats).length) { chargeSide ||= noteFor(pick.name)?.charge || null; addMod(pick); }
      budget -= pick.cost || 0;
      setMod(slot, pick);
    });
  }
  // Full mod list per armor piece after changes (for reference / manual fixing)
  const armorMods = {};
  for (const piece of Object.values(armor)) {
    const list = [];
    for (const slot of armorModSockets(piece, manifest, inv, charId)) {
      const change = mods.find((m) => m.itemId === piece.id && m.index === slot.index);
      const hash = change ? change.hash : piece.sockets[slot.index]?.plug;
      const d = manifest.items[hash];
      if (!d || !d.name || /^empty/i.test(d.name)) continue;
      list.push({ hash, name: d.name, icon: d.icon, cost: d.cost || 0, changed: Boolean(change) });
    }
    armorMods[piece.bucket] = list;
  }

  // ---- Links: which keyword ties which pieces together
  const linkPieces = [
    ...kitPieces,
    ...setInfo.flatMap((s) => s.perks.filter((p) => p.active).map((p) => ({ name: `${s.name} ${p.count}pc`, text: p.name + ': ' + p.desc, icon: s.icon, kind: 'Set bonus' }))),
    ...Object.values(weapons).flatMap((w) => [...new Set([...perkNamesMatching(w, manifest, kitWords), ...notedPerks(w, manifest)])].map((n) => {
      const sock = w.sockets.find((s) => manifest.items[s.plug]?.name === n);
      return { name: `${n} (${w.name})`, text: fullText(manifest, sock?.plug), icon: iconOf(sock?.plug) || w.def.icon, weaponIcon: w.def.icon, kind: `Weapon perk · ${w.def.typeName}` };
    })),
    ...Object.values(armorMods).flat().map((m) => ({ name: `${m.name} mod`, text: fullText(manifest, m.hash), icon: m.icon, kind: 'Armor mod' })),
  ];
  const links = [];
  const BARE = new Set(['solar', 'arc ', 'void', 'stasis', 'strand', 'prismatic']);
  for (const w of kitWords) {
    if (BARE.has(w)) continue;
    const seen = new Set();
    const hits = linkPieces.filter((p) => wordsIn(p.text, [w]).length && !seen.has(p.name) && seen.add(p.name));
    if (hits.length >= 2) {
      links.push({
        word: w.trim(),
        pieces: hits.slice(0, 8).map((p) => p.name),
        items: hits.slice(0, 10).map((p) => {
          const r = roleFor(p.text, ' ' + w.trim().toLowerCase());
          return { name: p.name, icon: p.icon, weaponIcon: p.weaponIcon, kind: p.kind, text: p.text, role: r.made ? 'makes' : 'uses' };
        }),
      });
    }
  }
  links.sort((a, b) => b.pieces.length - a.pieces.length);

  const summary = buildSummary({ exotic, element, subclassPlan, links, linkPieces, weapons, reasons, statOrder, setInfo });
  if (mode === 'pvp') {
    summary.headline = 'Crucible: ' + summary.headline;
    summary.steps.push('PvP tuning: weapons favor rolls the god roll list tags for PvP, and Weapons and Health get a small stat nudge.');
  }

  let loop = [];
  let loopCheck = null;
  let judge = null;
  try {
    const superElement = ctx.superEl;
    // Add the game's own keyword definitions (e.g. what an Ionic Trace or Scorch does) as extra links.
    const kw = manifest.keywords || {};
    const KW_NAMES = ['ionic trace', 'jolted', 'blind', 'amplified', 'bolt charge', 'scorch', 'ignition', 'radiant', 'restoration', 'cure', 'sunspot', 'firesprite',
      'volatile', 'weaken', 'suppression', 'devour', 'invisibility', 'overshield', 'void breach', 'slow', 'freeze', 'shatter', 'stasis crystal', 'frost armor', 'stasis shard',
      'sever', 'suspend', 'unravel', 'threadling', 'tangle', 'woven mail', 'transcendence', 'orb of power', 'armor charge'];
    const keywordPieces = KW_NAMES.filter((n) => kw[n])
      .map((n) => ({ name: kw[n].name, kind: 'Keyword', icon: kw[n].icon, text: `${kw[n].name}: ${kw[n].desc}` }));
    // Which ability names exist, and which are equipped: text about the others doesn't apply
    const abilities = abilityNamesFor(sub.item, subclassPlan, manifest, inv, charId);
    loop = buildChains([...linkPieces, ...keywordPieces], { superElement, abilities, ctx });
    loopCheck = analyzeLoop([...linkPieces, ...keywordPieces], { superElement, abilities, ctx });
    judge = judgeBuild([...linkPieces, ...keywordPieces], { superElement, abilities, ctx, exoticName: exotic.name, jobs: enc ? J : null, chains: loop });
    // Anything left that nothing sets off (a set waiting for its gun, a perk): let another roll win
    const dead = [...kitPieces, ...setPieces, ...modPieces, ...gunPieces].filter((p) => (p.names || [p.name]).every((n) => { const x = noteFor(n, p.text); return x?.links.length && !linksOf(x, ctx).some((l) => happens(l, reach)); }));
    if (dead.length) judge.fails.push(`never set off: ${dead.map((p) => p.name).join(', ')}`);
  } catch (e) { console.error(e); }

  // Stat mods this build swaps in (e.g. Weapons Mod -> Super Mod) change the totals too
  for (const m of mods) {
    const piece = byId.get(m.itemId);
    const oldStats = manifest.items[piece?.sockets?.[m.index]?.plug]?.stats || {};
    const newStats = manifest.items[m.hash]?.stats || {};
    for (const [st, v] of Object.entries(oldStats)) if (st in statTotals) statTotals[st] -= v;
    for (const [st, v] of Object.entries(newStats)) if (st in statTotals) statTotals[st] += v;
  }

  return {
    mode,
    loop,
    loopCheck,
    judge,
    encounter: mode === 'pve' && encounter ? encounter.label : null,
    goal: goal ? goal.label : null,
    charId,
    createdAt: Date.now(),
    summary,
    element,
    elementLabel: ELEMENT_LABEL[element],
    theme: [...new Set(exoticWords)].map((w) => w.trim()),
    keyTheme: keyTheme ? (() => {
      const role = (p) => (p.gun ? gunSum(p.gun) : themeRole(p, keyTheme, kitAbilities));
      const ps = [...kitPieces, ...Object.values(weapons).map((w) => ({ name: w.name, gun: w }))];
      return { id: keyTheme.id, label: keyTheme.label, el: keyTheme.el, goal: keyTheme.goal, makers: ps.filter((p) => role(p).make).map((p) => p.name), users: ps.filter((p) => !role(p).make && role(p).use).map((p) => p.name), engine: pvePlan?.engine || engine };
    })() : null,
    exoticId: exotic.id,
    exoticName: exotic.name,
    exoticSlot: SLOT_NAMES[exotic.bucket],
    art: sub.item.def.shot || exotic.def.shot || '',
    weaponDemand,
    kitText: kitText.slice(0, 6000),
    exoticBlurb: exoticPerks(exotic, manifest) || (exoticText.split(/(?<=\.)\s/)[0] || '').slice(0, 220),
    subclass: subclassPlan,
    weapons: Object.fromEntries(Object.entries(weapons).map(([k, w]) => [k, w.id])),
    weaponReasons: reasons,
    why: Object.fromEntries(Object.entries(why).map(([n, r]) => [n, [...r].join('. ')])),
    statWhy,
    armor: Object.fromEntries(Object.entries(armor).map(([b, a]) => [b, a.id])),
    // What this build can do, for the artifact pick (js/artifact.js)
    live: artifactLive([...kitPieces, ...gunPieces, ...setPieces, ...modPieces], reach, ctx, chargeSide, statOrder),
    sets: setInfo,
    setPlan,
    armorMods,
    statOrder,
    statAuto: !(statPriority && statPriority.length === ARMOR_STATS.length),
    statFocus,
    statTotals,
    mods,
    links: links.slice(0, 8),
    ...(strict ? { swaps, setBox,
      // Slots left alone, and what the creator had there: Equip doesn't touch them
      blank: { weapons: blankGuns, armor: Object.fromEntries(ARMOR_BUCKETS.filter((b) => !armor[b]).map((b) => [b, (forced.armorMods?.[b] || []).map((name) => { because(name, presetWhy); const d = modByName(name); return { name, hash: d?.hash, icon: d?.icon || '' }; })])) } } : {}),
  };
}

// Exotic weapons you own (one per name), for the Filters picker
export function exoticWeaponsOwned(inv, charId) {
  const byName = new Map();
  for (const w of inv.items) {
    if (w.def.type !== 3 || !w.exotic || !canUse(w, charId)) continue;
    if (!byName.has(w.name)) byName.set(w.name, w);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Weapon hover info ----------
// The weapon's own perks in Bungie's words, plus a short "Best at" line worked
// out from that text and the weapon type (a guide, not a verdict).
const ROLE_RULES = [
  ['Boss damage', /damage over time|bonus damage|increased damage|more damage|damage (is )?increased|damage bonus|bosses|precision damage|stacking damage|surge/i],
  ['Add clear', /explo|detonat|chain|arcs? to|nearby (targets|enemies|combatants)|spread|area|ignit|scorch|swarm|micro-missile|cluster|splash|jolt|volatile|suppress|unravel|sever|shatter|freez|threadling|tracking|seek/i],
  ['Survival', /heal|restor|overshield|damage resistance|woven mail|cure|devour|frost armor|health|radiant/i],
  ['Ability energy', /(grenade|melee|class ability|super) energy|ability energy|recharge|refund/i],
  ['Team support', /allies|teammates|fireteam|weaken|debuff/i],
  ['Champions', /anti-barrier|barrier champion|shield-piercing|unstoppable|overload|disrupt|stagger|stun/i],
];
const HEAVY_DPS_TYPES = /rocket launcher|linear fusion|sword|machine gun|grenade launcher/i;

export function weaponTip(w, manifest) {
  const perks = [];
  for (const s of w.sockets || []) {
    const d = manifest.items[s.plug];
    if (!d || !d.name || /^empty|kill tracker|ornament/i.test(d.name)) continue;
    const pc = d.pc || '';
    const isPerk = w.exotic
      ? /intrinsics|frames/.test(pc) || /catalyst/i.test(d.name)
      : /frames|^(v\d+\.)?(weapons\.)?(traits?)$/i.test(pc) || /trait/i.test(d.typeName);
    if (!isPerk) continue;
    const seen = new Set();
    const t = fullText(manifest, s.plug).split(/(?<=[.!])\s+/)
      .filter((x) => { const k = x.trim().toLowerCase(); if (!k || seen.has(k) || /^when upgraded to a masterwork/.test(k)) return false; seen.add(k); return true; }).join(' ');
    if (t && !perks.some((p) => p.name === d.name)) perks.push({ name: d.name, text: t });
  }
  const all = perks.map((p) => p.text).join(' ');
  const roles = ROLE_RULES.map(([label, re]) => [label, (all.match(new RegExp(re.source, 'gi')) || []).length]).filter(([, n]) => n);
  if (HEAVY_DPS_TYPES.test(w.def.typeName) && w.def.ammo === 3) roles.push(['Boss damage', 1.5]);
  const best = [...new Map(roles.sort((a, b) => b[1] - a[1])).keys()].slice(0, 3);
  const ammo = { 1: 'Primary', 2: 'Special', 3: 'Heavy' }[w.def.ammo] || '';
  return {
    kind: [w.exotic ? 'Exotic' : '', w.def.typeName, ammo].filter(Boolean).join(' · '),
    best: best.join(', '),
    text: perks.map((p) => `${p.name}: ${p.text}`).join('\n\n'),
  };
}
