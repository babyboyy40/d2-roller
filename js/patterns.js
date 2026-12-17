// Crafting patterns: which weapons you still need patterns for, and how far along you are.
// Same method DIM uses: pattern records are the ones with the "crafting recipe unlocked" toast,
// matched to weapons by name. Progress comes from profile + character records (component 900).
import { api, getMembership } from './bungie.js?v=1797482496';
import { getBig, setBig } from './store.js?v=1797482496';

const TOAST_CRAFTING_RECIPE = 8; // DestinyRecordToastStyle.CraftingRecipeUnlocked

async function patternRecordsByName() {
  const info = await api('/Destiny2/Manifest/', { auth: false });
  const cached = await getBig('patternRecords');
  if (cached && cached.version === info.version) return cached.byName;
  const path = info.jsonWorldComponentContentPaths.en.DestinyRecordDefinition;
  const raw = await (await fetch('https://www.bungie.net' + path)).json();
  const byName = {};
  for (const r of Object.values(raw)) {
    if (r.completionInfo?.toastStyle === TOAST_CRAFTING_RECIPE && r.displayProperties?.name) byName[r.displayProperties.name] = r.hash;
  }
  await setBig('patternRecords', { version: info.version, byName });
  return byName;
}

// Returns { [weaponName]: { progress, total, complete } }
export async function loadPatterns() {
  const [byName, m] = await Promise.all([patternRecordsByName(), getMembership()]);
  const r = await api(`/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=900`);
  const prof = r.profileRecords?.data?.records || {};
  const chars = Object.values(r.characterRecords?.data || {}).map((c) => c.records || {});
  const out = {};
  for (const [name, hash] of Object.entries(byName)) {
    const rec = prof[hash] || chars.map((c) => c[hash]).find(Boolean);
    const o = rec?.objectives?.[0];
    if (!o) continue;
    out[name] = { progress: o.progress || 0, total: o.completionValue || 0, complete: Boolean(o.complete) };
  }
  return out;
}
