// Shared rules engine for the build loop simulator.
// A build is a list of pieces. Each piece is a small rule set: "when X happens, do Y".
// The engine plays a fight tick by tick with a pool of enemies, and pieces react to events.
// Nothing here runs in the roller page; it only produces tables offline.
import { load, cdScalar, gainScalar, rng, pick, above100 } from './lib.mjs';
import { VERBS } from './verbs.mjs';
import { ABILITY_PIECE } from './abilities.mjs';
import { GM_PIECE, addChampions, champScores } from './gm.mjs';

const CS = load('cooldowns.json');      // ability cooldowns + chunk scalars (Clarity Character-Stats v2)
export const SCENARIOS = load('scenarios-v2.json');

const BARS = ['grenade', 'melee', 'class', 'super'];

export function makeFight(build, scenKey, seed, PIECES) {
  const scen = SCENARIOS[scenKey];
  const r = rng(seed);
  const dt = 0.2;
  const pieces = [VERBS._verbs, ABILITY_PIECE._abilities, ...build.pieces.map((n) => PIECES[n]).filter(Boolean), ...Object.entries(PIECES).filter(([k]) => k.startsWith('_')).map(([, p]) => p), ...(scen.champions ? [GM_PIECE] : [])];
  const missing = build.pieces.filter((n) => !PIECES[n]);

  // ---- ability numbers ----
  const prism = build.subclass === 'Prismatic Warlock';
  const look = (bar) => (prism && CS[build[bar] + ' - Prismatic']) || CS[build[bar]] || CS._default[bar];
  const ab = { grenade: look('grenade'), melee: look('melee'), class: look('class'), super: look('super') };
  const statOf = (bar) => build.stats[bar] ?? 50;

  const ctx = {
    build, scen, r, t: 0, dt, scenKey, ab,
    bar: { grenade: 1, melee: 1, class: 1, super: scen.startSuper ?? 0 },
    regenBonus: { grenade: 0, melee: 0, class: 0, super: 0 }, // recomputed each tick from pieces
    cdMult: { grenade: 1, melee: 1, class: 1, super: 1 },     // cooldown multipliers from aspects/exotics
    buffs: {},           // name -> { until, stacks }
    counters: {},        // free-form per-piece state
    cds: {},             // per-rule cooldown timers
    queue: [],           // scheduled callbacks
    stats: { casts: { grenade: 0, melee: 0, class: 0, super: 0 }, kills: {}, gain: {}, uptime: {}, events: {}, weaponMult: 0, bossDmg: {}, dr: 0, missing },
    enemies: [],
    has: (name) => build.pieces.includes(name),
  };

  // ---- enemy pool ----
  const newEnemy = () => ({ rank: pick(r, scen.pool), debuff: {} });
  for (let i = 0; i < scen.poolSize; i++) ctx.enemies.push(newEnemy());
  if (scen.boss) ctx.enemies[0] = { rank: 'boss', debuff: {}, immortal: true };
  if (scen.champions) addChampions(ctx);

  // ---- helpers pieces use ----
  ctx.buff = (name, secs, stacks = 1, max = 99) => {
    const b = ctx.buffs[name];
    if (b && b.until > ctx.t) { b.until = Math.max(b.until, ctx.t + secs); b.stacks = Math.min(max, b.stacks + stacks); }
    else ctx.buffs[name] = { until: ctx.t + secs, stacks: Math.min(max, stacks) };
    ctx.emit('buff', { name });
  };
  ctx.active = (name) => (ctx.buffs[name]?.until ?? -1) > ctx.t;
  ctx.stacks = (name) => (ctx.active(name) ? ctx.buffs[name].stacks : 0);
  ctx.consume = (name, n = 1) => { const b = ctx.buffs[name]; if (!b || b.until <= ctx.t) return false; b.stacks -= n; if (b.stacks <= 0) b.until = -1; return true; };
  ctx.ready = (key, secs) => { if ((ctx.cds[key] ?? -99) > ctx.t) return false; ctx.cds[key] = ctx.t + secs; return true; };
  ctx.later = (secs, fn) => ctx.queue.push({ at: ctx.t + secs, fn });
  ctx.count = (key, n = 1) => (ctx.counters[key] = (ctx.counters[key] || 0) + n);
  ctx.progress = (key, amt) => { const v = (ctx.counters[key] || 0) + amt; const whole = Math.floor(v); ctx.counters[key] = v - whole; return whole; };
  ctx.chance = (p) => r() < p;
  ctx.above100 = (bar) => above100(bar, statOf(bar));
  ctx.bossDamage = (secs, src) => { ctx.stats.bossDmg[src] = (ctx.stats.bossDmg[src] || 0) + secs; };
  const note = (kind, src, amt) => { const k = `${kind}.${src}`; ctx.stats.gain[k] = (ctx.stats.gain[k] || 0) + amt; };

  // Energy chunk: listed % x ability chunk scalar x stat energy-gain scalar (GUESS on how they combine)
  ctx.energy = (bar, pct, src, { chunk = true, raw = false } = {}) => {
    if (pct <= 0) return;
    let amt = pct;
    if (!raw) {
      if (bar === 'super') amt *= gainScalar(statOf('super'));
      else { if (chunk) amt *= ab[bar].chunk ?? 1; amt *= gainScalar(statOf(bar)); }
    }
    const before = ctx.bar[bar]; ctx.bar[bar] = Math.min(1, before + amt); note(bar, src, ctx.bar[bar] - before);
  };

  // Debuffs on enemies
  ctx.targets = (n, filter) => { const pool = ctx.enemies.filter((e) => !filter || filter(e)); const out = []; for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]); return out; };
  ctx.debuff = (e, kind, secs, stacks) => {
    const d = e.debuff[kind];
    if (stacks != null) { const cur = d && d.until > ctx.t ? d.stacks : 0; e.debuff[kind] = { until: ctx.t + secs, stacks: cur + stacks }; }
    else e.debuff[kind] = { until: Math.max(d?.until ?? 0, ctx.t + secs), stacks: 1 };
    ctx.emit('debuff', { kind, enemy: e });
  };
  ctx.hasDebuff = (e, kind) => (e.debuff[kind]?.until ?? -1) > ctx.t;
  ctx.applyArea = (n, kind, secs, stacks) => { for (const e of ctx.targets(n)) ctx.debuff(e, kind, secs, stacks); };

  // Kill an enemy: source = weapon | grenade | melee | class | super | <ability name>
  ctx.kill = (e, info) => {
    if (!e || e.immortal || (e.champ && !info.champKill)) return; // champions only die through gm.mjs
    // GM-style tanky enemies: an ability or chain hit that would kill only finishes the job 1/tough of the time
    if (scen.tough && info.source !== 'weapon' && !info.champKill && r() > 1 / scen.tough) return;
    const deb = Object.keys(e.debuff).filter((k) => ctx.hasDebuff(e, k));
    const ev = { ...info, rank: e.rank, debuffs: deb, enemy: e };
    ctx.stats.kills[info.source] = (ctx.stats.kills[info.source] || 0) + 1;
    const i = ctx.enemies.indexOf(e); if (i >= 0) ctx.enemies[i] = newEnemy();
    ctx.emit('kill', ev);
  };
  // Kill up to n random enemies (optionally only those matching filter)
  ctx.killSome = (n, info, filter) => { const whole = Math.floor(n) + (r() < n % 1 ? 1 : 0); for (const e of ctx.targets(whole, (x) => !x.immortal && (!filter || filter(x)))) ctx.kill(e, info); };
  ctx.damage = (info) => ctx.emit('damage', info);
  ctx.pickup = (type, delay = 1.5, chance = 0.85) => { ctx.count(`spawned.${type}`); ctx.later(delay, () => { if (r() < chance) ctx.emit('pickup', { type }); }); };
  ctx.orb = (superPct, src) => { ctx.count('orbs'); ctx.later(1.5, () => { if (r() < (scen.orbPickup ?? 0.85)) { ctx.energy('super', superPct ?? 0, src || 'orb'); ctx.emit('pickup', { type: 'orb' }); } }); };

  ctx.emit = (type, ev = {}) => {
    ctx.stats.events[type] = (ctx.stats.events[type] || 0) + 1;
    for (const p of pieces) { const h = p.on?.[type]; if (h) h(ctx, ev); }
  };

  ctx.cast = (bar, opts = {}) => {
    ctx.bar[bar] = 0; ctx.stats.casts[bar]++;
    const name = build[bar];
    ctx.emit('cast', { bar, name, ...opts });
  };

  // ---- one tick ----
  ctx.step = () => {
    const t = ctx.t;
    // scheduled callbacks
    if (ctx.queue.length) { const due = ctx.queue.filter((q) => q.at <= t); if (due.length) { ctx.queue = ctx.queue.filter((q) => q.at > t); for (const q of due) q.fn(); } }
    // expire debuff stacks
    // regen
    for (const b of BARS) { ctx.regenBonus[b] = 0; ctx.cdMult[b] = 1; }
    for (const p of pieces) p.regen?.(ctx);
    for (const b of BARS) {
      if (ctx.counters[`pause.${b}`] > t) continue;
      const base = b === 'super' ? ab.super.cd : ab[b].cd * cdScalar(b, Math.min(100, statOf(b)));
      const amt = (dt / (base * ctx.cdMult[b])) * (1 + ctx.regenBonus[b]);
      const before = ctx.bar[b]; ctx.bar[b] = Math.min(1, before + amt);
      note(b, 'passive', Math.min(ctx.bar[b] - before, dt / (base * ctx.cdMult[b])));
      if (ctx.regenBonus[b] > 0) note(b, 'regenBuffs', Math.max(0, ctx.bar[b] - before - dt / (base * ctx.cdMult[b])));
    }
    // weapon damage and kills
    const hits = scen.weaponHitsPerSec * dt;
    if (r() < hits % 1 || hits >= 1) for (let h = 0; h < Math.max(1, Math.floor(hits)); h++) {
      const slot = pick(r, scen.slotShare); const w = build.weapons[slot];
      const target = ctx.enemies[Math.floor(r() * ctx.enemies.length)];
      ctx.emit('weaponHit', { slot, element: w.element, weapon: w, enemy: target, precision: r() < (scen.precisionShare ?? 0.4) });
    }
    for (const [rank, rate] of Object.entries(scen.weaponKillsPerSec)) {
      if (rate <= 0 || r() >= rate * dt) continue;
      const slot = pick(r, scen.slotShare); const w = build.weapons[slot];
      const e = ctx.targets(1, (x) => x.rank === rank && !x.immortal)[0] || ctx.targets(1, (x) => !x.immortal)[0];
      ctx.kill(e, { source: 'weapon', slot, element: w.element, weapon: w, precision: r() < (scen.precisionShare ?? 0.4) });
    }
    ctx.emit('tick', {});
    // casting policy: use abilities when full (pieces may block with ctx.counters[`hold.<bar>`])
    // Humans can't chain-cast instantly: at least 4s between grenades or melees, 2s for class (GUESS)
    for (const b of ['grenade', 'melee', 'class', 'super']) if (ctx.bar[b] >= 1 && !(ctx.counters[`hold.${b}`] > t) && ctx.ready(`gap.${b}`, { grenade: 4, melee: 4, class: 2, super: 0 }[b])) ctx.cast(b);
    // damage and survival this tick
    let emp = 0, deb = 0, surge = 0, keep = 1;
    for (const p of pieces) {
      if (p.dmg) { const d = p.dmg(ctx) || {}; emp = Math.max(emp, d.emp || 0); deb = Math.max(deb, d.deb || 0); surge += d.surge || 0; }
      if (p.survive) keep *= 1 - Math.min(0.9, p.survive(ctx) || 0);
    }
    ctx.lastMult = (1 + emp) * (1 + deb) * (1 + surge);
    ctx.stats.weaponMult += ctx.lastMult * dt;
    ctx.stats.dr += (1 - keep) * dt;
    // buff uptime
    for (const [n, bf] of Object.entries(ctx.buffs)) if (bf.until > t) ctx.stats.uptime[n] = (ctx.stats.uptime[n] || 0) + dt;
    ctx.t += dt;
  };
  return ctx;
}

// Three scores per fight:
//  dps      = average weapon damage multiplier + ability/Super boss damage, in "x your base weapon DPS"
//  adclear  = enemies killed per minute (weapons + everything your build adds)
//  survival = average damage reduction (healing counted as DR-equivalent), in %
export function scoresOf(s, duration) {
  const bossSecs = Object.values(s.bossDmg).reduce((a, b) => a + b, 0);
  const kills = Object.values(s.kills).reduce((a, b) => a + b, 0);
  return {
    dps: +((s.weaponMult + bossSecs) / duration).toFixed(3),
    adclear: +((kills * 60) / duration).toFixed(2),
    survival: +((100 * s.dr) / duration).toFixed(1),
    ...champScores(s, duration),
  };
}

export function runFight(build, scenKey, seed, PIECES) {
  const ctx = makeFight(build, scenKey, seed, PIECES);
  const steps = Math.round(ctx.scen.duration / ctx.dt);
  for (let i = 0; i < steps; i++) ctx.step();
  return ctx.stats;
}

export function simulate(build, scenKey, PIECES, runs = 40, seed0 = 1) {
  const scen = SCENARIOS[scenKey];
  const acc = { casts: { grenade: 0, melee: 0, class: 0, super: 0 }, kills: {}, gain: {}, uptime: {} };
  const score = {};
  for (let i = 0; i < runs; i++) {
    const s = runFight(build, scenKey, seed0 + i * 7919, PIECES);
    const sc = scoresOf(s, scen.duration); for (const k in sc) score[k] = (score[k] || 0) + sc[k];
    for (const k of BARS) acc.casts[k] += s.casts[k];
    for (const g of ['kills', 'gain', 'uptime']) for (const [k, v] of Object.entries(s[g])) acc[g][k] = (acc[g][k] || 0) + v;
  }
  const perMin = 60 / scen.duration;
  const per = (v) => +((v / runs) * perMin).toFixed(2);
  return {
    score: Object.fromEntries(Object.entries(score).map(([k, v]) => [k, +(v / runs).toFixed(3)])),
    castsPerMin: Object.fromEntries(BARS.map((k) => [k, per(acc.casts[k])])),
    killsPerMin: Object.fromEntries(Object.entries(acc.kills).map(([k, v]) => [k, per(v)])),
    uptimePct: Object.fromEntries(Object.entries(acc.uptime).map(([k, v]) => [k, Math.round((100 * v) / runs / scen.duration)])),
    energyBySource: Object.fromEntries(Object.entries(acc.gain).map(([k, v]) => [k, +(v / runs).toFixed(2)])),
  };
}
