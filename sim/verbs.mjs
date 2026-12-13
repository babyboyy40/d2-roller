// Core element keywords (verbs) that exist no matter which fragments you pick.
// Numbers marked K are general community knowledge NOT found in Clarity's data: treat as GUESS until checked.
export const KEY = {
  wovenMailDR: 0.45,        // K
  frostArmorDRPerStack: 0.05, frostArmorMax: 5, // K (Whisper of Rime raises max to 7: Clarity)
  radiantDmg: 0.25,         // K weapon damage while Radiant
  empoweringRiftDmg: 0.20,  // Clarity (Empowering Rift)
  weakenDmg: 0.15,          // K (strong weaken 30%: Clarity)
  amplifiedDR: 0.10,        // K
  restorationDREquiv: 0.25, // GUESS: healing over time counted as 25% damage reduction
  devourDREquiv: 0.20,      // GUESS
  overshieldDREquiv: 0.15,  // GUESS
  invisDREquiv: 0.30,       // GUESS
  suspendedEnemyDR: 0.04,   // GUESS per suspended/frozen/blinded enemy nearby, capped
};

// Chance an ability "explosion" kills each nearby minor / elite (GUESS)
const EXP = { minor: 0.6, elite: 0.12, miniboss: 0.02, boss: 0 };
export const explodeKills = (ctx, n, source, element, extra = {}) => {
  for (const e of ctx.targets(Math.round(n * ctx.scen.density + (ctx.r() < (n * ctx.scen.density) % 1 ? 1 : 0)), (x) => !x.immortal)) {
    if (ctx.chance(EXP[e.rank] ?? 0)) ctx.kill(e, { source, element, ...extra });
  }
};

// Generic verb behaviour, attached to every build as a hidden piece.
export const VERBS = {
  _verbs: {
    on: {
      debuff(ctx, { kind, enemy }) {
        const d = enemy.debuff[kind];
        // Scorch 100 stacks -> Ignition (K); Slow 100 stacks -> Freeze (Maxroll)
        if (kind === 'scorch' && d.stacks >= 100) { enemy.debuff.scorch = { until: -1, stacks: 0 }; if (!ctx.ready('ignitionGlobal', 0.4)) return; /* cap: at most one Ignition per 0.4s (keeps chain reactions finite; GUESS) */ ctx.count('ignitions'); ctx.later(0.3, () => { ctx.emit('ignite', { enemy }); explodeKills(ctx, 3, 'ignition', 'solar'); ctx.kill(enemy, { source: 'ignition', element: 'solar' }); }); }
        if (kind === 'slow' && d.stacks >= 100) { enemy.debuff.slow = { until: -1, stacks: 0 }; ctx.later(0.1, () => { ctx.debuff(enemy, 'frozen', 4); ctx.emit('freeze', { enemy }); }); }
      },
      kill(ctx, ev) {
        const has = (k) => ev.debuffs.includes(k);
        if (has('volatile')) { ctx.count('volatileExplosions'); ctx.emit('volatileExplosion', {}); explodeKills(ctx, 2, 'volatile', 'void'); }
        if (has('unravel')) { ctx.applyArea(2, 'unravel', 6); explodeKills(ctx, 0.6, 'unravel', 'strand'); }
        if (has('jolt')) { ctx.emit('jolt', {}); explodeKills(ctx, 1.2, 'jolt', 'arc'); }
        if (has('frozen')) { ctx.emit('shatter', {}); explodeKills(ctx, 1.5, 'shatter', 'stasis'); ctx.pickup('stasisShard', 1, 0.8); }
        else if (has('slow')) ctx.pickup('stasisShard', 1, 0.8); // Clarity: defeating Stasis-debuffed targets makes shards (Glacial Harvest text, intrinsic)
      },
      // ----- Strand entities (Bungie text: Threadlings seek and explode; perched ones launch when you deal weapon/melee damage) -----
      spawnThreadlings(ctx, { n, source }) {
        ctx.count('threadlings', n);
        for (let i = 0; i < n; i++) ctx.later(1 + ctx.r() * 1.5, () => {
          const e = ctx.targets(1)[0]; if (!e) return;
          ctx.emit('threadlingHit', { enemy: e, source });
          if (ctx.scen.boss && e.immortal) ctx.bossDamage(0.12 * (ctx.counters.threadlingDmg || 1), 'threadlings');
          const p = { minor: 0.55, elite: 0.08 }[e.rank] ?? 0; // GUESS
          if (ctx.chance(Math.min(1, p * (ctx.counters.threadlingDmg || 1)))) ctx.kill(e, { source: 'threadling', element: 'strand' });
        });
      },
      perch(ctx, { n }) { ctx.counters.perched = Math.min(ctx.counters.perchedMax || 5, (ctx.counters.perched || 0) + n); },
      weaponHit(ctx) { if (ctx.counters.perched > 0 && ctx.ready('perchLaunch', 1)) { const n = ctx.counters.perched; ctx.counters.perched = 0; ctx.emit('spawnThreadlings', { n, source: 'perched' }); } },
      spawnTangle(ctx) {
        if (!ctx.ready('tangleGlobal', 12)) return; // Clarity: 12s global Tangle creation cooldown
        ctx.count('tangles');
        ctx.later(2, () => { if (!ctx.chance(0.8)) return; // GUESS: you use 80% of Tangles
          ctx.emit('tangleUsed', {});
          const hit = ctx.targets(Math.max(1, Math.round(3 * ctx.scen.density)), (e) => !e.immortal);
          ctx.emit('damage', { source: 'tangle', element: 'strand', targets: hit.length, enemies: hit });
          for (const e of hit) if (ctx.chance({ minor: 0.5, elite: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'tangle', element: 'strand' });
        });
      },
      kill2(ctx) {},
    },
    survive(ctx) {
      let dr = 0;
      if (ctx.active('wovenMail')) dr += KEY.wovenMailDR;
      dr += Math.min(ctx.stacks('frostArmor'), ctx.counters.frostArmorMax || KEY.frostArmorMax) * KEY.frostArmorDRPerStack;
      if (ctx.active('restoration')) dr += KEY.restorationDREquiv;
      if (ctx.active('devour')) dr += KEY.devourDREquiv;
      if (ctx.active('overshield')) dr += KEY.overshieldDREquiv;
      if (ctx.active('invisible')) dr += KEY.invisDREquiv;
      if (ctx.active('amplified')) dr += KEY.amplifiedDR;
      const cc = ctx.enemies.filter((e) => ['suspend', 'frozen', 'blind', 'suppress'].some((k) => ctx.hasDebuff(e, k))).length;
      dr += Math.min(0.2, cc * KEY.suspendedEnemyDR);
      return dr;
    },
    dmg(ctx) {
      // Empowering-type buffs do not stack with each other in D2: take the highest (K)
      let emp = 0;
      if (ctx.active('radiant')) emp = Math.max(emp, KEY.radiantDmg);
      if (ctx.active('empoweringRift')) emp = Math.max(emp, KEY.empoweringRiftDmg);
      if (ctx.active('empower')) emp = Math.max(emp, ctx.counters.empowerPct || 0);
      // Debuff on the target: highest wins
      // Debuff on what you're shooting: the boss in boss fights, otherwise the share of enemies debuffed
      const pool = ctx.scen.boss ? ctx.enemies.filter((e) => e.immortal) : ctx.enemies;
      let deb = 0;
      for (const e of pool) {
        const v = ctx.hasDebuff(e, 'strongWeaken') ? 0.30 : ctx.hasDebuff(e, 'weaken') ? KEY.weakenDmg : 0;
        deb += v / pool.length;
      }
      return { emp, deb };
    },
  },
};
