// Vault Cleaner: finds duplicate weapons, keeps the best roll of each,
// and lists the rest as junk. Bungie's API can't dismantle, so this gives
// you a list (and can lock your keepers so you can't delete them by mistake).

const PROTECT_KILLS = 1000;

export function protectionReasons(w) {
  const r = [];
  if (w.crafted) r.push('Crafted/Enhanced');
  if (w.adept) r.push('Adept');
  if (w.holo) r.push('Holofoil');
  if (w.kills >= PROTECT_KILLS) r.push(`${w.kills.toLocaleString()} kills`);
  return r;
}

const baseName = (n) => n.toLowerCase().replace(/\s*\((adept|timelost|harrowed|baroque)\)\s*$/i, '').trim();

function rank(a, b) {
  return (b.wl.score - a.wl.score) ||
    (b.gearTier - a.gearTier) ||
    (Number(b.masterwork) - Number(a.masterwork)) ||
    (b.power - a.power);
}

export function analyzeVault(inv, score) {
  const weapons = inv.items.filter((i) => i.def.type === 3).map((w) => ({
    ...w,
    wl: score ? score(w) : { score: 0, listed: false },
    protect: protectionReasons(w),
  }));

  const groups = new Map();
  for (const w of weapons) {
    const k = baseName(w.name);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  }

  const junk = [];
  const review = [];
  const keepers = [];
  const dupeGroups = [];

  for (const list of groups.values()) {
    list.sort(rank);
    const best = list[0];
    if (list.length > 1) {
      const group = { name: best.name, items: [] };
      for (const w of list) {
        let verdict;
        if (w === best) verdict = 'keep';
        else if (w.protect.length) verdict = 'protected';
        else if (w.equipped) verdict = 'equipped';
        else verdict = 'junk';
        group.items.push({ w, verdict });
        if (verdict === 'junk') {
          junk.push({ w, why: `Dupe of a better ${best.name} (${pct(w.wl)} vs ${pct(best.wl)} god roll match)` });
        } else {
          keepers.push(w);
        }
      }
      dupeGroups.push(group);
    } else {
      keepers.push(best);
      // Single copies that look outclassed go to "review", never straight to junk
      if (!best.protect.length && !best.exotic && !best.equipped && best.wl.listed && best.wl.score < 0.5 && best.gearTier <= 2) {
        review.push({ w: best, why: `Weak roll (${pct(best.wl)} match)${best.gearTier ? `, tier ${best.gearTier}` : ''}` });
      }
    }
  }

  const bySlot = (a, b) => (a.w.bucket - b.w.bucket) || a.w.name.localeCompare(b.w.name);
  junk.sort(bySlot);
  review.sort(bySlot);
  dupeGroups.sort((a, b) => a.name.localeCompare(b.name));

  return { weapons, junk, review, keepers, dupeGroups };
}

export function pct(wl) {
  if (!wl || !wl.listed) return 'no list';
  return Math.round(wl.score * 100) + '%';
}

// DIM search string for a set of items, e.g. to tag them in DIM.
export function dimSearch(items) {
  return items.map((x) => `id:${x.id}`).join(' or ');
}
