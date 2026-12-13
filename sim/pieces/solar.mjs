// Dawnblade aspects and Solar fragments (Clarity unless marked GUESS).
const rankPick = (rank, t) => t[rank] ?? t.minor;
const ashes = (ctx, n) => Math.ceil(n * (ctx.has('Ember of Ashes') ? 1.5 : 1));
const solace = (ctx) => (ctx.has('Ember of Solace') ? 1.5 : 1);

export const SOLAR_CORE = {
  on: {
    pickup(ctx, { type }) { if (type === 'firesprite') ctx.energy('grenade', 0.10, 'Firesprite'); }, // firesprite value GUESS (not in Clarity)
    cast(ctx, { bar, name }) {
      // Song of Flame: weapons scorch while active (Bungie text)
      if (bar === 'super' && name === 'Song of Flame') ctx.buff('songOfFlame', 14);
      if (bar === 'super' && name === 'Well of Radiance') ctx.buff('well', 30);
      if (bar === 'class' && name === 'Phoenix Dive') ctx.buff('cure', 1);
    },
    weaponHit(ctx, ev) { if (ctx.active('songOfFlame') && ['solar', 'kinetic'].includes(ev.element)) ctx.debuff(ev.enemy, 'scorch', 4, ashes(ctx, 10)); },
  },
  regen(ctx) { if (ctx.active('songOfFlame')) { ctx.regenBonus.grenade += 1; ctx.regenBonus.melee += 1; ctx.regenBonus.class += 1; } }, // "regenerate abilities more quickly": +100% GUESS
  survive(ctx) { return (ctx.active('well') ? 0.4 : 0) + (ctx.active('songOfFlame') ? 0.2 : 0); }, // GUESS
};

export const SOLAR = {
  'Icarus Dash': { fragments: 2 },
  'Heat Rises': {
    fragments: 2,
    on: {
      tick(ctx) {
        // Policy: if a grenade is ready and Heat Rises is down, eat the grenade (GUESS: players do this ~half the time)
        if (ctx.bar.grenade >= 1 && !ctx.active('heatRises') && ctx.chance(0.5)) { ctx.bar.grenade = 0; ctx.buff('heatRises', 15); ctx.buff('cure', 1); if (ctx.has('Touch of Flame')) ctx.buff('restoration', 4 * solace(ctx)); }
      },
      kill(ctx, ev) { if (ctx.active('heatRises') && ctx.chance(0.6)) ctx.energy('melee', rankPick(ev.rank, { minor: 0.2, elite: 0.25, miniboss: 0.35, boss: 0.5 }), 'Heat Rises'); }, // 60% of kills airborne: GUESS
    },
  },
  'Touch of Flame': {
    fragments: 2,
    on: { cast(ctx, { bar }) {
      if (bar !== 'grenade') return;
      const g = ctx.build.grenade;
      if (g === 'Healing Grenade') ctx.buff('restoration', 4 * solace(ctx));
      if (g === 'Fusion Grenade' || g === 'Solar Grenade' || g === 'Firebolt Grenade') ctx.later(1, () => { ctx.applyArea(Math.round(2 * ctx.scen.density) || 1, 'scorch', 4, ashes(ctx, 30)); ctx.killSome(0.6 * ctx.scen.density, { source: 'grenade', element: 'solar' }, (e) => e.rank === 'minor'); if (ctx.scen.boss) ctx.bossDamage(0.8, 'Touch of Flame'); });
    } },
  },
  Hellion: {
    fragments: 2,
    on: {
      cast(ctx, { bar }) { if (bar === 'class') ctx.buff('hellion', 20); },
      tick(ctx) {
        if (!ctx.active('hellion') || !ctx.ready('hellionShot', 1.35)) return;
        const hit = ctx.targets(Math.max(1, Math.round(2 * ctx.scen.density)));
        for (const e of hit) ctx.debuff(e, 'scorch', 4, ashes(ctx, 30));
        ctx.emit('damage', { source: 'grenade', hellion: true, element: 'solar', targets: hit.length, enemies: hit });
        for (const e of hit) if (!e.immortal && ctx.chance({ minor: 0.12, elite: 0.01 }[e.rank] ?? 0)) ctx.kill(e, { source: 'grenade', element: 'solar', hellion: true });
        if (ctx.scen.boss) ctx.bossDamage(0.12, 'Hellion');
      },
    },
  },
  // ---------- fragments ----------
  'Ember of Mercy': { on: { pickup(ctx, { type }) { if (type === 'firesprite') ctx.buff('restoration', 2 * solace(ctx)); } } },
  'Ember of Resolve': { on: { kill(ctx, ev) { if (ev.source === 'grenade') ctx.buff('cure', 0.5); } } },
  'Ember of Singeing': {
    on: { debuff(ctx, { kind, enemy }) { if (kind === 'scorch' && enemy.debuff.scorch.stacks <= 60 && !enemy.singed) { enemy.singed = 1; ctx.buff('singeing', 3); } } },
    regen(ctx) { if (ctx.active('singeing')) ctx.regenBonus.class += 4; },
  },
  'Ember of Benevolence': {}, // ally-only triggers: no effect solo
  'Ember of Beams': {},
  'Ember of Empyrean': { on: { kill(ctx, ev) { if (ev.element !== 'solar') return; const add = rankPick(ev.rank, { minor: 1.5, elite: 3, miniboss: 6 }); for (const b of ['restoration', 'radiant']) if (ctx.active(b)) ctx.buffs[b].until = Math.min(ctx.t + 15, ctx.buffs[b].until + add); } } },
  'Ember of Combustion': { on: { kill(ctx, ev) { if (ev.source === 'super' && ev.element === 'solar') { ctx.pickup('firesprite', 1); ctx.applyArea(2, 'scorch', 4, 100); } } } },
  'Ember of Torches': { on: { cast(ctx, { bar }) { if (bar === 'melee') ctx.later(0.4, () => ctx.buff('radiant', 8 * solace(ctx))); } } },
  'Ember of Char': { on: { ignite(ctx) { ctx.applyArea(Math.round(3 * ctx.scen.density) || 1, 'scorch', 4, ashes(ctx, 40)); } } },
  'Ember of Tempering': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.element === 'solar') { ctx.pickup('firesprite', 1); ctx.buff('tempering', 8, 1, 3); } } }, survive(ctx) { return ctx.stacks('tempering') * 0.03; } },
  'Ember of Blistering': { on: { kill(ctx, ev) { if (ev.source === 'ignition') ctx.energy('grenade', rankPick(ev.rank, { minor: 0.08, elite: 0.165, miniboss: 0.25 }), 'Ember of Blistering'); } } },
  'Ember of Solace': {},
  'Ember of Eruption': { on: { ignite(ctx) { ctx.killSome(0.4 * ctx.scen.density, { source: 'ignition', element: 'solar' }, (e) => e.rank === 'minor'); } } }, // bigger radius -> ~0.4 more kills GUESS
  'Ember of Ashes': {},
  'Ember of Wonder': { on: { kill(ctx, ev) { if (ev.source !== 'ignition') return; const k = (ctx.counters.wonder = (ctx.counters.wonder || []).filter((x) => ctx.t - x <= 3)); k.push(ctx.t); if (k.length >= 2 && ctx.ready('wonder', 10)) ctx.orb(0.025, 'Ember of Wonder'); } } },
  'Ember of Searing': { on: { kill(ctx, ev) { if (ev.debuffs.includes('scorch')) { ctx.pickup('firesprite', 1); ctx.energy('melee', rankPick(ev.rank, { minor: 0.08, elite: 0.175, miniboss: 0.25 }), 'Ember of Searing'); } } } },
};
