// Colin's real artifact: "NPA Repulsion Regulator" (equipped item in bucket 1506418338, verified live 2026-12-16).
// Perk text and numbers from the Destiny Data Compendium (data/artifact-npa-compendium.json).
// Values marked GUESS are not published anywhere; the rest are the Compendium's numbers.
// The old seasonal artifact (Implement of Curiosity) lives in artifact-curiosity.mjs for reference.
import { load } from '../lib.mjs';
import { explodeKills } from '../verbs.mjs';
import { stun } from '../gm.mjs';

export const ARTIFACT_DATA = load('artifact.json');
const SC_EL = { Broodweaver: 'strand', Voidwalker: 'void', Dawnblade: 'solar', Stormcaller: 'arc', Shadebinder: 'stasis', 'Prismatic Warlock': 'prismatic' };
const onSub = (ctx, ...els) => els.includes(SC_EL[ctx.build.subclass]) || (els.includes('prismatic') && ctx.build.subclass === 'Prismatic Warlock');
const VOID_DEBUFFS = ['volatile', 'weaken', 'strongWeaken', 'suppress'];
const STRAND_DEBUFFS = ['unravel', 'suspend', 'sever'];
const area = (ctx, n) => Math.max(1, Math.round(n * ctx.scen.density));

// Anti-champion weapon perks (filled from the roller's plug set dump): hits from the named weapon type stun that champion
const champPerk = (name) => {
  const c = ARTIFACT_DATA.championPerks[name];
  return { on: { weaponHit(ctx, { enemy, weapon, slot }) {
    if (!enemy?.champ || enemy.champ !== c.champion) return;
    if (slot === c.slot && c.weaponTypes.includes(weapon?.type)) stun(ctx, enemy, c.champion);
  } } };
};

export const ARTIFACT = {
  ...Object.fromEntries(Object.keys(ARTIFACT_DATA.championPerks).map((n) => [n, champPerk(n)])),

  // Unraveling Threads deal 15% more damage -> 15% more of the unravel chain's kills
  'Improved Unraveling': { on: { kill(ctx, ev) { if (ev.debuffs.includes('unravel')) explodeKills(ctx, 0.6 * 0.15, 'unravel', 'strand'); } } },

  // Woven Mail (Strand/Prismatic) grants Unraveling Rounds for 10 s (Strand weapons only: GUESS, same as Thread of Propagation)
  'Strand Soldier': { on: {
    buff(ctx, { name }) { if (name === 'wovenMail' && onSub(ctx, 'strand', 'prismatic')) ctx.buff('unravelRounds', 10); },
    weaponHit(ctx, ev) { if (ev.element === 'strand' && ctx.active('unravelRounds') && ctx.ready('soldierUnrav', 1)) ctx.debuff(ev.enemy, 'unravel', 6); },
  } },

  // Arc or Void Super equipped: +5% Arc/Void ability damage per Strand debuff on the target (up to 3 = 15.76%)
  'Conductive Cosmic Needle': { on: { damage(ctx, ev) {
    if (!['arc', 'void'].includes(ctx.build.superElement) || !['grenade', 'melee', 'super'].includes(ev.source) || !['arc', 'void'].includes(ev.element)) return;
    const n = (ev.enemies || []).filter((e) => STRAND_DEBUFFS.some((d) => ctx.hasDebuff(e, d))).length;
    if (n) explodeKills(ctx, 0.1 * n, 'cosmicNeedle', ev.element);
    if (ctx.scen.boss && ev.boss) { const b = ctx.enemies.find((e) => e.immortal); const k = b ? STRAND_DEBUFFS.filter((d) => ctx.hasDebuff(b, d)).length : 0; if (k) ctx.bossDamage(ev.boss * (1.05 ** k - 1), 'Conductive Cosmic Needle'); }
  } } },

  // Orb of Power or Void Breach pickup: Volatile Rounds for 9 s (Void weapons)
  'Volatile Flow': { on: {
    pickup(ctx, { type }) { if (type === 'orb' || type === 'voidBreach') ctx.buff('volatileRounds', 9); },
    weaponHit(ctx, ev) { if (ev.element === 'void' && ctx.active('volatileRounds') && ctx.ready('flowVol', 0.5)) ctx.debuff(ev.enemy, 'volatile', 6); },
  } },

  // Glaive damage suppresses for 10 s (Suppress stuns Overload champions)
  'Suppressing Glaive': { on: { weaponHit(ctx, ev) { if (ev.weapon?.type === 'glaive' && ev.enemy) ctx.debuff(ev.enemy, 'suppress', 10); } } },

  // Arc/Prismatic, while Amplified: Arc kills release a jolting burst (8 m, 5 s cooldown)
  'Shock and Awe': { on: { kill(ctx, ev) {
    if (!onSub(ctx, 'arc', 'prismatic') || !ctx.active('amplified') || ev.element !== 'arc' || !ctx.ready('shockAwe', 5)) return;
    ctx.applyArea(area(ctx, 3), 'jolt', 4); explodeKills(ctx, 1, 'shockAndAwe', 'arc');
  } } },

  // Void/Prismatic: void-debuffed kills spawn a Void Breach (no cooldown published; 2 s GUESS)
  'Unto the Breach': { on: { kill(ctx, ev) { if (onSub(ctx, 'void', 'prismatic') && ev.debuffs.some((d) => VOID_DEBUFFS.includes(d)) && ctx.ready('untoBreach', 2)) ctx.pickup('voidBreach', 1.5, 0.8); } } },

  // Void Breach pickup: +45 Void Overshield
  'Protective Breach': { on: { pickup(ctx, { type }) { if (type === 'voidBreach') ctx.buff('overshield', 10); } } },

  // Void Breach pickup: next Void damage within 10 s releases an 8 m weakening burst (8 s)
  Supernova: { on: {
    pickup(ctx, { type }) { if (type === 'voidBreach') ctx.buff('supernovaReady', 10); },
    weaponHit(ctx, ev) { if (ev.element === 'void' && ctx.consume('supernovaReady')) { ctx.applyArea(area(ctx, 3), 'weaken', 8); if (ctx.scen.boss) { const b = ctx.enemies.find((e) => e.immortal); if (b) ctx.debuff(b, 'weaken', 8); } } },
  } },

  // Arc/Prismatic: Amplified lasts 20 s
  'Amped Up': { on: { buff(ctx, { name }) { if (name === 'amplified' && onSub(ctx, 'arc', 'prismatic')) ctx.buffs.amplified.until = Math.max(ctx.buffs.amplified.until, ctx.t + 20); } } },

  // While Amplified (or at critical health, not modeled): +30% Arc Super damage
  'Thunderous Retort': { on: { damage(ctx, ev) { if (ev.source === 'super' && ev.element === 'arc' && ev.boss && ctx.scen.boss && ctx.active('amplified')) ctx.bossDamage(ev.boss * 0.3, 'Thunderous Retort'); } } },

  // Arc grenade cast: +130% grenade recharge for 5 s; Arc kills add 3 s, up to 20 s
  'Lightning Strikes Twice': {
    on: {
      cast(ctx, { bar }) { if (bar === 'grenade' && ctx.build.grenadeElement === 'arc') ctx.buff('lst', 5); },
      kill(ctx, ev) { if (ev.element === 'arc' && ctx.active('lst')) ctx.buffs.lst.until = Math.min(ctx.t + 20, ctx.buffs.lst.until + 3); },
    },
    regen(ctx) { if (ctx.active('lst')) ctx.regenBonus.grenade += 1.3; },
  },

  // Auto Rifle: 10 hits in 1.5 s on one target -> 25% DR for 6 s (2 s cooldown). Sim has no per-target hit stream: 35% chance per auto hit GUESS
  'Sustained Fire': {
    on: { weaponHit(ctx, ev) { if (ev.weapon?.type === 'auto' && ctx.chance(0.35) && ctx.ready('sustained', 2)) ctx.buff('sustainedFire', 6); } },
    survive(ctx) { return ctx.active('sustainedFire') ? 0.25 : 0; },
  },

  // Void grenade damage disrupts (stuns Overload champions)
  'Overload Grenades': { on: { damage(ctx, ev) { if (ev.source === 'grenade' && ev.element === 'void') for (const e of ev.enemies || []) if (e.champ === 'overload') stun(ctx, e, 'overload'); } } },

  // Glaive readied: 50% DR vs combatants within 20 m. Counted for the time the glaive is out x half of incoming being close (GUESS)
  'Passive Aggressive Guard': { survive(ctx) { return ctx.build.weapons.special?.type === 'glaive' ? 0.5 * (ctx.scen.slotShare.special || 0) * 0.6 : 0; } },

  // First shield break on a combatant: Orb (7.15% Super). Shields aren't modeled: 20% of elite kills had a shield (GUESS)
  'Shatter Orbs': { on: { kill(ctx, ev) { if (ev.rank === 'elite' && ctx.chance(0.2)) ctx.orb(0.0715, 'Shatter Orbs'); } } },

  // Auto Rifle kills build stacks (max 5, 15 s): +10/13/16/18/20% Auto Rifle damage
  'Targeting Autoloader': {
    on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.weapon?.type === 'auto' && ctx.progress('autoload', ctx.stacks('autoloader') >= 5 ? 1 : 0.5) >= 1) ctx.buff('autoloader', 15, 1, 5); } },
    dmg(ctx) {
      const s = ctx.stacks('autoloader'); if (!s) return {};
      const share = ['primary', 'special', 'heavy'].reduce((a, k) => a + (ctx.build.weapons[k]?.type === 'auto' ? ctx.scen.slotShare[k] || 0 : 0), 0);
      return { surge: [0, 0.10, 0.13, 0.16, 0.18, 0.20][s] * share };
    },
  },

  // Void weapon kill with a charged Void ability: Weapon Surge x(charged Void abilities, max 4) for 11 s. Surge value per stack 5% GUESS
  'Void Weapon Channeling': {
    on: { kill(ctx, ev) {
      if (ev.source !== 'weapon' || ev.element !== 'void' || !onSub(ctx, 'void', 'prismatic')) return;
      const n = ['grenade', 'melee', 'class', 'super'].filter((b) => ctx.bar[b] >= 1).length; // Prismatic: counts all charged bars (GUESS)
      if (n) { ctx.buffs.voidChannel = { until: ctx.t + 11, stacks: Math.min(4, n) }; }
    } },
    dmg(ctx) {
      const s = ctx.stacks('voidChannel'); if (!s) return {};
      const share = ['primary', 'special', 'heavy'].reduce((a, k) => a + (ctx.build.weapons[k]?.element === 'void' ? ctx.scen.slotShare[k] || 0 : 0), 0);
      return { surge: 0.05 * s * share };
    },
  },
};

export const ARTIFACT_MODELED = Object.keys(ARTIFACT);
