// Seasonal artifact: reads which artifact is live (profile component 104), its
// 5 columns and unlock thresholds (DestinyArtifactDefinition), and picks the
// perks that fit a rolled build. Perk names, text and icons come from the manifest.
import { api, getMembership } from './bungie.js?v=1797389071';
import { getLocal, setLocal } from './store.js?v=1797389071';
import { fullText } from './manifest.js?v=1797389071';

export const ARTIFACT_POINTS = 12; // long-standing cap; not confirmed for every artifact

export async function loadArtifact() {
  const m = await getMembership();
  const r = await api(`/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=104`);
  const a = r.profileProgression?.data?.seasonalArtifact;
  if (!a?.artifactHash) return null;
  const cached = getLocal('artifactDef', null);
  if (cached && cached.hash === a.artifactHash) return { ...cached, pointsAcquired: a.pointsAcquired || 0 };
  const d = await api(`/Destiny2/Manifest/DestinyArtifactDefinition/${a.artifactHash}/`, { auth: false });
  const art = {
    hash: a.artifactHash,
    name: d.displayProperties?.name || 'Artifact',
    icon: d.displayProperties?.icon || '',
    tiers: (d.tiers || []).map((t) => ({ min: t.minimumUnlockPointsUsedRequirement || 0, items: t.items.map((i) => i.itemHash) })),
  };
  setLocal('artifactDef', art);
  return { ...art, pointsAcquired: a.pointsAcquired || 0 };
}

const lc = (s) => String(s || '').toLowerCase();
const ELEMS = ['arc', 'solar', 'void', 'stasis', 'strand', 'kinetic'];
// Which champion a perk stuns, from its text ("Strong against [Stagger] Unstoppable Champions")
const CHAMP = { barrier: /\[shield-piercing\]|barrier champion/, overload: /\[disruption\]|overload champion/, unstoppable: /\[stagger\]|unstoppable champion/ };
const champOf = (text) => Object.keys(CHAMP).find((c) => CHAMP[c].test(text)) || null;

export function pickArtifactPerks(art, manifest, ctx, points = ARTIFACT_POINTS) {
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
    if ((ctx.forcePerks || []).some((n) => lc(n) === name)) return { s: 20, why: ['the simulator\'s pick for this solo dungeon build'] };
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
    return { s, why };
  };
  const all = art.tiers.flatMap((t, ti) => t.items.map((h) => ({ h, ti, ...score(h) })));
  const picked = [];
  // Greedy: best perk whose column is unlocked by the points already spent
  while (picked.length < points) {
    const spent = picked.length;
    const open = all.filter((p) => !picked.includes(p) && art.tiers[p.ti].min <= spent);
    if (!open.length) break;
    // Look ahead: a weak pick now can unlock a strong column later, so value filler a little
    open.sort((a, b) => b.s - a.s || a.ti - b.ti);
    picked.push(open[0]);
  }
  return {
    name: art.name, icon: art.icon, points, pointsAcquired: art.pointsAcquired,
    perks: picked.map((p) => {
      const d = manifest.items[p.h] || {};
      const filler = p.s <= 0.5 && !p.why.length;
      return { hash: p.h, name: d.name, icon: d.icon, tier: p.ti, text: fullText(manifest, p.h), why: filler ? [p.champ ? `filler, only here to unlock the next column (${p.skip || (ctx.gm ? 'no matching weapon equipped' : 'no champions outside GM mode')})` : 'filler, only here to unlock the next column'] : p.why.slice(0, 3), filler, score: +p.s.toFixed(1) };
    }),
    tiers: art.tiers.map((t) => t.min),
  };
}
