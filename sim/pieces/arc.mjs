// Stormcaller aspects and Arc fragments (Clarity unless marked GUESS).
const rankPick = (rank, t) => t[rank] ?? t.minor;
const arcAbility = (ev) => ev.element === 'arc' && ['grenade', 'melee', 'class', 'super', 'jolt', 'bolt', 'sentry'].includes(ev.source);

export const ARC_CORE = {
  on: {
    pickup(ctx, { type }) { if (type === 'ionicTrace') { ctx.energy('grenade', 0.10, 'Ionic Trace'); ctx.energy('melee', 0.10, 'Ionic Trace'); ctx.energy('class', 0.10, 'Ionic Trace'); } }, // base trace value GUESS
    kill(ctx, ev) {
      // Rapid Arc kills make you Amplified (K: about 5 quick kills; GUESS)
      if (ev.element === 'arc') { const k = (ctx.counters.ampKills = (ctx.counters.ampKills || []).filter((x) => ctx.t - x <= 4)); k.push(ctx.t); if (k.length >= 5) { ctx.counters.ampKills = []; ctx.buff('amplified', 10); ctx.emit('amplified', {}); } }
    },
    bolt(ctx, { n }) { // Bolt Charge stacks: at 10, the next weapon hit fires a lightning bolt (K)
      ctx.counters.bolt = Math.min(10, (ctx.counters.bolt || 0) + n * (ctx.has('Spark of Frequency') && ctx.active('amplified') ? 2 : 1));
    },
    weaponHit(ctx) {
      if ((ctx.counters.bolt || 0) < 10) return; ctx.counters.bolt = 0;
      const hit = ctx.targets(Math.max(1, Math.round(2 * ctx.scen.density)));
      for (const e of hit) { ctx.debuff(e, 'jolt', 4); if (!e.immortal && ctx.chance({ minor: 0.5, elite: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'bolt', element: 'arc' }); }
      if (ctx.scen.boss) ctx.bossDamage(0.3, 'Bolt Charge');
    },
    cast(ctx, { bar, name }) { if (bar === 'super' && name === 'Stormtrance') ctx.buff('amplified', 15); },
  },
};

export const ARC = {
  'Arc Soul': {
    fragments: 2,
    on: {
      cast(ctx, { bar }) { if (bar === 'class') ctx.buff('arcSoul', 15); },
      tick(ctx) {
        if (!ctx.active('arcSoul') || !ctx.ready('arcSoulBurst', 1.8)) return;
        const shots = ctx.active('amplified') ? 5 : 3;
        const e = ctx.targets(1)[0]; if (!e) return;
        ctx.emit('damage', { source: 'grenade', arcSoul: true, element: 'arc', targets: 1, enemies: [e] });
        if (!e.immortal && ctx.chance(({ minor: 0.15, elite: 0.01 }[e.rank] ?? 0) * shots / 3)) ctx.kill(e, { source: 'grenade', element: 'arc' });
        if (e.immortal) ctx.bossDamage(0.06 * shots / 3, 'Arc Soul');
      },
    },
  },
  'Lightning Surge': {
    fragments: 2,
    on: { cast(ctx, { bar }) {
      if (bar !== 'melee') return;
      ctx.buff('amplified', 10); ctx.buff('surgeDR', 3);
      const hit = ctx.targets(Math.max(1, Math.round(3 * ctx.scen.density)));
      for (const e of hit) { ctx.debuff(e, 'jolt', 4); if (!e.immortal && ctx.chance({ minor: 0.7, elite: 0.15 }[e.rank] ?? 0)) ctx.kill(e, { source: 'melee', element: 'arc' }); }
      ctx.emit('bolt', { n: hit.length });
      if (ctx.scen.boss) ctx.bossDamage(0.8, 'Lightning Surge');
    } },
    survive(ctx) { return ctx.active('surgeDR') ? 0.3 : 0; }, // '?' DR in Clarity: 30% GUESS
  },
  'Electrostatic Mind': { fragments: 2, on: {
    kill(ctx, ev) { if ((arcAbility(ev) || ev.debuffs.some((d) => ['jolt', 'blind'].includes(d))) && ctx.ready('esm', 1)) ctx.pickup('ionicTrace', 1.2, 0.85); },
    pickup(ctx, { type }) { if (type === 'ionicTrace') ctx.buff('amplified', 10); },
  } },
  'Ionic Sentry': {
    fragments: 2,
    on: {
      kill(ctx, ev) { if (ev.element === 'arc' || ev.element === 'kinetic') { ctx.counters.sentry = Math.min(6, (ctx.counters.sentry || 0) + (ev.source === 'weapon' ? 1 : 2)); } },
      tick(ctx) {
        if ((ctx.counters.sentry || 0) >= 6 && ctx.ready('sentryCd', 6)) { ctx.counters.sentry = 0; ctx.count('sentries'); ctx.buff('sentry', 15); ctx.applyArea(Math.round(3 * ctx.scen.density) || 1, 'blind', 10); }
        if (ctx.active('sentry') && ctx.ready('sentryShot', 1)) {
          const hit = ctx.targets(Math.max(1, Math.round(2 * ctx.scen.density)));
          for (const e of hit) { ctx.debuff(e, 'jolt', 3); if (!e.immortal && ctx.chance({ minor: 0.25, elite: 0.02 }[e.rank] ?? 0)) ctx.kill(e, { source: 'sentry', element: 'arc' }); }
          if (ctx.scen.boss) ctx.bossDamage(0.08, 'Ionic Sentry');
        }
      },
    },
  },
  // ---------- fragments ----------
  'Spark of Haste': {},
  'Spark of Instinct': {},
  'Spark of Beacons': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.element === 'arc' && ev.slot !== 'primary' && ctx.active('amplified')) ctx.applyArea(Math.round(3 * ctx.scen.density) || 1, 'blind', 4); } } },
  'Spark of Resistance': { survive(ctx) { return !ctx.scen.boss && ctx.enemies.length * ctx.scen.density * 0.4 >= 3 ? 0.25 : 0; } },
  'Spark of Momentum': {},
  'Spark of Shock': { on: { damage(ctx, ev) { if (ev.source === 'grenade' && ev.element === 'arc') ctx.applyArea(Math.max(1, ev.targets || 1), 'jolt', 4); } } },
  'Spark of Ions': { on: { kill(ctx, ev) { if ((ev.debuffs.includes('jolt') || ev.source === 'bolt') && ctx.ready('ions', 10)) ctx.pickup('ionicTrace', 1.2, 0.85); } } },
  'Spark of Discharge': { on: {
    pickup(ctx, { type }) { if (type === 'ionicTrace') ctx.emit('bolt', { n: 1 }); },
    kill(ctx, ev) { if (ev.source === 'weapon' && ev.element === 'arc' && ctx.progress('discharge', rankPick(ev.rank, { minor: 0.34, elite: 0.67, miniboss: 1 }))) ctx.pickup('ionicTrace', 1.2, 0.85); },
  } },
  'Spark of Frequency': {},
  'Spark of Focus': { regen(ctx) { if (ctx.bar.class < 1 && !ctx.scen.boss) ctx.regenBonus.class += 1.5 * 0.2; } }, // sprinting ~20% of the time: GUESS
  'Spark of Recharge': {},
  'Spark of Magnitude': { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ['Lightning Grenade', 'Pulse Grenade', 'Storm Grenade'].includes(ctx.build.grenade)) ctx.later(1.5, () => { ctx.killSome(0.6 * ctx.scen.density, { source: 'grenade', element: 'arc' }, (e) => e.rank === 'minor'); if (ctx.scen.boss) ctx.bossDamage(0.5, 'Spark of Magnitude'); }); } } },
  'Spark of Amplitude': { on: { kill(ctx) { if (!ctx.active('amplified')) return; const k = (ctx.counters.amplitude = (ctx.counters.amplitude || []).filter((x) => ctx.t - x <= 4)); k.push(ctx.t); if (k.length >= 2 && ctx.ready('amplitude', 10)) ctx.orb(0.025, 'Spark of Amplitude'); } } },
  'Spark of Feedback': {},
  'Spark of Volts': {}, // finishers not modeled
  'Spark of Brilliance': { on: { kill(ctx, ev) { if (ev.precision && ev.debuffs.includes('blind')) ctx.applyArea(Math.round(3 * ctx.scen.density) || 1, 'blind', 4); } } },
};
