// Seasonal artifact "Implement of Curiosity" (Bungie manifest, read 2026-12-14). Destiny 2 is in its final season,
// so these perks are semi-permanent. Bungie publishes no numbers: every value below is a GUESS unless noted.
// Each perk is a full piece: it reacts to the same events as aspects, fragments and exotics, so it chains with them.
import { load } from '../lib.mjs';
import { explodeKills } from '../verbs.mjs';
import { stun } from '../gm.mjs';

export const ARTIFACT_DATA = load('artifact-curiosity.json');
const rankPick = (rank, t) => t[rank] ?? t.minor;
const VOID_BUFFS = ['devour', 'overshield', 'invisible', 'volatileRounds'];
const SIPHON_PICKUP = { solar: 'firesprite', arc: 'ionicTrace', void: 'voidBreach', stasis: 'stasisShard' };
const STICKER = ['Arc Flux Grenade', 'Flux Grenade', 'Magnetic Grenade', 'Fusion Grenade'];
const rapid = (ctx, key, n = 2, secs = 3) => { const a = (ctx.counters[key] ||= []); a.push(ctx.t); while (a.length && a[0] < ctx.t - secs) a.shift(); if (a.length >= n) { a.length = 0; return true; } return false; };

// Anti-champion weapon perks: hits from the named weapon type on that champion stun it (Bungie text)
const champPerk = (name) => {
  const c = ARTIFACT_DATA.championPerks[name];
  return { on: { weaponHit(ctx, { enemy, weapon, slot }) {
    if (!enemy?.champ || enemy.champ !== c.champion) return;
    if (c.anyKinetic) { if (weapon?.element === 'kinetic' && ctx.chance(0.08)) stun(ctx, enemy, 'unstoppable'); return; } // Kinetic Rupture: "chance" GUESS 8% per hit
    if (slot === c.slot && c.weaponTypes.includes(weapon?.type)) stun(ctx, enemy, c.champion);
  } } };
};

export const ARTIFACT = {
  ...Object.fromEntries(Object.keys(ARTIFACT_DATA.championPerks).map((n) => [n, champPerk(n)])),

  // Kinetic Rupture also blows up on big targets outside champion fights
  'Kinetic Rupture': {
    on: { weaponHit(ctx, { enemy, weapon }) {
      if (weapon?.element !== 'kinetic' || !enemy) return;
      if (enemy.champ === 'unstoppable' && ctx.chance(0.08)) stun(ctx, enemy, 'unstoppable');
      if (['elite', 'miniboss', 'boss', 'champion'].includes(enemy.rank) && ctx.chance(0.05) && ctx.ready('rupture', 3)) {
        ctx.later(1, () => { explodeKills(ctx, 1.5, 'rupture', 'kinetic'); if (ctx.scen.boss) ctx.bossDamage(0.3, 'Kinetic Rupture'); });
      }
    } },
  },

  // "Rapid final blows with a Kinetic weapon or a weapon matching your Super create an Elemental pickup matching your Super"
  'Elemental Siphon': { on: { kill(ctx, ev) {
    if (ev.source !== 'weapon' || !(ev.element === 'kinetic' || ev.element === ctx.build.superElement)) return;
    if (!rapid(ctx, 'siphonK', 3, 4) || !ctx.ready('elSiphon', 4)) return;
    if (ctx.build.superElement === 'strand') ctx.emit('spawnTangle', {});
    else if (SIPHON_PICKUP[ctx.build.superElement]) ctx.pickup(SIPHON_PICKUP[ctx.build.superElement], 1.2, 0.85);
  } } },

  // "Rapid final blows against weakened combatants grant you Devour"
  'Power from Pain': { on: { kill(ctx, ev) {
    if (!ev.debuffs.some((d) => d === 'weaken' || d === 'strongWeaken')) return;
    if (rapid(ctx, 'pfp', 2, 3)) ctx.buff('devour', 10);
  } } },

  // "Machine Gun rapid final blows heal you"
  'Rapid Remedy': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.weapon?.type === 'machinegun' && rapid(ctx, 'remedy', 2, 3)) ctx.buff('restoration', 2); } } },

  // "Defeating Arc debuffed targets grants Bolt Charge. Rapidly defeating Arc debuffed targets spawns an Orb and heals"
  Dielectric: { on: { kill(ctx, ev) {
    if (!ev.debuffs.some((d) => d === 'jolt' || d === 'blind')) return;
    if (ctx.progress('dielectric', 0.1) >= 1) { // 10 Bolt Charge stacks fire a bolt (K)
      const hit = ctx.targets(Math.max(1, Math.round(3 * ctx.scen.density)));
      for (const e of hit) { ctx.debuff(e, 'jolt', 4); if (!e.immortal && !e.champ && ctx.chance({ minor: 0.5, elite: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'bolt', element: 'arc' }); }
      ctx.emit('bolt', { n: hit.length });
    }
    if (rapid(ctx, 'dielRapid', 2, 3) && ctx.ready('dielOrb', 5)) { ctx.orb(0.025, 'Dielectric'); ctx.buff('restoration', 1.5); }
  } } },

  // "When you or a member of your fireteam stuns a champion, you gain energy for your least-charged ability"
  'Counter Energy': { on: { champStun(ctx) {
    const bar = ['grenade', 'melee', 'class'].sort((a, b) => ctx.bar[a] - ctx.bar[b])[0];
    ctx.energy(bar, 0.25, 'Counter Energy', { raw: true }); // 25% GUESS
  } } },

  // "While you have a Void buff, melee hits weaken targets; melee final blows create a weakening burst"
  'Singularity Blade': { on: {
    damage(ctx, ev) { if (ev.source === 'melee' && VOID_BUFFS.some((b) => ctx.active(b))) for (const e of ev.enemies || []) ctx.debuff(e, 'weaken', 6); },
    kill(ctx, ev) { if (ev.source === 'melee' && VOID_BUFFS.some((b) => ctx.active(b))) ctx.applyArea(Math.max(1, Math.round(3 * ctx.scen.density)), 'weaken', 6); },
  } },

  // "Final blows on jolted combatants blind nearby combatants"
  'Blinding Jolts': { on: { kill(ctx, ev) { if (ev.debuffs.includes('jolt') && ctx.ready('blindJolt', 1)) ctx.applyArea(Math.max(1, Math.round(2 * ctx.scen.density)), 'blind', 4); } } },

  // "Precision final blows build progress towards a large Orb that also grants bonus weapon damage on pickup"
  'Precision Equity': {
    on: { kill(ctx, ev) {
      if (ev.source !== 'weapon' || !ev.precision) return;
      if (ctx.progress('precEq', rankPick(ev.rank, { minor: 0.15, elite: 0.35, miniboss: 1 })) >= 1) { // progress GUESS
        ctx.orb(0.05, 'Precision Equity'); ctx.later(1.5, () => ctx.buff('precisionEquity', 10));
      }
    } },
    dmg(ctx) { return ctx.active('precisionEquity') ? { emp: 0.10 } : {}; }, // GUESS 10%
  },

  // "Arc weapon final blows have a chance to spawn an Arc Elemental Orb ... explosion that jolts"
  'Elemental Orbs: Arc': { on: { kill(ctx, ev) {
    if (ev.source !== 'weapon' || ev.element !== 'arc' || !ctx.chance(0.12)) return; // chance GUESS
    ctx.later(1.5, () => {
      ctx.applyArea(Math.max(1, Math.round(3 * ctx.scen.density)), 'jolt', 4);
      explodeKills(ctx, 1.5, 'arcOrb', 'arc');
      if (ctx.scen.boss) ctx.bossDamage(0.2, 'Elemental Orbs: Arc');
    });
  } } },

  // "Defeating a weakened target spawns a tracking projectile that weakens other targets"
  'Void Infestation': { on: { kill(ctx, ev) {
    if (!ev.debuffs.some((d) => d === 'weaken' || d === 'strongWeaken') || !ctx.ready('infest', 0.5)) return;
    const pref = ctx.scen.boss ? ctx.enemies.filter((e) => e.immortal) : [];
    const t = pref[0] && ctx.chance(0.5) ? pref[0] : ctx.targets(1)[0];
    if (t) ctx.debuff(t, 'weaken', 6);
  } } },

  // "Arc-powered melee hits jolt combatants and deal further damage for a short duration"
  'Tazer Tag': { on: { damage(ctx, ev) {
    if (ev.source !== 'melee' || ev.element !== 'arc') return;
    for (const e of ev.enemies || []) ctx.debuff(e, 'jolt', 4);
    if (ctx.scen.boss) { const b = ctx.enemies.find((e) => e.immortal); if (b) ctx.debuff(b, 'jolt', 4); ctx.bossDamage(0.3, 'Tazer Tag'); }
  } } },

  // "Arc Flux, Magnetic, and Fusion Grenades deal more damage when attached; final blows release micro-missiles"
  'Sticker Shock': { on: {
    damage(ctx, ev) { if (ev.source === 'grenade' && STICKER.includes(ev.ability) && ctx.scen.boss && ev.boss) ctx.bossDamage(ev.boss * 0.3, 'Sticker Shock'); },
    kill(ctx, ev) { if (ev.source === 'grenade' && STICKER.includes(ctx.build.grenade) && ctx.ready('sticker', 1)) explodeKills(ctx, 1.5, 'stickerMissiles', ev.element || 'arc'); },
  } },

  // "Sniper Rifle hits grant stacking Sniper Rifle damage..." Only boosts the sniper's share of your damage.
  "Sniper's Meditation": { dmg(ctx) { return ctx.build.weapons.special?.type === 'sniper' ? { surge: 0.15 * (ctx.scen.slotShare.special || 0) } : {}; } },
};

export const ARTIFACT_MODELED = Object.keys(ARTIFACT);
