// Runs thousands of random Warlock builds for one subclass and writes lookup tables:
//   sim/out/warlock-<subclass>.json
// For every scenario and every score (dps / adclear / survival):
//   main  = how much a piece changes the score on average when it's in the build
//   pairs = extra boost two pieces give together beyond their separate effects (synergy)
// Usage: node sim/batch.mjs Broodweaver [builds=1200] [runs=3] [--only gm]
//   --only <prefix> runs just the scenarios starting with <prefix> and merges them into the existing out file
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, rng } from './lib.mjs';
import { simulate, SCENARIOS } from './engine.mjs';
import { STRAND } from './pieces/strand.mjs';
import { EXOTICS, NOT_MODELED, EXOTIC_ELEMENTS } from './pieces/exotics.mjs';
import { MODS } from './pieces/mods.mjs';
import { VOID, VOID_CORE } from './pieces/void.mjs';
import { SOLAR, SOLAR_CORE } from './pieces/solar.mjs';
import { ARC, ARC_CORE } from './pieces/arc.mjs';
import { STASIS, STASIS_CORE } from './pieces/stasis.mjs';
import { PRISMATIC, PRISM_CORE } from './pieces/prismatic.mjs';
import { ARTIFACT, ARTIFACT_DATA } from './pieces/artifact.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROSTER = load('warlock-roster.json');
const ELEMENTS = ['kinetic', 'solar', 'arc', 'void', 'stasis', 'strand'];
const GRENADE_EL = {};
for (const sc of Object.values(ROSTER.subclasses)) if (sc.element !== 'prismatic') for (const g of sc.grenade) GRENADE_EL[g] = sc.element;
GRENADE_EL['Healing Grenade'] = 'solar';
const SUPER_EL = {};
for (const sc of Object.values(ROSTER.subclasses)) if (sc.element !== 'prismatic') for (const s of sc.super) SUPER_EL[s] = sc.element;

export const ALL_PIECES = { ...STRAND, ...VOID, ...SOLAR, ...ARC, ...STASIS, ...PRISMATIC, ...EXOTICS, ...MODS, ...ARTIFACT, _voidCore: VOID_CORE, _solarCore: SOLAR_CORE, _arcCore: ARC_CORE, _stasisCore: STASIS_CORE, _prismCore: PRISM_CORE };

export function randomBuild(subclass, r) {
  const sc = ROSTER.subclasses[subclass];
  const pickN = (arr, n) => { const a = [...arr], out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]); return out; };
  const one = (arr) => arr[Math.floor(r() * arr.length)];
  const aspects = pickN(sc.aspects, 2);
  const fragments = pickN(sc.fragments, 4); // fragment slots: 4 GUESS for all aspect pairs
  const exotic = r() < 0.9 ? one(ROSTER.exoticArmor.filter((x) => !NOT_MODELED.includes(x) && (EXOTIC_ELEMENTS[x] || []).some((e) => e === 'any' || e === sc.element))) : null;
  const sup = one(sc.super);
  const superElement = SUPER_EL[sup] || sc.element;
  const wEl = (slot) => (r() < 0.45 ? superElement : one(slot === 'primary' ? ELEMENTS : ELEMENTS.filter((e) => e !== 'kinetic' || slot !== 'heavy')));
  const grenade = one(sc.grenade);
  // weapon types (needed by artifact champion perks and a few exotics)
  const types = { primary: one(['handcannon', 'pulse', 'smg', 'auto', 'scout', 'bow', 'sidearm']), special: r() < 0.15 ? 'fusion' : one(['sniper', 'shotgun', 'glaive', 'trace', 'fusion']), heavy: one(['machinegun', 'rocket', 'linearfusion', 'sword', 'grenadelauncher']) };
  // artifact: for each champion type, 35% of builds bring a matching anti-champion perk + weapon; other modeled perks 35% each
  const CP = ARTIFACT_DATA.championPerks;
  const artifact = [];
  for (const champ of ['barrier', 'overload', 'unstoppable']) if (r() < 0.35) {
    const opts = Object.entries(CP).filter(([, c]) => c.champion === champ && !c.anyKinetic);
    const [name, c] = one(opts); artifact.push(name); types[c.slot] = one(c.weaponTypes);
  }
  for (const n of Object.keys(ARTIFACT)) if (!(CP[n] && !CP[n].anyKinetic) && r() < 0.35) artifact.push(n);
  return {
    subclass, superElement, grenade, grenadeElement: GRENADE_EL[grenade] || sc.element,
    melee: one(sc.melee), class: one(sc.class), super: sup,
    aspects, fragments, exotic, artifact,
    pieces: [...aspects, ...fragments, ...(exotic ? [exotic] : []), ...artifact],
    weapons: { primary: { element: wEl('primary'), type: types.primary }, special: { element: wEl('special'), type: types.special }, heavy: { element: wEl('heavy'), type: types.heavy } },
    stats: { grenade: 70, melee: 70, class: 70, super: 70 },
  };
}

// Features used for the tables: every piece plus the chosen abilities and "weapons match Super element"
export function featuresOf(b) {
  const CP = ARTIFACT_DATA.championPerks;
  const f = [...b.aspects, ...b.fragments, ...(b.exotic ? [b.exotic] : []), ...b.artifact.map((n) => (CP[n] && !CP[n].anyKinetic ? `artifactStun:${CP[n].champion}` : `artifact:${n}`)), `grenade:${b.grenade}`, `melee:${b.melee}`, `class:${b.class}`, `super:${b.super}`];
  const match = ['primary', 'special', 'heavy'].filter((s) => b.weapons[s].element === b.superElement).length;
  f.push(`matchingWeapons:${match}`);
  return f;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const subclass = process.argv[2] || 'Broodweaver';
  const N = +(process.argv[3] || 1200), RUNS = +(process.argv[4] || 3);
  const r = rng(42);
  const oi = process.argv.indexOf('--only'); const only = oi > 0 ? process.argv[oi + 1] : null;
  const scenKeys = Object.keys(SCENARIOS).filter((k) => !k.startsWith('_') && (!only || k.startsWith(only)));
  const metricsOf = (s) => SCENARIOS[s].metrics || ['dps', 'adclear', 'survival'];
  const rows = [];
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const b = randomBuild(subclass, r);
    const res = {};
    for (const s of scenKeys) res[s] = simulate(b, s, ALL_PIECES, RUNS, 1000 + i).score;
    rows.push({ f: featuresOf(b), res, b });
    if (i % 200 === 0) console.error(`${i}/${N} builds, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const tables = {};
  for (const s of scenKeys) {
    tables[s] = {};
    for (const metric of metricsOf(s)) {
      const y = rows.map((x) => x.res[s][metric]);
      const mean = y.reduce((a, b) => a + b, 0) / y.length;
      const feats = [...new Set(rows.flatMap((x) => x.f))];
      const idx = new Map(feats.map((f) => [f, rows.map((x) => x.f.includes(f))]));
      const avg = (mask) => { let s2 = 0, n = 0; for (let i = 0; i < y.length; i++) if (mask(i)) { s2 += y[i]; n++; } return n ? [s2 / n, n] : [null, 0]; };
      const sd = Math.sqrt(y.reduce((a, v) => a + (v - mean) ** 2, 0) / y.length) || 1e-9;
      const main = {};
      for (const f of feats) { const m = idx.get(f); const [w, nw] = avg((i) => m[i]); const [wo] = avg((i) => !m[i]); if (nw >= 15 && wo != null) main[f] = +(w - wo).toFixed(3); }
      const pairs = {};
      const pf = feats.filter((f) => !f.startsWith('matchingWeapons') || true);
      for (let a = 0; a < pf.length; a++) for (let c = a + 1; c < pf.length; c++) {
        const A = idx.get(pf[a]), C = idx.get(pf[c]);
        const [ab, nab] = avg((i) => A[i] && C[i]); if (nab < 10) continue;
        const [aOnly, na] = avg((i) => A[i] && !C[i]); const [cOnly, nc] = avg((i) => !A[i] && C[i]); const [none, n0] = avg((i) => !A[i] && !C[i]);
        if ([aOnly, cOnly, none].some((v) => v == null)) continue;
        const syn = ab - aOnly - cOnly + none;
        const se = sd * Math.sqrt(1 / nab + 1 / na + 1 / nc + 1 / n0);
        // keep only synergies that are clearly bigger than random noise (4 standard errors, since thousands of pairs get tested) and big enough to matter
        if (Math.abs(syn) > 4 * se && Math.abs(syn) > 0.03 * Math.abs(mean)) pairs[`${pf[a]} + ${pf[c]}`] = +syn.toFixed(3);
      }
      tables[s][metric] = { mean: +mean.toFixed(3), sd: +sd.toFixed(3), main, pairs };
    }
  }
  mkdirSync(join(here, 'out'), { recursive: true });
  const top = {};
  for (const s of scenKeys) for (const metric of metricsOf(s)) {
    const best = [...rows].sort((a, b) => b.res[s][metric] - a.res[s][metric]).slice(0, 5).map((x) => ({ score: x.res[s][metric], build: { grenade: x.b.grenade, melee: x.b.melee, class: x.b.class, super: x.b.super, aspects: x.b.aspects, fragments: x.b.fragments, exotic: x.b.exotic, weapons: x.b.weapons } }));
    (top[s] ||= {})[metric] = best;
  }
  const outFile = join(here, 'out', `warlock-${subclass.toLowerCase().replace(/\s+/g, '-')}.json`);
  let out = { generated: new Date().toISOString(), subclass, builds: N, runsPerBuild: RUNS, stats: 'all 70', tables: {}, topBuilds: {} };
  if (only && existsSync(outFile)) { const prev = JSON.parse(readFileSync(outFile, 'utf8')); out = { ...prev, generated: out.generated }; }
  Object.assign(out.tables, tables); Object.assign(out.topBuilds, top);
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  console.error(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
