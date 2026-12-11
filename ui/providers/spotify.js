// EdgeLine: the Spotify Web API, for the Spotify plugin's extras (like,
// queue, playlists, devices). Playback itself goes through MPRIS and needs
// none of this; this adds what MPRIS cannot do.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Authorization Code with PKCE against the user's own Spotify app (a client
// ID, no secret): a loopback redirect on 127.0.0.1 catches the code. The
// refresh token is kept encrypted with Electron safeStorage. Polls only while
// started (a tile follows the "spotify" topic).
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { EventEmitter } = require('events');

const PORT = 43821;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = [
  'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing',
  'user-library-read', 'user-library-modify', 'playlist-read-private', 'playlist-read-collaborative',
].join(' ');
const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
const IMG_HOST = /(^|\.)(scdn\.co|spotifycdn\.com)$/i;

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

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
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now }) {
    super();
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
    this.server = null;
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
    this.st.configured = !!this.cfg.clientId;
    this.st.authenticated = !!(this.tok && this.tok.refresh);
  }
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

  publicConfig() { return { clientId: this.cfg.clientId, redirectUri: REDIRECT, scopes: SCOPES.split(' ') }; }
  setConfig(c) {
    const id = String((c && c.clientId) || '').trim();
    if (id && !/^[0-9a-f]{32}$/i.test(id)) throw new Error('a Spotify client ID is 32 characters, digits and the letters a to f');
    if (id !== this.cfg.clientId) { this.tok = null; this.saveTok(); this.st.authenticated = false; }
    this.cfg.clientId = id;
    this.saveCfg();
    this.st.configured = !!id;
    this.emitState();
    return this.publicConfig();
  }
  snapshot() { return { ...this.st }; }
  emitState() { this.emit('state', this.snapshot()); }
  setError(e) { this.st.error = e ? String(e.message || e) : ''; this.emitState(); }

  // ------------------------------------------------------------ login (PKCE)

  async login() {
    if (!this.cfg.clientId) throw new Error('set your Spotify app\'s client ID first');
    this.closeServer();
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const url = `${ACCOUNTS}/authorize?${new URLSearchParams({
      client_id: this.cfg.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES,
      code_challenge_method: 'S256', code_challenge: challenge, state,
    })}`;
    let code;
    try {
      code = await new Promise((resolve, reject) => {
        let timeout = null;
        const done = (err, val) => { clearTimeout(timeout); this.closeServer(); if (err) reject(err); else resolve(val); };
        timeout = setTimeout(() => done(new Error('no answer from Spotify within 5 minutes')), 5 * 60 * 1000);
        this.server = http.createServer((req, res) => {
          const u = new URL(req.url, REDIRECT);
          if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
          const ok = u.searchParams.get('state') === state && !!u.searchParams.get('code');
          // No keep-alive: a later login must reach its own server, not this one.
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
          res.end('<!doctype html><meta charset="utf-8"><title>Xenon-Edge</title>' +
            '<body style="font:18px system-ui;background:#121212;color:#fff;display:grid;place-items:center;height:100vh;margin:0">' +
            `<div style="text-align:center"><div style="font-size:54px;color:${ok ? '#1db954' : '#f55'}">${ok ? '✓' : '✕'}</div>` +
            `<p>${ok ? 'Spotify is connected to Xenon-Edge. You can close this tab.' : 'Spotify did not connect. Try again from Xenon-Edge.'}</p></div>`);
          if (ok) done(null, u.searchParams.get('code'));
          else done(new Error(u.searchParams.get('error') || 'Spotify refused the request'));
        });
        this.server.on('error', (e) => done(e.code === 'EADDRINUSE' ? new Error(`port ${PORT} is busy; close what uses it and try again`) : e));
        this.server.listen(PORT, '127.0.0.1', () => this.openExternal(url));
        this.st.authorizing = true;
        this.emitState();
      });
    } finally {
      this.st.authorizing = false;
    }
    await this.token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: this.cfg.clientId, code_verifier: verifier });
    this.st.authenticated = true;
    this.st.error = '';
    this.listsAt = 0;
    await this.loadMe().catch(() => {});
    this.emitState();
    this.kick();
    return true;
  }
  closeServer() {
    if (!this.server) return;
    try { this.server.close(); if (this.server.closeAllConnections) this.server.closeAllConnections(); } catch { /* closed */ }
    this.server = null;
  }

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
      await this.token({ grant_type: 'refresh_token', refresh_token: this.tok.refresh, client_id: this.cfg.clientId });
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
    this.st.user = me ? { name: me.display_name || me.id } : null;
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
        this.st.queue = ((q && q.queue) || []).slice(0, 10).map((t) => ({
          title: t.name, artist: (t.artists || []).map((a) => a.name).join(', ') || (t.show && t.show.name) || '',
          art: kitImg(smallest((t.album && t.album.images) || t.images)), uri: t.uri,
        }));
      }
      if (this.now() - this.listsAt > 10 * 60 * 1000) {
        this.listsAt = this.now();
        const lists = await this.api('GET', '/me/playlists?limit=30').catch(() => null);
        this.st.playlists = ((lists && lists.items) || []).filter(Boolean).map((p) => ({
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
