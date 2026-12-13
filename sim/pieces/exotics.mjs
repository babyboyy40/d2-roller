// Warlock exotic armor. Loop-relevant effects from Clarity text (Bungie text where Clarity has none).
// Exotics that only change handling/reload/movement are listed in NOT_MODELED (no loop or score effect here).
const superEl = (ctx) => ctx.build.superElement;
const rankPick = (rank, t) => t[rank] ?? t.minor;

export const NOT_MODELED = ['Ophidian Aspect', 'Transversive Steps', 'Lunafaction Boots', 'Cenotaph Mask', 'Necrotic Grip', 'Solipsism', 'Wings of Sacred Dawn', 'Aeon Soul'];

// Which subclass elements an exotic actually does something for ('any' = works everywhere).
export const EXOTIC_ELEMENTS = {
  'Claws of Ahamkara': ['any'], 'Rain of Fire': ['any'], 'Boots of the Assembler': ['any'], 'Starfire Protocol': ['solar', 'prismatic'],
  "Felwinter's Helm": ['any'], Briarbinds: ['void'], 'Rime-coat Raiment': ['stasis', 'prismatic'], "Winter's Guile": ['any'], 'Karnstein Armlets': ['any'],
  "Nezarec's Sin": ['any'], 'Eye of Another World': ['any'], 'Crown of Tempests': ['arc', 'prismatic'], Sunbracers: ['solar'], 'The Stag': ['any'],
  'Mataiodoxía': ['strand', 'prismatic'], Deimosuffusion: ['strand', 'prismatic'], "Stormdancer's Brace": ['arc', 'prismatic'], Swarmers: ['strand', 'prismatic'],
  'Ballidorse Wrathweavers': ['stasis', 'prismatic'], "Verity's Brow": ['any'], 'Osmiomancy Gloves': ['stasis', 'prismatic'], 'Mantle of Battle Harmony': ['any'],
  'Skull of Dire Ahamkara': ['void', 'prismatic'], 'Vesper of Radius': ['any'], 'Contraverse Hold': ['void'], Eunoia: ['solar', 'prismatic'],
  'Phoenix Protocol': ['solar'], 'Chromatic Fire': ['any'], "Speaker's Sight": ['solar', 'prismatic'], 'Dawn Chorus': ['solar'], 'Fallen Sunstar': ['arc'],
  'Promethium Spur': ['solar', 'prismatic'], 'Nothing Manacles': ['void'], 'Secant Filaments': ['void', 'prismatic'], 'Astrocyte Verse': ['void', 'prismatic'],
  'Getaway Artist': ['arc', 'prismatic'], 'Apotheosis Veil': ['any'], 'Geomag Stabilizers': ['arc'], 'Sanguine Alchemy': ['any'],
};

export const EXOTICS = {
  "Claws of Ahamkara": {}, // extra melee charge banks a cast; no regen change (Heavy Handed copy not modeled)
  'Rain of Fire': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.weapon?.type === 'fusion') ctx.buff('radiant', 7.5); } } },
  'Boots of the Assembler': { dmg(ctx) { return ctx.active('empoweringRift') ? { emp: 0.35 } : {}; } },
  'Starfire Protocol': {
    regen(ctx) { if (ctx.build.grenade === 'Fusion Grenade') ctx.regenBonus.grenade += 0.2; },
    on: { kill(ctx, ev) {
      if (ctx.build.grenade !== 'Fusion Grenade') return;
      if (ev.source === 'grenade') ctx.energy('class', 1, 'Starfire Protocol', { raw: true });
      if (ev.source === 'weapon' && (ctx.active('radiant') || ctx.active('empoweringRift'))) ctx.energy('grenade', 0.15, 'Starfire Protocol', { raw: true });
    } },
  },
  "Felwinter's Helm": { on: { damage(ctx, ev) { if (ev.source === 'melee') { if (ctx.scen.boss) { const b = ctx.enemies.find((e) => e.immortal); if (b) ctx.debuff(b, 'weaken', 6); } } }, kill(ctx, ev) { if (ev.source === 'melee') ctx.applyArea(4, 'strongWeaken', 10); } } },
  Briarbinds: { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ctx.has('Child of the Old Gods')) ctx.counters.soulBonus = 2; } } },
  'Rime-coat Raiment': { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ctx.has('Bleak Watcher')) { ctx.applyArea(2, 'slow', 4, 50); ctx.pickup('stasisShard', 2, 0.6); } } } },
  "Winter's Guile": { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.buff('warlordsSigil', 4.75, 1, 10); } } },
  'Karnstein Armlets': { on: { kill(ctx, ev) { if (ev.source === 'melee') ctx.buff('restoration', 8); } } },
  "Nezarec's Sin": {
    on: { kill(ctx, ev) { if (ev.element === 'void') ctx.buff('abyssal', ev.debuffs.includes('suppress') ? 4 : 2.5); } },
    regen(ctx) { if (ctx.active('abyssal')) { ctx.regenBonus.grenade += 3; ctx.regenBonus.melee += 3; ctx.regenBonus.class += 2; ctx.regenBonus.super += 2; } },
  },
  'Eye of Another World': { regen(ctx) { ctx.regenBonus.grenade += 0.45; ctx.regenBonus.melee += 0.45; ctx.regenBonus.class += 0.45; } },
  'Crown of Tempests': {
    on: { kill(ctx, ev) { if (ev.element === 'arc' && (['grenade', 'melee', 'class', 'super', 'jolt'].includes(ev.source)) && ctx.ready('crown', 0.5)) ctx.buff('conductionTines', 10, 1, 3); } },
    regen(ctx) { const s = ctx.stacks('conductionTines'); if (s) { ctx.regenBonus.grenade += 1.675 * s; ctx.regenBonus.melee += 1.675 * s; ctx.regenBonus.super += 1.675 * s; } },
  },
  Sunbracers: { on: {
    kill(ctx, ev) { if (ev.source === 'melee' && ctx.build.grenade === 'Solar Grenade') ctx.buff('sunbracersReady', 5); },
    cast(ctx, { bar }) { if (bar === 'grenade' && ctx.active('sunbracersReady')) { ctx.consume('sunbracersReady'); ctx.buff('sunbracers', 6); } },
    tick(ctx) { if (ctx.active('sunbracers')) ctx.bar.grenade = 1; }, // Clarity: 20,000% regen for the duration = effectively unlimited grenades
  } },
  'The Stag': { survive(ctx) { return ctx.active('healingRift') || ctx.active('empoweringRift') ? 0.25 : 0; } },
  'Mataiodoxía': { on: { kill(ctx, ev) { if (ev.debuffs.includes('unravel') && ctx.build.melee === 'Arcane Needle' && ctx.chance(0.5)) ctx.applyArea(3, 'suspend', 6); } } }, // marked = needle hit; 50% of unraveled kills were needle-marked: GUESS
  Deimosuffusion: { on: { cast(ctx, { bar }) { if (bar === 'class' && superEl(ctx) === 'strand') ctx.applyArea(Math.round(3 * ctx.scen.density), 'suspend', 6); }, kill(ctx, ev) { if (ev.debuffs.includes('suspend')) ctx.buff('restoration', 1.5); } } },
  "Stormdancer's Brace": { on: { cast(ctx, { bar, name }) { if (bar === 'super' && name === 'Stormtrance') ctx.buff('amplified', 10); } } },
  Swarmers: { on: { tangleUsed(ctx) { ctx.emit('spawnThreadlings', { n: 2, source: 'Swarmers' }); }, threadlingHit(ctx, { enemy }) { ctx.debuff(enemy, 'unravel', 5); } } },
  'Ballidorse Wrathweavers': { on: { cast(ctx, { bar, name }) { if (bar === 'super' && name === "Winter's Wrath") ctx.buff('frostArmor', 11, 5, 7); } } },
  "Verity's Brow": {
    on: { kill(ctx, ev) { const gEl = ctx.build.grenadeElement; if (ev.source === 'weapon' && ev.element === gEl) ctx.buff('deathThroes', 6, 1, 5); } },
    tick(ctx) {},
    regen(ctx) { const s = ctx.stacks('deathThroes'); if (s) ctx.energy('grenade', 0.005 * s * ctx.dt, "Verity's Brow", { raw: true }); },
  },
  'Osmiomancy Gloves': { on: { damage(ctx, ev) { if (ev.source === 'grenade' && ctx.build.grenade === 'Coldsnap Grenade') for (let i = 0; i < (ev.targets || 0); i++) ctx.energy('grenade', 0.10, 'Osmiomancy Gloves', { raw: true }); } } },
  'Mantle of Battle Harmony': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.element === superEl(ctx)) { ctx.energy('super', rankPick(ev.rank, { minor: 0.015, elite: 0.02, miniboss: 0.025 }), 'Mantle of Battle Harmony'); if (ctx.bar.super >= 1) ctx.buff('surge', 11, 4, 4); } } }, dmg(ctx) { return ctx.active('surge') ? { surge: 0.25 } : {}; } },
  'Skull of Dire Ahamkara': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ctx.active('devour')) ctx.energy('super', rankPick(ev.rank, { minor: 0.01, elite: 0.025, miniboss: 0.045 }), 'Skull of Dire Ahamkara'); } } },
  'Vesper of Radius': {
    regen(ctx) { const n = ctx.enemies.length * ctx.scen.density * 0.4; /* GUESS: 40% of the pool is within 15m */ if (n >= 3 && !ctx.scen.boss) ctx.regenBonus.class += n >= 6 ? 15 : n >= 5 ? 10.85 : n >= 4 ? 6.66 : 2.5; }, // enemies within 15m approximated by density
    on: { cast(ctx, { bar }) { if (bar === 'class') for (let k = 1; k <= 11; k += 5) ctx.later(k, () => { const hit = ctx.targets(Math.round(3 * ctx.scen.density)); for (const e of hit) if (ctx.chance({ minor: 0.4, elite: 0.05 }[e.rank] ?? 0)) ctx.kill(e, { source: 'class', element: 'arc' }); }); } },
  },
  'Contraverse Hold': {
    // Clarity: overcharged hits give a burst of extra grenade regen for 1.75s, 4s cooldown (reset on grenade use).
    // We apply it once per throw, and treat "base regen" as the stat-0 rate (GUESS: the stat scalar does not multiply it).
    survive(ctx) { return ctx.has('Chaos Accelerant') && ctx.active('overcharging') ? 0.2 : 0; },
    on: { damage(ctx, ev) { if (ev.source === 'grenade' && !ev.hellion && !ev.arcSoul && !ev.turret && ctx.has('Chaos Accelerant') && ctx.ready('contraverse', 4)) ctx.buff('contraverse', 1.75); } },
    regen(ctx) { if (ctx.active('contraverse')) { const pct = { 'Axion Bolt': 50, 'Scatter Grenade': 37, 'Vortex Grenade': 34 }[ctx.build.grenade] || 0; ctx.energy('grenade', (pct * ctx.dt) / ctx.ab.grenade.cd, 'Contraverse Hold', { raw: true }); } },
  },
  Eunoia: { on: { damage(ctx, ev) { if (ev.hellion) ctx.applyArea(1, 'scorch', 4, 20); } } },
  'Phoenix Protocol': { on: { kill(ctx, ev) { if (ctx.active('well') && ctx.bar.super < 0.5) ctx.energy('super', Math.max(0.04, 0.10 - 0.015 * ctx.count('phoenixKills')), 'Phoenix Protocol', { raw: true }); } } },
  'Chromatic Fire': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && ev.slot === 'primary' && ev.weapon?.element === 'kinetic') { const el = superEl(ctx); const deb = { arc: ['jolt', 4], solar: ['scorch', 4, 40], void: ['volatile', 6], stasis: ['slow', 4, 40], strand: ['unravel', 6] }[el]; if (deb) ctx.applyArea(2, ...deb); } } } },
  "Speaker's Sight": { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ctx.build.grenade === 'Healing Grenade') ctx.buff('restoration', 9); } } },
  'Dawn Chorus': { on: { ignite(ctx) { ctx.energy('melee', 0.4, 'Dawn Chorus'); }, cast(ctx, { bar, name }) { if (bar === 'super' && name === 'Daybreak') ctx.later(1, () => ctx.applyArea(4, 'scorch', 4, 100)); } } },
  'Fallen Sunstar': { on: { pickup(ctx, { type }) { if (type === 'ionicTrace') { ctx.energy('grenade', 0.25 - 0.1, 'Fallen Sunstar'); ctx.energy('melee', 0.25 - 0.1, 'Fallen Sunstar'); ctx.energy('class', 0.30 - 0.1, 'Fallen Sunstar'); } } } }, // top-up over base trace gains
  'Promethium Spur': { on: { kill(ctx, ev) { if (ev.source === 'weapon' && superEl(ctx) === 'solar') { ctx.energy('class', rankPick(ev.rank, { minor: 0.18, elite: 0.40, miniboss: 0.80 }), 'Promethium Spur'); if (ctx.active('healingRift')) ctx.buff('radiant', 7); } } } },
  'Nothing Manacles': { on: { kill(ctx, ev) { if (ev.source === 'grenade' && ctx.build.grenade === 'Scatter Grenade' && ctx.ready('manacles', 0.5)) ctx.killSome(1 * ctx.scen.density, { source: 'grenade', element: 'void' }); } } },
  'Secant Filaments': { on: { cast(ctx, { bar, name }) { if (bar === 'class' && name === 'Empowering Rift' && superEl(ctx) === 'void') ctx.buff('devour', 11); }, kill(ctx) { if (ctx.active('devour') && ctx.active('empoweringRift')) ctx.energy('class', 0.10, 'Secant Filaments'); } } },
  'Astrocyte Verse': {},
  'Getaway Artist': { on: { cast(ctx, { bar }) { if (bar === 'grenade' && ctx.build.grenadeElement === 'arc') { ctx.buff('amplified', 10); ctx.buff('sentientSoul', 20); } }, tick(ctx) { if (ctx.active('sentientSoul') && ctx.ready('ga.burst', 2)) { const e = ctx.targets(1)[0]; if (e) { if (ctx.chance({ minor: 0.3, elite: 0.03 }[e.rank] ?? 0)) ctx.kill(e, { source: 'grenade', element: 'arc' }); ctx.energy('grenade', 0.05, 'Getaway Artist'); if (e.immortal) ctx.bossDamage(0.15, 'arcSoul'); } } } } },
  'Apotheosis Veil': { on: { cast(ctx, { bar }) { if (bar === 'super') { ctx.bar.melee = 1; ctx.bar.grenade = 1; ctx.bar.class = 1; ctx.later(12, () => ctx.buff('apotheosis', 6)); } } }, regen(ctx) { if (ctx.active('apotheosis')) { ctx.regenBonus.grenade += 2; ctx.regenBonus.melee += 2; } } }, // Bungie text: "greatly increased" = GUESS +200%
  'Geomag Stabilizers': { on: { pickup(ctx, { type }) { if (type === 'ionicTrace' && ctx.build.super === 'Chaos Reach') ctx.energy('super', 0.03, 'Geomag Stabilizers'); } } }, // amount GUESS
  'Sanguine Alchemy': { dmg(ctx) { return ctx.active('empoweringRift') || ctx.active('healingRift') ? { surge: 0.10 } : {}; } }, // Bungie text: no numbers; GUESS +10%
};
