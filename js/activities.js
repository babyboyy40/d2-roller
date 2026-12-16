// Curated raid and dungeon encounter data. Bungie's API doesn't describe what an encounter
// demands, so this is hand-researched. Each encounter says what the job is, from 0 to 1:
//   dps      = single-target boss damage
//   adclear  = lots of enemies / priority targets
//   survival = staying alive, mechanics under pressure
// plus weapon types to prefer or avoid, exotics guides name, and short notes.
// To add an activity: copy one block, fill it in, add the source link. Nothing else to change.

export const ROTATION_NOTE = 'Last featured rotation I could confirm (Dec 8 to 15, 2026): Vault of Glass, Salvation\'s Edge, Ghosts of the Deep, The Shattered Throne.';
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
  // ---- Raids (release order). Encounter lists from Destinypedia/guides; jobs are judgment calls.
  {
    id: 'last-wish', name: 'Last Wish', type: 'Raid', source: 'https://www.destinypedia.com/Last_Wish',
    encounters: [
      { id: 'kalli', name: 'Kalli, the Corrupted', jobs: { dps: 1, adclear: 0.5, survival: 0.4 },
        notes: 'Plates by symbol, Taken Knights and Ogres, then stand on plates to survive Kalli\'s wipe. Damage phases are short.' },
      { id: 'shuro-chi', name: 'Shuro Chi, the Corrupted', jobs: { dps: 0.9, adclear: 0.7, survival: 0.5 },
        notes: 'Song puzzle and Taken adds between damage phases.' },
      { id: 'morgeth', name: 'Morgeth, the Spirekeeper', jobs: { dps: 1, adclear: 0.6, survival: 0.4 },
        notes: 'Ogres feed stacks and keep the add pressure up, then damage Morgeth.' },
      { id: 'vault', name: 'The Vault', jobs: { adclear: 1, survival: 0.5 },
        notes: 'Three-room symbol encounter. Knights, Ogres and Psions everywhere; clearing fast is the job.' },
      { id: 'riven', name: 'Riven of a Thousand Voices', jobs: { dps: 1, survival: 0.6, adclear: 0.5 },
        notes: 'Eye callouts and Ogres, then crit damage on Riven\'s mouth. Long, precise damage phases.',
        prefer: ['Sniper Rifle', 'Linear Fusion Rifle'] },
      { id: 'queenswalk', name: 'Queenswalk', jobs: { survival: 0.9, adclear: 0.8 },
        notes: 'Carry the heart through Taken. Survival and clearing the path matter, no boss.' },
    ],
  },
  {
    id: 'garden-of-salvation', name: 'Garden of Salvation', type: 'Raid', source: 'https://www.destinypedia.com/Garden_of_Salvation',
    encounters: [
      { id: 'evade', name: 'Evade the Consecrated Mind', jobs: { survival: 1, adclear: 0.6 },
        notes: 'Chase the Consecrated Mind through the Grove with Cyclopes shooting you. Movement and survival.' },
      { id: 'summon', name: 'Summon the Consecrated Mind', jobs: { adclear: 1, survival: 0.5 },
        notes: 'Tether link and hold plates against Minotaurs and Harpies.' },
      { id: 'consecrated', name: 'Consecrated Mind', jobs: { dps: 1, adclear: 0.5, survival: 0.4 },
        notes: 'Break the eyes with tether, then damage the Consecrated Mind. Mobile boss with a long damage window.' },
      { id: 'sanctified', name: 'Sanctified Mind', jobs: { dps: 1, adclear: 0.7, survival: 0.5 },
        notes: 'Tether eyes plus Vex adds, then damage phases on the Sanctified Mind.' },
    ],
  },
  {
    id: 'deep-stone-crypt', name: 'Deep Stone Crypt', type: 'Raid', source: 'https://www.destinypedia.com/Deep_Stone_Crypt',
    encounters: [
      { id: 'security', name: 'Crypt Security', jobs: { dps: 0.8, adclear: 0.9, survival: 0.4 },
        notes: 'Scanner and Operator break panels, Suppressor stops the fuse burnout. Lots of Fallen adds, short damage on the fuses.' },
      { id: 'atraks', name: 'Atraks-1, Fallen Exo', jobs: { dps: 1, adclear: 0.6, survival: 0.4 },
        notes: 'Split between the station and the ground, Atraks clones to kill. Burst damage on clones matters.' },
      { id: 'descent', name: 'The Descent (Nuclear cores)', jobs: { adclear: 0.9, survival: 0.8, dps: 0.4 },
        notes: 'Pass nuclear cores before they kill you, Operator and Scanner calls, Fallen pressure.' },
      { id: 'taniks', name: 'Taniks, the Abomination', jobs: { dps: 1, survival: 0.6, adclear: 0.5 },
        notes: 'Deposit cores while Taniks chases, then a moving damage phase. Final stand on the last core.' },
    ],
  },
  {
    id: 'vow-of-the-disciple', name: 'Vow of the Disciple', type: 'Raid', source: 'https://www.destinypedia.com/Vow_of_the_Disciple',
    encounters: [
      { id: 'acquisition', name: 'Acquisition', jobs: { adclear: 1, survival: 0.5, dps: 0.3 },
        notes: 'Symbols inside and outside, Abated Scorn Captains and lots of Scorn. Clear fast.' },
      { id: 'caretaker', name: 'The Caretaker', jobs: { dps: 0.9, survival: 0.8, adclear: 0.6 },
        notes: 'Runners climb floors, stunners hit the Caretaker\'s knees, then damage. Very mobile boss.' },
      { id: 'exhibition', name: 'Exhibition', jobs: { adclear: 1, survival: 0.6 },
        notes: 'Portal symbol hunting, Glyphkeepers and Hydras. Add clear and moving between rooms.' },
      { id: 'rhulk', name: 'Rhulk, Disciple of the Witness', jobs: { dps: 1, survival: 0.7, adclear: 0.4 },
        notes: 'Mechanics on plates, then a long damage phase on Rhulk with heavy single-target damage.',
        prefer: ['Linear Fusion Rifle', 'Sniper Rifle', 'Rocket Launcher'] },
    ],
  },
  {
    id: 'kings-fall', name: "King's Fall", type: 'Raid', source: "https://www.destinypedia.com/King%27s_Fall_(Destiny_2)",
    encounters: [
      { id: 'totems', name: 'Totems', jobs: { adclear: 1, survival: 0.5 },
        notes: 'Pass Brand stacks between totems while clearing Hive.' },
      { id: 'warpriest', name: 'The Warpriest', jobs: { dps: 1, adclear: 0.6, survival: 0.4 },
        notes: 'Plate order, Glyph and Aura, then damage while standing in the Aura.' },
      { id: 'golgoroth', name: 'Golgoroth', jobs: { dps: 1, survival: 0.6, adclear: 0.4 },
        notes: 'Take Golgoroth\'s gaze, stand in the pool for damage. Stand-still damage with rockets or linears.',
        prefer: ['Rocket Launcher', 'Linear Fusion Rifle', 'Grenade Launcher'] },
      { id: 'daughters', name: 'Daughters of Oryx', jobs: { dps: 1, survival: 0.6, adclear: 0.4 },
        notes: 'Torn Between Two Worlds on plates, then burst both Daughters.' },
      { id: 'oryx', name: 'Oryx, the Taken King', jobs: { dps: 1, adclear: 0.7, survival: 0.6 },
        notes: 'Plates, Light Eaters, Blight and Ogres, then a long damage phase on Oryx\'s chest.' },
    ],
  },
  {
    id: 'root-of-nightmares', name: 'Root of Nightmares', type: 'Raid', source: 'https://www.destinypedia.com/Root_of_Nightmares',
    encounters: [
      { id: 'cataclysm', name: 'Cataclysm', jobs: { adclear: 1, survival: 0.5 },
        notes: 'Light and Dark nodes with plenty of Cabal and Vex adds.' },
      { id: 'scission', name: 'Scission', jobs: { adclear: 0.9, survival: 0.5, dps: 0.4 },
        notes: 'Team splits across two sides for nodes while clearing adds.' },
      { id: 'explicator', name: 'Macrocosm (Explicator)', jobs: { dps: 1, adclear: 0.5, survival: 0.4 },
        notes: 'Planet alignment, then damage on the Explicator.' },
      { id: 'nezarec', name: 'Nezarec, Final God of Pain', jobs: { dps: 1, survival: 0.7, adclear: 0.5 },
        notes: 'Pass Light and Dark, then a long damage phase on Nezarec with lots of chasing.' },
    ],
  },
  {
    id: 'crotas-end', name: "Crota's End", type: 'Raid', source: "https://www.destinypedia.com/Crota%27s_End_(Destiny_2)",
    encounters: [
      { id: 'abyss', name: 'The Abyss', jobs: { survival: 1, adclear: 0.6 },
        notes: 'Darkness run with the Lamp, Thralls and Knights in the way.' },
      { id: 'bridge', name: 'The Bridge', jobs: { adclear: 1, survival: 0.6 },
        notes: 'Sword bearer crosses, everyone else clears Knights, Wizards and Ogres.' },
      { id: 'ir-yut', name: 'Ir Yût, the Deathsinger', jobs: { adclear: 0.9, dps: 0.8, survival: 0.5 },
        notes: 'Wizards and Ogres, then burst Ir Yût before the Deathsong finishes.' },
      { id: 'crota', name: 'Crota, Son of Oryx', jobs: { dps: 1, survival: 0.6, adclear: 0.5 },
        notes: 'Chalice for healing, swordbearer drops Crota\'s shield, then damage.' },
    ],
  },
  {
    id: 'desert-perpetual', name: 'The Desert Perpetual', type: 'Raid', source: 'https://thegamepost.com/destiny-2-desert-perpetual-raid-guide/',
    encounters: [
      { id: 'iatros', name: 'Iatros, Inward-Turned', jobs: { dps: 0.9, adclear: 0.8, survival: 0.5 },
        notes: 'Kill Minotaurs for Chronos, deposit in the Hourglass, climb the matching platforms, then damage. Any of the first three bosses can come first.' },
      { id: 'agraios', name: 'Agraios, Inherent', jobs: { dps: 0.9, adclear: 0.7, survival: 0.6 },
        notes: 'Boss splits into three with Cyclical, Absolute and Constant buffs. A big Hydra, Minotaurs and Wyverns.' },
      { id: 'epoptes', name: 'Epoptes, Lord of Quanta', jobs: { dps: 0.9, adclear: 0.7, survival: 0.5 },
        notes: 'Two players shoot eyes in side rooms on callouts. Goblins, Fanatics, Minotaurs and Time Magistrate Cyclops.' },
      { id: 'koregos', name: 'Koregos, the Worldline', jobs: { dps: 1, survival: 0.7, adclear: 0.6 },
        notes: 'Kill three Hydras, break the boss\'s weapons, deposit Chronons, then a final stand. Guide suggests Tractor Cannon for the Chronon runner.',
        exotics: ['Tractor Cannon'] },
    ],
  },
  // ---- Dungeons (release order)
  {
    id: 'pit-of-heresy', name: 'Pit of Heresy', type: 'Dungeon', source: 'https://www.destinypedia.com/Pit_of_Heresy',
    encounters: [
      { id: 'necropolis', name: 'Necropolis', jobs: { adclear: 1, survival: 0.4 },
        notes: 'Opening room: clear the Hive that pours in.' },
      { id: 'chamber', name: 'Chamber of Suffering', jobs: { adclear: 1, survival: 0.6, dps: 0.3 },
        notes: 'Swords from Knights to break shields on three sides. Constant Hive adds.' },
      { id: 'harrows', name: 'The Harrows', jobs: { survival: 1, adclear: 0.5 },
        notes: 'Maze traversal. Movement and staying alive.' },
      { id: 'zulmak', name: 'Zulmak, Instrument of Torment', jobs: { dps: 1, adclear: 0.9, survival: 0.6 },
        notes: 'Hold Essence of Hate and Essence of Spite with swords, then damage Zulmak. Lots of Hive in a small arena.' },
    ],
  },
  {
    id: 'prophecy', name: 'Prophecy', type: 'Dungeon', source: 'https://www.destinypedia.com/Prophecy',
    encounters: [
      { id: 'phalanx', name: 'Phalanx Echo', jobs: { dps: 1, adclear: 0.7, survival: 0.5 },
        notes: 'Light and Dark motes, cube shockwaves knock you around. Long chase-style damage.' },
      { id: 'hexahedron', name: 'The Hexahedron', jobs: { adclear: 0.8, survival: 0.9 },
        notes: 'Cube rooms rotating, Taken and floor hazards. Survival and add clear.' },
      { id: 'kell', name: 'Kell Echo', jobs: { dps: 1, adclear: 0.6, survival: 0.6 },
        notes: 'Light and Dark mechanics, then a far-range damage phase.',
        prefer: ['Sniper Rifle', 'Linear Fusion Rifle'] },
    ],
  },
  {
    id: 'grasp-of-avarice', name: 'Grasp of Avarice', type: 'Dungeon', source: 'https://www.destinypedia.com/Grasp_of_Avarice',
    encounters: [
      { id: 'loot-cave', name: 'Loot Cave', jobs: { adclear: 1, survival: 0.4 },
        notes: 'Tons of Fallen and Hive pouring out. Pure add clear.' },
      { id: 'phry-zhia', name: "Phry'zhia the Insatiable", jobs: { dps: 1, adclear: 0.8, survival: 0.5 },
        notes: 'Engram bombs on the Ogre while Hive swarm the room. Big close-to-medium target.' },
      { id: 'fallen-shield', name: 'Fallen Shield', jobs: { adclear: 1, survival: 0.6 },
        notes: 'Fallen and Shanks guarding a shield. Big add clear.' },
      { id: 'avarokk', name: 'Avarokk, the Covetous', jobs: { dps: 1, adclear: 0.7, survival: 0.6 },
        notes: 'Fallen mechanics with lots of adds, then damage phases on the boss.' },
    ],
  },
  {
    id: 'duality', name: 'Duality', type: 'Dungeon', source: 'https://www.destinypedia.com/Duality',
    encounters: [
      { id: 'gahlran', name: "Gahlran's Deception", jobs: { dps: 1, adclear: 0.6, survival: 0.5 },
        notes: 'Swap between real world and Nightmare to find the real Gahlran, then a short, burst damage phase.' },
      { id: 'vault', name: 'The Vault (Bells)', jobs: { adclear: 1, survival: 0.6 },
        notes: 'Ring the bells, kill Nightmare guards in the Vault. Add-heavy.' },
      { id: 'caiatl', name: 'Unyielding Caiatl', jobs: { dps: 1, survival: 0.7, adclear: 0.5 },
        notes: 'Bell ringing and Unstoppable Psion boss adds, then burst damage on Caiatl.' },
    ],
  },
  {
    id: 'spire-of-the-watcher', name: 'Spire of the Watcher', type: 'Dungeon', source: 'https://www.destinypedia.com/Spire_of_the_Watcher',
    encounters: [
      { id: 'ascent', name: 'Ascent', jobs: { adclear: 0.8, survival: 0.8 },
        notes: 'Climb the Spire while Arc power and Vex adds push you.' },
      { id: 'akelous', name: 'Akelous, the Siren\'s Current', jobs: { dps: 1, adclear: 0.5, survival: 0.5 },
        notes: 'Power nodes and Vex adds, then damage phases on Akelous.' },
      { id: 'persys', name: 'Persys, Primordial Ruin', jobs: { dps: 1, adclear: 0.5, survival: 0.6 },
        notes: 'Power nodes and Vex adds, then damage phases on Persys.' },
    ],
  },
  {
    id: 'warlords-ruin', name: "Warlord's Ruin", type: 'Dungeon', source: "https://www.destinypedia.com/Warlord%27s_Ruin",
    encounters: [
      { id: 'rathil', name: 'Rathil, Scion of Ruin', jobs: { dps: 1, adclear: 0.6, survival: 0.5 },
        notes: 'Mechanics with Scorn adds, then damage Rathil.' },
      { id: 'locus', name: 'Locus of Wailing Grief', jobs: { dps: 1, adclear: 0.8, survival: 0.6 },
        notes: 'Lots of adds around a big boss, then damage.' },
      { id: 'hefnd', name: "Hefnd's Vengeance", jobs: { dps: 1, adclear: 0.7, survival: 0.7 },
        notes: 'Final boss: mechanics under pressure, then damage phases on Hefnd.' },
    ],
  },
  {
    id: 'vespers-host', name: "Vesper's Host", type: 'Dungeon', source: 'https://thegamepost.com/destiny-2-vespers-host-dungeon-guide/',
    encounters: [
      { id: 'activation', name: 'Activation', jobs: { adclear: 1, survival: 0.6, dps: 0.3 },
        notes: 'Scanner and Operator panels in three rooms, carry Nuclear Cores, kill the Brig after each deposit. Guide: crowd control for runs, burst for Brigs.' },
      { id: 'raneiks', name: 'Raneiks Unified', jobs: { dps: 1, adclear: 0.7, survival: 0.5 },
        notes: 'Split Raneiks into Servitors, shoot matching panels, then damage. Guide suggests Thundercrash or Nova Bomb, Parasite, Dragon\'s Breath; Shank phase with Silence and Squall.',
        exotics: ['Parasite', "Dragon's Breath"] },
      { id: 'puppeteer', name: 'The Corrupted Puppeteer', jobs: { dps: 1, survival: 0.8, adclear: 0.5 },
        notes: 'Suppressor strips Puppet shields, then panels and Nuclear Cores. Moving damage phase; guide suggests grenade launchers, rockets, snipers.',
        prefer: ['Grenade Launcher', 'Rocket Launcher', 'Sniper Rifle'] },
    ],
  },
  {
    id: 'sundered-doctrine', name: 'Sundered Doctrine', type: 'Dungeon', source: 'https://thegamepost.com/destiny-2-sundered-doctrine-dungeon-guide/',
    encounters: [
      { id: 'riddle', name: 'Riddle', jobs: { adclear: 1, survival: 0.5, dps: 0.3 },
        notes: 'Rotate lenses to aim a beam at the right symbol. Subjugators, Truthspeaker Grim, Tormentors on mistakes. Guide likes Queensbreaker for blinding rooms.',
        exotics: ['Queensbreaker'] },
      { id: 'zoetic-lockset', name: 'Zoetic Lockset', jobs: { dps: 1, adclear: 0.6, survival: 0.5 },
        notes: 'Spin the wheels for three Stops and a Kill, then damage the Shriekers. Guide suggests Sleeper Simulant, Grand Overture, snipers, Anarchy, Well.',
        exotics: ['Sleeper Simulant', 'Grand Overture', 'Anarchy'], prefer: ['Sniper Rifle', 'Linear Fusion Rifle'] },
      { id: 'kerrev', name: 'Kerrev, the Erased', jobs: { dps: 1, survival: 0.8, adclear: 0.4 },
        notes: 'Riddle truths and lies, beams, Unwritten Attendants, then damage. Strand resist mod; avoid melee builds (suspend). Guide: linear fusions, Queensbreaker, grenade launchers, Grand Overture.',
        exotics: ['Queensbreaker', 'Grand Overture'], prefer: ['Linear Fusion Rifle', 'Grenade Launcher'], avoid: ['Sword'], mods: ['strand resistance'] },
    ],
  },
  {
    id: 'equilibrium', name: 'Equilibrium', type: 'Dungeon', source: 'https://thegamepost.com/destiny-2-equilibrium-dungeon-guide',
    encounters: [
      { id: 'harvester', name: 'Harvester', jobs: { adclear: 1, survival: 0.6, dps: 0.3 },
        notes: 'Build Shadow Novice to break shields, bait Nameless Apprentices into the satellite arrays, Sparrow runs. Gladiators and Behemoth Walkers.' },
      { id: 'harrow', name: 'Harrow, Dredgen-Apprentice', jobs: { dps: 0.9, adclear: 0.7, survival: 0.7 },
        notes: 'Activate Taken panels, take cover from his charged blast, bait him into holes to strip his shield. Centurions and turrets at the end.' },
      { id: 'sere', name: 'Dredgen Sere', jobs: { dps: 1, survival: 0.8, adclear: 0.6 },
        notes: 'Kill Nameless Apprentices and destroy five Taken orbs within the timer, then damage. Shoot his hands to stun the lightning cast; Arc floor after damage.' },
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
