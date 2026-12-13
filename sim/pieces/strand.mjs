// Broodweaver (Strand Warlock) aspects and Strand fragments.
// Numbers from Clarity unless marked GUESS. "rank" helpers map Clarity's enemy tiers onto minor/elite/miniboss/boss.
const isStrandWeapon = (ev) => ev.source === 'weapon' && ev.element === 'strand';
const rankPick = (rank, t) => t[rank] ?? t.minor;

export const STRAND = {
  // ---------- aspects ----------
  "Weaver's Call": {
    src: 'clarity', fragments: 2, // fragment slot counts: GUESS
    on: {
      tick(ctx) { if (ctx.ready('wc.dmgPerch', 2)) ctx.emit('perch', { n: 1 }); }, // damage makes Perched Threadlings, max 1 per 2s
      kill(ctx, ev) { const n = ctx.progress('wc.kill', rankPick(ev.rank, { minor: 0.33, elite: 0.33, miniboss: 0.33, boss: 1 })); if (n) ctx.emit('perch', { n }); },
      cast(ctx, { bar }) { if (bar === 'class') { ctx.emit('spawnThreadlings', { n: 3, source: 'weaversCall' }); const n = ctx.counters.perched || 0; ctx.counters.perched = 0; if (n) ctx.emit('spawnThreadlings', { n, source: 'perched' }); } },
      threadlingHit(ctx) { ctx.energy('class', 0.10, "Weaver's Call"); },
    },
  },
  'Mindspun Invocation': {
    src: 'clarity', fragments: 2,
    on: {
      cast(ctx, { bar, name }) {
        if (bar !== 'grenade') return;
        if (name === 'Threadling Grenade') { for (const at of [5, 10, 15]) ctx.later(at, () => ctx.emit('spawnThreadlings', { n: 1, source: 'nest' })); }
        if (name === 'Shackle Grenade') ctx.buff('weaversTrance', 25);
        if (name === 'Slicewire Grenade') ctx.later(1, () => ctx.emit('spawnTangle', {}));
      },
      kill(ctx, ev) { if (ctx.active('weaversTrance')) ctx.applyArea(2, 'suspend', 6); }, // radius '?' in Clarity; 2 enemies GUESS
    },
  },
  'The Wanderer': {
    src: 'clarity', fragments: 2,
    on: {
      kill(ctx, ev) { if (ev.source === 'threadling' && ctx.chance(0.15)) ctx.emit('spawnTangle', {}); }, // "can spawn": chance GUESS
      tangleUsed(ctx) { ctx.applyArea(Math.round(3 * ctx.scen.density) || 1, 'suspend', 7); },
    },
  },
  Weavewalk: {
    src: 'clarity', fragments: 3,
    on: {
      tick(ctx) {
        if (ctx.bar.melee >= 1 && !ctx.active('weavewalking') && !ctx.scen.boss) { // GUESS: used to reposition in add fights, ~2s
          ctx.bar.melee -= 0.2; ctx.buff('weavewalking', 2); ctx.counters['hold.melee'] = ctx.t + 2; ctx.count('weavewalks');
          ctx.later(2, () => { ctx.bar.melee = Math.max(0, ctx.bar.melee - 0.5); ctx.emit('perch', { n: 4 }); ctx.buff('wovenMail', 2 + 18 * 0.2); });
        }
      },
    },
    survive(ctx) { return ctx.active('weavewalking') ? 0.9 : 0; },
  },
  'Threaded Specter': {
    src: 'clarity', fragments: 2,
    regen(ctx) { ctx.cdMult.class *= 1 / 0.6; }, // base class regen -40%
    on: { cast(ctx, { bar }) { if (bar === 'class') ctx.later(5, () => ctx.emit('spawnThreadlings', { n: 2, source: 'specter' })); } },
    survive(ctx) { return ctx.t - (ctx.counters.lastClass || -99) < 12 ? 0.15 : 0; }, // decoy lures enemies: GUESS
  },

  // ---------- fragments ----------
  'Thread of Mind': { on: { kill(ctx, ev) { if (ev.debuffs.includes('suspend') && ctx.ready('tom', 1)) ctx.energy('class', rankPick(ev.rank, { minor: 0.10, elite: 0.15, miniboss: 0.30, boss: 0.30 }), 'Thread of Mind'); } } },
  'Thread of Fury': { on: { damage(ctx, ev) { if (ev.source === 'tangle') for (const e of ev.enemies || []) ctx.energy('melee', rankPick(e.rank, { minor: 0.10, elite: 0.18, miniboss: 0.30 }), 'Thread of Fury'); } } },
  'Thread of Ascent': { on: { cast(ctx, { bar }) { if (bar === 'grenade') ctx.buff('ascent', 15); } }, dmg(ctx) { return {}; } }, // reload/handling only: no loop effect
  'Thread of Finality': { on: { kill(ctx, ev) { if (ev.finisher) ctx.emit('spawnThreadlings', { n: 1, source: 'finisher' }); } } }, // finishers not modeled
  'Thread of Warding': { on: { pickup(ctx, { type }) { if (type === 'orb') ctx.buff('wovenMail', 5); } } },
  'Thread of Wisdom': { on: { kill(ctx, ev) { if (ev.debuffs.includes('suspend') && ctx.ready('wisdom', 10)) ctx.orb(0.025, 'Thread of Wisdom'); } } },
  'Thread of Rebirth': { on: { kill(ctx, ev) { if (!isStrandWeapon(ev)) return; const [p, n] = rankPick(ev.rank, { minor: [0.34, 1], elite: [0.67, 2], miniboss: [1, 3] }); if (ctx.progress('rebirth', p)) ctx.emit('spawnThreadlings', { n, source: 'rebirth' }); } } },
  'Thread of Transmutation': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ctx.active('wovenMail')) ctx.emit('spawnTangle', {}); } } },
  'Thread of Propagation': { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.buff('unravelRounds', 8); }, weaponHit(ctx, ev) { if (ev.element === 'strand' && ctx.active('unravelRounds') && ctx.ready('unravRounds', 1)) ctx.debuff(ev.enemy, 'unravel', 6); } } },
  'Thread of Evolution': { on: { tick(ctx) { ctx.counters.threadlingDmg = 1.33; } } },
  'Thread of Isolation': { on: { weaponHit(ctx, ev) { if (ev.precision && ctx.progress('isolation', 0.25)) ctx.applyArea(2, 'sever', 6); } } }, // per-hit progress varies by weapon; 25% GUESS avg
  'Thread of Binding': { on: { kill(ctx, ev) { if (ev.source === 'super') ctx.applyArea(2, 'suspend', 6); } } },
  'Thread of Generation': { on: { weaponHit(ctx) { ctx.energy('grenade', 0.004, 'Thread of Generation'); } } }, // GUESS amount: Clarity says "varies"
  'Thread of Continuity': { on: { debuff(ctx, { kind, enemy }) { if (['suspend', 'unravel', 'sever'].includes(kind) && !enemy.debuff[kind].ext) { enemy.debuff[kind].until += 3; enemy.debuff[kind].ext = 1; } } } }, // +50% duration
};
