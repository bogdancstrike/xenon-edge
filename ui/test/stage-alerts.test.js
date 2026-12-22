'use strict';
// Tile alerts (stage.js): the rule read from a tile's props, and the
// pure step that turns readings over time into on / off, with the sustain
// time and the hysteresis that stops a reading at the line from flickering.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, append() {}, setAttribute() {}, appendChild() {}, querySelectorAll: () => [] });
const ctx = { console, Date, Math, JSON, Intl, setTimeout, clearTimeout, setInterval, clearInterval, document: { createElement: el, createElementNS: el, addEventListener() {}, documentElement: el(), body: el() } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['palette.js', 'widget-kit.js', 'stage.js']) vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
let n = 0;

assert.strictEqual(W.alertRule({}), null, 'no rule');
assert.strictEqual(W.alertRule({ _alMetric: 'nope', _alAt: 5 }), null, 'unknown metric');
assert.strictEqual(W.alertRule({ _alMetric: 'cpu' }), null, 'no line');
const r = W.alertRule({ _alMetric: 'cpuTemp', _alAt: 85, _alFor: 5, _alStyle: 'red' });
assert.ok(r && r.at === 85 && r.forMs === 5000 && r.style === 'red' && !r.below);
assert.strictEqual(W.alertRule({ _alMetric: 'cpu', _alAt: 9, _alStyle: 'disco' }).style, 'glow', 'unknown style falls back');
assert.strictEqual(W.alertRule({ _alMetric: 'cpu', _alAt: 9, _alFor: 99999 }).forMs, 600000, 'sustain capped');
n++;

// Sustain: on only after 5 s over the line; a dip resets the clock.
let st;
st = W.alertStep(r, null, 90, 0); assert.ok(!st.on && st.since === 0 + 0 || !st.on);
st = W.alertStep(r, st, 90, 3000); assert.ok(!st.on, 'not yet');
st = W.alertStep(r, st, 80, 4000); assert.ok(!st.on && !st.since, 'dip resets');
st = W.alertStep(r, st, 90, 5000); st = W.alertStep(r, st, 91, 10000); assert.ok(st.on, 'on after 5 s');
// Hysteresis: 84 is under 85 but inside the pad; 81 clears.
st = W.alertStep(r, st, 84, 11000); assert.ok(st.on, 'stays on near the line');
st = W.alertStep(r, st, 81, 12000); assert.ok(!st.on, 'clears below the pad');
// Unknown reading clears.
st = W.alertStep(r, { on: true, since: 1 }, -1, 13000); assert.ok(!st.on, 'no reading, no alert');
n++;

// Below: battery-style lines.
const b = W.alertRule({ _alMetric: 'ram', _alAt: 10, _alOp: 'below' });
st = W.alertStep(b, null, 5, 0); assert.ok(st.on, 'below at once');
st = W.alertStep(b, st, 10.3, 1); assert.ok(st.on, 'inside the pad');
st = W.alertStep(b, st, 11, 2); assert.ok(!st.on, 'clears above the pad');
n++;

// The detail view knows which readings a tile is about.
{
  ctx.document.getElementById = () => null;
  ctx.addEventListener = () => {};
  ctx.location = { search: '' };
  ctx.URLSearchParams = URLSearchParams;
  ctx.setInterval = (f, ms) => { const t = setInterval(f, ms); t.unref(); return t; };
  vm.runInContext(fs.readFileSync(path.join(RENDERER, 'panel-detail.js'), 'utf8'), ctx, { filename: 'panel-detail.js' });
  const D = ctx.EdgeDetail;
  W.registry.cpu = W.registry.cpu || { id: 'cpu', props: [], charts: ['cpu', 'cpuTemp', 'load1', 'cpuPower'] };
  W.registry.gauge = W.registry.gauge || { id: 'gauge', props: [] };
  W.registry.clock = W.registry.clock || { id: 'clock', props: [] };
  assert.deepStrictEqual([...D.metricsFor({ plugin: 'cpu', props: {} })], ['cpu', 'cpuTemp', 'load1', 'cpuPower']);
  assert.deepStrictEqual([...D.metricsFor({ plugin: 'gauge', props: { metric: 'gpuTemp' } })], ['gpuTemp']);
  assert.strictEqual(D.metricsFor({ plugin: 'clock', props: {} }), null);
  assert.strictEqual(D.metricsFor({ plugin: 'nope', props: {} }), null);
  assert.ok(!D.isOpen());
  n++;
}
console.log(`stage-alerts: ${n} checks passed`);
