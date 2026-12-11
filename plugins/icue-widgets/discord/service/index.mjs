// Discord Command Center - companion service.
// Talks to the local Discord client over its RPC IPC pipe (\\?\pipe\discord-ipc-N).
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const BASE_SCOPES = ['rpc', 'identify', 'rpc.voice.read', 'rpc.voice.write', 'rpc.notifications.read', 'guilds'];
const FRIENDS_SCOPE = 'relationships.read';
const MAX_NOTIFICATIONS = 40;

export default async function register(ctx) {
  const cfg = ctx.defaults({
    clientId: '',   // your Discord app's client ID (Discord Developer Portal); never shipped
    clientSecret: '',
    redirectUri: 'http://localhost:47850/api/discord/callback',
    scopes: BASE_SCOPES,
    tryFriendsScope: true,
    friendsScopeRejected: false,
  });
  void cfg;
  const log = ctx.log;
  const tokenFile = path.join(ctx.dataDir, 'token.json');
  const cacheDir = path.join(ctx.dataDir, 'cache');
  mkdirSync(cacheDir, { recursive: true });

  // ------------------------------------------------------------------ state
  const state = {
    pipe: false,            // connected to Discord IPC
    authenticated: false,
    authorizing: false,
    user: null,
    scopes: [],
    error: null,
    voice: { channel: null, members: [], settings: null, connection: null },
    notifications: { unread: 0, items: [] },
    friends: { available: false, reason: 'Not connected', online: [], total: 0 },
    guilds: [],
  };
  const speaking = new Set();
  const listeners = new Set();
  let sock = null;
  let readBuf = Buffer.alloc(0);
  const pending = new Map();
  let reconnectTimer = null;
  let voiceChannelSub = null; // channel id we are subscribed to
  let stopped = false;
  let broadcastTimer = null;

  // ------------------------------------------------------------------ helpers
  const conf = () => ctx.config;
  function loadToken() {
    try { return JSON.parse(readFileSync(tokenFile, 'utf8')); } catch { return null; }
  }
  function saveToken(t) { writeFileSync(tokenFile, JSON.stringify(t, null, 2)); }
  function clearToken() { try { unlinkSync(tokenFile); } catch {} }

  function avatarUrl(user) {
    if (!user || !user.id) return null;
    if (user.avatar) return `/api/discord/img/avatars/${user.id}/${user.avatar}`;
    let idx = 0;
    try { idx = Number((BigInt(user.id) >> 22n) % 6n); } catch {}
    return `/api/discord/img/embed/${idx}/default`;
  }
  function guildIconUrl(g) {
    if (!g) return null;
    if (g.icon_url) {
      const m = /icons\/(\d+)\/([a-zA-Z0-9_]+)/.exec(g.icon_url);
      if (m) return `/api/discord/img/icons/${m[1]}/${m[2]}`;
    }
    return null;
  }
  function displayName(u, nick) {
    return nick || u?.global_name || u?.username || 'Unknown';
  }

  function snapshot() {
    return {
      ...state,
      voice: {
        ...state.voice,
        members: state.voice.members.map((m) => ({ ...m, speaking: speaking.has(m.id) })),
      },
      speaking: [...speaking],
      clientSecretSet: !!conf().clientSecret,
    };
  }

  function broadcast() {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      const snap = snapshot();
      for (const s of listeners) s.send('state', snap);
    }, 40);
  }
  function emit(event, data) { for (const s of listeners) s.send(event, data); }

  // ------------------------------------------------------------------ IPC framing
  function writeFrame(op, payload) {
    if (!sock) throw new Error('Discord is not connected');
    const json = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.alloc(8);
    header.writeInt32LE(op, 0);
    header.writeInt32LE(json.length, 4);
    sock.write(Buffer.concat([header, json]));
  }

  function command(cmd, args = {}, { evt, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      if (!sock || !state.pipe) return reject(new Error('Discord is not running or not connected'));
      const nonce = randomUUID();
      const timer = setTimeout(() => { pending.delete(nonce); reject(new Error(`${cmd} timed out`)); }, timeout);
      pending.set(nonce, { resolve, reject, timer, cmd });
      const payload = { cmd, args, nonce };
      if (evt) payload.evt = evt;
      try { writeFrame(OP.FRAME, payload); } catch (e) { clearTimeout(timer); pending.delete(nonce); reject(e); }
    });
  }
  const subscribe = (evt, args = {}) => command('SUBSCRIBE', args, { evt }).catch((e) => log.debug(`subscribe ${evt} failed: ${e.message}`));
  const unsubscribe = (evt, args = {}) => command('UNSUBSCRIBE', args, { evt }).catch(() => {});

  function onData(chunk) {
    readBuf = Buffer.concat([readBuf, chunk]);
    while (readBuf.length >= 8) {
      const op = readBuf.readInt32LE(0);
      const len = readBuf.readInt32LE(4);
      if (readBuf.length < 8 + len) break;
      const body = readBuf.subarray(8, 8 + len).toString('utf8');
      readBuf = readBuf.subarray(8 + len);
      let msg = null;
      try { msg = JSON.parse(body); } catch { continue; }
      if (op === OP.PING) { try { writeFrame(OP.PONG, msg); } catch {} continue; }
      if (op === OP.CLOSE) { log.warn(`Discord closed RPC: ${msg.message || msg.code}`); state.error = msg.message || 'Discord closed the connection'; sock?.destroy(); continue; }
      if (op === OP.FRAME) handleFrame(msg);
    }
  }

  function handleFrame(msg) {
    if (msg.nonce && pending.has(msg.nonce)) {
      const p = pending.get(msg.nonce);
      pending.delete(msg.nonce);
      clearTimeout(p.timer);
      if (msg.evt === 'ERROR') {
        const err = new Error(msg.data?.message || 'Discord RPC error');
        err.code = msg.data?.code;
        p.reject(err);
      } else p.resolve(msg.data);
      return;
    }
    if (msg.cmd === 'DISPATCH') handleEvent(msg.evt, msg.data || {});
  }

  // ------------------------------------------------------------------ voice model
  function memberFromVoiceState(vs) {
    const u = vs.user || {};
    const v = vs.voice_state || {};
    return {
      id: u.id,
      name: displayName(u, vs.nick),
      username: u.username,
      avatar: avatarUrl(u),
      bot: !!u.bot,
      mute: !!(v.mute || v.self_mute),
      deaf: !!(v.deaf || v.self_deaf),
      serverMute: !!v.mute,
      serverDeaf: !!v.deaf,
      suppress: !!v.suppress,
      localMute: !!vs.mute,
      volume: vs.volume == null ? 100 : Math.round(vs.volume),
      isMe: state.user && u.id === state.user.id,
    };
  }

  function guildName(id) {
    return state.guilds.find((g) => g.id === id)?.name || null;
  }

  async function refreshVoiceChannel() {
    if (!state.authenticated) return;
    let ch = null;
    try { ch = await command('GET_SELECTED_VOICE_CHANNEL'); } catch (e) { log.debug('GET_SELECTED_VOICE_CHANNEL: ' + e.message); }
    await setVoiceChannel(ch);
  }

  async function setVoiceChannel(ch) {
    const newId = ch?.id || null;
    if (voiceChannelSub && voiceChannelSub !== newId) {
      const args = { channel_id: voiceChannelSub };
      for (const evt of ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP']) unsubscribe(evt, args);
      voiceChannelSub = null;
    }
    speaking.clear();
    if (!ch) {
      state.voice.channel = null;
      state.voice.members = [];
      broadcast();
      return;
    }
    state.voice.channel = {
      id: ch.id, name: ch.name, type: ch.type, guildId: ch.guild_id || null,
      guildName: guildName(ch.guild_id) || (ch.guild_id ? null : 'Direct call'),
    };
    state.voice.members = (ch.voice_states || []).map(memberFromVoiceState);
    if (voiceChannelSub !== newId) {
      voiceChannelSub = newId;
      const args = { channel_id: newId };
      for (const evt of ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP']) subscribe(evt, args);
    }
    broadcast();
  }

  function applyVoiceSettings(s) {
    if (!s) return;
    state.voice.settings = {
      mute: !!s.mute,
      deaf: !!s.deaf,
      inputVolume: s.input?.volume != null ? Math.round(s.input.volume) : state.voice.settings?.inputVolume ?? null,
      outputVolume: s.output?.volume != null ? Math.round(s.output.volume) : state.voice.settings?.outputVolume ?? null,
      inputDevice: s.input?.available_devices?.find((d) => d.id === s.input.device_id)?.name || state.voice.settings?.inputDevice || null,
      outputDevice: s.output?.available_devices?.find((d) => d.id === s.output.device_id)?.name || state.voice.settings?.outputDevice || null,
      mode: s.mode?.type || state.voice.settings?.mode || null,
    };
    broadcast();
  }

  // ------------------------------------------------------------------ friends
  function presenceRank(s) { return { online: 0, streaming: 0, dnd: 1, idle: 2 }[s] ?? 3; }
  function applyRelationships(list) {
    const friends = (list || []).filter((r) => r.type === 1 || r.type === 'FRIEND');
    const online = friends
      .filter((r) => r.presence && r.presence.status && r.presence.status !== 'offline' && r.presence.status !== 'invisible')
      .map((r) => ({
        id: r.user?.id,
        name: displayName(r.user),
        avatar: avatarUrl(r.user),
        status: r.presence.status,
        activity: r.presence.activity?.name || r.presence.activities?.[0]?.name || null,
      }))
      .sort((a, b) => presenceRank(a.status) - presenceRank(b.status) || a.name.localeCompare(b.name));
    state.friends = { available: true, reason: null, online, total: friends.length };
    relationships = new Map(friends.map((r) => [r.user?.id, r]));
    broadcast();
  }
  let relationships = new Map();

  // ------------------------------------------------------------------ events
  function handleEvent(evt, data) {
    switch (evt) {
      case 'READY':
        state.user = data.user ? { id: data.user.id, name: displayName(data.user), username: data.user.username, avatar: avatarUrl(data.user) } : null;
        log.info(`Discord RPC ready (user ${state.user?.username || 'unknown'})`);
        broadcast();
        afterReady();
        break;
      case 'VOICE_SETTINGS_UPDATE':
        applyVoiceSettings(data);
        break;
      case 'VOICE_CHANNEL_SELECT':
        refreshVoiceChannel();
        break;
      case 'VOICE_CONNECTION_STATUS':
        state.voice.connection = { state: data.state, ping: data.last_ping ?? (data.pings?.length ? data.pings[data.pings.length - 1]?.value ?? data.pings[data.pings.length - 1] : null) };
        broadcast();
        break;
      case 'VOICE_STATE_CREATE':
      case 'VOICE_STATE_UPDATE': {
        const m = memberFromVoiceState(data);
        const i = state.voice.members.findIndex((x) => x.id === m.id);
        if (i >= 0) state.voice.members[i] = m; else state.voice.members.push(m);
        broadcast();
        break;
      }
      case 'VOICE_STATE_DELETE': {
        const id = data.user?.id;
        state.voice.members = state.voice.members.filter((x) => x.id !== id);
        speaking.delete(id);
        if (state.user && id === state.user.id) { state.voice.channel = null; state.voice.members = []; }
        broadcast();
        break;
      }
      case 'SPEAKING_START':
      case 'SPEAKING_STOP': {
        const id = data.user_id;
        if (!id) break;
        const on = evt === 'SPEAKING_START';
        if (on === speaking.has(id)) break;
        on ? speaking.add(id) : speaking.delete(id);
        emit('speaking', { userId: id, speaking: on });
        break;
      }
      case 'NOTIFICATION_CREATE': {
        const msg = data.message || {};
        const author = msg.author || {};
        state.notifications.unread++;
        state.notifications.items.unshift({
          id: msg.id || randomUUID(),
          channelId: data.channel_id,
          title: data.title || displayName(author),
          body: data.body || msg.content || '',
          author: displayName(author, msg.nick),
          avatar: avatarUrl(author),
          time: msg.timestamp || new Date().toISOString(),
        });
        state.notifications.items.length = Math.min(state.notifications.items.length, MAX_NOTIFICATIONS);
        emit('notification', state.notifications.items[0]);
        broadcast();
        break;
      }
      case 'RELATIONSHIP_UPDATE': {
        const id = data.user?.id;
        if (!id) break;
        relationships.set(id, data);
        applyRelationships([...relationships.values()]);
        break;
      }
      default:
        log.debug(`event ${evt}`);
    }
  }

  // ------------------------------------------------------------------ auth
  async function tokenRequest(params) {
    const c = conf();
    if (!c.clientSecret) throw new Error('Client secret is not set. Paste it on the companion settings page first.');
    const body = new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params });
    const r = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`token endpoint: ${data.error_description || data.error || r.status}`);
    return { ...data, obtainedAt: Date.now(), expiresAt: Date.now() + (data.expires_in || 604800) * 1000 };
  }

  async function authenticate(tok) {
    const res = await command('AUTHENTICATE', { access_token: tok.access_token });
    state.authenticated = true;
    state.scopes = res.scopes || [];
    if (res.user) state.user = { id: res.user.id, name: displayName(res.user), username: res.user.username, avatar: avatarUrl(res.user) };
    state.error = null;
    log.info(`authenticated as ${res.user?.username} (scopes: ${state.scopes.join(' ')})`);
    broadcast();
    await onAuthenticated();
  }

  async function tryStoredToken() {
    let tok = loadToken();
    if (!tok) return false;
    try {
      if (tok.expiresAt && Date.now() > tok.expiresAt - 3600 * 1000 && tok.refresh_token) {
        log.info('refreshing Discord access token');
        tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh_token });
        saveToken(tok);
      }
      await authenticate(tok);
      return true;
    } catch (e) {
      log.warn('stored token rejected: ' + e.message);
      if (tok.refresh_token && !/refresh/i.test(e.message)) {
        try {
          tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh_token });
          saveToken(tok);
          await authenticate(tok);
          return true;
        } catch (e2) { log.warn('token refresh failed: ' + e2.message); }
      }
      state.error = 'Saved login expired - press Connect again.';
      clearToken();
      broadcast();
      return false;
    }
  }

  async function authorizeFlow() {
    const c = conf();
    if (!state.pipe) throw new Error('Discord is not running');
    if (!c.clientId) throw new Error('Paste your Discord app\'s client ID first (Discord Developer Portal > General Information).');
    if (!c.clientSecret) throw new Error('Paste the client secret first (Discord Developer Portal > OAuth2).');
    state.authorizing = true; state.error = null; broadcast();
    const wantFriends = c.tryFriendsScope && !c.friendsScopeRejected;
    const scopes = [...new Set([...(c.scopes || BASE_SCOPES), ...(wantFriends ? [FRIENDS_SCOPE] : [])])];
    try {
      let res;
      try {
        res = await command('AUTHORIZE', { client_id: c.clientId, scopes }, { timeout: 180000 });
      } catch (e) {
        if (wantFriends && /scope/i.test(e.message)) {
          log.warn(`Discord rejected ${FRIENDS_SCOPE}; retrying without friends access`);
          ctx.config.friendsScopeRejected = true;
          ctx.saveConfig();
          res = await command('AUTHORIZE', { client_id: c.clientId, scopes: scopes.filter((s) => s !== FRIENDS_SCOPE) }, { timeout: 180000 });
        } else throw e;
      }
      const tok = await tokenRequest({ grant_type: 'authorization_code', code: res.code, redirect_uri: c.redirectUri });
      saveToken(tok);
      await authenticate(tok);
      return { ok: true, message: `Connected as ${state.user?.username}.` };
    } catch (e) {
      state.error = e.message;
      throw e;
    } finally {
      state.authorizing = false;
      broadcast();
    }
  }

  async function onAuthenticated() {
    for (const evt of ['VOICE_SETTINGS_UPDATE', 'VOICE_CHANNEL_SELECT', 'VOICE_CONNECTION_STATUS', 'NOTIFICATION_CREATE']) await subscribe(evt);
    try {
      const g = await command('GET_GUILDS');
      state.guilds = (g.guilds || []).map((x) => ({ id: x.id, name: x.name, icon: guildIconUrl(x) }));
    } catch (e) { log.debug('GET_GUILDS: ' + e.message); }
    try { applyVoiceSettings(await command('GET_VOICE_SETTINGS')); } catch (e) { log.debug('GET_VOICE_SETTINGS: ' + e.message); }
    await refreshVoiceChannel();
    if (state.scopes.includes(FRIENDS_SCOPE)) {
      try {
        const rel = await command('GET_RELATIONSHIPS');
        applyRelationships(rel.relationships || rel || []);
        subscribe('RELATIONSHIP_UPDATE');
      } catch (e) {
        state.friends = { available: false, reason: `Discord refused the friends list (${e.message})`, online: [], total: 0 };
      }
    } else {
      state.friends = {
        available: false,
        reason: conf().friendsScopeRejected
          ? 'Discord only grants friends access (relationships.read) to approved apps.'
          : 'Friends access was not granted.',
        online: [], total: 0,
      };
    }
    broadcast();
  }

  async function afterReady() {
    if (loadToken()) await tryStoredToken();
    else { state.friends = { available: false, reason: 'Connect Discord first', online: [], total: 0 }; broadcast(); }
  }

  // ------------------------------------------------------------------ connection lifecycle
  function resetConnectionState() {
    state.pipe = false;
    state.authenticated = false;
    state.authorizing = false;
    state.voice = { channel: null, members: [], settings: null, connection: null };
    voiceChannelSub = null;
    speaking.clear();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Discord disconnected')); }
    pending.clear();
  }

  function tryPipe(i) {
    return new Promise((resolve) => {
      const s = net.connect(`\\\\?\\pipe\\discord-ipc-${i}`);
      const fail = () => { s.destroy(); resolve(null); };
      s.once('connect', () => { s.off('error', fail); resolve(s); });
      s.once('error', fail);
    });
  }

  async function connect() {
    if (stopped || sock) return;
    for (let i = 0; i < 10; i++) {
      const s = await tryPipe(i);
      if (!s) continue;
      sock = s;
      readBuf = Buffer.alloc(0);
      state.pipe = true;
      state.error = null;
      s.on('data', onData);
      s.on('close', () => {
        if (sock === s) {
          sock = null;
          log.info('Discord RPC disconnected');
          resetConnectionState();
          broadcast();
          scheduleReconnect();
        }
      });
      s.on('error', (e) => log.debug('pipe error: ' + e.message));
      try { writeFrame(OP.HANDSHAKE, { v: 1, client_id: conf().clientId }); } catch {}
      log.info(`connected to discord-ipc-${i}`);
      broadcast();
      return;
    }
    if (state.pipe !== false || state.error !== 'Discord is not running') {
      state.pipe = false;
      state.error = 'Discord is not running';
      broadcast();
    }
    scheduleReconnect();
  }

  function scheduleReconnect() {
    if (stopped) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 5000);
  }

  // ------------------------------------------------------------------ routes
  function requireAuth() {
    if (!state.pipe) throw Object.assign(new Error('Discord is not running'), { status: 409 });
    if (!state.authenticated) throw Object.assign(new Error('Discord is not connected to the companion yet'), { status: 409 });
  }

  ctx.get('/state', async () => snapshot());

  ctx.stream('/events', (stream) => {
    listeners.add(stream);
    stream.send('state', snapshot());
    return () => listeners.delete(stream);
  });

  ctx.post('/connect', async () => {
    if (!state.pipe) { await connect(); if (!state.pipe) throw new Error('Discord is not running - start Discord and try again.'); }
    if (state.authenticated) return { ok: true, message: `Already connected as ${state.user?.username}.` };
    if (state.authorizing) return { ok: true, message: 'Waiting for you to approve the prompt inside Discord...' };
    authorizeFlow().catch((e) => log.warn('authorize failed: ' + e.message));
    return { ok: true, message: 'Approve the authorization prompt that just opened inside Discord.' };
  });

  ctx.post('/logout', async () => {
    clearToken();
    state.authenticated = false;
    state.scopes = [];
    try { sock?.destroy(); } catch {}
    return { ok: true, message: 'Disconnected. The saved Discord login was removed.' };
  });

  ctx.post('/voice/mute', async (req, res, { body }) => {
    requireAuth();
    const mute = body.mute != null ? !!body.mute : !state.voice.settings?.mute;
    applyVoiceSettings(await command('SET_VOICE_SETTINGS', { mute }));
    return { ok: true, mute };
  });

  ctx.post('/voice/deaf', async (req, res, { body }) => {
    requireAuth();
    const deaf = body.deaf != null ? !!body.deaf : !state.voice.settings?.deaf;
    applyVoiceSettings(await command('SET_VOICE_SETTINGS', { deaf }));
    return { ok: true, deaf };
  });

  ctx.post('/voice/settings', async (req, res, { body }) => {
    requireAuth();
    const args = {};
    if (body.inputVolume != null) args.input = { volume: Math.max(0, Math.min(100, Number(body.inputVolume))) };
    if (body.outputVolume != null) args.output = { volume: Math.max(0, Math.min(200, Number(body.outputVolume))) };
    applyVoiceSettings(await command('SET_VOICE_SETTINGS', args));
    return { ok: true };
  });

  ctx.post('/voice/join', async (req, res, { body }) => {
    requireAuth();
    if (!body.channelId) throw Object.assign(new Error('channelId required'), { status: 400 });
    const ch = await command('SELECT_VOICE_CHANNEL', { channel_id: String(body.channelId), force: true }, { timeout: 15000 });
    await setVoiceChannel(ch);
    return { ok: true, channel: state.voice.channel };
  });

  ctx.post('/voice/leave', async () => {
    requireAuth();
    await command('SELECT_VOICE_CHANNEL', { channel_id: null });
    await setVoiceChannel(null);
    return { ok: true };
  });

  ctx.post('/voice/user', async (req, res, { body }) => {
    requireAuth();
    if (!body.userId) throw Object.assign(new Error('userId required'), { status: 400 });
    const args = { user_id: String(body.userId) };
    if (body.volume != null) args.volume = Math.max(0, Math.min(200, Number(body.volume)));
    if (body.mute != null) args.mute = !!body.mute;
    const r = await command('SET_USER_VOICE_SETTINGS', args);
    const m = state.voice.members.find((x) => x.id === args.user_id);
    if (m) {
      if (r?.volume != null) m.volume = Math.round(r.volume); else if (args.volume != null) m.volume = args.volume;
      if (r?.mute != null) m.localMute = !!r.mute; else if (args.mute != null) m.localMute = args.mute;
    }
    broadcast();
    return { ok: true };
  });

  ctx.post('/text/select', async (req, res, { body }) => {
    requireAuth();
    if (!body.channelId) throw Object.assign(new Error('channelId required'), { status: 400 });
    await command('SELECT_TEXT_CHANNEL', { channel_id: String(body.channelId) });
    return { ok: true };
  });

  ctx.post('/notifications/clear', async () => {
    state.notifications.unread = 0;
    state.notifications.items = [];
    broadcast();
    return { ok: true };
  });

  ctx.post('/notifications/read', async () => {
    state.notifications.unread = 0;
    broadcast();
    return { ok: true };
  });

  ctx.get('/guilds', async () => {
    requireAuth();
    const g = await command('GET_GUILDS');
    state.guilds = (g.guilds || []).map((x) => ({ id: x.id, name: x.name, icon: guildIconUrl(x) }));
    return { guilds: state.guilds };
  });

  ctx.get('/channels/:guildId', async (req, res, { params }) => {
    requireAuth();
    const r = await command('GET_CHANNELS', { guild_id: params.guildId });
    // 0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum
    const channels = (r.channels || [])
      .filter((c) => [0, 2, 5, 13].includes(c.type))
      .map((c) => ({ id: c.id, name: c.name, type: c.type, kind: c.type === 2 || c.type === 13 ? 'voice' : 'text' }));
    return { guildId: params.guildId, channels };
  });

  // Image proxy (avatars, guild icons) so widgets only need the localhost permission.
  ctx.get('/img/:kind/:id/:hash', async (req, res, { params }) => {
    const { kind, id, hash } = params;
    if (!/^(avatars|icons|embed)$/.test(kind) || !/^\d+$/.test(id) || !/^[a-zA-Z0-9_]+$/.test(hash)) {
      throw Object.assign(new Error('bad image request'), { status: 400 });
    }
    const file = path.join(cacheDir, `${kind}-${id}-${hash}.png`);
    if (existsSync(file)) return { __raw: true, type: 'image/png', data: readFileSync(file), cache: 'max-age=86400' };
    const url = kind === 'embed'
      ? `https://cdn.discordapp.com/embed/avatars/${id}.png`
      : `https://cdn.discordapp.com/${kind}/${id}/${hash}.png?size=128`;
    const r = await fetch(url);
    if (!r.ok) throw Object.assign(new Error('image not found'), { status: 404 });
    const data = Buffer.from(await r.arrayBuffer());
    try { writeFileSync(file, data); } catch {}
    return { __raw: true, type: 'image/png', data, cache: 'max-age=86400' };
  });

  // Registered redirect URI. RPC authorization returns the code directly, so this is informational.
  ctx.get('/callback', async () => ({ ok: true, message: 'Xenon Edge uses Discord RPC authorization; you can close this page.' }));

  // ------------------------------------------------------------------ status for the settings page
  ctx.setStatus(() => ({
    ok: state.authenticated,
    discord: state.pipe ? 'running' : 'not running',
    connection: state.authenticated ? 'connected' : state.authorizing ? 'waiting for approval in Discord' : 'not connected',
    user: state.user?.username || '-',
    scopes: state.scopes.length ? state.scopes.join(' ') : '-',
    friendsList: state.friends.available ? `${state.friends.online.length} online` : (state.friends.reason || 'unavailable'),
    clientId: conf().clientId,
    clientSecret: conf().clientSecret ? 'set' : 'missing',
    error: state.error || '-',
    setup: 'Paste the <b>Client secret</b> from the Discord Developer Portal (your app &rarr; OAuth2 &rarr; Reset Secret) below, then press <b>Connect Discord</b> and approve the prompt that opens inside the Discord app. The redirect URI <code>' + conf().redirectUri + '</code> must be listed under OAuth2 &rarr; Redirects.',
    fields: [{ key: 'clientId', label: 'Client ID', placeholder: conf().clientId || 'your Discord app\'s client ID' },
      { key: 'clientSecret', label: 'Client secret', secret: true, placeholder: conf().clientSecret ? '(saved - paste to replace)' : 'paste client secret' }],
    actions: state.authenticated
      ? [{ label: 'Disconnect', path: '/api/discord/logout' }]
      : [{ label: 'Connect Discord', path: '/api/discord/connect', primary: true, pending: 'Opening the authorization prompt in Discord...' }],
  }));

  connect();

  return {
    stop() {
      stopped = true;
      clearTimeout(reconnectTimer);
      try { sock?.destroy(); } catch {}
    },
  };
}
