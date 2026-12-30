// Turns Bungie's raw profile response into a simple list of items.

export const BUCKETS = {
  kinetic: 1498876634,
  energy: 2465295065,
  power: 953998645,
  helmet: 3448274439,
  arms: 3551918588,
  chest: 14239492,
  legs: 20886954,
  classItem: 1585787867,
  subclass: 3284755031,
};
export const WEAPON_BUCKETS = [BUCKETS.kinetic, BUCKETS.energy, BUCKETS.power];
export const ARMOR_BUCKETS = [BUCKETS.helmet, BUCKETS.arms, BUCKETS.chest, BUCKETS.legs, BUCKETS.classItem];
export const SLOT_NAMES = {
  [BUCKETS.kinetic]: 'Kinetic', [BUCKETS.energy]: 'Energy', [BUCKETS.power]: 'Power',
  [BUCKETS.helmet]: 'Helmet', [BUCKETS.arms]: 'Arms', [BUCKETS.chest]: 'Chest',
  [BUCKETS.legs]: 'Legs', [BUCKETS.classItem]: 'Class item',
};
export const CLASS_NAMES = ['Titan', 'Hunter', 'Warlock'];
// Armor 3.0 stats
export const ARMOR_STATS = ['Weapons', 'Health', 'Class', 'Grenade', 'Super', 'Melee'];

export const DAMAGE = { 1: 'kinetic', 2: 'arc', 3: 'solar', 4: 'void', 6: 'stasis', 7: 'strand' };

// Kill tracker objective hashes (from DIM's known-values list)
const KILL_TRACKER_OBJECTIVES = new Set([
  1501870536, 2439952408, 74070459, 890482414, 90275515, 2579044636,
  73837075, 345540971, 3387796140, 2109364169,
]);

export function buildInventory(profile, manifest) {
  const comps = profile.itemComponents || {};
  const instances = comps.instances?.data || {};
  const sockets = comps.sockets?.data || {};
  const reusable = comps.reusablePlugs?.data || {};
  const plugObjectives = comps.plugObjectives?.data || {};
  const itemStats = comps.stats?.data || {};
  const statNames = manifest.stats || {};

  const characters = Object.values(profile.characters?.data || {})
    .sort((a, b) => new Date(b.dateLastPlayed) - new Date(a.dateLastPlayed))
    .map((c) => ({
      id: c.characterId,
      classType: c.classType,
      className: CLASS_NAMES[c.classType] || 'Guardian',
      light: c.light,
      emblem: c.emblemBackgroundPath,
    }));

  const items = [];
  const add = (raw, owner, equipped) => {
    if (!raw.itemInstanceId) return;
    const def = manifest.items[raw.itemHash];
    if (!def || ![2, 3, 16].includes(def.type)) return;
    const id = raw.itemInstanceId;
    const inst = instances[id] || {};
    const state = raw.state || 0;

    let kills = 0;
    const objs = plugObjectives[id]?.objectivesPerPlug || {};
    for (const list of Object.values(objs)) {
      for (const o of list) {
        if (KILL_TRACKER_OBJECTIVES.has(o.objectiveHash)) kills = Math.max(kills, o.progress || 0);
      }
    }

    let stats = null;
    if (def.type === 2) {
      stats = {};
      for (const [h, v] of Object.entries(itemStats[id]?.stats || {})) {
        const n = statNames[h];
        if (ARMOR_STATS.includes(n)) stats[n] = v.value || 0;
      }
    }

    items.push({
      id,
      stats,
      hash: raw.itemHash,
      def,
      name: def.name,
      bucket: def.bucket,
      owner,                // 'vault' or a characterId
      equipped,
      exotic: def.tier === 6,
      classType: def.classType,
      damage: inst.damageType || def.dmg || 0,
      power: inst.primaryStat?.value || 0,
      gearTier: inst.gearTier || 0,
      energy: inst.energy || null,
      locked: Boolean(state & 1),
      masterwork: Boolean(state & 4),
      crafted: Boolean(state & 8),   // crafted and enhanced weapons share this flag
      adept: def.adept,
      holo: def.holo,
      kills,
      sockets: (sockets[id]?.sockets || []).map((s) => ({ plug: s.plugHash || 0, enabled: s.isEnabled, visible: s.isVisible })),
      reusable: reusable[id]?.plugs || {},  // socketIndex -> [{plugItemHash, canInsert, enabled}]
    });
  };

  for (const raw of profile.profileInventory?.data?.items || []) add(raw, 'vault', false);
  for (const [cid, inv] of Object.entries(profile.characterInventories?.data || {})) {
    for (const raw of inv.items) add(raw, cid, false);
  }
  for (const [cid, inv] of Object.entries(profile.characterEquipment?.data || {})) {
    for (const raw of inv.items) add(raw, cid, true);
  }

  // Unlocked plugs (shaders, ornaments, mods) shared across the account or per character
  const plugAvail = (comp) => {
    const out = {};
    for (const [setHash, plugs] of Object.entries(comp?.plugs || {})) {
      out[setHash] = plugs.filter((p) => p.canInsert).map((p) => p.plugItemHash);
    }
    return out;
  };
  const profilePlugs = plugAvail(profile.profilePlugSets?.data);
  const characterPlugs = {};
  for (const [cid, comp] of Object.entries(profile.characterPlugSets?.data || {})) characterPlugs[cid] = plugAvail(comp);

  return { characters, items, profilePlugs, characterPlugs };
}

// All perk/plug names an item has or can switch to. Used for wishlist matching
// and synergy text.
export function plugHashesOf(item) {
  const set = new Set();
  for (const s of item.sockets) if (s.plug) set.add(s.plug);
  for (const list of Object.values(item.reusable)) for (const p of list) set.add(p.plugItemHash);
  return set;
}

// Unlocked plugs for a plug set (character-scoped first, then account-wide). null = unknown.
export function availablePlugs(inv, charId, plugSetHash) {
  const a = inv.characterPlugs?.[charId]?.[plugSetHash];
  const b = inv.profilePlugs?.[plugSetHash];
  if (!a && !b) return null;
  return [...new Set([...(a || []), ...(b || [])])];
}

// A stand-in for an exotic armor piece you don't have, built from the game database. A posted build
// (Solid Builds) still needs to know what its exotic does; the piece itself is never worn or equipped.
export function standInExotic(name, classType, manifest) {
  const norm = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const def = Object.values(manifest.items).filter((d) => d.type === 2 && d.tier === 6 && norm(d.name) === norm(name) && (d.classType === classType || d.classType === 3))
    .sort((a, b) => (b.sockets?.length || 0) - (a.sockets?.length || 0))[0];
  if (!def) return null;
  return { id: `standin-${def.hash}`, standIn: true, stats: {}, hash: def.hash, def, name: def.name, bucket: def.bucket, owner: 'vault', equipped: false, exotic: true,
    classType, damage: 0, power: 0, gearTier: 0, energy: null, locked: false, masterwork: false, crafted: false, adept: false, holo: false, kills: 0,
    sockets: (def.sockets || []).map((x) => ({ plug: x.initial || 0, enabled: true, visible: true })), reusable: {} };
}
