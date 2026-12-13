// Talks to Bungie: sign-in (OAuth), token refresh, and API calls.
// Uses a "Confidential" Bungie app so we get a 90-day refresh token,
// the same way DIM does. The client secret is typed into the app's
// Setup screen and stays on this device only (never in the code).

import { getLocal, setLocal, removeLocal } from './store.js?v=1797136290';

const BASE = 'https://www.bungie.net';
const TOKEN_URL = BASE + '/platform/app/oauth/token/';

export class NeedLogin extends Error {}
export class BungieError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function getSettings() {
  return getLocal('settings', { apiKey: '', clientId: '', clientSecret: '' });
}

export function saveSettings(s) {
  setLocal('settings', {
    apiKey: (s.apiKey || '').trim(),
    clientId: (s.clientId || '').trim(),
    clientSecret: (s.clientSecret || '').trim(),
  });
}

export function isConfigured() {
  const s = getSettings();
  return Boolean(s.apiKey && s.clientId && s.clientSecret);
}

export function hasLogin() {
  const t = getLocal('tokens');
  return Boolean(t && t.refreshExpiresAt > Date.now());
}

export function signOut() {
  removeLocal('tokens');
  removeLocal('membership');
}

export function startLogin() {
  const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
  sessionStorage.setItem('d2r.oauthState', state);
  const { clientId } = getSettings();
  const url = `${BASE}/en/oauth/authorize?client_id=${encodeURIComponent(clientId)}` +
    `&response_type=code&state=${encodeURIComponent(state)}`;
  window.location.href = url;
}

// Called on page load. If Bungie just sent us back with ?code=..., finish sign-in.
export async function finishLoginIfReturning() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (!code) return false;
  const state = params.get('state');
  const expected = sessionStorage.getItem('d2r.oauthState');
  // Clean the URL either way
  window.history.replaceState({}, '', window.location.pathname);
  if (expected && state !== expected) {
    throw new Error('Sign-in check failed (state mismatch). Please try signing in again.');
  }
  await tokenRequest({ grant_type: 'authorization_code', code });
  return true;
}

async function tokenRequest(params) {
  const { clientId, clientSecret } = getSettings();
  const body = new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!res.ok) {
    let detail = '';
    try { detail = JSON.stringify(await res.json()); } catch { /* ignore */ }
    if (params.grant_type === 'refresh_token') removeLocal('tokens');
    throw new NeedLogin(`Bungie sign-in failed (${res.status}). ${detail}`);
  }
  const data = await res.json();
  const now = Date.now();
  const tokens = {
    accessToken: data.access_token,
    accessExpiresAt: now + (data.expires_in - 60) * 1000,
    refreshToken: data.refresh_token,
    refreshExpiresAt: data.refresh_token ? now + (data.refresh_expires_in - 60) * 1000 : 0,
    membershipId: data.membership_id,
  };
  if (!tokens.refreshToken) {
    throw new Error('Bungie did not return a refresh token. In your Bungie app settings, OAuth Client Type must be "Confidential".');
  }
  setLocal('tokens', tokens);
  return tokens;
}

let refreshing = null;
async function accessToken() {
  const t = getLocal('tokens');
  if (!t) throw new NeedLogin('Not signed in');
  if (t.accessExpiresAt > Date.now()) return t.accessToken;
  if (t.refreshExpiresAt <= Date.now()) {
    removeLocal('tokens');
    throw new NeedLogin('Sign-in expired');
  }
  if (!refreshing) {
    refreshing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refreshToken })
      .finally(() => { refreshing = null; });
  }
  return (await refreshing).accessToken;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Generic API call. auth=false for public endpoints like the manifest.
export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const { apiKey } = getSettings();
  for (let attempt = 0; attempt < 3; attempt++) {
    const headers = { 'X-API-Key': apiKey };
    if (auth) headers.Authorization = 'Bearer ' + (await accessToken());
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + '/Platform' + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && auth) {
      // Access token rejected: force a refresh and retry once
      const t = getLocal('tokens');
      if (t) { t.accessExpiresAt = 0; setLocal('tokens', t); }
      continue;
    }
    let data;
    try { data = await res.json(); } catch { data = null; }
    if (!data) throw new BungieError(`Bungie returned HTTP ${res.status}`, 0, res.status);
    if (data.ThrottleSeconds > 0 && data.ErrorCode !== 1) {
      await sleep(data.ThrottleSeconds * 1000 + 250);
      continue;
    }
    if (data.ErrorCode !== 1) {
      throw new BungieError(friendlyError(data), data.ErrorCode, res.status);
    }
    return data.Response;
  }
  throw new BungieError('Bungie kept refusing the request. Try again in a minute.', 0, 0);
}

function friendlyError(data) {
  const msg = data.Message || data.ErrorStatus || 'Unknown Bungie error';
  if (/CannotPerformActionAtThisLocation/i.test(data.ErrorStatus || '')) {
    return 'You need to be in orbit or a social space (Tower, etc.) to change gear.';
  }
  if (/SystemDisabled/i.test(data.ErrorStatus || '')) {
    return 'Bungie API is down for maintenance right now.';
  }
  return `${msg} (${data.ErrorStatus})`;
}

// Find the account to use. Cross-save accounts use the primary membership.
export async function getMembership() {
  const cached = getLocal('membership');
  if (cached) return cached;
  const r = await api('/User/GetMembershipsForCurrentUser/');
  const list = r.destinyMemberships || [];
  if (!list.length) throw new Error('No Destiny 2 account found on this Bungie login.');
  let pick = list.find((m) => m.membershipId === r.primaryMembershipId);
  if (!pick) pick = list.find((m) => m.crossSaveOverride && m.crossSaveOverride === m.membershipType);
  if (!pick) pick = list[0];
  const membership = {
    membershipType: pick.membershipType,
    membershipId: pick.membershipId,
    name: pick.bungieGlobalDisplayName || pick.displayName,
  };
  setLocal('membership', membership);
  return membership;
}

const PROFILE_COMPONENTS = [100, 102, 200, 201, 205, 300, 304, 305, 309, 310].join(',');

export async function getProfile() {
  const m = await getMembership();
  return api(`/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=${PROFILE_COMPONENTS}`);
}

// ---- Actions (these change your gear) ----
// Small delays keep us under Bungie's rate limits (same spacing DIM uses).

async function action(path, body, delayMs) {
  const m = await getMembership();
  const r = await api('/Destiny2/Actions/Items/' + path, {
    method: 'POST',
    body: { ...body, membershipType: m.membershipType },
  });
  await sleep(delayMs);
  return r;
}

export function transferItem(item, toVault, characterId) {
  return action('TransferItem/', {
    itemReferenceHash: item.hash,
    stackSize: 1,
    transferToVault: toVault,
    itemId: item.id,
    characterId,
  }, 150);
}

export function equipItems(itemIds, characterId) {
  return action('EquipItems/', { itemIds, characterId }, 150);
}

export function insertPlugFree(itemId, characterId, socketIndex, plugItemHash) {
  return action('InsertSocketPlugFree/', {
    plug: { socketIndex, socketArrayType: 0, plugItemHash },
    itemId,
    characterId,
  }, 550);
}

export function setLockState(itemId, characterId, locked) {
  return action('SetLockState/', { state: locked, itemId, characterId }, 150);
}
