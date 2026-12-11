// Xenon-Edge: the shared data states every feed-fed tile uses (widget-kit).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.style = {};
    this.listeners = {}; this._text = ''; this.className = ''; this.title = '';
    const el = this;
    this.classList = {
      add: (...c) => { const s = new Set(el.className.split(/\s+/).filter(Boolean)); c.forEach((x) => s.add(x)); el.className = [...s].join(' '); },
      contains: (c) => el.className.split(/\s+/).includes(c),
    };
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  append(...kids) { for (const k of kids) if (k != null) this.children.push(typeof k === 'string' ? Object.assign(new El('#text'), { _text: k }) : k); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  *walk() { yield this; for (const c of this.children) yield* c.walk(); }
  find(cls) { for (const e of this.walk()) if (e.classList.contains(cls)) return e; return null; }
}

const ctx = { console, Date, Math, Intl, JSON, document: { createElement: (t) => new El(t), createElementNS: (n, t) => new El(t) } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'widget-kit.js'), 'utf8'), ctx);
const K = ctx.EdgeWidgets.kit;

let n = 0;
const t = (name, fn) => { fn(); n++; };

t('waiting shows a skeleton, never a bare word', () => {
  const c = new El('div');
  K.withFeed(c, { feed: () => null }, 'x', {}, () => assert.fail('draw must not run'));
  assert.ok(c.find('skel') && c.classList.contains('is-waiting'));
  assert.strictEqual(c.textContent.trim(), '');
});

t('a failure says why in plain words and offers Try again', () => {
  const c = new El('div');
  let retried = null;
  K.withFeed(c, { feed: () => ({ ok: false, error: 'the service answered 404' }), feedRetry: (name, p) => { retried = [name, p]; } }, 'github', { repo: 'a/b' }, () => assert.fail());
  assert.ok(c.classList.contains('is-failed'));
  assert.match(c.textContent, /Not found\. Check the name/);
  assert.strictEqual(c.title, 'the service answered 404', 'raw reason kept for the curious');
  const b = c.find('fail-retry');
  assert.ok(b, 'Try again button');
  b.listeners.click[0]({ stopPropagation() {} });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(retried)), ['github', { repo: 'a/b' }]);
  assert.ok(b.classList.contains('busy'), 'spins while retrying');
});

t('no Try again where nothing can retry (editor preview without the hook)', () => {
  const c = new El('div');
  K.withFeed(c, { feed: () => ({ ok: false, error: 'x' }) }, 'n', {}, () => {});
  assert.strictEqual(c.find('fail-retry'), null);
});

t('good data draws; stale or offline data gets a chip with its age', () => {
  const fresh = new El('div');
  K.withFeed(fresh, { feed: () => ({ ok: true, v: 1 }), feedMeta: () => ({ at: Date.now(), stale: false, offline: false }) }, 'n', {}, (f) => fresh.append(String(f.v)));
  assert.strictEqual(fresh.textContent, '1');
  assert.strictEqual(fresh.find('stale-chip'), null);
  const off = new El('div');
  K.withFeed(off, { feed: () => ({ ok: true }), feedMeta: () => ({ at: Date.now() - 12 * 60000, stale: false, offline: true }) }, 'n', {}, () => {});
  const chip = off.find('stale-chip');
  assert.ok(chip && chip.classList.contains('offline'));
  assert.match(chip.textContent, /12 min/);
  assert.match(chip.title, /Could not refresh/);
  const old = new El('div');
  K.withFeed(old, { feed: () => ({ ok: true }), feedMeta: () => ({ at: Date.now() - 3 * 3600000, stale: true, offline: false }) }, 'n', {}, () => {});
  assert.match(old.find('stale-chip').textContent, /3 h/);
});

t('plain reasons', () => {
  assert.match(K.plainReason('HTTP 429'), /rate limit/);
  assert.match(K.plainReason('fetch failed'), /No connection/);
  assert.match(K.plainReason('answered 503'), /having trouble/);
  assert.match(K.plainReason('401 Unauthorized'), /refused/);
  assert.strictEqual(K.plainReason('odd thing'), 'Odd thing');
  assert.strictEqual(K.plainReason(''), 'No answer from the source.');
});

console.log(`data-states: ${n} checks passed`);
