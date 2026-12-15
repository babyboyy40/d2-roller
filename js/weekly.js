// This week's champion and surge modifiers, read live from Bungie
// (CharacterActivities component 204, availableActivities[].modifierHashes).
// Lists the high-tier activities that have champions so you can pick the one you're running.
import { api, getMembership } from './bungie.js?v=1797306975';
import { getLocal, setLocal } from './store.js?v=1797306975';

const CODE = { B: 'barrier', O: 'overload', U: 'unstoppable' };
const CHAMPS = {
  40182179: 'OU', 197794292: 'BO', 438106166: 'BU', 1262171714: 'O', 1598783516: 'U', 1615778293: 'B', 1806568190: 'BU',
  1990363418: 'BO', 2006149364: 'BOU', 2475764450: 'U', 3307318061: 'OU', 3461252634: 'O', 4038464106: 'BOU', 4190795159: 'B',
};
const SURGES = { 426976067: 'solar', 2691200658: 'arc', 2983647439: 'stasis', 3809788899: 'stasis', 3196075844: 'void', 3810297122: 'strand' };

export async function weeklyGMActivities(charId, { force = false } = {}) {
  const day = new Date().toISOString().slice(0, 10);
  const cached = getLocal('gmWeekly', null);
  if (!force && cached && cached.day === day && cached.charId === charId) return cached.list;
  const m = await getMembership();
  const r = await api(`/Destiny2/${m.membershipType}/Profile/${m.membershipId}/Character/${charId}/?components=204`);
  const acts = (r.activities?.data?.availableActivities || []).filter((a) => (a.modifierHashes || []).some((h) => CHAMPS[h]));
  const defs = await Promise.all(acts.map((a) => api(`/Destiny2/Manifest/DestinyActivityDefinition/${a.activityHash}/`, { auth: false }).catch(() => null)));
  const byName = new Map();
  acts.forEach((a, i) => {
    const name = defs[i]?.displayProperties?.name;
    if (!name) return;
    const champions = [...new Set((a.modifierHashes || []).flatMap((h) => (CHAMPS[h] || '').split('')).filter(Boolean).map((c) => CODE[c]))];
    const surges = [...new Set((a.modifierHashes || []).map((h) => SURGES[h]).filter(Boolean))];
    const row = { hash: a.activityHash, name, light: a.recommendedLight || 0, champions, surges, gm: /grandmaster/i.test(name) };
    const prev = byName.get(name);
    if (!prev || row.light > prev.light) byName.set(name, row);
  });
  const top = Math.max(0, ...[...byName.values()].map((x) => x.light));
  const list = [...byName.values()]
    .filter((x) => x.gm || x.light >= top)
    .sort((a, b) => (b.gm - a.gm) || (b.light - a.light) || a.name.localeCompare(b.name));
  setLocal('gmWeekly', { day, charId, list });
  return list;
}
