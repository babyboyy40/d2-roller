// Cause-and-effect play loop.
// Takes what every piece does from the notes, as "trigger -> effect" (e.g. grenade kills make
// Ionic Traces), then chains them:
// Throw grenade -> Ionic Trace -> melee energy -> Melee -> Jolt -> ...
// Every step keeps the sentence it came from, so the app can show the proof on hover.

import { linksOf, noteFor, ruleNotes, IMPLIES } from './rules.js?v=1798609575';

// Plain names for the nodes the play loop can show
const NODES = [
  ['superEn', 'Super energy'], ['grenadeEn', 'Grenade energy'], ['meleeEn', 'Melee energy'], ['classEn', 'Class ability energy'], ['abilityEn', 'Ability energy'],
  ['meleeDmg', 'Melee damage'], ['grenadeDmg', 'Grenade damage'], ['weaponDmg', 'Weapon damage'], ['dmg.super', 'Super damage'], ['dmg.ability', 'Ability damage'], ['dmg.scorch', 'Scorch damage'],
  ['orb', 'Orb of Power'], ['armorCharge', 'Armor Charge'], ['restoration', 'Restoration'], ['cure', 'Cure'], ['heal', 'Healing'], ['overshield', 'Overshield'], ['woven', 'Woven Mail'], ['frostArmor', 'Frost Armor'],
  ['resist', 'Damage resistance'], ['reload', 'Reload'], ['handling', 'Handling'], ['explode', 'Explosion'], ['ammo', 'Ammo'], ['boost', 'A longer or stronger effect'],
  ['scorch', 'Scorch'], ['ignition', 'Ignition'], ['radiant', 'Radiant'], ['sunspot', 'Sunspot'], ['firesprite', 'Firesprite'],
  ['jolt', 'Jolt'], ['blind', 'Blind'], ['amplified', 'Amplified'], ['ionic', 'Ionic Trace'], ['bolt', 'Bolt Charge'],
  ['volatile', 'Volatile'], ['weaken', 'Weaken'], ['suppress', 'Suppress'], ['devour', 'Devour'], ['invis', 'Invisibility'], ['breach', 'Void Breach'],
  ['slow', 'Slow'], ['freeze', 'Freeze'], ['shatter', 'Shatter'], ['crystal', 'Stasis Crystal'], ['shard', 'Stasis Shard'],
  ['sever', 'Sever'], ['suspend', 'Suspend'], ['unravel', 'Unravel'], ['threadling', 'Threadling'], ['tangle', 'Tangle'], ['transcend', 'Transcendence'],
  ['stat.melee', 'Melee stat'], ['stat.grenade', 'Grenade stat'], ['stat.class', 'Class stat'], ['stat.super', 'Super stat'], ['stat.weapons', 'Weapons stat'], ['stat.health', 'Health stat'],
  ['grenade', 'Grenade'], ['finisher', 'Finisher'], ['melee', 'Melee'], ['airDodge', 'Air dodge'], ['classAb', 'Class ability'], ['super', 'Super'], ['weapon', 'Weapon kills'],
];
const LABEL = Object.fromEntries(NODES.map(([id, label]) => [id, label]));

// What each starting action is, in plain words, and which energy refills it.
export const STARTS = {
  grenade: { verb: 'Throw your grenade', refill: ['grenadeEn', 'abilityEn'] },
  melee: { verb: 'Hit your melee', refill: ['meleeEn', 'abilityEn'] },
  classAb: { verb: 'Use your class ability', refill: ['classEn', 'abilityEn'] },
  weapon: { verb: 'Get weapon kills', refill: [] },
  super: { verb: 'Cast your Super', refill: ['superEn'] },
  // Finishers cost no energy: their own action (Colin 2026-12-17), never folded into melee
  finisher: { verb: 'Finish a target', refill: [] },
};
// Spending: "consume your melee energy", "your melee energy is drained", "consume your Shackle Grenade".
const RES = { grenade: 'grenadeEn', melee: 'meleeEn', 'class ability': 'classEn', super: 'superEn' };
const SPEND_RES = [
  /\b(?:consum\w*|drain\w*|spend\w*|deplet\w*|expend\w*)\s+(?:all\s+(?:of\s+)?)?(?:your\s+)?(?:[a-z']+\s+){0,2}?(grenade|melee|class ability|super)(?:\s+ability)?(?:\s+energy)?/g,
  /\b(?:your\s+)?(grenade|melee|class ability|super)(?:\s+ability)?\s+energy\s+(?:is|are|gets?)\s+(?:drained|consumed|spent|depleted)/g,
];
const spendsIn = (sentence) => [...new Set(SPEND_RES.flatMap((re) => [...sentence.toLowerCase().matchAll(re)].map((m) => RES[m[1]])))];
const sentencesOf = (text) => String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z[])/).map((x) => x.trim()).filter((x) => x.length > 8);
// Ability text is split into blocks ("[Grenade] : Hold to charge your Slicewire Grenade..."). A block
// about an ability you don't have equipped doesn't apply (Colin 2026-12-17): drop it.
const nameRe = (n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i');
export function applicableText(text, abilities) {
  if (!abilities?.known?.length) return String(text || '');
  const blocks = String(text || '').split(/\n\s*\n|(?=\[[^\]\n]{1,30}\]\s*:)/);
  const keep = blocks.filter((b) => {
    const named = abilities.known.filter((n) => nameRe(n).test(b));
    return !named.length || named.some((n) => abilities.equipped.has(n));
  });
  return keep.join('\n\n');
}

const REFILL = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb', superEn: 'super' };
const ABILITIES = ['grenade', 'melee', 'classAb'];

// What the build can do once you press the things you can press. An edge counts when every part of
// its trigger has happened ("melee kills while amplified" needs both).
function reachOf(edges, el, start = []) {
  // Transcendence charges from Light and Dark damage, so Prismatic always gets there
  const reach = new Set([...Object.keys(STARTS), 'always', ...start, ...(el === 'prismatic' ? ['transcend'] : [])]);
  for (let grew = true; grew;) {
    grew = false;
    const go = (n) => { if (!reach.has(n)) { reach.add(n); grew = true; } };
    for (const e of edges) if (e.req.every((part) => part.some((n) => reach.has(n)))) go(e.to);
    for (const [en, act] of Object.entries(REFILL)) if (reach.has(en)) go(act);
    if (reach.has('abilityEn')) ABILITIES.forEach(go);
  }
  return reach;
}

// Links come from the notes (js/rules.js), the same ones the play loop card uses. Nothing here
// guesses from the game text any more (Colin 2026-12-27); a piece without a note links to nothing.
// pieces: [{ name, names?, kind, icon, text }]. names = extra notes that belong to the piece (class item spirits).
// ctx: the finished build { el, gren, mel, sup, superEl, weapons, names }. Without it (a piece scored
// on its own) anything not known yet counts as possible, and the keyword rules stay out.
export function buildEdges(pieces, superElement = null, abilities = null, ctx = null) {
  const c = ctx || { superEl: superElement, names: abilities?.equipped || null, known: abilities ? new Set(abilities.known) : null };
  const edges = [];
  const spends = [];
  const seen = new Set();
  const add = (l, p, kind) => {
    if (l.from === l.to) return;
    const k = `${l.from}>${l.to}>${p.name}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push({ from: l.from, to: l.to, req: l.req, piece: p.name, kind, icon: p.icon, sentence: l.line });
  };
  for (const p of pieces) {
    if (p.kind === 'Keyword') continue; // the rules below cover these
    for (const n of p.names || [p.name]) for (const l of linksOf(noteFor(n, p.text), c)) add(l, p, p.kind);
    for (const sen of sentencesOf(applicableText(p.text, abilities))) {
      for (const r of spendsIn(sen)) if (!spends.some((x) => x.piece === p.name && x.res === r)) spends.push({ piece: p.name, kind: p.kind, res: r, sentence: sen });
    }
  }
  edges.unfed = [];
  if (ctx) {
    const kw = (name) => pieces.find((p) => p.kind === 'Keyword' && p.name.toLowerCase() === name);
    for (const r of ruleNotes()) {
      const g = kw(r.kw);
      for (const l of linksOf(r, c)) add({ ...l, line: r.links[0].guess ? `${r.short} ${r.links[0].guess}` : g?.text || r.short }, { name: g?.name || r.name, icon: g?.icon || '' }, 'Keyword');
    }
    const NODE_OF = { ignite: 'ignition', orb: 'orb', charge: 'armorCharge' };
    for (const [from, tos] of Object.entries(IMPLIES)) for (const to of tos) {
      if (/[.]/.test(to) || (to === 'charge' && !edges.some((e) => e.from === 'armorCharge'))) continue;
      const f = NODE_OF[from] || from; const g = kw(from) || kw(to);
      add({ from: f, to: NODE_OF[to] || to, req: [[f]], line: g?.text || '' }, { name: g?.name || LABEL[f] || f, icon: g?.icon || '' }, 'Keyword');
    }
    // Drop what never happens in this build, and remember it
    const reach = reachOf(edges, c.el, c.start);
    const dead = edges.filter((e) => !e.req.every((part) => part.some((n) => reach.has(n))) || !reach.has(e.from));
    const live = edges.filter((e) => !dead.includes(e));
    edges.length = 0; edges.push(...live);
    edges.unfed = dead.filter((e) => e.kind !== 'Keyword' && !live.some((x) => x.piece === e.piece));
    edges.reach = reach;
  }
  edges.spends = spends;
  return edges;
}

// Walk outward from each action, keep the best chains.
export function buildChains(pieces, { maxDepth = 7, superElement = null, abilities = null, ctx = null } = {}) {
  const edges = buildEdges(pieces, superElement, abilities, ctx);
  // Energy refills its ability: that's how one action leads into the next.
  for (const [en, act] of Object.entries(REFILL)) {
    if (edges.some((e) => e.to === en)) edges.push({ from: en, to: act, piece: '', kind: 'refill', icon: '', sentence: '' });
  }
  const out = new Map();
  for (const e of edges) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e); }
  const chains = [];
  for (const [start, info] of Object.entries(STARTS)) {
    const best = [];
    const walk = (node, path, visited) => {
      const next = (out.get(node) || []).filter((e) => !visited.has(e.to));
      const loops = path.length && info.refill.includes(path[path.length - 1].to);
      if (path.length && (loops || !next.length || path.length >= maxDepth)) {
        const pieceCount = new Set(path.map((s) => s.piece).filter(Boolean)).size;
        best.push({ start, steps: path, loops, score: pieceCount * 2 + path.length + (loops ? 4 : 0) });
        if (loops || path.length >= maxDepth) return;
      }
      for (const e of next.slice(0, 6)) {
        visited.add(e.to);
        walk(e.to, [...path, e], visited);
        visited.delete(e.to);
      }
    };
    walk(start, [], new Set([start]));
    best.sort((a, b) => b.score - a.score);
    // Chains that walk the same nodes are one chain with several pieces per step.
    const bySig = new Map();
    for (const c of best) {
      if (c.steps.length < 2 && !c.loops) continue;
      const sig = c.steps.map((x) => x.to).join('>');
      if (!bySig.has(sig)) {
        bySig.set(sig, { ...c, steps: c.steps.map((x) => ({ from: x.from, to: x.to, via: [] })) });
      }
      const m = bySig.get(sig);
      c.steps.forEach((x, i) => {
        if (x.piece && !m.steps[i].via.some((v) => v.piece === x.piece)) m.steps[i].via.push({ piece: x.piece, kind: x.kind, icon: x.icon, sentence: x.sentence });
      });
      m.score = Math.max(m.score, c.score);
    }
    const merged = [...bySig.values()].map((c) => ({ ...c, score: c.score + c.steps.reduce((a, x) => a + Math.max(0, x.via.length - 1), 0) }))
      .sort((a, b) => (b.loops ? 1 : 0) - (a.loops ? 1 : 0) || b.score - a.score);
    // Loops first (up to 3 per start), then at most 1 open chain; skip prefixes of kept ones
    const kept = [];
    for (const c of merged) {
      const sig = c.steps.map((x) => x.to).join('>');
      if (kept.some((k) => k.steps.map((x) => x.to).join('>').startsWith(sig))) continue;
      // Same loop with a shortcut (skips a step of a kept one): not a separate loop
      const nodes = c.steps.map((x) => x.to);
      if (kept.some((k) => { const kn = k.steps.map((x) => x.to); return kn.length > nodes.length && nodes.every((x) => kn.includes(x)); })) continue;
      if (!c.loops && kept.some((k) => !k.loops)) continue;
      if (c.loops && kept.filter((k) => k.loops).length >= 3) continue;
      kept.push(c);
      if (kept.length >= 4) break;
    }
    chains.push(...kept);
  }
  chains.sort((a, b) => (b.loops ? 1 : 0) - (a.loops ? 1 : 0) || b.score - a.score);
  return chains.slice(0, 8).map((c) => ({ ...c, verb: STARTS[c.start].verb, label: LABEL[c.start] }));
}

export const nodeLabel = (id) => LABEL[id] || id;

// ---- Loop check: does everything in the build feed something? ----
// "unfed": a piece whose trigger never happens in this build (e.g. needs Suppress, nothing suppresses).
// "deadEnds": something the build makes that nothing uses (e.g. melee energy, but the melee sets nothing off).
const PAYOFF = new Set(['heal', 'restoration', 'cure', 'overshield', 'frostArmor', 'woven', 'weaponDmg', 'meleeDmg', 'grenadeDmg',
  'radiant', 'invis', 'superEn', 'ammo', 'armorCharge', 'amplified', 'transcend', 'resist', 'reload', 'handling', 'explode', 'boost']);
export function analyzeLoop(pieces, { superElement = null, abilities = null, ctx = {} } = {}) {
  const edges = buildEdges(pieces, superElement, abilities, ctx);
  const all = [...edges];
  for (const [en, act] of Object.entries(REFILL)) all.push({ from: en, to: act, piece: '', refill: true });
  for (const act of ABILITIES) all.push({ from: 'abilityEn', to: act, piece: '', refill: true });
  const out = new Map();
  for (const e of all) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e); }
  const reach = edges.reach;
  // pieces with effects whose triggers never come up
  const unfed = [...new Set(edges.unfed.map((e) => e.piece))].map((piece) => {
    const es = edges.unfed.filter((e) => e.piece === piece); const p = pieces.find((x) => x.name === piece);
    return { piece, kind: p?.kind, icon: p?.icon, needs: [...new Set(es.map((e) => e.from))], sentence: es[0].sentence };
  });
  // things you make that lead nowhere
  const actionLeads = (act) => (out.get(act) || []).some((e) => !e.refill);
  const deadEnds = [];
  for (const n of reach) {
    if (STARTS[n] || n === 'always' || PAYOFF.has(n) || /[.]/.test(n)) continue;
    if (REFILL[n]) { if (!actionLeads(REFILL[n])) deadEnds.push({ node: n, why: `your ${LABEL[REFILL[n]]} doesn't set anything else off` }); continue; }
    if (n === 'abilityEn') continue;
    if (!(out.get(n) || []).length) deadEnds.push({ node: n, why: 'nothing in the build uses it' });
  }
  const chains = buildChains(pieces, { superElement, abilities, ctx });
  const loops = chains.filter((c) => c.loops).length;
  const usefulReach = [...reach].filter((n) => !STARTS[n]).length;
  const score = loops * 5 + usefulReach * 0.6 - unfed.length * 3 - deadEnds.length * 1.5;
  return { score, loops, unfed, deadEnds, reach: [...reach], spends: edges.spends };
}


// ---- Build judge (Colin 2026-12-17): one real engine, the exotic must matter, conflicts cost.
const SURVIVE = new Set(['heal', 'restoration', 'cure', 'overshield', 'woven', 'frostArmor', 'devour', 'invis']);
const JOB_NODES = {
  adclear: ['jolt', 'volatile', 'ignition', 'scorch', 'unravel', 'threadling', 'shatter', 'sunspot', 'tangle', 'suspend', 'firesprite', 'freeze', 'blind'],
  survival: [...SURVIVE],
  dps: ['weaponDmg', 'radiant', 'weaken', 'superEn', 'amplified', 'meleeDmg', 'grenadeDmg', 'ammo'],
};
const EN_RES = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb' };
const verbPhrase = (n) => ({ grenade: 'throw your grenade', melee: 'hit your melee', classAb: 'use your class ability', super: 'cast your Super', weapon: 'get weapon kills', finisher: 'finish a target', airDodge: 'air dodge' })[n] || `use ${nodeLabel(n)}`;
// pieces as for buildChains; exoticName: the exotic armor piece's name; jobs: { dps, adclear, survival }
export function judgeBuild(pieces, { superElement = null, abilities = null, exoticName = '', jobs = null, chains = null, ctx = {} } = {}) {
  const edges = buildEdges(pieces, superElement, abilities, ctx);
  chains = chains || buildChains(pieces, { superElement, abilities, ctx });
  const real = (c) => new Set(c.steps.flatMap((st) => st.via.map((v) => v.piece)).filter((n) => { const p = pieces.find((x) => x.name === n); return p && p.kind !== 'Keyword'; }));
  // Engine: the loop with the most distinct real pieces (keyword glossaries don't count as pieces)
  const loops = chains.filter((c) => c.loops).map((c) => ({ c, pieces: real(c) })).sort((a, b) => b.pieces.size - a.pieces.size || b.c.steps.length - a.c.steps.length);
  const eng = loops[0] && loops[0].pieces.size >= 2 ? loops[0] : null;
  const engineNodes = eng ? new Set([eng.c.start, ...eng.c.steps.map((st) => st.to)]) : new Set();
  // What the build actually reaches when you play
  const reach = edges.reach;
  // Exotic role
  const exEdges = edges.filter((e) => e.piece === exoticName && reach.has(e.from));
  let exotic = { role: 'unused', edge: null };
  if (eng && [...eng.pieces].includes(exoticName)) exotic = { role: 'core', edge: eng.c.steps.find((st) => st.via.some((v) => v.piece === exoticName)) };
  else {
    const refills = [...engineNodes].some((n) => EN_RES[n]);
    const feeds = exEdges.find((e) => engineNodes.has(e.from) || engineNodes.has(e.to) || (e.to === 'abilityEn' && refills));
    const survives = exEdges.find((e) => SURVIVE.has(e.to) || JOB_NODES.dps.includes(e.to));
    if (feeds) exotic = { role: 'support', edge: feeds };
    else if (survives || exEdges.length) exotic = { role: 'weak', edge: survives || exEdges[0] };
  }
  // Conflicts: two pieces that want the same ability energy. A refill shrinks the cost, never erases it.
  const conflicts = [];
  for (const [en, act] of Object.entries(EN_RES)) {
    const spenders = (edges.spends || []).filter((x) => x.res === en).map((x) => x.piece);
    if (!spenders.length) continue;
    const wanters = [...new Set(edges.filter((e) => e.from === act && !spenders.includes(e.piece) && (pieces.find((p) => p.name === e.piece)?.kind || '') !== nodeLabel(act)).map((e) => e.piece))];
    if (!wanters.length && spenders.length < 2) continue;
    const refills = [...new Set(edges.filter((e) => e.to === en && e.from !== act).map((e) => e.piece))];
    conflicts.push({ res: en, spenders, wanters, refills, cost: (refills.length ? 1.5 : 3) * Math.max(1, spenders.length + wanters.length - 1) });
  }
  // Job fit from what the build reaches
  const J = jobs || { dps: 1, adclear: 1, survival: 1 };
  const jobFit = Object.entries(JOB_NODES).reduce((a, [j, ns]) => a + (J[j] || 0) * Math.min(3, ns.filter((n) => reach.has(n)).length), 0);
  const survive = [...SURVIVE].filter((n) => reach.has(n)).length;
  const engineQ = eng ? Math.min(10, eng.pieces.size * 2 + eng.c.steps.length * 0.5) : 0;
  const fails = [];
  if (!eng) fails.push('no real engine');
  if (exotic.role === 'unused') fails.push('exotic unused');
  const score = engineQ + jobFit * 0.8 + Math.min(survive, 3) * 1 + ({ core: 4, support: 2.5, weak: 0.5, unused: 0 })[exotic.role] - conflicts.reduce((a, c) => a + c.cost, 0);
  // One-sentence pitch, from the engine's own links only
  let pitch = null;
  if (eng) {
    // Group steps that come from the same piece; keyword glossaries aren't named as the source
    const isKw = (n) => pieces.find((x) => x.name === n)?.kind === 'Keyword';
    const groups = [];
    for (const st of eng.c.steps.filter((x) => x.via.length)) {
      const src = isKw(st.via[0].piece) ? '' : st.via[0].piece;
      const last = groups[groups.length - 1];
      if (last && last.src === src) last.labels.push(nodeLabel(st.to).toLowerCase()); else groups.push({ src, labels: [nodeLabel(st.to).toLowerCase()] });
    }
    const and = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    const steps = groups.map((g) => `${and(g.labels)}${g.src ? ` (${g.src})` : ''}`);
    const exPart = exotic.role === 'core' ? `${exoticName} is one of those links`
      : exotic.edge ? `${exoticName} adds ${nodeLabel(exotic.edge.to)} off ${nodeLabel(exotic.edge.from)}${exotic.role === 'weak' ? ', a side benefit the loop doesn\'t need' : ''}`
      : `${exoticName} doesn't touch it`;
    pitch = `You ${verbPhrase(eng.c.start)} for ${steps.join(', then ')}, which brings it back. ${exPart.charAt(0).toUpperCase() + exPart.slice(1)}.`;
  }
  return { score, fails, engine: eng ? { start: eng.c.start, steps: eng.c.steps, pieces: [...eng.pieces] } : null, exotic, conflicts, jobFit, survive, pitch };
}
