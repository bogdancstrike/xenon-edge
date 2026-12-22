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

const { Account } = require('./account');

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

class SpotifyProvider extends Account {
  constructor(opts) {
    super(opts, {
      name: 'Spotify', client: 'spotify', everyMs: 4000, config: { clientId: '' }, lost: /invalid_grant/,
      state: { premium: null, track: null, liked: null, queue: [], playlists: [], device: null, devices: [] },
    });
    this.noClient = 'this build has no Spotify app built in: add your own under "Use your own Spotify app"';
    this.lastTrack = '';
    this.listsAt = 0;
    this.st.configured = !!this.client().clientId;
    this.st.authenticated = !!(this.tok && this.tok.refresh);
  }

  // ------------------------------------------------------------ settings

  publicConfig() {
    return { clientId: this.cfg.clientId, builtIn: !!this.builtIn.clientId, ready: !!this.client().clientId, redirectUri: REDIRECT, scopes: SCOPES.split(' ') };
  }
  setConfig(c) {
    const id = String((c && c.clientId) || '').trim();
    if (id && !/^[0-9a-f]{32}$/i.test(id)) throw new Error('a Spotify client ID is 32 characters, digits and the letters a to f');
    if (id !== this.cfg.clientId) this.forget();
    this.cfg.clientId = id;
    this.saveCfg();
    this.st.configured = !!this.client().clientId;
    this.emitState();
    return this.publicConfig();
  }
  reset() {
    Object.assign(this.st, { authenticated: false, user: null, premium: null, track: null, liked: null, queue: [], playlists: [], device: null, devices: [], error: '' });
    this.lastTrack = '';
    this.listsAt = 0;
  }

  // ------------------------------------------------------------ sign-in

  async signIn() {
    const client_id = this.client().clientId;
    // Spotify matches the redirect exactly, port included, so it is fixed.
    const got = await this.browser({
      host: '127.0.0.1', port: PORT, pathname: '/callback', color: '#1db954',
      url: (q) => `${ACCOUNTS}/authorize?${new URLSearchParams({ client_id, response_type: 'code', scope: SCOPES, show_dialog: 'true', ...q })}`,
    });
    return got && this.tokensFrom(await this.form(`${ACCOUNTS}/api/token`, { grant_type: 'authorization_code', client_id, ...got }));
  }
  async renew(t) {
    return this.tokensFrom(await this.form(`${ACCOUNTS}/api/token`, { grant_type: 'refresh_token', refresh_token: t.refresh, client_id: this.client().clientId }));
  }
  tokensFrom(j) {
    return { access: j.access_token, ...(j.refresh_token ? { refresh: j.refresh_token } : {}), expires: this.expiresIn(j.expires_in) };
  }
  async welcome() { await this.loadMe().catch(() => {}); }

  // ------------------------------------------------------------ API

  async api(method, p, body, retried) {
    await this.fresh();
    const r = await this.request(API + p, {
      method, headers: { Authorization: `Bearer ${this.tok.access}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401 && !retried) { await this.fresh(true); return this.api(method, p, body, true); }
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

  async update() {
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
    const r = await this.send(url.toString());
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length <= 4 * 1024 * 1024 ? { buf, type: (r.headers && r.headers.get && r.headers.get('content-type')) || 'image/jpeg' } : null;
  }
}

module.exports = { SpotifyProvider, REDIRECT, PORT, kitImg };
