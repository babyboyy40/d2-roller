// The play loop card (Colin 2026-12-22): one core line plus up to five bullets.
// Everything it says comes from js/notes.js (what each piece does) and b.why (why the roller
// picked it). Nothing here reads perk sentences. Fix a wrong line by fixing its note.
import NOTES from './notes.js?v=1798609575';
import { noteFor, ruleNotes, follows, groupName, gunIs, gunTypes } from './rules.js?v=1798609575';
import { fullText } from './manifest.js?v=1798609575';
import { DAMAGE, standInExotic } from './profile.js?v=1798609575';

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const listOf = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const wordCount = (s) => s.trim().split(/\s+/).length;
// Mid-sentence case, but game terms keep their capital
const lowerFirst = (s) => (/^(Ionic|Stasis|Void|Arc|Solar|Strand|Threadling|Threaded|Frost|Bolt|Tangle|Devour|Super|Firesprites|Grapple)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const MAX = 20; // words in the core line

// ---------- Plain words for each trigger and effect tag used in the notes ----------
const ADJ = { slow: 'slowed', freeze: 'frozen', jolt: 'jolted', blind: 'blinded', scorch: 'scorched', volatile: 'volatile', weaken: 'weakened',
  suppress: 'suppressed', suspend: 'suspended', unravel: 'unraveled', sever: 'severed', poison: 'poisoned' };
const ING = { slow: 'Slowing', freeze: 'Freezing', jolt: 'Jolting', scorch: 'Scorching', suppress: 'Suppressing', suspend: 'Suspending' };
const SUBJ = {
  'use.grenade': 'Your {gren}', 'throw.grenade': 'Your {gren}', 'use.melee': 'Your {melee}', 'use.class': 'Your {class}', 'use.super': 'Your Super',
  finisher: 'Finishers', airdodge: 'Your air dodge', kill: 'Kills', 'kill.wep': 'Weapon kills', 'kill.grenade': 'Grenade kills', 'kill.melee': 'Melee kills',
  'kill.ability': 'Ability kills', 'kill.super': 'Super kills', 'kill.ignite': 'Ignition kills', 'hit.any': 'Hits', 'hit.grenade': 'Grenade hits',
  'hit.melee': 'Melee hits', 'hit.ability': 'Ability hits', hit: 'Getting hit', crit: 'Being nearly dead', surrounded: 'Being surrounded',
  sprint: 'Sprinting', slide: 'Sliding', precision: 'Headshots', crystal: 'Shattering a Stasis crystal', shatter: 'Shattering a frozen enemy',
  ignite: 'Ignitions', 'on.ignite': 'Ignitions', trace: 'Ionic Traces', shard: 'Stasis Shards', firesprite: 'Firesprites', breach: 'Void Breaches',
  orb: 'Orbs', tangle: 'Breaking a Tangle', threadling: 'Threadling hits', amplified: 'Being amplified', devour: 'Kills with Devour up',
  armor: 'Having Frost Armor', invis: 'Going invisible', overshield: 'Having an overshield', radiant: 'Being Radiant',
  restoration: 'Having Restoration', cure: 'Healing', heal: 'Healing', woven: 'Having Woven Mail', bolt: 'Bolt Charge', charge: 'Armor Charge', sunspot: 'Standing in a Sunspot',
};
export const EFFECT = {
  'en.grenade': 'refill your {gren}', 'en.melee': 'bring back your {melee}', 'en.class': 'bring back your {class}', 'en.super': 'charge your Super', 'en.all': 'refill your abilities',
  slow: 'slow enemies', freeze: 'freeze enemies', jolt: 'jolt enemies', blind: 'blind enemies', scorch: 'scorch enemies', ignite: 'ignite enemies',
  volatile: 'make enemies volatile', weaken: 'weaken enemies', suppress: 'suppress enemies', suspend: 'suspend enemies', unravel: 'unravel enemies', sever: 'sever enemies',
  poison: 'poison enemies', shatter: "shatter what's frozen", crystal: 'make Stasis crystals', shard: 'make Stasis Shards', trace: 'make Ionic Traces', firesprite: 'make Firesprites',
  breach: 'make Void Breaches', orb: 'make orbs', tangle: 'make a Tangle', threadling: 'make Threadlings', sunspot: 'make a Sunspot',
  armor: 'give you Frost Armor', amplified: 'amplify you', bolt: 'give you Bolt Charge', radiant: 'make you Radiant', restoration: 'give you Restoration', cure: 'heal you', heal: 'heal you',
  devour: 'give you Devour', invis: 'make you invisible', overshield: 'give you an overshield', woven: 'give you Woven Mail', charge: 'give you Armor Charge',
  volrounds: 'give your Void weapons Volatile Rounds', unrounds: 'give your Strand weapons Unraveling Rounds', wepdmg: 'make your weapons hit harder',
  'dmg.melee': 'make your melee hit harder', 'dmg.grenade': 'make your grenade hit harder', 'dmg.super': 'make your Super hit harder', 'dmg.ability': 'make your abilities hit harder',
  'dmg.scorch': 'make scorch hit harder', resist: 'make you harder to kill', reload: 'reload your weapons', handling: 'make your weapons quicker to use',
  explode: 'set off an explosion', ammo: 'give you ammo', regen: 'start your health coming back',
  'stat.melee': 'raise your Melee stat', 'stat.grenade': 'raise your Grenade stat', 'stat.class': 'raise your Class stat', 'stat.super': 'raise your Super stat',
  'stat.weapons': 'raise your Weapons stat', 'stat.health': 'raise your Health stat',
};
// What a trigger is missing, for "Doesn't fit"
const NEED = { crystal: 'a Stasis crystal', shard: 'Stasis Shards', trace: 'Ionic Traces', breach: 'Void Breaches', firesprite: 'Firesprites', tangle: 'a Tangle', orb: 'orbs', threadling: 'Threadlings',
  freeze: 'something frozen', armor: 'Frost Armor', invis: 'you to go invisible', overshield: 'an overshield', radiant: 'you to be Radiant', restoration: 'Restoration',
  woven: 'Woven Mail', amplified: 'you to be amplified', devour: 'Devour', bolt: 'Bolt Charge', charge: 'Armor Charge', sunspot: 'a Sunspot', airdodge: 'an air dodge',
  ignite: 'ignitions', 'on.ignite': 'ignitions', 'kill.ignite': 'ignitions', cure: 'something that heals', heal: 'something that heals', shatter: 'something to shatter', 'kill.grenade': 'grenade kills', 'hit.grenade': 'grenade damage' };

const conj = (v) => { const [a, ...r] = v.split(' '); return [/(s|sh|ch|x|z)$/.test(a) ? a + 'es' : /[^aeiou]y$/.test(a) ? a.slice(0, -1) + 'ies' : a + 's', ...r].join(' '); };
// "weaken enemies" + "suppress enemies" -> "weaken and suppress enemies"; "make orbs" + "make Firesprites" -> "make orbs and Firesprites"
function merge(a, b) {
  const x = a.split(' '); const y = b.split(' '); let p = 0; let s = 0;
  while (p < Math.min(x.length, y.length) - 1 && x[p] === y[p]) p++;
  while (s < Math.min(x.length, y.length) - p - 1 && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  if (!p && !s) return null;
  return [...x.slice(0, x.length - s), 'and', ...y.slice(p, y.length - s), ...x.slice(x.length - s)].join(' ');
}
const VERBS = 'refill bring charge slow freeze jolt blind scorch ignite make weaken suppress suspend unravel sever poison shatter give amplify heal reload set start raise boost'.split(' ');
// Every verb after an "and" needs the s too
const conjAll = (v) => v.split(' and ').map((part) => (VERBS.includes(part.split(' ')[0]) ? conj(part) : part)).join(' and ');
const isPlural = (s) => {
  if (/^your \S+ (on|near) /i.test(s)) return false;
  if (/^\w+ing\b|charging|teammates killing/i.test(s) && !/^(threadling|throwing|withering)\b/i.test(s)) return false;
  if (/\b(kills|hits|headshots|orbs|shots|seekers|finishers|spikes|shards|traces|breaches|pickups)\b/i.test(s)) return true;
  return /[^s'’]s$/.test(s);
};
export function subjectOf(when) {
  const w = when.split('|')[0].split('+').pop();
  if (SUBJ[w]) return SUBJ[w];
  if (ADJ[w]) return `Killing ${ADJ[w]} enemies`;
  let m = w.match(/^on\.(\w+)$/); if (m) return `${ING[m[1]] || cap(m[1])} enemies`;
  m = w.match(/^kill\.wep\.(\$?\w+)$/); if (m) return `${m[1] === '$grenade' ? '{El}' : m[1] === '$super' ? '{Sup}' : m[1] === '$sub' ? '{Sub}' : cap(m[1])} weapon kills`;
  m = w.match(/^(kill|hit)\.(arc|solar|void|stasis|strand)(ability)?$/); if (m) return `${cap(m[2])} ${m[3] ? 'ability ' : ''}${m[1]}s`;
  return '';
}
export function effectOf(gives, plural, can) {
  const vs = [...new Set(gives.map((g) => EFFECT[g]).filter(Boolean))].slice(0, 2);
  // Two ability refills read better as one: "bring back your grenade and melee"
  const en = gives.filter((g) => /^en\.(grenade|melee|class)$/.test(g)).slice(0, 2);
  const one = en.length === 2 ? 'bring back your ' + en.map((g) => ({ 'en.grenade': '{gren}', 'en.melee': '{melee}', 'en.class': '{class}' })[g]).join(' and ') : vs.length === 2 ? merge(vs[0], vs[1]) : vs[0] || '';
  const say = one || null;
  if (say) return can ? 'can ' + say : plural ? say : conjAll(say);
  return vs.map((v) => (can ? 'can ' + v : plural ? v : conj(v))).join(' and ');
}
// The plain sentence for one note link: "Killing jolted enemies makes Ionic Traces."
export function sentence(l) {
  if (l.core) return l.core;
  const s = l.s || subjectOf(l.when); const e = effectOf(l.gives, isPlural(s), l.can);
  return s && e ? `${s} ${/enem/.test(s) ? e.replace(/\benemies\b/, 'others') : e}` : '';
}

// ---------- Does the game text still say what the note quotes? ----------
const norm = (s) => String(s || '').replace(/\[[^\]]*\]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const quoteHolds = (q, text) => norm(text).includes(norm(q));

// ---------- The writer ----------
// roll: { exotic:{name,perks:[names]}, kit:[{name,kind}], weapons:[{name,el,ammo,type,exotic,perks:[names]}], sets:[{name,desc}],
//         mods:[names], statMods:{Melee:{n,pts}}, stats, el, superEl, text(name), why:{name:reason} }
export function writeCard(roll) {
  const missing = [];
  const noteOf = (name, kind) => {
    const known = noteFor(name, roll.text?.(name)); if (known) return known;
    if (kind === 'Jump') return { name, kind, links: [], short: 'Your jump. Nothing here cares which one.' };
    missing.push(name);
    const t = (roll.text?.(name) || '').replace(/\s+/g, ' ').trim();
    return { name, kind, links: [], raw: true, short: t.split(/(?<=[.!?])\s/)[0] || 'No note for this one yet.' };
  };
  const exNote = noteOf(roll.exotic.name, 'Exotic armor');
  // Exotic class items borrow their effects from two spirits, so those notes count as the exotic's own
  const exLinks = [exNote, ...(roll.exotic.perks || []).map((n) => noteFor(n, roll.text?.(n))).filter((n) => n && n !== exNote)];
  const ex = { ...exNote, stat: exNote.stat };
  const kit = roll.kit.map((k) => ({ ...noteOf(k.name, k.kind), kind: k.kind }));
  const ofKind = (k) => kit.find((p) => p.kind === k);
  const gren = ofKind('Grenade'); const mel = ofKind('Melee'); const cls = ofKind('Class ability'); const sup = ofKind('Super');
  const superEl = roll.superEl || sup?.el || roll.el;
  const names = new Set([roll.exotic.name, ...roll.kit.map((k) => k.name)]);

  // ---- needs: does this build have what the link asks for?
  const needMiss = (l) => {
    for (const [k, alts] of Object.entries(l.needs || {})) {
      if (k === 'has') { for (const g of alts) if (!g.some((n) => names.has(n))) return g[0]; }
      else if (k === 'super') { if (!alts.includes(superEl)) return `a ${cap(alts[0])} Super`; }
      else if (k === 'grenade') { if (!alts.includes(gren?.el)) return `a ${cap(alts[0])} grenade`; }
      else if (k === 'melee') { if (!alts.includes(mel?.el)) return `a ${cap(alts[0])} melee`; }
      else if (k === 'wep') { if (!roll.weapons.some((w) => gunIs(w, alts))) return `a ${listOf(alts).replace(' and ', ' or ')}`; }
      else if (k === 'wepel') { if (!roll.weapons.some((w) => alts.includes(w.el))) return `a ${cap(alts[0])} weapon`; }
      else if (k === 'ammoel') { if (!roll.weapons.some((w) => alts.includes(w.el) && w.ammo > 1)) return `a ${cap(alts[0])} Special or Heavy`; }
    }
    return null;
  };
  // ---- a grenade that turns into something else (Bleak Watcher, Getaway Artist)
  const convNote = [exNote, ...kit].find((p) => p.conv && p.links.some((l) => !needMiss(l)));
  const slots = {
    El: cap(gren?.el || 'matching'), Sup: cap(superEl || 'matching'), Sub: cap(roll.el === 'prismatic' ? superEl || '' : roll.el || ''),
    grenade: (gren?.name || 'your grenade').replace(/^(?!Shatter|Healing|Solar|Threadling|Fusion|Swarm|Storm|Pulse|Scatter|Spike|Suppressor)(.*) Grenade$/, '$1'), gren: convNote ? convNote.conv : gren?.noun || 'grenade', melee: mel?.noun || 'melee', class: cls?.noun || 'class ability',
  };
  const fill = (s, x = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => ({ ...slots, ...x })[k] ?? '');
  const resolve = (t) => t.replace('$grenade', gren?.el || 'none').replace('$super', superEl || 'none').replace('$sub', roll.el === 'prismatic' ? superEl || 'none' : roll.el);

  // ---- every link in the build
  const pieces = [
    ...exLinks.map((p) => ({ p, role: 'exotic' })), ...kit.map((p) => ({ p, role: 'kit' })),
    ...roll.weapons.flatMap((w) => w.perks.map((n) => ({ p: noteFor(n, roll.text?.(n)), w, role: 'weapon' }))).filter((x) => x.p),
    ...[...new Set(roll.mods)].map((n) => ({ p: noteOf(n, 'Armor mod'), role: 'mod' })),
    ...(roll.setPerks || []).map((n) => ({ p: noteFor(n), role: 'set' })).filter((x) => x.p),
  ];
  // What the keywords do on their own: shards give melee energy, frozen enemies make shards...
  const covered = (l) => pieces.some(({ p, role }) => role === 'kit' && p.links.some((x) => l.when.split('|').some((a) => x.when === a) && l.gives.every((g) => x.gives.includes(g))));
  for (const p of ruleNotes()) if ((!p.links[0].sub || p.links[0].sub.includes(roll.el)) && !covered(p.links[0])) pieces.push({ p, role: 'rule' });
  const links = pieces.flatMap(({ p, w, role }) => p.links.map((l) => ({ l, p, w, role, when: resolve(l.when) })))
    .filter((x) => !(x.p === cls && exLinks.some((e) => e.replaces === 'Class ability' && e.links.some((l) => !needMiss(l)))));

  // ---- what one thing leads to
  const abilityTags = (note, k) => {
    const t = [`use.${k}`, `hit.${k}`, 'hit.ability'];
    const solid = !(k === 'grenade' && (note?.nodmg || note?.unsure || convNote));
    if (k === 'grenade') { if (note?.nodmg || convNote) t.splice(1, 2); if (!convNote) t.push('throw.grenade'); }
    if (solid && k !== 'class') { t.push(`kill.${k}`, 'kill.ability'); if (note?.el) t.push(`kill.${note.el}`, `kill.${note.el}ability`, `hit.${note.el}ability`); }
    return k === 'class' ? ['use.class'] : t;
  };
  const leadsTo = (g) => {
    const out = new Set([g]);
    if (g === 'en.grenade' || g === 'en.all') abilityTags(gren, 'grenade').forEach((t) => out.add(t));
    if (g === 'en.melee' || g === 'en.all') abilityTags(mel, 'melee').forEach((t) => out.add(t));
    if (g === 'en.class' || g === 'en.all') out.add('use.class');
    if (g === 'en.super') out.add('use.super');
    follows(g).forEach((t) => out.add(t));
    if (g === 'volrounds' && roll.weapons.some((w) => w.el === 'void')) out.add('volatile').add('on.volatile');
    if (g === 'unrounds' && roll.weapons.some((w) => w.el === 'strand')) out.add('unravel').add('on.unravel');
    return out;
  };
  // ---- 1. what actually happens in this build
  const have = new Set(['always', 'finisher', 'sprint', 'slide', 'hit', 'crit', 'surrounded', 'precision', 'hit.any', 'kill', 'kill.wep', 'kill.super', 'use.super', 'use.class', 'on.finisher', 'shieldbreak']);
  if (roll.el === 'prismatic') have.add('transcend');
  abilityTags(gren, 'grenade').forEach((t) => gren && have.add(t)); abilityTags(mel, 'melee').forEach((t) => mel && have.add(t));
  if (sup?.el) have.add(`kill.${sup.el}`).add(`kill.${sup.el}ability`);
  for (const w of roll.weapons) { have.add(`kill.wep.${w.el}`).add(`kill.${w.el}`); if (w.ammo === 1) have.add('kill.wep.primary'); }
  if (['arc', 'solar', 'void'].some((e) => have.has('kill.' + e))) have.add('kill.light');
  if (['stasis', 'strand'].some((e) => have.has('kill.' + e))) have.add('kill.dark');
  if (['Icarus Dash', 'Weavewalk', 'Astrocyte Verse', 'Praxic Vestment'].some((n) => names.has(n))) have.add('airdodge');
  const orParts = (when) => when.split('+').map((x) => x.split('|'));
  const met = (when, set) => orParts(when).every((alts) => alts.some((a) => set.has(a)));
  for (let i = 0; i < 10; i++) for (const x of links) if (!x.live && met(x.when, have) && !needMiss(x.l)) { x.live = true; x.l.gives.forEach((g) => leadsTo(g).forEach((t) => have.add(t))); }
  const exl = links.filter((x) => x.role === 'exotic'); const exLive = exl.filter((x) => x.live); const drives = exLive.filter((x) => !x.l.minor && x.when !== 'always');
  const told = drives.filter((x) => sentence(x.l)); // the ones that make a sentence
  if (roll.statOnly) return drives.length ? ex.stat || null : null;
  const live = links.filter((x) => x.live && !x.l.minor && ['kit', 'exotic', 'weapon', 'rule'].includes(x.role));
  const setsOff = (x, y) => { const s = new Set(x.l.gives.flatMap((g) => [...leadsTo(g)])); return orParts(y.when).some((alts) => alts.some((a) => s.has(a))); };
  const useOf = (when) => ['class', 'grenade', 'melee', 'super'].find((k) => orParts(when).flat().some((a) => new RegExp(`^(use|throw|hit|kill)\\.${k}$`).test(a)));

  // ---- 2. the core line
  const say1 = (x) => fill(sentence(x.l), { weapon: x.w?.name });
  const PICKUP = /^(trace|breach|firesprite|shard|tangle|bolt)$/;
  const joinLoop = (path) => {
    const first = path[0]; const back = useOf(first.when);
    const parts = path.map((x, i) => {
      const adj = ADJ[orParts(x.when).flat().find((a) => ADJ[a] && have.has(a) && path[i - 1]?.l.gives.some((g) => leadsTo(g).has(a)))] || null;
      if (i && i === path.length - 1 && back && /^use\./.test(first.when) && x.l.gives.includes('en.' + back) && adj && !path.slice(1, i).some((y) => useOf(y.when))) return `Kill what's ${adj} and it comes back`;
      if (i && adj && !x.l.s) return fill(`Killing ${adj} enemies ${effectOf(x.l.gives, false, x.l.can)}`);
      return say1(x);
    });
    // "Killing frozen enemies makes Stasis Shards, which bring back your melee."
    const out = [];
    parts.forEach((t, i) => {
      const x = path[i]; const cut = t.replace(/\.$/, '');
      if (i && x.role === 'rule' && PICKUP.test(x.when) && out.length) out[out.length - 1] += `, which ${fill(effectOf(x.l.gives, true, x.l.can))}`;
      else out.push(cut);
    });
    return out.map((t) => t + '.').join(' ');
  };
  const paths = [];
  const walk = (path) => {
    const last = path[path.length - 1];
    if (setsOff(last, path[0]) && path.length > 1) { paths.push(path); return; }
    if (path.length >= 4) return;
    for (const y of live) if (!path.includes(y) && y.role !== 'exotic' && !path.some((z) => z.p === y.p) && setsOff(last, y) && sentence(y.l)) walk([...path, y]);
  };
  const cost = (path, text) => wordCount(text) + 6 * path.length + path.reduce((a, x) => a + (x.role === 'weapon' ? 8 : 0) + (x.l.can ? 6 : 0) + (x.l.guess ? 6 : 0) + (/hit$|crit|surrounded/.test(x.when) ? 5 : 0), 0);
  const best = (cands) => cands.filter((c) => c.text && wordCount(c.text) <= MAX).sort((a, b) => cost(a.path, a.text) - cost(b.path, b.text))[0] || null;
  for (const m of told) walk([m]);
  let pick = best(paths.map((path) => ({ path, text: joinLoop(path), type: 'loop' })));
  const selfLoop = drives.find((x) => setsOff(x, x));
  const play = ex.play ? fill(ex.play) : '';
  if (!pick && selfLoop) pick = best([{ path: [selfLoop], text: play || `${say1(selfLoop)}.`, type: 'self' }]);
  // Something else in the build hands the exotic's trigger back
  if (!pick) pick = best(told.flatMap((m) => live.filter((y) => y.role !== 'exotic' && y.p !== m.p && !/^(crit|surrounded|use\.super)/.test(y.when) && setsOff(y, m) && sentence(y.l) && y.l.gives.some((g) => /^en\.|^[a-z]+$/.test(g)))
    .map((y) => ({ path: [m, y], text: `${say1(m)}. ${say1(y)}.`, type: 'fed' }))));
  // The exotic runs on weapon kills: what makes the next kill easier?
  if (!pick || (pick.type !== 'loop' && pick.type !== 'self')) {
    const soft = best(told.filter((m) => /kill\.wep|^kill$|precision/.test(m.when)).flatMap((m) => live.filter((y) => y.role === 'kit' && setsOff(m, y) && y.l.gives.some((g) => ADJ[g]))
      .map((y) => ({ path: [m, y], text: `${say1(m)}. ${say1(y)}, so the next kills are easy.`, type: 'soft' }))));
    if (soft) pick = soft;
  }
  // No loop through the exotic. Is there one without it?
  let other = null;
  if (!pick) {
    const verdict = exLive.length ? `${ex.name} is only a bonus here.` : `${ex.name} does nothing here.`;
    const pairs = [];
    const kl = live.filter((x) => x.role === 'kit' && sentence(x.l) && !['hit', 'crit', 'sprint', 'always'].includes(x.when));
    for (const x of kl) {
      if (setsOff(x, x) && x.l.gives.some((g) => /^en\./.test(g))) pairs.push({ path: [x], text: `${say1(x)}. ${verdict}`, type: 'other' });
      for (const y of kl) if (x !== y && x.p !== y.p && setsOff(x, y) && setsOff(y, x)) pairs.push({ path: [x, y], text: `${say1(x)}, and ${lowerFirst(say1(y))}. ${verdict}`, type: 'other' });
    }
    other = best(pairs);
    // Longer ones that go through a keyword: freeze, then shards, then melee energy
    if (!other) {
      const found = [];
      const go = (path) => {
        const last = path[path.length - 1];
        if (path.length > 1 && setsOff(last, path[0]) && last.l.gives.some((g) => /^en\./.test(g))) { found.push(path); return; }
        if (path.length >= 4) return;
        for (const y of live) if ((y.role === 'kit' || y.role === 'rule') && !path.some((z) => z.p === y.p) && setsOff(last, y) && sentence(y.l)) go([...path, y]);
      };
      for (const x of kl) if (/^(use|throw|hit|kill)\.(grenade|melee|class)/.test(x.when)) go([x]);
      other = best(found.flatMap((path) => { const t = joinLoop(path); return [{ path, text: `${t} ${verdict}`, type: 'other' }]; })) || best(found.map((path) => ({ path, text: joinLoop(path), type: 'other' })));
    }
  }
  const NOLOOP = 'No loop here.';
  let core; let L = [];
  if (pick) { core = pick.text; L = pick.path; }
  else if (other) { core = other.text; L = other.path; }
  else if (exLive.length) {
    const p = play || (drives[0] && sentence(drives[0].l) ? `${say1(drives[0])}.` : `${fill(exLive[0].l.line, { weapon: '' })}`);
    core = wordCount(`${p} ${NOLOOP}`) <= MAX ? `${p} ${NOLOOP}` : p; L = drives.slice(0, 1);
  } else core = `No loop here, and ${ex.name} does nothing. Shoot, and use your abilities whenever they're up.`;
  const type = pick?.type || (other ? 'other' : 'none');

  // ---- sources and flags
  const stale = [];
  const src = (x) => {
    const live = roll.text?.(x.p.name) || '';
    const q = [x.l.q, ...(x.l.alt || [])].find((t) => quoteHolds(t, live)) || x.l.q;
    const holds = !q || !live || quoteHolds(q, live);
    if (!holds) stale.push(x.p.name);
    return { name: x.w ? `${x.p.name} (${x.w.name})` : x.p.name, key: x.p.name, kind: x.p.kind, q, stale: !holds };
  };
  const used = new Set();
  const line = (x) => {
    used.add(x.p.name); if (x.w) used.add(x.w.name);
    return { t: fill(x.l.line, { weapon: x.w?.name || '' }), src: [src(x)], guess: x.l.guess || null };
  };
  const KWQ = { slow: ['Slow', 'After accumulating enough Slow stacks, the target is frozen.'] };
  const coreSrc = L.map(src);
  let coreGuess = null;
  if (type === 'soft') coreGuess = '“So the next kills are easy” is a guess. No perk text says it.';
  else if (L.some((x) => x.l.guess)) coreGuess = L.find((x) => x.l.guess).l.guess;
  if (L.some((x) => x.l.gives.includes('slow')) && /freez|frozen/.test(core)) coreSrc.push({ name: 'Slow', key: 'kw:slow', kind: 'Keyword', q: KWQ.slow[1] });

  // ---- icon row: the loop, left to right
  const short = (x) => {
    const w = orParts(x.when).flat().find((a) => have.has(a)) || x.when;
    if (ADJ[w]) return cap(ADJ[w]) + ' kill';
    let m = w.match(/^kill\.(wep\.)?(arc|solar|void|stasis|strand|kinetic)/); if (m) return `${cap(m[2])} kill`;
    m = w.match(/^(use|throw|hit|kill)\.(grenade|melee|class|super)$/);
    if (m) { const n = m[2] === 'class' ? slots.class : m[2] === 'grenade' ? slots.gren : m[2] === 'melee' ? slots.melee : 'Super'; return cap(n) + (m[1] === 'kill' ? ' kill' : m[1] === 'hit' ? ' hit' : ''); }
    return ({ 'kill.wep': 'Weapon kill', kill: 'Kill', precision: 'Headshot', orb: 'Orb', trace: 'Ionic Trace', shard: 'Stasis Shard', breach: 'Void Breach', firesprite: 'Firesprite', tangle: 'Tangle', armor: 'Frost Armor', woven: 'Woven Mail', invis: 'Invisible', finisher: 'Finisher' })[w] || cap(w.split('.').pop());
  };
  const got = (g) => ({ 'en.grenade': `${cap(slots.gren)} back`, 'en.melee': `${cap(slots.melee)} back`, 'en.class': `${cap(slots.class)} back`, 'en.super': 'Super energy', 'en.all': 'Abilities back' })[g] || null;
  let icons = null;
  if (pick) {
    const m = L[0]; const trig = m.when.match(/^kill\.wep\.(\w+)/); const tw = trig && roll.weapons.find((w) => w.el === trig[1]);
    if (type === 'soft') {
      const y = L[1];
      const end = [y.l.gives.includes('slow') ? 'kw:slow' : y.p.name, y.l.gives.includes('slow') ? 'Frozen' : cap(ADJ[y.l.gives.find((g) => ADJ[g])])];
      icons = !tw ? [[ex.name, short(m)], y.l.gives.includes('slow') ? [y.p.name, short(y)] : end, ...(y.l.gives.includes('slow') ? [end] : [])] : [[tw.name, short(m)], [ex.name, m.l.gives.map((g) => got(g)?.replace(/ back$/, ' energy').replace(/^Turret/, 'Grenade')).find(Boolean) || short(y)], ...(y.l.gives.includes('slow') ? [[y.p.name, short(y)]] : []), end];
    } else {
      icons = L.map((x) => [x.w ? x.w.name : x.p.name, short(x)]);
      if (icons.length === 1) { const g = m.l.gives.map(got).find(Boolean); const own = { 'en.grenade': gren, 'en.melee': mel, 'en.class': cls, 'en.super': sup }[m.l.gives.find(got)]; if (g && own) icons.push([own.name, g]); else icons = null; }
      if (type === 'fed') icons = [[L[1].p.name, short(L[1])], [m.p.name, short(m)]];
    }
  }

  // ---- 3. bullets
  const why = (ns) => [...new Set(ns)].map((n) => [n, roll.why?.[n]]).filter((x) => x[1]);
  const bullets = [];
  const needText = (x) => {
    const miss = needMiss(x.l); if (miss) return miss;
    for (const alts of orParts(x.when)) if (!alts.some((a) => have.has(a))) {
      const group = groupName(alts); if (group) return group;
      const one = (a) => {
        const m = a.match(/^kill\.wep\.(\w+)$/) || a.match(/^kill\.(arc|solar|void|stasis|strand)$/);
        if (m) return m[1] === 'primary' ? 'a Primary weapon' : `${/^a/.test(m[1]) ? 'an' : 'a'} ${cap(m[1])} weapon`;
        const k = a.replace('on.', ''); if (ADJ[k]) return `${ADJ[k]} enemies`;
        const ab = a.match(/^(kill|hit)\.(\w+)ability$/); if (ab) return `${cap(ab[2])} abilities`;
        return NEED[a] || NEED[k] || a;
      };
      // Any one of these would do, so name them all
      const ws = [...new Set(alts.map(one))];
      const tail = ws.length > 1 && ws.map((w) => w.split(' ').pop()).every((w, _, all) => w === all[0]) ? ' ' + ws[0].split(' ').pop() : '';
      const short = tail ? ws.map((w, i) => (i ? w.replace(/^an? /, '') : w).slice(0, -tail.length || undefined).trim()) : ws;
      return (short.length > 1 ? `${short.slice(0, -1).join(', ')} or ${short[short.length - 1]}` : short[0]) + tail;
    }
    return 'something this build lacks';
  };
  const an = (s) => s.replace(/^a (?=[AEIO])/, 'an ');
  const spirits = exLinks.slice(1).map((n) => n.name);
  if (exLive.length) bullets.push({ h: 'Exotic armor', n: ex.name, lines: exLive.slice(0, 4).map(line), why: why([ex.name]) });
  else if (exl.length) bullets.push({ h: 'Exotic armor', n: ex.name, bad: true, lines: [{ t: `Does nothing here. It needs ${an(needText(exl[0]))}, and this build doesn't have that.`, src: exl.slice(0, 2).map(src), guess: null }], why: why([ex.name]) });
  else bullets.push({ h: 'Exotic armor', n: ex.name, lines: [{ t: fill(exNote.short), src: [{ name: ex.name, key: ex.name, kind: 'Exotic armor', q: '', full: true }], guess: null }], why: why([ex.name]) });
  used.add(ex.name); spirits.forEach((n) => used.add(n));

  // What the loop wants back, and what it makes along the way
  const wants = new Set(); const made = new Set();
  for (const x of L) { const k = useOf(x.when); if (k && k !== 'super') wants.add('en.' + k); x.l.gives.forEach((g) => { leadsTo(g).forEach((t) => made.add(t)); if (/^en\./.test(g) && g !== 'en.super' && g !== 'en.all') wants.add(g); }); }
  if (type !== 'other' && ['Grenade', 'Melee', 'Class'].includes(ex.stat) && (exLive.length)) wants.add('en.' + ex.stat.toLowerCase());
  exLive.forEach((x) => x.l.gives.forEach((g) => leadsTo(g).forEach((t) => made.add(t))));

  // Keywords / abilities: loop pieces first, then whatever feeds the loop
  const kl = []; const push = (x) => { if (!kl.includes(x) && x.role !== 'exotic') kl.push(x); };
  L.filter((x) => x.role === 'kit').forEach(push);
  const kitLive = links.filter((x) => x.live && x.role === 'kit' && x.p.kind !== 'Super');
  for (const x of kitLive) if (x.l.gives.some((g) => wants.has(g) || (g === 'en.all' && wants.size))) push(x);
  for (const x of kitLive) if (!kl.includes(x) && kl.length < 6 && orParts(x.when).flat().some((a) => made.has(a) && !/^(use|throw|hit|kill)\./.test(a))) push(x);
  // A line that starts from something only a gun makes needs that gun's line first
  const shown = kl.slice(0, 5); const pre = [];
  for (const x of shown) for (const alts of orParts(x.when)) {
    const a = alts.find((t) => have.has(t)); if (!a || /^(use|throw|hit|kill)/.test(a) || a === 'hit' || made.has(a)) continue;
    const maker = links.find((y) => y.live && y.role === 'weapon' && y.l.gives.some((g) => leadsTo(g).has(a)));
    if (maker && !links.some((y) => y.live && y.role === 'kit' && y !== x && y.l.gives.some((g) => leadsTo(g).has(a))) && !pre.includes(maker)) pre.push(maker);
  }
  const kwLines = []; let slowSaid = false;
  const slowLine = () => { if (!slowSaid && have.has('slow')) { slowSaid = true; kwLines.push({ t: 'Enough Slow freezes.', src: [{ name: 'Slow', key: 'kw:slow', kind: 'Keyword', q: KWQ.slow[1] }], guess: null }); } };
  for (const x of shown) { if (kwLines.length >= 6) break; const p = pre.find((y) => y.l.gives.some((g) => orParts(x.when).flat().some((a) => leadsTo(g).has(a)))); if (p && !used.has(p.p.name)) kwLines.push(line(p)); kwLines.push(line(x)); if (x.l.gives.includes('slow')) slowLine(); }
  const KN = { slow: 'Slow', freeze: 'Freeze', armor: 'Frost Armor', shard: 'Stasis Shards', shatter: 'Shatter', crystal: 'Stasis crystals', jolt: 'Jolt', blind: 'Blind', amplified: 'Amplified', trace: 'Ionic Traces', bolt: 'Bolt Charge',
    scorch: 'Scorch', ignite: 'Ignite', radiant: 'Radiant', restoration: 'Restoration', cure: 'Cure', sunspot: 'Sunspots', firesprite: 'Firesprites', volatile: 'Volatile', weaken: 'Weaken', suppress: 'Suppress', devour: 'Devour', invis: 'Invisible',
    overshield: 'Overshield', breach: 'Void Breaches', unravel: 'Unravel', suspend: 'Suspend', sever: 'Sever', woven: 'Woven Mail', threadling: 'Threadlings', tangle: 'Tangles' };
  const kwNames = new Set();
  for (const x of [...L, ...shown]) { for (const t of [...orParts(x.when).flat().filter((a) => have.has(a)), ...x.l.gives]) { const k = KN[t.replace('on.', '')]; if (k) kwNames.add(k); if (t === 'slow' && x.l.gives.includes('slow')) kwNames.add('Freeze'); } }
  if (kwLines.length) bullets.push({ h: kwNames.size ? 'Keywords' : 'Abilities', n: [...kwNames].slice(0, 4).join(', '), lines: kwLines, why: why(shown.map((x) => x.p.name)) });

  // Weapons
  const fit = [];
  const trig = [...drives, ...L.filter((x) => x.role === 'kit'), ...kitLive.filter((x) => shown.includes(x) || x.l.gives.some((g) => wants.has(g)))];
  const elTrig = trig.map((x) => ({ x, el: orParts(x.when).flat().map((a) => a.match(/^kill\.(?:wep\.)?(arc|solar|void|stasis|strand|kinetic)$/)?.[1]).find(Boolean), type: x.l.needs?.wep })).filter((t) => t.el || t.type);
  const exTrig = elTrig.find((t) => t.x.role === 'exotic');
  const wl = []; const wn = [];
  const fits = (w, t) => (t.type ? gunIs(w, t.type) : w.el === t.el);
  const seenTrig = new Set();
  for (const t of elTrig) {
    const good = roll.weapons.filter((w) => fits(w, t)); const k = t.x.p.name + t.x.when; if (!good.length || seenTrig.has(k) || wl.length > 1) continue; seenTrig.add(k);
    const many = good.length > 1; const what = t.type ? good[0].type : cap(t.el); const ns = good.map((w) => w.name);
    wl.push({ t: t.type ? `${listOf(ns)} ${many ? 'are both' : 'is'} what ${t.x.p.name} works with.` : `${listOf(ns)} ${many ? 'are' : 'is'} ${what}, so ${many ? 'their' : 'its'} kills ${fill(effectOf(t.x.l.gives, true, t.x.l.can)) || `count for ${t.x.p.name}`}.`, src: [src(t.x)], guess: null });
    good.forEach((w) => { used.add(w.name); if (!wn.includes(w.name)) wn.push(w.name); });
  }
  const anyKill = trig.find((x) => /^(kill\.wep|kill|precision)$/.test(x.when) && !x.l.needs?.wep);
  if (anyKill && !exTrig) { wl.unshift({ t: `Any gun works for ${anyKill.p.name}. It just wants ${anyKill.when === 'precision' ? 'headshots' : 'kills'}.`, src: [src(anyKill)], guess: null }); roll.weapons.forEach((w) => { used.add(w.name); if (!wn.includes(w.name)) wn.push(w.name); }); }
  const useful = new Set([...L, ...drives, ...shown].flatMap((x) => orParts(x.when).flat()).filter((t) => !/^(use|kill|hit|throw)\b/.test(t)));
  for (const x of links.filter((y) => y.live && y.role === 'weapon' && !y.l.minor)) {
    if (wl.length >= 4) break; if (exTrig && !exTrig.type && x.w.el !== exTrig.el) continue;
    if (kwLines.some((k) => k.src[0].key === x.p.name && k.src[0].name.includes(x.w.name))) { if (!wn.includes(x.w.name)) wn.push(x.w.name); continue; }
    if (!x.l.gives.some((g) => wants.has(g) || (g === 'en.all' && wants.size) || [...leadsTo(g)].some((t) => useful.has(t)))) continue;
    wl.push(line(x)); if (!wn.includes(x.w.name)) wn.push(x.w.name);
  }
  const wantsGuns = elTrig.length || anyKill;
  if (wantsGuns && roll.weapons.length && !roll.weapons.some((w) => w.ammo === 1)) {
    const g = roll.weapons.filter((w) => used.has(w.name) && wn.includes(w.name)); const by = (n) => g.filter((w) => w.ammo === n).map((w) => w.name);
    if (g.length) wl.push({ t: `No Primary weapon. ${[[2, 'Special'], [3, 'Heavy']].filter(([n]) => by(n).length).map(([n, l]) => `${listOf(by(n))} ${by(n).length > 1 ? 'use' : 'uses'} ${l}`).join(' and ')}, so this stalls when ammo runs dry.`, src: g.map((w) => ({ name: w.name, key: 'w:' + w.name, kind: 'Ammo type', q: `${w.ammo === 2 ? 'Special' : 'Heavy'} ammo` })), guess: null });
  }
  if (wl.length) bullets.push({ h: 'Weapons', n: listOf(wn), lines: wl, why: why(wn) });

  // Mods
  const mainStats = pick || (exLive.length && type === 'none') ? (ex.stat && ex.stat !== 'Weapons' ? [ex.stat] : [...wants].map((g) => cap(g.slice(3)))) : [...wants].map((g) => cap(g.slice(3)));
  const modLinks = links.filter((x) => x.live && x.role === 'mod');
  const orbMade = links.some((x) => x.live && x.l.gives.includes('orb')); const orbUsed = modLinks.some((x) => /^(orb|charge)$/.test(x.when)) || live.some((x) => x.when === 'orb');
  const chargeUsed = modLinks.some((x) => /(^|\+)charge$/.test(x.when));
  const goodMods = modLinks.filter((x) => (x.l.gives.includes('orb') && orbUsed && !/finisher/.test(x.when)) || (/^(orb|charge)$/.test(x.when) && orbMade) || (x.l.gives.includes('charge') && chargeUsed) || (x.l.gives.some((g) => wants.has(g) || (g === 'en.all' && wants.size)) && !/finisher/.test(x.when)));
  // What feeds the loop, then what makes orbs, then what orbs do
  const rank = (x) => (x.l.gives.some((g) => wants.has(g) || (g === 'en.all' && wants.size)) ? 0 : x.l.gives.includes('orb') ? 1 : 2);
  goodMods.sort((a, b) => rank(a) - rank(b));
  // Elemental Charge takes any elemental pickup, so say which one this build makes, and what makes it
  const PICK = { shard: 'Stasis Shards', trace: 'Ionic Traces', breach: 'Void Breaches', firesprite: 'Firesprites', tangle: 'Tangles' };
  const pickLine = (x) => {
    const got = orParts(x.when).flat().filter((t) => PICK[t] && have.has(t)); const l = line(x);
    if (!got.length || !/^Elemental pickups/.test(l.t)) return l;
    const makers = got.map((t) => links.filter((y) => y.live && y.role !== 'mod' && y.l.gives.includes(t)).sort((a, b) => Number(a.role === 'weapon') - Number(b.role === 'weapon'))[0]).filter(Boolean);
    const m = makers[0]; const kb = bullets.find((b) => b.h === 'Keywords' || b.h === 'Abilities');
    if (m && !bullets.some((b) => b.lines.some((y) => y.src[0]?.key === m.p.name && PICK[got[0]] && y.t.includes(PICK[got[0]].replace(/s$/, ''))))) {
      const row = line(m); const nm = PICK[got[0]];
      if (kb && kb.lines.length < 7) { kb.lines.push(row); if (!kb.n.includes(nm)) kb.n = kb.n ? `${kb.n}, ${nm}` : nm; }
      else if (!kb) bullets.splice(1, 0, { h: 'Keywords', n: nm, lines: [row], why: why([m.p.name]) });
    }
    return { ...l, t: l.t.replace(/^Elemental pickups/, listOf(got.slice(0, 2).map((t) => PICK[t]))) };
  };
  const ml = goodMods.slice(0, 4).map(pickLine); const mn = goodMods.slice(0, 4).map((x) => x.p.name);
  const NUM = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']; const badStats = [];
  for (const [st, m] of Object.entries(roll.statMods || {})) {
    const nm = `${st} Mod`; used.add(nm); const cnt = `${NUM[m.n] || m.n} ${st} Mod${m.n > 1 ? 's' : ''}`;
    const s = [{ name: nm, key: nm, kind: 'Armor mod', q: `+${m.pts} ${st}${m.n > 1 ? ' in total' : ''}` }]; const v = Math.round(roll.stats?.[st] || 0);
    const what = { Class: slots.class, Melee: slots.melee, Grenade: slots.gren, Super: 'Super' }[st];
    if (mainStats.includes(st)) { ml.unshift({ t: `${cnt} for +${m.pts} ${st}${what ? `, so your ${what} comes back faster` : ''}.`, src: s, guess: what ? 'The mod only says the number. Faster cooldowns is how the stat works, not mod text.' : null }); mn.unshift(nm); }
    else if (!mainStats.length) { ml.push({ t: `${cnt} for +${m.pts} ${st}.`, src: s, guess: null }); mn.push(nm); }
    else badStats.push({ t: type === 'other' ? `${cnt}. This loop runs on ${listOf(mainStats)}. ${st} is ${v}.` : `${cnt}. ${mainStats[0] === ex.stat && drives.length ? ex.name : 'This build'} runs on ${mainStats[0]}, which is ${Math.round(roll.stats?.[mainStats[0]] || 0)}. ${st} is ${v}.`, src: s, why: roll.why?.[nm] });
  }
  // Guns the loop doesn't use directly can still feed the mods: orbs for a Siphon, pickups for Elemental Charge, a Surge
  const modUses = new Set([...modLinks, ...live].filter((x) => x.role !== 'weapon').flatMap((x) => orParts(x.when).flat()).filter((t) => !/^(use|kill|hit|throw)\b|^(always|crit|precision)$/.test(t)));
  const helps = new Map(); const extra = [];
  const help = (x, w) => { if (!helps.has(x)) helps.set(x, []); helps.get(x).push(w); };
  for (const w of roll.weapons.filter((g) => !used.has(g.name))) {
    const hasEl = (x) => orParts(x.when).flat().includes(`kill.wep.${w.el}`) || x.l.needs?.wepel?.includes(w.el);
    const siphon = orbUsed && modLinks.find((x) => x.l.gives.includes('orb') && hasEl(x));
    const own = links.find((x) => x.live && x.w === w && x.l.gives.some((g) => [...leadsTo(g)].some((t) => modUses.has(t))));
    const surge = modLinks.find((x) => x.l.gives.includes('wepdmg') && hasEl(x));
    if (siphon) help(siphon, w); else if (own) extra.push([w, line(own)]); else if (surge) help(surge, w);
  }
  for (const [x, ws] of helps) {
    const many = ws.length > 1; const orb = x.l.gives.includes('orb');
    extra.push([ws, { t: `${listOf(ws.map((w) => w.name))} ${orb ? `${many ? 'make' : 'makes'} orbs with fast kills` : `${many ? 'hit' : 'hits'} harder while you hold Armor Charge`} (${x.p.name}).`, src: [src(x)], guess: null }]);
  }
  if (extra.length) {
    const names2 = extra.flatMap(([w]) => [w].flat().map((g) => g.name)); names2.forEach((n) => used.add(n));
    const at = bullets.find((b) => b.h === 'Weapons'); const all2 = [...new Set([...wn, ...names2])];
    if (at) { at.n = listOf(all2); at.lines.push(...extra.map((e) => e[1])); at.why = why(all2); }
    else bullets.push({ h: 'Weapons', n: listOf(all2), lines: extra.map((e) => e[1]), why: why(all2) });
  }
  if (ml.length) bullets.push({ h: 'Mods', n: mn.join(', '), lines: ml, why: why(mn) });

  // Doesn't fit
  const loose = roll.weapons.filter((w) => !used.has(w.name)); const off = [];
  for (const w of loose) {
    used.add(w.name);
    if (exTrig) fit.push({ t: exTrig.type ? `${w.name} isn't a ${listOf(exTrig.type).replace(' and ', ' or ')}, so ${ex.name} ignores it.` : `${w.name} is ${cap(w.el)}, so it never triggers ${ex.name}.`, src: [src(exTrig.x)], why: roll.why?.[w.name] });
    else off.push(w);
  }
  // An always-on exotic has nothing to feed, so that is not a complaint about the guns
  const canFeed = pick || other || exl.some((x) => x.when !== 'always');
  if (off.length && !canFeed) off.forEach((w) => used.delete(w.name));
  else if (off.length) fit.push({ t: `${listOf(off.map((w) => w.name))} ${off.length > 1 ? "don't" : "doesn't"} feed ${pick || other ? 'the loop' : ex.name}.`, src: [], guess: 'No quote to show. The notes for these perks have nothing that ties in.', why: off.map((w) => roll.why?.[w.name] && (off.length > 1 ? `${w.name}: ${roll.why[w.name]}` : roll.why[w.name])).filter(Boolean).join('. ') });
  const repl = exLinks.find((e) => e.replaces === 'Class ability' && e.links.some((l) => !needMiss(l)));
  if (repl && cls) { fit.push({ t: `${cls.name} never comes out. ${repl.name} replaces it.`, src: [src(links.find((x) => x.p === repl))], why: roll.why?.[cls.name] }); used.add(cls.name); }
  const unsure = []; const needy = new Map();
  for (const { p, role } of pieces) {
    if (role === 'weapon' || role === 'exotic' || role === 'rule' || used.has(p.name) || !p.links.length) continue;
    if (convNote && p === gren) continue; // it never gets thrown
    const ls = links.filter((x) => x.p === p); if (!ls.length || ls.some((x) => x.live)) continue;
    used.add(p.name);
    if (/^kill\.(grenade|ability)$/.test(ls[0].when) && (convNote || gren?.unsure)) { unsure.push(ls[0]); continue; }
    const need = an(needText(ls[0])); needy.set(need, [...(needy.get(need) || []), ls[0]]);
  }
  for (const [need, xs] of needy) {
    const many = xs.length > 1; const rs = [...new Set(xs.map((x) => roll.why?.[x.p.name]).filter(Boolean))];
    fit.push({ t: `${listOf(xs.map((x) => x.p.name))} ${many ? 'need' : 'needs'} ${need}, and nothing here gives ${many ? 'them' : 'it'} that.`, src: xs.map(src),
      why: rs.length > 1 ? xs.map((x) => roll.why?.[x.p.name] && `${x.p.name}: ${roll.why[x.p.name]}`).filter(Boolean).join('. ') : rs[0] });
  }
  fit.push(...badStats);
  if (unsure.length) fit.push({ t: `Not sure: ${listOf(unsure.map((x) => x.p.name))} ${unsure.length > 1 ? 'need' : 'needs'} grenade kills, and no text says if ${convNote ? convNote.conv : gren.unsure} kills count.`, src: unsure.map(src), guess: null, why: [...new Set(unsure.map((x) => roll.why?.[x.p.name]).filter(Boolean))].join('. ') });
  if (fit.length) bullets.push({ h: "Doesn't fit", n: '', fit: true, lines: fit, why: [] });

  // Everything else, one line each. Nothing goes missing.
  if (convNote && gren && used.has(convNote.name)) used.add(gren.name); // that line already names it
  const count = {}; roll.mods.forEach((n) => { count[n] = (count[n] || 0) + 1; });
  const all = [{ name: roll.exotic.name }, ...roll.kit, ...roll.weapons, ...(roll.sets || []), ...Object.keys(roll.statMods || {}).map((s) => ({ name: `${s} Mod` })), ...Object.keys(count).map((n) => ({ name: n }))];
  const rest = all.filter((p) => !used.has(p.name)).map((p) => {
    if (p.desc != null) return { n: p.name, key: p.name, t: noteFor(p.name)?.short || p.desc, kind: 'Set bonus' };
    if (p.type && p.el) { // a gun nothing leans on: say what it does by itself
      const own = links.find((x) => x.live && x.w === p); const kind = `${cap(p.el)} ${p.type}`;
      return { n: p.name, key: own?.p.name, t: own ? fill(own.l.line, { weapon: p.name }) : `${kind}. Nothing here leans on its perks.`, kind, raw: false };
    }
    const n = noteOf(p.name, p.kind);
    return { n: p.name + (count[p.name] > 1 ? ` x${count[p.name]}` : ''), key: p.name, t: fill(n.short, { weapon: p.name }), kind: n.kind, raw: Boolean(n.raw) };
  });
  return { core, words: wordCount(core), type, coreSrc, coreGuess, icons, bullets, rest, total: all.length, placed: all.length - rest.length, missing: [...new Set(missing)], stale: [...new Set(stale)], path: L.map((x) => x.p.name) };
}

// Which stat the exotic runs on, or null if it has none or nothing in the kit sets it off.
// Asked before guns are picked, so it assumes any gun is possible and that something makes orbs.
const ANY_GUN = [...['arc', 'solar', 'void', 'stasis', 'strand', 'kinetic'].flatMap((el) => [1, 2, 3].map((ammo) => ({ name: '', el, ammo, type: '', perks: [] }))),
  ...[...new Set(Object.values(NOTES).flatMap((n) => n.links.flatMap((l) => l.needs?.wep || [])))].map((type) => ({ name: '', el: 'kinetic', ammo: 1, type, perks: [] }))];
export const exoticStat = (exotic, kit, el) => writeCard({ exotic, kit, el, weapons: ANY_GUN, mods: ['Harmonic Siphon'], statOnly: true });

// ---------- Build object -> writer input ----------
const KIND = { supers: 'Super', grenades: 'Grenade', melee: 'Melee', class_abilities: 'Class ability', movement: 'Jump' };
export function rollFrom(b, inv, manifest) {
  const item = (id) => inv.items.find((x) => x.id === id);
  const texts = new Map(); const icons = new Map();
  const know = (name, hash, icon) => { if (!name) return; const t = fullText(manifest, hash); texts.set(name, `${texts.get(name) || ''} ${t}`); if (icon || manifest.items[hash]?.icon) icons.set(name, icon || manifest.items[hash].icon); };
  const plugs = (it, re) => (it?.sockets || []).filter((s) => s.enabled !== false).map((s) => manifest.items[s.plug]).filter((d) => d?.name && (re.test(d.pc || '') || /^Spirit of/.test(d.name)) && !/^empty/i.test(d.name));
  const ex = item(b.exoticId) || (b.blank?.exotic ? standInExotic(b.exoticName, inv.characters.find((c) => c.id === b.charId)?.classType, manifest) : undefined);
  const exPerks = plugs(ex, /intrinsics$/);
  know(b.exoticName, ex?.hash, ex?.def.icon);
  for (const d of exPerks) { know(b.exoticName, d.hash, ex?.def.icon); know(d.name, d.hash); }
  const sc = b.subclass || {};
  const kit = [...(sc.abilities || []).map((a) => ({ name: a.name, hash: a.hash, kind: KIND[a.kind] || 'Ability' })), ...(sc.aspects || []).map((a) => ({ name: a.name, hash: a.hash, kind: 'Aspect' })), ...(sc.fragments || []).map((a) => ({ name: a.name, hash: a.hash, kind: 'Fragment' }))];
  kit.forEach((k) => know(k.name, k.hash));
  const weapons = ['kinetic', 'energy', 'power'].map((k) => item(b.weapons?.[k])).filter(Boolean).map((w) => {
    const ps = plugs(w, w.exotic ? /^(intrinsics|frames|traits)$/ : /^(frames|traits)$/);
    ps.forEach((d) => know(d.name, d.hash)); icons.set(w.name, w.def.icon);
    return { name: w.name, el: DAMAGE[w.damage] || 'kinetic', ammo: w.def.ammo, type: w.def.typeName, types: gunTypes(w, manifest), exotic: w.exotic, perks: [...new Set(ps.map((d) => d.name))] };
  });
  // Posted guns you don't own (Solid Builds): the loop is about the creator's build, so they count
  for (const g of Object.values(b.blank?.weapons || {})) if (g.ammo) { icons.set(g.name, g.icon); weapons.push({ name: g.name, el: DAMAGE[g.damage] || 'kinetic', ammo: g.ammo, type: g.typeName, types: [g.typeName], exotic: g.exotic, perks: [] }); }
  const mods = []; const statMods = {};
  for (const m of Object.values(b.armorMods || {}).flat()) {
    const st = m.name.match(/^(?:Minor )?(Weapons|Health|Class|Grenade|Super|Melee) Mod$/)?.[1];
    if (st) { const x = (statMods[st] ||= { n: 0, pts: 0 }); x.n++; x.pts += manifest.items[m.hash]?.stats?.[st] ?? (/^Minor/.test(m.name) ? 5 : 10); icons.set(`${st} Mod`, m.icon); } else { mods.push(m.name); know(m.name, m.hash, m.icon); }
  }
  for (const m of Object.values(b.blank?.armor || {}).flat()) { mods.push(m.name); know(m.name, m.hash, m.icon); }
  const sets = (b.sets || []).map((s) => ({ name: `${s.name} ${s.pieces}pc`, desc: s.perks.filter((p) => p.active).map((p) => p.desc).join(' ') || 'No bonus active.', why: b.why?.[s.name] }));
  sets.forEach((s, i) => icons.set(s.name, b.sets[i].icon));
  const setPerks = (b.sets || []).flatMap((s) => s.perks.filter((p) => p.active).map((p) => { const n = `${s.name} ${p.count}pc`; texts.set(n, p.desc); icons.set(n, s.icon); return n; }));
  for (const r of ruleNotes()) { const k = manifest.keywords?.[r.kw]; if (k) { texts.set(r.name, k.desc); icons.set(r.name, k.icon); } }
  if (manifest.keywords?.slow?.icon) icons.set('kw:slow', manifest.keywords.slow.icon);
  return { exotic: { name: b.exoticName, perks: exPerks.map((d) => d.name) }, kit, weapons, sets, setPerks, mods, statMods, stats: b.statTotals, el: sc.element || b.element, why: b.why, text: (n) => texts.get(n) || '', icon: (k) => icons.get(k) || icons.get(k.replace(/^w:/, '')) || '' };
}
