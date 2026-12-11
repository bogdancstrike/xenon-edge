'use strict';
// The Spotify and Slack providers against fake APIs: logins kept encrypted,
// state shaped for the tiles, actions sent as the services expect them.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SpotifyProvider, kitImg } = require('../providers/spotify');
const { SlackProvider, APP_MANIFEST } = require('../providers/slack');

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
  const bad = assert.rejects(sp.login(), /refused/);
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise((r) => setTimeout(r, 20));
  await fetch('http://127.0.0.1:43821/callback?code=EVIL&state=forged').then((r) => r.text());
  await bad;
  assert.strictEqual(sp.server, null, 'the loopback server is gone');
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
  assert.strictEqual(fs.readFileSync(path.join(dir, 'token.bin')).toString(), `enc:${TOKEN}`);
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

t('slack: the app manifest asks for user scopes only', () => {
  assert.ok(Array.isArray(APP_MANIFEST.oauth_config.scopes.user));
  assert.ok(!APP_MANIFEST.oauth_config.scopes.bot);
});

(async () => {
  for (const [name, fn] of tests) {
    try { if (process.env.V) console.log(`.. ${name}`); await fn(); n++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exit(1); }
  }
  console.log(`services: ${n} passed`);
})();
