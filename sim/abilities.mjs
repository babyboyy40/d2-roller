import { aimChampion } from './gm.mjs';
// What each grenade, melee, class ability and Super does when cast.
// hits = enemies caught at full density (dense adds); debuffs applied to those enemies;
// boss = boss damage in "seconds of your weapon DPS" (so it adds onto weapon damage).
// ALL kill counts and boss values are GUESSES (no published per-ability damage numbers);
// effect TYPES come from Bungie's ability text.
import { explodeKills, KEY } from './verbs.mjs';

const G = (element, hits, debuffs = [], boss = 1, extra) => ({ element, hits, debuffs, boss, extra });
export const ABILITIES = {
  // ---------- grenades ----------
  'Vortex Grenade': G('void', 4, [], 2.5), 'Void Spike': G('void', 2, [], 2.5), 'Void Wall': G('void', 4, [], 1.5),
  'Suppressor Grenade': G('void', 3, [['suppress', 4]], 0.8), 'Scatter Grenade': G('void', 4, [], 1.5),
  'Magnetic Grenade': G('void', 1.5, [], 2.5), 'Axion Bolt': G('void', 2, [], 1),
  'Lightning Grenade': G('arc', 2.5, [['jolt', 4]], 1.5), 'Storm Grenade': G('arc', 4, [['jolt', 4]], 2), 'Flashbang Grenade': G('arc', 3, [['blind', 4]], 0.5),
  'Pulse Grenade': G('arc', 3, [['jolt', 4]], 1.5), 'Skip Grenade': G('arc', 2, [], 1), 'Flux Grenade': G('arc', 1.5, [], 2), 'Arcbolt Grenade': G('arc', 4, [['jolt', 4]], 1),
  'Glacier Grenade': G('stasis', 3, [['slow', 4, 100]], 0.5), 'Duskfield Grenade': G('stasis', 4, [['slow', 4, 60]], 0.5),
  'Coldsnap Grenade': G('stasis', 2, [['slow', 4, 100]], 0.8), 'Shatter Grenade': G('stasis', 2, [], 1.5),
  'Tripmine Grenade': G('solar', 2, [['scorch', 4, 40]], 1.5), 'Thermite Grenade': G('solar', 3, [['scorch', 4, 40]], 1), 'Incendiary Grenade': G('solar', 3, [['scorch', 4, 70]], 1),
  'Solar Grenade': G('solar', 3, [['scorch', 6, 60]], 1.5), 'Swarm Grenade': G('solar', 3, [['scorch', 4, 20]], 1), 'Fusion Grenade': G('solar', 1.5, [['scorch', 4, 40]], 2),
  'Firebolt Grenade': G('solar', 3, [['scorch', 4, 20]], 0.8), 'Healing Grenade': G('solar', 0, [], 0, { selfBuff: ['restoration', 6] }),
  'Slicewire Grenade': G('strand', 3, [['sever', 6]], 1), 'Shackle Grenade': G('strand', 3, [['suspend', 6]], 0.5),
  'Threadling Grenade': G('strand', 0, [], 0.5, { threadlings: 3 }), 'Grapple': G('strand', 1, [['unravel', 6]], 0.3),
  // ---------- melees ----------
  'Pocket Singularity': G('void', 1.5, [['volatile', 6]], 0.5), 'Ball Lightning': G('arc', 1.5, [], 0.5), 'Chain Lightning': G('arc', 2, [['jolt', 4]], 0.6),
  'Penumbral Blast': G('stasis', 1, [['slow', 4, 100]], 0.4), 'Celestial Fire': G('solar', 1.5, [['scorch', 4, 30]], 0.6), 'Incinerator Snap': G('solar', 2, [['scorch', 4, 30]], 0.5),
  'Arcane Needle': G('strand', 1.5, [['unravel', 6]], 0.5),
  // ---------- class abilities ----------
  'Healing Rift': { element: 'any', hits: 0, debuffs: [], boss: 0, extra: { selfBuff: ['healingRift', 10] } },
  'Empowering Rift': { element: 'any', hits: 0, debuffs: [], boss: 0, extra: { selfBuff: ['empoweringRift', 15] } },
  'Phoenix Dive': { element: 'solar', hits: 0, debuffs: [], boss: 0, extra: { selfBuff: ['phoenixCure', 2] } },
  // ---------- supers (duration = seconds active, boss = burst value) ----------
  'Nova Bomb: Cataclysm': G('void', 8, [], 25), 'Nova Bomb: Vortex': G('void', 8, [], 22), 'Nova Warp': G('void', 12, [['weaken', 6]], 10),
  'Stormtrance': G('arc', 15, [['jolt', 4]], 14), 'Chaos Reach': G('arc', 8, [['jolt', 4]], 30),
  "Winter's Wrath": G('stasis', 14, [['frozen', 4]], 8),
  'Daybreak': G('solar', 12, [['scorch', 4, 60]], 20), 'Well of Radiance': G('solar', 4, [['scorch', 4, 40]], 4, { selfBuff: ['radiant', 30], well: 30 }), 'Song of Flame': G('solar', 14, [['scorch', 4, 60]], 16, { selfBuff: ['radiant', 20] }),
  'Needlestorm': G('strand', 8, [], 20, { threadlings: 6 }),
};

// How much of a boss each class/scenario lets abilities hit (boss fights: abilities hit the boss)
export const ABILITY_PIECE = {
  _abilities: {
    on: {
      cast(ctx, { bar, name }) {
        const a = ABILITIES[name]; if (!a) return;
        const src = bar;
        // effects that happen a moment after the cast
        ctx.later(0.6, () => {
          if (a.extra?.selfBuff) { const [nm, secs] = a.extra.selfBuff; ctx.buff(nm, /Rift$/.test(nm) ? secs * (ctx.scen.riftStand ?? 0.7) : secs); }
          if (name === 'Empowering Rift' || name === 'Healing Rift') ctx.counters.inRift = ctx.t + (name === 'Empowering Rift' ? 15 : 10);
          if (a.extra?.threadlings) ctx.emit('spawnThreadlings', { n: a.extra.threadlings, source: bar });
          const hitN = Math.max(0, a.hits * ctx.scen.density);
          let hit = ctx.targets(Math.floor(hitN) + (ctx.r() < hitN % 1 ? 1 : 0), (e) => !e.immortal);
          if (ctx.scen.champions && bar !== 'class') hit = aimChampion(ctx, a.debuffs, hit);
          for (const [kind, secs, stacks] of a.debuffs) for (const e of hit) ctx.debuff(e, kind, secs, stacks);
          // kills: each caught minor dies 65%, elite 15% (GUESS); supers kill almost everything caught
          const p = bar === 'super' ? { minor: 0.95, elite: 0.7, miniboss: 0.2 } : { minor: 0.65, elite: 0.15, miniboss: 0.03 };
          for (const e of hit) if (ctx.chance(p[e.rank] ?? 0)) ctx.kill(e, { source: bar, element: a.element, ability: name });
          ctx.damage({ source: bar, element: a.element, ability: name, targets: hit.length, enemies: hit, boss: a.boss });
          if (ctx.scen.boss && a.boss) {
            const b = ctx.enemies.find((e) => e.immortal);
            for (const [kind, secs, stacks] of a.debuffs) if (b && bar !== 'class') ctx.debuff(b, kind, secs, stacks);
            ctx.bossDamage(a.boss * (bar === 'super' ? 1 + (ctx.above100('super').superDamagePct || 0) / 100 : 1), bar);
          }
        });
      },
    },
    survive(ctx) { return ctx.active('healingRift') ? KEY.restorationDREquiv : 0; },
    regen(ctx) {
      // Empowering Rift (Clarity): +260% grenade/melee, +230% class base regen while inside
      if (ctx.active('empoweringRift')) { ctx.regenBonus.grenade += 2.6; ctx.regenBonus.melee += 2.6; ctx.regenBonus.class += 2.3; }
    },
  },
};
