// Community god roll wishlist (the same "voltron" list DIM uses by default).
// Downloaded once a week and cached on the device.

import { getBig, setBig } from './store.js?v=1797481772';
import { plugHashesOf } from './profile.js?v=1797481772';

export const DEFAULT_WISHLIST =
  'https://raw.githubusercontent.com/48klocs/dim-wish-list-sources/master/voltron.txt';
const MAX_AGE = 7 * 24 * 3600 * 1000;

export async function loadWishlist(url, onProgress, force = false) {
  const cached = await getBig('wishlist');
  if (!force && cached && cached.v === 2 && cached.url === url && Date.now() - cached.fetchedAt < MAX_AGE) {
    return cached;
  }
  onProgress?.('Downloading god roll list...');
  let text;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    text = await res.text();
  } catch (e) {
    if (cached) return cached; // offline or GitHub hiccup: keep old list
    throw new Error('Could not download the god roll list: ' + e.message);
  }
  onProgress?.('Reading god roll list...');
  // Each roll is stored as [mode, ...perkHashes]. mode: 0 = any, 1 = PvE, 2 = PvP,
  // taken from the "|tags:" part of the //notes: line above a block of rolls.
  const rolls = new Map();
  let mode = 0;
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = text.length;
    if (text.startsWith('//notes:', start)) {
      const line = text.slice(start, end);
      const t = line.includes('|tags:') ? line.slice(line.indexOf('|tags:')).toLowerCase() : '';
      const pvp = /\bpvp/.test(t);
      const pve = /\bpve/.test(t);
      mode = pvp && !pve ? 2 : pve && !pvp ? 1 : 0;
    } else if (text.startsWith('dimwishlist:item=', start)) {
      const line = text.slice(start + 17, end);
      const hashEnd = line.search(/[&#\s]/);
      const itemHash = Number(hashEnd === -1 ? line : line.slice(0, hashEnd));
      if (itemHash > 0) {
        const m = line.match(/perks=([\d,]+)/);
        const perks = m ? m[1].split(',').map(Number).filter(Boolean) : [];
        let list = rolls.get(itemHash);
        if (!list) rolls.set(itemHash, (list = []));
        list.push([mode, ...perks]);
      }
    }
    start = end + 1;
  }
  const wl = { v: 2, url, fetchedAt: Date.now(), rolls };
  await setBig('wishlist', wl);
  return wl;
}

const norm = (s) => (s || '').toLowerCase().trim();

// Score how close a weapon is to any community god roll.
// 1.0 = matches a full god roll, 0 = no listed perks.
export function makeScorer(wishlist, manifest) {
  // Reissued weapons have new hashes; match by name as a fallback.
  const hashesByName = new Map();
  for (const h of wishlist.rolls.keys()) {
    const d = manifest.items[h];
    if (!d) continue;
    const n = norm(d.name);
    if (!hashesByName.has(n)) hashesByName.set(n, []);
    hashesByName.get(n).push(h);
  }
  const perkName = (h) => norm(manifest.items[h]?.name);

  // mode: 'pve' or 'pvp' prefers rolls tagged for that mode (or untagged).
  // If a weapon has no rolls for that mode, all its rolls count.
  return function score(item, mode = null) {
    let rolls = wishlist.rolls.get(item.hash);
    if (!rolls) {
      const others = hashesByName.get(norm(item.name)) || [];
      rolls = others.flatMap((h) => wishlist.rolls.get(h));
    }
    if (!rolls || !rolls.length) return { score: 0, listed: false, best: null };
    const want = mode === 'pvp' ? 2 : mode === 'pve' ? 1 : 0;
    if (want) {
      const fit = rolls.filter((r) => r[0] === want || r[0] === 0);
      if (fit.length) rolls = fit;
    }
    rolls = rolls.map((r) => r.slice(1));
    const names = new Set([...plugHashesOf(item)].map(perkName));
    let best = 0;
    let bestRoll = null;
    for (const roll of rolls) {
      if (!roll.length) { best = 1; bestRoll = roll; break; }
      let hit = 0;
      for (const p of roll) if (names.has(perkName(p))) hit++;
      const r = hit / roll.length;
      if (r > best) { best = r; bestRoll = roll; }
      if (best === 1) break;
    }
    return {
      score: best,
      listed: true,
      best: bestRoll ? bestRoll.map((p) => manifest.items[p]?.name).filter(Boolean) : null,
    };
  };
}
