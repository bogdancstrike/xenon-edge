// EdgeLine: the Spotify Web API, for the Spotify plugin's extras (like,
// queue, playlists, devices). Playback itself goes through MPRIS and needs
// none of this; this adds what MPRIS cannot do.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sign in through the browser: Authorization Code with PKCE (a client ID, no
// secret) and a loopback redirect on 127.0.0.1 (providers/oauth.js). The app
// registration is the one Xenon-Edge ships with (oauth-clients.json) or the
// user's own. The refresh token is kept encrypted with Electron safeStorage.
// Polls only while started (a tile follows the "spotify" topic).
'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const oauth = require('./oauth');

const PORT = 43821;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = [
  'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing',
  'user-library-read', 'user-library-modify', 'playlist-read-private', 'playlist-read-collaborative',
].join(' ');
const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
const IMG_HOST = /(^|\.)(scdn\.co|spotifycdn\.com)$/i;

// Spotify's images go through the kit (no plugin network permission needed).
function kitImg(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && IMG_HOST.test(url.hostname) ? `edgeline-plugin://kit/spotify-img?u=${encodeURIComponent(u)}` : '';
  } catch { return ''; }
}
const smallest = (images, min = 64) => {
  const list = (images || []).filter((i) => i && i.url).sort((a, b) => (a.width || 0) - (b.width || 0));
  return (list.find((i) => (i.width || 0) >= min) || list[list.length - 1] || {}).url || '';
};

class SpotifyProvider extends EventEmitter {
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now, builtIn }) {
    super();
    this.builtIn = builtIn || oauth.builtInClient('spotify');
    this.dir = dataDir;
    this.safe = safeStorage;
    this.log = log || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.openExternal = openExternal || (() => {});
    this.now = now || Date.now;
    this.cfg = { clientId: '' };
    this.tok = null;            // { access, refresh, expires }
    this.st = { configured: false, authenticated: false, authorizing: false, error: '', user: null, premium: null,
      track: null, liked: null, queue: [], playlists: [], device: null, devices: [] };
    this.timer = null;
    this.lastTrack = '';
    this.listsAt = 0;
    this.backoff = 0;
    this.load();
  }

  // ------------------------------------------------------------ storage

  file(n) { return path.join(this.dir, n); }
  load() {
    try { this.cfg = { clientId: '', ...JSON.parse(fs.readFileSync(this.file('config.json'), 'utf8')) }; } catch { /* first run */ }
    try {
      const raw = fs.readFileSync(this.file('token.bin'));
      const text = this.safe && this.safe.isEncryptionAvailable() ? this.safe.decryptString(raw) : '';
      if (text) this.tok = JSON.parse(text);
    } catch { /* none yet */ }
    this.st.configured = !!this.clientId();
    this.st.authenticated = !!(this.tok && this.tok.refresh);
  }
  // The user's own app wins over the one Xenon-Edge ships with.
  clientId() { return this.cfg.clientId || this.builtIn.clientId; }
  saveCfg() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file('config.json'), JSON.stringify(this.cfg, null, 2), { mode: 0o600 });
  }
  saveTok() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (!this.tok) { try { fs.unlinkSync(this.file('token.bin')); } catch { /* gone */ } return; }
    if (!this.safe || !this.safe.isEncryptionAvailable()) throw new Error('no keyring to keep the Spotify login in');
    fs.writeFileSync(this.file('token.bin'), this.safe.encryptString(JSON.stringify(this.tok)), { mode: 0o600 });
  }

  publicConfig() {
    return { clientId: this.cfg.clientId, builtIn: !!this.builtIn.clientId, ready: !!this.clientId(), redirectUri: REDIRECT, scopes: SCOPES.split(' ') };
  }
  setConfig(c) {
    const id = String((c && c.clientId) || '').trim();
    if (id && !/^[0-9a-f]{32}$/i.test(id)) throw new Error('a Spotify client ID is 32 characters, digits and the letters a to f');
    if (id !== this.cfg.clientId) { this.tok = null; this.saveTok(); this.st.authenticated = false; this.st.user = null; }
    this.cfg.clientId = id;
    this.saveCfg();
    this.st.configured = !!this.clientId();
    this.emitState();
    return this.publicConfig();
  }
  snapshot() { return { ...this.st }; }
  emitState() { this.emit('state', this.snapshot()); }
  setError(e) { this.st.error = e ? String(e.message || e) : ''; this.emitState(); }

  // ------------------------------------------------------------ login (PKCE)

  async login() {
    const clientId = this.clientId();
    if (!clientId) throw new Error('this build has no Spotify app built in: add your own under "Use your own Spotify app"');
    if (this.pending) this.pending.cancel();
    const { verifier, challenge } = oauth.pkce();
    const state = oauth.newState();
    // Spotify matches the redirect exactly, port included, so it is fixed.
    this.pending = oauth.loopback({
      host: '127.0.0.1', port: PORT, pathname: '/callback', state, openExternal: this.openExternal,
      brand: { name: 'Spotify', color: '#1db954' },
      authUrl: (redirectUri) => `${ACCOUNTS}/authorize?${new URLSearchParams({
        client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: SCOPES,
        code_challenge_method: 'S256', code_challenge: challenge, state, show_dialog: 'true',
      })}`,
    });
    this.st.authorizing = true;
    this.st.error = '';
    this.emitState();
    let got;
    try { got = await this.pending.promise; } finally { this.pending = null; this.st.authorizing = false; this.emitState(); }
    await this.token({ grant_type: 'authorization_code', code: got.code, redirect_uri: got.redirectUri, client_id: clientId, code_verifier: verifier });
    this.st.authenticated = true;
    this.st.error = '';
    this.listsAt = 0;
    await this.loadMe().catch(() => {});
    this.emitState();
    this.kick();
    return true;
  }
  cancelLogin() { if (this.pending) this.pending.cancel(); this.pending = null; this.st.authorizing = false; this.emitState(); return true; }

  logout() {
    this.tok = null;
    this.saveTok();
    Object.assign(this.st, { authenticated: false, user: null, premium: null, track: null, liked: null, queue: [], playlists: [], device: null, devices: [], error: '' });
    this.lastTrack = '';
    this.emitState();
    return true;
  }

  async token(form) {
    const r = await this.fetch(`${ACCOUNTS}/api/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant' && form.grant_type === 'refresh_token') { this.tok = null; this.saveTok(); this.st.authenticated = false; }
      throw new Error(j.error_description || j.error || `Spotify login failed (${r.status})`);
    }
    this.tok = { access: j.access_token, refresh: j.refresh_token || (this.tok && this.tok.refresh), expires: this.now() + (j.expires_in || 3600) * 1000 - 60000 };
    this.saveTok();
  }

  // ------------------------------------------------------------ API

  async api(method, p, body, retried) {
    if (!this.tok || !this.tok.refresh) throw new Error('Spotify is not connected');
    if (!this.tok.access || this.now() >= this.tok.expires) {
      await this.token({ grant_type: 'refresh_token', refresh_token: this.tok.refresh, client_id: this.clientId() });
    }
    const r = await this.fetch(API + p, {
      method, headers: { Authorization: `Bearer ${this.tok.access}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401 && !retried) { this.tok.access = ''; return this.api(method, p, body, true); }
    if (r.status === 429) {
      const wait = Number(r.headers && r.headers.get ? r.headers.get('retry-after') : 0) || 5;
      this.backoff = this.now() + wait * 1000;
      throw new Error('Spotify asked to slow down');
    }
    if (r.status === 204 || r.status === 202) return null;
    const text = await r.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch { j = null; }
    if (!r.ok) {
      const msg = String((j && j.error && (j.error.message || j.error)) || `Spotify said ${r.status}`);
      if (r.status === 403 && /premium/i.test(msg)) this.st.premium = false;
      throw new Error(/premium/i.test(msg) ? 'Spotify allows this only with Premium' : msg);
    }
    return j;
  }

  async loadMe() {
    const me = await this.api('GET', '/me');
    const pic = me && (me.images || []).slice().sort((x, y) => (x.width || 0) - (y.width || 0))[0];
    this.st.user = me ? { name: me.display_name || me.id, avatar: pic ? kitImg(pic.url) : '' } : null;
    this.st.premium = me ? me.product === 'premium' : null;
  }

  // ------------------------------------------------------------ polling

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll().catch(() => {}), 4000);
    if (this.timer.unref) this.timer.unref();
    this.kick();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  kick() { setTimeout(() => this.poll().catch(() => {}), 50); }

  async poll() {
    if (!this.st.authenticated || this.polling || (this.backoff && this.now() < this.backoff)) return;
    this.polling = true;
    try {
      if (!this.st.user) await this.loadMe().catch(() => {});
      const pl = await this.api('GET', '/me/player?additional_types=episode');
      const item = pl && pl.item;
      this.st.device = pl && pl.device ? { id: pl.device.id, name: pl.device.name, type: pl.device.type, volume: pl.device.volume_percent } : null;
      this.st.track = item ? { id: item.id, uri: item.uri, title: item.name } : null;
      const key = item ? item.id : '';
      if (key !== this.lastTrack) {
        this.lastTrack = key;
        this.st.liked = null;
        if (item && item.type === 'track' && item.id) {
          const c = await this.api('GET', `/me/tracks/contains?ids=${encodeURIComponent(item.id)}`).catch(() => null);
          this.st.liked = Array.isArray(c) ? !!c[0] : null;
        }
        const q = await this.api('GET', '/me/player/queue').catch(() => null);
        this.st.queueAvailable = Array.isArray(q?.queue);
        this.st.queue = ((q && q.queue) || []).slice(0, 10).map((t) => ({
          title: t.name, artist: (t.artists || []).map((a) => a.name).join(', ') || (t.show && t.show.name) || '',
          art: kitImg(smallest((t.album && t.album.images) || t.images)), uri: t.uri,
        }));
      }
      if (this.now() - this.listsAt > 10 * 60 * 1000) {
        const lists = [];
        for (let offset = 0; offset < 500; offset += 50) {
          const page = await this.api('GET', `/me/playlists?limit=50&offset=${offset}`);
          lists.push(...(page?.items || []));
          if (!page?.next || !page.items?.length) break;
        }
        this.listsAt = this.now();
        this.st.playlists = lists.filter(Boolean).map((p) => ({
          title: p.name, sub: `${(p.tracks && p.tracks.total) || 0} songs`, art: kitImg(smallest(p.images, 120)), uri: p.uri,
        }));
      }
      this.st.error = '';
      this.emitState();
    } catch (e) {
      this.setError(e);
    } finally {
      this.polling = false;
    }
  }

  // ------------------------------------------------------------ actions

  async act(action, p = {}) {
    switch (action) {
      case 'spotify.state': return this.snapshot();
      case 'spotify.login': return this.login();
      case 'spotify.logout': return this.logout();
      case 'spotify.cancelLogin': return this.cancelLogin();
      case 'spotify.like': {
        const t = this.st.track;
        if (!t || !t.id) throw new Error('nothing to like right now');
        const on = p.on !== undefined ? !!p.on : !this.st.liked;
        await this.api(on ? 'PUT' : 'DELETE', `/me/tracks?ids=${encodeURIComponent(t.id)}`);
        this.st.liked = on;
        this.emitState();
        return on;
      }
      case 'spotify.playList': {
        const it = this.st.playlists[Number(p.index)];
        if (!it) throw new Error('no such playlist');
        await this.api('PUT', '/me/player/play', { context_uri: it.uri });
        this.lastTrack = '';
        this.kick();
        return true;
      }
      case 'spotify.playQueue': {
        // The Web API cannot jump into the queue, so skip forward to it.
        const n = Math.max(0, Math.min(9, Number(p.index) || 0)) + 1;
        for (let i = 0; i < n; i++) await this.api('POST', '/me/player/next');
        this.lastTrack = '';
        this.kick();
        return true;
      }
      case 'spotify.devices': {
        const d = await this.api('GET', '/me/player/devices');
        this.st.devices = ((d && d.devices) || []).map((x) => ({ id: x.id, name: x.name, type: x.type, active: !!x.is_active }));
        this.emitState();
        return this.st.devices;
      }
      case 'spotify.transfer': {
        if (!p.id) throw new Error('which device?');
        await this.api('PUT', '/me/player', { device_ids: [String(p.id)], play: true });
        this.kick();
        return true;
      }
      default: throw new Error(`unknown Spotify action ${action}`);
    }
  }

  // An image for the kit route, only from Spotify's own CDN.
  async image(u) {
    let url;
    try { url = new URL(u); } catch { return null; }
    if (url.protocol !== 'https:' || !IMG_HOST.test(url.hostname)) return null;
    const r = await this.fetch(url.toString());
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length <= 4 * 1024 * 1024 ? { buf, type: (r.headers && r.headers.get && r.headers.get('content-type')) || 'image/jpeg' } : null;
  }
}

module.exports = { SpotifyProvider, REDIRECT, PORT, kitImg };
