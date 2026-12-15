// Encounter-aware weapon picks. Uses tested weapon damage (theaegisrelic's Boss Damage sheet) and each boss's
// range, adds and damage-phase length to rank heavy and special weapon types per encounter.
// Output: /mnt/project-files/d2-app/data/sim/encounter-weapons.json (via export) and sim/out/encounter-weapons.json
// Usage: node sim/weapons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const D = load('boss-damage.json');

// sheet family -> roller/sim weapon type id
const HEAVY = { 'power/rocket': 'rocket', 'power/linear': 'linearfusion', 'power/LMG': 'machinegun', 'power/sword': 'sword', 'power/HGL': 'grenadelauncher', 'power/bow': 'heavybow', 'power/fusion': 'heavyfusion', 'power/sniper': 'heavysniper', 'power/trace': 'heavytrace' };
const SPECIAL = { 'special/sniper': 'sniper', 'special/shotgun': 'shotgun', 'special/fusion': 'fusion', 'special/BGL': 'grenadelauncher', 'special/trace': 'trace', 'special/glaive': 'glaive', 'special/linear': 'linearfusion' };

// How well each kind of weapon works at each boss distance (GUESS, from how the weapons play)
const R = {
  melee: { Close: 1, 'Close to medium': 0.85, Medium: 0.5, 'Medium to far': 0.2, Far: 0, Varies: 0.4, 'Close to far': 0.4 },
  shotgun: { Close: 1, 'Close to medium': 0.7, Medium: 0.3, 'Medium to far': 0.1, Far: 0, Varies: 0.3, 'Close to far': 0.3 },
  fusion: { Close: 1, 'Close to medium': 0.95, Medium: 0.85, 'Medium to far': 0.65, Far: 0.5, Varies: 0.75, 'Close to far': 0.75 },
  explosive: { Close: 1, 'Close to medium': 1, Medium: 1, 'Medium to far': 0.95, Far: 0.85, Varies: 0.95, 'Close to far': 0.9 },
  lob: { Close: 1, 'Close to medium': 1, Medium: 0.9, 'Medium to far': 0.7, Far: 0.55, Varies: 0.8, 'Close to far': 0.75 },
  precision: { Close: 0.95, 'Close to medium': 1, Medium: 1, 'Medium to far': 1, Far: 1, Varies: 0.95, 'Close to far': 1 },
  glaive: { Close: 1, 'Close to medium': 0.9, Medium: 0.7, 'Medium to far': 0.4, Far: 0.3, Varies: 0.6, 'Close to far': 0.6 },
  spray: { Close: 1, 'Close to medium': 1, Medium: 1, 'Medium to far': 0.95, Far: 0.9, Varies: 1, 'Close to far': 0.95 },
};
const KIND = { sword: 'melee', shotgun: 'shotgun', heavyfusion: 'fusion', fusion: 'fusion', rocket: 'explosive', grenadelauncher: 'lob', linearfusion: 'precision', heavysniper: 'precision', sniper: 'precision', heavybow: 'precision', heavytrace: 'spray', trace: 'spray', machinegun: 'spray', glaive: 'glaive' };
const PRECISION = ['linearfusion', 'heavysniper', 'sniper', 'heavybow'];
const FALLBACK_DPS = 1500; // GUESS: what you do with other weapons after this weapon's ammo runs out

function noteMult(type, notes) {
  let m = 1; const n = notes.toLowerCase();
  const dr = (re) => { const x = n.match(re); return x ? 1 - +x[1] / 100 : 1; };
  if (['sniper', 'heavysniper'].includes(type)) m *= dr(/(\d+)% dr to snipers/);
  if (type === 'shotgun') m *= dr(/(\d+)% dr to shotguns/);
  if (type === 'sword') { const x = n.match(/takes (\d+)% more damage from swords/); if (x) m *= 1 + +x[1] / 100; }
  if (/reduced explosive damage/.test(n) && ['rocket', 'grenadelauncher'].includes(type)) m *= 0.6; // GUESS size
  if (/proxy boss \(crits/.test(n) && PRECISION.includes(type)) m *= 0.6; // crits don't work: GUESS loss
  if (/projectile tracking .* don't work/.test(n) && type === 'rocket') m *= 0.9;
  return m;
}

function rank(families, boss) {
  const [, , , range, adds, , phase, notes] = boss;
  const T = phase > 0 ? phase : 30;
  const best = {};
  for (const [fam, id] of Object.entries(families)) {
    const rows = D.sustained[fam]; if (!rows) continue;
    // median tested setup for the family (the sheet's top rows are best-case loadouts)
    const [dps, dur, tot, name] = [...rows].sort((a, b) => b[0] - a[0])[Math.floor(rows.length / 2)];
    const dmg = T <= dur ? dps * T : tot + (T - dur) * FALLBACK_DPS;
    let fit = (R[KIND[id]] || R.spray)[range] ?? 0.9;
    if (id === 'sword' && /^Many Close/.test(adds)) fit *= 0.8; // swarmed while swinging (GUESS)
    const v = (dmg / T) * fit * noteMult(id, notes);
    if (!best[id] || v > best[id].v) best[id] = { v, example: name };
  }
  const top = Math.max(...Object.values(best).map((x) => x.v));
  return Object.entries(best).map(([id, x]) => ({ type: id, fit: +(x.v / top).toFixed(2), example: x.example })).sort((a, b) => b.fit - a.fit);
}

const out = { _about: 'Per boss: heavy and special weapon types ranked by expected damage over one damage phase, adjusted for range and boss quirks. fit 1 = best. Built from theaegisrelic\'s Boss Damage sheet (MoT, Dec 2026); range fit and fallback DPS are GUESSES.', encounters: [] };
for (const b of D.bosses) {
  const [activity, boss, hp, range, adds, setup, phase, notes] = b;
  out.encounters.push({ activity, boss, range, adds, phaseSeconds: phase || null, heavy: rank(HEAVY, b), special: rank(SPECIAL, b), addClear: /^Many/.test(adds) ? ['machinegun', 'grenadelauncher'] : [] });
}
mkdirSync(join(here, 'out'), { recursive: true });
writeFileSync(join(here, 'out', 'encounter-weapons.json'), JSON.stringify(out, null, 1));
for (const e of out.encounters.filter((x) => ['Vault of Glass', "Salvation's Edge", 'Ghosts of the Deep', 'The Shattered Throne', 'Pantheon'].includes(x.activity)))
  console.log(`${e.activity} / ${e.boss} (${e.range}, ${e.phaseSeconds}s): heavy ${e.heavy.slice(0, 3).map((h) => `${h.type} ${h.fit}`).join(', ')} | special ${e.special.slice(0, 2).map((h) => `${h.type} ${h.fit}`).join(', ')}`);
