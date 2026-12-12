// Widget families (the Style strip): every member is a real widget with
// valid fixed settings, and a swap keeps what it should.
'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const R = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(R, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  .filter((f) => /widget|stage|palette|backgrounds/.test(f) && !/^\.\.|http/.test(f));
const el = () => new Proxy(function () {}, {
  get: (t, k) => (k === 'style' || k === 'dataset' ? {} : k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : () => el()),
  apply: () => el(),
});
const g = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON, Intl, Promise, Map, Set, URL,
  navigator: { language: 'en' }, localStorage: { getItem: () => null, setItem() {} },
  matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {}, performance: { now: () => 0 },
  getComputedStyle: () => ({ getPropertyValue: () => '' }), addEventListener() {},
};
g.window = g; g.globalThis = g; g.self = g;
g.document = { createElement: el, createElementNS: el, createTextNode: el, addEventListener() {}, body: el(), documentElement: el(), head: el(), querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, hidden: false };
vm.createContext(g);
for (const f of files) { try { vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), g, { filename: f }); } catch (e) { /* browser-only bits */ } }
vm.runInContext(fs.readFileSync(path.join(R, 'widget-families.js'), 'utf8'), g, { filename: 'widget-families.js' });
const W = g.EdgeWidgets;
let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ${name}`); };

check('every member is a loaded widget with valid fixed settings', () => {
  const seen = new Set();
  for (const f of W.FAMILIES) {
    assert.ok(f.members.length >= 3, `${f.id} has at least three styles`);
    for (const m of f.members) {
      const d = W.registry[m.plugin];
      assert.ok(d, `${f.id}: ${m.plugin} is a widget`);
      for (const [k, v] of Object.entries(m.props || {})) {
        const p = d.props.find((x) => x.key === k);
        assert.ok(p, `${m.plugin} has a ${k} setting`);
        if (p.type === 'select') assert.ok(p.options.some(([o]) => String(o) === String(v)), `${m.plugin}.${k}=${v} is an option`);
      }
      const key = `${m.plugin}:${JSON.stringify(m.props)}`;
      assert.ok(!seen.has(key), `${key} is in one family only`);
      seen.add(key);
    }
  }
});

check('familyOf finds the member, exact settings first', () => {
  const f = W.familyOf({ plugin: 'clock-face', props: { face: 'nixie' } });
  assert.strictEqual(f.id, 'clocks');
  assert.strictEqual(W.memberName(f.members[f.current]), 'Nixie tubes');
  const g2 = W.familyOf({ plugin: 'clock-face', props: { face: 'not-a-face' } });
  assert.strictEqual(g2.members[g2.current].plugin, 'clock-face');
  assert.strictEqual(W.familyOf({ plugin: 'calculator' }), null);
  assert.strictEqual(W.familyOf(null), null);
  assert.strictEqual(W.familyOf({ plugin: 'cpu' }).label, 'Processor');
});

check('swapProps keeps personalization and valid shared settings', () => {
  const tile = { plugin: 'clock-face', props: { face: 'neon', seconds: true, tz: 'Europe/Paris', _bg: '#112233', _radius: 6, bogus: 1 } };
  const out = W.swapProps(tile, { plugin: 'clock-face', props: { face: 'lcd' } });
  assert.strictEqual(out.face, 'lcd');
  assert.strictEqual(out._bg, '#112233');
  assert.strictEqual(out._radius, 6);
  assert.strictEqual(out.tz, 'Europe/Paris');
  assert.ok(!('bogus' in out));
  const toClock = W.swapProps(tile, { plugin: 'clock', props: null });
  assert.strictEqual(toClock._bg, '#112233');
  assert.ok(!('face' in toClock));
});

check('a gauge reading becomes a pair\'s first reading; invalid values are dropped', () => {
  const gauge = W.registry.gauge;
  const mp = gauge.props.find((p) => p.key === 'metric');
  if (mp && W.registry['sensor-pair']) {
    const v = mp.type === 'select' ? mp.options[0][0] : 'cpu';
    const out = W.swapProps({ plugin: 'gauge', props: { metric: v } }, { plugin: 'sensor-pair' });
    const pa = W.registry['sensor-pair'].props.find((p) => p.key === 'a');
    if (pa.options.some(([o]) => String(o) === String(v))) assert.strictEqual(out.a, v);
  }
  const chart = W.registry['sensor-chart'].props.find((p) => p.key === 'metric');
  const out2 = W.swapProps({ plugin: 'gauge', props: { metric: 'nope' } }, { plugin: 'sensor-chart' });
  assert.ok(!('metric' in out2) || chart.options.some(([o]) => o === out2.metric));
});

console.log(`widget-families: ${n} checks passed`);
