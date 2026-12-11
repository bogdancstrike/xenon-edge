// EdgeLine: the Discord provider (local RPC over the client's IPC socket).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Ported from the owner's Windows companion (plugins/icue-widgets/discord):
// the same RPC model, on Linux sockets ($XDG_RUNTIME_DIR/discord-ipc-N, and
// the snap and flatpak paths). Runs in the Electron main process; plugins see
// its state as the "discord" topic and drive it with discord.* actions.
//
// Credentials: the user's own Discord application (client id + secret), the
// secret and the OAuth token kept encrypted with safeStorage. Nothing here
// uses a user token or self-bot methods; what RPC does not offer is reported
// as unavailable.
'use strict';

const crypto = require('crypto');
const EventEmitter = require('events');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const SCOPES = ['rpc', 'identify', 'rpc.voice.read', 'rpc.voice.write', 'rpc.notifications.read', 'guilds', 'messages.read'];
const MAX_NOTIFICATIONS = 40;
const MAX_MESSAGES = 100;
const DEFAULT_REDIRECT = 'http://localhost:47850/api/discord/callback';

function socketCandidates() {
  const run = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid ? process.getuid() : 1000}`;
  const dirs = [run, path.join(run, 'snap.discord'), path.join(run, 'snap.discord-canary'),
    path.join(run, 'app', 'com.discordapp.Discord'), path.join(run, 'app', 'com.discordapp.DiscordCanary'),
    path.join(run, '.flatpak', 'com.discordapp.Discord', 'xdg-run'), process.env.TMPDIR || '/tmp'];
  const out = [];
  for (const d of dirs) for (let i = 0; i < 10; i++) out.push(path.join(d, `discord-ipc-${i}`));
  return out;
}

const displayName = (u, nick) => nick || (u && (u.global_name || u.username)) || 'Unknown';

// Avatars and icons go through EdgeLine's kit host (cached on disk), so plugin
// pages need no network.
function avatarUrl(u) {
  if (!u || !u.id) return '';
  if (u.avatar && /^[a-zA-Z0-9_]+$/.test(u.avatar)) return `edgeline-plugin://kit/discord/avatars/${u.id}/${u.avatar}`;
  let idx = 0;
  try { idx = Number((BigInt(u.id) >> 22n) % 6n); } catch { idx = 0; }
  return `edgeline-plugin://kit/discord/embed/${idx}/default`;
}
function guildIcon(g) {
  const m = g && g.icon_url && /icons\/(\d+)\/([a-zA-Z0-9_]+)/.exec(g.icon_url);
  return m ? `edgeline-plugin://kit/discord/icons/${m[1]}/${m[2]}` : '';
}

class DiscordProvider extends EventEmitter {
  constructor({ dataDir, safeStorage, log = () => {} }) {
    super();
    this.dataDir = dataDir;
    this.safe = safeStorage;
    this.log = log;
    fs.mkdirSync(path.join(dataDir, 'cache'), { recursive: true });
    this.sock = null;
    this.buf = Buffer.alloc(0);
    this.pending = new Map();
    this.voiceSub = null;
    this.textSub = null;
    this.speaking = new Set();
    this.stopped = true;
    this.timer = null;
    this.reconnectTimer = null;
    this.reset();
  }

  reset() {
    this.state = {
      running: false, authenticated: false, authorizing: false, error: '', socket: '',
      user: null, scopes: [], guilds: [],
      voice: { channel: null, members: [], settings: null, connection: null, joinedAt: 0, locked: false },
      notifications: { unread: 0, items: [] },
      text: { channel: null, messages: [], available: false, reason: '' },
      friends: { available: false, reason: 'Discord only lets approved apps read your friends list (relationships.read), so EdgeLine does not show it.' },
      unavailable: ['camera', 'screen share', 'soundboard', 'sending messages'],
    };
    this.speaking.clear();
  }

  // ------------------------------------------------------------ config

  configFile() { return path.join(this.dataDir, 'config.json'); }
  config() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.configFile(), 'utf8')); } catch { c = {}; }
    return { clientId: c.clientId || '', redirectUri: c.redirectUri || DEFAULT_REDIRECT, secretEnc: c.secretEnc || '' };
  }
  publicConfig() {
    const c = this.config();
    return { clientId: c.clientId, redirectUri: c.redirectUri, secretSet: !!c.secretEnc, keyring: this.safe.isEncryptionAvailable() };
  }
  setConfig({ clientId, clientSecret, redirectUri }) {
    const c = this.config();
    if (clientId !== undefined) {
      if (clientId && !/^\d{15,22}$/.test(String(clientId))) throw new Error('the client ID is a long number from the Developer Portal');
      c.clientId = String(clientId);
    }
    if (redirectUri !== undefined) c.redirectUri = String(redirectUri || DEFAULT_REDIRECT);
    if (clientSecret) {
      if (!this.safe.isEncryptionAvailable()) throw new Error('the keyring is locked, so the secret cannot be stored safely');
      c.secretEnc = this.safe.encryptString(String(clientSecret).trim()).toString('base64');
    }
    fs.writeFileSync(this.configFile(), JSON.stringify(c, null, 2), { mode: 0o600 });
    const restart = this.sock && clientId !== undefined;
    if (restart) { this.sock.destroy(); }
    return this.publicConfig();
  }
  secret() {
    const c = this.config();
    if (!c.secretEnc) return '';
    try { return this.safe.decryptString(Buffer.from(c.secretEnc, 'base64')); } catch { return ''; }
  }
  tokenFile() { return path.join(this.dataDir, 'token.bin'); }
  loadToken() {
    try { return JSON.parse(this.safe.decryptString(fs.readFileSync(this.tokenFile()))); } catch { return null; }
  }
  saveToken(t) { fs.writeFileSync(this.tokenFile(), this.safe.encryptString(JSON.stringify(t)), { mode: 0o600 }); }
  clearToken() { fs.rmSync(this.tokenFile(), { force: true }); }

  // ------------------------------------------------------------ snapshot

  snapshot() {
    const s = this.state;
    return {
      ...s,
      configured: !!(this.config().clientId && this.config().secretEnc),
      voice: { ...s.voice, members: s.voice.members.map((m) => ({ ...m, speaking: this.speaking.has(m.id) })) },
      speaking: [...this.speaking],
      at: Date.now(),
    };
  }
  changed() {
    if (this.timer) return;
    // 40 ms batches keep speaking rings well inside the 300 ms budget.
    this.timer = setTimeout(() => { this.timer = null; this.emit('state', this.snapshot()); }, 40);
  }

  // ------------------------------------------------------------ transport

  write(op, payload) {
    if (!this.sock) throw new Error('Discord is not connected');
    const json = Buffer.from(JSON.stringify(payload), 'utf8');
    const head = Buffer.alloc(8);
    head.writeInt32LE(op, 0);
    head.writeInt32LE(json.length, 4);
    this.sock.write(Buffer.concat([head, json]));
  }

  command(cmd, args = {}, { evt, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.sock || !this.state.running) { reject(new Error('Discord is not running')); return; }
      const nonce = crypto.randomUUID();
      const timer = setTimeout(() => { this.pending.delete(nonce); reject(new Error(`${cmd} timed out`)); }, timeout);
      this.pending.set(nonce, { resolve, reject, timer });
      const payload = { cmd, args, nonce };
      if (evt) payload.evt = evt;
      try { this.write(OP.FRAME, payload); } catch (e) { clearTimeout(timer); this.pending.delete(nonce); reject(e); }
    });
  }
  subscribe(evt, args = {}) { return this.command('SUBSCRIBE', args, { evt }).catch((e) => this.log(`subscribe ${evt}: ${e.message}`)); }
  unsubscribe(evt, args = {}) { return this.command('UNSUBSCRIBE', args, { evt }).catch(() => {}); }

  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 8) {
      const op = this.buf.readInt32LE(0);
      const len = this.buf.readInt32LE(4);
      if (len < 0 || len > 16 * 1024 * 1024) { this.sock.destroy(); return; }
      if (this.buf.length < 8 + len) break;
      let msg = null;
      try { msg = JSON.parse(this.buf.subarray(8, 8 + len).toString('utf8')); } catch { msg = null; }
      this.buf = this.buf.subarray(8 + len);
      if (!msg) continue;
      if (op === OP.PING) { try { this.write(OP.PONG, msg); } catch { /* closed */ } continue; }
      if (op === OP.CLOSE) {
        this.state.error = msg.message || 'Discord closed the connection';
        this.log(`Discord closed RPC: ${this.state.error}`);
        if (this.sock) this.sock.destroy();
        continue;
      }
      if (op === OP.FRAME) this.onFrame(msg);
    }
  }

  onFrame(msg) {
    if (msg.nonce && this.pending.has(msg.nonce)) {
      const p = this.pending.get(msg.nonce);
      this.pending.delete(msg.nonce);
      clearTimeout(p.timer);
      if (msg.evt === 'ERROR') {
        const err = new Error((msg.data && msg.data.message) || 'Discord RPC error');
        err.code = msg.data && msg.data.code;
        p.reject(err);
      } else p.resolve(msg.data);
      return;
    }
    if (msg.cmd === 'DISPATCH') this.onEvent(msg.evt, msg.data || {});
  }

  tryConnect(file) {
    return new Promise((resolve) => {
      if (!fs.existsSync(file)) { resolve(null); return; }
      const s = net.connect(file);
      const fail = () => { s.destroy(); resolve(null); };
      s.once('connect', () => { s.off('error', fail); resolve(s); });
      s.once('error', fail);
    });
  }

  async connect() {
    if (this.stopped || this.sock) return;
    const { clientId } = this.config();
    if (!clientId) {
      this.state.error = 'Set your Discord application in EdgeLine > Plugins first';
      this.changed();
      this.scheduleReconnect(15000);
      return;
    }
    for (const file of socketCandidates()) {
      const s = await this.tryConnect(file);
      if (!s) continue;
      if (this.stopped) { s.destroy(); return; }
      this.sock = s;
      this.buf = Buffer.alloc(0);
      this.state.running = true;
      this.state.socket = file;
      this.state.error = '';
      s.on('data', (d) => this.onData(d));
      s.on('close', () => {
        if (this.sock !== s) return;
        this.sock = null;
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('Discord disconnected')); }
        this.pending.clear();
        const err = this.state.error;
        this.reset();
        this.state.error = err && err !== 'Discord is not running' ? err : '';
        this.voiceSub = null;
        this.textSub = null;
        this.changed();
        this.scheduleReconnect(3000);
      });
      s.on('error', (e) => this.log(`socket: ${e.message}`));
      try { this.write(OP.HANDSHAKE, { v: 1, client_id: clientId }); } catch { /* closed */ }
      this.log(`connected to ${file}`);
      this.changed();
      return;
    }
    if (this.state.running || this.state.error !== 'Discord is not running') {
      this.state.running = false;
      this.state.error = 'Discord is not running';
      this.changed();
    }
    this.scheduleReconnect(5000);
  }

  scheduleReconnect(ms) {
    if (this.stopped) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), ms);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    if (this.sock) { const s = this.sock; this.sock = null; s.destroy(); }
    this.reset();
  }

  // ------------------------------------------------------------ model

  member(vs) {
    const u = vs.user || {};
    const v = vs.voice_state || {};
    return {
      id: u.id, name: displayName(u, vs.nick), username: u.username || '', avatar: avatarUrl(u), bot: !!u.bot,
      mute: !!(v.mute || v.self_mute), deaf: !!(v.deaf || v.self_deaf), serverMute: !!v.mute, serverDeaf: !!v.deaf,
      video: !!v.self_video, stream: !!v.self_stream, suppress: !!v.suppress,
      localMute: !!vs.mute, volume: vs.volume == null ? 100 : Math.round(vs.volume),
      isMe: !!(this.state.user && u.id === this.state.user.id),
    };
  }

  guildName(id) { const g = this.state.guilds.find((x) => x.id === id); return g ? g.name : ''; }

  async refreshVoice() {
    if (!this.state.authenticated) return;
    let ch = null;
    try { ch = await this.command('GET_SELECTED_VOICE_CHANNEL'); } catch (e) { this.log(`GET_SELECTED_VOICE_CHANNEL: ${e.message}`); }
    await this.setVoice(ch);
  }

  async setVoice(ch) {
    const id = (ch && ch.id) || null;
    const EVTS = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];
    if (this.voiceSub && this.voiceSub !== id) {
      for (const e of EVTS) this.unsubscribe(e, { channel_id: this.voiceSub });
      this.voiceSub = null;
    }
    this.speaking.clear();
    const v = this.state.voice;
    if (!ch) {
      v.channel = null; v.members = []; v.joinedAt = 0;
      this.changed();
      return;
    }
    if (!v.channel || v.channel.id !== id) v.joinedAt = Date.now();
    v.channel = {
      id, name: ch.name, type: ch.type, guildId: ch.guild_id || null,
      guildName: this.guildName(ch.guild_id) || (ch.guild_id ? '' : 'Direct call'),
      guildIcon: (this.state.guilds.find((g) => g.id === ch.guild_id) || {}).icon || '',
    };
    v.members = (ch.voice_states || []).map((x) => this.member(x));
    if (this.voiceSub !== id) {
      this.voiceSub = id;
      for (const e of EVTS) this.subscribe(e, { channel_id: id });
    }
    this.changed();
  }

  voiceSettings(s) {
    if (!s) return;
    const old = this.state.voice.settings || {};
    const dev = (side) => {
      const x = s[side];
      if (!x) return { device: old[`${side}Device`] || '', devices: old[`${side}Devices`] || [] };
      const list = (x.available_devices || []).map((d) => ({ id: d.id, name: d.name }));
      const cur = list.find((d) => d.id === x.device_id);
      return { device: cur ? cur.name : (old[`${side}Device`] || ''), deviceId: x.device_id, devices: list.length ? list : (old[`${side}Devices`] || []) };
    };
    const i = dev('input');
    const o = dev('output');
    this.state.voice.settings = {
      mute: !!s.mute, deaf: !!s.deaf,
      inputVolume: s.input && s.input.volume != null ? Math.round(s.input.volume) : (old.inputVolume ?? null),
      outputVolume: s.output && s.output.volume != null ? Math.round(s.output.volume) : (old.outputVolume ?? null),
      inputDevice: i.device, inputDeviceId: i.deviceId || old.inputDeviceId, inputDevices: i.devices,
      outputDevice: o.device, outputDeviceId: o.deviceId || old.outputDeviceId, outputDevices: o.devices,
      noiseSuppression: s.noise_suppression != null ? !!s.noise_suppression : !!old.noiseSuppression,
      echoCancellation: s.echo_cancellation != null ? !!s.echo_cancellation : !!old.echoCancellation,
      mode: (s.mode && s.mode.type) || old.mode || '',
    };
    this.changed();
  }

  message(m) {
    const a = m.author || {};
    return {
      id: m.id, author: displayName(a, m.nick), authorId: a.id, avatar: avatarUrl(a), color: m.author_color || '',
      content: String(m.content || '').slice(0, 2000), time: m.timestamp || '', bot: !!a.bot,
      attachments: (m.attachments || []).length, embeds: (m.embeds || []).length, mentions: !!m.mentioned,
    };
  }

  onEvent(evt, data) {
    const s = this.state;
    switch (evt) {
      case 'READY':
        s.user = data.user ? { id: data.user.id, name: displayName(data.user), username: data.user.username, avatar: avatarUrl(data.user) } : null;
        this.changed();
        this.afterReady();
        break;
      case 'VOICE_SETTINGS_UPDATE': this.voiceSettings(data); break;
      case 'VOICE_CHANNEL_SELECT': this.refreshVoice(); break;
      case 'VOICE_CONNECTION_STATUS': {
        const pings = data.pings || [];
        const last = pings.length ? pings[pings.length - 1] : null;
        s.voice.connection = { state: data.state, ping: data.last_ping ?? (last && (last.value ?? last)) ?? null, hostname: data.hostname || '' };
        this.changed();
        break;
      }
      case 'VOICE_STATE_CREATE':
      case 'VOICE_STATE_UPDATE': {
        const m = this.member(data);
        const i = s.voice.members.findIndex((x) => x.id === m.id);
        if (i >= 0) s.voice.members[i] = m; else s.voice.members.push(m);
        this.changed();
        break;
      }
      case 'VOICE_STATE_DELETE': {
        const id = data.user && data.user.id;
        s.voice.members = s.voice.members.filter((x) => x.id !== id);
        this.speaking.delete(id);
        if (s.user && id === s.user.id) { s.voice.channel = null; s.voice.members = []; s.voice.joinedAt = 0; }
        this.changed();
        break;
      }
      case 'SPEAKING_START':
      case 'SPEAKING_STOP': {
        const id = data.user_id;
        if (!id) break;
        const on = evt === 'SPEAKING_START';
        if (on === this.speaking.has(id)) break;
        if (on) this.speaking.add(id); else this.speaking.delete(id);
        this.changed();
        break;
      }
      case 'NOTIFICATION_CREATE': {
        const msg = data.message || {};
        const a = msg.author || {};
        s.notifications.unread++;
        s.notifications.items.unshift({
          id: msg.id || crypto.randomUUID(), channelId: data.channel_id, title: data.title || displayName(a),
          body: data.body || msg.content || '', author: displayName(a, msg.nick), avatar: avatarUrl(a),
          icon: data.icon_url || '', time: msg.timestamp || new Date().toISOString(),
        });
        s.notifications.items.length = Math.min(s.notifications.items.length, MAX_NOTIFICATIONS);
        this.emit('notification', s.notifications.items[0]);
        this.changed();
        break;
      }
      case 'MESSAGE_CREATE':
      case 'MESSAGE_UPDATE':
      case 'MESSAGE_DELETE': {
        if (!s.text.channel || data.channel_id !== s.text.channel.id) break;
        const list = s.text.messages;
        const id = data.message && data.message.id;
        const i = list.findIndex((m) => m.id === id);
        if (evt === 'MESSAGE_DELETE') { if (i >= 0) list.splice(i, 1); }
        else if (data.message) {
          const m = this.message(data.message);
          if (i >= 0) list[i] = m; else list.push(m);
          if (list.length > MAX_MESSAGES) list.splice(0, list.length - MAX_MESSAGES);
        }
        this.changed();
        break;
      }
      default: break;
    }
  }

  // ------------------------------------------------------------ auth

  async tokenRequest(params) {
    const c = this.config();
    const secret = this.secret();
    if (!secret) throw new Error('the client secret is not set');
    const r = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: secret, ...params }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Discord token endpoint: ${data.error_description || data.error || r.status}`);
    return { ...data, expiresAt: Date.now() + (data.expires_in || 604800) * 1000 };
  }

  async authenticate(tok) {
    const res = await this.command('AUTHENTICATE', { access_token: tok.access_token });
    const s = this.state;
    s.authenticated = true;
    s.scopes = res.scopes || [];
    if (res.user) s.user = { id: res.user.id, name: displayName(res.user), username: res.user.username, avatar: avatarUrl(res.user) };
    s.error = '';
    this.log(`authenticated as ${res.user && res.user.username} (${s.scopes.join(' ')})`);
    this.changed();
    await this.onAuthenticated();
  }

  async afterReady() {
    let tok = this.loadToken();
    if (!tok) { this.changed(); return; }
    try {
      if (tok.expiresAt && Date.now() > tok.expiresAt - 3600 * 1000 && tok.refresh_token) {
        tok = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh_token });
        this.saveToken(tok);
      }
      await this.authenticate(tok);
    } catch (e) {
      this.log(`stored login rejected: ${e.message}`);
      if (tok.refresh_token) {
        try {
          tok = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh_token });
          this.saveToken(tok);
          await this.authenticate(tok);
          return;
        } catch (e2) { this.log(`refresh failed: ${e2.message}`); }
      }
      this.clearToken();
      this.state.error = 'The saved Discord login expired. Connect again.';
      this.changed();
    }
  }

  async authorize() {
    if (!this.state.running) throw new Error('Discord is not running');
    if (this.state.authenticated) return { ok: true, already: true };
    if (this.state.authorizing) return { ok: true, waiting: true };
    const c = this.config();
    if (!c.clientId || !this.secret()) throw new Error('Set the client ID and secret first');
    this.state.authorizing = true;
    this.state.error = '';
    this.changed();
    (async () => {
      try {
        let res;
        try {
          res = await this.command('AUTHORIZE', { client_id: c.clientId, scopes: SCOPES }, { timeout: 180000 });
        } catch (e) {
          if (!/scope/i.test(e.message)) throw e;
          this.log('messages.read refused; retrying without it');
          res = await this.command('AUTHORIZE', { client_id: c.clientId, scopes: SCOPES.filter((x) => x !== 'messages.read') }, { timeout: 180000 });
        }
        const tok = await this.tokenRequest({ grant_type: 'authorization_code', code: res.code, redirect_uri: c.redirectUri });
        this.saveToken(tok);
        await this.authenticate(tok);
      } catch (e) {
        this.state.error = /reject|cancel|denied/i.test(e.message) ? 'You declined the request in Discord.' : e.message;
      } finally {
        this.state.authorizing = false;
        this.changed();
      }
    })();
    return { ok: true, waiting: true };
  }

  logout() {
    this.clearToken();
    if (this.sock) this.sock.destroy();
    return { ok: true };
  }

  async onAuthenticated() {
    for (const e of ['VOICE_SETTINGS_UPDATE', 'VOICE_CHANNEL_SELECT', 'VOICE_CONNECTION_STATUS', 'NOTIFICATION_CREATE']) await this.subscribe(e);
    try {
      const g = await this.command('GET_GUILDS');
      this.state.guilds = (g.guilds || []).map((x) => ({ id: x.id, name: x.name, icon: guildIcon(x) }));
    } catch (e) { this.log(`GET_GUILDS: ${e.message}`); }
    try { this.voiceSettings(await this.command('GET_VOICE_SETTINGS')); } catch (e) {
      // Only one RPC app at a time may hold voice settings.
      if (/already|another|control/i.test(e.message)) this.state.voice.locked = true;
      this.log(`GET_VOICE_SETTINGS: ${e.message}`);
    }
    await this.refreshVoice();
    this.state.text.available = this.state.scopes.includes('messages.read');
    this.state.text.reason = this.state.text.available ? '' : 'Reading channels needs the messages.read scope, which Discord did not grant to this app.';
    this.changed();
  }

  // ------------------------------------------------------------ actions

  need() {
    if (!this.state.running) throw new Error('Discord is not running');
    if (!this.state.authenticated) throw new Error('Discord is not connected yet');
  }

  async setVoiceSettings(args) {
    try {
      this.voiceSettings(await this.command('SET_VOICE_SETTINGS', args));
      this.state.voice.locked = false;
    } catch (e) {
      if (/already|another|control/i.test(e.message)) { this.state.voice.locked = true; this.changed(); throw new Error('Voice settings are controlled by another app'); }
      throw e;
    }
  }

  async channels(guildId) {
    const r = await this.command('GET_CHANNELS', { guild_id: String(guildId) });
    // 0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum
    const list = r.channels || [];
    return list.filter((c) => [0, 2, 5, 13].includes(c.type)).map((c) => ({
      id: c.id, name: c.name, type: c.type, kind: c.type === 2 || c.type === 13 ? 'voice' : 'text',
    }));
  }

  // Voice channels of a guild with who is in each (for "see who is there
  // before you join"). One GET_CHANNEL per voice channel, so callers ask for
  // one guild at a time.
  async voiceChannels(guildId) {
    const chans = (await this.channels(guildId)).filter((c) => c.kind === 'voice');
    const out = [];
    for (const c of chans.slice(0, 25)) {
      try {
        const full = await this.command('GET_CHANNEL', { channel_id: c.id });
        out.push({ ...c, members: (full.voice_states || []).map((x) => this.member(x)) });
      } catch { out.push({ ...c, members: [] }); }
    }
    return out;
  }

  async selectText(channelId) {
    const s = this.state;
    if (this.textSub && this.textSub !== channelId) {
      for (const e of ['MESSAGE_CREATE', 'MESSAGE_UPDATE', 'MESSAGE_DELETE']) this.unsubscribe(e, { channel_id: this.textSub });
      this.textSub = null;
    }
    if (!channelId) { s.text.channel = null; s.text.messages = []; this.changed(); return { ok: true }; }
    if (!s.text.available) throw new Error(s.text.reason || 'Reading channels is not available');
    const ch = await this.command('GET_CHANNEL', { channel_id: String(channelId) });
    s.text.channel = { id: ch.id, name: ch.name, guildId: ch.guild_id || null, guildName: this.guildName(ch.guild_id), type: ch.type, topic: ch.topic || '' };
    s.text.messages = (ch.messages || []).slice(-MAX_MESSAGES).map((m) => this.message(m));
    if (this.textSub !== ch.id) {
      this.textSub = ch.id;
      for (const e of ['MESSAGE_CREATE', 'MESSAGE_UPDATE', 'MESSAGE_DELETE']) this.subscribe(e, { channel_id: ch.id });
    }
    this.changed();
    return { ok: true };
  }

  async act(action, p = {}) {
    const s = this.state;
    switch (action) {
      case 'discord.state': return this.snapshot();
      case 'discord.connect': return this.authorize();
      case 'discord.mute': this.need(); await this.setVoiceSettings({ mute: p.mute != null ? !!p.mute : !(s.voice.settings && s.voice.settings.mute) }); return { ok: true };
      case 'discord.deaf': this.need(); await this.setVoiceSettings({ deaf: p.deaf != null ? !!p.deaf : !(s.voice.settings && s.voice.settings.deaf) }); return { ok: true };
      case 'discord.volume': {
        this.need();
        const a = {};
        if (p.input != null) a.input = { volume: Math.max(0, Math.min(100, Number(p.input))) };
        if (p.output != null) a.output = { volume: Math.max(0, Math.min(200, Number(p.output))) };
        await this.setVoiceSettings(a);
        return { ok: true };
      }
      case 'discord.device': {
        this.need();
        const side = p.side === 'output' ? 'output' : 'input';
        await this.setVoiceSettings({ [side]: { device_id: String(p.id || '') } });
        return { ok: true };
      }
      case 'discord.noise': this.need(); await this.setVoiceSettings({ noise_suppression: !!p.on }); return { ok: true };
      case 'discord.join': {
        this.need();
        const ch = await this.command('SELECT_VOICE_CHANNEL', { channel_id: String(p.channelId), force: true }, { timeout: 15000 });
        await this.setVoice(ch);
        return { ok: true };
      }
      case 'discord.leave': this.need(); await this.command('SELECT_VOICE_CHANNEL', { channel_id: null }); await this.setVoice(null); return { ok: true };
      case 'discord.user': {
        this.need();
        const a = { user_id: String(p.userId) };
        if (p.volume != null) a.volume = Math.max(0, Math.min(200, Number(p.volume)));
        if (p.mute != null) a.mute = !!p.mute;
        const r = await this.command('SET_USER_VOICE_SETTINGS', a);
        const m = s.voice.members.find((x) => x.id === a.user_id);
        if (m) {
          if (r && r.volume != null) m.volume = Math.round(r.volume); else if (a.volume != null) m.volume = a.volume;
          if (r && r.mute != null) m.localMute = !!r.mute; else if (a.mute != null) m.localMute = a.mute;
        }
        this.changed();
        return { ok: true };
      }
      case 'discord.open': this.need(); await this.command('SELECT_TEXT_CHANNEL', { channel_id: String(p.channelId) }); return { ok: true };
      case 'discord.read': this.need(); return this.selectText(p.channelId ? String(p.channelId) : null);
      case 'discord.channels': this.need(); return this.channels(p.guildId);
      case 'discord.voiceChannels': this.need(); return this.voiceChannels(p.guildId);
      case 'discord.guilds': this.need(); return s.guilds;
      case 'discord.notifications.read': s.notifications.unread = 0; this.changed(); return { ok: true };
      case 'discord.notifications.clear': s.notifications.unread = 0; s.notifications.items = []; this.changed(); return { ok: true };
      default: throw new Error(`unknown Discord action ${action}`);
    }
  }

  // Cached CDN images for the kit host: kind avatars|icons|embed.
  async image(kind, id, hash) {
    if (!/^(avatars|icons|embed)$/.test(kind) || !/^\d+$/.test(id) || !/^[a-zA-Z0-9_]+$/.test(hash)) return null;
    const file = path.join(this.dataDir, 'cache', `${kind}-${id}-${hash}.png`);
    try { return fs.readFileSync(file); } catch { /* fetch */ }
    const url = kind === 'embed' ? `https://cdn.discordapp.com/embed/avatars/${id}.png`
      : `https://cdn.discordapp.com/${kind}/${id}/${hash}.png?size=128`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 2 * 1024 * 1024) return null;
      fs.writeFileSync(file, buf);
      return buf;
    } catch { return null; }
  }
}

module.exports = { DiscordProvider, socketCandidates, SCOPES };
