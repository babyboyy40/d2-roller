// Scores a rolled build with the offline simulator's lookup tables. Instant: no simulation runs here.
// Usage in the roller:
//   import { loadSimTables, simScore } from './simscore.js';
//   await loadSimTables();                                  // once at startup (fetches data/sim/*.json)
//   const s = simScore(build, goalId, { weaponElements: ['strand', 'void', 'strand'] });
//   s.score  -> about -2..+2 (0 = average build for that subclass; +1 = one spread better)
//   s.parts  -> per-objective scores { dps, adclear, survival }
//   s.why    -> top reasons (pieces and pairs that helped or hurt the most)
// Grandmaster mode: pass gm to score against the GM fights instead (tanky adds, champions, GM boss):
//   simScore(build, goalId, { weaponElements, gm: { champions: ['barrier', 'overload'], surges: ['solar', 'arc'] } })
// Artifact: pass the active perk names and equipped weapon types (handcannon, pulse, smg, auto, scout, bow, crossbow, sidearm,
//   sniper, fusion, shotgun, glaive, trace, machinegun, rocket, linearfusion, sword, grenadelauncher):
//   simScore(build, goalId, { weaponElements, artifact: ['Dielectric', 'Overload Submachine Gun'], weaponTypes: { primary: 'smg', special: 'sniper', heavy: 'rocket' } })
//   champions = this week's champion types (empty = all three); surges = this week's surge elements.
//   s.parts.champions -> how well the kit stuns AND kills those champion types solo (no artifact mods counted)
import { goalProfile } from './goals.js?v=1797387042';

const FILES = { Broodweaver: 'broodweaver', Voidwalker: 'voidwalker', Dawnblade: 'dawnblade', Stormcaller: 'stormcaller', Shadebinder: 'shadebinder', 'Prismatic Warlock': 'prismatic-warlock' };
// Which simulated fight answers which objective
const SOURCE = { dps: ['boss-dps', 'dps'], adclear: ['dense-adds', 'adclear'], survival: ['mixed-room', 'survival'] };
const GM_SOURCE = { dps: ['gm-boss', 'dps'], adclear: ['gm-adds', 'adclear'], survival: ['gm-adds', 'survival'] };
export const CHAMPION_TYPES = ['barrier', 'overload', 'unstoppable'];
export const SURGE_ELEMENTS = ['arc', 'solar', 'void', 'stasis', 'strand'];
// GM weights on top of the goal: champions gate the run, and dying costs more (GUESSES)
const GM_WEIGHT = { champions: 1.5, survivalMult: 1.5 };
// Champion kills/min are compared on one absolute scale for every subclass (so Solar on an Overload week scores low
// instead of "average for Solar"). 0.5 kills/min = 0, each extra 0.5/min = +1 (GUESS scale)
const CHAMP_REF = { mean: 0.5, sd: 0.5 };
const SURGE_BONUS = 0.15; // GUESS: score bump per weapon slot / Super element matching a surge (Bungie doesn't publish surge %)
const TABLES = {};

export async function loadSimTables(base = './data/sim/') {
  await Promise.all(Object.entries(FILES).map(async ([name, file]) => {
    try { const r = await fetch(`${base}warlock-${file}.json?v=1797387042`); if (r.ok) TABLES[name] = await r.json(); } catch (e) { /* table missing: that subclass scores 0 */ }
  }));
  return Object.keys(TABLES);
}

const KIND = { grenades: 'grenade', melee: 'melee', class_abilities: 'class', supers: 'super' };
const SUPER_ELEMENT = {
  'Nova Warp': 'void', 'Nova Bomb: Vortex': 'void', 'Nova Bomb: Cataclysm': 'void', Stormtrance: 'arc', 'Chaos Reach': 'arc', "Winter's Wrath": 'stasis',
  Daybreak: 'solar', 'Well of Radiance': 'solar', 'Song of Flame': 'solar', Needlestorm: 'strand',
};

// Artifact (Implement of Curiosity). Anti-champion perks only count when the matching weapon type is equipped.
export const ARTIFACT_CHAMPION_PERKS = {
  'Anti-Barrier Hand Cannon': ['barrier', 'primary', ['handcannon']], 'Anti-Barrier Sniper Rifle': ['barrier', 'special', ['sniper']],
  'Shield-Shattering Rounds': ['barrier', 'heavy', ['machinegun']], 'Overload Pulse Rifle': ['overload', 'primary', ['pulse']],
  'Overload Submachine Gun': ['overload', 'primary', ['smg']], 'Unstoppable Bow': ['unstoppable', 'primary', ['bow', 'crossbow']],
  'Stunning Fusion': ['unstoppable', 'special', ['fusion', 'linearfusion']],
};
export function artifactFeatures(perks = [], weaponTypes = {}) {
  const f = [];
  for (const n of perks) {
    const c = ARTIFACT_CHAMPION_PERKS[n];
    if (!c) f.push(`artifact:${n}`);
    else if (c[2].includes(weaponTypes[c[1]]) || (c[1] === 'special' && c[2].includes(weaponTypes.heavy))) f.push(`artifactStun:${c[0]}`);
  }
  return [...new Set(f)];
}

export function featuresOf(build, weaponElements = [], artifact = [], weaponTypes = {}) {
  const sc = build.subclass || {};
  const f = [...(sc.aspects || []).map((a) => a.name), ...(sc.fragments || []).map((x) => x.name)];
  if (build.exoticName) f.push(build.exoticName);
  let superName = null;
  for (const a of sc.abilities || []) { const k = KIND[a.kind]; if (k) f.push(`${k}:${a.name}`); if (k === 'super') superName = a.name; }
  const superEl = SUPER_ELEMENT[superName] || build.element;
  if (weaponElements.length) f.push(`matchingWeapons:${weaponElements.filter((e) => e === superEl).length}`);
  f.push(...artifactFeatures(artifact, weaponTypes));
  return f;
}

// Score one table entry: sum of main effects + pair synergies, in SD units
function tableScore(tab, feats, job, why) {
  let v = 0;
  for (const f of feats) { const m = tab.main[f]; if (m) { v += m; why.push({ job, what: f, value: m / tab.sd }); } }
  for (let i = 0; i < feats.length; i++) for (let j = i + 1; j < feats.length; j++) {
    const p = tab.pairs[`${feats[i]} + ${feats[j]}`] ?? tab.pairs[`${feats[j]} + ${feats[i]}`];
    if (p) { v += p; why.push({ job, what: `${feats[i]} + ${feats[j]}`, value: p / tab.sd }); }
  }
  return v / tab.sd;
}

export function simScore(build, goalId = 'all', { weaponElements = [], gm = null, artifact = [], weaponTypes = {} } = {}) {
  const t = TABLES[build.subclass?.name];
  if (!t) return { score: 0, parts: {}, why: [], missing: true };
  const prof = goalProfile(goalId);
  const jobs = { ...(prof ? prof.jobs : { dps: 1, adclear: 1, survival: 1 }) };
  const perks = artifact.length ? artifact : (build.artifact?.perks || []).map((x) => x.name);
  const feats = featuresOf(build, weaponElements, perks, weaponTypes);
  const parts = {}, why = [];
  let total = 0, wsum = 0;
  const useGM = gm && t.tables['gm-adds'];
  if (useGM) jobs.survival = (jobs.survival || 0.5) * GM_WEIGHT.survivalMult;
  for (const [job, [scen, metric]] of Object.entries(useGM ? GM_SOURCE : SOURCE)) {
    const w = jobs[job] || 0; if (!w) continue;
    const tab = t.tables[scen]?.[metric]; if (!tab || !tab.sd) continue;
    const v = tableScore(tab, feats, job, why);
    parts[job] = +v.toFixed(2);
    total += w * v; wsum += w;
  }
  if (useGM) {
    const types = (gm.champions && gm.champions.length ? gm.champions : CHAMPION_TYPES).filter((x) => CHAMPION_TYPES.includes(x));
    let c = 0, n = 0;
    parts.championKillsPerMin = {};
    for (const ty of types) {
      const tab = t.tables['gm-champions']?.[`champ_${ty}`]; if (!tab) continue;
      const tmp = [];
      const predicted = Math.max(0, tab.mean + tableScore(tab, feats, `champions:${ty}`, tmp) * (tab.sd || 0));
      parts.championKillsPerMin[ty] = +predicted.toFixed(2);
      const v = Math.max(-2, Math.min(3, (predicted - CHAMP_REF.mean) / CHAMP_REF.sd));
      if (predicted < 0.05) why.push({ job: 'champions', what: `kit can't stun ${ty} champions on its own`, value: v });
      else if (tab.sd > 0.05) for (const x of tmp) why.push({ ...x, value: (x.value * tab.sd) / CHAMP_REF.sd });
      c += v; n++;
    }
    if (n) { parts.champions = +(c / n).toFixed(2); total += GM_WEIGHT.champions * (c / n); wsum += GM_WEIGHT.champions; }
    const surges = gm.surges || [];
    if (surges.length) {
      const sc = build.subclass || {};
      const superName = (sc.abilities || []).find((a) => KIND[a.kind] === 'super')?.name;
      const superEl = SUPER_ELEMENT[superName] || build.element;
      const hits = weaponElements.filter((e) => surges.includes(e)).length + (surges.includes(superEl) ? 1 : 0);
      parts.surge = +(hits * SURGE_BONUS).toFixed(2);
      if (hits) why.push({ job: 'surge', what: `${hits} surge match${hits > 1 ? 'es' : ''}`, value: hits * SURGE_BONUS });
    }
  }
  why.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const score = (wsum ? total / wsum : 0) + (parts.surge || 0);
  return { score: +score.toFixed(2), parts, gm: !!useGM, why: why.slice(0, 6).map((x) => ({ ...x, value: +x.value.toFixed(2) })) };
}
