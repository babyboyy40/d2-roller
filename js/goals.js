// Build goals: what you want the roll to be good at. Each one reuses the same
// tuning the Activities tab uses (jobs, words, weapon types, mods) and sets the
// #1 stat. "All-around" means no push at all.

export const GOALS = [
  { id: 'all', label: 'All-around', tip: 'No push. The exotic and the kit decide.' },
  { id: 'adclear', label: 'Add clear', tip: 'Chain kills, explosions and debuffs that spread. Grenade first.',
    jobs: { adclear: 1, survival: 0.3 }, top: 'Grenade',
    words: ['volatile', 'jolt', 'chain', 'ignit', 'scorch', 'unravel', 'shatter', 'threadling', 'suppress', 'explo'],
    prefer: ['Auto Rifle', 'Submachine Gun', 'Machine Gun', 'Grenade Launcher', 'Trace Rifle'], mods: ['grenade', 'font'] },
  { id: 'roam', label: 'Roaming', tip: 'Self-sufficient: heals, overshields, uptime and easy ammo. Class ability first (overshield past 100); Health stays low in PvE.',
    jobs: { survival: 0.9, adclear: 0.5 }, top: 'Class',
    words: ['heal', 'restoration', 'cure', 'overshield', 'woven mail', 'frost armor', 'devour', 'invisib', 'orb'],
    prefer: ['Hand Cannon', 'Pulse Rifle', 'Scout Rifle', 'Auto Rifle'], mods: ['recuperation', 'better already', 'orbs', 'siphon', 'scavenger'] },
  { id: 'melee', label: 'Melee', tip: 'Melee energy loops and melee damage. Melee first.',
    jobs: { adclear: 0.5, survival: 0.4 }, top: 'Melee',
    words: ['melee energy', 'melee damage', 'powered melee', 'melee'],
    prefer: ['Sword', 'Shotgun'], mods: ['melee', 'heavy handed', 'focusing strike', 'momentum'] },
  { id: 'grenade', label: 'Grenade', tip: 'Grenade energy loops and grenade damage. Grenade first.',
    jobs: { adclear: 0.7 }, top: 'Grenade',
    words: ['grenade energy', 'grenade damage', 'grenade'],
    prefer: [], mods: ['grenade', 'firepower', 'kickstart', 'bolstering'] },
  { id: 'super', label: 'Super', tip: 'Super energy and super damage. Super first.',
    jobs: { dps: 0.5 }, top: 'Super',
    words: ['super energy', 'super damage', 'super', 'orb'],
    prefer: [], mods: ['orbs', 'siphon', 'ashes to assets', 'hands-on', 'innervation'] },
  { id: 'dps', label: 'Boss DPS', tip: 'Damage buffs, debuffs and heavy weapons. Weapons first.',
    jobs: { dps: 1 }, top: 'Weapons',
    words: ['radiant', 'weaken', 'amplified', 'weapon damage', 'increased damage', 'damage bonus', 'surge'],
    prefer: ['Rocket Launcher', 'Linear Fusion Rifle', 'Sword', 'Grenade Launcher', 'Machine Gun'], mods: ['surge', 'loader', 'reserves', 'scavenger'] },
];

export function goalProfile(id) {
  const g = GOALS.find((x) => x.id === id);
  if (!g || g.id === 'all') return null;
  return {
    label: g.label,
    jobs: { dps: 0, adclear: 0, survival: 0, ...g.jobs },
    prefer: g.prefer || [], avoid: [], exotics: [], words: g.words || [], mods: g.mods || [],
    topStat: g.top,
  };
}

// An encounter (Activities tab) and a goal can both be on: the goal's words and
// #1 stat win, the encounter's weapon types and named exotics stay.
export function mergeProfiles(enc, goal) {
  if (!enc) return goal;
  if (!goal) return enc;
  const jobs = {};
  for (const k of ['dps', 'adclear', 'survival']) jobs[k] = Math.max(enc.jobs[k] || 0, goal.jobs[k] || 0);
  return {
    ...enc,
    label: `${enc.label} · ${goal.label}`,
    jobs,
    prefer: [...new Set([...enc.prefer, ...goal.prefer])],
    words: [...new Set([...enc.words, ...goal.words])],
    mods: [...new Set([...enc.mods, ...goal.mods])],
    topStat: goal.topStat || enc.topStat,
  };
}
