// Gives each rolled build an iconic name based on what it is going for:
// element flavor + the main keyword the pieces share (or the stat it leans on).
// Same build always gets the same name.

const ADJ = {
  solar: ['Emberfall', 'Sunbreak', 'Cinderborn', 'Dawnfire', 'Ashen', 'Pyrelight', 'Solstice'],
  arc: ['Stormcall', 'Thunderborn', 'Livewire', 'Voltaic', 'Skyfracture', 'Tempest', 'Highvolt'],
  void: ['Nullborn', 'Hollowstar', 'Eventide', 'Abyssal', 'Starless', 'Umbral', 'Voidheart'],
  stasis: ['Rimefrost', 'Glacial', 'Winterbound', 'Frostglass', 'Coldheart', 'Shardveil', 'Iceborne'],
  strand: ['Loomwoven', 'Threadbound', 'Wildweave', 'Tanglewood', 'Silkstrike', 'Greenwire', 'Spindle'],
  prismatic: ['Prismal', 'Twilit', 'Lightfractured', 'Chromatic', 'Kaleid', 'Paradox', 'Spectral'],
  kinetic: ['Iron', 'Gunmetal', 'Steelborn'],
};

// keyword -> title nouns
const NOUNS = [
  [/scorch|ignit|incinerat/, ['Immolator', 'Pyreking', 'Firebrand', 'Inferno']],
  [/radiant/, ['Herald', 'Lumen', 'Beacon']],
  [/restoration|cure|heal/, ['Saint', 'Lifeward', 'Everflame', 'Undying']],
  [/jolt|ionic|amplified|bolt/, ['Conduit', 'Arclord', 'Stormbringer', 'Lightning Rod']],
  [/blind/, ['Flashpoint', 'Blinder', 'Glare']],
  [/volatile|explo|detonat/, ['Detonator', 'Chainbreaker', 'Powderkeg']],
  [/devour/, ['Devourer', 'Maw', 'Glutton']],
  [/weaken/, ['Hexer', 'Unmaker', 'Witherer']],
  [/suppress/, ['Silencer', 'Hushblade', 'Muzzle']],
  [/invisib/, ['Phantom', 'Wraith', 'Ghostwalk']],
  [/overshield|void overshield|barrier|woven mail|frost armor/, ['Bulwark', 'Aegis', 'Ironwall']],
  [/shatter|freez|crystal|slow/, ['Shatterer', 'Glacier', 'Winterking', 'Frostwarden']],
  [/sever/, ['Executioner', 'Reaver', 'Cutter']],
  [/suspend/, ['Puppeteer', 'Hangman', 'Marionette']],
  [/unravel|tangle|threadling/, ['Unweaver', 'Broodmother', 'Snarer', 'Spinner']],
  [/transcend/, ['Ascendant', 'Paragon', 'Equinox']],
  [/grenade/, ['Grenadier', 'Bombardier']],
  [/melee|finisher/, ['Brawler', 'Knuckle', 'Pugilist']],
  [/super/, ['Ascendant', 'Paragon']],
  [/orb|surge|siphon/, ['Orbweaver', 'Wellspring']],
];
const STAT_NOUNS = {
  Grenade: ['Grenadier', 'Bombardier', 'Demolisher'],
  Melee: ['Brawler', 'Pugilist', 'Knuckle'],
  Class: ['Tactician', 'Vanguard', 'Pathfinder'],
  Super: ['Ascendant', 'Paragon', 'Overlord'],
  Weapons: ['Gunslinger', 'Deadeye', 'Marksman'],
  Health: ['Undying', 'Juggernaut', 'Immortal'],
};
const PVP_TAILS = ['of the Crucible', 'of the Trials', 'of the Lighthouse'];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (list, h, salt) => list[(h >>> salt) % list.length];

export function buildName(b) {
  if (!b) return '';
  const seed = hash([b.exoticName, b.element, ...(b.subclass?.aspects || []).map((a) => a.name), ...(b.subclass?.fragments || []).map((f) => f.name), b.mode].join('|'));
  const adj = pick(ADJ[b.element] || ADJ.prismatic, seed, 0);
  let nouns = null;
  for (const l of b.links || []) {
    const hit = NOUNS.find(([re]) => re.test(l.word.toLowerCase()));
    if (hit) { nouns = hit[1]; break; }
  }
  if (!nouns) nouns = STAT_NOUNS[b.statOrder?.[0]] || ['Wanderer'];
  const noun = pick(nouns, seed, 5);
  const name = `${adj} ${noun}`;
  return b.mode === 'pvp' ? `${name} ${pick(PVP_TAILS, seed, 9)}` : name;
}

// Short "what it does" line under the name: the shared keywords + the stat it leans on.
export function buildTagline(b) {
  if (!b) return '';
  const kt = b.keyTheme?.label;
  const words = (b.links || []).map((l) => l.word.replace(/\b\w/g, (c) => c.toUpperCase())).filter((w) => !kt || w.toLowerCase() !== kt.toLowerCase()).slice(0, kt ? 2 : 3);
  const lead = b.statOrder?.[0];
  const bits = [];
  if (kt) bits.push(`${kt} theme`);
  if (words.length) bits.push(words.join(' + '));
  if (lead) bits.push(`${lead} focus`);
  bits.push(b.exoticName);
  return bits.join(' · ');
}
