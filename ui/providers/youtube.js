// EdgeLine: your YouTube account, for the YouTube Music plugin: like and
// dislike what is playing and open your playlists, from a browser tab as well
// as the desktop app. Playback itself goes through MPRIS and needs none of this.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sign in with Google through the browser (providers/oauth.js): a desktop
// OAuth client (Google treats its "secret" as public), PKCE, and a loopback
// redirect on 127.0.0.1 with any free port. Scope: youtube (rate videos, read
// your playlists). The refresh token is kept encrypted with Electron
// safeStorage. YouTube Music songs are YouTube videos, so the YouTube Data API
// rates them; the video is the one in the player's address when it says, else
// a single search for "artist title" (cached).
'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const oauth = require('./oauth');

const SCOPE = 'https://www.googleapis.com/auth/youtube';
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/youtube/v3';
const IMG_HOST = /(^|\.)(ytimg\.com|ggpht\.com|googleusercontent\.com)$/i;

// The video id in a YouTube or YouTube Music address, if there is one.
function videoIdFrom(url) {
  try {
    const u = new URL(String(url || ''));
    if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) return '';
    const id = u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : u.searchParams.get('v');
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch { return ''; }
}
const img = (thumbs) => {
  const t = thumbs && (thumbs.medium || thumbs.default || thumbs.high);
  try { return t && IMG_HOST.test(new URL(t.url).hostname) ? t.url : ''; } catch { return ''; }
};

class YouTubeProvider extends EventEmitter {
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now, builtIn }) {
    super();
    this.dir = dataDir;
    this.log = log || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.openExternal = openExternal || (() => {});
    this.now = now || Date.now;
    this.builtIn = builtIn || oauth.builtInClient('google');
    this.cfg = { clientId: '', clientSecret: '' };
    this.tokens = new oauth.TokenFile(path.join(dataDir, 'token.bin'), safeStorage, 'Google');
    this.tok = null;                 // { access, refresh, expires }
    this.ids = new Map();            // "artist|title" -> video id ('' = not found)
    this.ratings = new Map();        // video id -> like | dislike | none
    this.st = { configured: false, authenticated: false, authorizing: false, error: '', user: null, playlists: [], track: null };
    this.timer = null;
    this.listsAt = 0;
    this.load();
  }

  // ------------------------------------------------------------ storage

  file(n) { return path.join(this.dir, n); }
  load() {
    try { this.cfg = { clientId: '', clientSecret: '', ...JSON.parse(fs.readFileSync(this.file('config.json'), 'utf8')) }; } catch { /* first run */ }
    this.tok = this.tokens.read();
    this.st.configured = !!this.client().clientId;
    this.st.authenticated = !!(this.tok && this.tok.refresh);
  }
  saveCfg() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file('config.json'), JSON.stringify(this.cfg, null, 2), { mode: 0o600 });
  }
  // The user's own Google client wins over the one Xenon-Edge ships with.
  client() { return this.cfg.clientId ? { clientId: this.cfg.clientId, clientSecret: this.cfg.clientSecret } : this.builtIn; }

  publicConfig() {
    return { clientId: this.cfg.clientId, secretSet: !!this.cfg.clientSecret, builtIn: !!this.builtIn.clientId, ready: !!this.client().clientId, scope: SCOPE };
  }
  setConfig(c) {
    const id = String((c && c.clientId) || '').trim();
    if (id && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('a Google client ID ends in .apps.googleusercontent.com');
    const secret = c && typeof c.clientSecret === 'string' ? c.clientSecret.trim() : this.cfg.clientSecret;
    if (id !== this.cfg.clientId) { this.tok = null; this.tokens.write(null); this.reset(); }
    this.cfg = { clientId: id, clientSecret: id ? secret : '' };
    this.saveCfg();
    this.st.configured = !!this.client().clientId;
    this.emitState();
    return this.publicConfig();
  }
  reset() { Object.assign(this.st, { authenticated: false, user: null, playlists: [], track: null, error: '' }); this.ids.clear(); this.ratings.clear(); }
  snapshot() { return JSON.parse(JSON.stringify(this.st)); }
  emitState() { this.emit('state', this.snapshot()); }

  // ------------------------------------------------------------ sign-in

  async login() {
    const { clientId, clientSecret } = this.client();
    if (!clientId) throw new Error('this build has no Google app built in: add your own under "Use your own Google app"');
    if (this.pending) this.pending.cancel();
    const { verifier, challenge } = oauth.pkce();
    const state = oauth.newState();
    this.pending = oauth.loopback({
      host: '127.0.0.1', port: 0, pathname: '/google', state, openExternal: this.openExternal,
      brand: { name: 'YouTube', color: '#ff0033' },
      authUrl: (redirectUri) => `${AUTH}?${new URLSearchParams({
        client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
        code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent select_account',
      })}`,
    });
    this.st.authorizing = true;
    this.st.error = '';
    this.emitState();
    let got;
    try { got = await this.pending.promise; } finally { this.pending = null; this.st.authorizing = false; this.emitState(); }
    const j = await oauth.postForm(this.fetch, TOKEN, {
      grant_type: 'authorization_code', code: got.code, redirect_uri: got.redirectUri, client_id: clientId, client_secret: clientSecret, code_verifier: verifier,
    }, 'Google');
    if (!j.refresh_token) throw new Error('Google did not hand out a lasting sign-in; try again');
    this.tok = { access: j.access_token, refresh: j.refresh_token, expires: this.now() + (j.expires_in || 3600) * 1000 - 60000 };
    this.tokens.write(this.tok);
    this.st.authenticated = true;
    this.listsAt = 0;
    await this.loadMe().catch((e) => { this.st.error = e.message; });
    this.emitState();
    this.kick();
    return true;
  }
  cancelLogin() { if (this.pending) this.pending.cancel(); this.pending = null; this.st.authorizing = false; this.emitState(); return true; }

  async logout() {
    const t = this.tok;
    this.tok = null;
    this.tokens.write(null);
    this.reset();
    this.emitState();
    // Tell Google too, so the grant disappears from the account (best effort).
    if (t && t.refresh) await this.fetch(`${REVOKE}?${new URLSearchParams({ token: t.refresh })}`, { method: 'POST' }).catch(() => {});
    return true;
  }

  async freshen() {
    if (!this.tok || !this.tok.refresh) throw new Error('YouTube is not connected');
    if (this.tok.access && this.now() < this.tok.expires) return;
    const { clientId, clientSecret } = this.client();
    const j = await oauth.postForm(this.fetch, TOKEN, { grant_type: 'refresh_token', refresh_token: this.tok.refresh, client_id: clientId, client_secret: clientSecret }, 'Google')
      .catch((e) => {
        if (e.code === 'invalid_grant') { this.tok = null; this.tokens.write(null); this.reset(); throw new Error('the Google sign-in ran out or was removed: sign in again'); }
        throw e;
      });
    this.tok = { ...this.tok, access: j.access_token, expires: this.now() + (j.expires_in || 3600) * 1000 - 60000 };
    this.tokens.write(this.tok);
  }

  // ------------------------------------------------------------ API

  async api(method, p, query = {}, retried = false) {
    await this.freshen();
    const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== ''));
    const r = await this.fetch(`${API}${p}?${qs}`, { method, headers: { Authorization: `Bearer ${this.tok.access}` } });
    if (r.status === 401 && !retried) { this.tok.access = ''; return this.api(method, p, query, true); }
    if (r.status === 204) return null;
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const reason = j && j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason;
      if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new Error('YouTube\'s daily allowance for this app is used up; it resets at midnight Pacific time');
      if (reason === 'youtubeSignupRequired') throw new Error('this Google account has no YouTube channel yet');
      throw new Error((j && j.error && j.error.message) || `YouTube said ${r.status}`);
    }
    return j;
  }

  async loadMe() {
    const j = await this.api('GET', '/channels', { part: 'snippet', mine: 'true' });
    const ch = j && j.items && j.items[0];
    this.st.user = ch ? { name: ch.snippet.title, avatar: img(ch.snippet.thumbnails) } : { name: 'Google account' };
  }

  async loadLists() {
    const lists = [];
    let pageToken;
    const visited = new Set();
    do {
      const params = { part: 'snippet,contentDetails', mine: 'true', maxResults: 50 };
      if (pageToken) params.pageToken = pageToken;
      const j = await this.api('GET', '/playlists', params);
      lists.push(...(j.items || []));
      visited.add(pageToken);
      pageToken = j.nextPageToken;
    } while (pageToken && !visited.has(pageToken) && visited.size < 10);
    this.st.playlists = lists.map((p) => ({
      id: p.id, title: p.snippet.title, sub: `${(p.contentDetails && p.contentDetails.itemCount) || 0} songs`, art: img(p.snippet.thumbnails),
    }));
  }

  // The video for what is playing: from its address, else one search (cached).
  async videoFor(track) {
    const fromUrl = videoIdFrom(track && track.url);
    if (fromUrl) return fromUrl;
    const title = String((track && track.title) || '').trim();
    if (!title) return '';
    const key = `${String(track.artist || '').trim().toLowerCase()}|${title.toLowerCase()}`;
    if (this.ids.has(key)) return this.ids.get(key);
    const j = await this.api('GET', '/search', { part: 'id', type: 'video', maxResults: 1, videoCategoryId: '10', q: `${track.artist || ''} ${title}`.trim() });
    const id = (j && j.items && j.items[0] && j.items[0].id && j.items[0].id.videoId) || '';
    if (this.ids.size > 200) this.ids.clear();
    this.ids.set(key, id);
    return id;
  }

  async rating(id) {
    if (this.ratings.has(id)) return this.ratings.get(id);
    const j = await this.api('GET', '/videos/getRating', { id });
    const r = (j && j.items && j.items[0] && j.items[0].rating) || 'none';
    this.ratings.set(id, r);
    return r;
  }

  // ------------------------------------------------------------ polling

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll().catch(() => {}), 60000);
    if (this.timer.unref) this.timer.unref();
    this.kick();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  kick() { setTimeout(() => this.poll().catch(() => {}), 50); }

  async poll() {
    if (!this.st.authenticated || this.polling) return;
    this.polling = true;
    try {
      if (!this.st.user) await this.loadMe();
      if (this.now() - this.listsAt > 10 * 60 * 1000) { await this.loadLists(); this.listsAt = this.now(); }
      this.st.error = '';
    } catch (e) {
      this.st.error = String(e.message || e);
    } finally {
      this.polling = false;
      this.emitState();
    }
  }

  // ------------------------------------------------------------ actions

  async act(action, p = {}) {
    switch (action) {
      case 'youtube.state': return this.snapshot();
      case 'youtube.login': return this.login();
      case 'youtube.logout': return this.logout();
      case 'youtube.cancelLogin': return this.cancelLogin();
      case 'youtube.track': {
        // The tile says what is playing; the answer is its rating.
        if (!this.st.authenticated) return { rating: null };
        const track = { title: String(p.title || '').slice(0, 200), artist: String(p.artist || '').slice(0, 200), url: String(p.url || '').slice(0, 500) };
        const id = await this.videoFor(track);
        const rating = id ? await this.rating(id) : null;
        const searched = !videoIdFrom(track.url);
        this.st.track = { title: track.title, id, rating, searched };
        this.emitState();
        return { rating, id, searched };
      }
      case 'youtube.rate': {
        const t = this.st.track;
        if (!t || !t.id) throw new Error('could not find this song on YouTube');
        if (p.id !== t.id) throw Error('The playing track changed. Try again.');
        if (t.searched && !p.confirmed) throw Error('Confirm the search match first.');
        if (!['like', 'dislike', 'none'].includes(p.rating)) throw Error('Unknown rating');
        const rating = p.rating;
        await this.api('POST', '/videos/rate', { id: t.id, rating });
        this.ratings.set(t.id, rating);
        if (this.st.track === t) this.st.track = { ...t, rating };
        this.emitState();
        return rating;
      }
      case 'youtube.openList': {
        const it = this.st.playlists[Number(p.index)];
        if (!it || !/^[\w-]+$/.test(it.id)) throw new Error('no such playlist');
        this.openExternal(`https://music.youtube.com/playlist?list=${it.id}`);
        return true;
      }
      default: throw new Error(`unknown YouTube action ${action}`);
    }
  }
}

module.exports = { YouTubeProvider, videoIdFrom, SCOPE };
