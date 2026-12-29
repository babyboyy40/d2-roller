// The rulebook for artifact perks: what each one needs before it does anything, and what it gives.
// The same facts, in plain words, are in the "Artifact perk details" tab of the definitions sheet.
// Same tags as js/notes.js. One line per perk; `links` is a list, and any one of them is enough.
//   when     what sets it off ("a|b" = either, "a+b" = both)      gives  what that adds to the build
//   needs    gear: wep, wepel, melee, grenade, super (element), has (names)
//            gun = ONE gun that is both (type and element), legendary = not an exotic
//            "$super" = the element of your Super
//   sub      only on these subclasses        ability  any ability of this element
//   focus    only if the build leans on this stat (Grenade or Melee)
//   only     something the roll can't promise: champion, solo, team, shield, finisher
//   spend    uses up Armor Charge, so it never goes with mods that want it held
//   off      does nothing in game right now
//   rate     how strong it is when it works, 4 (best) to 0. From Endgame Index (d2eg.xyz), community rated
//   stun     the Champion it can stun, worth more in GM when nothing else covers it
const PICKUP_GUN = { trace: 'arc', breach: 'void', firesprite: 'solar', shard: 'stasis', tangle: 'strand' };
const DEBUFFS = { arc: 'jolt|blind', solar: 'scorch', void: 'weaken|volatile|suppress', stasis: 'slow|freeze', strand: 'sever|suspend|unravel' };
const each = (o, f) => Object.entries(o).map(([k, v]) => f(k, v));

const PERKS = {
  'Amped Up': { rate: 1, links: [{ when: 'amplified', gives: ['amplified'], sub: ['arc', 'prismatic'] }] },
  'Anti-Champion Nosecone': { rate: 2, only: 'champion', links: [{ when: 'always', gives: ['wepdmg'], needs: { wep: ['Rocket Launcher'] } }] },
  'Arc Compounding': { rate: 3, links: [{ when: 'blind+kill.wep.arc|hit.arcability', gives: ['wepdmg'] }] },
  'Argent Blade': { rate: 3, spend: true, links: [{ when: 'charge', gives: ['wepdmg'], needs: { wep: ['Sword'] } }] },
  'Argent Ordnance': { rate: 4, spend: true, links: [{ when: 'charge', gives: ['wepdmg'], needs: { wep: ['Rocket Launcher'] } }] },
  'Argent Quiver': { rate: 4, spend: true, links: [{ when: 'charge', gives: ['wepdmg'], needs: { wep: ['Combat Bow'] } }] },
  Armorsmith: { rate: 1, only: 'shield', links: [{ when: 'always', gives: ['resist', 'dmg.melee'] }] },
  'Bad Amplitude': { rate: 0, only: 'champion', links: [{ when: 'hit.arcability', gives: ['jolt'] }] },
  'Blade Stamina': { rate: 2, links: [{ when: 'always', gives: ['ammo'], needs: { wep: ['Sword'] } }] },
  'Blast Radius': { rate: 4, links: [{ when: 'always', gives: ['charge'], needs: { wep: ['Rocket Launcher', 'Grenade Launcher'] } }] },
  'Blinding Jolts': { rate: 4, links: [{ when: 'jolt', gives: ['blind'] }] },
  'Brain Freeze': { rate: 1, links: [{ when: 'freeze', gives: ['slow'] }] },
  'Bricks from Beyond': { rate: 3, links: [{ when: 'kill.wep.void', gives: ['ammo'] }] },
  'Cauterized Darkness': { rate: 3, links: [{ when: 'slow|freeze|sever|suspend|unravel+kill.wep.solar|hit.solarability', gives: ['wepdmg'] }] },
  'Combination Argent Blade': { rate: 2, links: [{ when: 'always', gives: ['wepdmg'], needs: { wep: ['Sword'] } }] },
  'Conductive Cosmic Crystal': { rate: 2, links: [{ when: 'slow|freeze+hit.arcability|hit.voidability', gives: ['dmg.ability'] }] },
  'Conductive Cosmic Needle': { rate: 2, links: [{ when: 'suspend|unravel|sever+hit.arcability|hit.voidability', gives: ['dmg.ability'] }] },
  'Counter Charge': { rate: 2, only: 'champion', links: [{ when: 'always', gives: ['charge'] }] },
  'Counter Energy': { rate: 2, only: 'champion', links: [{ when: 'always', gives: ['en.all'] }] },
  'Creeping Chill': { rate: 2, links: [{ when: 'slow|freeze+kill.stasis', gives: ['slow'] }] }, // its Frost Armor half is a Bungie known issue
  'Crystalline Converter': { rate: 2, links: [
    { when: 'use.class', gives: ['shard'], needs: { wepel: ['stasis'] } },
    { when: 'shard+use.melee', gives: ['crystal'], needs: { melee: ['stasis'] } }] },
  'Curative Orbs': { rate: 4, links: [{ when: 'orb|trace|breach|firesprite|shard|tangle', gives: ['heal'] }] },
  'Debilitating Wave': { rate: 2, only: 'finisher', links: each({ arc: 'blind', void: 'weaken', stasis: 'slow' }, (el, g) => ({ when: 'finisher', gives: [g], needs: { super: [el] } })) },
  'Defibrillating Blast': { rate: 3, links: [{ when: 'bolt', gives: ['jolt', 'heal'] }] },
  Dielectric: { rate: 3, links: [{ when: 'jolt|blind', gives: ['bolt', 'orb', 'heal'] }] },
  "Dragon's Bite": { rate: 1, only: 'shield', links: [
    { when: 'always', gives: ['suspend'], needs: { wepel: ['strand'] } }, { when: 'always', gives: ['freeze'], needs: { wepel: ['stasis'] } }] },
  'Elemental Benevolence': { rate: 3, only: 'team', links: [{ when: 'amplified|bolt|radiant|restoration|cure|devour|overshield|woven|armor|invis', gives: ['en.class'] }] },
  'Elemental Coalescence': { rate: 1, links: each(PICKUP_GUN, (p, el) => ({ when: 'kill', gives: [p], needs: { super: [el] } })) },
  'Elemental Daze': { rate: 2, only: 'champion', links: [{ when: 'always', gives: ['explode'], needs: { wepel: ['arc', 'solar', 'void', 'stasis', 'strand'] } }] },
  'Elemental Orbs: Arc': { rate: 1, links: [{ when: 'kill.wep.arc', gives: ['jolt'] }] },
  // The gun has to match the pickup
  'Elemental Overdrive': { rate: 4, links: each(PICKUP_GUN, (p, el) => ({ when: p, gives: ['wepdmg'], needs: { wepel: [el] } })) },
  'Elemental Siphon': { rate: 2, links: each(PICKUP_GUN, (p, el) => ({ when: 'always', gives: [p], needs: { wepel: ['kinetic', el], super: [el] } })) },
  'Elemental Supercharger': { rate: 4, links: [{ when: 'sever|exhaust', gives: ['en.super'], needs: { wepel: ['$super'] } }] },
  'Energy Acceleration': { rate: 3, stun: 'unstoppable', links: [{ when: 'always', gives: ['explode'], needs: { wep: ['micro-missile weapon'] } }] },
  'Energy Diffusion Substrate': { rate: 3, links: [{ when: 'always', gives: ['resist'] }] },
  'Expanding Abyss': { rate: 2, links: [{ when: 'weaken+kill.wep.void|hit.voidability', gives: ['wepdmg'] }] },
  'Fever and Chill': { rate: 2, links: [
    { when: 'always', gives: ['radiant'], needs: { wepel: ['solar'] } }, { when: 'always', gives: ['armor'], needs: { wepel: ['stasis'] } }] },
  'Fierce Proxemics': { rate: 2, only: 'finisher', links: [{ when: 'finisher', gives: ['en.grenade', 'en.melee'] }] },
  Flashover: { rate: 3, links: [{ when: 'bolt', gives: ['amplified'] }] },
  'Frigid Glare': { rate: 2, links: [{ when: 'armor', gives: ['freeze'], needs: { wepel: ['stasis'] } }] },
  'Frost Renewal': { rate: 2, links: [{ when: 'armor', gives: ['freeze', 'armor'] }] },
  'Gold from Lead': { rate: 3, links: [{ when: 'always', gives: ['ammo'], needs: { ammoel: ['kinetic', 'arc', 'solar', 'void', 'stasis', 'strand'] } }] },
  'Hail The Storm': { rate: 3, links: [{ when: 'crystal', gives: ['slow'] }, { when: 'freeze', gives: ['explode'] }] },
  // One Trace Rifle, and a debuff in that rifle's own element
  'Harsh Refraction': { rate: 3, links: each(DEBUFFS, (el, tags) => ({ when: tags, gives: ['wepdmg'], needs: { gun: { type: ['Trace Rifle'], el: [el] } } })) },
  'Heart of the Flame': { rate: 3, only: 'team', links: [{ when: 'use.super', gives: ['dmg.super'], needs: { super: ['solar'] } }] },
  'Heavy Ordnance Regeneration': { rate: 3, links: [{ when: 'always', gives: ['resist', 'en.grenade', 'en.melee'], needs: { wep: ['Machine Gun', 'Rocket Launcher'] } }] },
  'Hold the Line': { rate: 3, links: [{ when: 'always', gives: ['heal', 'reload'], needs: { wep: ['Machine Gun', 'Glaive'] } }] },
  'Horde Shuttle': { rate: 3, links: [{ when: 'unravel', gives: ['threadling', 'sever'] }] },
  'Improved Unraveling': { rate: 1, links: [{ when: 'unravel', gives: ['boost'] }] },
  'Incendiary Rifle Rounds': { rate: 2, links: [{ when: 'always', gives: ['scorch'], needs: { gun: { type: ['Sniper Rifle'], el: ['solar'] } } }] },
  "Iron Lord's Vigor": { rate: 3, links: [{ when: 'always', gives: ['resist', 'ammo'], needs: { wep: ['Sword'] } }] },
  'Killing Breeze': { rate: 0, links: [{ when: 'always', gives: ['move'] }] },
  'Kindling Trigger': { rate: 2, links: [{ when: 'radiant', gives: ['scorch'], needs: { wepel: ['solar'] } }] },
  'Kinetic Impacts': { rate: 1, stun: 'unstoppable', links: [{ when: 'always', gives: ['reload', 'explode'], needs: { wep: ['Grenade Launcher'] } }] },
  'Kinetic Rupture': { rate: 2, links: [{ when: 'always', gives: ['explode'], needs: { wepel: ['kinetic'] } }] }, // the stun is a Bungie known issue
  'Kinetic Synthesis': { rate: 4, links: [{ when: 'always', gives: ['ammo'], needs: { wepel: ['kinetic'] } }] },
  'Lightning Strikes Twice': { rate: 2, links: [{ when: 'use.grenade', gives: ['en.grenade'], needs: { grenade: ['arc'] } }] },
  // The buff has to match the Super. Low health works too, but nobody plans for that
  'Limit Break': { rate: 4, links: each({ arc: 'amplified|bolt', solar: 'radiant|restoration|cure', void: 'devour|overshield|invis', stasis: 'armor', strand: 'woven' },
    (el, tags) => ({ when: `${tags}+use.super`, gives: ['dmg.super'], needs: { super: [el] } })) },
  'Maligned Harvest': { rate: 3, links: [{ when: 'weaken', gives: ['overshield'] }, { when: 'volatile', gives: ['weaken'], needs: { wepel: ['void'] } }] },
  'No Bell': { rate: 2, links: [{ when: 'always', gives: ['ammo'], needs: { wep: ['Glaive'] } }] },
  "Old God's Rite": { rate: 1, links: [{ when: 'breach', gives: ['explode'], needs: { wepel: ['void'] } }] },
  'Overload Grenades': { rate: 1, only: 'champion', stun: 'overload', links: [{ when: 'hit.grenade', gives: ['explode'], needs: { grenade: ['void'] } }] },
  'Pack Tactics': { rate: 3, stun: 'unstoppable', links: [{ when: 'threadling', gives: ['boost'] }] },
  'Particle Reconstruction': { rate: 3, links: [{ when: 'always', gives: ['wepdmg', 'reload'], needs: { wep: ['Fusion Rifle', 'Linear Fusion Rifle'] } }] },
  'Passive Aggressive Guard': { rate: 3, links: [{ when: 'always', gives: ['resist'], needs: { wep: ['Glaive'] } }] },
  'Perpetual Destruction': { rate: 3, links: [{ when: 'always', gives: ['ammo', 'reload'], needs: { gun: { type: ['Rocket Launcher'], legendary: true } } }] },
  'Photonic Flare': { rate: 1, links: [{ when: 'sever|exhaust+kill.arc', gives: ['blind'] }] },
  'Pillar of Ice': { rate: 2, links: [{ when: 'freeze', gives: ['crystal'] }] },
  'Power from Pain': { rate: 2, links: [{ when: 'weaken', gives: ['devour'] }] },
  'Precision Equity': { rate: 2, links: [{ when: 'always', gives: ['orb', 'wepdmg'] }] },
  'Press The Advantage': { rate: 1, only: 'shield', links: [{ when: 'always', gives: ['handling', 'reload'] }] },
  'Prismatic Transfer': { rate: 0, only: 'team', links: [{ when: 'use.super', gives: ['boost'] }] },
  'Protective Breach': { rate: 2, links: [{ when: 'breach', gives: ['overshield'] }] },
  'Radiant Orbs': { rate: 3, links: [{ when: 'orb', gives: ['radiant'], sub: ['solar', 'prismatic'] }] },
  'Radiant Shrapnel': { rate: 2, links: [{ when: 'radiant|scorch', gives: ['scorch'] }] },
  'Rapid Remedy': { rate: 1, links: [{ when: 'always', gives: ['heal'], needs: { wep: ['Machine Gun'] } }] },
  'Rays of Precision': { rate: 2, links: [{ when: 'radiant', gives: ['ignite'], needs: { wepel: ['solar'] } }] },
  // Only pickups in your own element. A Tangle needs a Strand Super
  'Refresh Threads': { rate: 2, links: each(PICKUP_GUN, (p, el) => ({ when: p, gives: ['en.all'], needs: { super: [el] } })) },
  'Reload at Range': { rate: 2, links: [{ when: 'always', gives: ['reload'], needs: { wep: ['Combat Bow', 'Sniper Rifle'] } }] },
  'Retinal Burn': { rate: 2, spend: true, links: [{ when: 'charge', gives: ['blind'], needs: { wepel: ['arc'] } }] },
  'Revitalizing Blast': { rate: 2, only: 'champion', links: [{ when: 'always', gives: ['ignite', 'heal'] }] },
  Riposte: { rate: 0, off: 'it does nothing in game right now', links: [{ when: 'always', gives: ['explode'], needs: { wep: ['Sword'] } }] },
  'Semi-Auto Striker': { rate: 3, links: [{ when: 'always', gives: ['charge'], needs: { wep: ['Combat Bow', 'Sniper Rifle', 'Scout Rifle'] } }] },
  'Served Cold': { rate: 2, links: [{ when: 'shard', gives: ['en.class'] }, { when: 'breach', gives: ['en.melee'] }] },
  'Shatter Orbs': { rate: 4, only: 'shield', links: [{ when: 'always', gives: ['orb'], needs: { wepel: ['arc', 'solar', 'void', 'stasis', 'strand'] } }] },
  // Two halves. Only the one that boosts an ability the build leans on counts
  Shieldcrush: { rate: 3, links: [
    { when: 'woven|armor|overshield', gives: ['en.melee', 'dmg.melee'], focus: 'Melee' }, { when: 'amplified|radiant', gives: ['en.grenade', 'dmg.grenade'], focus: 'Grenade' }] },
  'Shock and Awe': { rate: 2, links: [{ when: 'amplified+kill.arc', gives: ['jolt'], sub: ['arc', 'prismatic'] }] },
  'Shoulder to Shoulder': { rate: 3, only: 'team', links: [{ when: 'always', gives: ['resist'] }] },
  'Singularity Blade': { rate: 3, links: [{ when: 'devour|overshield|invis', gives: ['weaken'] }] },
  "Sniper's Meditation": { rate: 4, links: [{ when: 'always', gives: ['wepdmg', 'reload'], needs: { wep: ['Sniper Rifle'] } }] },
  'Solar Fulmination': { rate: 4, links: [{ when: 'ignite', gives: ['boost'] }] },
  'Solo Operative': { rate: 4, only: 'solo', links: [{ when: 'always', gives: ['wepdmg'] }] },
  'Squad Goals': { rate: 1, only: 'team', links: [{ when: 'finisher+amplified|woven|devour', gives: ['boost'], finisher: true }] },
  'Sticker Shock': { rate: 3, links: [{ when: 'throw.grenade', gives: ['dmg.grenade'], needs: { has: [['Flux Grenade', 'Magnetic Grenade', 'Fusion Grenade']] } }] },
  'Strand Soldier': { rate: 1, links: [{ when: 'woven', gives: ['unrounds'], needs: { wepel: ['strand'] }, sub: ['strand', 'prismatic'] }] },
  Supernova: { rate: 2, links: [{ when: 'breach+kill.wep.void|hit.voidability', gives: ['weaken'] }] },
  'Suppressing Glaive': { rate: 3, links: [{ when: 'always', gives: ['suppress'], needs: { wep: ['Glaive'] } }] },
  'Sustained Fire': { rate: 3, links: [{ when: 'always', gives: ['resist'], needs: { wep: ['Auto Rifle'] } }] },
  'Sword Storm Combo': { rate: 3, links: [{ when: 'always', gives: ['explode'], needs: { wep: ['Sword'] } }] },
  'Tangled Web': { rate: 2, links: [{ when: 'suspend|unravel|sever', gives: ['suspend'] }] },
  'Targeting Autoloader': { rate: 3, links: [{ when: 'always', gives: ['wepdmg', 'reload'], needs: { wep: ['Auto Rifle'] } }] },
  'Tazer Tag': { rate: 2, links: [{ when: 'hit.melee', gives: ['jolt'], needs: { melee: ['arc'] } }] },
  'That Fresh Bullets Smell': { rate: 2, links: [{ when: 'always', gives: ['wepdmg'], needs: { wepel: ['kinetic'] } }] },
  'The Thick of It': { rate: 2, links: [{ when: 'kill', gives: ['charge', 'handling'] }] },
  'Threaded Blast': { rate: 1, links: [{ when: 'tangle+kill.wep.strand|hit.strandability', gives: ['explode'] }] },
  'Thunderous Retort': { rate: 4, links: [{ when: 'amplified+use.super', gives: ['dmg.super'], needs: { super: ['arc'] } }] },
  'To Shreds': { rate: 3, links: [{ when: 'sever', gives: ['unravel', 'woven'] }] },
  Torch: { rate: 1, links: [{ when: 'radiant+slow|freeze|sever|suspend|unravel', gives: ['wepdmg'] }] },
  'Total Carnage': { rate: 3, only: 'finisher', links: [{ when: 'finisher', gives: ['resist', 'heal'] }] },
  'Trace Evidence': { rate: 2, links: [{ when: 'jolt|blind', gives: ['trace', 'charge'] }] },
  Transference: { rate: 1, links: [{ when: 'transcend', gives: ['dmg.grenade', 'dmg.melee'], sub: ['prismatic'] }] },
  'Unraveling Orbs': { rate: 2, links: [{ when: 'orb|tangle', gives: ['unrounds'], needs: { wepel: ['strand'] } }] },
  'Unto the Breach': { rate: 2, links: [{ when: 'weaken|suppress|volatile', gives: ['breach'], sub: ['void', 'prismatic'] }] },
  'Vile Weave': { rate: 2, links: [{ when: 'tangle', gives: ['sever'] }] },
  'Void Flux': { rate: 2, links: [{ when: 'weaken+kill.wep.void', gives: ['volatile'] }] },
  'Void Hegemony': { rate: 2, links: [{ when: 'weaken', gives: ['overshield'], sub: ['void', 'prismatic'] }] },
  'Void Infestation': { rate: 2, links: [{ when: 'weaken', gives: ['weaken'] }] },
  // Kills with Devour up make Breaches; picking up a Breach (from anywhere) is its own half
  'Void Renewal': { rate: 2, links: [{ when: 'devour+kill.wep.void', gives: ['breach'] }, { when: 'breach', gives: ['reload', 'handling'] }] },
  'Void Weapon Channeling': { rate: 2, links: [{ when: 'kill.wep.void', gives: ['wepdmg'], ability: ['void'] }] },
  'Volatile Flow': { rate: 3, links: [{ when: 'orb', gives: ['volrounds'], needs: { wepel: ['void'] } }] },
  'Volatile Marksman': { rate: 2, links: [{ when: 'kill.wep.void', gives: ['volrounds', 'en.class'] }] },
  'Weakened Clear': { rate: 2, links: [{ when: 'always', gives: ['weaken', 'reload'], needs: { wep: ['Grenade Launcher'] } }] },
  'Wind Chill': { rate: 2, links: [{ when: 'kill.wep.stasis', gives: ['armor'] }, { when: 'slow|freeze+kill.wep.stasis', gives: ['shard'] }] },
  'Wished into Being': { rate: 3, links: [{ when: 'kill.ability', gives: ['orb'] }] },
};

// The same name can be a different perk on another artifact. These replace the entry above there.
const VERSIONS = {
  'Slayer Baron Apothecary Satchel': { 'Power from Pain': { rate: 2, links: [{ when: 'weaken', gives: ['devour', 'breach'] }] } },
  'Tablet of Ruin': { 'Elemental Siphon': { rate: 3, links: each(PICKUP_GUN, (p, el) => ({ when: 'always', gives: [p, 'en.super'], needs: { wepel: ['kinetic', el], super: [el] } })) } },
  "Hunter's Journal": { 'Threaded Blast': { rate: 1, links: [{ when: 'tangle', gives: ['explode'], needs: { wepel: ['strand'] } }] } },
};
export const perkNote = (name, artifact) => VERSIONS[artifact]?.[name] || PERKS[name] || null;
export default PERKS;
