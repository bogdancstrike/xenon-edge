'use strict';
// The Spotify and Slack providers against fake APIs: logins kept encrypted,
// state shaped for the tiles, actions sent as the services expect them.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SpotifyProvider, kitImg } = require('../providers/spotify');
const { SlackProvider, APP_MANIFEST, CREATE_URL } = require('../providers/slack');
const { YouTubeProvider, videoIdFrom } = require('../providers/youtube');
const oauth = require('../providers/oauth');

let n = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'xe-svc-'));
const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(`enc:${s}`), decryptString: (b) => b.toString().replace(/^enc:/, '') };
const json = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] || null },
  json: async () => body, text: async () => (body === undefined ? '' : JSON.stringify(body)), arrayBuffer: async () => new ArrayBuffer(4),
});

// ------------------------------------------------------------ Spotify

function fakeSpotify(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method || 'GET'} ${u.pathname}`;
    calls.push({ key, url, init });
    const h = routes[key];
    if (!h) return json(404, { error: { message: `no route ${key}` } });
    return h(u, init, calls);
  };
  return { fetchImpl, calls };
}

t('spotify: client id is checked and a change drops the login', () => {
  const dir = tmp();
  const sp = new SpotifyProvider({ dataDir: dir, safeStorage: safe });
  assert.throws(() => sp.setConfig({ clientId: 'nope' }), /32 characters/);
  sp.setConfig({ clientId: 'a'.repeat(32) });
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).clientId, 'a'.repeat(32));
  sp.tok = { access: 'x', refresh: 'r', expires: Date.now() + 1e6 };
  sp.saveTok();
  sp.st.authenticated = true;
  assert.ok(fs.readFileSync(path.join(dir, 'token.bin')).toString().startsWith('enc:'), 'token is stored encrypted');
  sp.setConfig({ clientId: 'b'.repeat(32) });
  assert.strictEqual(sp.st.authenticated, false);
  assert.ok(!fs.existsSync(path.join(dir, 'token.bin')));
});

t('spotify: kit images only from Spotify\'s CDN', () => {
  assert.ok(kitImg('https://i.scdn.co/image/abc').startsWith('edgeline-plugin://kit/spotify-img?u='));
  assert.ok(kitImg('https://mosaic.scdn.co/640/x').length > 0);
  assert.strictEqual(kitImg('https://evil.example/x.jpg'), '');
  assert.strictEqual(kitImg('http://i.scdn.co/x'), '');
});

t('spotify: poll refreshes the token and shapes likes, queue and playlists', async () => {
  const { fetchImpl, calls } = fakeSpotify({
    'POST /api/token': (_u, init) => {
      assert.ok(String(init.body).includes('grant_type=refresh_token'));
      return json(200, { access_token: 'A2', expires_in: 3600 });
    },
    'GET /v1/me': () => json(200, { display_name: 'Ana', product: 'premium' }),
    'GET /v1/me/player': () => json(200, { device: { id: 'd1', name: 'Desk', type: 'Computer', volume_percent: 60 }, item: { id: 't1', uri: 'spotify:track:t1', name: 'Song', type: 'track' } }),
    'GET /v1/me/tracks/contains': (u) => { assert.strictEqual(u.searchParams.get('ids'), 't1'); return json(200, [true]); },
    'GET /v1/me/player/queue': () => json(200, { queue: [{ name: 'Next one', artists: [{ name: 'X' }, { name: 'Y' }], album: { images: [{ url: 'https://i.scdn.co/image/q', width: 64 }] }, uri: 'spotify:track:q' }] }),
    'GET /v1/me/playlists': () => json(200, { items: [{ name: 'Mix', tracks: { total: 12 }, images: [{ url: 'https://mosaic.scdn.co/640/p', width: 640 }], uri: 'spotify:playlist:p' }, null] }),
  });
  const sp = new SpotifyProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl });
  sp.cfg.clientId = 'c'.repeat(32);
  sp.tok = { access: '', refresh: 'R', expires: 0 };
  sp.st.authenticated = true;
  await sp.poll();
  const st = sp.snapshot();
  assert.strictEqual(st.error, '');
  assert.strictEqual(st.user.name, 'Ana');
  assert.strictEqual(st.premium, true);
  assert.strictEqual(st.liked, true);
  assert.strictEqual(st.device.name, 'Desk');
  assert.strictEqual(st.queue[0].title, 'Next one');
  assert.strictEqual(st.queue[0].artist, 'X, Y');
  assert.ok(st.queue[0].art.startsWith('edgeline-plugin://kit/spotify-img'));
  assert.strictEqual(st.playlists.length, 1);
  assert.strictEqual(st.playlists[0].sub, '12 songs');
  assert.ok(calls.filter((c) => c.key.startsWith('GET /v1')).every((c) => c.init.headers.Authorization === 'Bearer A2'));
});

t('spotify: like toggles, playlists play by context, 401 retries once', async () => {
  let unauthorizedOnce = true;
  const { fetchImpl, calls } = fakeSpotify({
    'POST /api/token': () => json(200, { access_token: 'NEW', expires_in: 3600 }),
    'PUT /v1/me/tracks': () => {
      if (unauthorizedOnce) { unauthorizedOnce = false; return json(401, { error: { message: 'expired' } }); }
      return json(200, undefined);
    },
    'DELETE /v1/me/tracks': () => json(200, undefined),
    'PUT /v1/me/player/play': (_u, init) => { assert.deepStrictEqual(JSON.parse(init.body), { context_uri: 'spotify:playlist:p' }); return json(204); },
  });
  const sp = new SpotifyProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl });
  sp.cfg.clientId = 'c'.repeat(32);
  sp.tok = { access: 'OLD', refresh: 'R', expires: Date.now() + 1e6 };
  sp.st.authenticated = true;
  sp.st.track = { id: 't9' };
  sp.st.liked = false;
  assert.strictEqual(await sp.act('spotify.like', {}), true);
  assert.strictEqual(sp.st.liked, true);
  assert.ok(calls.some((c) => c.key === 'POST /api/token'), 'refreshed after the 401');
  assert.strictEqual(await sp.act('spotify.like', {}), false);
  sp.st.playlists = [{ uri: 'spotify:playlist:p' }];
  assert.strictEqual(await sp.act('spotify.playList', { index: 0 }), true);
  await assert.rejects(sp.act('spotify.playList', { index: 5 }), /no such playlist/);
  await assert.rejects(sp.act('spotify.nope', {}), /unknown/);
});

t('spotify: Premium-only answers read as such', async () => {
  const { fetchImpl } = fakeSpotify({ 'POST /v1/me/player/next': () => json(403, { error: { message: 'Player command failed: Premium required' } }) });
  const sp = new SpotifyProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl });
  sp.tok = { access: 'A', refresh: 'R', expires: Date.now() + 1e6 };
  sp.st.authenticated = true;
  await assert.rejects(sp.act('spotify.playQueue', { index: 0 }), /only with Premium/);
  assert.strictEqual(sp.st.premium, false);
});

t('spotify: login runs PKCE through the loopback redirect and rejects a forged state', async () => {
  const opened = [];
  const { fetchImpl, calls } = fakeSpotify({
    'POST /api/token': (_u, init) => {
      const f = new URLSearchParams(init.body);
      assert.strictEqual(f.get('grant_type'), 'authorization_code');
      assert.strictEqual(f.get('code'), 'CODE1');
      assert.strictEqual(f.get('redirect_uri'), 'http://127.0.0.1:43821/callback');
      assert.ok(f.get('code_verifier').length >= 43);
      return json(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600 });
    },
    'GET /v1/me': () => json(200, { display_name: 'Ana', product: 'free' }),
  });
  const sp = new SpotifyProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl, openExternal: (u) => opened.push(u) });
  sp.setConfig({ clientId: 'd'.repeat(32) });
  sp.poll = async () => {};
  const done = sp.login();
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise((r) => setTimeout(r, 20));
  const auth = new URL(opened[0]);
  assert.strictEqual(auth.hostname, 'accounts.spotify.com');
  assert.strictEqual(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(auth.searchParams.get('scope').includes('user-library-modify'));
  const state = auth.searchParams.get('state');
  const page = await fetch(`http://127.0.0.1:43821/callback?code=CODE1&state=${encodeURIComponent(state)}`).then((r) => r.text());
  assert.ok(page.includes('connected'));
  assert.strictEqual(await done, true);
  assert.strictEqual(sp.st.authenticated, true);
  assert.strictEqual(sp.st.premium, false);
  assert.strictEqual(sp.tok.refresh, 'RT');
  assert.ok(calls.some((c) => c.key === 'POST /api/token'));
  // A callback with the wrong state is refused.
  opened.length = 0;
  const bad = assert.rejects(sp.login(), /did not match/);
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise((r) => setTimeout(r, 20));
  await fetch('http://127.0.0.1:43821/callback?code=EVIL&state=forged').then((r) => r.text());
  await bad;
  assert.strictEqual(sp.pending, null, 'the sign-in is over');
  await assert.rejects(fetch('http://127.0.0.1:43821/callback'), 'the loopback server is gone');
});

// ------------------------------------------------------------ Slack

function fakeSlack(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const m = u.pathname.replace('/api/', '');
    const params = init.method === 'POST' ? new URLSearchParams(init.body) : u.searchParams;
    calls.push({ m, params, init });
    const h = routes[m];
    return json(200, h ? h(params) : { ok: false, error: 'unknown_method' });
  };
  return { fetchImpl, calls };
}
const TOKEN = `xoxp-${'1'.repeat(10)}-${'2'.repeat(10)}-abcdef`;

t('slack: bad tokens are refused before saving, good ones are checked and encrypted', async () => {
  const dir = tmp();
  const { fetchImpl } = fakeSlack({ 'auth.test': () => ({ ok: true, user_id: 'U1', user: 'ana', team: 'Acme', team_id: 'T1', url: 'https://acme.slack.com/' }) });
  const sk = new SlackProvider({ dataDir: dir, safeStorage: safe, fetchImpl });
  await assert.rejects(sk.setConfig({ token: 'xoxb-bot-token-here-123456789' }), /xoxp-/);
  const cfg = await sk.setConfig({ token: TOKEN });
  assert.strictEqual(cfg.tokenSet, true);
  assert.ok(cfg.manifest.includes('users.profile:write'));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'token.bin')).toString().replace(/^enc:/, '')), { access: TOKEN, kind: 'pasted' }, 'kept encrypted');
  assert.strictEqual(sk.snapshot().team, 'Acme');
  const { fetchImpl: deny } = fakeSlack({ 'auth.test': () => ({ ok: false, error: 'invalid_auth' }) });
  const sk2 = new SlackProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl: deny });
  await assert.rejects(sk2.setConfig({ token: TOKEN }), /refused the token/);
  assert.strictEqual(sk2.token, '', 'a refused token is not kept');
});

t('slack: poll shapes status, presence, snooze, mentions and unread DMs', async () => {
  const now = 1_700_000_000_000;
  const { fetchImpl } = fakeSlack({
    'auth.test': () => ({ ok: true, user_id: 'U1', user: 'ana', team: 'Acme', team_id: 'T1' }),
    'users.profile.get': () => ({ ok: true, profile: { status_text: 'Lunch', status_emoji: ':knife_fork_plate:', status_expiration: 1_700_003_600 } }),
    'users.getPresence': () => ({ ok: true, presence: 'away', manual_away: true }),
    'dnd.info': () => ({ ok: true, dnd_enabled: true, snooze_enabled: true, snooze_endtime: 1_700_001_800 }),
    'search.messages': (q) => {
      assert.strictEqual(q.get('query'), '<@U1>');
      return { ok: true, messages: { matches: [{ username: 'bo', channel: { id: 'C9', name: 'design' }, text: 'hey <@U1> see <#C2|general> &amp; <https://x.io|this>', ts: '1700000000.0001', permalink: 'https://acme.slack.com/x' }] } };
    },
    'conversations.list': () => ({ ok: true, channels: [{ id: 'D1', is_im: true, user: 'U7' }, { id: 'D2', is_im: true, user: 'U8' }] }),
    'conversations.info': (q) => ({ ok: true, channel: { id: q.get('channel'), unread_count_display: q.get('channel') === 'D1' ? 3 : 0 } }),
    'users.info': () => ({ ok: true, user: { profile: { display_name: 'Cara' } } }),
  });
  const sk = new SlackProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl, now: () => now });
  sk.token = TOKEN;
  await sk.poll(true);
  const st = sk.snapshot();
  assert.strictEqual(st.error, '');
  assert.deepStrictEqual(st.status, { emoji: ':knife_fork_plate:', text: 'Lunch', expires: 1_700_003_600_000 });
  assert.strictEqual(st.presence, 'away');
  assert.strictEqual(st.manualAway, true);
  assert.strictEqual(st.dnd.snoozed, true);
  assert.strictEqual(st.dnd.until, 1_700_001_800_000);
  assert.strictEqual(st.mentions[0].where, '#design');
  assert.strictEqual(st.mentions[0].text, 'hey @someone see #general & this');
  assert.deepStrictEqual(st.dms, [{ id: 'D1', who: 'Cara', count: 3 }]);
  assert.strictEqual(st.unread, 3);
});

t('slack: actions send what Slack expects; open builds only Slack deep links', async () => {
  const now = 1_700_000_000_000;
  const opened = [];
  const { fetchImpl, calls } = fakeSlack({
    'users.profile.set': () => ({ ok: true }),
    'users.setPresence': () => ({ ok: true }),
    'dnd.setSnooze': () => ({ ok: true, snooze_endtime: 1_700_003_600 }),
    'dnd.endSnooze': () => ({ ok: false, error: 'snooze_not_active' }),
  });
  const sk = new SlackProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl, now: () => now, openExternal: (u) => opened.push(u) });
  sk.token = TOKEN;
  sk.me = { id: 'U1', teamId: 'T1' };
  await sk.act('slack.status', { emoji: ':headphones:', text: 'Focus', minutes: 60 });
  assert.deepStrictEqual(JSON.parse(calls[0].params.get('profile')), { status_text: 'Focus', status_emoji: ':headphones:', status_expiration: 1_700_003_600 });
  await sk.act('slack.status', { emoji: 'javascript:alert(1)', text: 'x', minutes: 0 });
  assert.strictEqual(JSON.parse(calls[1].params.get('profile')).status_emoji, '', 'only :code: emoji');
  await sk.act('slack.presence', { away: true });
  assert.strictEqual(calls[2].params.get('presence'), 'away');
  await sk.act('slack.snooze', { minutes: 99999 });
  assert.strictEqual(calls[3].params.get('num_minutes'), '1440');
  assert.strictEqual(await sk.act('slack.endSnooze', {}), true, 'not snoozing is fine');
  sk.st.mentions = [{ channel: 'C9' }];
  await sk.act('slack.open', { kind: 'mention', index: 0 });
  assert.deepStrictEqual(opened, ['slack://channel?team=T1&id=C9']);
  sk.st.mentions = [{ channel: 'C9&x=1' }];
  await assert.rejects(sk.act('slack.open', { kind: 'mention', index: 0 }), /nothing to open/);
});

t('slack: the app manifest asks for user scopes only, with PKCE and rotation', () => {
  assert.ok(Array.isArray(APP_MANIFEST.oauth_config.scopes.user));
  assert.ok(!APP_MANIFEST.oauth_config.scopes.bot, 'desktop redirects may not ask for bot scopes');
  assert.strictEqual(APP_MANIFEST.oauth_config.pkce_enabled, true);
  assert.deepStrictEqual(APP_MANIFEST.oauth_config.redirect_urls, ['http://localhost:43822/slack']);
  assert.strictEqual(APP_MANIFEST.settings.token_rotation_enabled, true);
  const u = new URL(CREATE_URL);
  assert.strictEqual(u.origin + u.pathname, 'https://api.slack.com/apps');
  assert.deepStrictEqual(JSON.parse(u.searchParams.get('manifest_json')), APP_MANIFEST);
});

t('slack: sign-in through the browser with PKCE, renewal, and sign-out revokes', async () => {
  let now = 1_700_000_000_000;
  const opened = [];
  const { fetchImpl, calls } = fakeSlack({
    'oauth.v2.access': (f) => {
      assert.strictEqual(f.get('client_secret'), null, 'no secret');
      assert.strictEqual(f.get('client_id'), '111111.222222');
      if (f.get('grant_type') === 'refresh_token') {
        assert.strictEqual(f.get('refresh_token'), 'xoxe-1-R1');
        return { ok: true, access_token: 'xoxe.xoxp-NEW', refresh_token: 'xoxe-1-R2', expires_in: 43200, token_type: 'user' };
      }
      assert.strictEqual(f.get('code'), 'SCODE');
      assert.strictEqual(f.get('redirect_uri'), 'http://localhost:43822/slack');
      assert.ok(f.get('code_verifier').length >= 43);
      return { ok: true, team: { id: 'T1', name: 'Acme' }, authed_user: { id: 'U1', access_token: 'xoxe.xoxp-OLD', refresh_token: 'xoxe-1-R1', expires_in: 43200, token_type: 'user' } };
    },
    'auth.test': () => ({ ok: true, user_id: 'U1', user: 'ana', team: 'Acme', team_id: 'T1' }),
    'users.profile.get': () => ({ ok: true, profile: {} }),
    'auth.revoke': () => ({ ok: true, revoked: true }),
  });
  const dir = tmp();
  const sk = new SlackProvider({ dataDir: dir, safeStorage: safe, fetchImpl, now: () => now, openExternal: (u) => opened.push(u), builtIn: { clientId: '111111.222222' } });
  assert.strictEqual(sk.publicConfig().ready, true, 'the built-in app is enough');
  sk.poll = async () => {};
  const done = sk.login();
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise((r) => setTimeout(r, 20));
  const auth = new URL(opened[0]);
  assert.strictEqual(auth.origin + auth.pathname, 'https://slack.com/oauth/v2/authorize');
  assert.strictEqual(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(auth.searchParams.get('user_scope').includes('users.profile:write'));
  assert.strictEqual(auth.searchParams.get('scope'), null, 'no bot scopes');
  const page = await fetch(`http://127.0.0.1:43822/slack?code=SCODE&state=${auth.searchParams.get('state')}`).then((r) => r.text());
  assert.ok(page.includes('Slack is connected'));
  assert.strictEqual(await done, true);
  assert.strictEqual(sk.snapshot().team, 'Acme');
  assert.strictEqual(sk.tok.kind, 'oauth');
  assert.ok(fs.readFileSync(path.join(dir, 'token.bin')).toString().startsWith('enc:'), 'kept encrypted');
  // Twelve hours later the next call renews first, with the single-use refresh token.
  now += 13 * 3600 * 1000;
  await sk.call('users.profile.get');
  assert.strictEqual(sk.tok.access, 'xoxe.xoxp-NEW');
  assert.strictEqual(sk.tok.refresh, 'xoxe-1-R2');
  assert.strictEqual(calls.filter((c) => c.m === 'users.profile.get').pop().init.headers.Authorization, 'Bearer xoxe.xoxp-NEW');
  // A pasted token from before still loads.
  const old = tmp();
  fs.writeFileSync(path.join(old, 'token.bin'), `enc:${TOKEN}`);
  const sk2 = new SlackProvider({ dataDir: old, safeStorage: safe, fetchImpl, builtIn: { clientId: '' } });
  assert.strictEqual(sk2.token, TOKEN);
  assert.strictEqual(sk2.publicConfig().kind, 'pasted');
  await assert.rejects(sk2.login(), /no Slack app built in/);
  // Signing out tells Slack and forgets the tokens.
  await sk.act('slack.logout');
  assert.ok(calls.some((c) => c.m === 'auth.revoke'));
  assert.ok(!fs.existsSync(path.join(dir, 'token.bin')));
  assert.strictEqual(sk.snapshot().authenticated, false);
});

// ------------------------------------------------------------ YouTube (Google)

function fakeGoogle(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method || 'GET'} ${u.host}${u.pathname}`;
    calls.push({ key, u, init });
    const h = routes[key];
    return h ? h(u, init) : json(404, { error: { message: `no route ${key}` } });
  };
  return { fetchImpl, calls };
}

t('youtube: video ids only from YouTube addresses', () => {
  assert.strictEqual(videoIdFrom('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD'), 'dQw4w9WgXcQ');
  assert.strictEqual(videoIdFrom('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.strictEqual(videoIdFrom('https://evil.example/watch?v=dQw4w9WgXcQ'), '');
  assert.strictEqual(videoIdFrom('https://www.youtube.com/watch?v=short'), '');
  assert.strictEqual(videoIdFrom(''), '');
});

t('youtube: Google sign-in on any loopback port, likes, playlists and sign-out', async () => {
  const now = 1_700_000_000_000;
  const opened = [];
  let searches = 0;
  const { fetchImpl, calls } = fakeGoogle({
    'POST oauth2.googleapis.com/token': (_u, init) => {
      const f = new URLSearchParams(init.body);
      assert.strictEqual(f.get('client_id'), 'abc.apps.googleusercontent.com');
      assert.strictEqual(f.get('client_secret'), 'GOCSPX-x');
      if (f.get('grant_type') === 'refresh_token') return json(200, { access_token: 'GA2', expires_in: 3600 });
      assert.strictEqual(f.get('code'), 'GCODE');
      assert.ok(/^http:\/\/127\.0\.0\.1:\d+\/google$/.test(f.get('redirect_uri')));
      assert.ok(f.get('code_verifier').length >= 43);
      return json(200, { access_token: 'GA1', refresh_token: 'GR1', expires_in: 3600 });
    },
    'GET www.googleapis.com/youtube/v3/channels': () => json(200, { items: [{ snippet: { title: 'Ana', thumbnails: { default: { url: 'https://yt3.ggpht.com/a.jpg' } } } }] }),
    'GET www.googleapis.com/youtube/v3/playlists': () => json(200, { items: [{ id: 'PL1', snippet: { title: 'Road trip', thumbnails: { default: { url: 'https://i.ytimg.com/p.jpg' } } }, contentDetails: { itemCount: 12 } }] }),
    'GET www.googleapis.com/youtube/v3/videos/getRating': (u) => json(200, { items: [{ videoId: u.searchParams.get('id'), rating: u.searchParams.get('id') === 'dQw4w9WgXcQ' ? 'like' : 'none' }] }),
    'GET www.googleapis.com/youtube/v3/search': () => { searches++; return json(200, { items: [{ id: { videoId: 'AAAAAAAAAAA' } }] }); },
    'POST www.googleapis.com/youtube/v3/videos/rate': () => json(204),
    'POST oauth2.googleapis.com/revoke': () => json(200, {}),
  });
  const dir = tmp();
  const yt = new YouTubeProvider({ dataDir: dir, safeStorage: safe, fetchImpl, now: () => now, openExternal: (u) => opened.push(u),
    builtIn: { clientId: 'abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-x' } });
  yt.kick = () => {};
  const done = yt.login();
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise((r) => setTimeout(r, 20));
  const auth = new URL(opened[0]);
  assert.strictEqual(auth.host, 'accounts.google.com');
  assert.strictEqual(auth.searchParams.get('access_type'), 'offline');
  assert.strictEqual(auth.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');
  const back = new URL(auth.searchParams.get('redirect_uri'));
  back.searchParams.set('code', 'GCODE');
  back.searchParams.set('state', auth.searchParams.get('state'));
  assert.ok((await fetch(back).then((r) => r.text())).includes('YouTube is connected'));
  assert.strictEqual(await done, true);
  assert.deepStrictEqual(yt.snapshot().user, { name: 'Ana', avatar: 'https://yt3.ggpht.com/a.jpg' });
  await yt.poll();
  assert.deepStrictEqual(yt.snapshot().playlists, [{ id: 'PL1', title: 'Road trip', sub: '12 songs', art: 'https://i.ytimg.com/p.jpg' }]);
  // The song from the player's address: no search needed.
  assert.deepStrictEqual(await yt.act('youtube.track', { title: 'Never', artist: 'Rick', url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ' }), { rating: 'like', id: 'dQw4w9WgXcQ', searched: false });
  assert.strictEqual(searches, 0);
  // No address: one search, then cached.
  await yt.act('youtube.track', { title: 'Golden', artist: 'Sora' });
  await yt.act('youtube.track', { title: 'Golden', artist: 'Sora' });
  assert.strictEqual(searches, 1);
  await assert.rejects(yt.act('youtube.rate', { rating: 'dislike', id: 'AAAAAAAAAAA' }), /Confirm/);
  await assert.rejects(yt.act('youtube.rate', { rating: 'dislike', id: 'stale', confirmed: true }), /changed/);
  assert.strictEqual(await yt.act('youtube.rate', { rating: 'dislike', id: 'AAAAAAAAAAA', confirmed: true }), 'dislike');
  const rate = calls.filter((c) => c.key.endsWith('/videos/rate')).pop();
  assert.strictEqual(rate.u.searchParams.get('id'), 'AAAAAAAAAAA');
  assert.strictEqual(rate.u.searchParams.get('rating'), 'dislike');
  await yt.act('youtube.openList', { index: 0 });
  assert.strictEqual(opened.pop(), 'https://music.youtube.com/playlist?list=PL1');
  // Signing out revokes the grant at Google and forgets it here.
  await yt.act('youtube.logout');
  assert.ok(calls.some((c) => c.key === 'POST oauth2.googleapis.com/revoke' && c.u.searchParams.get('token') === 'GR1'));
  assert.ok(!fs.existsSync(path.join(dir, 'token.bin')));
});

t('youtube: a revoked Google grant signs out instead of failing forever', async () => {
  const { fetchImpl } = fakeGoogle({ 'POST oauth2.googleapis.com/token': () => json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }) });
  const yt = new YouTubeProvider({ dataDir: tmp(), safeStorage: safe, fetchImpl, builtIn: { clientId: 'abc.apps.googleusercontent.com' } });
  yt.tok = { access: '', refresh: 'GR', expires: 0 };
  yt.st.authenticated = true;
  await assert.rejects(yt.api('GET', '/channels'), /sign in again/);
  assert.strictEqual(yt.snapshot().authenticated, false);
  assert.throws(() => yt.setConfig({ clientId: 'nope' }), /googleusercontent/);
});

t('oauth: built-in clients come from the file; a forged state is refused', async () => {
  const f = path.join(tmp(), 'clients.json');
  fs.writeFileSync(f, JSON.stringify({ slack: { clientId: ' 1.2 ' } }));
  assert.deepStrictEqual(oauth.builtInClient('slack', f), { clientId: '1.2', clientSecret: '' });
  assert.deepStrictEqual(oauth.builtInClient('nothing', f), { clientId: '', clientSecret: '' });
  const { verifier, challenge } = oauth.pkce();
  assert.strictEqual(challenge, require('crypto').createHash('sha256').update(verifier).digest('base64url'));
  let url = '';
  const run = oauth.loopback({ state: 'S1', openExternal: (u) => { url = u; }, authUrl: (r) => r, brand: { name: 'Test' } });
  for (let i = 0; i < 50 && !url; i++) await new Promise((r) => setTimeout(r, 20));
  const denied = assert.rejects(run.promise, /not allowed/);
  await fetch(`${url}?error=access_denied&state=S1`).then((r) => r.text());
  await denied;
});

(async () => {
  for (const [name, fn] of tests) {
    try { if (process.env.V) console.log(`.. ${name}`); await fn(); n++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exit(1); }
  }
  console.log(`services: ${n} passed`);
})();
