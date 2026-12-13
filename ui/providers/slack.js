// EdgeLine: Slack, for the Slack plugin: status, presence, Do Not Disturb,
// mentions and unread direct messages.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sign in through the browser: Slack's OAuth v2 with PKCE for a user token
// (no client secret; providers/oauth.js), against the Slack app Xenon-Edge
// ships with (oauth-clients.json) or the user's own, made in one click from
// the manifest below. Tokens rotate: Slack hands out 12-hour access tokens and
// a refresh token, both kept encrypted with Electron safeStorage. A pasted
// User OAuth Token (xoxp-…) still works for workspaces that need it. Nothing
// here is handed to the plugin page; the tile sees the state below and asks
// for actions by name.
'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const oauth = require('./oauth');

const API = 'https://slack.com/api/';
const PORT = 43822;
const REDIRECT = `http://localhost:${PORT}/slack`;
const USER_SCOPES = ['users.profile:read', 'users.profile:write', 'users:read', 'users:write', 'dnd:read', 'dnd:write',
  'search:read', 'im:read', 'mpim:read', 'channels:read', 'groups:read', 'team:read'];

// The app manifest the user pastes at api.slack.com/apps ("From a manifest").
const APP_MANIFEST = {
  display_information: { name: 'Xenon-Edge', description: 'Your Slack status, mentions and messages on the Xenon Edge touch panel', background_color: '#1a1d21' },
  oauth_config: { redirect_urls: [REDIRECT], scopes: { user: USER_SCOPES }, pkce_enabled: true },
  settings: { org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: true },
};
// Slack's documented "create an app from this manifest" link.
const CREATE_URL = `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(APP_MANIFEST))}`;

class SlackProvider extends EventEmitter {
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now, builtIn }) {
    super();
    this.builtIn = builtIn || oauth.builtInClient('slack');
    this.cfg = { clientId: '' };
    this.tokens = new oauth.TokenFile(path.join(dataDir, 'token.bin'), safeStorage, 'Slack');
    this.dir = dataDir;
    this.safe = safeStorage;
    this.log = log || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.openExternal = openExternal || (() => {});
    this.now = now || Date.now;
    this.tok = null;             // { access, refresh, expires, kind: 'oauth' | 'pasted' }
    this.me = null;              // { id, team, teamId, url, name }
    this.names = new Map();      // user id -> display name
    this.timer = null;
    this.slowAt = 0;
    this.st = { configured: false, authenticated: false, authorizing: false, error: '', user: null, team: '',
      status: { emoji: '', text: '', expires: 0 }, presence: '', manualAway: false,
      dnd: { snoozed: false, until: 0, enabled: false }, mentions: [], dms: [], unread: 0 };
    this.load();
  }

  file(n) { return path.join(this.dir, n); }
  get token() { return (this.tok && this.tok.access) || ''; }
  set token(v) { this.tok = v ? { access: String(v), kind: 'pasted' } : null; }
  load() {
    try { this.cfg = { clientId: '', ...JSON.parse(fs.readFileSync(this.file('config.json'), 'utf8')) }; } catch { /* first run */ }
    // Before sign-in came, the file held a bare pasted xoxp- token.
    let raw = '';
    try {
      const buf = fs.readFileSync(this.file('token.bin'));
      if (this.safe && this.safe.isEncryptionAvailable()) raw = this.safe.decryptString(buf);
    } catch { /* none yet */ }
    if (/^xoxp-/.test(raw)) this.tok = { access: raw, kind: 'pasted' };
    else this.tok = this.tokens.read();
    this.st.configured = !!this.token;
  }
  saveToken() { this.tokens.write(this.tok); }
  saveCfg() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file('config.json'), JSON.stringify(this.cfg, null, 2), { mode: 0o600 });
  }
  clientId() { return this.cfg.clientId || this.builtIn.clientId; }

  publicConfig() {
    return {
      tokenSet: !!this.token, kind: this.tok ? this.tok.kind : '', clientId: this.cfg.clientId, builtIn: !!this.builtIn.clientId,
      ready: !!this.clientId(), redirectUri: REDIRECT, createUrl: CREATE_URL, manifest: JSON.stringify(APP_MANIFEST, null, 2),
    };
  }
  async setConfig(c) {
    c = c || {};
    if ('clientId' in c) {
      const id = String(c.clientId || '').trim();
      if (id && !/^\d{6,}\.\d{6,}$/.test(id)) throw new Error('a Slack Client ID looks like 1234567890.1234567890 (Basic Information › App Credentials)');
      this.cfg.clientId = id;
      this.saveCfg();
      return this.publicConfig();
    }
    const t = String(c.token || '').trim();
    if (t && !/^xoxp-[\w-]{20,}$/.test(t)) throw new Error('paste the User OAuth Token: it starts with xoxp-');
    const before = this.tok;
    this.tok = t ? { access: t, kind: 'pasted' } : null;
    try {
      if (t) await this.hello();
    } catch (e) {
      this.tok = before;
      throw e;
    }
    this.saveToken();
    this.st.configured = !!t;
    if (!t) this.reset();
    this.emitState();
    if (t) this.kick();
    return this.publicConfig();
  }

  // ------------------------------------------------------------ sign-in

  async login() {
    const clientId = this.clientId();
    if (!clientId) throw new Error('this build has no Slack app built in: create one with "Create the Slack app" and paste its Client ID');
    if (this.pending) this.pending.cancel();
    const { verifier, challenge } = oauth.pkce();
    const state = oauth.newState();
    this.pending = oauth.loopback({
      host: 'localhost', port: PORT, pathname: '/slack', state, openExternal: this.openExternal,
      brand: { name: 'Slack', color: '#e01e5a' },
      authUrl: (redirectUri) => `https://slack.com/oauth/v2/authorize?${new URLSearchParams({
        client_id: clientId, user_scope: USER_SCOPES.join(','), redirect_uri: redirectUri, state,
        code_challenge: challenge, code_challenge_method: 'S256',
      })}`,
    });
    this.st.authorizing = true;
    this.st.error = '';
    this.emitState();
    let got;
    try { got = await this.pending.promise; } finally { this.pending = null; this.st.authorizing = false; this.emitState(); }
    const j = await oauth.postForm(this.fetch, `${API}oauth.v2.access`,
      { client_id: clientId, code: got.code, redirect_uri: got.redirectUri, code_verifier: verifier }, 'Slack');
    const u = j.authed_user || {};
    if (!u.access_token) throw new Error('Slack did not hand out a user token');
    this.tok = { access: u.access_token, refresh: u.refresh_token || '', expires: u.expires_in ? this.now() + u.expires_in * 1000 - 120000 : 0, kind: 'oauth' };
    this.saveToken();
    this.st.configured = true;
    this.me = null;
    await this.hello();
    this.st.error = '';
    this.emitState();
    this.kick();
    return true;
  }
  cancelLogin() { if (this.pending) this.pending.cancel(); this.pending = null; this.st.authorizing = false; this.emitState(); return true; }

  async logout() {
    // Tell Slack too, so the token stops working everywhere (best effort).
    if (this.tok && this.tok.kind === 'oauth') await this.call('auth.revoke', {}, true).catch(() => {});
    this.tok = null;
    this.saveToken();
    this.st.configured = false;
    this.reset();
    this.emitState();
    return true;
  }

  // Rotating tokens last 12 hours; the refresh token (single use) gets a new pair.
  async freshen(force) {
    const t = this.tok;
    if (!t || t.kind !== 'oauth' || !t.refresh || (!force && (!t.expires || this.now() < t.expires))) return;
    const j = await oauth.postForm(this.fetch, `${API}oauth.v2.access`,
      { client_id: this.clientId(), grant_type: 'refresh_token', refresh_token: t.refresh }, 'Slack').catch((e) => {
      if (/invalid_refresh_token|invalid_grant|token_expired|revoked/i.test(String(e.code))) {
        this.tok = null; this.saveToken(); this.reset(); this.st.configured = false;
        throw new Error('the Slack sign-in ran out: sign in again');
      }
      throw e;
    });
    const a = j.authed_user && j.authed_user.access_token ? j.authed_user : j;
    this.tok = { access: a.access_token, refresh: a.refresh_token || t.refresh, expires: a.expires_in ? this.now() + a.expires_in * 1000 - 120000 : 0, kind: 'oauth' };
    this.saveToken();
  }
  reset() {
    this.me = null;
    Object.assign(this.st, { authenticated: false, user: null, team: '', mentions: [], dms: [], unread: 0, presence: '', error: '' });
  }
  snapshot() { return JSON.parse(JSON.stringify(this.st)); }
  emitState() { this.emit('state', this.snapshot()); }

  // ------------------------------------------------------------ API

  async call(method, params = {}, post = false, retried = false) {
    if (!this.token) throw new Error('Slack is not set up');
    if (method !== 'auth.revoke') await this.freshen();
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) qs.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    const r = await this.fetch(API + method + (post ? '' : `?${qs}`), {
      method: post ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${this.token}`, ...(post ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' } : {}) },
      body: post ? qs.toString() : undefined,
    });
    if (r.status === 429) {
      this.slowAt = this.now() + (Number(r.headers && r.headers.get ? r.headers.get('retry-after') : 0) || 30) * 1000;
      throw new Error('Slack asked to slow down');
    }
    const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (!j.ok && j.error === 'token_expired' && !retried && this.tok && this.tok.refresh) {
      await this.freshen(true);
      return this.call(method, params, post, true);
    }
    if (!j.ok) {
      const e = new Error({
        invalid_auth: 'Slack refused the token (it was revoked or mistyped)', not_authed: 'Slack refused the token',
        token_revoked: 'the Slack token was revoked', missing_scope: `the Slack app lacks a permission (${j.needed || 'see the manifest'})`,
        account_inactive: 'the Slack account is inactive',
      }[j.error] || `Slack: ${j.error}`);
      e.code = j.error;
      throw e;
    }
    return j;
  }

  async hello() {
    const a = await this.call('auth.test');
    this.me = { id: a.user_id, name: a.user, team: a.team, teamId: a.team_id, url: a.url };
    this.st.authenticated = true;
    this.st.user = { name: a.user };
    this.st.team = a.team;
  }

  async name(id) {
    if (!id) return '';
    if (this.names.has(id)) return this.names.get(id);
    try {
      const u = await this.call('users.info', { user: id });
      const n = (u.user.profile && (u.user.profile.display_name || u.user.profile.real_name)) || u.user.real_name || u.user.name || id;
      this.names.set(id, n);
      return n;
    } catch { return id; }
  }

  // ------------------------------------------------------------ polling

  start() {
    if (this.timer || !this.token) return;
    this.timer = setInterval(() => this.poll().catch(() => {}), 30000);
    if (this.timer.unref) this.timer.unref();
    this.kick();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  kick() { setTimeout(() => this.poll().catch(() => {}), 50); }

  async poll(full) {
    if (!this.token || this.polling || this.now() < this.slowAt) return;
    this.polling = true;
    try {
      if (!this.me) await this.hello();
      const [prof, pres, dnd] = await Promise.all([
        this.call('users.profile.get').catch(() => null),
        this.call('users.getPresence').catch(() => null),
        this.call('dnd.info').catch(() => null),
      ]);
      if (prof) this.st.status = { emoji: prof.profile.status_emoji || '', text: prof.profile.status_text || '', expires: (prof.profile.status_expiration || 0) * 1000 };
      if (pres) { this.st.presence = pres.presence; this.st.manualAway = !!pres.manual_away; }
      if (dnd) this.st.dnd = { enabled: !!dnd.dnd_enabled, snoozed: !!dnd.snooze_enabled, until: (dnd.snooze_endtime || 0) * 1000 };
      // Mentions and DMs cost more calls: every other round, or when asked.
      this.round = (this.round || 0) + 1;
      if (full || this.round % 2 === 1) {
        const s = await this.call('search.messages', { query: `<@${this.me.id}>`, sort: 'timestamp', sort_dir: 'desc', count: 10 }).catch(() => null);
        if (s && s.messages) {
          this.st.mentions = (s.messages.matches || []).slice(0, 10).map((m) => ({
            who: m.username || (m.user && this.names.get(m.user)) || 'someone',
            where: m.channel ? (m.channel.is_im ? 'Direct message' : `#${m.channel.name}`) : '',
            text: this.plain(m.text || ''), ts: Math.round(Number(m.ts) * 1000), channel: m.channel && m.channel.id,
            link: m.permalink || '',
          }));
        }
        await this.pollDms();
        this.st.messagesAt = Date.now();
      }
      this.st.error = '';
      this.emitState();
    } catch (e) {
      if (['invalid_auth', 'token_revoked', 'account_inactive', 'not_authed'].includes(e.code)) { this.st.authenticated = false; this.me = null; }
      this.st.error = String(e.message || e);
      this.emitState();
    } finally {
      this.polling = false;
    }
  }

  async pollDms() {
    const list = await this.call('conversations.list', { types: 'im,mpim', exclude_archived: true, limit: 100 }).catch(() => null);
    if (!list) return;
    const convs = (list.channels || []).filter((c) => !c.is_user_deleted).slice(0, 25);
    const out = [];
    for (const c of convs) {
      const info = await this.call('conversations.info', { channel: c.id }).catch(() => null);
      const ch = info && info.channel;
      const n = ch && typeof ch.unread_count_display === 'number' ? ch.unread_count_display : 0;
      if (n > 0) out.push({ id: c.id, who: c.is_im ? await this.name(c.user) : (ch.purpose && ch.purpose.value) || ch.name || 'Group', count: n });
    }
    out.sort((a, b) => b.count - a.count);
    this.st.dms = out.slice(0, 12);
    this.st.unread = out.reduce((s, d) => s + d.count, 0);
  }

  // Slack markup to plain text: <@U123> to @name, <#C1|general> to #general, links to their label.
  plain(t) {
    return String(t)
      .replace(/<@([A-Z0-9]+)(\|([^>]+))?>/g, (_m, id, _x, label) => `@${label || this.names.get(id) || 'someone'}`)
      .replace(/<#[A-Z0-9]+\|([^>]+)>/g, '#$1')
      .replace(/<!(here|channel|everyone)>/g, '@$1')
      .replace(/<([^|>]+)\|([^>]+)>/g, '$2')
      .replace(/<(https?:[^>]+)>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim().slice(0, 240);
  }

  // ------------------------------------------------------------ actions

  async act(action, p = {}) {
    switch (action) {
      case 'slack.state': return this.snapshot();
      case 'slack.login': return this.login();
      case 'slack.logout': return this.logout();
      case 'slack.cancelLogin': return this.cancelLogin();
      case 'slack.refresh': await this.poll(true); return true;
      case 'slack.status': {
        const minutes = Math.max(0, Math.min(7 * 24 * 60, Number(p.minutes) || 0));
        const profile = {
          status_text: String(p.text || '').slice(0, 100),
          status_emoji: /^:[\w+-]+:$/.test(String(p.emoji || '')) ? p.emoji : '',
          status_expiration: minutes ? Math.round(this.now() / 1000) + minutes * 60 : 0,
        };
        await this.call('users.profile.set', { profile }, true);
        this.st.status = { emoji: profile.status_emoji, text: profile.status_text, expires: profile.status_expiration * 1000 };
        this.emitState();
        return true;
      }
      case 'slack.presence': {
        await this.call('users.setPresence', { presence: p.away ? 'away' : 'auto' }, true);
        this.st.manualAway = !!p.away;
        this.st.presence = p.away ? 'away' : 'active';
        this.emitState();
        return true;
      }
      case 'slack.snooze': {
        const minutes = Math.max(1, Math.min(24 * 60, Number(p.minutes) || 60));
        const r = await this.call('dnd.setSnooze', { num_minutes: minutes }, true);
        this.st.dnd = { ...this.st.dnd, snoozed: true, until: (r.snooze_endtime || 0) * 1000 };
        this.emitState();
        return true;
      }
      case 'slack.endSnooze': {
        await this.call('dnd.endSnooze', {}, true).catch((e) => { if (e.code !== 'snooze_not_active') throw e; });
        this.st.dnd = { ...this.st.dnd, snoozed: false, until: 0 };
        this.emitState();
        return true;
      }
      case 'slack.open': {
        // A deep link built here from ids Slack gave us; nothing from the page.
        let url = '';
        if (p.kind === 'mention') { const m = this.st.mentions[Number(p.index)]; if (m && m.channel) url = `slack://channel?team=${this.me.teamId}&id=${m.channel}`; }
        else if (p.kind === 'dm') { const d = this.st.dms[Number(p.index)]; if (d) url = `slack://channel?team=${this.me.teamId}&id=${d.id}`; }
        else if (this.me) url = `slack://open?team=${this.me.teamId}`;
        if (!/^slack:\/\/(channel|open)\?team=T[A-Z0-9]+(&id=[A-Z0-9]+)?$/.test(url)) throw new Error('nothing to open');
        this.openExternal(url);
        return true;
      }
      default: throw new Error(`unknown Slack action ${action}`);
    }
  }
}

module.exports = { SlackProvider, APP_MANIFEST, CREATE_URL, REDIRECT, PORT };
