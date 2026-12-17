// Cause-and-effect play loop.
// Reads the real description text of every piece in the build, splits each sentence into
// "trigger -> effect" (e.g. "Grenade final blows create Ionic Traces"), then chains them:
// Throw grenade -> Ionic Trace -> melee energy -> Melee -> Jolt -> ...
// Every step keeps the sentence it came from, so the app can show the proof on hover.

// Node vocabulary. Order matters: energy/resource terms are matched first and cut out of
// the text so "grenade energy" doesn't also count as "grenade".
const NODES = [
  ['superEn', 'Super energy', /super (?:energy|regeneration|recharge)/],
  ['grenadeEn', 'Grenade energy', /grenade (?:ability )?(?:energy|regeneration|recharge)/],
  ['meleeEn', 'Melee energy', /melee (?:ability )?(?:energy|regeneration|recharge)|(?:recharges?|refunds?) (?:your )?melee/],
  ['classEn', 'Class ability energy', /class ability (?:energy|regeneration|recharge)/],
  ['meleeDmg', 'Melee damage', /melee damage/],
  ['grenadeDmg', 'Grenade damage', /grenade damage/],
  ['weaponDmg', 'Weapon damage', /weapon damage|damage (?:bonus )?(?:to|for) (?:your )?weapons/],
  ['abilityEn', 'Ability energy', /ability energy|abilities? (?:recharge|regenerat)/],
  ['heavy', 'Heavy ammo', /heavy ammo/],
  ['orb', 'Orb of Power', /orbs? of (?:power|light)/],
  ['armorCharge', 'Armor Charge', /armor charge/],
  ['restoration', 'Restoration', /restoration/],
  ['cure', 'Cure', /\bcure[ds]?\b/],
  ['heal', 'Healing', /\bheal(?:s|ing|ed)?\b|health/],
  ['overshield', 'Overshield', /overshield/],
  ['woven', 'Woven Mail', /woven mail/],
  ['frostArmor', 'Frost Armor', /frost armor/],
  ['scorch', 'Scorch', /scorch/],
  ['ignition', 'Ignition', /ignit/],
  ['radiant', 'Radiant', /radiant/],
  ['sunspot', 'Sunspot', /sunspot/],
  ['firesprite', 'Firesprite', /firesprite/],
  ['jolt', 'Jolt', /jolt/],
  ['blind', 'Blind', /blind/],
  ['amplified', 'Amplified', /amplified/],
  ['ionic', 'Ionic Trace', /ionic trace/],
  ['bolt', 'Bolt Charge', /bolt charge/],
  ['volatile', 'Volatile', /volatile/],
  ['weaken', 'Weaken', /weaken/],
  ['suppress', 'Suppress', /suppress/],
  ['devour', 'Devour', /devour/],
  ['invis', 'Invisibility', /invisib/],
  ['breach', 'Void Breach', /void breach/],
  ['slow', 'Slow', /\bslow(?:s|ed)?\b/],
  ['freeze', 'Freeze', /freez|frozen/],
  ['shatter', 'Shatter', /shatter/],
  ['crystal', 'Stasis Crystal', /stasis crystal|crystals?\b/],
  ['shard', 'Stasis Shard', /stasis shard/],
  ['sever', 'Sever', /sever/],
  ['suspend', 'Suspend', /suspend/],
  ['unravel', 'Unravel', /unravel/],
  ['threadling', 'Threadling', /threadling/],
  ['tangle', 'Tangle', /tangle/],
  ['transcend', 'Transcendence', /transcend/],
  ['trance', "Weaver's Trance", /weaver's trance/],
  ['weave', 'The weave', /\bthe weave\b/],
  ['grenade', 'Grenade', /\bgrenades?\b/],
  ['finisher', 'Finisher', /finisher/],
  ['melee', 'Melee', /\bmelee\b/],
  // Air dodge (Weavewalk) is its own action, not the class ability
  ['airDodge', 'Air dodge', /air dodge|dodge while airborne|airborne dodge/],
  ['classAb', 'Class ability', /class abilit(?:y|ies)|\brift\b|barricade|\bdodge\b/],
  ['super', 'Super', /\bsuper\b/],
  ['weapon', 'Weapon kills', /weapon (?:final blows?|kills?|damage)|precision (?:final blows?|hits?|kills?)/],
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
const KIND_START = { Grenade: 'grenade', Melee: 'melee', 'Class ability': 'classAb', Super: 'super' };

const SPLIT = /\b(enters?|entering|creating|granting|generating|gaining|causing|applying|creates?|grants?|gives?|applies|apply|causes?|becomes?|become|spawns?|releases?|emits?|leaves?|returns?|regain|regains|recharges?|refunds?|restores?|makes?|inflicts?|triggers?|fires?|unleash(?:es)?|generates?|reduces?|increases?|extends?|refreshes?|increase|boosts?|improves?)\b/;

function nodesIn(text) {
  let t = ` ${text.toLowerCase()} `;
  const found = [];
  for (const [id, , re] of NODES) {
    const g = new RegExp(re.source, 'g');
    if (g.test(t)) {
      found.push(id);
      t = t.replace(new RegExp(re.source, 'g'), ' ');
    }
  }
  return found;
}

// Same as nodesIn but in the order they appear in the sentence.
function nodesOrdered(text) {
  const t = ` ${text.toLowerCase()} `;
  const hits = [];
  let masked = t;
  for (const [id, , re] of NODES) {
    const g = new RegExp(re.source, 'g');
    let m;
    let first = -1;
    while ((m = g.exec(masked))) { if (first === -1) first = m.index; }
    if (first !== -1) {
      hits.push([first, id]);
      masked = masked.replace(new RegExp(re.source, 'g'), (x) => ' '.repeat(x.length));
    }
  }
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
}

function sentencesOf(text) {
  return String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z[])/).map((s) => s.trim()).filter((s) => s.length > 8);
}

const ACTIONS = new Set(['grenade', 'melee', 'classAb', 'super', 'weapon', 'finisher', 'airDodge']);
// "grants either Bolt Charge, Restoration, ... based on your Super": keep only the one for this Super's element
const EL_GROUP = {
  arc: ['jolt', 'blind', 'amplified', 'ionic', 'bolt'],
  solar: ['scorch', 'ignition', 'radiant', 'restoration', 'cure', 'sunspot', 'firesprite'],
  void: ['volatile', 'weaken', 'suppress', 'devour', 'invis', 'overshield', 'breach'],
  stasis: ['slow', 'freeze', 'shatter', 'crystal', 'shard', 'frostArmor'],
  strand: ['sever', 'suspend', 'unravel', 'threadling', 'tangle', 'woven'],
};

// Spending: "consume your melee energy", "your melee energy is drained", "consume your Shackle Grenade".
// These are costs, not gains, so they're cut out of the sentence before reading what it makes.
const RES = { grenade: 'grenadeEn', melee: 'meleeEn', 'class ability': 'classEn', super: 'superEn' };
const RES_ACTION = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb', superEn: 'super' };
const SPEND_RES = [
  /\b(?:consum\w*|drain\w*|spend\w*|deplet\w*|expend\w*)\s+(?:all\s+(?:of\s+)?)?(?:your\s+)?(?:[a-z']+\s+){0,2}?(grenade|melee|class ability|super)(?:\s+ability)?(?:\s+energy)?/g,
  /\b(?:your\s+)?(grenade|melee|class ability|super)(?:\s+ability)?\s+energy\s+(?:is|are|gets?)\s+(?:drained|consumed|spent|depleted)/g,
];
function cutSpends(lower) {
  const res = [];
  let t = lower;
  for (const re of SPEND_RES) t = t.replace(re, (m, r) => { res.push(RES[r]); return ' '.repeat(m.length); });
  return { text: t, res: [...new Set(res)] };
}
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

// pieces: [{name, kind, icon, text}], superElement: 'arc' | 'solar' | ... (optional)
// abilities: { known: [lowercase names of every grenade/melee/class/super/grapple], equipped: Set }
export function buildEdges(pieces, superElement = null, abilities = null) {
  const edges = [];
  const spends = [];
  const seen = new Set();
  const add = (from, to, p, sentence) => {
    if (from === to) return;
    const k = `${from}>${to}>${p.name}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push({ from, to, piece: p.name, kind: p.kind, icon: p.icon, sentence });
  };
  for (const p of pieces) {
    // An ability's own text is triggered by using it; a keyword's glossary text is triggered by the keyword itself.
    const own = KIND_START[p.kind] || (p.kind === 'Keyword' ? nodesIn(p.name)[0] : null);
    for (const sen of sentencesOf(applicableText(p.text, abilities))) {
      // "matching your equipped Super damage type" names an element, not the Super
      const cut = cutSpends(sen.toLowerCase().replace(/(?:matching|matches|match)\s+(?:your\s+)?(?:equipped\s+)?super(?:'s)?(?:\s+(?:damage type|element|subclass))?|(?:element|damage type) of your (?:equipped )?super/g, (m) => ' '.repeat(m.length)));
      const lower = cut.text;
      for (const r of cut.res) if (!spends.some((x) => x.piece === p.name && x.res === r)) spends.push({ piece: p.name, kind: p.kind, res: r, sentence: sen });
      const m = lower.match(SPLIT);
      let trig = [];
      let eff = [];
      if (m) {
        trig = nodesIn(lower.slice(0, m.index));
        eff = nodesIn(lower.slice(m.index));
      } else if (/^(while|when|after|on|defeating|final blows)/.test(lower) && lower.indexOf(',') > 0) {
        const comma = lower.indexOf(',');
        trig = nodesIn(lower.slice(0, comma)); eff = nodesIn(lower.slice(comma));
      } else if (/\b(activate|use|cast|throw|hit|while|when|after|defeat\w*)\b/.test(lower)) {
        // "Activate your charged melee ... strikes that jolt targets": first thing named is the trigger
        const ord = nodesOrdered(lower);
        if (ord.length >= 2) { trig = [ord[0]]; eff = ord.slice(1); }
      }
      // "Hold to consume your Shackle Grenade and activate Weaver's Trance": spending the
      // grenade is using it, so the grenade is the trigger.
      if (!trig.length && cut.res.length) { trig = cut.res.map((r) => RES_ACTION[r]).filter(Boolean); if (!eff.length) eff = nodesIn(lower); }
      // An ability's own description: using it is the trigger, everything it names is an effect.
      if (own && !trig.length) { trig = [own]; if (!eff.length) eff = nodesIn(lower).filter((x) => x !== own); }
      // Weapon perks: weapon kills are the trigger.
      if (!trig.length && /^Weapon perk/.test(p.kind || '')) trig = ['weapon'];
      // "Melee damage from this weapon" is the gun's own melee (swords, glaives), not your melee ability
      if (/^Weapon perk/.test(p.kind || '') && /this weapon/.test(lower)) trig = ['weapon'];
      // Dealing melee/grenade damage is using that ability; a damage buff is a payoff, never a trigger
      trig = [...new Set(trig.map((x) => ({ meleeDmg: 'melee', grenadeDmg: 'grenade', weaponDmg: 'weapon' })[x] || x))];
      // A Super's own "[Grenade] :" / "[Melee] :" lines are moves inside the Super, so the Super is the trigger
      if (p.kind === 'Super') trig = [...new Set(trig.map((x) => (['grenade', 'melee', 'classAb', 'airDodge'].includes(x) ? 'super' : x)))];
      // "increases with your Frost Armor stacks", "based on X": X is a condition, not something made
      for (const mm of lower.matchAll(/(?:with your|based on(?: your)?|for each|per)\s+([a-z' ]{3,30})/g)) {
        const cond = nodesIn(mm[1]);
        eff = eff.filter((x) => !cond.includes(x));
      }
      eff = eff.filter((x) => !ACTIONS.has(x)); // you can't "get" a grenade; only its energy
      // "gain increased stacks of Bolt Charge", "longer duration of X": boosts something, doesn't make it
      for (const mm of lower.matchAll(/(?:increased|additional|more|extra|bonus|longer)\s+(?:stacks?|duration)\s+(?:of|for|from)\s+([a-z' ]{3,30})/g)) {
        const boosted = nodesIn(mm[1]);
        eff = eff.filter((x) => !boosted.includes(x));
      }
      if (/\beither\b|based on/.test(lower) && superElement && EL_GROUP[superElement]) {
        // "jolts, scorches, slows... based on your Super": keep only the Super's element
        const all = Object.values(EL_GROUP).flat();
        eff = eff.filter((x) => !all.includes(x) || EL_GROUP[superElement].includes(x));
      }
      for (const a of trig) for (const b of eff) add(a, b, p, sen);
      // Spending buys something: "consume your melee energy and enter the weave" = melee energy -> the weave
      for (const r of cut.res) if (!trig.includes(RES_ACTION[r])) for (const b of eff) add(r, b, p, sen);
    }
  }
  edges.spends = spends;
  return edges;
}

// Walk outward from each action, keep the best chains.
export function buildChains(pieces, { maxDepth = 7, superElement = null, abilities = null } = {}) {
  const edges = buildEdges(pieces, superElement, abilities);
  // Energy refills its ability: that's how one action leads into the next.
  const REFILL = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb', superEn: 'super' };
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
  'radiant', 'invis', 'superEn', 'heavy', 'armorCharge', 'amplified', 'transcend']);
export function analyzeLoop(pieces, { superElement = null, abilities = null } = {}) {
  const edges = buildEdges(pieces, superElement, abilities);
  const REFILL = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb', superEn: 'super' };
  const all = [...edges];
  for (const [en, act] of Object.entries(REFILL)) all.push({ from: en, to: act, piece: '', refill: true });
  all.push({ from: 'abilityEn', to: 'grenade', piece: '', refill: true }, { from: 'abilityEn', to: 'melee', piece: '', refill: true }, { from: 'abilityEn', to: 'classAb', piece: '', refill: true });
  const out = new Map();
  for (const e of all) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e); }
  // what actually happens when you play: start from the things you press
  const reach = new Set(Object.keys(STARTS));
  const queue = [...reach];
  while (queue.length) {
    const n = queue.shift();
    for (const e of out.get(n) || []) if (!reach.has(e.to)) { reach.add(e.to); queue.push(e.to); }
  }
  // pieces with effects whose triggers never come up
  const byPiece = new Map();
  for (const e of edges) { if (!byPiece.has(e.piece)) byPiece.set(e.piece, []); byPiece.get(e.piece).push(e); }
  const unfed = [];
  for (const [piece, es] of byPiece) {
    if (es.some((e) => reach.has(e.from))) continue;
    const p = pieces.find((x) => x.name === piece);
    if (!p || p.kind === 'Keyword') continue;
    const needs = [...new Set(es.map((e) => e.from))];
    unfed.push({ piece, kind: p.kind, icon: p.icon, needs, sentence: es[0].sentence });
  }
  // things you make that lead nowhere
  const actionLeads = (act) => (out.get(act) || []).some((e) => !e.refill);
  const deadEnds = [];
  for (const n of reach) {
    if (STARTS[n] || PAYOFF.has(n)) continue;
    if (REFILL[n]) { if (!actionLeads(REFILL[n])) deadEnds.push({ node: n, why: `your ${LABEL[REFILL[n]]} doesn't set anything else off` }); continue; }
    if (n === 'abilityEn') continue;
    if (!(out.get(n) || []).length) deadEnds.push({ node: n, why: 'nothing in the build uses it' });
  }
  const chains = buildChains(pieces, { superElement, abilities });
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
  dps: ['weaponDmg', 'radiant', 'weaken', 'superEn', 'amplified', 'meleeDmg', 'grenadeDmg', 'heavy'],
};
const EN_RES = { grenadeEn: 'grenade', meleeEn: 'melee', classEn: 'classAb' };
const verbPhrase = (n) => ({ grenade: 'throw your grenade', melee: 'hit your melee', classAb: 'use your class ability', super: 'cast your Super', weapon: 'get weapon kills', finisher: 'finish a target', airDodge: 'air dodge' })[n] || `use ${nodeLabel(n)}`;
// pieces as for buildChains; exoticName: the exotic armor piece's name; jobs: { dps, adclear, survival }
export function judgeBuild(pieces, { superElement = null, abilities = null, exoticName = '', jobs = null, chains = null } = {}) {
  const edges = buildEdges(pieces, superElement, abilities);
  chains = chains || buildChains(pieces, { superElement, abilities });
  const real = (c) => new Set(c.steps.flatMap((st) => st.via.map((v) => v.piece)).filter((n) => { const p = pieces.find((x) => x.name === n); return p && p.kind !== 'Keyword'; }));
  // Engine: the loop with the most distinct real pieces (keyword glossaries don't count as pieces)
  const loops = chains.filter((c) => c.loops).map((c) => ({ c, pieces: real(c) })).sort((a, b) => b.pieces.size - a.pieces.size || b.c.steps.length - a.c.steps.length);
  const eng = loops[0] && loops[0].pieces.size >= 2 ? loops[0] : null;
  const engineNodes = eng ? new Set([eng.c.start, ...eng.c.steps.map((st) => st.to)]) : new Set();
  // What the build actually reaches when you play
  const out = new Map();
  for (const e of edges) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e); }
  const reach = new Set(Object.keys(STARTS));
  const q = [...reach];
  for (const [en, act] of Object.entries(EN_RES)) if (!out.has(en)) out.set(en, []);
  while (q.length) {
    const n = q.shift();
    const nexts = [...(out.get(n) || []).map((e) => e.to), ...(EN_RES[n] ? [EN_RES[n]] : []), ...(n === 'abilityEn' ? ['grenade', 'melee', 'classAb'] : [])];
    for (const t of nexts) if (!reach.has(t)) { reach.add(t); q.push(t); }
  }
  // Exotic role
  const exEdges = edges.filter((e) => e.piece === exoticName && reach.has(e.from));
  let exotic = { role: 'unused', edge: null };
  if (eng && [...eng.pieces].includes(exoticName)) exotic = { role: 'core', edge: eng.c.steps.find((st) => st.via.some((v) => v.piece === exoticName)) };
  else {
    const feeds = exEdges.find((e) => engineNodes.has(e.from) || engineNodes.has(e.to));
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
