// Fashion randomizer: one shader across all armor + a random unlocked
// ornament per piece. Lock the shader or any piece to keep it on reroll.

import { availablePlugs, ARMOR_BUCKETS, SLOT_NAMES } from './profile.js?v=1797482990';
import { insertPlugFree } from './bungie.js?v=1797482990';

function cosmeticSockets(item, manifest) {
  let shader = null;
  let ornament = null;
  (item.def.sockets || []).forEach((s, idx) => {
    const cur = manifest.items[item.sockets[idx]?.plug];
    const pc = cur?.pc || manifest.items[(manifest.plugSets[s.plugSet] || [])[0]]?.pc || '';
    if (!s.plugSet) return;
    if (pc === 'shader' && shader === null) shader = idx;
    else if (/^armor_skins|exotic_armor_skins|ornament/i.test(pc) && ornament === null) ornament = idx;
  });
  return { shader, ornament };
}

function options(item, idx, inv, charId, manifest) {
  if (idx === null) return [];
  const plugSet = item.def.sockets[idx].plugSet;
  const fromSet = availablePlugs(inv, charId, plugSet) || [];
  // Exotic ornaments are listed on the item itself, not in the shared plug set
  const fromItem = (item.reusable?.[idx] || []).filter((p) => p.canInsert !== false).map((p) => p.plugItemHash);
  return [...new Set([...fromSet, ...fromItem])].map((h) => manifest.items[h]).filter((d) => d && d.name);
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Fashion themes: a vibe defined by name keywords. Ornaments are mixed across
// sets but all pulled toward one theme. Tune these lists over time.
export const THEMES = [
  { name: 'Sunforged', el: 'solar', words: ['sun', 'solar', 'ember', 'flame', 'fire', 'dawn', 'phoenix', 'gold', 'radian', 'refulgent', 'lucent', 'blaze', 'sol', 'candescent', 'warfire', 'forge'] },
  { name: 'Hive Witch', el: 'void', words: ['hive', 'witch', 'cursed', 'heretic', 'ossuary', 'bone', 'crypt', 'worm', 'tithe', 'veiled', 'dark', 'shadow', 'arcana', 'plague', 'entheogenic', 'parasite', 'infectious', 'abyss'] },
  { name: 'Winter Court', el: 'stasis', words: ['frost', 'ice', 'winter', 'glacial', 'cold', 'crystal', 'stasis', 'snow', 'endotherm', 'drake', 'rime', 'polar'] },
  { name: 'Iron Knight', el: null, words: ['iron', 'lord', 'knight', 'crown', 'royal', 'regal', 'guard', 'champion', 'honored', 'protector', 'gladius', 'resolute', 'banner', 'vigil', 'seraph', 'triumph', 'anthem', 'bushido'] },
  { name: 'Neon Tech', el: 'arc', words: ['tech', 'cyber', 'neon', 'synth', 'circuit', 'neomuna', 'cloud', 'machine', 'autonomous', 'multicell', 'malwear', 'chromacloak', 'optica', 'spacewalk', 'pattern', 'technologic', 'vex', 'arc'] },
  { name: 'Wildwood', el: 'strand', words: ['thorn', 'wood', 'vine', 'root', 'wild', 'verdant', 'bloom', 'dionaea', 'chlorophyta', 'forest', 'neotenic', 'moss', 'flora', 'strand', 'weave'] },
  { name: 'Outlaw Drifter', el: null, words: ['outlaw', 'rider', 'deadlands', 'houseless', 'scav', 'smoke', 'jumper', 'marauder', 'broker', 'rat king', 'frontline', 'pilgrim', 'flain', 'flayer', 'gunslinger', 'drifter'] },
  { name: 'Starfarer', el: 'prismatic', words: ['star', 'astral', 'celestial', 'cosmic', 'nebula', 'navigator', 'ascent', 'untethered', 'void', 'orbit', 'prism', 'eclipse', 'moon', 'luna'] },
];
const themeHits = (theme, d) => {
  const t = ` ${(d.name + ' ' + (d.desc || '')).toLowerCase()} `;
  return theme.words.filter((w) => t.includes(w)).length;
};
const setWord = (name) => name.split(/[\s']/)[0].toLowerCase();

export function rollFashion({ inv, manifest, build, locks = {}, previous = null, themeName = null }) {
  if (!build) return null;
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const charId = build.charId;
  const pieces = ARMOR_BUCKETS.map((b) => byId.get(build.armor[b])).filter(Boolean);
  const info = pieces.map((p) => {
    const { shader, ornament } = cosmeticSockets(p, manifest);
    return { p, shader, ornament, orns: options(p, ornament, inv, charId, manifest).filter((d) => !/^default/i.test(d.name)) };
  });

  // Pick a theme: weighted by how many of your ornaments fit it, nudged toward the build's element
  let theme = THEMES.find((t) => t.name === themeName) || null;
  if (!theme) {
    const scored = THEMES.map((t) => {
      const coverage = info.filter((x) => x.orns.some((d) => themeHits(t, d))).length;
      return { t, w: coverage >= 2 ? coverage + (t.el && t.el === build.element ? 3 : 0) : 0 };
    }).filter((x) => x.w > 0);
    const total = scored.reduce((a, x) => a + x.w, 0);
    let r = Math.random() * total;
    for (const x of scored) { r -= x.w; if (r <= 0) { theme = x.t; break; } }
  }

  // Shader: one for all armor, themed if possible
  let shaderPool = null;
  for (const x of info) {
    const opts = options(x.p, x.shader, inv, charId, manifest).filter((d) => !/^default shader$/i.test(d.name));
    const ids = new Set(opts.map((d) => d.hash));
    shaderPool = shaderPool ? shaderPool.filter((d) => ids.has(d.hash)) : opts;
  }
  let shader = locks.shader && previous?.shader ? previous.shader : null;
  if (!shader && shaderPool?.length) {
    const themed = theme ? shaderPool.filter((d) => themeHits(theme, d)) : [];
    const d = pick(themed.length ? themed : shaderPool);
    shader = { hash: d.hash, name: d.name, icon: d.icon };
  }

  const out = { charId, theme: theme?.name || 'Random', shader, pieces: {} };
  const usedSets = new Map();
  for (const x of info) {
    const prev = previous?.pieces?.[x.p.bucket];
    let orn = null;
    if (locks[x.p.bucket] && prev?.ornament && x.orns.some((d) => d.hash === prev.ornament.hash)) {
      orn = prev.ornament;
    } else if (x.orns.length) {
      // Mix sets: no more than 2 pieces from the same ornament family
      const fresh = x.orns.filter((d) => (usedSets.get(setWord(d.name)) || 0) < 2);
      const pool = fresh.length ? fresh : x.orns;
      const themed = theme ? pool.filter((d) => themeHits(theme, d)) : [];
      const d = pick(themed.length && Math.random() < 0.85 ? themed : pool);
      orn = { hash: d.hash, name: d.name, icon: d.icon, themed: Boolean(theme && themeHits(theme, d)) };
    }
    if (orn) usedSets.set(setWord(orn.name), (usedSets.get(setWord(orn.name)) || 0) + 1);
    out.pieces[x.p.bucket] = {
      itemId: x.p.id,
      itemName: x.p.name,
      slot: SLOT_NAMES[x.p.bucket],
      shaderIndex: x.shader,
      ornamentIndex: x.ornament,
      ornament: orn,
    };
  }
  return out;
}

export async function applyFashion(fashion, inv, log, problems = []) {
  if (!fashion) return problems;
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  for (const piece of Object.values(fashion.pieces)) {
    const item = byId.get(piece.itemId);
    if (!item) continue;
    const owner = item.owner === 'vault' ? fashion.charId : item.owner;
    if (fashion.shader && piece.shaderIndex !== null && item.sockets[piece.shaderIndex]?.plug !== fashion.shader.hash) {
      log(`Shader ${fashion.shader.name} → ${piece.slot}`);
      try { await insertPlugFree(item.id, owner, piece.shaderIndex, fashion.shader.hash); }
      catch (e) { problems.push(`Shader on ${piece.slot}: ${e.message}`); }
    }
    if (piece.ornament && piece.ornamentIndex !== null && item.sockets[piece.ornamentIndex]?.plug !== piece.ornament.hash) {
      log(`Ornament ${piece.ornament.name} → ${piece.slot}`);
      try { await insertPlugFree(item.id, owner, piece.ornamentIndex, piece.ornament.hash); }
      catch (e) { problems.push(`Ornament on ${piece.slot}: ${e.message}`); }
    }
  }
  // Check: ask Bungie again for each shader/ornament; "already has plug" confirms it's on.
  const targets = [];
  for (const piece of Object.values(fashion.pieces)) {
    const item = byId.get(piece.itemId);
    if (!item) continue;
    const owner = item.owner === 'vault' ? fashion.charId : item.owner;
    if (fashion.shader && piece.shaderIndex !== null) targets.push([item.id, owner, piece.shaderIndex, fashion.shader.hash, `${fashion.shader.name} on ${piece.slot}`]);
    if (piece.ornament && piece.ornamentIndex !== null) targets.push([item.id, owner, piece.ornamentIndex, piece.ornament.hash, `${piece.ornament.name} on ${piece.slot}`]);
  }
  let ok = 0;
  for (const [id, owner, idx, hash, label] of targets) {
    try { await insertPlugFree(id, owner, idx, hash); ok++; }
    catch (e) { if (/AlreadyHasPlug/i.test(e.message)) ok++; else problems.push(`Fashion not on after check: ${label}: ${e.message}`); }
  }
  if (targets.length) log(`Fashion check: ${ok}/${targets.length} confirmed.`);
  return problems;
}
