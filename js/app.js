// The app screen: wires sign-in, data loading, the Build Roller and the Vault Cleaner.

import {
  isConfigured, hasLogin, startLogin, finishLoginIfReturning, getSettings, saveSettings,
  signOut, getProfile, NeedLogin, setLockState,
} from './bungie.js';
import { loadManifest, fullText } from './manifest.js';
import { buildInventory, SLOT_NAMES, DAMAGE, BUCKETS, ARMOR_BUCKETS } from './profile.js';
import { loadWishlist, makeScorer, DEFAULT_WISHLIST } from './wishlist.js';
import { rollBuild } from './roller.js';
import { applyBuild } from './equip.js';
import { analyzeVault, pct, dimSearch } from './cleaner.js';
import { getLocal, setLocal, getBig, setBig, clearBig } from './store.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (path) => (path ? `<img class="ic" loading="lazy" src="https://www.bungie.net${esc(path)}" alt="">` : '<span class="ic"></span>');

const state = {
  manifest: null,
  inv: null,
  score: null,
  charId: getLocal('charId'),
  build: getLocal('build'),
  locks: getLocal('locks', {}),
  vault: null,
  busy: false,
  tab: 'build',
};

// ---------- small UI helpers ----------
function status(msg, kind = '') {
  const el = $('#status');
  el.textContent = msg || '';
  el.className = 'status ' + kind;
}
function showTab(name) {
  state.tab = name;
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== 'tab-' + name;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === name);
}
function logLine(msg) {
  const el = $('#equip-log');
  el.hidden = false;
  el.insertAdjacentHTML('beforeend', `<div>${esc(msg)}</div>`);
  el.scrollTop = el.scrollHeight;
}

// ---------- boot ----------
async function boot() {
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => showTab(b.dataset.tab);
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
    // Fast path: show a build from what's saved on this device.
    const [cachedManifest, cachedProfile] = await Promise.all([getBig('manifest'), getBig('profile')]);
    if (cachedManifest && cachedProfile) {
      state.manifest = cachedManifest;
      setInventory(cachedProfile);
      const wl = await getBig('wishlist');
      if (wl) state.score = makeScorer(wl, state.manifest);
      rollIfNeeded(true);
      renderAll();
      status('Updating from Bungie...');
    } else {
      $('#build').innerHTML = '<div class="card center"><p>First load: downloading the Destiny database. This takes a minute, only once.</p><div class="spinner"></div></div>';
    }

    // Fresh data
    state.manifest = await loadManifest((m) => status(m));
    status('Loading your inventory...');
    const profile = await getProfile();
    await setBig('profile', profile);
    setInventory(profile);
    rollIfNeeded(!cachedProfile);
    renderAll();

    // Wishlist can take a bit; it only affects scoring, so do it last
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

function setInventory(profile) {
  state.inv = buildInventory(profile, state.manifest);
  if (!state.inv.characters.find((c) => c.id === state.charId)) {
    state.charId = state.inv.characters[0]?.id;
  }
}

// Roll a new build on open, or when the saved one no longer matches your gear.
function rollIfNeeded(isOpen) {
  if (!state.inv || !state.charId) return;
  const b = state.build;
  const ids = new Set(state.inv.items.map((i) => i.id));
  const stillValid = b && b.charId === state.charId && ids.has(b.exoticId) &&
    Object.values(b.weapons || {}).every((id) => ids.has(id));
  if (isOpen || !stillValid) reroll();
}

function reroll() {
  try {
    state.build = rollBuild({
      inv: state.inv, manifest: state.manifest, charId: state.charId,
      locks: state.locks, previous: state.build, score: state.score,
    });
    setLocal('build', state.build);
  } catch (e) {
    state.build = null;
    status(e.message, 'err');
  }
}

function renderAll() {
  renderChars();
  renderBuild();
  renderVault();
}

// ---------- character picker ----------
function renderChars() {
  const el = $('#chars');
  if (!state.inv) { el.innerHTML = ''; return; }
  el.innerHTML = state.inv.characters.map((c) =>
    `<button class="chip ${c.id === state.charId ? 'on' : ''}" data-id="${esc(c.id)}">${esc(c.className)} <span class="muted">${c.light}</span></button>`).join('');
  for (const b of el.querySelectorAll('button')) {
    b.onclick = () => {
      if (b.dataset.id === state.charId) return;
      state.charId = b.dataset.id;
      setLocal('charId', state.charId);
      state.locks = {};
      setLocal('locks', state.locks);
      reroll();
      renderAll();
    };
  }
}

// ---------- Build tab ----------
function lockBtn(key) {
  const on = state.locks[key];
  return `<button class="lock ${on ? 'on' : ''}" data-lock="${key}" aria-label="Lock">${on ? '🔒' : '🔓'}</button>`;
}

function renderBuild() {
  const el = $('#build');
  const b = state.build;
  if (!b || !state.inv) return;
  const m = state.manifest;
  const byId = new Map(state.inv.items.map((i) => [i.id, i]));
  const exotic = byId.get(b.exoticId);
  const where = (it) => (it.owner === 'vault' ? 'vault' : it.owner === b.charId ? (it.equipped ? 'equipped' : 'on you') : 'other char');

  const weaponRow = (key) => {
    const w = byId.get(b.weapons[key]);
    if (!w) return '';
    const el2 = DAMAGE[w.damage];
    return `<div class="row">
      ${icon(w.def.icon)}
      <div class="grow"><div class="name">${esc(w.name)} ${w.exotic ? '<span class="tag ex">Exotic</span>' : ''}</div>
      <div class="sub"><span class="dmg ${esc(el2)}">${esc(el2 || '')}</span> ${esc(w.def.typeName)} · ${where(w)}</div>
      ${b.weaponReasons[key] ? `<div class="why">${esc(b.weaponReasons[key])}</div>` : ''}</div>
      ${lockBtn(key)}</div>`;
  };

  const sc = b.subclass;
  const chips = (list) => list.map((x) => `<span class="pill">${esc(x.name)}</span>`).join('');

  const armorRows = ARMOR_BUCKETS.map((bk) => {
    const a = byId.get(b.armor[bk]);
    return a ? `<div class="mini">${esc(SLOT_NAMES[bk])}: ${esc(a.name)}${a.exotic ? ' ★' : ''}</div>` : '';
  }).join('');

  el.innerHTML = `
    <div class="card hero ${esc(b.element)}">
      <div class="row">
        ${icon(exotic?.def.icon)}
        <div class="grow">
          <div class="kicker">${esc(b.elementLabel)} · ${esc(b.exoticSlot)} exotic</div>
          <div class="title">${esc(b.exoticName)}</div>
        </div>
        ${lockBtn('exotic')}
      </div>
      <p class="blurb">${esc(b.exoticBlurb)}</p>
      ${b.theme.length ? `<div class="theme">Built around: ${b.theme.map((t) => `<span class="pill">${esc(t.trim())}</span>`).join('')}</div>` : ''}
    </div>

    <div class="card">
      <div class="row"><div class="grow"><div class="kicker">Subclass</div><div class="title sm">${esc(sc.name)}</div></div>${lockBtn('subclass')}</div>
      ${sc.abilities.length ? `<div class="label">Abilities</div><div>${chips(sc.abilities)}</div>` : ''}
      <div class="label">Aspects</div><div>${chips(sc.aspects)}</div>
      <div class="label">Fragments</div><div>${chips(sc.fragments)}</div>
    </div>

    <div class="card">
      <div class="kicker">Weapons</div>
      ${weaponRow('kinetic')}${weaponRow('energy')}${weaponRow('power')}
    </div>

    <details class="card">
      <summary>Armor & mods (${b.mods.length} mod changes)</summary>
      ${armorRows}
      ${b.mods.length ? `<div class="label">Mods</div>${b.mods.map((x) => `<div class="mini">${esc(x.piece)}: ${esc(x.name)}</div>`).join('')}` : ''}
    </details>

    <div class="actions">
      <button class="primary big" id="equip">Equip</button>
      <button class="big" id="reroll">Reroll</button>
    </div>
    <p class="muted small center">Equip works in orbit or a social space only.</p>
    <div id="equip-log" class="log" hidden></div>
  `;

  for (const btn of el.querySelectorAll('[data-lock]')) {
    btn.onclick = () => {
      const k = btn.dataset.lock;
      state.locks[k] = !state.locks[k];
      setLocal('locks', state.locks);
      renderBuild();
    };
  }
  $('#reroll').onclick = () => { reroll(); renderBuild(); };
  $('#equip').onclick = doEquip;
}

async function doEquip() {
  if (state.busy) return;
  state.busy = true;
  const btn = $('#equip');
  btn.disabled = true;
  btn.textContent = 'Equipping...';
  $('#equip-log').innerHTML = '';
  try {
    // Use fresh inventory so moves are based on where things really are
    const profile = await getProfile();
    await setBig('profile', profile);
    setInventory(profile);
    const problems = await applyBuild(state.build, state.inv, logLine);
    if (problems.length) {
      logLine('— Finished with issues:');
      problems.forEach((p) => logLine('⚠ ' + p));
      status('Equipped with some issues (see list).', 'warn');
    } else {
      logLine('✓ Done');
      status('Build equipped.', 'ok');
    }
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

// ---------- Vault tab ----------
function renderVault() {
  const el = $('#vault');
  if (!state.inv) return;
  const v = analyzeVault(state.inv, state.score);
  state.vault = v;
  const wlNote = state.score ? '' : '<p class="muted small">God roll list still loading; scores will fill in.</p>';

  const loc = (w) => (w.owner === 'vault' ? 'Vault' : (state.inv.characters.find((c) => c.id === w.owner)?.className || 'Char'));
  const row = (x) => `<div class="row">
      ${icon(x.w.def.icon)}
      <div class="grow"><div class="name">${esc(x.w.name)} ${x.w.locked ? '<span class="tag">locked</span>' : ''}</div>
      <div class="sub">${esc(SLOT_NAMES[x.w.bucket])} · ${esc(loc(x.w))}${x.w.gearTier ? ' · tier ' + x.w.gearTier : ''}</div>
      <div class="why">${esc(x.why)}</div></div></div>`;

  const groupHtml = v.dupeGroups.map((g) => `
    <details class="group"><summary>${esc(g.name)} <span class="muted">×${g.items.length}</span></summary>
    ${g.items.map(({ w, verdict }) => `<div class="mini v-${verdict}">
      <b>${verdict.toUpperCase()}</b> ${pct(w.wl)} god roll${w.protect.length ? ' · ' + esc(w.protect.join(', ')) : ''}${w.gearTier ? ' · tier ' + w.gearTier : ''} · ${esc(loc(w))}
      ${w.wl.best && verdict === 'keep' ? `<div class="muted small">Closest roll: ${esc(w.wl.best.join(', '))}</div>` : ''}
    </div>`).join('')}
    </details>`).join('');

  const lockedJunk = v.junk.filter((x) => x.w.locked).length;

  el.innerHTML = `
    <div class="card">
      <div class="stats">
        <div><b>${v.weapons.length}</b><span>weapons</span></div>
        <div><b>${v.dupeGroups.length}</b><span>dupe sets</span></div>
        <div><b class="bad">${v.junk.length}</b><span>junk</span></div>
        <div><b>${v.review.length}</b><span>review</span></div>
      </div>
      ${wlNote}
      <p class="muted small">Always kept: crafted/enhanced, adept, holofoil, and anything with 1,000+ kills.</p>
      <div class="actions">
        <button id="lock-keepers">Lock keepers</button>
        ${lockedJunk ? `<button id="unlock-junk">Unlock junk (${lockedJunk})</button>` : ''}
        <button id="copy-dim">Copy DIM search</button>
      </div>
      <div id="vault-log" class="log" hidden></div>
    </div>

    <div class="card"><div class="kicker">Junk (dismantle these)</div>
      ${v.junk.length ? v.junk.map(row).join('') : '<p class="muted">No junk dupes. Nice.</p>'}</div>

    <details class="card"><summary>Review: weak single copies (${v.review.length})</summary>
      <p class="muted small">Not dupes, but the roll is far from any god roll. Your call.</p>
      ${v.review.map(row).join('')}</details>

    <details class="card"><summary>All duplicate sets (${v.dupeGroups.length})</summary>${groupHtml}</details>
  `;

  $('#lock-keepers').onclick = () => bulkLock(v.keepers.filter((w) => !w.locked), true, 'Locking keepers');
  const uj = $('#unlock-junk');
  if (uj) uj.onclick = () => bulkLock(v.junk.map((x) => x.w).filter((w) => w.locked), false, 'Unlocking junk');
  $('#copy-dim').onclick = async () => {
    const text = dimSearch(v.junk.map((x) => x.w));
    try { await navigator.clipboard.writeText(text); status('DIM search copied. Paste it in DIM to see the junk.', 'ok'); }
    catch { prompt('Copy this into DIM search:', text); }
  };
}

async function bulkLock(items, lock, label) {
  if (state.busy || !items.length) { status('Nothing to change.', 'ok'); return; }
  const ok = window.confirm(`${label}: ${items.length} weapons. Continue?`);
  if (!ok) return;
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

boot();
