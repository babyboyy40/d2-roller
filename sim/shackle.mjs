// Simulates the roller's Strand Warlock "Greenwire Pugilist" (Shackle + Weavewalk + Mindspun)
// and variants, to see which loop chains actually pay off.
// Usage: node sim/shackle.mjs   -> writes sim/out/shackle-weavewalk.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, cdScalar, gainScalar, rng, pick, above100 } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const P = load('strand-pieces.json');
const SCEN = load('scenarios.json');

export function runFight(build, scenKey, seed) {
  const scen = SCEN[scenKey];
  const r = rng(seed);
  const dt = 0.1;
  const has = (n) => build.pieces.includes(n);
  const mod = (n) => build.mods.includes(n);
  const gren = P.abilities['Shackle Grenade'], cls = P.abilities['Empowering Rift'], mel = P.abilities['Arcane Needle'], sup = P.abilities.Needlestorm;
  const sGain = gainScalar(build.stats.super), cGain = gainScalar(build.stats.class), mGain = gainScalar(build.stats.melee);
  const classCd = cls.baseCooldown * cdScalar('class', build.stats.class);
  const melCd = mel.baseCooldown * cdScalar('melee', build.stats.melee);
  const ER = P['Empowering Rift'], NZ = P["Nezarec's Sin"], WW = P.Weavewalk, AC = P.armorCharge;
  const standShare = ER.standInRift[scenKey];

  const st = { gren: 1, cls: 1, mel: 1, sup: 0, trance: -1, rift: -1, inRiftThisCast: false, nez: -1, mail: -1,
    lastMind: -99, lastWisdom: -99, lastTangle: -99, tangles: [], siphon: [], lastSiphon: -99, ac: [], walkUntil: -1 };
  const o = { grenades: 0, rifts: 0, supers: 0, weavewalks: 0, tangles: 0, orbs: 0, suspendedKills: 0, perched: 0,
    cls: { passive: 0, rift: 0, nezarec: 0, mind: 0, classy: 0, distribution: 0 },
    mel: { passive: 0, rift: 0, nezarec: 0, fury: 0, distribution: 0 },
    gren: { passive: 0, rift: 0, nezarec: 0, distribution: 0 },
    sup: { passive: 0, nezarec: 0, orbs: 0, dynamo: 0, distribution: 0 },
    tranceUptime: 0, nezUptime: 0, mailUptime: 0 };
  const add = (bar, src, amt) => { const k = bar === 'gren' ? 'gren' : bar; const before = st[k]; st[k] = Math.min(1, st[k] + amt); o[bar][src] += st[k] - before; };
  const orb = (superAmt) => {
    o.orbs++; add('sup', 'orbs', superAmt * sGain);
    if (mod('Grenade Font')) { st.ac.push(0); if (st.ac.length > AC.max) st.ac.shift(); }
  };

  for (let t = 0; t < scen.duration; t += dt) {
    // armor charge decay (one stack per decayEvery seconds)
    st.ac = st.ac.map((a) => a + dt); if (st.ac.length && st.ac[0] >= AC.decayEvery) { st.ac.shift(); st.ac = st.ac.map(() => 0); }
    const grenStat = Math.min(100, build.stats.grenade + (st.ac.length && mod('Grenade Font') ? P['Grenade Font'].grenadeStat : 0));
    const grenCd = gren.baseCooldown * P.classModifiers.Warlock.grenadeCooldownMult * cdScalar('grenade', grenStat);

    const inRift = t < st.rift && st.inRiftThisCast;
    const nezOn = has("Nezarec's Sin") && t < st.nez;
    if (nezOn) o.nezUptime += dt; if (t < st.trance) o.tranceUptime += dt; if (t < st.mail) o.mailUptime += dt;

    // passive regen, split into base / rift bonus / Nezarec bonus
    const g = dt / grenCd, c = dt / classCd, m = dt / melCd, s = dt / sup.baseCooldown;
    add('gren', 'passive', g); add('cls', 'passive', c); add('sup', 'passive', s);
    if (t >= st.walkUntil) add('mel', 'passive', m);
    if (inRift) { add('gren', 'rift', g * ER.grenMeleeRegenBonus); add('cls', 'rift', c * ER.classRegenBonus); add('mel', 'rift', m * ER.grenMeleeRegenBonus); }
    if (nezOn) { add('gren', 'nezarec', g * NZ.grenMeleeRegenBonus); add('mel', 'nezarec', m * NZ.grenMeleeRegenBonus); add('cls', 'nezarec', c * NZ.classSuperRegenBonus); add('sup', 'nezarec', s * NZ.classSuperRegenBonus); }

    // Weavewalk drains melee while active
    if (t < st.walkUntil) { st.mel = Math.max(0, st.mel - WW.drainPerSec * dt); if (r() < dt / WW.perchedEvery) o.perched++; }

    // weapon kills
    for (const [rank, rate] of Object.entries(scen.weaponKillsPerSec)) {
      if (rate <= 0 || r() >= rate * dt) continue;
      const slot = pick(r, scen.slotShare);
      const w = build.weapons[slot];
      const inTrance = t < st.trance;
      const suspended = inTrance && r() < P.suspendedKillShare.inTrance;
      if (suspended) {
        o.suspendedKills++;
        if (has('Thread of Mind') && t - st.lastMind >= P['Thread of Mind'].cooldown) { st.lastMind = t; add('cls', 'mind', P['Thread of Mind'].classEnergy[rank] * cls.chunkScalar * cGain); }
        if (has('Thread of Wisdom') && t - st.lastWisdom >= P['Thread of Wisdom'].cooldown) { st.lastWisdom = t; orb(P['Thread of Wisdom'].superPerOrb); }
      }
      if (w.void && has("Nezarec's Sin")) st.nez = Math.max(st.nez, t + NZ.window); // Void kill: 2.5s window (Suppress extensions not modeled)
      if (w.perks?.includes('Classy Contender')) add('cls', 'classy', P['Classy Contender'].classEnergy * cls.chunkScalar * cGain);
      if (w.strand && mod('Harmonic Siphon') && t - st.lastSiphon > 1) {
        st.siphon = st.siphon.filter((k) => t - k <= P['Harmonic Siphon'].window); st.siphon.push(t);
        if (st.siphon.length >= P['Harmonic Siphon'].killsNeeded) { st.siphon = []; st.lastSiphon = t; orb(P['Harmonic Siphon'].superPerOrb); }
      }
      if (has('Thread of Transmutation') && t < st.mail && t - st.lastTangle >= P['Thread of Transmutation'].tangleCooldown) {
        st.lastTangle = t; o.tangles++; if (r() < P.tangle.useChance) st.tangles.push(t + 2);
      }
    }

    // Tangles being shot/thrown: damage instances feed Thread of Fury
    st.tangles = st.tangles.filter((at) => {
      if (at > t) return true;
      if (has('Thread of Fury')) for (const [rank, n] of Object.entries(P.tangle.hits)) {
        const hitsN = Math.floor(n) + (r() < n % 1 ? 1 : 0);
        for (let i = 0; i < hitsN; i++) add('mel', 'fury', P['Thread of Fury'].meleeEnergy[rank] * mel.chunkScalar * mGain);
      }
      return false;
    });

    // Consume Shackle for Weaver's Trance when ready
    if (st.gren >= 1) { st.gren = 0; o.grenades++; st.trance = t + P['Shackle (Mindspun)'].tranceDuration; }

    // Empowering Rift when ready
    if (st.cls >= 1) {
      st.cls = 0; o.rifts++; st.rift = t + ER.duration; st.inRiftThisCast = r() < standShare;
      if (mod('Dynamo')) add('sup', 'dynamo', P.Dynamo.superOnClass * P.Dynamo.warlockMult * sGain);
      if (mod('Distribution')) { const D = P.Distribution; add('gren', 'distribution', D.abilityEnergy * gren.chunkScalar); add('mel', 'distribution', D.abilityEnergy * mel.chunkScalar); add('cls', 'distribution', D.abilityEnergy * cls.chunkScalar); add('sup', 'distribution', D.superEnergy); }
    }

    // Weavewalk when melee is full
    if (has('Weavewalk') && st.mel >= 1 && t >= st.walkUntil) {
      o.weavewalks++; st.mel -= WW.activationCost; st.walkUntil = t + WW.activeSecs;
      st.mail = t + WW.activeSecs + WW.wovenMailMin + (WW.wovenMailMax - WW.wovenMailMin) * Math.min(1, WW.activeSecs / 10);
    }

    if (st.sup >= 1) { st.sup = 0; o.supers++; }
  }
  return o;
}

export function simulate(build, scenKey, runs = 150) {
  const scen = SCEN[scenKey];
  const sum = {};
  const acc = (obj, p = '') => { for (const [k, v] of Object.entries(obj)) { if (typeof v === 'object') acc(v, p + k + '.'); else sum[p + k] = (sum[p + k] || 0) + v; } };
  for (let i = 0; i < runs; i++) acc(runFight(build, scenKey, 5000 + i));
  const perMin = 60 / scen.duration;
  const a = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / runs]));
  const share = (bar) => { const ks = Object.keys(a).filter((k) => k.startsWith(bar + '.')); const tot = ks.reduce((x, k) => x + a[k], 0); return Object.fromEntries(ks.map((k) => [k.slice(bar.length + 1), Math.round((100 * a[k]) / tot)])); };
  return {
    grenadesPerMin: +(a.grenades * perMin).toFixed(2), riftsPerMin: +(a.rifts * perMin).toFixed(2), weavewalksPerMin: +(a.weavewalks * perMin).toFixed(2),
    tanglesPerMin: +(a.tangles * perMin).toFixed(2), orbsPerMin: +(a.orbs * perMin).toFixed(2), supersPer10Min: +(a.supers * perMin * 10).toFixed(2),
    tranceUptime: Math.round((100 * a.tranceUptime) / scen.duration), nezarecUptime: Math.round((100 * a.nezUptime) / scen.duration), wovenMailUptime: Math.round((100 * a.mailUptime) / scen.duration),
    statBonusesAbove100: Object.fromEntries(['grenade', 'melee', 'class', 'super'].map((k) => [k, above100(k, build.stats[k])])),
    classSources: share('cls'), meleeSources: share('mel'), grenadeSources: share('gren'), superSources: share('sup'),
  };
}

const roller = {
  name: 'Roller build (Greenwire Pugilist)',
  stats: { grenade: 115, melee: 72, class: 46, super: 77 },
  pieces: ['Mindspun Invocation', 'Weavewalk', 'Thread of Mind', 'Thread of Transmutation', 'Thread of Continuity', 'Thread of Wisdom', 'Thread of Fury', "Nezarec's Sin"],
  mods: ['Harmonic Siphon', 'Ashes to Assets', 'Dynamo', 'Firepower', 'Grenade Font', 'Distribution', 'Powerful Attraction', 'Time Dilation'],
  weapons: { primary: { strand: true, perks: ['Classy Contender'] }, special: { void: true }, heavy: { strand: true } },
};
const variants = [
  roller,
  { ...roller, name: "No exotic effect (Nezarec's off)", pieces: roller.pieces.filter((p) => p !== "Nezarec's Sin") },
  { ...roller, name: 'Strand special instead of Ruinous Effigy', weapons: { ...roller.weapons, special: { strand: true } } },
  { ...roller, name: 'Stats moved: Grenade 100, Class 61', stats: { ...roller.stats, grenade: 100, class: 61 } },
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = [];
  for (const v of variants) for (const s of ['dense-adds', 'mixed-room', 'boss-dps']) results.push({ variant: v.name, scenario: s, ...simulate(v, s) });
  mkdirSync(join(here, 'out'), { recursive: true });
  writeFileSync(join(here, 'out', 'shackle-weavewalk.json'), JSON.stringify({ generated: new Date().toISOString(), variants, results }, null, 1));
  console.table(results.map((x) => ({ v: x.variant.slice(0, 28), s: x.scenario, gren: x.grenadesPerMin, rift: x.riftsPerMin, walk: x.weavewalksPerMin, tangle: x.tanglesPerMin, orbs: x.orbsPerMin, sup10: x.supersPer10Min, trance: x.tranceUptime, nez: x.nezarecUptime, mail: x.wovenMailUptime })));
  for (const x of results.filter((x) => x.scenario === 'dense-adds')) console.log(x.variant, '\n  class', JSON.stringify(x.classSources), '\n  melee', JSON.stringify(x.meleeSources), '\n  gren', JSON.stringify(x.grenadeSources), '\n  super', JSON.stringify(x.superSources));
}
