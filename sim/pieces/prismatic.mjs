// Prismatic Warlock: Transcendence and Facets (Clarity unless marked GUESS).
// Prismatic aspects reuse the Solar/Void/Arc/Stasis/Strand aspect rules.
const LIGHT = ['arc', 'solar', 'void'], DARK = ['stasis', 'strand'];
const rankPick = (rank, t) => t[rank] ?? t.minor;
const elementalBuffs = ['radiant', 'restoration', 'devour', 'overshield', 'invisible', 'amplified', 'frostArmor', 'wovenMail'];

export const PRISM_CORE = {
  on: {
    kill(ctx, ev) {
      if (ctx.build.subclass !== 'Prismatic Warlock' || ctx.active('transcendent')) return;
      // Transcendence meters: GUESS 3% per kill of the matching alignment (abilities 6%), kinetic weapons fill both 1.5%
      const amt = ev.source === 'weapon' ? 0.03 : 0.06;
      if (LIGHT.includes(ev.element)) ctx.counters.light = Math.min(1, (ctx.counters.light || 0) + amt);
      else if (DARK.includes(ev.element)) ctx.counters.dark = Math.min(1, (ctx.counters.dark || 0) + amt);
      else if (ev.element === 'kinetic') { ctx.counters.light = Math.min(1, (ctx.counters.light || 0) + 0.015 * (ctx.has('Facet of Grace') ? 2.3 : 1)); ctx.counters.dark = Math.min(1, (ctx.counters.dark || 0) + 0.015 * (ctx.has('Facet of Grace') ? 2.3 : 1)); }
      if (ctx.counters.light >= 1 && ctx.counters.dark >= 1) { ctx.counters.light = 0; ctx.counters.dark = 0; ctx.buff('transcendent', 15); ctx.count('transcendences'); ctx.bar.grenade = 1; } // duration GUESS; grants a Transcendent grenade
    },
  },
  regen(ctx) { if (ctx.active('transcendent')) { ctx.regenBonus.grenade += 0.5; ctx.regenBonus.melee += 0.5; } }, // GUESS
  survive(ctx) { return ctx.active('transcendent') ? 0.2 : 0; }, // 20% DR (Clarity, Facet of Protection note)
};

const meter = (ctx, side, amt) => { if (!ctx.active('transcendent')) ctx.counters[side] = Math.min(1, (ctx.counters[side] || 0) + amt); };

export const PRISMATIC = {
  'Facet of Grace': {}, // folded into PRISM_CORE kinetic fill
  'Facet of Sacrifice': { on: { kill(ctx, ev) { if (['grenade', 'melee', 'class', 'super'].includes(ev.source) && ['radiant', 'restoration', 'devour', 'overshield', 'amplified'].some((b) => ctx.active(b))) meter(ctx, 'dark', 0.01); } } },
  'Facet of Devotion': { on: { kill(ctx, ev) { if (ev.debuffs.some((d) => ['slow', 'frozen', 'suspend', 'unravel', 'sever'].includes(d))) meter(ctx, 'light', rankPick(ev.rank, { minor: 0.01, elite: 0.03, miniboss: 0.05 })); } } },
  'Facet of Generosity': { on: { kill(ctx, ev) { if (!ctx.active('transcendent')) return; const p = ctx.count('genPts', rankPick(ev.rank, { minor: 10, elite: 20, miniboss: 40 })); if ([30, 50, 70, 100].some((th) => p >= th && p - rankPick(ev.rank, { minor: 10, elite: 20, miniboss: 40 }) < th)) ctx.orb(0.0715, 'Facet of Generosity'); } } },
  'Facet of Justice': { on: { kill(ctx, ev) { if (ctx.active('transcendent') && ['grenade', 'melee', 'class', 'super'].includes(ev.source) && ctx.ready('justice', 0.3)) ctx.killSome(0.5 * ctx.scen.density, { source: 'justice', element: ev.element }, (e) => e.rank === 'minor'); } } },
  'Facet of Honor': { on: { pickup(ctx, { type }) { if (['ionicTrace', 'firesprite', 'voidBreach'].includes(type)) meter(ctx, 'light', 0.075); if (type === 'stasisShard') meter(ctx, 'dark', 0.05); }, tangleUsed(ctx) { meter(ctx, 'dark', 0.10); } } },
  'Facet of Hope': { regen(ctx) { const n = elementalBuffs.filter((b) => ctx.active(b)).length; if (n >= 2) ctx.regenBonus.class += 0.6; else if (n === 1) ctx.regenBonus.class += 0.4; } },
  'Facet of Courage': { on: { damage(ctx, ev) { if (ctx.scen.boss && LIGHT.includes(ev.element) && ['grenade', 'melee', 'super'].includes(ev.source)) { const b = ctx.enemies.find((e) => e.immortal); if (b && ['slow', 'suspend', 'unravel', 'sever'].some((d) => ctx.hasDebuff(b, d))) ctx.bossDamage(0.1, 'Facet of Courage'); } } } },
  'Facet of Balance': { on: { kill(ctx, ev) {
    const side = LIGHT.includes(ev.element) ? 'L' : DARK.includes(ev.element) ? 'D' : null; if (!side) return;
    const k = (ctx.counters['bal' + side] = (ctx.counters['bal' + side] || []).filter((x) => ctx.t - x <= 3)); k.push(ctx.t);
    if (k.length >= 3) { ctx.counters['bal' + side] = []; ctx.energy(side === 'L' ? 'melee' : 'grenade', 0.10, 'Facet of Balance'); }
  } } },
  'Facet of Bravery': { on: {
    kill(ctx, ev) { if (ev.source === 'grenade') ctx.buff('volatileRounds', 11); if (ev.source === 'melee') ctx.buff('unravelRounds', 11); },
    weaponHit(ctx, ev) { if (ev.element === 'void' && ctx.active('volatileRounds') && ctx.ready('bravV', 0.5)) ctx.debuff(ev.enemy, 'volatile', 6); if (ev.element === 'strand' && ctx.active('unravelRounds') && ctx.ready('bravS', 1)) ctx.debuff(ev.enemy, 'unravel', 6); },
  } },
  'Facet of Awakening': { on: { kill(ctx, ev) {
    const type = { arc: 'ionicTrace', solar: 'firesprite', void: 'voidBreach', stasis: 'stasisShard' }[ev.element];
    if (ev.element === 'strand') { const k = (ctx.counters.awS = (ctx.counters.awS || []).filter((x) => ctx.t - x <= 6)); k.push(ctx.t); if (k.length >= 3) { ctx.counters.awS = []; ctx.emit('spawnTangle', {}); } return; }
    if (!type) return; const k = (ctx.counters['aw' + type] = (ctx.counters['aw' + type] || []).filter((x) => ctx.t - x <= 6)); k.push(ctx.t);
    if ((k.length >= 3 || ev.source === 'super') && ctx.ready('aw' + type, 5)) { ctx.counters['aw' + type] = []; ctx.pickup(type, 1.2, 0.85); }
  } } },
  'Facet of Command': { on: { kill(ctx, ev) { if (ev.debuffs.includes('frozen')) ctx.pickup('stasisShard', 1, 0.8); if (ev.debuffs.includes('suppress')) ctx.pickup('voidBreach', 1.5, 0.8); } } },
  'Facet of Dawn': { on: { cast(ctx, { bar }) { if (bar === 'melee') ctx.later(0.4, () => ctx.buff('radiant', 5)); } } },
  'Facet of Protection': { survive(ctx) { return !ctx.scen.boss && ctx.enemies.length * ctx.scen.density * 0.4 >= 3 ? 0.15 : 0; } },
  'Facet of Blessing': { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.buff('restoration', 3); } } },
  'Facet of Purpose': { on: { pickup(ctx, { type }) {
    if (type !== 'orb') return;
    const el = ctx.build.superElement;
    if (el === 'arc') ctx.emit('bolt', { n: 1 }); else if (el === 'solar') ctx.buff('restoration', 5); else if (el === 'void') ctx.buff('overshield', 5);
    else if (el === 'stasis') ctx.buff('frostArmor', 9, 2, ctx.counters.frostArmorMax || 5); else if (el === 'strand') ctx.buff('wovenMail', 5);
  } } },
  'Facet of Mending': { on: { kill(ctx, ev) { if (ev.source === 'grenade') ctx.buff('cure', 0.5); } } },
  'Facet of Defiance': {}, // finishers not modeled
  'Facet of Solitude': { on: { weaponHit(ctx, ev) { if (ev.precision && ctx.progress('solitude', 0.34) && ctx.ready('solitudeLock', 4)) ctx.applyArea(ctx.active('transcendent') ? 3 : 1, 'sever', 6); } } },
  'Facet of Ruin': { on: { ignite(ctx) { ctx.killSome(0.4 * ctx.scen.density, { source: 'ignition', element: 'solar' }, (e) => e.rank === 'minor'); }, shatter(ctx) { ctx.killSome(0.5 * ctx.scen.density, { source: 'shatter', element: 'stasis' }, (e) => e.rank === 'minor'); } } },
  'Facet of Dominance': { on: { damage(ctx, ev) { if (ev.source !== 'grenade') return; if (ev.element === 'void') { ctx.applyArea(Math.max(1, ev.targets || 1), 'weaken', 6); if (ctx.scen.boss) { const b = ctx.enemies.find((e) => e.immortal); if (b) ctx.debuff(b, 'weaken', 6); } } if (ev.element === 'arc') ctx.applyArea(Math.max(1, ev.targets || 1), 'jolt', 4); } } },
};
