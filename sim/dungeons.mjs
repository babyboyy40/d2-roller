// Solo Master dungeon builds.
//
// Stage 1 (per subclass, slow):  node sim/dungeons.mjs sample "<Subclass>" 1200
//   simulates random builds in the three dng-* fights (solo, champions, boss) and saves out/dng-<sub>.json
// Stage 2 (fast):                node sim/dungeons.mjs pick
//   pools all subclasses, re-simulates the best candidates with more runs to cut noise,
//   then picks a build per dungeon (weights from that dungeon's bosses) and writes out/solo-dungeons.json
//
// Weights are GUESSES: solo flawless means dying ends the run, so survival counts double.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './lib.mjs';
import { simulate } from './engine.mjs';
import { randomBuild, ALL_PIECES } from './batch.mjs';
import { ARTIFACT_DATA } from './pieces/artifact.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SUBCLASSES = ['Broodweaver', 'Voidwalker', 'Dawnblade', 'Stormcaller', 'Shadebinder', 'Prismatic Warlock'];
const FIGHTS = ['dng-adds', 'dng-champions', 'dng-boss'];
const fileOf = (sub) => join(here, 'out', `dng-${sub.toLowerCase().replace(/\s+/g, '-')}.json`);

function run(b, runs, seed) {
  const r = {};
  for (const f of FIGHTS) Object.assign(r, prefix(f, simulate(b, f, ALL_PIECES, runs, seed).score));
  return r;
}
const prefix = (f, sc) => Object.fromEntries(Object.entries(sc).map(([k, v]) => [`${f}:${k}`, v]));

// metric -> job. survival is averaged over the add room and the boss room.
const JOB = {
  survival: ['dng-adds:survival', 'dng-boss:survival'],
  adclear: ['dng-adds:adclear'],
  dps: ['dng-boss:dps'],
  champions: ['dng-champions:champ_barrier', 'dng-champions:champ_overload', 'dng-champions:champ_unstoppable'],
};

// Dungeon list: bosses from theaegisrelic's Boss Damage sheet (data/boss-damage.json)
const DUNGEONS = ['The Shattered Throne', 'Pit of Heresy', 'Prophecy', 'Grasp of Avarice', 'Duality', 'Spire of the Watcher', 'Ghosts of the Deep', "Warlord's Ruin", "Vesper's Host", 'Sundered Doctrine', 'Equilibrium'];

// Per-dungeon weights from its bosses (GUESS formula): tankier bosses push boss damage, "Many" adds push add clear.
function weightsFor(bosses) {
  const hp = bosses.reduce((a, b) => a + b[2], 0);
  const many = bosses.filter((b) => /Many/.test(b[4])).length / bosses.length;
  return {
    survival: 2,
    champions: 1,
    dps: +Math.min(2, Math.max(0.6, hp / 250000)).toFixed(2),
    adclear: +(0.6 + 0.8 * many).toFixed(2),
  };
}

const mode = process.argv[2];
if (mode === 'sample') {
  const sub = process.argv[3]; const N = +(process.argv[4] || 1200);
  const r = rng(777 + SUBCLASSES.indexOf(sub));
  const rows = []; const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const b = randomBuild(sub, r);
    rows.push({ b, s: run(b, 3, 5000 + i) });
    if (i % 200 === 0) console.error(`${sub} ${i}/${N} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  writeFileSync(fileOf(sub), JSON.stringify(rows));
  console.error(`${sub} done ${((Date.now() - t0) / 1000).toFixed(0)}s`);
} else if (mode === 'pick') {
  const rows = SUBCLASSES.filter((s) => existsSync(fileOf(s))).flatMap((s) => JSON.parse(readFileSync(fileOf(s), 'utf8')));
  // pooled z-scores so subclasses compare on one scale
  const keys = Object.values(JOB).flat();
  const norm = {};
  for (const k of keys) {
    const y = rows.map((x) => x.s[k]); const m = y.reduce((a, b) => a + b, 0) / y.length;
    norm[k] = { m, sd: Math.sqrt(y.reduce((a, v) => a + (v - m) ** 2, 0) / y.length) || 1e-9 };
  }
  const jobZ = (s) => Object.fromEntries(Object.entries(JOB).map(([j, ks]) => [j, ks.reduce((a, k) => a + (s[k] - norm[k].m) / norm[k].sd, 0) / ks.length]));
  const total = (z, w) => Object.keys(w).reduce((a, j) => a + w[j] * z[j], 0) / Object.values(w).reduce((a, b) => a + b, 0);

  const bossRows = JSON.parse(readFileSync(join(here, 'data', 'boss-damage.json'), 'utf8')).bosses;
  const enc = existsSync(join(here, 'out', 'encounter-weapons.json')) ? JSON.parse(readFileSync(join(here, 'out', 'encounter-weapons.json'), 'utf8')).encounters : [];
  const dungeons = DUNGEONS.map((d) => ({ name: d, bosses: bossRows.filter((b) => b[0] === d) }));
  for (const d of dungeons) d.weights = weightsFor(d.bosses);

  // candidates: top 12 per subclass under each dungeon's weights, re-simulated with 20 runs
  const cand = new Set();
  for (const sub of SUBCLASSES) {
    const mine = rows.filter((x) => x.b.subclass === sub).map((x) => ({ x, z: jobZ(x.s) }));
    for (const d of dungeons) [...mine].sort((a, b) => total(b.z, d.weights) - total(a.z, d.weights)).slice(0, 12).forEach((c) => cand.add(c.x));
  }
  console.error(`re-simulating ${cand.size} candidates x20 runs`);
  const t0 = Date.now();
  const fine = [...cand].map((x, i) => ({ b: x.b, s: run(x.b, 20, 90000 + i) }));
  console.error(`done ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  for (const f of fine) f.z = jobZ(f.s);

  const champsPerMin = (s) => ({ barrier: +s['dng-champions:champ_barrier'].toFixed(2), overload: +s['dng-champions:champ_overload'].toFixed(2), unstoppable: +s['dng-champions:champ_unstoppable'].toFixed(2) });
  const show = (f, w) => ({
    score: +total(f.z, w).toFixed(2),
    jobs: Object.fromEntries(Object.entries(f.z).map(([k, v]) => [k, +v.toFixed(2)])),
    raw: { survivalDR: +((f.s['dng-adds:survival'] + f.s['dng-boss:survival']) / 2).toFixed(1), killsPerMin: f.s['dng-adds:adclear'], bossDps: f.s['dng-boss:dps'], championsPerMin: champsPerMin(f.s) },
    build: { subclass: f.b.subclass, super: f.b.super, grenade: f.b.grenade, melee: f.b.melee, class: f.b.class, aspects: f.b.aspects, fragments: f.b.fragments, exotic: f.b.exotic,
      // only the anti-champion perks are kept: they decide champion coverage. The roller picks the rest of the artifact.
      championPerks: f.b.artifact.filter((n) => ARTIFACT_DATA.championPerks[n]), weapons: f.b.weapons },
  });
  const general = { survival: 2, champions: 1, dps: 1, adclear: 1 };
  const bestPerSub = Object.fromEntries(SUBCLASSES.map((sub) => {
    const mine = fine.filter((f) => f.b.subclass === sub).sort((a, b) => total(b.z, general) - total(a.z, general));
    return [sub, mine[0] ? show(mine[0], general) : null];
  }));
  const out = {
    _about: 'Solo Master dungeon builds (Warlock). Simulated: dng-adds / dng-champions / dng-boss fights (solo, tough 1.8, one champion of each type). Scores are pooled z-scores (0 = average random build). Weights per dungeon from its bosses (GUESS). Heavy/special from encounter-weapons.json (fireteam-based damage sheet). Generated ' + new Date().toISOString(),
    weightsGeneral: general,
    bestPerSubclass: bestPerSub,
    dungeons: dungeons.map((d) => {
      const ranked = [...fine].sort((a, b) => total(b.z, d.weights) - total(a.z, d.weights));
      const seen = new Set(); const picks = [];
      for (const f of ranked) { if (seen.has(f.b.subclass)) continue; seen.add(f.b.subclass); picks.push(show(f, d.weights)); if (picks.length === 3) break; }
      return {
        name: d.name, weights: d.weights,
        bosses: d.bosses.map((b) => {
          const e = enc.find((x) => x.activity === b[0] && x.boss === b[1]);
          return { boss: b[1], range: b[3], adds: b[4], heavy: e?.heavy.slice(0, 2), special: e?.special.slice(0, 2) };
        }),
        picks,
      };
    }),
  };
  writeFileSync(join(here, 'out', 'solo-dungeons.json'), JSON.stringify(out, null, 1));
  for (const d of out.dungeons) console.log(d.name.padEnd(22), d.picks.map((p) => `${p.build.subclass}/${p.build.exotic} ${p.score}`).join(' | '));
} else {
  console.error('usage: node sim/dungeons.mjs sample "<Subclass>" [N] | pick');
}
