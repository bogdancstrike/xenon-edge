// EdgeLine: Slack, for the Slack plugin: status, presence, Do Not Disturb,
// mentions and unread direct messages.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Uses a user token (xoxp-…) from the user's own small Slack app, created
// from the manifest shown on the Plugins page. The token is kept encrypted
// with Electron safeStorage and never handed to the plugin page; the tile
// only sees the state below and asks for actions by name.
'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const API = 'https://slack.com/api/';

// The app manifest the user pastes at api.slack.com/apps ("From a manifest").
const APP_MANIFEST = {
  display_information: { name: 'Xenon-Edge', description: 'Your Slack status, mentions and messages on the Xenon Edge touch panel', background_color: '#1a1d21' },
  oauth_config: {
    scopes: {
      user: ['users.profile:read', 'users.profile:write', 'users:read', 'users:write', 'dnd:read', 'dnd:write',
        'search:read', 'im:read', 'mpim:read', 'channels:read', 'groups:read', 'team:read'],
    },
  },
  settings: { org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: false },
};

class SlackProvider extends EventEmitter {
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now }) {
    super();
    this.dir = dataDir;
    this.safe = safeStorage;
    this.log = log || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.openExternal = openExternal || (() => {});
    this.now = now || Date.now;
    this.token = '';
    this.me = null;              // { id, team, teamId, url, name }
    this.names = new Map();      // user id -> display name
    this.timer = null;
    this.slowAt = 0;
    this.st = { configured: false, authenticated: false, error: '', user: null, team: '',
      status: { emoji: '', text: '', expires: 0 }, presence: '', manualAway: false,
      dnd: { snoozed: false, until: 0, enabled: false }, mentions: [], dms: [], unread: 0 };
    this.load();
  }

  file(n) { return path.join(this.dir, n); }
  load() {
    try {
      const raw = fs.readFileSync(this.file('token.bin'));
      if (this.safe && this.safe.isEncryptionAvailable()) this.token = this.safe.decryptString(raw);
    } catch { /* none yet */ }
    this.st.configured = !!this.token;
  }
  saveToken() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (!this.token) { try { fs.unlinkSync(this.file('token.bin')); } catch { /* gone */ } return; }
    if (!this.safe || !this.safe.isEncryptionAvailable()) throw new Error('no keyring to keep the Slack token in');
    fs.writeFileSync(this.file('token.bin'), this.safe.encryptString(this.token), { mode: 0o600 });
  }

  publicConfig() { return { tokenSet: !!this.token, manifest: JSON.stringify(APP_MANIFEST, null, 2) }; }
  async setConfig(c) {
    const t = String((c && c.token) || '').trim();
    if (t && !/^xoxp-[\w-]{20,}$/.test(t)) throw new Error('paste the User OAuth Token: it starts with xoxp-');
    const before = this.token;
    this.token = t;
    try {
      if (t) await this.hello();
    } catch (e) {
      this.token = before;
      throw e;
    }
    this.saveToken();
    this.st.configured = !!t;
    if (!t) this.reset();
    this.emitState();
    if (t) this.kick();
    return this.publicConfig();
  }
  reset() {
    this.me = null;
    Object.assign(this.st, { authenticated: false, user: null, team: '', mentions: [], dms: [], unread: 0, presence: '', error: '' });
  }
  snapshot() { return JSON.parse(JSON.stringify(this.st)); }
  emitState() { this.emit('state', this.snapshot()); }

  // ------------------------------------------------------------ API

  async call(method, params = {}, post = false) {
    if (!this.token) throw new Error('Slack is not set up');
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

module.exports = { SlackProvider, APP_MANIFEST };
