// Grandmaster mode: champions that only go down if your kit can stun them.
// Stun chart (Edge of Fate, The Game Post 2025-07-08; Shatter moved to Overload in patch 9.0.0.1):
//   Barrier:     Radiant, Volatile Rounds, Unravel Rounds (Warlock exotic: Mataiodoxia)
//   Overload:    Jolt, Slow, Suppress, Shatter            (Warlock exotic: Secant Filaments)
//   Unstoppable: Ignite, Suspend, Blind
// NOT verified: whether Renegades changed this, whether Sever stuns anything (treated as no).
// All numbers below (champion HP, stun length, damage while unstunned) are GUESSES.
// Solo model: no teammates stunning for you. Weapon anti-champion mods from the artifact are NOT counted,
// so this measures what your subclass kit covers on its own.

export const CHAMP_TYPES = ['barrier', 'overload', 'unstoppable'];
const HP = 12;            // Colin's range tests 2026-12-14: Overload Minotaur ~16 s, Barrier Hobgoblin ~14 s of stunned PRIMARY damage;
                          // the sim's DPS unit mixes primary/special/heavy, so 12 (was a 10 GUESS)
const STUN = 6;           // measured ~6-7 s from "stunned" to "no longer vulnerable" (Colin's range clips; was a 4 s GUESS)
const OPEN_DMG = 1.0;     // share of your weapon DPS that lands while it's stunned (you focus it)
const CLOSED_DMG = 0.1;   // Barrier with shield up measured ~3% (13/s vs 400/s); unstunned Overload takes hits but regenerates
                          // (11 s of unstunned fire barely moved its kill time). 10% kept as a middle value
const RESPAWN = 6;        // seconds before the next champion of that type is in the fight
const NEARBY = 0.4;       // GUESS: chance a champion is close enough to catch an ignition or shatter

const DEBUFF_STUN = { jolt: 'overload', slow: 'overload', frozen: 'overload', suppress: 'overload', suspend: 'unstoppable', blind: 'unstoppable' };

const fresh = (type, t) => ({ rank: 'champion', champ: type, hp: HP, stunUntil: -1, downUntil: t + 0, debuff: {} });

export function addChampions(ctx) {
  let i = ctx.enemies.length - 1;
  for (const [type, n] of Object.entries(ctx.scen.champions)) for (let k = 0; k < n && i >= 0; k++, i--) ctx.enemies[i] = fresh(type, 0);
  ctx.stats.champKills = {}; ctx.stats.champStuns = {};
}

const champs = (ctx) => ctx.enemies.filter((e) => e.champ && e.downUntil <= ctx.t);
export function stun(ctx, e, type) {
  if (!e?.champ || e.champ !== type || e.downUntil > ctx.t) return;
  if (e.stunUntil > ctx.t + 1) return; // already open
  e.stunUntil = ctx.t + STUN;
  ctx.stats.champStuns[type] = (ctx.stats.champStuns[type] || 0) + 1;
  ctx.emit('champStun', { type, enemy: e });
}
function hurt(ctx, e, secs) {
  if (e.downUntil > ctx.t) return;
  e.hp -= secs * (e.stunUntil > ctx.t ? 1 : CLOSED_DMG);
  if (e.hp > 0) return;
  const type = e.champ;
  ctx.stats.champKills[type] = (ctx.stats.champKills[type] || 0) + 1;
  const deb = Object.keys(e.debuff).filter((k) => ctx.hasDebuff(e, k));
  ctx.emit('kill', { source: 'weapon', slot: 'special', element: ctx.build.weapons.special.element, weapon: ctx.build.weapons.special, rank: 'miniboss', debuffs: deb, enemy: e, champion: type });
  Object.assign(e, fresh(type, ctx.t + RESPAWN));
}

// You aim grenades, melees and Supers at a champion this ability can stun (GM habit). Scorch counts for Unstoppable
// because enough Scorch ignites. Returns the hit list with that champion in it.
export function aimChampion(ctx, debuffs, hit) {
  const kinds = debuffs.map((d) => d[0]);
  const types = new Set(kinds.map((k) => DEBUFF_STUN[k]).filter(Boolean));
  if (kinds.includes('scorch')) types.add('unstoppable');
  if (kinds.includes('unravel') && ctx.has('Mataiodoxía')) types.add('barrier');
  if (kinds.includes('weaken') && ctx.has('Secant Filaments')) types.add('overload');
  const want = champs(ctx).filter((c) => types.has(c.champ) && c.stunUntil <= ctx.t);
  if (!want.length) return hit;
  const c = want[Math.floor(ctx.r() * want.length)];
  if (hit.includes(c)) return hit;
  return hit.length ? [c, ...hit.slice(1)] : [c];
}

export const GM_PIECE = {
  on: {
    debuff(ctx, { kind, enemy }) {
      if (!enemy.champ) return;
      const type = DEBUFF_STUN[kind]; if (type) stun(ctx, enemy, type);
      if (kind === 'unravel' && ctx.has('Mataiodoxía')) stun(ctx, enemy, 'barrier');  // exotic named in the chart; exact trigger GUESS
      if (kind === 'weaken' && ctx.has('Secant Filaments')) stun(ctx, enemy, 'overload'); // exotic named in the chart; exact trigger GUESS
    },
    ignite(ctx, { enemy }) {
      if (enemy?.champ) stun(ctx, enemy, 'unstoppable');
      for (const c of champs(ctx)) if (c !== enemy && c.champ === 'unstoppable' && ctx.chance(NEARBY)) stun(ctx, c, 'unstoppable');
    },
    shatter(ctx) { for (const c of champs(ctx)) if (c.champ === 'overload' && ctx.chance(NEARBY)) stun(ctx, c, 'overload'); },
    weaponHit(ctx, { enemy, element }) {
      if (!enemy?.champ || enemy.champ !== 'barrier') return;
      if (ctx.active('radiant') || (element === 'void' && ctx.active('volatileRounds')) || (element === 'strand' && ctx.active('unravelRounds'))) stun(ctx, enemy, 'barrier');
    },
    damage(ctx, ev) {
      // ability hits chip champions (boss value = seconds of weapon DPS it's worth)
      if (!ev.enemies || !ev.boss) return;
      for (const e of ev.enemies) if (e.champ) hurt(ctx, e, ev.boss * 0.5);
    },
    tick(ctx) {
      const live = champs(ctx); if (!live.length) return;
      const open = live.filter((e) => e.stunUntil > ctx.t);
      const mult = ctx.lastMult || 1;
      // you focus an open champion; otherwise you plink a random one (hurt() applies CLOSED_DMG)
      if (open.length) hurt(ctx, open[0], ctx.dt * mult * OPEN_DMG);
      else hurt(ctx, live[Math.floor(ctx.r() * live.length)], ctx.dt * mult);
    },
  },
};

// Champion kills per minute by type (only in scenarios with champions)
export function champScores(s, duration) {
  if (!s.champKills) return {};
  const out = {};
  for (const t of CHAMP_TYPES) out[`champ_${t}`] = +(((s.champKills[t] || 0) * 60) / duration).toFixed(2);
  return out;
}
