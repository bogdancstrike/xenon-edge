// Feed freshness: one place decides, and "Try again" really tries.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { create } = require('../feed-store');

const MIN = 60000;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// A source that answers what it is told to, and a clock that stands still.
function rig(ttlMin = { news: 30, other: 30 }) {
  const r = { t: 1e9, asked: [], fail: '', n: 0, hold: null };
  const source = (name) => async (p) => {
    r.asked.push(name);
    if (r.hold) await r.hold;
    if (r.fail) throw Object.assign(new Error(r.fail), r.fail === 'timeout' ? { name: 'TimeoutError' } : {});
    return { n: ++r.n, p };
  };
  r.store = create({ sources: { news: source('news'), other: source('other') }, ttlMin, now: () => r.t });
  r.after = (ms) => { r.t += ms; };
  return r;
}

test('an answer is kept for the feed’s refresh time', async () => {
  const r = rig();
  assert.equal((await r.store.get('news', {})).n, 1);
  r.after(30 * MIN - 1);
  assert.equal((await r.store.get('news', {})).n, 1);
  r.after(1);
  assert.equal((await r.store.get('news', {})).n, 2);
});

test('AC-8.3.1 Try again asks the source again and shows its answer', async () => {
  const r = rig();
  r.fail = 'the service answered 500';
  assert.equal((await r.store.get('news', {})).error, 'the service answered 500');
  r.after(10000);
  r.fail = '';
  assert.equal((await r.store.get('news', {})).ok, false, 'the failure is remembered for a minute');
  const again = await r.store.get('news', {}, { fresh: true });
  assert.deepEqual([again.ok, again.n, r.asked.length], [true, 1, 2]);
  assert.equal((await r.store.get('news', {})).n, 1, 'and it is what is stored now');
});

test('a failure is tried again by itself after a minute', async () => {
  const r = rig();
  r.fail = 'timeout';
  const bad = await r.store.get('news', {});
  assert.deepEqual([bad.error, bad._feed.next], ['the service did not answer', MIN]);
  r.fail = ''; r.after(MIN);
  assert.equal((await r.store.get('news', {})).ok, true);
});

test('AC-8.3.2 tiles asking at the same moment share one request, also when trying again', async () => {
  const r = rig();
  let go; r.hold = new Promise((res) => { go = res; });
  const all = [r.store.get('news', {}), r.store.get('news', {}), r.store.get('news', {}, { fresh: true })];
  go();
  assert.deepEqual((await Promise.all(all)).map((x) => x.n), [1, 1, 1]);
  assert.equal(r.asked.length, 1);
  await r.store.get('news', { q: 'x' });
  assert.equal(r.asked.length, 2, 'other parameters are another question');
});

test('AC-8.3.3 the source goes away: the last good answer stays, with its age and the failure', async () => {
  const r = rig();
  await r.store.get('news', {});
  const at = r.t;
  r.after(30 * MIN); r.fail = 'offline';
  const v = await r.store.get('news', {});
  assert.deepEqual([v.ok, v.n, v._feed.at, v._feed.failed], [true, 1, at, true]);
  r.after(MIN); r.fail = '';
  const back = await r.store.get('news', {});
  assert.deepEqual([back.n, back._feed.failed], [2, false]);
});

test('AC-8.3.4 a tile’s own refresh time counts for its feed only', async () => {
  const r = rig();
  await r.store.get('news', { _ttlSec: 10 });
  await r.store.get('other', {});
  r.after(10000);
  assert.equal((await r.store.get('news', { _ttlSec: 10 })).n, 3);
  assert.equal((await r.store.get('other', {})).n, 2);
  await r.store.get('news', { _ttlSec: 1 });
  r.after(5000);
  assert.equal((await r.store.get('news', { _ttlSec: 1 })).n, 4, 'less than 5 s is not taken');
});

test('only named feeds exist', async () => {
  const r = rig();
  for (const name of ['nope', 'constructor', '__proto__']) assert.deepEqual(await r.store.get(name, {}), { ok: false, error: 'unknown feed' });
});

test('the least recently used answers are dropped, not all of them', async () => {
  const r = rig();
  await r.store.get('news', { i: 'mine' });
  for (let i = 0; i < 250; i++) { await r.store.get('other', { i }); await r.store.get('news', { i: 'mine' }); }
  assert.equal(r.asked.filter((x) => x === 'news').length, 1);
});

// The panel's side (dashboard.js), with the store behind it.
function panel(r) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'dashboard.js'), 'utf8');
  const cut = src.slice(src.indexOf('// ------------------------------------------------------------ web feeds'), src.indexOf('// ----------------------------------------------------------- launcher icons'));
  const ctx = { PREVIEW: false, renders: 0, render: () => { ctx.renders++; }, Date: { now: () => r.t }, Map, JSON, Promise,
    api: { feed: (n, p, o) => r.store.get(n, p, o) } };
  vm.runInNewContext(`${cut}\nthis.p = { feed, feedMeta, feedRetry, weather };`, ctx);
  return { ...ctx.p, ctx };
}
const settle = () => new Promise((res) => setImmediate(res));

test('AC-8.3.1 the button on the tile reaches the source', async () => {
  const r = rig();
  const p = panel(r);
  r.fail = 'the service answered 500';
  assert.equal(p.feed('news', {}), null, 'nothing yet: the tile shows it is loading');
  await settle();
  assert.equal(p.feed('news', {}).ok, false);
  r.after(10000); r.fail = '';
  p.feed('news', {}); await settle();
  assert.equal(r.asked.length, 1, 'drawing again does not ask again');
  p.feedRetry('news', {}); p.feed('news', {}); await settle();
  assert.equal(p.feed('news', {}).ok, true);
  assert.equal(r.asked.length, 2);
});

test('AC-8.3.3 the tile is told the age and that the refresh failed', async () => {
  const r = rig();
  const p = panel(r);
  p.feed('news', {}); await settle();
  const at = r.t;
  assert.deepEqual({ ...p.feedMeta('news', {}) }, { at, offline: false, stale: false });
  r.fail = 'offline';
  r.after(30 * MIN); p.feed('news', {}); await settle();
  assert.equal(p.feed('news', {}).n, 1);
  assert.deepEqual({ ...p.feedMeta('news', {}) }, { at, offline: true, stale: false });
  r.after(32 * MIN);
  assert.equal(p.feedMeta('news', {}).stale, true);
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } }
  console.log(`feed-store: ${tests.length} passed`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
