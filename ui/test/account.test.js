// A signed-in account (providers/account.js) and the three that use it,
// against a made-up service and clock.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Account } = require('../providers/account');
const { SpotifyProvider } = require('../providers/spotify');
const { SlackProvider } = require('../providers/slack');
const { YouTubeProvider } = require('../providers/youtube');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(`enc:${s}`), decryptString: (b) => b.toString().replace(/^enc:/, '') };
const answer = (status, body = {}, headers = {}) => ({ ok: status < 300, status, headers: { get: (k) => headers[k] || null }, json: async () => body, text: async () => JSON.stringify(body) });
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await tick(10); assert.ok(fn(), 'it never happened'); };

function rig(Kind, { serve = () => answer(200), signedIn = true, ...more } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-acc-'));
  const r = { at: 1_700_000_000_000, sent: [], opened: [], dir, serve };
  r.a = new Kind({
    dataDir: dir, safeStorage: safe, now: () => r.at, openExternal: (u) => r.opened.push(new URL(u)), limitMs: 60,
    builtIn: { clientId: '1.2', clientSecret: '' },
    fetchImpl: (url, init) => { r.sent.push(String(url)); return Promise.resolve(r.serve(String(url), init)); }, ...more,
  });
  if (signedIn) { r.a.tok = { access: 'A', refresh: 'R', expires: r.at + 1e9, kind: 'oauth' }; r.a.saveTok(); r.a.st.authenticated = true; }
  r.kept = () => fs.existsSync(path.join(dir, 'token.bin'));
  return r;
}
class Plain extends Account {
  constructor(o) { super(o, { name: 'Test', client: 'none', everyMs: 1000, config: { clientId: '' }, state: { n: 0 }, lost: /invalid_grant/ }); this.noClient = 'no app'; }
  reset() { Object.assign(this.st, { authenticated: false, n: 0, error: '' }); }
  async signIn() {
    const got = await this.browser({ pathname: '/cb', url: (q) => `https://test.example/?${new URLSearchParams(q)}` });
    return got && { access: `for ${got.code}`, refresh: 'R', expires: this.expiresIn(3600) };
  }
  async renew(t) { const j = await this.form('https://test.example/token', { grant_type: 'refresh_token', refresh_token: t.refresh }); return { access: j.access_token, expires: this.expiresIn(3600) }; }
  async update() { await this.fresh(); await this.request('https://test.example/me'); this.st.n++; }
}
const approve = (u, code = 'OK') => fetch(`${u.searchParams.get('redirect_uri')}?${new URLSearchParams({ code, state: u.searchParams.get('state') })}`).then((x) => x.text());

for (const Kind of [Plain, SpotifyProvider, SlackProvider, YouTubeProvider]) {
  test(`AC-8.7.1 ${Kind.name}: a request nobody answers ends, and the next poll runs`, async () => {
    const r = rig(Kind, { serve: () => new Promise(() => {}) });
    await r.a.poll();
    assert.match(r.a.snapshot().error, /did not answer in time/);
    const before = r.sent.length;
    await r.a.poll();
    assert.ok(r.sent.length > before, 'asked again');
  });
  test(`AC-8.7.2 ${Kind.name}: after a 429 nothing is sent until the time is up`, async () => {
    const r = rig(Kind, { serve: () => answer(429, {}, { 'retry-after': '30' }) });
    await r.a.poll();
    const { length } = r.sent;
    r.at += 29000;
    await r.a.poll();
    await assert.rejects(r.a.request('https://test.example/like'), /slow down/);
    assert.equal(r.sent.length, length);
    r.at += 1001;
    r.serve = () => answer(200, { ok: true });
    await r.a.poll();
    assert.ok(r.sent.length > length);
  });
}

test('how long: seconds, a date, or half a minute when it does not say', async () => {
  for (const [header, ms] of [['7', 7000], [new Date(1_700_000_000_000 + 90000).toUTCString(), 90000], [undefined, 30000]]) {
    const r = rig(Plain, { serve: () => answer(429, {}, { 'retry-after': header }) });
    await r.a.poll();
    assert.equal(r.a.quietUntil - r.at, ms);
  }
});

test('AC-8.7.3 cancelled, then approved: still signed out', async () => {
  const r = rig(Plain, { signedIn: false });
  const done = r.a.login();
  await until(() => r.opened.length);
  assert.equal(r.a.snapshot().authorizing, true);
  r.a.cancelLogin();
  await approve(r.opened[0]).catch(() => {});   // its server is gone
  assert.equal(await done, false, 'whoever asked is answered');
  assert.deepEqual([r.a.tok, r.kept(), r.a.snapshot().authenticated, r.a.snapshot().authorizing], [null, false, false, false]);
});

test('cancelled while the code is being exchanged: the tokens are dropped', async () => {
  let give;
  const r = rig(SpotifyProvider, { signedIn: false, serve: () => new Promise((ok) => { give = () => ok(answer(200, { access_token: 'LATE', refresh_token: 'L' })); }) });
  const done = r.a.login();
  await until(() => r.opened.length);
  await approve(r.opened[0]);
  await until(() => give);
  await r.a.logout();
  give();
  assert.equal(await done, false);
  assert.deepEqual([r.a.tok, r.kept()], [null, false]);
});

test('a second sign-in ends the first', async () => {
  const r = rig(Plain, { signedIn: false });
  r.a.kick = () => {};
  const first = r.a.login();
  await until(() => r.opened.length === 1);
  const second = r.a.login();
  await until(() => r.opened.length === 2);
  assert.equal(await first, false);
  assert.equal(r.a.snapshot().authorizing, true, 'the first one ending does not end the second');
  await approve(r.opened[1], 'TWO');
  assert.equal(await second, true);
  assert.equal(r.a.tok.access, 'for TWO');
  assert.ok(r.kept());
});

test('calls at once share one renewal', async () => {
  const r = rig(SlackProvider, { serve: async (url) => { await tick(5); return url.includes('oauth') ? answer(200, { ok: true, access_token: 'N', refresh_token: 'R2', expires_in: 100 }) : answer(200, { ok: true }); } });
  r.a.tok.expires = r.at - 1;
  await Promise.all([r.a.call('a'), r.a.call('b'), r.a.call('c')]);
  assert.equal(r.sent.filter((u) => u.includes('oauth')).length, 1);
  assert.deepEqual([r.a.tok.access, r.a.tok.refresh], ['N', 'R2']);
});

test('signed out during a renewal: the new tokens are not kept', async () => {
  let give;
  const r = rig(Plain, { serve: () => new Promise((ok) => { give = () => ok(answer(200, { access_token: 'N' })); }) });
  r.a.tok.expires = 0; r.a.tok.access = '';
  const poll = r.a.poll();
  await until(() => give);
  await r.a.logout();
  give();
  await poll;
  assert.deepEqual([r.a.tok, r.kept(), r.a.snapshot()], [null, false, { ...r.a.snapshot(), n: 0, error: '', authenticated: false }]);
});

test('a sign-in the service ended is forgotten, and says so', async () => {
  const r = rig(Plain, { serve: () => answer(400, { error: 'invalid_grant' }) });
  r.a.tok.access = '';
  await assert.rejects(r.a.fresh(), /sign in again/);
  assert.deepEqual([r.a.tok, r.kept()], [null, false]);
  const down = rig(Plain, { serve: () => answer(503) });
  down.a.tok.access = '';
  await assert.rejects(down.a.fresh(), /503/);
  assert.ok(down.kept(), 'a service that is down does not sign anyone out');
});

test('a tile opened before signing in is polled once signed in', async () => {
  const r = rig(SlackProvider, { signedIn: false, serve: () => answer(200, { ok: true }) });
  r.a.start();
  await r.a.poll();
  assert.deepEqual([r.sent.length, !!r.a.timer], [0, true]);
  r.a.token = 'xoxp-1';
  await r.a.poll();
  r.a.stop();
  assert.ok(r.sent.length > 0);
});

test('tokens and settings from before still load', () => {
  for (const Kind of [SpotifyProvider, SlackProvider, YouTubeProvider]) {
    const { dir } = rig(Kind);
    fs.writeFileSync(path.join(dir, 'config.json'), '{"clientId":"mine"}');
    const again = new Kind({ dataDir: dir, safeStorage: safe, builtIn: { clientId: 'x' } });
    assert.deepEqual([again.tok.refresh, again.client().clientId, again.snapshot().configured], ['R', 'mine', true], Kind.name);
  }
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } }
  console.log(`account: ${tests.length} passed`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
