// Community tab: Warlock PvE builds that creators posted on YouTube with a DIM link.
// YouTube's official API gives the video and its description (the "why").
// DIM's public share service gives the exact loadout behind each dim.gg link.
// Runs in the browser with the user's own YouTube key. Nothing is copied into the repo.

import { getLocal, getBig, setBig } from './store.js?v=1798233567';
import { subclassElement, ELEMENTS, ELEMENT_LABEL } from './roller.js?v=1798233567';
import { fullText } from './manifest.js?v=1798233567';

const SINCE = '2026-06-09T00:00:00Z'; // Monument of Triumph, the final season
const WARLOCK = 2;
const DAY = 86400000;
const REFRESH_AFTER = DAY;            // look for new builds once a day
const YT_MAX_AGE = 30 * DAY;          // YouTube's rules: refresh stored data within 30 days or drop it
const MAX_VIDEOS = 500;
const MAX_LOADOUTS = 200;             // new loadouts to ask DIM for in one refresh
const PAGE = 40;

// Shown before a YouTube key is added. "why" is a short summary written for this app.
const STARTERS = [
  { share: '5xgu2qi', video: 'GjpeVr2rrjA', author: 'Ace Plays', why: 'Melee and weapons feed each other: glaive kills stack Winter\'s Guile, and those melee hits boost Bastion. Soul Siphon gives an overshield that lets melee and glaive hits weaken targets. Orbs keep Devour going without kills. The author notes the melee was stronger than usual because Brawler was active.' },
  { share: 'glnyeka', video: '9RcKrBSUqT0', author: 'Kalyl Santos', why: 'Built to survive a solo Grandmaster. Karnstein Armlets with Anarchy and Ouster Engine give Restoration x2, Frost Armor and Woven Mail, plus plenty of orbs and ammo. Uses armor sets that free players can get.' },
  { share: 'yweiasy', video: 'vkOciBLOOjc', author: 'Bawow', why: 'Arc grenades and turrets do the work, using Verity\'s Brow, Dead Messenger and the Luminopotent set. The author has a separate full guide video.' },
  { share: 'mrnqyfq', video: 'lOZkvAiy9e8', author: 'Abraxsa', why: 'The author only explains the Lustrous armor set: healing improves Solar weapons, and rapid Solar weapon kills heal you.' },
  { share: '5i7gfdq', video: 'SbgmjoguHmI', author: 'Jaikre', why: '' },
];

const QUERIES = ['', 'solar', 'arc', 'void', 'stasis', 'strand', 'prismatic'].map((e) => `destiny 2 ${e} warlock build dim`.replace(/\s+/g, ' '));
const PVP = /\b(pvp|trials|crucible|iron banner|competitive|comp|control|6v6|3v3|1v1|gambit)\b/i;
const PVE = /\b(pve|gms?|grandmaster|nightfall|raid|dungeon|solo flawless|conquest|ultimate|master|endgame|pantheon|vanguard)\b/i;

let data = null;      // { fetchedAt, videos: {id: video}, loadouts: {shareId: loadout} }
let loading = null;
let ctx = null;
let shown = PAGE;
let message = '';
let view = { element: 'any', sort: 'new', own: 'all', why: false, q: '' };

export const ytKey = () => getLocal('ytKey', '') || '';

// ---------- fetching ----------
async function yt(path, params) {
  const url = new URL('https://www.googleapis.com/youtube/v3/' + path);
  for (const [k, v] of Object.entries({ ...params, key: ytKey() })) url.searchParams.set(k, v);
  const res = await fetch(url);
  const j = await res.json().catch(() => ({}));
  if (res.ok) return j;
  const reason = j.error?.errors?.[0]?.reason || '';
  const msg = j.error?.message || `HTTP ${res.status}`;
  if (/quota|rateLimit/i.test(reason)) throw new Error('YouTube\'s daily limit is used up. It resets at midnight Pacific.');
  throw new Error(`YouTube said no: ${msg.replace(/<[^>]*>/g, '')}`);
}

const shareIds = (text) => [...new Set([...String(text || '').matchAll(/dim\.gg\/([a-z0-9]{5,12})\b/gi)].map((m) => m[1].toLowerCase()))];

async function fetchLoadout(id) {
  const res = await fetch('https://api.destinyitemmanager.com/loadout_share?shareId=' + encodeURIComponent(id));
  if (res.status === 404) return { gone: true };
  if (!res.ok) throw new Error('DIM HTTP ' + res.status);
  const l = (await res.json()).loadout;
  if (!l) return { gone: true };
  return {
    name: l.name || 'Loadout', cls: l.classType, at: l.createdAt || 0, notes: l.notes || '',
    items: (l.equipped || []).map((x) => ({ h: x.hash, o: x.socketOverrides ? Object.values(x.socketOverrides) : null })),
    mods: l.parameters?.mods || [],
  };
}

// Ask DIM a few at a time so we stay polite.
async function fetchLoadouts(ids, into, onStep) {
  const queue = [...ids];
  let done = 0, failed = 0;
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (queue.length) {
      const id = queue.shift();
      try { into[id] = await fetchLoadout(id); } catch { failed++; }
      onStep?.(++done, ids.length);
    }
  }));
  return failed;
}

async function refresh() {
  const known = data?.videos || {};
  const ids = new Set();
  for (const order of ['date', 'relevance']) {
    message = 'Searching YouTube...'; draw();
    const pages = await Promise.all(QUERIES.map((q) => yt('search', { part: 'snippet', type: 'video', q, order, publishedAfter: SINCE, maxResults: 50 })));
    for (const p of pages) for (const it of p.items || []) if (it.id?.videoId) ids.add(it.id.videoId);
  }
  for (const id of Object.keys(known)) ids.add(id); // re-check builds we already had

  message = 'Reading video descriptions...'; draw();
  const all = [...ids];
  const videos = {};
  for (let i = 0; i < all.length; i += 50) {
    const r = await yt('videos', { part: 'snippet,statistics', id: all.slice(i, i + 50).join(','), maxResults: 50 });
    for (const v of r.items || []) {
      const s = v.snippet;
      const shares = shareIds(s.description).slice(0, 4);
      if (!shares.length || s.publishedAt < SINCE) continue;
      videos[v.id] = { id: v.id, title: s.title, author: s.channelTitle, at: Date.parse(s.publishedAt), views: Number(v.statistics?.viewCount || 0), desc: s.description, shares };
    }
  }
  const keep = Object.values(videos).sort((a, b) => b.at - a.at).slice(0, MAX_VIDEOS);
  const loadouts = { ...(data?.loadouts || {}) };
  const want = [...new Set(keep.flatMap((v) => v.shares))].filter((s) => !loadouts[s]).slice(0, MAX_LOADOUTS);
  const failed = await fetchLoadouts(want, loadouts, (n, of) => { message = `Getting loadouts from DIM: ${n} of ${of}`; if (n % 10 === 0) draw(); });
  data = { fetchedAt: Date.now(), videos: Object.fromEntries(keep.map((v) => [v.id, v])), loadouts };
  await setBig('community', data);
  message = failed ? `${failed} loadouts didn't load from DIM. Refresh to try them again.` : '';
}

async function loadStarters() {
  data ||= { fetchedAt: 0, videos: {}, loadouts: {} };
  const want = STARTERS.map((s) => s.share).filter((s) => !data.loadouts[s]);
  if (!want.length) return;
  const failed = await fetchLoadouts(want, data.loadouts);
  await setBig('community', data);
  message = failed ? 'Some builds didn\'t load from DIM. Try again in a minute.' : '';
}

// Called whenever the tab is opened, or by the Refresh button.
export async function openCommunity(context, force = false) {
  ctx = context;
  if (loading) { draw(); return loading; }
  loading = (async () => {
    try {
      if (!data) {
        data = await getBig('community');
        if (data && Date.now() - data.fetchedAt > YT_MAX_AGE) data.videos = {};
      }
      draw();
      if (!Object.keys(data?.videos || {}).length) { await loadStarters(); draw(); }
      if (ytKey() && (force || !data.fetchedAt || Date.now() - data.fetchedAt > REFRESH_AFTER)) await refresh();
    } catch (e) {
      console.warn('community', e);
      message = e.message;
    } finally {
      loading = null;
      draw();
    }
  })();
  return loading;
}

// ---------- the "why" ----------
const PROMO = /https?:\/\/|www\.|@|subscribe|discord|patreon|twitch|twitter|instagram|tiktok|\bfollow\b|sponsor|affiliate|merch|business|freelance|web develop|\bmusic\b|join (the|my)|like (and|if|the)|comment|channel|dim link|#\w+/i;
const GAME = /\b(melee|grenades?|super|orbs?|exotic|damage|heal(s|ing)?|surviv\w+|fragments?|aspects?|armor|weapons?|stats?|kills?|enem(y|ies)|champions?|boss(es)?|ammo|perks?|cooldown|regen\w*|loop|synergy|restoration|devour|overshield|woven mail|frost armor|radiant|weaken|volatile|jolt|scorch|ignitions?|unravel|suspend|freeze|threadlings?|turrets?|artifact|class ability|rift|build)\b/i;

export function explain(desc) {
  const lines = String(desc || '').split(/\n+/).map((l) => l.replace(/\*+/g, '').trim()).filter(Boolean);
  const kept = lines.filter((l) => l.length >= 12 && !/^[\d:]+\s/.test(l) && !PROMO.test(l) && GAME.test(l));
  const text = kept.join('\n');
  return text.length >= 100 ? text : '';
}

// ---------- turning loadouts into cards ----------
const plain = (n) => String(n || '').replace(/\s*\([^)]*\)\s*$/, '').toLowerCase();

function describe(share, l) {
  const M = ctx.manifest.items;
  const out = { share, name: l.name, element: null, weapons: [], exotic: null, sets: [], super: null, abilities: [], aspects: [], fragments: [], artifact: [], mods: [] };
  const sets = {};
  for (const it of l.items) {
    const d = M[it.h];
    if (d?.type === 16) {
      out.element = subclassElement(d);
      for (const h of it.o || []) {
        const p = M[h];
        if (!p?.name || /^empty/i.test(p.name)) continue;
        if (/\.supers$/.test(p.pc)) out.super = p;
        else if (/aspects|totems/.test(p.pc)) out.aspects.push(p);
        else if (/fragments|trinkets/.test(p.pc)) out.fragments.push(p);
        else out.abilities.push(p);
      }
    } else if (d?.type === 3) out.weapons.push(d);
    else if (d?.type === 2) {
      if (d.tier === 6) out.exotic = d;
      else if (d.set) (sets[d.set] ||= []).push(d);
    } else for (const h of it.o || []) { const p = M[h]; if (/artifact/.test(p?.pc || '') && p.name && !/^(empty|reset)/i.test(p.name)) out.artifact.push(p); }
  }
  out.sets = Object.entries(sets).filter(([, v]) => v.length >= 2).map(([h, v]) => ({ hash: h, count: v.length, name: ctx.manifest.sets?.[h]?.name || 'Armor set', perks: ctx.manifest.sets?.[h]?.perks || [] }));
  const mods = new Map();
  for (const h of l.mods) { const p = M[h]; if (p?.name && !/tuning/.test(p.pc) && !/^empty/i.test(p.name)) mods.set(h, { p, n: (mods.get(h)?.n || 0) + 1 }); }
  out.mods = [...mods.values()];
  return out;
}

// What you own, by name, so reissues and adept copies count.
function ownedIndex() {
  const names = new Set(), sets = {};
  for (const i of ctx.inv?.items || []) {
    names.add(plain(i.name));
    if (i.def.set && i.def.type === 2 && i.classType === WARLOCK) (sets[i.def.set] ||= new Set()).add(i.bucket);
  }
  return { names, sets };
}
function missingFrom(b, own) {
  if (!ctx.inv) return null;
  const miss = [b.exotic, ...b.weapons].filter((d) => d && !own.names.has(plain(d.name))).map((d) => d.name);
  for (const s of b.sets) { const have = own.sets[s.hash]?.size || 0; if (have < s.count) miss.push(`${s.name} armor (${have} of ${s.count})`); }
  return miss;
}

function builds() {
  const own = ownedIndex();
  const rows = [];
  const seen = new Set();
  const add = (share, src) => {
    const l = data.loadouts[share];
    if (!l || l.gone || l.cls !== WARLOCK || seen.has(share)) return;
    if (PVP.test(l.name) && !PVE.test(l.name)) return;
    const b = describe(share, l);
    if (!b.element || !(b.weapons.length || b.exotic)) return; // not a full build
    seen.add(share);
    rows.push({ ...b, ...src, notes: l.notes, miss: missingFrom(b, own) });
  };
  const vids = Object.values(data.videos);
  if (vids.length) {
    for (const v of vids) {
      if (PVP.test(v.title) && !PVE.test(v.title)) continue;
      const why = explain(v.desc);
      for (const s of v.shares) add(s, { video: v.id, title: v.title, author: v.author, at: v.at, views: v.views, why, whyFrom: 'From the video description' });
    }
  } else { // no YouTube data yet
    for (const s of STARTERS) add(s.share, { video: s.video, title: '', author: s.author, at: data.loadouts[s.share]?.at || 0, views: null, why: s.why, whyFrom: 'Summary of the video description' });
  }
  return rows;
}

// ---------- drawing ----------
function card(b) {
  const { esc, icon } = ctx;
  const ic = (d, kind, cls = '') => (d?.icon ? `<span class="sv-ic ${cls}" data-tip-name="${esc(d.name)}" data-tip-kind="${esc(kind)}" data-tip-text="${esc(fullText(ctx.manifest, d.hash))}">${icon(d.icon, 'sv-img')}</span>` : '');
  const link = `https://www.youtube.com/watch?v=${encodeURIComponent(b.video)}`;
  const dim = `https://dim.gg/${encodeURIComponent(b.share)}`;
  const long = b.why.length > 340;
  const views = b.views === null ? '' : ` · ${b.views.toLocaleString()} views`;
  return `<div class="card saved-card cm-card ${esc(b.element)}">
    <div class="sv-top"><b class="cm-name">${esc(b.name)}</b>
      <span class="muted small">${esc(ELEMENT_LABEL[b.element] || '')} · ${new Date(b.at).toLocaleDateString()}${views}</span></div>
    <a class="cm-src" href="${link}" target="_blank" rel="noopener">▶ ${b.title ? esc(b.title) : 'Watch the video'} <span class="muted">by ${esc(b.author)} on YouTube</span></a>
    <div class="sv-body">
      ${ic(b.exotic, 'Exotic armor', 'big')}
      <div class="sv-kit">
        <div class="sv-row">${ic(b.super, 'Super')}${b.aspects.map((a) => ic(a, 'Aspect')).join('')}<span class="sv-sep"></span>${b.abilities.map((a) => ic(a, 'Ability')).join('')}</div>
        <div class="sv-row">${b.fragments.map((f) => ic(f, 'Fragment')).join('')}<span class="sv-sep"></span>${b.weapons.map((w) => ic(w, w.typeName)).join('')}</div>
      </div>
    </div>
    ${b.sets.length ? `<div class="chips">${b.sets.map((s) => `<span class="chip" data-tip-name="${esc(s.name)}" data-tip-kind="Armor set" data-tip-text="${esc(s.perks.map((p) => `${p.count} pieces, ${p.name}: ${p.desc}`).join('\n'))}">${s.count}x ${esc(s.name)}</span>`).join('')}</div>` : ''}
    <div class="cm-why">${b.why
      ? `<div class="muted small">${esc(b.whyFrom)}</div>${long ? `<details><summary>${esc(b.why.slice(0, 300))}...</summary><p>${esc(b.why)}</p></details>` : `<p>${esc(b.why)}</p>`}`
      : '<p class="muted">The author didn\'t write down why it works. Check the video.</p>'}
      ${b.notes ? `<div class="muted small">DIM notes</div><p>${esc(b.notes)}</p>` : ''}</div>
    <details class="cm-more"><summary>Mods${b.artifact.length ? ' and artifact perks' : ''}</summary>
      <div class="sv-row">${b.mods.map(({ p, n }) => `<span class="cm-mod">${ic(p, 'Mod')}${n > 1 ? `<em>x${n}</em>` : ''}</span>`).join('')}</div>
      ${b.artifact.length ? `<div class="sv-row">${b.artifact.map((p) => ic(p, 'Artifact perk')).join('')}</div>` : ''}</details>
    ${b.miss === null ? '' : b.miss.length ? `<p class="warn small">Missing: ${esc(b.miss.join(', '))}</p>` : '<p class="ok small">You own the weapons, exotic and armor sets</p>'}
    <div class="sv-actions">
      <button class="act act-reroll" data-cm-roll="${esc(b.share)}">Roll like this</button>
      <a class="act act-save" href="${dim}" target="_blank" rel="noopener">Open in DIM</a>
    </div>
  </div>`;
}

export function draw(context) {
  if (context) ctx = context;
  const el = document.querySelector('#community');
  if (!el || !ctx) return;
  const { esc } = ctx;
  if (!ctx.manifest) { el.innerHTML = '<div class="card center muted">Sign in on the Build tab first, so the game database can load.</div>'; return; }
  const all = data ? builds() : [];
  const q = view.q.trim().toLowerCase();
  let rows = all.filter((b) => (view.element === 'any' || b.element === view.element)
    && (view.own === 'all' || (b.miss && b.miss.length <= (view.own === 'mine' ? 0 : 1)))
    && (!view.why || b.why)
    && (!q || [b.name, b.title, b.author, b.exotic?.name, ...b.weapons.map((w) => w.name), ...b.sets.map((s) => s.name), ...b.aspects.map((a) => a.name)].join(' ').toLowerCase().includes(q)));
  const missN = (b) => b.miss?.length ?? 99;
  rows.sort(view.sort === 'views' ? (a, b) => (b.views || 0) - (a.views || 0) : view.sort === 'own' ? (a, b) => missN(a) - missN(b) || b.at - a.at : (a, b) => b.at - a.at);
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${view[k] === v ? 'on' : ''}" data-cm="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const focus = document.activeElement?.id === 'cm-q' ? document.activeElement.selectionStart : null;
  el.innerHTML = `
    <div class="card act-head"><div class="kicker">Community builds</div>
      <div class="title sm">${all.length} Warlock PvE build${all.length === 1 ? '' : 's'}</div>
      <p class="muted small">Builds creators posted on YouTube with a DIM link since June 9, 2026. Weapon perk rolls aren't part of a DIM link.
        ${data?.fetchedAt ? `Checked ${new Date(data.fetchedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.` : ''}</p>
      ${ytKey() ? `<button class="ghost" id="cm-refresh" ${loading ? 'disabled' : ''}>Look for new builds</button>`
        : '<p class="warn small">These are starter builds. Add a free YouTube key to load the rest.</p><button class="ghost" id="cm-setup">Add YouTube key</button>'}
      ${message ? `<p class="small" role="status">${esc(message)}</p>` : ''}</div>
    <div class="card"><div class="vt-row">
      <input id="cm-q" placeholder="Search exotic, weapon, author" aria-label="Search builds" value="${esc(view.q)}">
      ${seg('element', [['any', 'Any'], ...ELEMENTS.map((e) => [e, ELEMENT_LABEL[e]])])}
      ${seg('own', [['all', 'All'], ['near', 'Missing 1 or less'], ['mine', 'I own it']])}
      ${seg('sort', [['new', 'Newest'], ['views', 'Most viewed'], ['own', 'Closest to mine']])}
      <label class="cm-check"><input type="checkbox" id="cm-why" ${view.why ? 'checked' : ''}> Explained only</label>
    </div></div>
    <div class="saved-grid">${rows.slice(0, shown).map(card).join('') || `<div class="card center muted">${loading ? 'Loading builds...' : 'No builds match.'}</div>`}</div>
    ${rows.length > shown ? '<button class="wide" id="cm-next">Show more</button>' : ''}
    <p class="muted small center">Video info comes from YouTube API Services. <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms</a> · <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a></p>`;

  const on = (sel, ev, fn) => { const x = el.querySelector(sel); if (x) x[ev] = fn; };
  on('#cm-refresh', 'onclick', () => openCommunity(ctx, true));
  on('#cm-setup', 'onclick', () => ctx.goSetup());
  on('#cm-next', 'onclick', () => { shown += PAGE; draw(); });
  on('#cm-why', 'onchange', (e) => { view.why = e.target.checked; shown = PAGE; draw(); });
  on('#cm-q', 'oninput', (e) => { view.q = e.target.value; shown = PAGE; draw(); });
  for (const b of el.querySelectorAll('[data-cm]')) b.onclick = () => { view[b.dataset.cm] = b.dataset.v; shown = PAGE; draw(); };
  for (const b of el.querySelectorAll('[data-cm-roll]')) b.onclick = () => ctx.onRoll(all.find((x) => x.share === b.dataset.cmRoll));
  if (focus !== null) { const i = el.querySelector('#cm-q'); i.focus(); i.setSelectionRange(focus, focus); }
}
