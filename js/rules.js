// The one rulebook. What every piece does lives in js/notes.js; what the keywords do on their
// own (no aspect or fragment needed) lives here. The play loop card and the build picker both
// read from this file, so they can't disagree about what a perk does.
import NOTES from './notes.js?v=1798609528';

const norm = (s) => String(s || '').replace(/\[[^\]]*\]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const flat = (n) => n.replace(/ (?:mod|\([^)]*\))$/, '');

// The note for a piece. Some pieces read differently on Prismatic, so the live text picks the version.
export function noteFor(name, text = '') {
  const n = NOTES[name] || NOTES[flat(String(name || ''))];
  if (!n?.forms || !text) return n || null;
  const t = norm(text);
  const f = n.forms.find((x) => t.includes(norm(x.if)));
  return f ? { ...n, links: f.links, short: f.short || n.short } : n;
}

// ---------- What the keywords do by themselves ----------
// `kw` is the game glossary entry that says it. Shards are the exception: Clarity's testing says
// every Stasis subclass makes them, and no game text does, so those lines carry a guess tag.
const CLARITY = 'From Clarity\'s testing. The game\'s own text never says it.';
export const BASE_RULES = [
  { name: 'Making Stasis Shards', kw: 'stasis shard', when: 'slow|freeze|shatter', gives: ['shard'], sub: ['stasis'], s: 'Killing slowed or frozen enemies', line: 'Killing slowed or frozen enemies makes Stasis Shards.', guess: CLARITY },
  { name: 'Stasis Shards', kw: 'stasis shard', when: 'shard', gives: ['en.melee'], line: 'Stasis Shards bring back your {melee}.' },
  { name: 'Making Tangles', kw: 'tangle', when: 'suspend|unravel|sever', gives: ['tangle'], line: 'Killing suspended, unraveled or severed enemies makes a Tangle.' },
  { name: 'Ionic Traces', kw: 'ionic trace', when: 'trace', gives: ['en.all'], line: 'Ionic Traces refill your abilities.' },
  { name: 'Firesprites', kw: 'firesprite', when: 'firesprite', gives: ['en.grenade'], line: 'Firesprites refill your {gren}.' },
  { name: 'Void Breaches', kw: 'void breach', when: 'breach', gives: ['en.class'], line: 'Void Breaches bring back your {class}.' },
  { name: 'Bolt Charge', kw: 'bolt charge', when: 'bolt', gives: ['en.melee'], line: 'Bolt Charge brings back your {melee}.' },
  { name: 'Devour', kw: 'devour', when: 'devour', gives: ['heal', 'en.grenade'], line: 'Kills with Devour up heal you and refill your {gren}.' },
];
// Things that are the same event: a frozen enemy shatters when you keep hitting it.
export const IMPLIES = {
  // Blind enemies are disoriented (the game's own Blind text). Sprinting while amplified is Speed Booster.
  blind: ['blur'], amplified: ['speedboost'],
  slow: ['freeze'], freeze: ['shatter'], crystal: ['freeze', 'shatter'], scorch: ['ignite', 'kill.ignite'], ignite: ['kill.ignite'],
  orb: ['charge'], cure: ['heal'], restoration: ['heal'],
};
// Every tag that follows from getting `g`, itself included
export function follows(g) {
  const out = new Set([g]);
  for (const x of out) for (const y of IMPLIES[x] || []) out.add(y);
  for (const x of [...out]) if (!/[.]/.test(x)) out.add('on.' + x);
  return out;
}

// ---------- Any-of lists, in words ----------
const PICKUPS = ['trace', 'breach', 'firesprite', 'shard', 'tangle'];
const BUFFS = ['amplified', 'bolt', 'radiant', 'restoration', 'cure', 'devour', 'overshield', 'woven', 'armor', 'invis'];
const DEBUFFS = ['jolt', 'blind', 'scorch', 'volatile', 'weaken', 'suppress', 'slow', 'freeze', 'sever', 'suspend', 'unravel'];
export function groupName(alts) {
  if (PICKUPS.every((x) => alts.includes(x))) return alts.includes('orb') ? 'orbs or any elemental pickup' : 'any elemental pickup';
  if (alts.length > 4 && alts.every((x) => BUFFS.includes(x))) return 'an elemental buff';
  if (alts.length > 4 && alts.every((x) => DEBUFFS.includes(x))) return 'enemies with an elemental debuff';
  return null;
}

// Heat weapons and micro-missile weapons are not weapon types, their frame says so
export function gunTypes(item, manifest) {
  const frames = item.sockets.map((s) => manifest.items[s.plug]).filter((d) => /^(intrinsics|frames)$/.test(d?.pc || '')).map((d) => d.name);
  return [item.def.typeName, ...(frames.some((n) => /heat weapon/i.test(n)) ? ['Heat weapon'] : []), ...(frames.some((n) => /micro-missile/i.test(n)) ? ['micro-missile weapon'] : [])];
}
export const gunIs = (w, alts) => (w.types || [w.type]).some((t) => alts.includes(t));

// ---------- Notes -> the picker's graph ----------
// loop.js walks from node to node. This turns a note's tags into those nodes.
const NODE = { trace: 'ionic', armor: 'frostArmor', ignite: 'ignition', charge: 'armorCharge', airdodge: 'airDodge', wepdmg: 'weaponDmg',
  'dmg.melee': 'meleeDmg', 'dmg.grenade': 'grenadeDmg', 'en.grenade': 'grenadeEn', 'en.melee': 'meleeEn', 'en.class': 'classEn', 'en.super': 'superEn', 'en.all': 'abilityEn',
  volrounds: 'volatile', unrounds: 'unravel', regen: 'heal', 'kill.ignite': 'ignition' };
const LIGHT = ['arc', 'solar', 'void']; const DARK = ['stasis', 'strand'];
const FREE = /^(always|hit|crit|surrounded|sprint|slide|shieldbreak)$/;

// ctx: { names:Set(lowercase equipped names)|null, gren, mel, sup (elements), superEl, el, weapons:[{el,type,ammo}]|null }
// Anything ctx doesn't know yet counts as possible (guns are picked after the kit).
function fromNodes(tag, ctx) {
  const t = tag.replace('$grenade', ctx.gren || '*').replace('$super', ctx.superEl || '*').replace('$sub', ctx.el === 'prismatic' ? ctx.superEl || '*' : ctx.el || '*');
  if (FREE.test(t)) return ['always'];
  const el = (list) => (have) => !have || list.includes('*') || list.includes(have);
  const guns = (list) => (!ctx.weapons || list.includes('*') || ctx.weapons.some((w) => list.includes(w.el)) ? ['weapon'] : []);
  const abil = (list) => [['grenade', ctx.grenKills === false ? 'none' : ctx.gren], ['melee', ctx.mel], ['super', ctx.sup]].filter(([, e]) => el(list)(e)).map(([n]) => n);
  let m;
  if (ctx.grenThrown === false && t === 'throw.grenade') return []; // Bleak Watcher: a turret, no crystals
  if (ctx.grenKills === false && t === 'kill.grenade') return [];
  if (ctx.grenHits === false && t === 'hit.grenade') return [];
  if (t === 'kill') return ['weapon', 'grenade', 'melee', 'super'];
  if (/^(precision|hit\.any|kill\.wep)$/.test(t)) return ['weapon'];
  if (t === 'kill.wep.primary') return !ctx.weapons || ctx.weapons.some((w) => w.ammo === 1) ? ['weapon'] : [];
  if (/^(kill|hit)\.ability$/.test(t)) return ctx[t[0] === 'k' ? 'grenKills' : 'grenHits'] === false ? ['melee', 'super'] : ['grenade', 'melee', 'super'];
  if ((m = t.match(/^kill\.wep\.(.+)$/))) return guns([m[1]]);
  if ((m = t.match(/^(?:use|throw|hit|kill)\.(grenade|melee|class|super)$/))) return [m[1] === 'class' ? 'classAb' : m[1]];
  if ((m = t.match(/^(?:kill|hit)\.(arc|solar|void|stasis|strand)ability$/))) return abil([m[1]]);
  if ((m = t.match(/^kill\.(arc|solar|void|stasis|strand|light|dark)$/))) { const els = m[1] === 'light' ? LIGHT : m[1] === 'dark' ? DARK : [m[1]]; return [...guns(els), ...abil(els)]; }
  const b = NODE[t] || t.replace(/^on\./, '');
  return [NODE[b] || b];
}
const needsOk = (needs, ctx) => Object.entries(needs || {}).every(([k, alts]) => {
  if (k === 'has') return !ctx.names || alts.every((g) => g.some((n) => ctx.names.has(n.toLowerCase())) || (ctx.known && !g.some((n) => ctx.known.has(n.toLowerCase()))));
  if (k === 'super') return !ctx.superEl || alts.includes(ctx.superEl);
  if (k === 'grenade') return !ctx.gren || alts.includes(ctx.gren);
  if (k === 'melee') return !ctx.mel || alts.includes(ctx.mel);
  if (k === 'wep') return !ctx.weapons || ctx.weapons.some((w) => gunIs(w, alts));
  if (k === 'wepel') return !ctx.weapons || ctx.weapons.some((w) => alts.includes(w.el));
  if (k === 'ammoel') return !ctx.weapons || ctx.weapons.some((w) => alts.includes(w.el) && w.ammo > 1);
  return true;
});
const toNode = (g) => NODE[g] || g;

// Every "this makes that" in one note: [{ from, to, req, line }]. req = what must all be true (each part any-of).
export function linksOf(note, ctx = {}) {
  const out = [];
  for (const l of note?.links || []) {
    if (l.sub && ctx.el && !l.sub.includes(ctx.el)) continue;
    if (!needsOk(l.needs, ctx)) continue;
    const req = l.when.split('+').map((part) => [...new Set(part.split('|').flatMap((a) => fromNodes(a, ctx)))]);
    if (req.some((p) => !p.length)) continue;
    const real = req.filter((p) => !(p.length === 1 && p[0] === 'always'));
    const froms = [...new Set((real.length ? real : req).flat())];
    const ROUNDS = { volrounds: 'void', unrounds: 'strand' }; // these only load guns of their element
    const gives = l.gives.filter((g) => !ROUNDS[g] || !ctx.weapons || ctx.weapons.some((w) => w.el === ROUNDS[g]));
    for (const from of froms) for (const g of gives) out.push({ from, to: toNode(g), req, line: l.q || l.line, can: Boolean(l.can), minor: Boolean(l.minor) });
  }
  return out;
}
// The keyword rules as notes, minus any the build's own pieces already cover
export const ruleNotes = () => BASE_RULES.map((r) => ({ name: r.name, kind: 'Keyword', rule: true, kw: r.kw, short: r.line, links: [r] }));
