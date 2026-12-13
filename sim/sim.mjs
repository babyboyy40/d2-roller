// D2 build loop simulator (offline). Plays a fight thousands of times with
// random kills and procs, and counts how often each ability comes back.
// Runs on your computer or mine, never inside the roller page.
// Usage: node sim/sim.mjs            -> writes sim/out/strand-threadling.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(here, 'data', f), 'utf8'));
const curves = load('stat-curves.json');
const P = load('strand-pieces.json');
const SCEN = load('scenarios.json');

// ---------- stat curves (Clarity Character-Stats v2) ----------
const compiled = new Map();
function evalCurve(segs, stat) {
  const x = Math.max(0, Math.min(100, Math.round(stat)));
  for (const [a, b, expr] of segs) {
    if (x >= a && x <= b) {
      if (!compiled.has(expr)) compiled.set(expr, new Function('x', `return ${expr};`));
      return compiled.get(expr)(x);
    }
  }
  throw new Error('stat out of range');
}
const cdScalar = (slot, stat) => evalCurve(curves.cooldownScalar[slot], stat);
const gainScalar = (stat) => evalCurve(curves.energyGainScalar, stat);

// ---------- seeded random so results repeat ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, weights) => { let x = r() * Object.values(weights).reduce((a, b) => a + b, 0); for (const [k, w] of Object.entries(weights)) { if ((x -= w) <= 0) return k; } return Object.keys(weights)[0]; };

// ---------- one fight ----------
export function runFight(build, scen, seed) {
  const r = rng(seed);
  const dt = 0.1;
  const A = P.abilities;
  const gren = A[build.grenade], cls = A[build.classAbility], sup = A[build.super];
  const grenCd = gren.baseCooldown * (build.warlock ? P.classModifiers.Warlock.grenadeCooldownMult : 1) * cdScalar('grenade', build.stats.grenade);
  const classCd = cls.baseCooldown * cdScalar('class', build.stats.class);
  const gGain = gainScalar(build.stats.grenade), cGain = gainScalar(build.stats.class), sGain = gainScalar(build.stats.super);
  const has = (name) => build.pieces.includes(name);
  const WC = P["Weaver's Call"], RB = P['Thread of Rebirth'];
  const evo = has('Thread of Evolution') ? P['Thread of Evolution'].threadlingDamageMult : 1;

  const st = { gren: 1, cls: 1, sup: 0, perched: 0, perchProg: 0, lastDmgPerch: -99, rebirth: 0,
    hatchKills: [], siphonKills: [], lastSiphon: -99, lastFirepower: -99, nests: [], flying: [] };
  const out = { grenades: 0, classCasts: 0, supers: 0, threadlings: 0, threadlingKills: 0,
    src: { grenade: 0, nest: 0, classCast: 0, perched: 0, rebirth: 0, hatchling: 0 },
    classEnergy: { passive: 0, threadlingHits: 0 }, grenEnergy: { passive: 0, generation: 0 }, superEnergy: { passive: 0, orbs: 0 }, orbs: 0 };

  const spawn = (n, source, t) => { for (let i = 0; i < n; i++) st.flying.push(t + 1.0 + r() * 1.5); out.threadlings += n; out.src[source] += n; };
  const weaverKill = (rank) => {
    if (!has("Weaver's Call")) return;
    st.perchProg += WC.killProgress[rank] ?? 0;
    while (st.perchProg >= 1) { st.perchProg -= 1; st.perched = Math.min(WC.maxPerched, st.perched + 1); }
  };
  const addSuper = (amt, kind) => { st.sup = Math.min(1, st.sup + amt); out.superEnergy[kind] += amt; };

  for (let t = 0; t < scen.duration; t += dt) {
    // passive regen
    const g = dt / grenCd, c = dt / classCd, s = dt / sup.baseCooldown;
    st.gren = Math.min(1, st.gren + g); out.grenEnergy.passive += g;
    st.cls = Math.min(1, st.cls + c); out.classEnergy.passive += c;
    addSuper(s, 'passive');

    // weapon damage: Thread of Generation + Weaver's Call damage perching
    const hits = scen.weaponHitsPerSec * dt;
    if (has('Thread of Generation')) {
      const e = hits * P['Thread of Generation'].grenadeEnergyPerHit * gren.chunkScalar * gGain;
      st.gren = Math.min(1, st.gren + e); out.grenEnergy.generation += e;
    }
    if (has("Weaver's Call") && t - st.lastDmgPerch >= WC.damageGenMinInterval) {
      st.lastDmgPerch = t; st.perched = Math.min(WC.maxPerched, st.perched + 1);
    }

    // weapon kills
    for (const [rank, rate] of Object.entries(scen.weaponKillsPerSec)) {
      if (rate <= 0 || r() >= rate * dt) continue;
      const slot = pick(r, scen.slotShare);
      const w = build.weapons[slot];
      weaverKill(rank);
      if (w.strand) {
        if (has('Thread of Rebirth')) {
          const [prog, n] = RB.progress[rank];
          st.rebirth += prog;
          if (st.rebirth >= 1) { st.rebirth -= 1; spawn(n, 'rebirth', t); }
        }
        if (build.mods.includes('Strand Siphon')) {
          const SS = P['Strand Siphon'];
          if (t - st.lastSiphon > 1) {
            st.siphonKills = st.siphonKills.filter((k) => t - k <= SS.window); st.siphonKills.push(t);
            if (st.siphonKills.length >= SS.killsNeeded) { st.siphonKills = []; st.lastSiphon = t; out.orbs++; addSuper(SS.superPerOrb * sGain, 'orbs'); }
          }
        }
      }
      if (w.perks?.includes('Hatchling')) {
        const H = P.Hatchling;
        st.hatchKills = st.hatchKills.filter((k) => t - k <= 3); st.hatchKills.push(t);
        if (r() < H.precisionKillChance || st.hatchKills.length >= 3) { st.hatchKills = []; spawn(1, 'hatchling', t); }
      }
    }

    // throw grenade when ready (charged nest with Mindspun)
    if (st.gren >= 1) {
      st.gren = 0; out.grenades++;
      if (has('Mindspun Invocation')) { const M = P['Mindspun Invocation']; spawn(M.nestInstant, 'nest', t); for (let k = M.nestEvery; k <= M.nestDuration; k += M.nestEvery) st.nests.push(t + k); }
      else spawn(P.threadlingGrenade.threadlingsOnImpact, 'grenade', t);
      for (const [rank, n] of Object.entries(scen.grenadeKills)) {
        let kills = Math.floor(n) + (r() < n % 1 ? 1 : 0);
        for (let k = 0; k < kills; k++) weaverKill(rank);
        if (kills > 0 && build.mods.includes('Firepower') && t - st.lastFirepower >= P.Firepower.cooldown) { st.lastFirepower = t; out.orbs++; addSuper(P.Firepower.superPerOrb * sGain, 'orbs'); }
      }
    }
    st.nests = st.nests.filter((at) => { if (at <= t) { spawn(1, 'nest', t); return false; } return true; });

    // class ability when ready: 3 new + all perched
    if (st.cls >= 1) {
      st.cls = 0; out.classCasts++;
      if (has("Weaver's Call")) { spawn(WC.onClassCast, 'classCast', t); spawn(st.perched, 'perched', t); st.perched = 0; }
    }

    // threadlings arriving
    st.flying = st.flying.filter((at) => {
      if (at > t) return true;
      const rank = pick(r, scen.threadlingTargets);
      if (has("Weaver's Call")) { const e = WC.classEnergyPerHit * cls.chunkScalar * cGain; st.cls = Math.min(1, st.cls + e); out.classEnergy.threadlingHits += e; }
      if (has('Thread of Generation')) { const e = P['Thread of Generation'].grenadeEnergyPerHit * gren.chunkScalar * gGain; st.gren = Math.min(1, st.gren + e); out.grenEnergy.generation += e; }
      if (r() < Math.min(1, P.threadlingKillChance[rank] * evo)) { out.threadlingKills++; weaverKill(rank); }
      return false;
    });

    if (st.sup >= 1) { st.sup = 0; out.supers++; }
  }
  return out;
}

// ---------- batch: average many fights ----------
export function simulate(build, scenKey, runs = 150) {
  const scen = SCEN[scenKey];
  const sum = {};
  const add = (o, prefix = '') => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'object') add(v, prefix + k + '.'); else sum[prefix + k] = (sum[prefix + k] || 0) + v; } };
  for (let i = 0; i < runs; i++) add(runFight(build, scen, 1000 + i));
  const perMin = 60 / scen.duration;
  const avg = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / runs]));
  return {
    grenadesPerMin: +(avg.grenades * perMin).toFixed(2),
    classPerMin: +(avg.classCasts * perMin).toFixed(2),
    supersPer10Min: +(avg.supers * perMin * 10).toFixed(2),
    threadlingsPerMin: +(avg.threadlings * perMin).toFixed(1),
    threadlingKillsPerMin: +(avg.threadlingKills * perMin).toFixed(1),
    threadlingSources: Object.fromEntries(Object.keys(sum).filter((k) => k.startsWith('src.')).map((k) => [k.slice(4), +(avg[k] * perMin).toFixed(1)])),
    classFromThreadlings: +(avg['classEnergy.threadlingHits'] / (avg['classEnergy.threadlingHits'] + avg['classEnergy.passive'])).toFixed(2),
    grenadeFromGeneration: +(avg['grenEnergy.generation'] / (avg['grenEnergy.generation'] + avg['grenEnergy.passive'] || 1)).toFixed(2),
    orbsPerMin: +(avg.orbs * perMin).toFixed(2),
  };
}

// ---------- the Strand Threadling test ----------
const base = {
  warlock: true, grenade: 'Threadling Grenade', classAbility: 'Healing Rift', super: 'Needlestorm', melee: 'Arcane Needle',
  pieces: ["Weaver's Call", 'Mindspun Invocation', 'Thread of Rebirth', 'Thread of Generation', 'Thread of Evolution', 'Thread of Warding'],
  mods: ['Firepower', 'Strand Siphon'],
};
const loadouts = {
  '1 Strand (heavy only)': { primary: { strand: false }, special: { strand: false }, heavy: { strand: true } },
  '3 Strand, no Hatchling': { primary: { strand: true }, special: { strand: true }, heavy: { strand: true } },
  '3 Strand + Hatchling primary': { primary: { strand: true, perks: ['Hatchling'] }, special: { strand: true }, heavy: { strand: true } },
};
const statSets = [];
for (const grenade of [30, 70, 100]) for (const cls of [30, 70, 100]) statSets.push({ grenade, class: cls, super: 50 });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = [];
  for (const scenKey of Object.keys(SCEN).filter((k) => !k.startsWith('_'))) {
    for (const [lname, weapons] of Object.entries(loadouts)) {
      for (const stats of statSets) {
        results.push({ scenario: scenKey, loadout: lname, stats, ...simulate({ ...base, weapons, stats }, scenKey) });
      }
    }
  }
  mkdirSync(join(here, 'out'), { recursive: true });
  writeFileSync(join(here, 'out', 'strand-threadling.json'), JSON.stringify({ generated: new Date().toISOString(), build: base, results }, null, 1));
  const show = results.filter((x) => (x.stats.grenade === 70 && x.stats.class === 70) || (x.stats.grenade === 100 && x.stats.class === 100) || (x.stats.grenade === 30 && x.stats.class === 30));
  console.table(show.map((x) => ({ scen: x.scenario, loadout: x.loadout, g: x.stats.grenade, c: x.stats.class, gren: x.grenadesPerMin, rift: x.classPerMin, thr: x.threadlingsPerMin, thrKills: x.threadlingKillsPerMin, riftFromThr: x.classFromThreadlings, grenFromGen: x.grenadeFromGeneration, sup10: x.supersPer10Min })));
}
