// Scores a rolled build with the offline simulator's lookup tables. Instant: no simulation runs here.
// Usage in the roller:
//   import { loadSimTables, simScore } from './simscore.js';
//   await loadSimTables();                                  // once at startup (fetches data/sim/*.json)
//   const s = simScore(build, goalId, { weaponElements: ['strand', 'void', 'strand'] });
//   s.score  -> about -2..+2 (0 = average build for that subclass; +1 = one spread better)
//   s.parts  -> per-objective scores { dps, adclear, survival }
//   s.why    -> top reasons (pieces and pairs that helped or hurt the most)
import { goalProfile } from './goals.js';

const FILES = { Broodweaver: 'broodweaver', Voidwalker: 'voidwalker', Dawnblade: 'dawnblade', Stormcaller: 'stormcaller', Shadebinder: 'shadebinder', 'Prismatic Warlock': 'prismatic-warlock' };
// Which simulated fight answers which objective
const SOURCE = { dps: ['boss-dps', 'dps'], adclear: ['dense-adds', 'adclear'], survival: ['mixed-room', 'survival'] };
const TABLES = {};

export async function loadSimTables(base = './data/sim/') {
  await Promise.all(Object.entries(FILES).map(async ([name, file]) => {
    try { const r = await fetch(`${base}warlock-${file}.json?v=1797203631`); if (r.ok) TABLES[name] = await r.json(); } catch (e) { /* table missing: that subclass scores 0 */ }
  }));
  return Object.keys(TABLES);
}

const KIND = { grenades: 'grenade', melee: 'melee', class_abilities: 'class', supers: 'super' };
const SUPER_ELEMENT = {
  'Nova Warp': 'void', 'Nova Bomb: Vortex': 'void', 'Nova Bomb: Cataclysm': 'void', Stormtrance: 'arc', 'Chaos Reach': 'arc', "Winter's Wrath": 'stasis',
  Daybreak: 'solar', 'Well of Radiance': 'solar', 'Song of Flame': 'solar', Needlestorm: 'strand',
};

export function featuresOf(build, weaponElements = []) {
  const sc = build.subclass || {};
  const f = [...(sc.aspects || []).map((a) => a.name), ...(sc.fragments || []).map((x) => x.name)];
  if (build.exoticName) f.push(build.exoticName);
  let superName = null;
  for (const a of sc.abilities || []) { const k = KIND[a.kind]; if (k) f.push(`${k}:${a.name}`); if (k === 'super') superName = a.name; }
  const superEl = SUPER_ELEMENT[superName] || build.element;
  if (weaponElements.length) f.push(`matchingWeapons:${weaponElements.filter((e) => e === superEl).length}`);
  return f;
}

export function simScore(build, goalId = 'all', { weaponElements = [] } = {}) {
  const t = TABLES[build.subclass?.name];
  if (!t) return { score: 0, parts: {}, why: [], missing: true };
  const prof = goalProfile(goalId);
  const jobs = prof ? prof.jobs : { dps: 1, adclear: 1, survival: 1 };
  const feats = featuresOf(build, weaponElements);
  const parts = {}, why = [];
  let total = 0, wsum = 0;
  for (const [job, [scen, metric]] of Object.entries(SOURCE)) {
    const w = jobs[job] || 0; if (!w) continue;
    const tab = t.tables[scen]?.[metric]; if (!tab || !tab.sd) continue;
    let v = 0;
    for (const f of feats) { const m = tab.main[f]; if (m) { v += m; why.push({ job, what: f, value: m / tab.sd }); } }
    for (let i = 0; i < feats.length; i++) for (let j = i + 1; j < feats.length; j++) {
      const p = tab.pairs[`${feats[i]} + ${feats[j]}`] ?? tab.pairs[`${feats[j]} + ${feats[i]}`];
      if (p) { v += p; why.push({ job, what: `${feats[i]} + ${feats[j]}`, value: p / tab.sd }); }
    }
    parts[job] = +(v / tab.sd).toFixed(2);
    total += w * (v / tab.sd); wsum += w;
  }
  why.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return { score: wsum ? +(total / wsum).toFixed(2) : 0, parts, why: why.slice(0, 6).map((x) => ({ ...x, value: +x.value.toFixed(2) })) };
}
