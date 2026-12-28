// Seasonal artifact. Since Edge of Fate the artifact is an equipped item (bucket 1506418338) with
// mod sockets grouped in tiers (e.g. 2 + 3 + 2 + 1); each socket's plug set is the perks it can take.
// This picks perks that fit a rolled build, and Equip inserts them like weapon mods (DIM does the same).
// Perk names, text and icons come from the manifest.
import { api } from './bungie.js?v=1798435725';
import { getBig, getLocal, setLocal } from './store.js?v=1798435725';
import { fullText } from './manifest.js?v=1798435725';
import NEEDS from './artifactneeds.js?v=1798435725';
import { linksOf } from './rules.js?v=1798435725';
import { availablePlugs } from './profile.js?v=1798435725';

export const ARTIFACT_BUCKET = 1506418338;

// Reads the artifact equipped on a character from the cached profile + its item definition.
export async function loadArtifact(charId, inv, manifest) {
  const prof = await getBig('profile');
  const eq = prof?.characterEquipment?.data?.[charId]?.items || [];
  const a = eq.find((i) => i.bucketHash === ARTIFACT_BUCKET);
  if (!a) return null;
  let def = getLocal('artifactItemDef', null);
  if (!def || def.hash !== a.itemHash) {
    const d = await api(`/Destiny2/Manifest/DestinyInventoryItemDefinition/${a.itemHash}/`, { auth: false });
    def = {
      hash: a.itemHash, name: d.displayProperties?.name || 'Artifact', icon: d.displayProperties?.icon || '',
      sockets: (d.sockets?.socketEntries || []).map((e) => ({ plugSet: e.reusablePlugSetHash || e.randomizedPlugSetHash || 0, empty: e.singleInitialItemHash || 0 })),
      groups: (d.sockets?.socketCategories || []).map((c) => c.socketIndexes),
    };
    setLocal('artifactItemDef', def);
  }
  const live = prof?.itemComponents?.sockets?.data?.[a.itemInstanceId]?.sockets || [];
  const groups = (def.groups.length ? def.groups : [def.sockets.map((_, i) => i)]).map((idxs) => idxs.map((i) => ({
    index: i,
    current: live[i]?.plugHash || 0,
    enabled: live[i]?.isEnabled !== false,
    // Unlocked choices: the character/profile plug lists; else the socket's full list
    options: ((inv && availablePlugs(inv, charId, def.sockets[i]?.plugSet)) || manifest?.plugSets?.[def.sockets[i]?.plugSet] || [])
      .filter((h) => manifest?.items?.[h]?.name && !/^empty/i.test(manifest.items[h].name)),
  })).filter((sk) => sk.enabled && sk.options.length));
  return { itemId: a.itemInstanceId, hash: def.hash, name: def.name, icon: def.icon, groups: groups.filter((g) => g.length), charId };
}

const lc = (s) => String(s || '').toLowerCase();
const ELEMS = ['arc', 'solar', 'void', 'stasis', 'strand', 'kinetic'];
// Which champion a perk stuns, from its text ("Strong against [Stagger] Unstoppable Champions")
const CHAMP = { barrier: /\[shield-piercing\]|barrier champion/, overload: /\[disruption\]|overload champion/, unstoppable: /\[stagger\]|unstoppable champion/ };
const champOf = (text) => Object.keys(CHAMP).find((c) => CHAMP[c].test(text)) || null;

// Does anything in the build set this perk off? live = what the build can do (rollBuild's b.live)
export function perkWorks(name, live, gm = false) {
  const l = NEEDS[name]; if (!l) return true;
  if (l.when === 'champion') return gm;
  if (!live) return true; // a build saved before the roller kept this
  const reach = new Set(live.reach);
  return linksOf({ links: [{ gives: ['x'], ...l }] }, { ...live.ctx, names: new Set(live.ctx.names) }).some((x) => x.req.every((p) => p.some((n) => reach.has(n))));
}

export function pickArtifactPerks(art, manifest, ctx) {
  if (!art) return null;
  const kit = lc(ctx.kitText);
  const wTypes = ctx.weapons.map((w) => lc(w.typeName)).filter(Boolean);
  const wEls = ctx.weapons.map((w) => w.element).filter(Boolean);
  const buildEls = new Set([ctx.element, ctx.superElement, ...wEls].filter(Boolean));
  const champsNeeded = ctx.gm ? (ctx.gm.champions?.length ? ctx.gm.champions : Object.keys(CHAMP)) : [];
  const score = (h) => {
    const d = manifest.items[h];
    if (!d) return { s: -99, why: [] };
    const name = lc(d.name), text = lc(name + ' ' + fullText(manifest, h));
    let s = 0; const why = [];
    const works = perkWorks(d.name, ctx.live, Boolean(ctx.gm));
    if ((ctx.forcePerks || []).some((n) => lc(n) === name)) return { s: 20, why: ['the simulator\'s artifact pick for this solo dungeon build'] };
    const champ = champOf(text);
    const typeHit = wTypes.some((t) => text.includes(t.replace(/s$/, '')));
    if (champ) {
      // Anti-champion perks only matter when champions are expected (GM mode), the perk's
      // weapon type is equipped, and nothing already stuns that champion (e.g. Bastion = Unstoppable).
      const coveredBy = (ctx.covered || {})[champ];
      if (!champsNeeded.includes(champ)) return { s: -4, why: [], champ };
      if (coveredBy) return { s: -4, why: [], champ, skip: `${coveredBy} already stuns ${champ}` };
      if (!typeHit) return { s: -4, why: [], champ };
      return { s: 8, why: [`stuns ${champ} champions with your equipped weapon`], champ };
    }
    for (const t of wTypes) {
      const stem = t.replace(/s$/, '');
      if (text.includes(stem)) { s += 5; why.push(`uses your ${t}`); }
    }
    for (const el of ELEMS) {
      if (!new RegExp(`\\b${el}\\b`).test(text)) continue;
      if (buildEls.has(el)) { s += 2; why.push(`${el} fits the build`); } else s -= 1.5;
    }
    const kw = ['jolt', 'volatile', 'scorch', 'ignition', 'ignite', 'unravel', 'sever', 'suspend', 'slow', 'freeze', 'shatter', 'weaken', 'blind', 'orb', 'grenade', 'melee', 'class ability', 'super', 'woven mail', 'devour', 'radiant', 'amplified', 'restoration', 'overshield', 'heal'];
    for (const w of kw) if (new RegExp(`\\b${w}(s|d|ed|es)?\\b`).test(text) && kit.includes(w)) { s += 1.2; if (why.length < 3) why.push(`feeds ${w}`); }
    // Last resort: a tier can run out of perks that work
    if (!works) return { s: s - 30, why: ['nothing here sets it off, but no other unlocked perk fits this slot'], dead: true };
    return { s, why };
  };
  // Fill each tier's sockets with the best distinct perks it allows; a perk already in a fitting
  // socket stays there (Bungie won't put one perk in two sockets).
  const used = new Set();
  const perks = [];
  art.groups.forEach((group, ti) => {
    // Never "Reset Artifact" (it refunds every point). Perks already on get a small tiebreak so
    // a filler slot keeps what you have instead of swapping one filler for another.
    const cur = new Set(group.map((sk) => sk.current));
    const pool = [...new Set(group.flatMap((sk) => sk.options))]
      .filter((h) => !/reset/i.test(manifest.items[h]?.name || ''))
      .map((h) => { const r = score(h); return { h, ...r, s: r.s + (cur.has(h) ? 0.3 : 0) }; })
      .sort((a, b) => b.s - a.s);
    const picks = [];
    for (const p of pool) { if (picks.length >= group.length) break; if (!used.has(p.h)) { picks.push(p); used.add(p.h); } }
    const free = [...group];
    const place = [];
    for (const p of picks) { const i = free.findIndex((sk) => sk.current === p.h && sk.options.includes(p.h)); if (i >= 0) { place.push([free[i], p]); free.splice(i, 1); } }
    for (const p of picks) { if (place.some(([, q]) => q === p)) continue; const i = free.findIndex((sk) => sk.options.includes(p.h)); if (i >= 0) { place.push([free[i], p]); free.splice(i, 1); } }
    for (const [sk, p] of place) {
      const d = manifest.items[p.h] || {};
      const filler = p.dead || (p.s <= 0.5 && !p.why.length);
      perks.push({ hash: p.h, name: d.name, icon: d.icon, tier: ti, socket: sk.index, changed: sk.current !== p.h, text: fullText(manifest, p.h), why: p.dead ? p.why : filler ? ['filler, nothing better fits this slot'] : p.why.slice(0, 3), filler, score: +p.s.toFixed(1) });
    }
  });
  return {
    name: art.name, icon: art.icon, itemId: art.itemId, points: perks.length,
    perks,
    tiers: art.groups.map((g, i) => `Tier ${i + 1}`),
    mods: perks.filter((p) => p.changed).map((p) => ({ itemId: art.itemId, piece: art.name, index: p.socket, hash: p.hash, name: p.name })),
  };
}

// Solid Builds: put only the perks a creator listed on the equipped artifact. Every other socket is
// left alone. A listed perk this artifact can't take is returned with missing = true.
export function placeArtifactPerks(art, manifest, names) {
  if (!names?.length) return null;
  const same = (h, name) => lc(manifest.items[h]?.name) === lc(name);
  const sockets = (art?.groups || []).flat();
  const takes = (sk, name) => sk.options.find((h) => same(h, name));
  const place = (keepCurrent) => {
    const at = new Map();
    const free = new Set(sockets);
    const put = (name, sk) => { at.set(name, { sk, hash: takes(sk, name) }); free.delete(sk); };
    if (keepCurrent) for (const n of names) { const sk = [...free].find((x) => same(x.current, n) && takes(x, n)); if (sk) put(n, sk); }
    // Pickiest perks first, each in the pickiest socket that takes it
    const room = (n) => sockets.filter((sk) => takes(sk, n)).length;
    for (const n of [...names].sort((a, b) => room(a) - room(b))) {
      if (at.has(n)) continue;
      const sk = [...free].filter((x) => takes(x, n)).sort((a, b) => a.options.length - b.options.length)[0];
      if (sk) put(n, sk);
    }
    return at;
  };
  const kept = place(true), fresh = place(false);
  const at = fresh.size > kept.size ? fresh : kept;
  const perks = names.map((name) => {
    const x = at.get(name);
    const hash = x?.hash || Object.values(manifest.items).find((d) => d.plug !== false && d.type === 19 && lc(d.name) === lc(name))?.hash || 0;
    return { name, hash, icon: manifest.items[hash]?.icon || '', text: fullText(manifest, hash), socket: x?.sk.index ?? null, missing: !x, changed: Boolean(x && x.sk.current !== x.hash) };
  });
  return {
    name: art?.name || '', perks,
    mods: perks.filter((p) => p.changed).map((p) => ({ itemId: art.itemId, piece: art.name, index: p.socket, hash: p.hash, name: p.name })),
  };
}
