// Downloads Bungie's game database ("manifest"), keeps only what this app
// needs, and caches it on the device. First load is slow (big download),
// after that it loads from the device until Bungie ships a new version.

import { api } from './bungie.js?v=1797386561';
import { getBig, setBig } from './store.js?v=1797386561';

const BASE = 'https://www.bungie.net';
const KEEP_TYPES = new Set([2, 3, 16, 19]); // armor, weapon, subclass, mod/plug
const SCHEMA = 6; // bump when the trimmed format changes

function trimItem(d) {
  const out = {
    hash: d.hash,
    name: d.displayProperties?.name || '',
    desc: d.displayProperties?.description || '',
    icon: d.displayProperties?.icon || '',
    type: d.itemType,
    subType: d.itemSubType,
    typeName: d.itemTypeDisplayName || '',
    classType: d.classType,
    tier: d.inventory?.tierType ?? 0,
    bucket: d.inventory?.bucketTypeHash ?? 0,
    dmg: d.defaultDamageType ?? 0,
    adept: Boolean(d.isAdept),
    holo: Boolean(d.isHolofoil),
  };
  if (d.breakerType) out.breaker = d.breakerType; // intrinsic champion stun: 1 Barrier, 2 Overload, 3 Unstoppable
  if (d.talentGrid?.hudDamageType) out.hud = d.talentGrid.hudDamageType;
  if (d.screenshot && (d.itemType === 16 || d.inventory?.tierType === 6)) out.shot = d.screenshot;
  if (d.equippingBlock?.ammoType) out.ammo = d.equippingBlock.ammoType;
  if (d.equippingBlock?.equipableItemSetHash) out.set = d.equippingBlock.equipableItemSetHash;
  if (d.plug) {
    out.pc = d.plug.plugCategoryIdentifier || '';
    out.cost = d.plug.energyCost?.energyCost || 0;
    out.cap = d.plug.energyCapacity?.capacityValue || 0;
  }
  // Stat changes on plugs (fragments like Ember of Empyrean: -10 Health), by armor stat name
  if (d.itemType === 19 && d.investmentStats?.length) {
    const SN = { 144602215: 'Super', 392767087: 'Health', 1735777505: 'Grenade', 1943323491: 'Class', 2996146975: 'Weapons', 4244567218: 'Melee' };
    const st = {};
    for (const x of d.investmentStats) if (SN[x.statTypeHash] && x.value) st[SN[x.statTypeHash]] = x.value;
    if (Object.keys(st).length) out.stats = st;
  }
  if (d.perks?.length) out.perks = d.perks.map((p) => p.perkHash);
  if (d.sockets?.socketEntries) {
    out.sockets = d.sockets.socketEntries.map((s) => ({
      plugSet: s.reusablePlugSetHash || 0,
      randomSet: s.randomizedPlugSetHash || 0,
      initial: s.singleInitialItemHash || 0,
    }));
  }
  return out;
}

async function fetchJson(path, onProgress, label) {
  onProgress?.(`Downloading ${label}...`);
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`Could not download ${label} (HTTP ${res.status})`);
  return res.json();
}

export async function loadManifest(onProgress) {
  const info = await api('/Destiny2/Manifest/', { auth: false });
  const version = info.version + ':' + SCHEMA;
  const cached = await getBig('manifest');
  const paths = info.jsonWorldComponentContentPaths.en;
  if (cached && cached.version === version) {
    if (!cached.keywords) { // added later: fetch just the keyword glossary
      cached.keywords = await loadKeywords(paths, onProgress);
      await setBig('manifest', cached);
    }
    return cached;
  }

  // Inventory items: huge, so trim immediately and let the raw copy go.
  const items = {};
  {
    const raw = await fetchJson(paths.DestinyInventoryItemDefinition, onProgress, 'item database (big, first time only)');
    onProgress?.('Processing items...');
    for (const key in raw) {
      const d = raw[key];
      if (KEEP_TYPES.has(d.itemType) || d.plug) items[d.hash] = trimItem(d);
    }
  }

  const perks = {};
  const perkNames = {};
  {
    const raw = await fetchJson(paths.DestinySandboxPerkDefinition, onProgress, 'perk text');
    for (const key in raw) {
      const p = raw[key];
      const desc = p.displayProperties?.description;
      if (desc) perks[p.hash] = desc;
      if (desc && p.displayProperties?.name) perkNames[p.hash] = p.displayProperties.name;
    }
  }

  // Armor set bonuses (2-piece / 4-piece perks)
  const sets = {};
  if (paths.DestinyEquipableItemSetDefinition) {
    const raw = await fetchJson(paths.DestinyEquipableItemSetDefinition, onProgress, 'armor sets');
    for (const key in raw) {
      const s = raw[key];
      sets[s.hash] = {
        hash: s.hash,
        name: s.displayProperties?.name || 'Armor set',
        icon: s.displayProperties?.icon || '',
        perks: (s.setPerks || []).map((p) => ({
          count: p.requiredSetCount,
          name: perkNames[p.sandboxPerkHash] || '',
          desc: perks[p.sandboxPerkHash] || '',
        })).sort((a, b) => a.count - b.count),
      };
    }
  }

  const plugSets = {};
  {
    const raw = await fetchJson(paths.DestinyPlugSetDefinition, onProgress, 'mod lists');
    for (const key in raw) {
      const s = raw[key];
      plugSets[s.hash] = (s.reusablePlugItems || []).map((p) => p.plugItemHash);
    }
  }

  const stats = {};
  {
    const raw = await fetchJson(paths.DestinyStatDefinition, onProgress, 'stat names');
    for (const key in raw) {
      const st = raw[key];
      if (st.displayProperties?.name) stats[st.hash] = st.displayProperties.name;
    }
  }

  const keywords = await loadKeywords(paths, onProgress);
  const manifest = { version, items, perks, plugSets, sets, stats, keywords };
  onProgress?.('Saving to device...');
  await setBig('manifest', manifest);
  return manifest;
}

// Game keyword glossary (Jolt, Scorch, Ionic Trace...): what each one actually does.
async function loadKeywords(paths, onProgress) {
  const out = {};
  if (!paths.DestinyTraitDefinition) return out;
  try {
    const raw = await fetchJson(paths.DestinyTraitDefinition, onProgress, 'keyword glossary');
    for (const key in raw) {
      const t = raw[key];
      const name = t.displayProperties?.name;
      const desc = t.displayProperties?.description;
      if (name && desc && !out[name.toLowerCase()]) out[name.toLowerCase()] = { name, desc, icon: t.displayProperties?.icon || '' };
    }
  } catch (e) { console.warn('keywords', e); }
  return out;
}

// Full text of a plug or item: its description plus its perk descriptions.
export function fullText(manifest, hash) {
  const d = manifest.items[hash];
  if (!d) return '';
  const parts = [d.desc];
  for (const p of d.perks || []) if (manifest.perks[p]) parts.push(manifest.perks[p]);
  return parts.filter(Boolean).join(' ');
}
