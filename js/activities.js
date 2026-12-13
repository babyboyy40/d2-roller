// Curated raid and dungeon encounter data. Bungie's API doesn't describe what an encounter
// demands, so this is hand-researched. Each encounter says what the job is, from 0 to 1:
//   dps      = single-target boss damage
//   adclear  = lots of enemies / priority targets
//   survival = staying alive, mechanics under pressure
// plus weapon types to prefer or avoid, exotics guides name, and short notes.
// To add an activity: copy one block, fill it in, add the source link. Nothing else to change.

export const ROTATION_NOTE = 'Featured this week (Dec 8 to 15, 2026): Vault of Glass, Salvation\'s Edge, Ghosts of the Deep, The Shattered Throne.';
export const ROTATION_SOURCE = 'https://kyberscorner.com/destiny2/weekly-featured-raids-and-dungeons/';

export const ACTIVITIES = [
  {
    id: 'salvations-edge',
    name: "Salvation's Edge",
    type: 'Raid',
    featured: true,
    source: 'https://progameguides.com/destiny/destiny-2-salvations-edge-raid-walkthrough-every-encounter-boss-explained/',
    encounters: [
      { id: 'substratum', name: 'Substratum', jobs: { adclear: 1, survival: 0.5, dps: 0.2 },
        notes: 'Minotaurs spawn Hydras, Overload champions spawn a Tormentor, Subjugators on failure. Clear fast and keep the resonance flow going.',
        champions: ['Overload'] },
      { id: 'dissipation', name: 'Dissipation', jobs: { dps: 1, survival: 0.6, adclear: 0.4 },
        notes: 'Resonance pillars, then a damage phase and a Last Stand you have to survive. Orange-bar Wizard, Phalanx and Ogre.' },
      { id: 'repository', name: 'Repository', jobs: { adclear: 0.8, survival: 0.7, dps: 0.3 },
        notes: 'The first two encounters combined over three rooms. Tormentors guard plate sets.' },
      { id: 'verity', name: 'Verity', jobs: { survival: 0.9, adclear: 0.6, dps: 0.2 },
        notes: 'Shape swapping with Knights, Unstoppable Ogres in the group room. Each player needs unique armor and Ghost shell, so fashion matters here.',
        champions: ['Unstoppable'] },
      { id: 'zenith', name: 'Zenith (The Witness)', jobs: { dps: 1, survival: 0.7, adclear: 0.3 },
        notes: 'Glyph breaking spawns Subjugators, then shoot the Witness chest crit. Well of Radiance suggested. Failing the final stand wipes.',
        exotics: [] },
    ],
  },
  {
    id: 'vault-of-glass',
    name: 'Vault of Glass',
    type: 'Raid',
    featured: true,
    source: 'https://www.yardbarker.com/video_games/articles/destiny_2_vault_of_glass_2026_raid_guide/s1_17456_43911823',
    encounters: [
      { id: 'opening', name: 'Opening the Vault', jobs: { adclear: 1, survival: 0.4 },
        notes: 'Hold three plates. Kill Cyclops fast and Praetorians before they recapture plates.' },
      { id: 'confluxes', name: 'Confluxes', jobs: { adclear: 1, survival: 0.4 },
        notes: 'Wyverns that reach a Conflux wipe the team. Priority targets first, cleanse Marked for Negation in the center.' },
      { id: 'oracles', name: 'Oracles', jobs: { adclear: 0.7, survival: 0.4 },
        notes: 'Shoot Oracles in the called order. Precise, fast-handling weapons help.',
        prefer: ['Scout Rifle', 'Pulse Rifle', 'Hand Cannon'] },
      { id: 'templar', name: 'Templar', jobs: { dps: 1, survival: 0.3, adclear: 0.3 },
        notes: 'Aegis Super breaks the shield, then damage. Break Oracles to avoid being Marked.' },
      { id: 'gorgons', name: 'Gorgon Maze', jobs: { survival: 1 },
        notes: 'Stealth section. The guide suggests Omnioculus Hunter with Trapper\'s Ambush for invisibility.',
        exotics: ['Omnioculus'], words: ['invisib'] },
      { id: 'gatekeepers', name: 'Gatekeepers', jobs: { adclear: 1, survival: 0.4, dps: 0.4 },
        notes: 'Portal teams kill Praetorians and Wyverns, Aegis breaks shields. Constant priority-target clearing.' },
      { id: 'atheon', name: 'Atheon', jobs: { dps: 1, survival: 0.5, adclear: 0.3 },
        notes: 'Portal team cleanses with the Aegis, Oracles in order, then damage phases.' },
    ],
  },
  {
    id: 'ghosts-of-the-deep',
    name: 'Ghosts of the Deep',
    type: 'Dungeon',
    featured: true,
    source: 'https://www.shacknews.com/article/135676/ghosts-of-the-deep-dungeon-guide-destiny-2',
    encounters: [
      { id: 'ritual', name: 'Hive Ritual', jobs: { adclear: 1, survival: 0.4 },
        notes: 'Kill Lightbearers and their Ghosts, imbue statues four times. Unstoppable Ogres on Master.',
        champions: ['Unstoppable (Master)'] },
      { id: 'ecthar', name: 'Ecthar', jobs: { dps: 1, survival: 0.9, adclear: 0.4 },
        notes: 'Well of Radiance almost mandatory. Riskrunner and Arc resistance chest mods recommended. Rockets are a bad idea in the tight damage space.',
        exotics: ['Riskrunner'], avoid: ['Rocket Launcher'], mods: ['arc resistance'] },
      { id: 'simmumah', name: 'Simmumah ur-Nokru', jobs: { dps: 1, survival: 0.8, adclear: 0.6 },
        notes: 'Constant spawns and Lucent Moths. Arbalest drops her shield; rockets (Gjallarhorn plus Legendary rockets) or linear fusions for damage. Well helps, Arc resistance mods recommended.',
        exotics: ['Arbalest', 'Gjallarhorn', "Leviathan's Breath"], prefer: ['Rocket Launcher', 'Linear Fusion Rifle'], mods: ['arc resistance'] },
    ],
  },
  {
    id: 'shattered-throne',
    name: 'The Shattered Throne',
    type: 'Dungeon',
    featured: true,
    source: 'https://www.destinypedia.com/The_Shattered_Throne/Walkthrough',
    encounters: [
      { id: 'labyrinth', name: 'Labyrinth', jobs: { adclear: 1, survival: 0.3 },
        notes: 'Waves of Taken, Hobgoblin snipers, Labyrinth Architect minibosses. Long range helps.',
        prefer: ['Scout Rifle', 'Pulse Rifle', 'Bow', 'Sniper Rifle'] },
      { id: 'traversal', name: 'Catwalks and Thrallway', jobs: { survival: 1, adclear: 0.6 },
        notes: 'Ogre eye blasts knock you off catwalks; the thrallway is slow and endless. Guide suggests Jotunn plus a kinetic bow.',
        exotics: ['Jötunn'], prefer: ['Bow'] },
      { id: 'vorgeth', name: 'Vorgeth', jobs: { dps: 1, adclear: 0.5, survival: 0.4 },
        notes: 'Collect Petitioner\'s Mark from Keeper Wizards, extinguish at the pillars, then damage. Guide suggests a bow for adds, Telesto for Keepers, Spike Grenade launchers for damage, Well or Ward.',
        exotics: ['Telesto'], prefer: ['Bow', 'Grenade Launcher'] },
      { id: 'dul-incaru', name: 'Dul Incaru', jobs: { dps: 0.9, adclear: 0.7, survival: 0.5 },
        notes: 'Psions duplicate if left alive, three Knights drop the damage buff, 45 second damage phase. Guide suggests Whisper of the Worm and Well or Ward.',
        exotics: ['Whisper of the Worm'], prefer: ['Sniper Rifle'] },
    ],
  },
];

export function findEncounter(actId, encId) {
  const act = ACTIVITIES.find((a) => a.id === actId);
  const enc = act?.encounters.find((e) => e.id === encId);
  return act && enc ? { act, enc } : null;
}

// What the roller needs from an encounter
export function encounterProfile(actId, encId) {
  const f = findEncounter(actId, encId);
  if (!f) return null;
  const { enc } = f;
  return {
    label: `${f.act.name} · ${enc.name}`,
    jobs: { dps: 0, adclear: 0, survival: 0, ...enc.jobs },
    prefer: enc.prefer || [],
    avoid: enc.avoid || [],
    exotics: enc.exotics || [],
    words: enc.words || [],
    mods: enc.mods || [],
  };
}

export function jobLabel(jobs) {
  const top = Object.entries(jobs).sort((a, b) => b[1] - a[1]);
  const L = { dps: 'Boss DPS', adclear: 'Add clear', survival: 'Survival' };
  return top.filter(([, v]) => v >= 0.6).map(([k]) => L[k]).join(' + ') || L[top[0][0]];
}
