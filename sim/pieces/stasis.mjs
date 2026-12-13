// Shadebinder aspects and Stasis fragments (Clarity unless marked GUESS).
const rankPick = (rank, t) => t[rank] ?? t.minor;
const durance = (ctx) => (ctx.has('Whisper of Durance') ? 2 : 1);

export const STASIS_CORE = {
  on: {
    // Base shard value: small shard 10% melee (Whisper of Hunger raises it to 17.5%)
    pickup(ctx, { type }) {
      if (type !== 'stasisShard') return;
      ctx.energy('melee', ctx.has('Whisper of Hunger') ? 0.175 : 0.10, 'Stasis Shard');
      if (ctx.has('Glacial Harvest')) { ctx.buff('frostArmor', ctx.has('Whisper of Rime') ? 6 : 5, 1, ctx.has('Whisper of Rime') ? 7 : 5); }
    },
    tick(ctx) { if (ctx.has('Whisper of Rime')) ctx.counters.frostArmorMax = 7; if (ctx.chance((ctx.scen.boss ? 0.3 : 0.6) * ctx.dt)) ctx.emit('hurt', {}); }, // you get hit ~0.6x/s in add fights: GUESS
  },
};

export const STASIS = {
  'Iceflare Bolts': { fragments: 2, on: { shatter(ctx) {
    if (!ctx.ready('iceflare', 0.5) || (ctx.counters.iceflareLock || 0) > ctx.t) return;
    if (ctx.count('iceflareSeekers') % 7 === 0) ctx.counters.iceflareLock = ctx.t + 8;
    ctx.later(0.8, () => { const e = ctx.targets(1, (x) => !x.immortal)[0]; if (e) ctx.debuff(e, 'slow', 4, 100); });
  } } },
  Frostpulse: { fragments: 2, on: {
    freeze(ctx) { ctx.energy('class', 0.11, 'Frostpulse'); },
    cast(ctx, { bar }) { if (bar === 'class') { const hit = ctx.targets(Math.round(3 * ctx.scen.density), (x) => !x.immortal); for (const e of hit) ctx.debuff(e, 'slow', 4, 100); if (hit.length) ctx.buff('frostArmor', 5, 5, ctx.counters.frostArmorMax || 5); } },
  } },
  'Bleak Watcher': {
    fragments: 2, // only converts Stasis grenades (Prismatic: Coldsnap)
    regen(ctx) { if (ctx.build.grenadeElement === 'stasis') ctx.cdMult.grenade *= 159.7 / ctx.ab.grenade.cd; }, // grenade cooldown replaced: Character-Stats says 175.7s x0.909 Warlock = 159.7s (Clarity text says 121s; sources disagree)
    on: {
      cast(ctx, { bar }) { if (bar === 'grenade' && ctx.build.grenadeElement === 'stasis') ctx.buff('turret', 25 + (ctx.has('Whisper of Durance') ? 5 : 0)); },
      tick(ctx) {
        if (!ctx.active('turret') || !ctx.ready('turretBurst', 2)) return;
        const e = ctx.targets(1)[0]; if (!e) return;
        ctx.debuff(e, 'slow', 4.5 * durance(ctx), 100); // 5 projectiles x20 Slow = 100 per burst
        ctx.emit('damage', { source: 'grenade', turret: true, element: 'stasis', targets: 1, enemies: [e] });
      },
    },
  },
  'Glacial Harvest': { fragments: 2, on: { freeze(ctx) { ctx.pickup('stasisShard', 1, 0.8); }, shatter(ctx) { ctx.pickup('stasisShard', 1, 0.8); } } },
  // ---------- fragments ----------
  'Whisper of Hedrons': { on: { freeze(ctx) { ctx.buff('hedrons', 11); } }, survive(ctx) { return ctx.active('hedrons') ? 0.05 : 0; } },
  'Whisper of Fissures': { on: { shatter(ctx) { ctx.killSome(0.5 * ctx.scen.density, { source: 'shatter', element: 'stasis' }, (e) => e.rank === 'minor'); } } },
  'Whisper of Refraction': { on: { kill(ctx, ev) { if (ev.debuffs.includes('frozen') || ev.debuffs.includes('slow')) ctx.energy('class', rankPick(ev.rank, { minor: 0.09, elite: 0.20, miniboss: 0.40, boss: 0.5 }), 'Whisper of Refraction'); } } },
  'Whisper of Durance': {},
  'Whisper of Bonds': { on: { kill(ctx, ev) { if (ev.debuffs.includes('frozen') && ctx.ready('bonds', 10)) ctx.orb(0.025, 'Whisper of Bonds'); } } },
  'Whisper of Shards': { on: { shatter(ctx) { ctx.buff('shardsRegen', 6); } }, regen(ctx) { if (ctx.active('shardsRegen')) ctx.regenBonus.grenade += 5; } },
  'Whisper of Chains': { on: { kill(ctx, ev) { if (ctx.active('frostArmor') && ctx.progress('chains', rankPick(ev.rank, { minor: 0.34, elite: 0.67, miniboss: 1 }))) ctx.pickup('stasisShard', 1, 0.8); } } },
  'Whisper of Torment': { on: { hurt(ctx) { if (ctx.ready('torment', 1)) ctx.energy('grenade', ctx.active('frostArmor') ? 0.12 : 0.07, 'Whisper of Torment'); } } },
  'Whisper of Fractures': { on: { kill(ctx, ev) { if (ev.source === 'melee' && ev.debuffs.includes('frozen')) ctx.buff('frostArmor', 5, 1, ctx.counters.frostArmorMax || 5); } } },
  'Whisper of Impetus': {},
  'Whisper of Conduction': { on: { tick(ctx) { ctx.counters.shardPickupBonus = 0.1; } } }, // pickups pulled in: modeled as fewer lost shards (not wired)
  'Whisper of Rending': { dmg(ctx) { const frozenShare = ctx.enemies.filter((e) => ctx.hasDebuff(e, 'frozen')).length / ctx.enemies.length; return { surge: 0.5 * frozenShare * (ctx.scen.slotShare.primary || 0.5) }; } },
  'Whisper of Hunger': {},
  'Whisper of Reversal': { on: { cast(ctx, { bar }) { if (bar === 'melee' && ctx.active('frostArmor')) ctx.applyArea(1, 'slow', 3, 10); } } },
  'Whisper of Chill': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.element === 'stasis' && ctx.ready('chillLock', 0) && ctx.progress('chill', rankPick(ev.rank, { minor: 0.34, elite: 0.67, miniboss: 1 }))) { ctx.cds.chillLock = ctx.t + 5; ctx.pickup('stasisShard', 1, 0.8); } } } },
  'Whisper of Rime': {},
};
