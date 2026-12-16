// PvE vs PvP lean for exotic armor and weapons, from community data (data/exotic-modes.json).
// Sources: light.gg community PvE/PvP ratings, mobalytics per-class PvE and PvP tier lists,
// and live Trials of Osiris exotic usage from trials.report. Rebuild with tools/build-exotic-modes.py.
// Usage in the roller:
//   import { loadExoticModes, exoticModeWeight, exoticModeInfo } from './exoticmode.js';
//   await loadExoticModes();                       // once at startup
//   pickWeighted(list, (e) => baseScore(e) * exoticModeWeight(e.name, mode))
//   exoticModeInfo('Knucklehead Radar') -> { lean: 'pvp', pve: 0.38, pvp: 0.82, label: 'PvP pick' }
// Unknown exotics (new ones nobody has rated yet) get weight 1, so they are never ruled out.
let DATA = null;
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const INDEX = new Map();

export async function loadExoticModes(url = './data/exotic-modes.json?v=1797431948') {
  if (DATA) return DATA;
  try {
    const r = await fetch(url);
    if (r.ok) DATA = await r.json();
  } catch (e) { /* file missing: every exotic weighs 1 */ }
  for (const [name, rec] of Object.entries(DATA?.exotics || {})) INDEX.set(norm(name), rec);
  return DATA;
}

export function exoticModeInfo(name) {
  const r = INDEX.get(norm(name));
  if (!r) return null;
  const label = r.lean === 'pve' ? 'PvE pick' : r.lean === 'pvp' ? 'PvP pick' : 'PvE + PvP';
  return { lean: r.lean, pve: r.pve, pvp: r.pvp, label, trialsUsagePct: r.trialsUsagePct || null };
}

// Multiplier for a weighted pick. About 0.15 (wrong-mode exotic) to 2.4 (top exotic for this mode).
export function exoticModeWeight(name, mode = 'pve') {
  const r = INDEX.get(norm(name));
  if (!r) return 1;
  const m = mode === 'pvp' ? 'pvp' : 'pve';
  let w = 0.4 + 1.2 * (r[m] ?? 0.6);
  if (r.lean === m) w *= 1.5;
  else if (r.lean !== 'both') w *= 0.4;
  if (m === 'pvp' && r.trialsUsagePct) w *= 1 + Math.min(0.5, r.trialsUsagePct / 20);
  return Math.round(w * 100) / 100;
}
