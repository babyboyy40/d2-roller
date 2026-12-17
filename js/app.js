// The app screen: sign-in, data loading, Filters (left), Build Roller (center),
// Fashion (right), and the Vault Cleaner tab.

import {
  isConfigured, hasLogin, startLogin, finishLoginIfReturning, getSettings, saveSettings,
  signOut, getProfile, NeedLogin, setLockState, insertPlugFree,
} from './bungie.js?v=1797482990';
import { loadManifest } from './manifest.js?v=1797482990';
import { buildInventory, SLOT_NAMES, DAMAGE, ARMOR_BUCKETS, ARMOR_STATS, BUCKETS, availablePlugs } from './profile.js?v=1797482990';
import { loadWishlist, makeScorer, DEFAULT_WISHLIST } from './wishlist.js?v=1797482990';
import { GOALS, goalProfile } from './goals.js?v=1797482990';
import { loadSimTables, simScore, CHAMPION_TYPES, SURGE_ELEMENTS } from './simscore.js?v=1797482990';
import { weeklyGMActivities } from './weekly.js?v=1797482990';
import { loadExoticModes } from './exoticmode.js?v=1797482990';
import { loadPatterns } from './patterns.js?v=1797482990';
import { loadArtifact, pickArtifactPerks } from './artifact.js?v=1797482990';
import { rollBuild, DEFAULT_FILTERS, ELEMENTS, ELEMENT_LABEL, exoticArmorFor, weaponTypesOwned, exoticWeaponsOwned, weaponTip } from './roller.js?v=1797482990';
import { applyBuild } from './equip.js?v=1797482990';
import { rollFashion, applyFashion, THEMES } from './fashion.js?v=1797482990';
import { analyzeVault, pct, dimSearch } from './cleaner.js?v=1797482990';
import { getLocal, setLocal, getBig, setBig, clearBig } from './store.js?v=1797482990';
import { fullText } from './manifest.js?v=1797482990';
import { buildName, buildTagline } from './naming.js?v=1797482990';
import { makeHighlighter } from './highlight.js?v=1797482990';
import { nodeLabel } from './loop.js?v=1797482990';
import { ACTIVITIES, ROTATION_NOTE, ROTATION_SOURCE, encounterProfile, findEncounter, jobLabel } from './activities.js?v=1797482990';
import { initTooltips, initSplitters, cardLayout, resetCardLayout, enableCardDrag } from './layout.js?v=1797482990';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (path, cls = 'ic') => (path ? `<img class="${cls}" loading="lazy" src="https://www.bungie.net${esc(path)}" alt="">` : `<span class="${cls}"></span>`);

const state = {
  manifest: null,
  inv: null,
  score: null,
  charId: getLocal('charId'),
  build: getLocal('build'),
  locks: getLocal('locks', {}),
  filters: { ...DEFAULT_FILTERS, ...getLocal('filters', {}) },
  fashion: getLocal('fashion'),
  fashionLocks: getLocal('fashionLocks', {}),
  fashionOnEquip: getLocal('fashionOnEquip', true),
  fashionTheme: getLocal('fashionTheme', null), // null = surprise me
  statPriority: getLocal('statPriority', null), // null = let the build decide
  statFocus: getLocal('statFocus', true),         // true = dump into the top stat
  encounter: getLocal('encounter', null),         // {act, enc} from the Activities tab, or null
  busy: false,
};

// ---------- small UI helpers ----------
function status(msg, kind = '') {
  const el = $('#status');
  el.textContent = msg || '';
  el.className = 'status ' + kind;
}
function showTab(name) {
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== 'tab-' + name;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === name);
  document.body.dataset.tab = name;
  closeDrawers();
}
function openDrawer(side) {
  closeDrawers();
  document.body.classList.add('open-' + side);
}
function closeDrawers() {
  document.body.classList.remove('open-left', 'open-right');
}
function logLine(msg) {
  const el = $('#equip-log');
  if (!el) return;
  el.hidden = false;
  el.insertAdjacentHTML('beforeend', `<div>${esc(msg)}</div>`);
  el.scrollTop = el.scrollHeight;
}

// ---------- boot ----------
async function boot() {
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => showTab(b.dataset.tab);
  $('#open-filters').onclick = () => openDrawer('left');
  $('#open-fashion').onclick = () => openDrawer('right');
  $('#scrim').onclick = closeDrawers;
  renderSettings();

  try {
    await finishLoginIfReturning();
  } catch (e) {
    status(e.message, 'err');
  }

  if (!isConfigured()) {
    showTab('settings');
    status('First time? Fill in Setup below.', 'warn');
    return;
  }
  if (!hasLogin()) {
    showSignIn();
    return;
  }
  showTab('build');
  await loadEverything();
}

function showSignIn() {
  showTab('build');
  $('#build').innerHTML = `
    <div class="card center">
      <h2>Sign in with Bungie</h2>
      <p class="muted">One time. You'll stay signed in as long as you open the app at least once every 90 days.</p>
      <button class="primary big" id="signin">Sign in</button>
    </div>`;
  $('#signin').onclick = startLogin;
}

async function loadEverything() {
  try {
    const [cachedManifest, cachedProfile] = await Promise.all([getBig('manifest'), getBig('profile')]);
    if (cachedManifest && cachedProfile) {
      state.manifest = cachedManifest;
      setInventory(cachedProfile);
      await refreshArtifact();
      const wl = await getBig('wishlist');
      if (wl) state.score = makeScorer(wl, state.manifest);
      rollIfNeeded(true);
      renderAll();
      status('Updating from Bungie...');
    } else {
      $('#build').innerHTML = '<div class="card center"><p>First load: downloading the Destiny database. This takes a minute, only once.</p><div class="spinner"></div></div>';
    }

    const manifestBefore = state.manifest?.version;
    state.manifest = await loadManifest((m) => status(m));
    try { await loadSimTables(); } catch (e) { console.warn('sim tables', e); }
    status('Loading your inventory...');
    const profile = await getProfile();
    await setBig('profile', profile);
    setInventory(profile);
    await refreshArtifact();
    rollIfNeeded(!cachedProfile || manifestBefore !== state.manifest.version);
    renderAll();

    const url = getLocal('wishlistUrl') || DEFAULT_WISHLIST;
    const wl = await loadWishlist(url, (m) => status(m));
    state.score = makeScorer(wl, state.manifest);
    renderAll();
    status(`Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, 'ok');
  } catch (e) {
    console.error(e);
    if (e instanceof NeedLogin) { showSignIn(); status('Please sign in again.', 'warn'); return; }
    status(e.message, 'err');
  }
}

// Re-pull inventory from Bungie without throwing away the current build (unless items moved away).
async function refreshInventory() {
  const btn = $('#refresh-api');
  if (btn.classList.contains('spin') || !state.manifest) return;
  btn.classList.add('spin');
  status('Refreshing from Bungie...');
  try {
    const profile = await getProfile();
    await setBig('profile', profile);
    setInventory(profile);
    await refreshArtifact();
    rollIfNeeded(false);
    renderAll();
    status(`Refreshed ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, 'ok');
  } catch (e) {
    console.error(e);
    if (e instanceof NeedLogin) { showSignIn(); status('Please sign in again.', 'warn'); }
    else status(e.message, 'err');
  } finally {
    btn.classList.remove('spin');
  }
}

function setInventory(profile) {
  state.inv = buildInventory(profile, state.manifest);
  if (!state.inv.characters.find((c) => c.id === state.charId)) {
    state.charId = state.inv.characters[0]?.id;
  }
}

function rollIfNeeded(isOpen) {
  if (!state.inv || !state.charId) return;
  const b = state.build;
  const ids = new Set(state.inv.items.map((i) => i.id));
  const stillValid = b && b.charId === state.charId && ids.has(b.exoticId) &&
    Object.values(b.weapons || {}).every((id) => ids.has(id));
  if (isOpen || !stillValid) reroll();
}

// Grandmaster mode: score candidates against the GM fights, this week's champions and surges.
function gmState() { return { on: false, champions: [], surges: [], activity: null, ...(state.filters.gm || {}) }; }
function gmArgs() { const g = gmState(); return g.on && state.filters.mode !== 'pvp' ? { champions: g.champions, surges: g.surges } : null; }
function setGM(patch, rerollNow = true) {
  state.filters.gm = { ...gmState(), ...patch };
  setLocal('filters', state.filters);
  if (rerollNow) { reroll(); renderBuild(); renderFashion(); }
}
let gmWeekly = null;
let gmLoading = false;
async function loadGMWeekly(force = false) {
  if (gmLoading) return;
  gmLoading = true;
  try { gmWeekly = await weeklyGMActivities(state.charId, { force }); }
  catch (e) { console.warn('weekly GM', e); gmWeekly = []; status('Could not read this week\'s modifiers from Bungie. Use the toggles.', 'err'); }
  gmLoading = false;
  renderBuild();
}

// Game plan (Colin 2026-12-16): how the pieces feed one overarching goal, built from the
// roll's theme: who makes it, what drives it, the loop that keeps it going, who cashes in.
function gamePlanHtml(b, chains, hl) {
  const t = b.keyTheme;
  const sc = b.subclass || {};
  const abilityNames = new Set((sc.abilities || []).map((a) => a.name));
  const byIdW = (id) => state.inv?.items.find((x) => x.id === id);
  const weaponNames = new Set(Object.values(b.weapons || {}).map((id) => byIdW(id)?.name).filter(Boolean));
  const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const lines = [];
  // Engine: the ability (and stat) that produces the theme
  const eng = Object.entries(t.engine || {}).sort((x, y) => y[1] - x[1]);
  const KIND_OF = { Grenade: 'grenades', Melee: 'melee', Class: 'class_abilities', Super: 'supers' };
  const top = eng[0] && eng[0][1] > 0 ? eng[0][0] : b.statOrder?.[0];
  const topAb = (sc.abilities || []).find((a) => a.kind === KIND_OF[top]);
  const val = Math.round(b.statTotals?.[top] || 0);
  const abilityMakers = t.makers.filter((n) => abilityNames.has(n));
  const otherMakers = t.makers.filter((n) => !abilityNames.has(n) && !weaponNames.has(n));
  if (topAb) lines.push(`<b>Engine:</b> ${hl(topAb.name)}${abilityMakers.includes(topAb.name) ? ` makes ${esc(t.label)} itself` : ` sets up ${esc(t.label)}`}, and ${esc(top)} sits at ${val} so it's back fast.`);
  const second = eng[1] && eng[1][1] >= 3 && eng[1][1] >= 0.8 * eng[0][1] ? (sc.abilities || []).find((a) => a.kind === KIND_OF[eng[1][0]]) : null;
  if (second) lines.push(`${hl(second.name)} is a second source, so ${esc(eng[1][0])} is high too (${Math.round(b.statTotals?.[eng[1][0]] || 0)}).`);
  const extra = [...abilityMakers.filter((n) => n !== topAb?.name && n !== second?.name), ...otherMakers];
  if (extra.length) lines.push(`<b>More ${esc(t.label)}:</b> ${list(extra.slice(0, 4).map(hl))}.`);
  // The loop that refills the engine
  const node = t.id === 'frost' ? 'frostArmor' : t.id;
  const via = (c) => c.steps.some((st) => st.to === node);
  const loop = chains.find((c) => c.loops && via(c)) || chains.find(via) || chains.find((c) => c.loops) || chains[0];
  if (loop) {
    const path = [loop.label || loop.start, ...loop.steps.map((st) => nodeLabel(st.to))];
    lines.push(`<b>${loop.loops ? 'Loop' : 'Chain'}:</b> ${esc(path.join(' → '))}${loop.loops ? ', then it starts again.' : '.'}`);
  }
  // Payoffs
  const users = t.users.filter((n) => !weaponNames.has(n));
  if (users.length) lines.push(`<b>Payoff:</b> ${list(users.slice(0, 4).map(hl))} ${users.length > 1 ? 'key' : 'keys'} off ${esc(t.label)} (hover for how).`);
  // Weapons that join in
  const wIn = [...weaponNames].filter((n) => t.makers.includes(n) || t.users.includes(n));
  if (wIn.length) lines.push(`<b>Weapons:</b> ${list(wIn.map(hl))} ${wIn.length > 1 ? 'feed' : 'feeds'} ${esc(t.label)} from ${wIn.length > 1 ? 'their' : 'its'} perks.`);
  // Keep the survival and set-bonus notes from the old summary
  for (const x of (b.summary?.steps || []).filter((x) => /^Staying alive:|^Set bonuses:/.test(x))) lines.push(hl(x));
  return `<div class="label">Game plan</div><ul class="gameplan">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`;
}

// The artifact equipped on the current character (its sockets and unlocked perks)
async function refreshArtifact() {
  try { state.artifactDef = await loadArtifact(state.charId, state.inv, state.manifest); }
  catch (e) { console.warn('artifact', e); state.artifactDef = null; }
  // Re-pick against what's actually on the artifact now (it changes in game too)
  if (state.build) { addArtifact(state.build); setLocal('build', state.build); }
}

// Artifact perks that fit the build (weapon types for champion mods, elements, keywords)
function addArtifact(b) {
  if (!state.artifactDef || !b) return;
  const byIdW = (id) => state.inv.items.find((x) => x.id === id);
  const weapons = ['kinetic', 'energy', 'power'].map((k) => byIdW(b.weapons?.[k])).filter(Boolean)
    .map((w) => ({ typeName: w.def.typeName, element: DAMAGE[w.damage], name: w.name, breaker: w.def.breaker || 0 }));
  // Champions your weapons already stun on their own (intrinsic, e.g. Bastion = Unstoppable)
  const covered = {};
  for (const w of weapons) { const c = ['', 'barrier', 'overload', 'unstoppable'][w.breaker]; if (c && !covered[c]) covered[c] = w.name; }
  try { b.artifact = pickArtifactPerks(state.artifactDef, state.manifest, { weapons, covered, kitText: b.kitText || '', element: b.element, gm: gmArgs(), forcePerks: forcedBuild()?.artifact || forcedBuild()?.championPerks || [] }); }
  catch (e) { console.warn('artifact pick', e); }
}

// Boss weapon-fit table from the simulator thread (data/sim/encounter-weapons.json)
let encWeapons = null;
loadExoticModes(); // community PvE/PvP exotic lean (data/exotic-modes.json); unknown = neutral
fetch('./data/sim/encounter-weapons.json?v=1797482990').then((r) => (r.ok ? r.json() : null)).then((d) => { encWeapons = d?.encounters || null; }).catch(() => {});
const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function bossFit(actName, encName) {
  if (!encWeapons) return null;
  const e = encWeapons.find((x) => fold(x.activity).replace(/^the /, '') === fold(actName).replace(/^the /, '') && fold(encName).includes(fold(x.boss)));
  if (!e) return null;
  const tab = (list) => Object.fromEntries((list || []).map((x) => [x.type, x.fit]));
  return { boss: e.boss, heavy: tab(e.heavy), special: tab(e.special), best: { heavy: e.heavy?.[0], special: e.special?.[0] } };
}

// Solo Master dungeon picks from the simulator thread (data/sim/solo-dungeons.json)
let soloData = null;
fetch('./data/sim/solo-dungeons.json?v=1797482990').then((r) => (r.ok ? r.json() : null)).then((d) => { soloData = d; if (document.querySelector('#activities .act-card')) renderActivities(); }).catch(() => {});
const SIM_TYPE_NAME = { pulse: ['Pulse Rifle'], sniper: ['Sniper Rifle'], linearfusion: ['Linear Fusion Rifle'], rocket: ['Rocket Launcher'], sword: ['Sword'], bow: ['Combat Bow'], glaive: ['Glaive'], machinegun: ['Machine Gun'], fusion: ['Fusion Rifle'], handcannon: ['Hand Cannon'], smg: ['Submachine Gun'], auto: ['Auto Rifle'], scout: ['Scout Rifle'], shotgun: ['Shotgun'], sidearm: ['Sidearm'], trace: ['Trace Rifle'], grenadelauncher: ['Grenade Launcher'], heavysniper: ['Sniper Rifle'], heavybow: ['Combat Bow'], heavytrace: ['Trace Rifle'], heavyfusion: ['Fusion Rifle'] };
const SIM_TYPE_LABEL = (t) => (SIM_TYPE_NAME[t] ? (t.startsWith('heavy') ? 'Heavy ' : '') + SIM_TYPE_NAME[t][0] : t);
function soloDungeon(actName) { return soloData?.dungeons?.find((d) => fold(d.name) === fold(actName)) || null; }
function soloPick() {
  const e = state.encounter;
  if (!e || e.enc !== 'solo') return null;
  const act = ACTIVITIES.find((a) => a.id === e.act);
  const d = act && soloDungeon(act.name);
  const pick = d?.picks?.[e.pick || 0];
  return pick ? { act, d, pick, idx: e.pick || 0 } : null;
}
function soloProfile() {
  const sp = soloPick();
  if (!sp) return null;
  const { act, d, pick, idx } = sp;
  const w = d.weights || {};
  const max = Math.max(w.survival || 0, w.adclear || 0, w.dps || 0, 1);
  const b = pick.build;
  const prefer = Object.values(b.weapons || {}).flatMap((x) => SIM_TYPE_NAME[x.type] || []);
  // Heavy/special fit: best value across the dungeon's bosses
  const merge = (key) => { const o = {}; for (const boss of d.bosses || []) for (const x of boss[key] || []) o[x.type] = Math.max(o[x.type] || 0, x.fit); return o; };
  return {
    label: `${act.name} · Solo Master (pick ${idx + 1})`,
    jobs: { survival: (w.survival || 0) / max, adclear: (w.adclear || 0) / max, dps: (w.dps || 0) / max },
    prefer, avoid: [], exotics: [b.exotic].filter(Boolean), words: [], mods: [], preferBoost: 10,
    weaponFit: { boss: 'all bosses', heavy: merge('heavy'), special: merge('special') },
  };
}
const forcedBuild = () => soloPick()?.pick.build || null;

function currentEncounter() {
  if (!state.encounter) return null;
  if (state.encounter.enc === 'solo') return soloProfile();
  const p = encounterProfile(state.encounter.act, state.encounter.enc);
  if (p) {
    const [actName, encName] = p.label.split(' · ');
    p.weaponFit = bossFit(actName, encName);
  }
  return p;
}

function reroll() {
  try {
    // Roll several candidates and keep the one whose pieces feed each other best.
    const args = {
      inv: state.inv, manifest: state.manifest, charId: state.charId,
      locks: state.locks, previous: state.build, score: state.score, filters: state.filters,
      statPriority: state.statPriority, statFocus: state.statFocus,
      encounter: currentEncounter(),
      goal: goalProfile(state.filters.goal || 'all'),
      forced: forcedBuild(),
    };
    let best = null;
    const t0 = performance.now();
    // Variety: what the last 8 rolls used gets a small penalty, and the subclass is settled first
    // (fresh one preferred) so the best-of-16 compares builds of the same subclass.
    const recent = getLocal('recentRolls', []);
    const seen = (key, v) => recent.filter((r) => (Array.isArray(r[key]) ? r[key].includes(v) : r[key] === v)).length;
    const setNames = (b) => (b.setPlan || []).map((p) => state.manifest.sets?.[p.h]?.name).filter(Boolean);
    const exoticWeapons = (b) => ['kinetic', 'energy', 'power'].map((k) => state.inv.items.find((x) => x.id === b.weapons?.[k])).filter((w) => w?.exotic).map((w) => w.name);
    let subPick = null;
    args.recentSets = {};
    for (const r of recent) for (const n of r.sets || []) args.recentSets[n] = (args.recentSets[n] || 0) + 1;
    args.recentThemes = {};
    for (const r of recent) if (r.th) args.recentThemes[r.th] = (args.recentThemes[r.th] || 0) + 1;
    for (let i = 0; i < 16; i++) {
      if (i === 0 && !forcedBuild()?.subclass && !state.locks.subclass) {
        // Least-recent subclass, straight from the character (no throwaway rolls: they cost ~3 candidates)
        const el = state.filters.element || 'any';
        const SUB_EL = { dawnblade: 'solar', gunslinger: 'solar', sunbreaker: 'solar', stormcaller: 'arc', arcstrider: 'arc', striker: 'arc', voidwalker: 'void', nightstalker: 'void', sentinel: 'void', shadebinder: 'stasis', revenant: 'stasis', behemoth: 'stasis', broodweaver: 'strand', threadrunner: 'strand', berserker: 'strand', prismatic: 'prismatic' };
        const elOf = (n) => SUB_EL[Object.keys(SUB_EL).find((k) => n.toLowerCase().includes(k))];
        const subs = state.inv.items.filter((x) => x.def.type === 16 && x.owner === state.charId).map((x) => x.name).filter((n) => elOf(n) && (el === 'any' || elOf(n) === el));
        const fewest = Math.min(...subs.map((n) => seen('sub', n)));
        const fresh = subs.filter((n) => seen('sub', n) === fewest);
        subPick = fresh[Math.floor(Math.random() * fresh.length)] || null;
      }
      const cand = rollBuild(subPick ? { ...args, forced: { ...(args.forced || {}), subclass: subPick } } : args);
      // Offline simulator score for the chosen goal (Warlock tables so far; others score 0)
      const byIdW = (id) => state.inv.items.find((x) => x.id === id);
      const weaponElements = ['kinetic', 'energy', 'power'].map((k) => DAMAGE[byIdW(cand.weapons?.[k])?.damage]).filter(Boolean);
      // Sim weapon-type ids by ammo slot (anti-champion artifact perks need the matching weapon)
      const SIM_TYPE = { 'hand cannon': 'handcannon', 'pulse rifle': 'pulse', 'submachine gun': 'smg', 'auto rifle': 'auto', 'scout rifle': 'scout', 'combat bow': 'bow', 'crossbow': 'crossbow', 'sidearm': 'sidearm', 'sniper rifle': 'sniper', 'fusion rifle': 'fusion', 'shotgun': 'shotgun', 'glaive': 'glaive', 'trace rifle': 'trace', 'machine gun': 'machinegun', 'rocket launcher': 'rocket', 'linear fusion rifle': 'linearfusion', 'sword': 'sword', 'grenade launcher': 'grenadelauncher' };
      const weaponTypes = {};
      for (const k of ['kinetic', 'energy', 'power']) {
        const w = byIdW(cand.weapons?.[k]); if (!w) continue;
        const slot = { 1: 'primary', 2: 'special', 3: 'heavy' }[w.def.ammo];
        const t = SIM_TYPE[(w.def.typeName || '').toLowerCase()];
        if (slot && t && !weaponTypes[slot]) weaponTypes[slot] = t;
      }
      addArtifact(cand);
      try { cand.sim = simScore(cand, state.filters.goal || 'all', { weaponElements, weaponTypes, gm: gmArgs() }); } catch (e) { cand.sim = null; }
      const fresh = 1.5 * seen('ex', cand.exoticName) + setNames(cand).reduce((a, n) => a + 1.2 * seen('sets', n), 0) + exoticWeapons(cand).reduce((a, n) => a + 1.2 * seen('exw', n), 0);
      // Judge (Colin 2026-12-17): a failed check (no real engine / exotic unused) ranks below any pass;
      // one failure above two. Then engine, job fit, survival, conflicts. The sim only breaks ties.
      const jd = cand.judge;
      const sc = (jd ? -100 * jd.fails.length + jd.score : (cand.loopCheck ? cand.loopCheck.score : 0)) + (cand.sim && !cand.sim.missing ? 1 * cand.sim.score : 0) - fresh;
      if (!best || sc > best.sc) best = { b: cand, sc };
      if (performance.now() - t0 > 900) break; // keep rerolls snappy
      window.__rolls = i + 1;
    }
    state.build = best.b;
    setLocal('recentRolls', [...recent, { sub: best.b.subclass?.name, ex: best.b.exoticName, sets: setNames(best.b), exw: exoticWeapons(best.b), th: best.b.keyTheme?.id }].slice(-8));
    if (!state.build.artifact) addArtifact(state.build);
    setLocal('build', state.build);
  } catch (e) {
    console.error(e);
    state.build = null;
    status(e.message, 'err');
  }
  rerollFashion();
}

// Stat priority changed: keep exotic, subclass, weapons and set split; re-pick the armor copies.
function rerollArmorOnly() {
  if (!state.build) return;
  try {
    state.build = rollBuild({
      inv: state.inv, manifest: state.manifest, charId: state.charId,
      locks: { exotic: true, subclass: true, kinetic: true, energy: true, power: true },
      previous: state.build, score: state.score, filters: state.filters,
      statPriority: state.statPriority, statFocus: state.statFocus, keepSets: true,
      encounter: currentEncounter(), forced: forcedBuild(),
      goal: goalProfile(state.filters.goal || 'all'),
    });
    setLocal('build', state.build);
  } catch (e) {
    status(e.message, 'err');
  }
  rerollFashion();
}

function rerollFashion() {
  try {
    state.fashion = rollFashion({
      inv: state.inv, manifest: state.manifest, build: state.build,
      locks: state.fashionLocks, previous: state.fashion, themeName: state.fashionTheme,
    });
    setLocal('fashion', state.fashion);
  } catch (e) {
    console.error(e);
    state.fashion = null;
  }
}

function renderAll() {
  renderChars();
  renderFilters();
  renderBuild();
  renderFashion();
  renderVault();
  renderActivities();
  renderSaved();
}

// ---------- character picker ----------
// Class glyphs: SVG paths from DIM (MIT, github.com/DestinyItemManager/DIM, shell/icons/custom/*Proportional.ts)
const CLASS_GLYPH = {
  hunter: 'm11.297 7 4.703-.016-4.705 7.078 4.705-.016-5.02 7.551h-4.77l4.764-7.062h-4.764l4.762-7.059h-4.762l5.083-7.534 4.707-.017zm9.406 0-4.703-7.075 4.707.017 5.083 7.534h-4.762l4.762 7.059h-4.764l4.764 7.062h-4.77l-5.02-7.551 4.705.016-4.705-7.078z',
  titan: 'm15.214 10.986-8.925-5.153v10.306zm1.572 0 8.925 5.153v-10.306zm8.109-5.629-8.856-5.193-8.896 5.17 8.896 5.136zm-.023 11.274-8.833-5.101-8.873 5.123 8.873 5.183z',
  warlock: 'm5.442 18.786 7.255-11.65-2.71-4.322-9.987 15.972zm5.986 0 4.28-6.849-2.717-4.333-6.992 11.182zm7.83-11.611 7.316 11.611h5.426l-10.015-15.972zm-7.26 11.611h8.004l-4.008-6.392zm6.991-11.182-2.703 4.324 4.302 6.858h5.413zm-5.707-.459 2.71-4.331 2.71 4.331-2.703 4.326z',
};
const classGlyph = (cls) => `<svg class="cls-svg" viewBox="0 0 32 22" aria-hidden="true"><path fill="currentColor" d="${CLASS_GLYPH[cls] || ''}"/></svg>`;
function renderChars() {
  const el = $('#chars');
  if (!state.inv) { el.innerHTML = ''; return; }
  const ORDER = ['Warlock', 'Hunter', 'Titan'];
  const chars = [...state.inv.characters].sort((a, b) => ORDER.indexOf(a.className) - ORDER.indexOf(b.className));
  el.innerHTML = chars.map((c) =>
    `<button class="cls ${c.id === state.charId ? 'on' : ''}" data-id="${esc(c.id)}" data-class="${esc(c.className.toLowerCase())}">
      <span class="cls-in">${classGlyph(c.className.toLowerCase())}<span class="cls-name">${esc(c.className)}</span><span class="cls-light">${c.light}</span></span>
    </button>`).join('');
  for (const b of el.querySelectorAll('button')) {
    b.onclick = () => {
      if (b.dataset.id === state.charId) return;
      state.charId = b.dataset.id;
      setLocal('charId', state.charId);
      state.locks = {};
      setLocal('locks', state.locks);
      state.filters.exotic = 'any';
      setLocal('filters', state.filters);
      refreshArtifact().then(() => { reroll(); renderAll(); });
    };
  }
}

// ---------- Filters (left) ----------
function setFilter(key, value) {
  state.filters[key] = value;
  setLocal('filters', state.filters);
  state.locks = {}; // a filter change should show up right away, so clear build locks
  setLocal('locks', state.locks);
  reroll();
  renderFilters();
  renderBuild();
  renderFashion();
}

function seg(key, options) {
  return `<div class="seg">${options.map(([v, label]) =>
    `<button class="${String(state.filters[key]) === String(v) ? 'on' : ''}" data-f="${key}" data-v="${esc(v)}">${esc(label)}</button>`).join('')}</div>`;
}

function renderFilters() {
  const el = $('#filters');
  if (!state.inv) { el.innerHTML = '<div class="pad muted">Loading...</div>'; return; }
  const f = state.filters;
  const exotics = exoticArmorFor(state.inv, state.charId);
  const types = weaponTypesOwned(state.inv);
  const exoticWeapons = exoticWeaponsOwned(state.inv, state.charId);
  el.innerHTML = `
    <div class="pad">
      <div class="drawer-head"><b>Filters</b><button class="x" data-close>✕</button></div>

      <div class="label">Exotic armor <span class="muted small">${f.exotic === 'any' ? 'any' : esc(exotics.find((e) => String(e.hash) === String(f.exotic))?.name || '')}</span></div>
      <div class="grid">
        <button class="tile any ${f.exotic === 'any' ? 'on' : ''}" data-exo="any" title="Any">Any</button>
        ${exotics.map((e) => `<button class="tile ${String(f.exotic) === String(e.hash) ? 'on' : ''}" data-exo="${e.hash}" title="${esc(e.name)}">${icon(e.def.icon, 'tile-img')}</button>`).join('')}
      </div>

      <div class="label">Element</div>
      ${seg('element', [['any', 'Any'], ...ELEMENTS.map((e) => [e, ELEMENT_LABEL[e]])])}

      <div class="label">Exotic weapon <span class="muted small">${['any', 'none', 'only'].includes(String(f.exoticWeapon)) ? '' : esc(exoticWeapons.find((w) => String(w.hash) === String(f.exoticWeapon))?.name || '')}</span></div>
      ${seg('exoticWeapon', [['any', 'Any'], ['none', 'None'], ['only', 'Must have']])}
      <div class="grid">
        ${exoticWeapons.map((w) => `<button class="tile ${String(f.exoticWeapon) === String(w.hash) ? 'on' : ''}" data-exw="${w.hash}" ${weaponTipAttrs(w)}>${icon(w.def.icon, 'tile-img')}</button>`).join('')}
      </div>

      <div class="label">Armor</div>
      ${seg('armorMode', [['sets', 'Build on set bonuses'], ['current', 'Keep my armor']])}

      <div class="label">Weapon rolls</div>
      ${seg('godRollsOnly', [[false, 'Any roll'], [true, 'God rolls only']])}

      <div class="label">Exclude weapon types <span class="muted small">(tap to exclude)</span></div>
      <div class="chips">${types.map((t) => `<button class="chip ${f.excludeTypes.includes(t) ? 'off' : ''}" data-type="${esc(t)}">${esc(t)}</button>`).join('')}</div>

      <button id="f-reset" class="wide">Reset filters</button>
    </div>`;

  for (const b of el.querySelectorAll('[data-exo]')) {
    b.onclick = () => setFilter('exotic', b.dataset.exo === state.filters.exotic ? 'any' : b.dataset.exo);
  }
  for (const b of el.querySelectorAll('[data-exw]')) {
    b.onclick = () => setFilter('exoticWeapon', b.dataset.exw === String(state.filters.exoticWeapon) ? 'any' : b.dataset.exw);
  }
  for (const b of el.querySelectorAll('[data-f]')) {
    b.onclick = () => {
      let v = b.dataset.v;
      if (v === 'true') v = true; else if (v === 'false') v = false;
      setFilter(b.dataset.f, v);
    };
  }
  for (const b of el.querySelectorAll('[data-type]')) {
    b.onclick = () => {
      const t = b.dataset.type;
      const list = new Set(state.filters.excludeTypes);
      if (list.has(t)) list.delete(t); else list.add(t);
      setFilter('excludeTypes', [...list]);
    };
  }
  $('#f-reset').onclick = () => { state.filters = { ...DEFAULT_FILTERS, excludeTypes: [] }; setFilter('exotic', 'any'); };
  el.querySelector('[data-close]').onclick = closeDrawers;
}

// ---------- Build (center) ----------
function lockBtn(key, locks = state.locks, attr = 'data-lock') {
  const on = locks[key];
  return `<button class="lock ${on ? 'on' : ''}" ${attr}="${key}" aria-label="Lock">${on ? '🔒' : '🔓'}</button>`;
}

function activeFilterCount() {
  const f = state.filters;
  return Number(String(f.exotic) !== 'any') + Number(f.element !== 'any') + Number(f.exoticWeapon !== 'any') +
    Number(f.armorMode !== 'sets') + Number(Boolean(f.godRollsOnly)) + f.excludeTypes.length;
}

// Sample the exotic render's backdrop (top and bottom edge colors) so the bar
// can paint the same gradient behind it and the picture has no visible box.
const shotColors = new Map();
function blendShot(bar, shot) {
  if (!bar || !shot) return;
  const apply = (c) => { if (c) { bar.style.setProperty('--ex-top', c[0]); bar.style.setProperty('--ex-bot', c[1]); } };
  if (shotColors.has(shot)) return apply(shotColors.get(shot));
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const w = 64, h = 36, cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0, w, h);
      const avg = (y) => {
        const d = cx.getImageData(0, y, w, 1).data; let r = 0, g = 0, b2 = 0, n = 0;
        for (let x = 0; x < w; x++) { if (x > 6 && x < w - 7) continue; r += d[x * 4]; g += d[x * 4 + 1]; b2 += d[x * 4 + 2]; n++; }
        return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b2 / n)})`;
      };
      const c = [avg(1), avg(h - 2)];
      shotColors.set(shot, c); apply(c);
    } catch { shotColors.set(shot, null); }
  };
  img.src = `https://www.bungie.net${shot}`;
}

const AMMO = { 1: 'Primary', 2: 'Special', 3: 'Heavy' };
function weaponTipAttrs(w) {
  const t = weaponTip(w, state.manifest);
  return `data-tip-name="${esc(w.name)}" data-tip-kind="${esc(t.kind)}" data-tip-best="${esc(t.best)}" data-tip-text="${esc(t.text)}" data-tip-el="${esc(DAMAGE[w.damage] || '')}"`;
}

function renderBuild() {
  const el = $('#build');
  const n = activeFilterCount();
  $('#open-filters').textContent = n ? `☰ Filters (${n})` : '☰ Filters';
  const b = state.build;
  if (!state.inv) return;
  if (!b) {
    el.innerHTML = `<div class="card center"><p>No build fits these filters.</p><button id="reroll" class="big">Try again</button></div>`;
    $('#reroll').onclick = () => { reroll(); renderBuild(); renderFashion(); };
    return;
  }
  const byId = new Map(state.inv.items.map((i) => [i.id, i]));
  const exotic = byId.get(b.exoticId);
  const where = (it) => (it.owner === 'vault' ? 'vault' : it.owner === b.charId ? (it.equipped ? 'equipped' : 'on you') : 'other char');

  // Weapon mod + masterwork as they are on your copy, plus a suggested mod for this build.
  const encJob = (() => { const e = currentEncounter(); if (!e) return null; return Object.entries(e.jobs).sort((x, y) => y[1] - x[1])[0][0]; })();
  b.weaponMods = [];
  const weaponMods = (w) => {
    const M = state.manifest.items;
    let modIdx = -1; let mw = null;
    w.sockets.forEach((sk, i) => {
      const d = M[sk.plug];
      const pc = d?.pc || '';
      if (pc.startsWith('v400.weapon.mod_')) modIdx = i;
      if (pc.startsWith('v400.plugs.weapons.masterworks.stat')) mw = d;
    });
    if (modIdx === -1) {
      const di = (w.def.sockets || []).findIndex((sd) => (M[sd.initial]?.pc || '').startsWith('v400.weapon.mod_'));
      modIdx = di;
    }
    const cur = modIdx >= 0 ? M[w.sockets[modIdx]?.plug] : null;
    const curName = cur && !/^empty/i.test(cur.name) ? cur : null;
    // suggestion among mods you own that fit this socket
    const setHash = modIdx >= 0 ? w.def.sockets?.[modIdx]?.plugSet : null;
    const owned = setHash ? (availablePlugs(state.inv, b.charId, setHash) || state.manifest.plugSets[setHash] || []) : [];
    const usable = (list) => list.map((h) => M[h]).filter((d) => d && d.name && !/^empty/i.test(d.name) && (w.def.adept || !/^adept/i.test(d.name)));
    // Bungie's plug lists only show a few special weapon mods as "owned", so use the socket's full list.
    const opts = usable([...new Set([...owned, ...(setHash ? state.manifest.plugSets[setHash] || [] : [])])]);
    const t = w.def.typeName || '';
    const heavy = w.bucket === BUCKETS.power;
    const special = /Sniper|Shotgun|Fusion|Glaive|Grenade Launcher|Trace/.test(t) && !heavy;
    let prefs;
    const pvp = state.filters.mode === 'pvp';
    if (pvp && !heavy) prefs = ['anti-flinch', 'ballistics', 'targeting', 'counterbalance', 'quick access'];
    else if (heavy || (encJob === 'dps' && special)) prefs = ['backup mag', 'adept mag', 'abundant ammo', 'enhanced reload', 'synergy'];
    else if (special) prefs = ['backup mag', 'adept mag', 'abundant ammo', 'quick access', 'enhanced reload'];
    else prefs = ['synergy', 'ballistics', 'counterbalance', 'targeting', 'enhanced range'];
    let pick = null;
    for (const p of prefs) { pick = opts.find((d) => d.name.toLowerCase().includes(p)); if (pick) break; }
    const suggest = pick && (!curName || curName.hash !== pick.hash) && (!curName || !prefs.slice(0, 2).some((p) => curName.name.toLowerCase().includes(p))) ? pick : null;
    // Remember it so Equip can put the suggested mod on
    if (suggest && modIdx >= 0) (b.weaponMods ||= []).push({ itemId: w.id, piece: w.name, index: modIdx, hash: suggest.hash, name: suggest.name });
    const chip = (d, cls, kind) => `<span class="wmod ${cls}" data-tip-name="${esc(d.name)}" data-tip-kind="${esc(kind)}" data-tip-text="${esc(fullText(state.manifest, d.hash))}">${icon(d.icon, 'wm-img')}${esc(d.name)}</span>`;
    const mwName = mw?.name ? mw.name.replace(/^Masterworked:\s*/i, '').replace(/^Tier (\d+):\s*(.+)$/, '$2 T$1') : '';
    return `<div class="wmods">
      ${curName ? chip(curName, '', 'Weapon mod (on your copy)') : '<span class="wmod empty">No mod</span>'}
      ${suggest ? `<span class="wm-arrow">→</span>${chip(suggest, 'sug', 'Suggested weapon mod for this build')}` : ''}
      ${mwName ? `<span class="wmod mw" title="Masterwork">MW · ${esc(mwName)}</span>` : (w.crafted ? '<span class="wmod mw">MW · crafted</span>' : '')}
    </div>`;
  };

  // The weapon's rolled perks, gold when their text mentions something the kit does
  const KIT_WORDS = ['jolt', 'volatile', 'scorch', 'ignit', 'unravel', 'sever', 'suspend', 'slow', 'freez', 'shatter', 'weaken', 'blind', 'radiant', 'amplif', 'restoration', 'cure', 'woven mail', 'frost armor', 'devour', 'invisib', 'threadling', 'tangle', 'stasis crystal', 'orb', 'grenade', 'melee', 'class ability', 'super', 'overshield', 'heal', 'arc', 'solar', 'void', 'strand', 'stasis'];
  const kitLc = (b.kitText || '').toLowerCase();
  const perkChip = (d, kind) => {
    const txt = fullText(state.manifest, d.hash).toLowerCase();
    const links = kind === 'Barrel / mag' ? [] : KIT_WORDS.filter((k) => new RegExp('\\b' + k).test(txt) && new RegExp('\\b' + k).test(kitLc)).slice(0, 4);
    return `<span class="wperk ${kind === 'Barrel / mag' ? 'bm' : ''} ${links.length ? 'link' : ''}" data-tip-name="${esc(d.name)}" data-tip-kind="${esc(kind)}" ${links.length ? `data-tip-best="Links to your kit: ${esc(links.join(', '))}"` : ''} data-tip-text="${esc(fullText(state.manifest, d.hash))}">${icon(d.icon, 'wp-img')}<span>${esc(d.name)}</span></span>`;
  };

  const weaponRow = (key) => {
    const w = byId.get(b.weapons[key]);
    if (!w) return '';
    const el2 = DAMAGE[w.damage];
    const ammo = AMMO[w.def.ammo];
    const t = weaponTip(w, state.manifest);
    const p = weaponParts(w);
    weaponMods(w); // records the suggested mod for Equip; details go in the tooltip
    const sug = (b.weaponMods || []).find((m) => m.itemId === w.id);
    const mwName = p.mw?.name ? p.mw.name.replace(/^Masterworked:\s*/i, '').replace(/^Tier (\d+):\s*(.+)$/, '$2 T$1') : (w.crafted ? 'crafted' : '');
    const extra = [
      b.weaponReasons[key] ? 'Why it was picked: ' + b.weaponReasons[key] : '',
      `Mod: ${p.mod && !/^empty/i.test(p.mod.name) ? p.mod.name : 'none'}${sug ? ` → Equip adds ${sug.name}` : ''}${mwName ? ' · Masterwork: ' + mwName : ''}`,
      p.perks.length ? 'Barrel / mag: ' + p.perks.map((d) => d.name).join(', ') : '',
      `Where: ${where(w)}`,
    ].filter(Boolean).join('\n');
    const best = [t.best, extra].filter(Boolean).join('\n');
    const traits = [...(w.exotic && p.frame ? [[p.frame, 'Exotic perk']] : []), ...p.traits.map((d) => [d, 'Trait'])].slice(0, 2);
    const elName = el2 ? el2[0].toUpperCase() + el2.slice(1) : '';
    return `<div class="wtile2" style="--el: var(--${esc(el2 || 'gold')})">
      <div class="wt2-ic" data-tip-name="${esc(w.name)}" data-tip-kind="${esc(t.kind)}" data-tip-best="${esc(best)}" data-tip-text="${esc(t.text)}" data-tip-el="${esc(el2 || '')}">${icon(w.def.icon)}</div>
      <div class="wt2-info">
        <div class="wt2-name">${esc(w.name)}${w.exotic ? '<span class="wt2-ex">Exotic</span>' : ''}</div>
        <div class="wt2-type">${ammo ? `<img class="wt2-ammo" src="https://www.bungie.net/img/destiny_content/ammo_types/${ammo.toLowerCase()}.png" alt="${ammo}" title="${ammo} ammo">` : ''}<span class="dmg ${esc(el2)}">${esc(elName)}</span> ${esc(w.def.typeName)}</div>
      </div>
      <div class="wt2-perks">${traits.map(([d, k]) => perkChip(d, k)).join('')}</div>
      <div class="wt2-lock">${lockBtn(key)}</div>
    </div>`;
  };

  const sc = b.subclass;
  const plugIcon = (h) => state.manifest.items[h]?.icon;
  const KIND_LABEL = { supers: 'Super', grenades: 'Grenade', melee: 'Melee', class_abilities: 'Class ability', movement: 'Movement' };
  const scEl = sc.element || b.element;
  const tipAttrs = (hash, name, kind) => `data-tip-name="${esc(name)}" data-tip-kind="${esc(kind)}" data-tip-text="${esc(fullText(state.manifest, hash))}" data-tip-el="${esc(scEl)}"`;
  const chips = (list, size = '', kindName = '') => (list.length ? `<div class="plugs ${size}">${list.map((x) => `
      <div class="plug ${x.kind === 'supers' ? 'super' : ''}" ${tipAttrs(x.hash, x.name, KIND_LABEL[x.kind] || kindName)}>${icon(plugIcon(x.hash), 'plug-img')}<span>${esc(x.name)}</span></div>`).join('')}</div>`
    : '<span class="muted small">none found</span>');

  const modChips = (bk) => (b.armorMods?.[bk] || []).map((m) => `
    <div class="modtile ${m.changed ? 'new' : ''}" data-tip-name="${esc(m.name)}" data-tip-kind="Armor mod${m.cost ? ` · ${m.cost} energy` : ''}${m.changed ? ' · new' : ''}" data-tip-text="${esc(fullText(state.manifest, m.hash))}">
      <div class="mt-icon">${icon(m.icon, 'mt-img')}${m.cost ? `<b class="cost">${m.cost}</b>` : ''}</div>
      <div class="mt-name">${esc(m.name)}</div>
    </div>`).join('');
  const armorRows = ARMOR_BUCKETS.map((bk) => {
    const a = byId.get(b.armor[bk]);
    return a ? `<div class="armor-row">
      <div class="row">${icon(a.def.icon)}<div class="grow"><div class="name">${esc(SLOT_NAMES[bk])}: ${esc(a.name)}${a.exotic ? ' ★' : ''}${a.gearTier ? ` <span class="muted">T${a.gearTier}</span>` : ''}</div>
      </div></div><div class="modtiles">${modChips(bk) || '<span class="muted small">no mods</span>'}</div></div>` : '';
  }).join('');

  const setsHtml = (b.sets || []).map((s) => `
    <div class="set"><b>${esc(s.name)}</b> <span class="muted">${s.pieces} pc</span>
      ${s.perks.map((p) => `<div class="setperk ${p.active ? 'on' : ''}"><span>${p.count}pc</span> <b>${esc(p.name)}</b> ${esc(p.desc)}</div>`).join('')}
    </div>`).join('');

  const capW = (w) => w.replace(/\b\w/g, (c) => c.toUpperCase());
  const linkTile = (it, word) => `
      <div class="lk ${isCore(it) ? 'core' : ''}" data-tip-name="${esc(it.name)}" data-tip-kind="${esc(it.kind || '')} · ${it.role === 'makes' ? 'makes' : 'uses'} ${esc(capW(word))}${isCore(it) ? ' · core' : ''}" data-tip-text="${esc(it.text || '')}" data-tip-el="${esc(b.element)}">
        ${icon(it.icon, 'lk-img')}
      </div>`;
  const LINK_COLS = [
    ['exotic', 'Exo'],
    ['kit', 'Subclass'],
    ['frag', 'Fragments'],
    ['weap', 'Weapons'],
    ['mods', 'Mods / sets'],
  ];
  const colOf = (kind = '') => (kind === 'Exotic armor' ? 'exotic' : kind === 'Fragment' ? 'frag'
    : kind.startsWith('Weapon') ? 'weap' : (kind === 'Armor mod' || kind === 'Set bonus') ? 'mods' : 'kit');
  // Importance: pieces that show up across many keywords (plus the exotic and aspects) are the core.
  const linkCount = new Map();
  for (const l of b.links || []) for (const x of l.items || []) linkCount.set(x.name, (linkCount.get(x.name) || 0) + 1 + (x.role === 'makes' ? 0.5 : 0));
  const weightOf = (x) => (linkCount.get(x.name) || 0) + (x.kind === 'Exotic armor' ? 3 : x.kind === 'Aspect' ? 1.5 : 0);
  const weights = [...new Set((b.links || []).flatMap((l) => (l.items || []).map((x) => x.name)))]
    .map((n) => weightOf((b.links || []).flatMap((l) => l.items || []).find((x) => x.name === n))).sort((a, c) => c - a);
  const coreCut = weights.length ? weights[Math.max(0, Math.ceil(weights.length * 0.35) - 1)] : 0;
  // Core = pieces that sit in a chain that loops back (the engine of the build); fallback: most-linked pieces.
  const loopPieces = new Set((b.loop || []).filter((c) => c.loops).flatMap((c) => c.steps.flatMap((st) => st.via.map((v) => v.piece))));
  const isCore = (it) => (loopPieces.size ? loopPieces.has(it.name) : weightOf(it) >= coreCut);
  const linkRows = (b.links || []).filter((l) => l.items).map((l) => {
    const cells = LINK_COLS.map(([key]) => {
      const its = l.items.filter((x) => colOf(x.kind) === key).sort((a, c) => (a.role === 'makes' ? 0 : 1) - (c.role === 'makes' ? 0 : 1));
      return `<div class="lk-cell">${its.map((x) => linkTile(x, l.word)).join('')}</div>`;
    }).join('');
    return `<div class="lk-r"><div class="lk-word">${esc(capW(l.word))}</div>${cells}</div>`;
  }).join('');
  const linksHtml = linkRows ? `
    <div class="lk-table ${getLocal('showMakers', false) ? 'show-makers' : ''}">
      <div class="lk-r lk-head"><div class="lk-h"></div>${LINK_COLS.map(([, label]) => `<div class="lk-h">${esc(label)}</div>`).join('')}</div>
      ${linkRows}
    </div>
    `
    : (b.links || []).map((l) => `<div class="link"><span class="pill kw">${esc(l.word)}</span> ${l.pieces.map(esc).join(' · ')}</div>`).join('');

  const hlItems = [
    { name: b.exoticName, kind: `${b.exoticSlot} exotic`, text: b.exoticBlurb },
    ...sc.aspects.map((x) => ({ name: x.name, kind: 'Aspect', text: fullText(state.manifest, x.hash) })),
    ...sc.fragments.map((x) => ({ name: x.name, kind: 'Fragment', text: fullText(state.manifest, x.hash) })),
    ...sc.abilities.map((x) => ({ name: x.name, kind: KIND_LABEL[x.kind] || 'Ability', text: fullText(state.manifest, x.hash) })),
    ...Object.values(b.weapons || {}).map((id) => byId.get(id)).filter(Boolean)
      .map((w) => ({ name: w.name, kind: w.def.typeName, text: fullText(state.manifest, w.hash), el: DAMAGE[w.damage] })),
    ...Object.values(b.armorMods || {}).flat().map((m) => ({ name: m.name, kind: 'Armor mod', text: fullText(state.manifest, m.hash) })),
    ...(b.sets || []).map((st) => ({ name: st.name, kind: 'Armor set', text: st.perks.map((x) => `${x.count}pc ${x.name}: ${x.desc}`).join('\n') })),
  ];
  const hl = makeHighlighter(hlItems, b.element);
  // Cause and effect chains: what each action sets off, step by step.
  const START_LABEL = { grenade: 'Grenade', melee: 'Melee', classAb: 'Class ability', weapon: 'Weapon kills', super: 'Super', finisher: 'Finisher', airDodge: 'Air dodge' };
  const chainHtml = (c) => {
    const steps = c.steps.map((st) => {
      const via = st.via.map((v) => `<span class="cv" data-tip-name="${esc(v.piece)}" data-tip-kind="${esc(v.kind || '')}" data-tip-text="${esc(v.sentence)}" data-tip-el="${esc(b.element)}">${icon(v.icon, 'cv-img')}</span>`).join('');
      const isRefill = !st.via.length;
      return `<span class="c-arrow ${isRefill ? 'refill' : ''}">${via || '<span class="c-ref">refills</span>'}<i>→</i></span><span class="c-node n-${esc(st.to)}">${esc(nodeLabel(st.to))}</span>`;
    }).join('');
    // "Why": each step with the exact sentence it comes from
    const why = c.steps.map((st) => {
      if (!st.via.length) return `<li><b>${esc(nodeLabel(st.to))}</b> comes back, so you can use it again.</li>`;
      const v = st.via[0];
      const more = st.via.length > 1 ? ` <span class="muted">(also ${st.via.slice(1).map((x) => esc(x.piece)).join(', ')})</span>` : '';
      return `<li><b>${esc(nodeLabel(st.to))}</b> from ${hl(v.piece)}${more}: <span class="quote">“${esc(v.sentence)}”</span></li>`;
    }).join('');
    return `<details class="chain ${c.loops ? 'loops' : ''}">
      <summary class="c-row"><span class="c-node start">${esc(START_LABEL[c.start] || c.label)}</span>${steps}${c.loops ? '<span class="c-loop" title="Loops back to the start">↺</span>' : ''}</summary>
      <ol class="c-why">${why}</ol>
    </details>`;
  };
  const chains = (b.loop || []).filter((c) => c.steps.length);
  const loopSteps = chains.length ? (b.summary?.steps || []).filter((x) => !/ is a hub:| cash(es)? in on it|comes from .* so it's up|all scale off/.test(x)) : (b.summary?.steps || []);
  // Play loop as a diagram (Colin 2026-12-17): each loop is a ring of what happens, with the
  // pieces that cause each step sitting on the links. Hover anything for the exact sentence.
  const checkItems = (() => {
    const lc2 = b.loopCheck;
    if (!lc2) return { warn: [], dead: [] };
    return {
      warn: lc2.unfed.slice(0, 6).map((u) => `${u.piece} needs ${u.needs.map(nodeLabel).join(' or ')}, but nothing here makes it.`),
      dead: lc2.deadEnds.slice(0, 6).map((d) => `${nodeLabel(d.node)}: ${d.why}.`),
    };
  })();
  const simB = b.sim && !b.sim.missing ? b.sim : null;
  const fmtS = (v) => (v > 0 ? '+' : '') + Number(v).toFixed(1);
  const themeNode = b.keyTheme ? (b.keyTheme.id === 'frost' ? 'frostArmor' : b.keyTheme.id) : null;
  const hasTheme = (c) => c.steps.some((st) => st.to === themeNode);
  const tabLabel = (c) => `${START_LABEL[c.start] || c.label} → ${nodeLabel((c.steps.find((st) => st.to === themeNode) || c.steps[c.steps.length - 1]).to)}`;
  const engSig = b.judge?.engine ? b.judge.engine.start + '>' + b.judge.engine.steps.map((st) => st.to).join('>') : null;
  const rank = (c) => (engSig && c.start + '>' + c.steps.map((st) => st.to).join('>') === engSig ? 10 : 0) + (c.loops ? 2 : 0) + (hasTheme(c) ? 1 : 0);
  const seenTab = new Set();
  const ringChains = [...chains].sort((x, y) => rank(y) - rank(x)).filter((c) => { const k = tabLabel(c); if (seenTab.has(k)) return false; seenTab.add(k); return true; }).slice(0, 4);
  const ringHtml = (c, ci) => {
    const nodes = [{ id: c.start, label: START_LABEL[c.start] || c.label }, ...c.steps.map((st) => ({ id: st.to, label: nodeLabel(st.to) }))];
    // A loop that ends where it started: don't draw the start twice
    let popped = false;
    if (c.loops && nodes.length > 2 && nodes[nodes.length - 1].label === nodes[0].label) { nodes.pop(); popped = true; }
    const n = nodes.length;
    const pos = (i, r = 1) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [50 + 39 * r * Math.cos(ang), 50 + 40 * r * Math.sin(ang)]; };
    const nodeEls = nodes.map((nd, i) => { const [x, y] = pos(i); return `<div class="rg-node c-node n-${esc(nd.id)} ${i === 0 ? 'start' : ''} ${nd.id === themeNode ? 'is-theme' : ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">${esc(nd.label)}</div>`; }).join('');
    // Links: step k goes from node k to node k+1 (the last one closes the loop)
    const links = c.steps.slice(0, c.loops ? n : n - 1).map((st, k) => {
      const mid = k + 0.5;
      const [x, y] = pos(mid, 1);
      // Arrow on the ring just past the icon, pointing along the flow (ring is 1.35:1)
      const chevAt = (t) => { const a = -Math.PI / 2 + (t * 2 * Math.PI) / n; const [cx, cy] = pos(t); return [cx, cy, Math.atan2(40 * Math.cos(a) / 1.35, -39 * Math.sin(a)) * 180 / Math.PI]; };
      const [chx, chy, chA] = chevAt(k + 0.74);
      const vias = st.via.slice(0, 3).map((v) => `<span class="rg-via" data-tip-name="${esc(v.piece)}" data-tip-kind="${esc(v.kind || '')}" data-tip-text="${esc(v.sentence)}" data-tip-el="${esc(b.element)}">${icon(v.icon, 'rg-img')}</span>`).join('');
      return `<i class="rg-chev" style="left:${chx.toFixed(1)}%;top:${chy.toFixed(1)}%;transform:translate(-50%,-50%) rotate(${chA.toFixed(0)}deg)">➤</i><div class="rg-link" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">${vias || '<span class="rg-refill" title="Comes back on its own">⟳</span>'}</div>`;
    }).join('');
    // Energy refills the ability it started from: close the ring with a refill link
    const closer = c.loops && !popped ? (() => {
      const t = n - 0.5; const a = -Math.PI / 2 + (t * 2 * Math.PI) / n; const [x, y] = pos(t);
      const t2 = n - 0.26; const a2 = -Math.PI / 2 + (t2 * 2 * Math.PI) / n; const [x2, y2] = pos(t2);
      const ang = Math.atan2(40 * Math.cos(a2) / 1.35, -39 * Math.sin(a2)) * 180 / Math.PI;
      return `<i class="rg-chev" style="left:${x2.toFixed(1)}%;top:${y2.toFixed(1)}%;transform:translate(-50%,-50%) rotate(${ang.toFixed(0)}deg)">➤</i><div class="rg-link" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%"><span class="rg-refill" data-tip-name="Comes back" data-tip-text="${esc(nodes[n - 1].label)} refills ${esc(nodes[0].label)}, so the loop starts again.">⟳</span></div>`;
    })() : '';
    const gap = c.loops ? '' : `<div class="rg-open">doesn't loop back yet</div>`;
    return `<div class="rg ring-${ci} ${c.loops ? 'loops' : 'open'}">
      <svg class="rg-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><ellipse cx="50" cy="50" rx="39" ry="40" /></svg>
      ${nodeEls}${links}${closer}
      <div class="rg-center">
        ${b.keyTheme ? `<span class="theme-tag el-${esc(b.keyTheme.el)}">${esc(b.keyTheme.label)}</span>` : ''}
        <div class="rg-goal">${esc(b.keyTheme?.goal || b.summary?.headline || '')}</div>
        ${b.statOrder?.[0] ? `<div class="rg-stat">${esc(b.statOrder[0])} <b>${Math.round(b.statTotals?.[b.statOrder[0]] || 0)}</b></div>` : ''}
        ${gap}
      </div>
    </div>`;
  };
  const badges = [];
  const jd = b.judge;
  if (jd) {
    for (const f of jd.fails) badges.push(`<span class="pl-badge dead" data-tip-name="Check failed" data-tip-text="${esc(f === 'no real engine' ? 'No loop runs through two or more real pieces. Every other roll failed a check too, so this is the best one.' : 'The exotic\'s perk doesn\'t trigger from anything this build does.')}">${esc(f)}</span>`);
    const ER = { core: ['ok', 'Exotic: core', 'The exotic is one of the engine\'s links.'], support: ['ok', 'Exotic: support', 'The exotic feeds the engine without being part of the loop.'], weak: ['warn', 'Exotic: weak link', 'The exotic triggers, but only adds a side benefit the engine doesn\'t need.'] }[jd.exotic.role];
    if (ER) badges.push(`<span class="pl-badge ${ER[0]}" data-tip-name="${esc(ER[1])}" data-tip-text="${esc(ER[2] + (jd.exotic.edge?.sentence ? '\n\n“' + jd.exotic.edge.sentence + '”' : (jd.exotic.edge?.via?.[0]?.sentence ? '\n\n“' + jd.exotic.edge.via[0].sentence + '”' : '')))}">${esc(ER[1])}</span>`);
    for (const c of jd.conflicts) badges.push(`<span class="pl-badge warn" data-tip-name="Competing for ${esc(nodeLabel(c.res))}" data-tip-text="${esc(`${c.spenders.join(', ')} spend${c.spenders.length > 1 ? '' : 's'} it${c.wanters.length ? `; ${c.wanters.join(', ')} need${c.wanters.length > 1 ? '' : 's'} the ability it refills` : ''}.${c.refills.length ? ` ${c.refills.join(', ')} refill${c.refills.length > 1 ? '' : 's'} it, so it's a smaller cost.` : ''}`)}">⚔ ${esc(nodeLabel(c.res))}</span>`);
  }
  if (b.loopCheck) badges.push(`<span class="pl-badge ok" data-tip-name="Loops" data-tip-text="${esc(b.loopCheck.loops ? `${b.loopCheck.loops} chains come back to where they started, so the build keeps feeding itself.` : 'No chain comes back to its start yet.')}">↺ ${b.loopCheck.loops || 0}</span>`);
  if (checkItems.warn.length) badges.push(`<span class="pl-badge warn" data-tip-name="Never triggers" data-tip-text="${esc(checkItems.warn.join('\n'))}">! ${checkItems.warn.length}</span>`);
  if (checkItems.dead.length) badges.push(`<span class="pl-badge dead" data-tip-name="Goes nowhere" data-tip-text="${esc(checkItems.dead.join('\n'))}">✕ ${checkItems.dead.length}</span>`);
  if (simB) {
    const JL = { dps: 'boss DPS', adclear: 'add clear', survival: 'survival', champions: 'champions', surge: 'surge' };
    const why = Object.entries(simB.parts).filter(([k, v]) => JL[k] && typeof v === 'number').map(([k, v]) => `${JL[k]} ${fmtS(v)}`).join(', ') + '\n\n' + simB.why.map((w) => `${fmtS(w.value)} ${JL[w.job] || w.job}: ${String(w.what).replace(/\b(grenade|melee|class|super):/g, '')}`).join('\n');
    badges.push(`<span class="pl-badge ${simB.score >= 0 ? 'ok' : 'warn'}" data-tip-name="Simulator vs an average ${esc(b.subclass?.name || '')} build" data-tip-text="${esc(why)}">Sim ${esc(fmtS(simB.score))}</span>`);
  }
  const summaryHtml = b.summary ? `
    <div class="card summary playloop ${esc(b.element)}">
      <div class="pl-top"><div class="kicker">The play loop</div><div class="pl-badges">${badges.join('')}</div></div>
      ${jd?.pitch ? `<div class="pl-pitch">${esc(jd.pitch)}</div>` : ''}
      ${ringChains.length ? `
        <div class="pl-rings">
          ${ringChains.map((c, i) => `<input type="radio" name="pl-pick" id="pl-${i}" class="pl-radio" ${i === 0 ? 'checked' : ''}>`).join('')}
          ${ringChains.length > 1 ? `<div class="pl-tabs">${ringChains.map((c, i) => `<label for="pl-${i}" class="pl-tab">${esc(tabLabel(c))}${c.loops ? ' ↺' : ''}</label>`).join('')}</div>` : ''}
          ${ringChains.map(ringHtml).join('')}
        </div>
        <div class="muted small pl-hint">Hover an icon on a link to see what makes it happen.</div>`
      : `<div class="rg-goal">${esc(b.keyTheme?.goal || b.summary.headline)}</div><p class="muted small">No chains found in this roll.</p>`}
    </div>` : '';

  const supers = sc.abilities.filter((a) => a.kind === 'supers');
  const others = sc.abilities.filter((a) => a.kind !== 'supers');
  const cards = {
    summary: summaryHtml,
    subclass: `
    <div class="card subclass-card ${esc(scEl)}" style="${b.art ? `--sc-art:url('https://www.bungie.net${esc(b.art)}')` : ''}">
      <div class="sc-head"><span class="kicker">Subclass</span> <span class="title sm">${esc(sc.name)}</span>${lockBtn('subclass')}</div>
      ${supers.length ? `<div class="sc-super">${chips(supers, 'sc-grid', '')}</div>` : ''}
      <div class="label">Aspects</div>${chips(sc.aspects, 'lg sc-grid', 'Aspect')}
      <div class="label">Abilities</div>${chips(others, 'sc-grid', '')}
      <div class="label">Fragments</div>${chips(sc.fragments, 'sc-grid', 'Fragment')}
    </div>`,
    weapons: `
    <div class="card">
      <div class="kicker">Weapons</div>
      ${weaponRow('kinetic')}${weaponRow('energy')}${weaponRow('power')}
    </div>`,
    links: `<div class="card"><div class="lk-top"><div class="kicker">How it links</div>${b.links?.some((l) => l.items) ? `<button id="lk-makers" class="mini-switch ${getLocal('showMakers', false) ? 'on' : ''}" title="Highlight the core pieces: the ones in chains that loop back" aria-pressed="${getLocal('showMakers', false)}"><i></i>Core</button>` : ''}</div>${linksHtml || '<p class="muted small">No shared keywords this roll.</p>'}</div>`,
    artifact: b.artifact ? `
    <div class="card artifact-card">
      <div class="kicker">Artifact · ${esc(b.artifact.name)}</div>
      <div class="art-cols">${b.artifact.tiers.map((label, ti) => b.artifact.perks.some((p) => p.tier === ti) ? `
        <div class="art-col"><div class="art-min">${esc(String(label))}</div>
          ${b.artifact.perks.filter((p) => p.tier === ti).map((p) => `
          <div class="art-perk${p.changed ? ' art-new' : ''}" data-tip-name="${esc(p.name)}" data-tip-kind="Artifact perk · column ${ti + 1}" data-tip-best="${esc(p.why.join(', '))}" data-tip-text="${esc(p.text)}" data-tip-el="${esc(b.element)}">${icon(p.icon, 'art-img')}<span>${esc(p.name)}</span></div>`).join('') || '<div class="muted small">nothing fits</div>'}
        </div>` : '').join('')}
      </div>
      <p class="muted small">${b.artifact.mods?.length ? `${b.artifact.mods.length} perk${b.artifact.mods.length > 1 ? 's' : ''} change on Equip (gold dot). ` : 'Already matches your equipped artifact. '}Only perks you've unlocked are picked. Hover a perk for why.</p>
    </div>` : '',
    armor: `
    <details class="card" ${setsHtml ? 'open' : ''}>
      <summary>Armor, set bonuses & mods (${b.mods.length} mod changes)</summary>
      ${armorRows}
      ${setsHtml ? `<div class="label">Set bonuses</div>${setsHtml}` : '<p class="muted small">No set bonuses in this roll.</p>'}
      <p class="muted small">Gold-outlined mods are changes this build makes. The rest are already on the piece.</p>
      <button class="big wide" id="apply-mods">Apply mods only (${b.mods.length})</button>
    </details>`,
  };
  const order = cardLayout(Object.keys(cards));
  const slot = (k) => (cards[k] ? `<div class="slot" data-card="${k}"><div class="grip" title="Drag to move this card">⠿</div>${cards[k]}</div>` : '');
  const tileScale = getLocal('tileScale', 1);

  el.innerHTML = `
    <div class="build-bar ${esc(b.element)} ${exotic?.def.shot ? 'has-shot' : ''} slot-${esc(String(b.exoticSlot || '').toLowerCase())}" style="${exotic?.def.shot ? `--ex-shot:url('https://www.bungie.net${esc(exotic.def.shot)}')` : ''}">
      <div class="bb-top">
        <div class="modetabs" role="tablist">
          <button class="${state.filters.mode !== 'pvp' && !gmState().on ? 'on' : ''}" data-mode="pve">PvE</button>
          <button class="gm ${state.filters.mode !== 'pvp' && gmState().on ? 'on' : ''}" data-mode="gm" data-tip-name="Grandmaster" data-tip-kind="PvE, GM difficulty" data-tip-text="Scores rolls against GM fights: tanky adds, champions and this week's surges. Pick the activity or set the toggles.">GM</button>
          <button class="${state.filters.mode === 'pvp' ? 'on' : ''}" data-mode="pvp">PvP</button>
        </div>
        <div class="goaltabs" role="tablist" aria-label="Build goal">
          ${GOALS.map((g) => `<button class="${(state.filters.goal || 'all') === g.id ? 'on' : ''}" data-goal="${g.id}" data-tip-name="${esc(g.label)}" data-tip-kind="Build goal" data-tip-text="${esc(g.tip)}">${esc(g.label)}</button>`).join('')}
        </div>
        <div class="bb-meta">${esc(state.inv.characters.find((c) => c.id === b.charId)?.className || '')} · ${esc(b.elementLabel)}
          <span class="bb-ex" data-tip-name="${esc(b.exoticName)}" data-tip-kind="${esc(b.exoticSlot)} exotic" data-tip-text="${esc(b.exoticBlurb)}" data-tip-el="${esc(b.element)}">◆ ${esc(b.exoticName)}</span>${lockBtn('exotic')}
          ${b.encounter ? `<span class="enc-chip" title="Tuned for this encounter">⚔ ${esc(b.encounter)} <button id="enc-clear" title="Stop tuning for this encounter">✕</button></span>` : ''}</div>
        <div class="bb-tools">
          <label class="sizer" title="Icon size"><span>Icons</span><input type="range" id="tile-scale" min="0.8" max="1.6" step="0.05" value="${tileScale}"></label>
          <button class="ghost" id="reset-layout" title="Put the cards and panels back where they started">Reset layout</button>
        </div>
      </div>
      ${gmState().on && state.filters.mode !== 'pvp' ? (() => {
        const g = gmState();
        const CL = { barrier: 'Barrier', overload: 'Overload', unstoppable: 'Unstoppable' };
        const acts = gmWeekly || [];
        return `<div class="gm-row">
          <select id="gm-act" title="This week's activities with champions (live from Bungie)">
            <option value="">${gmWeekly && !gmLoading ? (acts.length ? 'This week: pick an activity' : 'No champion activities found') : 'Loading this week...'}</option>
            ${acts.map((a) => `<option value="${a.hash}" ${String(g.activity) === String(a.hash) ? 'selected' : ''}>${esc(a.name)} · ${esc(a.champions.map((c) => CL[c]).join('/'))}${a.surges.length ? ' · ' + esc(a.surges.join('/')) : ''}</option>`).join('')}
          </select>
          <span class="gm-lbl">Champions</span>
          ${CHAMPION_TYPES.map((c) => `<button class="gm-chip ${g.champions.includes(c) ? 'on' : ''}" data-gm-champ="${c}">${CL[c]}</button>`).join('')}
          <span class="gm-lbl">Surges</span>
          ${SURGE_ELEMENTS.map((e) => `<button class="gm-chip el-${e} ${g.surges.includes(e) ? 'on' : ''}" data-gm-surge="${e}">${e[0].toUpperCase() + e.slice(1)}</button>`).join('')}
          <button class="ghost gm-refresh" id="gm-refresh" title="Read this week's modifiers from Bungie again">⟳</button>
          <span class="gm-note">No champions picked = all three. Solo model; artifact anti-champion mods not counted.</span>
        </div>`;
      })() : ''}
      <div class="bb-main">
        <div class="bb-name">
          <div class="build-name">${esc(buildName(b))}</div>
          <div class="build-tag">${esc(buildTagline(b))}</div>
        </div>
        <div class="bar-actions">
          <button class="act act-save" id="save-top" title="Save this build to the Saved tab">Save</button>
          <button class="act act-equip" id="equip-top">Equip</button>
          <button class="act act-reroll" id="reroll-top">Reroll</button>
        </div>
      </div>
    </div>
    <div class="build-cols" style="--ts:${tileScale}">
      <div class="build-a" data-col="a">${order.a.map(slot).join('')}</div>
      <div class="build-b" data-col="b">${order.b.map(slot).join('')}</div>
    </div>
    <div class="actions">
      <button class="primary big" id="equip">Equip</button>
      <button class="big" id="reroll">Reroll</button>
    </div>
    <p class="muted small center">Equip works in orbit or a social space only.</p>
    <div id="equip-log" class="log" hidden></div>
  `;

  enableCardDrag(el);
  blendShot(el.querySelector('.build-bar.has-shot'), exotic?.def.shot);
  const mkBtn = $('#lk-makers');
  if (mkBtn) mkBtn.onclick = () => {
    const on = !getLocal('showMakers', false);
    setLocal('showMakers', on);
    mkBtn.classList.toggle('on', on);
    el.querySelector('.lk-table')?.classList.toggle('show-makers', on);
  };
  const encClear = $('#enc-clear');
  if (encClear) encClear.onclick = () => { state.encounter = null; setLocal('encounter', null); reroll(); renderBuild(); renderFashion(); renderActivities(); };
  if (gmState().on && state.filters.mode !== 'pvp' && !gmWeekly && !gmLoading) loadGMWeekly();
  const gmAct = $('#gm-act');
  if (gmAct) gmAct.onchange = () => {
    const a = (gmWeekly || []).find((x) => String(x.hash) === gmAct.value);
    setGM(a ? { activity: a.hash, champions: a.champions, surges: a.surges } : { activity: null });
  };
  for (const t of el.querySelectorAll('[data-gm-champ]')) t.onclick = () => {
    const g = gmState(); const c = t.dataset.gmChamp;
    setGM({ activity: null, champions: g.champions.includes(c) ? g.champions.filter((x) => x !== c) : [...g.champions, c] });
  };
  for (const t of el.querySelectorAll('[data-gm-surge]')) t.onclick = () => {
    const g = gmState(); const e = t.dataset.gmSurge;
    setGM({ activity: null, surges: g.surges.includes(e) ? g.surges.filter((x) => x !== e) : [...g.surges, e] });
  };
  const gmR = $('#gm-refresh');
  if (gmR) gmR.onclick = () => { loadGMWeekly(true); renderBuild(); };
  for (const t of el.querySelectorAll('[data-goal]')) {
    t.onclick = () => {
      if ((state.filters.goal || 'all') === t.dataset.goal) return;
      state.filters.goal = t.dataset.goal;
      setLocal('filters', state.filters);
      // the goal picks the #1 stat, so drop any manual stat order
      state.statPriority = null; setLocal('statPriority', null);
      reroll(); renderBuild(); renderFashion();
    };
  }
  for (const t of el.querySelectorAll('[data-mode]')) {
    t.onclick = () => {
      const want = t.dataset.mode;
      const cur = state.filters.mode === 'pvp' ? 'pvp' : (gmState().on ? 'gm' : 'pve');
      if (cur === want) return;
      state.filters.mode = want === 'pvp' ? 'pvp' : 'pve';
      state.filters.gm = { ...gmState(), on: want === 'gm' };
      setLocal('filters', state.filters);
      reroll(); renderBuild(); renderFashion();
    };
  }
  const fillOf = (inp) => inp.style.setProperty('--fill', ((inp.value - inp.min) / (inp.max - inp.min) * 100) + '%');
  fillOf($('#tile-scale'));
  $('#tile-scale').oninput = (e) => {
    fillOf(e.target);
    el.querySelector('.build-cols').style.setProperty('--ts', e.target.value);
    setLocal('tileScale', Number(e.target.value));
  };
  $('#reset-layout').onclick = () => {
    resetCardLayout();
    setLocal('tileScale', 1);
    setLocal('panelWidths', {});
    const lay = document.querySelector('.layout');
    lay.style.removeProperty('--left-w');
    lay.style.removeProperty('--right-w');
    renderBuild();
  };
  for (const btn of el.querySelectorAll('[data-lock]')) {
    btn.onclick = () => {
      const k = btn.dataset.lock;
      state.locks[k] = !state.locks[k];
      setLocal('locks', state.locks);
      renderBuild();
    };
  }
  $('#reroll').onclick = () => { reroll(); renderBuild(); renderFashion(); };
  $('#reroll-top').onclick = () => { reroll(); renderBuild(); renderFashion(); };
  $('#equip').onclick = doEquip;
  $('#equip-top').onclick = doEquip;
  const saveBtn = $('#save-top');
  if (saveBtn) saveBtn.onclick = () => {
    const entry = saveCurrentBuild();
    saveBtn.textContent = 'Saved ✓';
    setTimeout(() => { if (saveBtn.isConnected) saveBtn.textContent = 'Save'; }, 1500);
    renderSaved(entry?.id);
  };
  $('#apply-mods').onclick = doApplyMods;

  // Subclass / exotic art layered behind the build
  const tab = $('#tab-build');
  tab.style.setProperty('--art', b.art ? `url("https://www.bungie.net${b.art}")` : 'none');
  tab.classList.toggle('has-art', Boolean(b.art));
  document.body.dataset.el = b.element || '';
}

async function doApplyMods() {
  if (state.busy || !state.build) return;
  state.busy = true;
  $('#equip-log').innerHTML = '';
  const problems = [];
  try {
    const byId = new Map(state.inv.items.map((i) => [i.id, i]));
    for (const m of state.build.mods) {
      const item = byId.get(m.itemId);
      const owner = !item || item.owner === 'vault' ? state.build.charId : item.owner;
      logLine(`Mod: ${m.name} on ${m.piece}`);
      try { await insertPlugFree(m.itemId, owner, m.index, m.hash); }
      catch (e) { problems.push(`Mod ${m.name}: ${e.message}`); }
    }
    finishLog(problems, 'Mods applied.');
  } catch (e) {
    if (e instanceof NeedLogin) { showSignIn(); return; }
    logLine('✗ ' + e.message);
  } finally {
    state.busy = false;
  }
}

async function doEquip() {
  if (state.busy) return;
  // Render first so the suggested weapon mods (worked out while drawing the weapon rows) are on the build
  renderBuild();
  state.busy = true;
  const btn = $('#equip');
  btn.disabled = true;
  btn.textContent = 'Equipping...';
  $('#equip-log').innerHTML = '';
  try {
    const profile = await getProfile();
    await setBig('profile', profile);
    setInventory(profile);
    console.log('weapon mods to apply', (state.build.weaponMods || []).map((m) => m.name));
    const problems = await applyBuild(state.build, state.inv, logLine);
    if (state.fashionOnEquip && state.fashion) await applyFashion(state.fashion, state.inv, logLine, problems);
    finishLog(problems, 'Build equipped.');
    const after = await getProfile();
    await setBig('profile', after);
    setInventory(after);
  } catch (e) {
    if (e instanceof NeedLogin) { showSignIn(); return; }
    logLine('✗ ' + e.message);
    status(e.message, 'err');
  } finally {
    state.busy = false;
    const b2 = $('#equip');
    if (b2) { b2.disabled = false; b2.textContent = 'Equip'; }
  }
}

function finishLog(problems, okMsg) {
  if (problems.length) {
    logLine('— Finished with issues:');
    problems.forEach((p) => logLine('⚠ ' + p));
    status('Done with some issues (see list).', 'warn');
  } else {
    logLine('✓ Done');
    status(okMsg, 'ok');
  }
}

// ---------- Fashion (right) ----------
function renderFashion() {
  const el = $('#fashion');
  const f = state.fashion;
  if (!state.inv || !f) { el.innerHTML = '<div class="pad muted">Roll a build first.</div>'; return; }
  const b = state.build;
  const byId = new Map(state.inv.items.map((i) => [i.id, i]));
  const order = b?.statOrder || ARMOR_STATS;
  const totals = b?.statTotals || {};
  const maxTotal = Math.max(200, ...Object.values(totals));
  // Listed in Destiny's own order; the badge is this build's priority rank, arrows move the rank.
  const GAME_ORDER = ['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'];
  const statRows = GAME_ORDER.filter((st) => order.includes(st)).map((st) => [st, order.indexOf(st)]).map(([st, i]) => `
    <div class="statrow ${i === 0 ? 'top' : ''}">
      <span class="rank" title="Priority ${i + 1} of ${order.length}">${i + 1}</span><span class="sname">${esc(st)}</span>
      <span class="bar"><i style="width:${Math.round(((totals[st] || 0) / maxTotal) * 100)}%"></i></span>
      <span class="sval">${totals[st] ?? 0}</span>
      <button class="mini-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} title="Raise priority">▲</button>
      <button class="mini-btn" data-down="${i}" ${i === order.length - 1 ? 'disabled' : ''} title="Lower priority">▼</button>
    </div>`).join('');
  const statLine = (item) => (item?.stats ? GAME_ORDER.map((st) => `${st[0]}${st.slice(1, 3).toLowerCase()} ${item.stats[st] ?? 0}`).join(' · ') : '');
  const rows = ARMOR_BUCKETS.map((bk) => {
    const p = f.pieces[bk];
    if (!p) return '';
    const item = byId.get(p.itemId);
    return `<div class="row">
      ${icon(p.ornament?.icon || item?.def.icon)}
      <div class="grow"><div class="name">${esc(p.slot)}: ${esc(p.itemName)}${item?.gearTier ? ` <span class="muted">T${item.gearTier}</span>` : ''}</div>
      <div class="sub">${esc(statLine(item))}</div>
      <div class="sub">✦ ${esc(p.ornament?.name || 'No ornaments unlocked')}${p.ornament?.themed ? ' <span class="ok">✓</span>' : ''}</div>
      <div class="modicons">${(b?.armorMods?.[bk] || []).map((m) => `<span class="mi ${m.changed ? 'new' : ''}" title="${esc(m.name)}">${icon(m.icon, 'mi-img')}</span>`).join('')}</div></div>
      ${lockBtn(bk, state.fashionLocks, 'data-flock')}</div>`;
  }).join('');
  el.innerHTML = `
    <div class="pad">
      <div class="drawer-head"><b>Armor & Fashion</b><button class="x" data-close>✕</button></div>
      <div class="label">Stat priority <span class="muted small">${b?.statAuto ? '(set by this build)' : '(your order)'}</span></div>
      <div class="seg" style="margin-bottom:6px">
        <button class="${state.statFocus ? 'on' : ''}" data-focus="1">Focus #1 stat</button>
        <button class="${state.statFocus ? '' : 'on'}" data-focus="0">Balanced</button>
      </div>
      ${statRows}
      ${state.statPriority ? '<button id="st-auto" class="wide small-btn">Let the build decide again</button>' : ''}
      <p class="muted small">Armor below is your best copy of each set piece for this order. Totals include the exotic.</p>
      <div class="label">Fashion theme: <b class="theme-name">${esc(f.theme || 'Random')}</b></div>
      <select id="fa-theme">
        <option value="">Surprise me (new theme each roll)</option>
        ${THEMES.map((t) => `<option value="${esc(t.name)}" ${state.fashionTheme === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>
      <p class="muted small">Ornaments are mixed across sets (max 2 from one family) but pulled toward the theme. ✓ = fits the theme.</p>
      <div class="row">
        ${icon(f.shader?.icon)}
        <div class="grow"><div class="sub">Shader (all armor)</div><div class="name">${esc(f.shader?.name || 'None found')}</div></div>
        ${lockBtn('shader', state.fashionLocks, 'data-flock')}
      </div>
      ${rows}
      <div class="actions">
        <button class="primary" id="fa-roll">Randomize</button>
        <button id="fa-apply">Apply fashion</button>
      </div>
      <label class="check"><input type="checkbox" id="fa-onequip" ${state.fashionOnEquip ? 'checked' : ''}> Apply fashion when I tap Equip</label>
      <div id="fashion-log" class="log" hidden></div>
    </div>`;
  for (const btn of el.querySelectorAll('[data-flock]')) {
    btn.onclick = () => {
      const k = btn.dataset.flock;
      state.fashionLocks[k] = !state.fashionLocks[k];
      setLocal('fashionLocks', state.fashionLocks);
      renderFashion();
    };
  }
  const move = (i, d) => {
    const o = [...order];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    state.statPriority = o;
    setLocal('statPriority', o);
    rerollArmorOnly();
    renderBuild();
    renderFashion();
  };
  for (const btn of el.querySelectorAll('[data-focus]')) {
    btn.onclick = () => {
      state.statFocus = btn.dataset.focus === '1';
      setLocal('statFocus', state.statFocus);
      rerollArmorOnly(); renderBuild(); renderFashion();
    };
  }
  for (const btn of el.querySelectorAll('[data-up]')) btn.onclick = () => move(Number(btn.dataset.up), -1);
  for (const btn of el.querySelectorAll('[data-down]')) btn.onclick = () => move(Number(btn.dataset.down), 1);
  const auto = $('#st-auto');
  if (auto) auto.onclick = () => { state.statPriority = null; setLocal('statPriority', null); rerollArmorOnly(); renderBuild(); renderFashion(); };
  $('#fa-roll').onclick = () => { rerollFashion(); renderFashion(); };
  $('#fa-theme').onchange = (e) => {
    state.fashionTheme = e.target.value || null;
    setLocal('fashionTheme', state.fashionTheme);
    rerollFashion(); renderFashion();
  };
  $('#fa-onequip').onchange = (e) => { state.fashionOnEquip = e.target.checked; setLocal('fashionOnEquip', state.fashionOnEquip); };
  $('#fa-apply').onclick = async () => {
    if (state.busy) return;
    state.busy = true;
    const logEl = $('#fashion-log');
    logEl.hidden = false;
    logEl.innerHTML = '';
    const log = (m) => logEl.insertAdjacentHTML('beforeend', `<div>${esc(m)}</div>`);
    try {
      const problems = await applyFashion(state.fashion, state.inv, log, []);
      problems.forEach((p) => log('⚠ ' + p));
      log(problems.length ? 'Done with issues.' : '✓ Done');
    } catch (e) {
      log('✗ ' + e.message);
    } finally {
      state.busy = false;
    }
  };
  el.querySelector('[data-close]').onclick = closeDrawers;
}

// ---------- Vault tab ----------
// ---------- Activities: pick an encounter, get a build tuned for it ----------
// ---------- Saved builds ----------
// Kept on this device (localStorage), like everything else the app remembers.
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
function savedList() { return getLocal('savedBuilds', []); }
function saveCurrentBuild() {
  const b = state.build;
  if (!b) return null;
  const list = savedList();
  const cls = state.inv?.characters.find((c) => c.id === b.charId)?.className || '';
  const entry = {
    id: 's' + Date.now().toString(36),
    name: buildName(b),
    note: '',
    savedAt: Date.now(),
    className: cls,
    build: clone(b),
    fashion: clone(state.fashion),
    goal: state.filters.goal || 'all',
    mode: state.filters.mode || 'pve',
  };
  list.unshift(entry);
  setLocal('savedBuilds', list);
  return entry;
}
function loadSaved(id) {
  const e = savedList().find((x) => x.id === id);
  if (!e) return false;
  if (state.inv && !state.inv.characters.some((c) => c.id === e.build.charId)) { status('That character is no longer on your account.', 'err'); return false; }
  state.charId = e.build.charId;
  setLocal('charId', state.charId);
  state.build = clone(e.build);
  setLocal('build', state.build);
  if (e.fashion) { state.fashion = clone(e.fashion); setLocal('fashion', state.fashion); }
  showTab('build');
  renderAll();
  renderSaved();
  return true;
}
function renderSaved(flashId = null) {
  const el = $('#saved');
  if (!el) return;
  const list = savedList();
  const M = state.manifest?.items || {};
  const have = new Set((state.inv?.items || []).map((i) => i.id));
  const ic = (h, tip) => (M[h]?.icon ? `<span class="sv-ic" data-tip-name="${esc(M[h].name)}" data-tip-kind="${esc(tip)}" data-tip-text="${esc(state.manifest ? fullText(state.manifest, h) : '')}">${icon(M[h].icon, 'sv-img')}</span>` : '');
  const card = (e) => {
    const b = e.build;
    const sc = b.subclass || {};
    const sup = (sc.abilities || []).find((a) => a.kind === 'supers');
    const items = [...Object.values(b.weapons || {}), ...Object.values(b.armor || {})];
    const gone = state.inv ? items.filter((id) => !have.has(id)).length : 0;
    const byId = new Map((state.inv?.items || []).map((i) => [i.id, i]));
    const wIcons = Object.values(b.weapons || {}).map((id) => byId.get(id)).filter(Boolean).map((w) => `<span class="sv-ic" ${weaponTipAttrs(w)}>${icon(w.def.icon, 'sv-img')}</span>`).join('');
    const exo = byId.get(b.exoticId);
    const st = b.statTotals || {};
    return `<div class="card saved-card ${esc(b.element)} ${flashId === e.id ? 'flash' : ''}" data-sid="${esc(e.id)}">
      <div class="sv-top">
        <input class="sv-name" value="${esc(e.name)}" data-rename="${esc(e.id)}" title="Click to rename">
        <span class="muted small">${esc(e.className)} · ${esc(b.elementLabel || '')} · ${esc((GOALS.find((g) => g.id === e.goal)?.label) || 'All-around')}${e.mode === 'pvp' ? ' · PvP' : ''} · ${new Date(e.savedAt).toLocaleDateString()}</span>
      </div>
      <div class="sv-body">
        ${exo ? `<span class="sv-ic big" ${'data-tip-name="' + esc(exo.name) + '" data-tip-kind="Exotic armor" data-tip-text="' + esc(b.exoticBlurb || '') + '"'}>${icon(exo.def.icon, 'sv-img')}</span>` : ''}
        <div class="sv-kit">
          <div class="sv-row">${sup ? ic(sup.hash, 'Super') : ''}${(sc.aspects || []).map((a) => ic(a.hash, 'Aspect')).join('')}<span class="sv-sep"></span>${(sc.abilities || []).filter((a) => a.kind !== 'supers').map((a) => ic(a.hash, 'Ability')).join('')}</div>
          <div class="sv-row">${(sc.fragments || []).map((f) => ic(f.hash, 'Fragment')).join('')}<span class="sv-sep"></span>${wIcons}</div>
        </div>
        <div class="sv-stats">${['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'].map((k) => `<span><b>${st[k] ?? '-'}</b>${k}</span>`).join('')}</div>
      </div>
      ${gone ? `<p class="warn small">${gone} item${gone > 1 ? 's are' : ' is'} no longer in your inventory (deleted or dismantled). Equip will skip ${gone > 1 ? 'them' : 'it'}.</p>` : ''}
      <textarea class="sv-note" data-note="${esc(e.id)}" placeholder="Notes (where you run it, what to watch)">${esc(e.note || '')}</textarea>
      <div class="sv-actions">
        <button class="act act-equip" data-sv-equip="${esc(e.id)}">Equip</button>
        <button class="act act-reroll" data-sv-load="${esc(e.id)}">Open</button>
        <button class="ghost sv-del" data-sv-del="${esc(e.id)}">Delete</button>
      </div>
    </div>`;
  };
  el.innerHTML = `
    <div class="card act-head"><div class="kicker">Saved builds</div>
      <div class="title sm">${list.length ? `${list.length} saved` : 'Nothing saved yet'}</div>
      <p class="muted small">Hit <b>Save</b> on any roll to keep it here. Open puts it back on the Build tab, Equip puts it on your character. Saved on this device.</p></div>
    <div class="saved-grid">${list.map(card).join('')}</div>`;
  const upd = (id, patch) => { const l = savedList(); const i = l.findIndex((x) => x.id === id); if (i >= 0) { l[i] = { ...l[i], ...patch }; setLocal('savedBuilds', l); } };
  for (const inp of el.querySelectorAll('[data-rename]')) inp.onchange = () => upd(inp.dataset.rename, { name: inp.value.trim() || 'Untitled build' });
  for (const t of el.querySelectorAll('[data-note]')) t.onchange = () => upd(t.dataset.note, { note: t.value });
  for (const b of el.querySelectorAll('[data-sv-load]')) b.onclick = () => loadSaved(b.dataset.svLoad);
  for (const b of el.querySelectorAll('[data-sv-equip]')) b.onclick = () => { if (loadSaved(b.dataset.svEquip)) doEquip(); };
  for (const b of el.querySelectorAll('[data-sv-del]')) b.onclick = () => {
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Click again to delete'; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = 'Delete'; } }, 3000); return; }
    setLocal('savedBuilds', savedList().filter((x) => x.id !== b.dataset.svDel));
    renderSaved();
  };
}

let actFilter = getLocal('actFilter', 'all');
const RELEASE = ['last-wish', 'garden-of-salvation', 'deep-stone-crypt', 'vault-of-glass', 'vow-of-the-disciple', 'kings-fall', 'root-of-nightmares', 'crotas-end', 'salvations-edge', 'desert-perpetual',
  'shattered-throne', 'pit-of-heresy', 'prophecy', 'grasp-of-avarice', 'duality', 'spire-of-the-watcher', 'ghosts-of-the-deep', 'warlords-ruin', 'vespers-host', 'sundered-doctrine', 'equilibrium'];
// Solo Master picks for a dungeon card (simulator's top 3, one per subclass)
function soloHtml(a, cur) {
  if (a.type !== 'Dungeon') return '';
  const d = soloDungeon(a.name);
  if (!d?.picks?.length) return '';
  const charCls = state.inv?.characters.find((c) => c.id === state.charId)?.className;
  const pct = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
  const heavy = (d.bosses || []).map((bs) => `${bs.boss}: ${(bs.heavy || []).map((h) => `${SIM_TYPE_LABEL(h.type)} (${h.example})`).join(', ')}`).join('\n');
  return `<div class="solo">
    <div class="solo-h">Solo Master <span class="muted small">simulator picks${charCls && charCls !== 'Warlock' ? ' · Warlock only so far' : ''}</span></div>
    <div class="solo-picks">${d.picks.map((p, i) => {
      const b = p.build;
      const on = cur && cur.act === a.id && cur.enc === 'solo' && (cur.pick || 0) === i;
      const tip = `${b.super} · ${b.grenade} · ${b.melee} · ${b.class}\nAspects: ${b.aspects.join(', ')}\nFragments: ${b.fragments.join(', ')}\nWeapons: ${Object.entries(b.weapons).map(([k, w]) => `${k} ${w.element} ${SIM_TYPE_LABEL(w.type)}`).join(', ')}\nArtifact: ${(b.artifact || b.championPerks || []).join(', ') || 'none'}\nScores vs average: survival ${pct(p.jobs.survival)}, add clear ${pct(p.jobs.adclear)}, boss ${pct(p.jobs.dps)}, champions ${pct(p.jobs.champions)}\n\nHeavy per boss:\n${heavy}`;
      return `<button class="solo-pick ${on ? 'on' : ''}" data-solo-act="${esc(a.id)}" data-solo="${i}" data-tip-name="${esc(b.subclass + ' · ' + b.exotic)}" data-tip-kind="Solo Master pick ${i + 1} · score ${esc(pct(p.score))}" data-tip-text="${esc(tip)}">
        <b>${esc(b.subclass)}</b><span>${esc(b.exotic)}</span><em>${esc(pct(p.score))}</em></button>`;
    }).join('')}</div>
  </div>`;
}

function renderActivities() {
  const el = $('#activities');
  if (!el) return;
  const cur = state.encounter;
  const pvp = state.filters.mode === 'pvp';
  el.innerHTML = `
    <div class="card act-head">
      <div class="kicker">Raids and dungeons</div>
      <div class="title sm">Pick an encounter, get a build for its job</div>
      <p class="muted small">${esc(ROTATION_NOTE)} <a href="${esc(ROTATION_SOURCE)}" target="_blank" rel="noopener">source</a></p>
      ${pvp ? '<p class="warn small">You are on PvP. Picking an encounter switches you back to PvE.</p>' : ''}
      ${cur ? `<button id="act-clear" class="ghost">Clear encounter tuning</button>` : ''}
    </div>
    <div class="act-filter seg">${[['all', 'All'], ['Raid', 'Raids'], ['Dungeon', 'Dungeons'], ['featured', 'Featured']].map(([k, l]) => `<button class="${actFilter === k ? 'on' : ''}" data-actf="${k}">${l}</button>`).join('')}</div>
    <div class="act-grid">
    ${ACTIVITIES.filter((a) => actFilter === 'all' || (actFilter === 'featured' ? a.featured : a.type === actFilter))
      .sort((x, y) => (x.type === y.type ? RELEASE.indexOf(x.id) - RELEASE.indexOf(y.id) : x.type === 'Raid' ? -1 : 1)).map((a) => `
      <div class="card act-card">
        <div class="act-top"><span class="tag ${a.type === 'Raid' ? 'raid' : 'dungeon'}">${esc(a.type)}</span>${a.featured ? '<span class="tag feat">Featured</span>' : ''}</div>
        <div class="title sm">${esc(a.name)}</div>
        <div class="enc-list">
        ${a.encounters.map((e, i) => {
          const on = cur && cur.act === a.id && cur.enc === e.id;
          return `<button class="enc ${on ? 'on' : ''}" data-act="${esc(a.id)}" data-enc="${esc(e.id)}"
              data-tip-name="${esc(e.name)}" data-tip-kind="${esc(jobLabel(e.jobs))}" data-tip-text="${esc(e.notes + (e.champions ? '\nChampions: ' + e.champions.join(', ') : ''))}">
            <span class="enc-n">${i + 1}</span>
            <span class="enc-body"><span class="enc-name">${esc(e.name)}</span><span class="enc-job">${esc(jobLabel(e.jobs))}</span></span>
            <span class="enc-bars">${['dps', 'adclear', 'survival'].map((k) => `<i class="${k}" style="--v:${e.jobs[k] || 0}"></i>`).join('')}</span>
          </button>`;
        }).join('')}
        </div>
        ${soloHtml(a, cur)}
        <a class="small muted" href="${esc(a.source)}" target="_blank" rel="noopener">Encounter guide</a>
      </div>`).join('')}
    </div>
    <p class="muted small center">Bars: gold = boss DPS, blue = add clear, green = survival. Hover an encounter for the notes.</p>`;
  for (const btn of el.querySelectorAll('.enc')) {
    btn.onclick = () => {
      state.encounter = { act: btn.dataset.act, enc: btn.dataset.enc };
      setLocal('encounter', state.encounter);
      if (state.filters.mode === 'pvp') { state.filters.mode = 'pve'; setLocal('filters', state.filters); }
      if (!state.inv) return;
      reroll();
      showTab('build');
      renderBuild(); renderFashion(); renderActivities();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }
  for (const btn of el.querySelectorAll('[data-actf]')) btn.onclick = () => { actFilter = btn.dataset.actf; setLocal('actFilter', actFilter); renderActivities(); };
  for (const btn of el.querySelectorAll('.solo-pick')) {
    btn.onclick = () => {
      state.encounter = { act: btn.dataset.soloAct, enc: 'solo', pick: +btn.dataset.solo };
      setLocal('encounter', state.encounter);
      state.locks = {}; setLocal('locks', state.locks);
      if (state.filters.mode === 'pvp') { state.filters.mode = 'pve'; setLocal('filters', state.filters); }
      if (!state.inv) return;
      reroll();
      showTab('build');
      renderBuild(); renderFashion(); renderActivities();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }
  const clr = $('#act-clear');
  if (clr) clr.onclick = () => { state.encounter = null; setLocal('encounter', null); if (state.inv) { reroll(); renderBuild(); renderFashion(); } renderActivities(); };
}

// Vault: one sortable, filterable table of every weapon with its perks, mod and masterwork,
// perk chips to filter by, and your own tags (Keep / Junk / Dismantle) kept on this device.
const vaultUI = { q: '', perks: [], type: '', show: 'all', sort: 'name' };
const PERK_PC = /^(barrels|tubes|scopes|magazines|magazines_gl|frames|blades|guards|arrows|strings|batteries|hafts|stocks|grips|intrinsics)$/;
function weaponParts(w) {
  const M = state.manifest.items;
  const perks = [], traits = [];
  let mod = null, mw = null, frame = null, deepsight = false, harmonizable = false;
  w.sockets.forEach((sk) => {
    const d = M[sk.plug];
    const pc = d?.pc || '';
    if (pc === 'crafting.plugs.weapons.mods.memories') { if (sk.visible !== false) deepsight = true; return; }
    if (pc === 'crafting.plugs.weapons.mods.extractors') { if (sk.visible !== false) harmonizable = true; return; }
    if (!d || !d.name || /^empty|^default|kill tracker/i.test(d.name)) return;
    if (pc.startsWith('v400.weapon.mod_')) { mod = d; return; }
    if (pc.startsWith('v400.plugs.weapons.masterworks.stat')) { mw = d; return; }
    if (pc === 'intrinsics') { frame = d; return; }
    if (pc === 'frames') traits.push(d);
    else if (PERK_PC.test(pc)) perks.push(d);
  });
  return { perks, traits, mod, mw, frame, deepsight, harmonizable };
}
let patterns = null, patternsLoading = false;
function renderVault() {
  const el = $('#vault');
  if (!state.inv || !state.manifest) return;
  if (!patterns && !patternsLoading) {
    patternsLoading = true;
    loadPatterns().then((p) => { patterns = p; renderVault(); }).catch((e) => { console.warn('patterns', e); patterns = {}; });
  }
  // Pattern status: needs pattern + Deepsight already on it, or can take a Deepsight Harmonizer
  const patOf = (r) => {
    const p = patterns?.[r.w.name];
    if (!p || p.complete) return null;
    return { ...p, kind: r.deepsight ? 'deepsight' : r.harmonizable ? 'harmonize' : 'need' };
  };
  const v = analyzeVault(state.inv, state.score);
  const tags = getLocal('vaultTags', {});
  const auto = new Map();
  for (const x of v.junk) auto.set(x.w.id, ['junk', x.why]);
  for (const x of v.review) auto.set(x.w.id, ['review', x.why]);
  const dupeCount = new Map();
  for (const g of v.dupeGroups) for (const { w } of g.items) dupeCount.set(w.id, g.items.length);
  const loc = (w) => (w.owner === 'vault' ? 'Vault' : (state.inv.characters.find((c) => c.id === w.owner)?.className || 'Char'));
  const rows = v.weapons.map((w) => ({ w, ...weaponParts(w), tag: tags[w.id] || '', auto: auto.get(w.id)?.[0] || 'keep', why: auto.get(w.id)?.[1] || '' }));
  for (const r of rows) r.pat = patOf(r);

  // Filters (everything but the perk chips), then the perk chip counts from what's left
  const q = vaultUI.q.toLowerCase();
  const base = rows.filter((r) => {
    if (vaultUI.type && r.w.def.typeName !== vaultUI.type) return false;
    if (vaultUI.show === 'junk' && r.auto !== 'junk') return false;
    if (vaultUI.show === 'review' && r.auto !== 'review') return false;
    if (vaultUI.show === 'dupes' && !dupeCount.has(r.w.id)) return false;
    if (vaultUI.show.startsWith('tag:') && r.tag !== vaultUI.show.slice(4)) return false;
    if (vaultUI.show === 'untagged' && r.tag) return false;
    if (vaultUI.show === 'pattern' && !(r.pat && r.pat.kind !== 'need')) return false;
    if (q && !(r.w.name.toLowerCase().includes(q) || [...r.perks, ...r.traits].some((d) => d && d.name.toLowerCase().includes(q)))) return false;
    return true;
  });
  const has = (r, name) => [...r.perks, ...r.traits].some((d) => d && d.name === name);
  const shown = base.filter((r) => vaultUI.perks.every((p) => has(r, p)));
  const chipCount = new Map();
  for (const r of shown) for (const d of [...r.traits, ...r.perks].filter(Boolean)) {
    const c = chipCount.get(d.name) || { d, n: 0, kind: r.traits.includes(d) ? 'Trait' : 'Perk' };
    c.n++; chipCount.set(d.name, c);
  }
  const chipsOf = (kind) => [...chipCount.values()].filter((c) => c.kind === kind && !vaultUI.perks.includes(c.d.name)).sort((a, b) => a.d.name.localeCompare(b.d.name));
  const dropdown = (kind, label) => `<select class="vdrop" data-vdrop="${kind}"><option value="">${label}</option>${chipsOf(kind).map((c) => `<option value="${esc(c.d.name)}">${esc(c.d.name)} (${c.n})</option>`).join('')}</select>`;
  const sorters = {
    name: (a, b) => a.w.name.localeCompare(b.w.name) || (b.w.wl.score || 0) - (a.w.wl.score || 0),
    type: (a, b) => a.w.def.typeName.localeCompare(b.w.def.typeName) || a.w.name.localeCompare(b.w.name),
    roll: (a, b) => (b.w.wl.score || 0) - (a.w.wl.score || 0),
    tier: (a, b) => (b.w.gearTier || 0) - (a.w.gearTier || 0),
  };
  shown.sort(sorters[vaultUI.sort] || sorters.name);
  const types = [...new Set(rows.map((r) => r.w.def.typeName))].filter(Boolean).sort();
  const nTag = (t) => Object.values(tags).filter((x) => x === t).length;
  const perkIc = (d, cls = '') => `<span class="vp ${cls} ${vaultUI.perks.includes(d.name) ? 'on' : ''}" data-vperk="${esc(d.name)}" data-tip-name="${esc(d.name)}" data-tip-kind="${esc(cls === 'trait' ? 'Trait' : cls === 'mod' ? 'Weapon mod' : 'Perk')}" data-tip-text="${esc(fullText(state.manifest, d.hash))}">${icon(d.icon, 'vp-img')}</span>`;
  const best = (r) => (r.w.wl.best ? new Set(r.w.wl.best) : null);
  const rowHtml = (r) => {
    const bs = best(r);
    const traitHtml = r.traits.map((d) => `<span class="vt ${bs && bs.has(d.name) ? 'gr' : ''}" data-vperk="${esc(d.name)}" data-tip-name="${esc(d.name)}" data-tip-kind="Trait${bs && bs.has(d.name) ? ' · on the god roll' : ''}" data-tip-text="${esc(fullText(state.manifest, d.hash))}">${icon(d.icon, 'vp-img')}<span>${esc(d.name)}</span></span>`).join('');
    const mwName = r.mw?.name ? r.mw.name.replace(/^Masterworked:\s*/i, '').replace(/^Tier (\d+):\s*(.+)$/, '$2 T$1') : (r.w.crafted ? 'crafted' : '');
    return `<div class="vrow v-${r.auto} ${r.tag ? 'tag-' + r.tag : ''}">
      <span class="vr-ic" ${weaponTipAttrs(r.w)}>${icon(r.w.def.icon, 'vr-img')}</span>
      <div class="vr-name"><b>${esc(r.w.name)}</b>${r.w.locked ? ' <span class="tag">locked</span>' : ''}${dupeCount.has(r.w.id) ? ` <span class="tag">×${dupeCount.get(r.w.id)}</span>` : ''}
        <div class="sub"><span class="dmg ${esc(DAMAGE[r.w.damage] || '')}">${esc(DAMAGE[r.w.damage] || '')}</span> ${esc(r.w.def.typeName)} · ${esc(loc(r.w))}${r.w.gearTier ? ' · T' + r.w.gearTier : ''}</div></div>
      <div class="vr-perks">${r.perks.map((d) => perkIc(d, bs && bs.has(d.name) ? 'gr' : '')).join('')}</div>
      <div class="vr-traits">${traitHtml}</div>
      <div class="vr-pat">${r.pat ? `<span class="vpat ${r.pat.kind}" data-tip-name="${esc(r.pat.kind === 'deepsight' ? 'Deepsight ready' : r.pat.kind === 'harmonize' ? 'Use a Deepsight Harmonizer' : 'Pattern not done')}" data-tip-kind="Pattern ${r.pat.progress}/${r.pat.total}" data-tip-text="${esc(r.pat.kind === 'deepsight' ? 'This copy already has Deepsight. Complete its attunement to extract pattern progress.' : r.pat.kind === 'harmonize' ? 'You still need this pattern and this copy has no Deepsight. A Deepsight Harmonizer adds it.' : 'You still need this pattern, but this copy cannot take a Harmonizer.')}">${r.pat.kind === 'deepsight' ? 'Deepsight' : r.pat.kind === 'harmonize' ? 'Harmonize' : 'Pattern'} ${r.pat.progress}/${r.pat.total}</span>` : ''}<span class="muted small">${esc(mwName)}</span></div>
      <div class="vr-roll"><b>${pct(r.w.wl)}</b><span class="small ${r.auto}" title="${esc(r.why)}">${r.auto === 'keep' ? (r.w.protect.length ? esc(r.w.protect[0]) : 'keep') : r.auto}${r.auto === 'junk' && r.pat && r.pat.kind !== 'need' ? ' · get pattern first' : ''}</span></div>
      <div class="vr-tags">${['keep', 'junk', 'dismantle'].map((t) => `<button class="vtag ${t} ${r.tag === t ? 'on' : ''}" data-vtag="${t}" data-vid="${esc(r.w.id)}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    </div>`;
  };
  el.innerHTML = `
    <div class="card vault-head">
      <div class="stats">
        <div><b>${v.weapons.length}</b><span>weapons</span></div>
        <div><b>${v.dupeGroups.length}</b><span>dupe sets</span></div>
        <div><b class="bad">${v.junk.length}</b><span>auto junk</span></div>
        <div><b>${v.review.length}</b><span>review</span></div>
        <div><b>${nTag('keep')}</b><span>tagged keep</span></div>
        <div><b class="bad">${nTag('junk') + nTag('dismantle')}</b><span>tagged junk / dismantle</span></div>
      </div>
      ${state.score ? '' : '<p class="muted small">God roll list still loading; scores will fill in.</p>'}
      <p class="muted small">Auto verdicts never touch crafted/enhanced, adept, holofoil, or 1,000+ kill weapons. Gold-ringed perks are on the closest god roll. Your tags are saved on this device.</p>
      <div class="actions">
        <button id="lock-keepers">Lock keepers</button>
        <button id="lock-tagkeep">Lock tagged Keep (${nTag('keep')})</button>
        <button id="copy-dim">Copy DIM search: auto junk</button>
        <button id="copy-dim-tag">Copy DIM search: tagged Junk + Dismantle</button>
      </div>
      <div id="vault-log" class="log" hidden></div>
    </div>
    <div class="card vault-tools">
      <div class="vt-row">
        <input id="vq" placeholder="Search name or perk" value="${esc(vaultUI.q)}">
        <select id="vtype"><option value="">All types</option>${types.map((t) => `<option ${vaultUI.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <div class="seg">${[['all', 'All'], ['dupes', 'Dupes'], ['junk', 'Auto junk'], ['review', 'Review'], ['untagged', 'Untagged'], ['tag:keep', 'Keep'], ['tag:junk', 'Junk'], ['tag:dismantle', 'Dismantle'], ['pattern', 'Patterns']].map(([k, l]) => `<button class="${vaultUI.show === k ? 'on' : ''}" data-vshow="${k}">${l}</button>`).join('')}</div>
        <span class="muted small">Sort</span>
        <div class="seg">${[['name', 'Name'], ['type', 'Type'], ['roll', 'God roll'], ['tier', 'Tier']].map(([k, l]) => `<button class="${vaultUI.sort === k ? 'on' : ''}" data-vsort="${k}">${l}</button>`).join('')}</div>
      </div>
      <div class="vt-row">
        ${dropdown('Trait', '+ Filter by trait')}
        ${dropdown('Perk', '+ Filter by barrel / mag')}
        ${vaultUI.perks.map((p) => `<button class="vchip on" data-vperk="${esc(p)}" title="Remove filter"><span>${esc(p)}</span> ✕</button>`).join('')}
        ${vaultUI.perks.length > 1 ? '<button class="vchip clear" id="vclear">Clear all</button>' : ''}
        ${patterns ? '' : '<span class="muted small">Loading pattern progress...</span>'}
      </div>
    </div>
    <div class="card vtable">
      <div class="vrow vhead"><span></span><span>Weapon</span><span>Barrel / mag / perks</span><span>Traits</span><span>Pattern · MW</span><span>Roll</span><span>Tag</span></div>
      ${shown.length ? shown.slice(0, 400).map(rowHtml).join('') : '<p class="muted">Nothing matches these filters.</p>'}
      ${shown.length > 400 ? `<p class="muted small">Showing 400 of ${shown.length}. Narrow the filters to see the rest.</p>` : ''}
    </div>`;

  const rerender = () => renderVault();
  const vq = $('#vq');
  vq.oninput = () => { vaultUI.q = vq.value; clearTimeout(renderVault.t); renderVault.t = setTimeout(() => { rerender(); const n = $('#vq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  $('#vtype').onchange = (e) => { vaultUI.type = e.target.value; rerender(); };
  for (const b of el.querySelectorAll('[data-vshow]')) b.onclick = () => { vaultUI.show = b.dataset.vshow; rerender(); };
  for (const b of el.querySelectorAll('[data-vsort]')) b.onclick = () => { vaultUI.sort = b.dataset.vsort; rerender(); };
  for (const b of el.querySelectorAll('[data-vperk]')) b.onclick = () => {
    const n = b.dataset.vperk;
    vaultUI.perks = vaultUI.perks.includes(n) ? vaultUI.perks.filter((x) => x !== n) : [...vaultUI.perks, n];
    rerender();
  };
  const vc = $('#vclear'); if (vc) vc.onclick = () => { vaultUI.perks = []; rerender(); };
  for (const sel of el.querySelectorAll('[data-vdrop]')) sel.onchange = () => { if (sel.value && !vaultUI.perks.includes(sel.value)) vaultUI.perks = [...vaultUI.perks, sel.value]; rerender(); };
  for (const b of el.querySelectorAll('[data-vtag]')) b.onclick = () => {
    const t = getLocal('vaultTags', {});
    const id = b.dataset.vid;
    if (t[id] === b.dataset.vtag) delete t[id]; else t[id] = b.dataset.vtag;
    setLocal('vaultTags', t);
    rerender();
  };
  const tagged = (list) => v.weapons.filter((w) => list.includes(tags[w.id]));
  $('#lock-keepers').onclick = () => bulkLock(v.keepers.filter((w) => !w.locked), true, 'Locking keepers');
  $('#lock-tagkeep').onclick = () => bulkLock(tagged(['keep']).filter((w) => !w.locked), true, 'Locking tagged Keep');
  const copy = async (items, what) => {
    if (!items.length) { status('Nothing to copy.', 'ok'); return; }
    const text = dimSearch(items);
    try { await navigator.clipboard.writeText(text); status(`DIM search for ${items.length} ${what} copied. Paste it in DIM.`, 'ok'); }
    catch { status('Could not copy to the clipboard.', 'err'); }
  };
  $('#copy-dim').onclick = () => copy(v.junk.map((x) => x.w), 'auto-junk weapons');
  $('#copy-dim-tag').onclick = () => copy(tagged(['junk', 'dismantle']), 'tagged weapons');
}

async function bulkLock(items, lock, label) {
  if (state.busy || !items.length) { status('Nothing to change.', 'ok'); return; }
  if (!window.confirm(`${label}: ${items.length} weapons. Continue?`)) return;
  state.busy = true;
  const logEl = $('#vault-log');
  logEl.hidden = false;
  const anyChar = state.inv.characters[0].id;
  let done = 0;
  try {
    for (const w of items) {
      try {
        await setLockState(w.id, w.owner === 'vault' ? anyChar : w.owner, lock);
        w.locked = lock;
      } catch (e) {
        logEl.insertAdjacentHTML('beforeend', `<div>⚠ ${esc(w.name)}: ${esc(e.message)}</div>`);
      }
      done++;
      status(`${label}: ${done}/${items.length}`);
    }
    status(`${label}: done.`, 'ok');
  } finally {
    state.busy = false;
    try {
      const profile = await getProfile();
      await setBig('profile', profile);
      setInventory(profile);
      renderVault();
    } catch { /* keep old view */ }
  }
}

// ---------- Settings tab ----------
function renderSettings() {
  const s = getSettings();
  const redirect = window.location.origin + window.location.pathname;
  $('#settings').innerHTML = `
    <div class="card">
      <div class="kicker">Setup</div>
      <p class="muted small">Values from your app at bungie.net/en/Application. Saved on this device only.</p>
      <label>API Key<input id="s-key" autocomplete="off" value="${esc(s.apiKey)}"></label>
      <label>OAuth client_id<input id="s-id" inputmode="numeric" autocomplete="off" value="${esc(s.clientId)}"></label>
      <label>OAuth client_secret<input id="s-secret" type="password" autocomplete="off" value="${esc(s.clientSecret)}"></label>
      <button class="primary" id="s-save">Save and sign in</button>
      <p class="muted small">Your Redirect URL (paste this into the Bungie app):<br><code>${esc(redirect)}</code></p>
    </div>
    <div class="card">
      <div class="kicker">Data</div>
      <label>God roll list URL<input id="s-wl" value="${esc(getLocal('wishlistUrl') || DEFAULT_WISHLIST)}"></label>
      <div class="actions">
        <button id="s-wl-save">Save list</button>
        <button id="s-refresh">Refresh everything</button>
        <button id="s-signout">Sign out</button>
      </div>
    </div>`;
  $('#s-save').onclick = () => {
    saveSettings({ apiKey: $('#s-key').value, clientId: $('#s-id').value, clientSecret: $('#s-secret').value });
    if (!isConfigured()) { status('Fill in all three fields.', 'err'); return; }
    startLogin();
  };
  $('#s-wl-save').onclick = () => { setLocal('wishlistUrl', $('#s-wl').value.trim()); status('Saved. Refresh to apply.', 'ok'); };
  $('#s-refresh').onclick = async () => { await clearBig(); location.reload(); };
  $('#s-signout').onclick = () => { signOut(); location.reload(); };
}

initTooltips();
initSplitters();
$('#refresh-api').onclick = refreshInventory;
// Keep a CSS variable with the header height so sticky panels line up exactly under it.
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--header-h', Math.ceil(e.target.getBoundingClientRect().height) + 'px'))
  .observe(document.querySelector('header'));
renderActivities();
boot();
