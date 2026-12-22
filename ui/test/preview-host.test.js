// The window's side of a page preview (preview-host.js), with made-up frames.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { create } = require('../renderer/preview-host');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const settle = () => new Promise((r) => setImmediate(r));

function rig() {
  let hear;
  const asked = [];
  const made = [];
  const document = { createElement: (tag) => {
    const got = [];
    const frame = { tag, got, setAttribute() {}, contentWindow: { postMessage: (m) => got.push(structuredClone(m)) } };
    made.push(frame);
    return frame;
  } };
  const api = {
    feed: async (...a) => { asked.push(['feed', ...a]); return { ok: true, n: 1 }; },
    launcherIcon: async (k) => { asked.push(['icon', k]); return k === 'none' ? null : `data:${k}`; },
    pluginRpc: async (...a) => { asked.push(['rpc', ...a]); if (a[2] === 'bad') throw new Error('refused'); return { ok: true }; },
  };
  const host = create({ api, document, listen: (fn) => { hear = fn; } });
  const say = (frame, data) => hear({ source: frame.contentWindow, data });
  return { host, asked, made, say, stranger: (data) => hear({ source: { postMessage: () => assert.fail('answered a stranger') }, data }) };
}
const page = (id = 'a') => ({ id, tiles: [] });

test('AC-8.4.4 state set before the frame is ready is sent once, the latest', () => {
  const { host, say } = rig();
  const p = host.open();
  p.update({ page: page('a'), sensors: 1 });
  p.update({ page: page('b') });
  p.update({ system: { audio: 1 } });
  assert.equal(p.frame.got.length, 0);
  say(p.frame, { type: 'preview-ready' });
  assert.deepEqual(p.frame.got, [{ type: 'state', page: page('b'), sensors: 1, system: { audio: 1 } }]);
});

test('AC-8.4.3 redrawing with nothing changed sends nothing and makes no frame', () => {
  const { host, say, made } = rig();
  const p = host.open();
  p.update({ page: page() });
  say(p.frame, { type: 'preview-ready' });
  for (let i = 0; i < 10; i++) p.update({ page: page(), sensors: i }, { changed: true });
  assert.deepEqual([p.frame.got.length, made.length], [1, 1]);
  p.update({ page: page('b') }, { changed: true });
  p.update({ page: page('b'), sensors: 9 });
  assert.equal(p.frame.got.length, 3, 'a new page is sent, and so are new readings when asked for');
});

test('a frame that loads again is told everything again', () => {
  const { host, say } = rig();
  const p = host.open();
  p.update({ page: page() });
  say(p.frame, { type: 'preview-ready' });
  p.update({ sensors: 5 });
  say(p.frame, { type: 'preview-ready' });
  assert.deepEqual(p.frame.got.at(-1), { type: 'state', page: page(), sensors: 5 });
});

test('AC-8.4.1 web data, icons and plugin requests are answered, to the frame that asked', async () => {
  const { host, say, asked } = rig();
  const p = host.open();
  const other = host.open();
  for (const x of [p, other]) say(x.frame, { type: 'preview-ready' });
  say(p.frame, { type: 'need-feed', name: 'news', params: { a: 1 }, key: 'k', fresh: true });
  say(p.frame, { type: 'need-icon', key: 'firefox' });
  say(p.frame, { type: 'need-icon', key: 'none' });
  say(p.frame, { type: 'plugin-rpc', rid: 1, id: 'x', tile: 't', op: 'get' });
  say(p.frame, { type: 'plugin-rpc', rid: 2, id: 'x', tile: 't', op: 'bad' });
  await settle();
  assert.deepEqual(asked[0], ['feed', 'news', { a: 1 }, { fresh: true }]);
  assert.deepEqual(p.frame.got, [
    { type: 'state', feeds: { k: { ok: true, n: 1 } } }, { type: 'state', icons: { firefox: 'data:firefox' } },
    { type: 'plugin-reply', rid: 1, result: { ok: true } }, { type: 'plugin-reply', rid: 2, result: { ok: false, error: 'refused' } }]);
  assert.equal(other.frame.got.length, 0);
});

test('AC-8.4.2 a frame this module did not open is ignored', async () => {
  const { host, asked, stranger } = rig();
  host.open();
  for (const type of ['need-feed', 'need-icon', 'plugin-rpc', 'preview-ready', 'constructor', undefined]) stranger({ type, key: 'k', name: 'news' });
  await settle();
  assert.deepEqual(asked, []);
});

test('a source that fails leaves the window standing', async () => {
  const { host, say } = rig();
  const p = host.open();
  say(p.frame, { type: 'need-icon', key: { toString() { throw new Error('no'); } } });
  await settle();
  assert.equal(p.frame.got.length, 0);
});

test('both windows have it, and nobody speaks to a preview past it', () => {
  const R = path.join(__dirname, '..', 'renderer');
  for (const page of ['index.html', 'dashboard.html']) {
    const html = fs.readFileSync(path.join(R, page), 'utf8');
    assert.ok(html.indexOf('"preview-host.js"') > 0 && html.indexOf('"preview-host.js"') < html.indexOf('"page-preview.js"'), page);
  }
  for (const f of fs.readdirSync(R).filter((n) => n.endsWith('.js') && n !== 'preview-host.js'))
    assert.doesNotMatch(fs.readFileSync(path.join(R, f), 'utf8'), /dashboard\.html\?preview['"=]|type: 'state'/, `${f}: use Previews.open()`);
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } }
  console.log(`preview-host: ${tests.length} passed`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
