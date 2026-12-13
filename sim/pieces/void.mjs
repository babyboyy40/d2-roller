// Voidwalker aspects and Void fragments (Clarity unless marked GUESS).
const rankPick = (rank, t) => t[rank] ?? t.minor;
const isAbility = (src) => ['grenade', 'melee', 'class', 'super', 'volatile'].includes(src);
const persist = (ctx) => (ctx.has('Echo of Persistence') ? 1.5 : 1);

// Shared Void pieces that every Void/Prismatic build needs (Devour, Void Breach)
export const VOID_CORE = {
  on: {
    kill(ctx, ev) {
      if (!ctx.active('devour')) return;
      // Devour: kills heal; base grenade energy = half of Feed the Void's enhanced amount (GUESS)
      const enh = ctx.has('Feed the Void');
      ctx.energy('grenade', rankPick(ev.rank, { minor: 0.15, elite: 0.232, miniboss: 0.275 }) * (enh ? 1 : 0.5), 'Devour');
      if (enh) ctx.buffs.devour.until += 5 * (ctx.has('Echo of Persistence') ? 1.6 : 1); // Feed the Void: kills add 5s (8 with Persistence)
    },
    pickup(ctx, { type }) { if (type === 'voidBreach') ctx.energy('class', 0.10, 'Void Breach'); }, // breach value GUESS (not in Clarity)
  },
};

export const VOID = {
  'Chaos Accelerant': {
    fragments: 2,
    on: { cast(ctx, { bar }) {
      if (bar !== 'grenade') return;
      ctx.buff('overcharging', 1.5); // extra charge banks a throw but doesn't speed up regen
      // Overcharged Axion/Scatter/Vortex: more seekers/submunitions/radius, +25% damage (Clarity). Modeled as ~1 extra minor kill and +25% boss damage (GUESS)
      if (['Axion Bolt', 'Scatter Grenade', 'Vortex Grenade', 'Void Spike', 'Magnetic Grenade'].includes(ctx.build.grenade)) ctx.later(1.5, () => {
        ctx.killSome(1 * ctx.scen.density, { source: 'grenade', element: 'void' }, (e) => e.rank === 'minor');
        if (ctx.scen.boss) ctx.bossDamage(0.25 * 2, 'Chaos Accelerant');
      });
    } },
    // overcharged grenades: +25% damage / bigger: modeled as +1 enemy caught
    dmg() { return {}; },
  },
  'Feed the Void': {
    fragments: 2,
    on: { kill(ctx, ev) { if (isAbility(ev.source) && ev.source !== 'volatile') ctx.buff('devour', 10 * persist(ctx)); } },
  },
  'Child of the Old Gods': {
    fragments: 2,
    on: {
      cast(ctx, { bar }) { if (bar === 'class') ctx.buff('voidSoulReady', 25); },
      weaponHit(ctx) {
        if (!ctx.active('voidSoulReady')) return;
        ctx.consume('voidSoulReady'); ctx.buff('voidSoul', 9.25);
        const hit = ctx.targets(Math.max(1, Math.round(3 * ctx.scen.density)));
        for (const e of hit) { ctx.debuff(e, 'weaken', 9.25 + 4); ctx.debuff(e, 'suppress', 4); }
      },
      tick(ctx) {
        if (!ctx.active('voidSoul') || !ctx.ready('soulTick', 1.4)) return; // every other 0.7s tick
        if (ctx.build.class === 'Healing Rift') { ctx.energy('grenade', 0.04, 'Child of the Old Gods'); ctx.energy('melee', 0.04, 'Child of the Old Gods'); }
        else ctx.buff('restoration', 1.4);
        const e = ctx.targets(1, (x) => !x.immortal)[0]; if (e && ctx.chance({ minor: 0.15, elite: 0.02 }[e.rank] ?? 0)) ctx.kill(e, { source: 'class', element: 'void' });
        if (ctx.scen.boss) ctx.bossDamage(0.15 * (1 + (ctx.counters.soulBonus || 0)), 'Void Soul');
      },
    },
  },
  'Soul Siphon': {
    fragments: 2,
    on: {
      damage(ctx, ev) { if (ev.source === 'melee' && ctx.build.melee === 'Pocket Singularity') ctx.buff('soulSiphonReady', 20); },
      tick(ctx) {
        if (ctx.active('soulSiphonReady') && ctx.ready('siphonUse', 6)) { // GUESS: you use it ~every 6s while ready
          ctx.consume('soulSiphonReady'); ctx.buff('overshield', 15 * persist(ctx));
          const hit = ctx.targets(Math.max(1, Math.round(4 * ctx.scen.density)));
          for (const e of hit) { if (ctx.chance({ minor: 0.7, elite: 0.25, miniboss: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'melee', element: 'void', siphon: true }); }
          ctx.energy('class', 0.02 * 8, 'Soul Siphon'); // '?%' per tick in Clarity: 2% GUESS x 8 ticks
          if (ctx.scen.boss) ctx.bossDamage(1.0, 'Soul Siphon');
        }
      },
    },
  },
  // ---------- fragments ----------
  'Echo of Vigilance': { on: { kill(ctx) { if (ctx.chance(0.05) && ctx.ready('vigil', 8)) ctx.buff('overshield', 5 * persist(ctx)); } } }, // critical health 5% of kills: GUESS
  'Echo of Cessation': { on: { kill(ctx, ev) { if (ev.debuffs.includes('volatile')) ctx.pickup('voidBreach', 1.5, 0.8); } } }, // finishers not modeled
  'Echo of Expulsion': { on: { kill(ctx, ev) { if (ev.element === 'void' && isAbility(ev.source) && ev.source !== 'volatile' && ctx.ready('expul', 0.3)) { const hit = ctx.targets(Math.round(2 * ctx.scen.density)); for (const e of hit) if (ctx.chance({ minor: 0.5, elite: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'expulsion', element: 'void' }); } } } },
  'Echo of Provision': { on: { damage(ctx, ev) { if (ev.source === 'grenade' && ev.element === 'void') { const per = ['Axion Bolt', 'Suppressor Grenade', 'Magnetic Grenade'].includes(ctx.build.grenade) ? 0.08 : 0.03; const n = Math.max(1, ev.targets || 0) * (['Vortex Grenade', 'Void Spike', 'Void Wall'].includes(ctx.build.grenade) ? 4 : 1); for (let i = 0; i < n; i++) ctx.energy('melee', per, 'Echo of Provision'); } } } },
  'Echo of Exchange': { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.energy('grenade', rankPick(ev.rank, { minor: 0.075, elite: 0.1625, miniboss: 0.25 }), 'Echo of Exchange'); } } },
  'Echo of Remnants': { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ['Vortex Grenade', 'Void Spike', 'Void Wall'].includes(ctx.build.grenade)) ctx.later(2.5, () => { ctx.killSome(0.8 * ctx.scen.density, { source: 'grenade', element: 'void' }, (e) => e.rank === 'minor'); }); } } }, // longer duration -> ~0.8 extra kills GUESS
  'Echo of Reprisal': { on: { kill(ctx) { const near = ctx.enemies.length * ctx.scen.density * 0.4; if (near >= 3 && ctx.ready('reprisal', 1)) ctx.energy('super', near >= 7 ? 0.023 : near >= 6 ? 0.016 : near >= 5 ? 0.01 : near >= 4 ? 0.0065 : 0.003, 'Echo of Reprisal'); } } },
  'Echo of Undermining': { on: { damage(ctx, ev) { if (ev.source === 'grenade' && ev.element === 'void') { ctx.applyArea(Math.max(1, ev.targets || 1), 'weaken', 6); if (ctx.scen.boss) { const b = ctx.enemies.find((e) => e.immortal); if (b) ctx.debuff(b, 'weaken', 6); } } } } },
  'Echo of Persistence': {},
  'Echo of Leeching': { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.buff('restoration', 3); } } }, // health regen start ~ short restoration: GUESS
  'Echo of Domineering': { on: { kill(ctx, ev) { if (ev.debuffs.includes('suppress')) ctx.pickup('voidBreach', 1.5, 0.8); } } },
  'Echo of Dilation': {},
  'Echo of Instability': {
    on: {
      kill(ctx, ev) { if (ev.source === 'grenade') ctx.buff('volatileRounds', 11); },
      weaponHit(ctx, ev) { if (ev.element === 'void' && ctx.active('volatileRounds') && ctx.ready('volRounds', 0.5)) ctx.debuff(ev.enemy, 'volatile', 6); },
    },
  },
  'Echo of Harvest': { on: { kill(ctx, ev) { if ((ev.debuffs.includes('weaken') || ev.debuffs.includes('strongWeaken')) && ctx.ready('harvest', 10)) { ctx.pickup('voidBreach', 1.5, 0.8); ctx.orb(0.025, 'Echo of Harvest'); } } } },
  'Echo of Obscurity': {}, // finishers not modeled
  'Echo of Starvation': { on: { pickup(ctx, { type }) { if (type === 'orb' || type === 'voidBreach') ctx.buff('devour', 5 * persist(ctx)); } } },
};
