// Shared helpers for the build loop simulator.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const load = (f) => JSON.parse(readFileSync(join(here, 'data', f), 'utf8'));
const curves = load('stat-curves.json');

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
export const cdScalar = (slot, stat) => evalCurve(curves.cooldownScalar[slot], stat);
export const gainScalar = (stat) => evalCurve(curves.energyGainScalar, stat);

// ---------- seeded random so results repeat ----------
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = (r, weights) => { let x = r() * Object.values(weights).reduce((a, b) => a + b, 0); for (const [k, w] of Object.entries(weights)) { if ((x -= w) <= 0) return k; } return Object.keys(weights)[0]; };


// Bonuses from stat points above 100 (cooldowns stop improving at 100; these start there).
export function above100(slot, stat) {
  const f = Math.max(0, Math.min(100, stat - 100)) / 100;
  return Object.fromEntries(Object.entries(curves.above100[slot]).map(([k, v]) => [k, +(v * f).toFixed(1)]));
}
