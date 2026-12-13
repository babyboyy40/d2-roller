// Fashion randomizer: one shader across all armor + a random unlocked
// ornament per piece. Lock the shader or any piece to keep it on reroll.

import { availablePlugs, ARMOR_BUCKETS, SLOT_NAMES } from './profile.js?v=1797130446';
import { insertPlugFree } from './bungie.js?v=1797130446';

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

export function rollFashion({ inv, manifest, build, locks = {}, previous = null }) {
  if (!build) return null;
  const byId = new Map(inv.items.map((i) => [i.id, i]));
  const charId = build.charId;
  const pieces = ARMOR_BUCKETS.map((b) => byId.get(build.armor[b])).filter(Boolean);

  // Shaders available on every piece
  let shaderPool = null;
  for (const p of pieces) {
    const { shader } = cosmeticSockets(p, manifest);
    const opts = options(p, shader, inv, charId, manifest).filter((d) => !/^default shader$/i.test(d.name));
    const names = new Set(opts.map((d) => d.hash));
    shaderPool = shaderPool ? shaderPool.filter((d) => names.has(d.hash)) : opts;
  }
  let shader = locks.shader && previous?.shader ? previous.shader : null;
  if (!shader && shaderPool?.length) {
    const d = pick(shaderPool);
    shader = { hash: d.hash, name: d.name, icon: d.icon };
  }

  const out = { charId, shader, pieces: {} };
  for (const p of pieces) {
    const { shader: shaderIdx, ornament: ornIdx } = cosmeticSockets(p, manifest);
    const ornOpts = options(p, ornIdx, inv, charId, manifest);
    const prev = previous?.pieces?.[p.bucket];
    let orn = null;
    if (locks[p.bucket] && prev?.ornament && ornOpts.some((d) => d.hash === prev.ornament.hash)) orn = prev.ornament;
    else if (ornOpts.length) { const d = pick(ornOpts); orn = { hash: d.hash, name: d.name, icon: d.icon }; }
    out.pieces[p.bucket] = {
      itemId: p.id,
      itemName: p.name,
      slot: SLOT_NAMES[p.bucket],
      shaderIndex: shaderIdx,
      ornamentIndex: ornIdx,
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
  return problems;
}
