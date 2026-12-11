'use strict';
// Every widget definition is complete; the calculator's arithmetic; web feeds
// refuse bad input before touching the network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console, Date, Math, Intl, setTimeout, clearTimeout };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['widget-kit.js', 'widgets-time.js', 'widgets-system.js', 'widgets-more.js', 'widgets-launcher.js', 'widgets-plus.js', 'widgets-fun.js', 'widgets-desktop.js', 'widgets-activity.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
let n = 0;
const t = (name, fn) => { fn(); n++; };

t('at least 100 widgets, ids unique', () => {
  assert.ok(W.order.length >= 100, `only ${W.order.length}`);
  assert.strictEqual(new Set(W.order).size, W.order.length);
});
t('every widget is complete and in a known category', () => {
  const cats = new Set(W.CATEGORIES.map((c) => c.id));
  for (const id of W.order) {
    const d = W.registry[id];
    assert.ok(d.name && d.desc && d.icon, `${id}: name, desc and icon`);
    assert.ok(cats.has(d.category), `${id}: category ${d.category}`);
    assert.strictEqual(typeof d.render, 'function', `${id}: render`);
    const [minW, minH] = d.size.min, [defW, defH] = d.size.def, [maxW, maxH] = d.size.max;
    assert.ok(minW <= defW && defW <= maxW && minH <= defH && defH <= maxH && maxW <= 16 && maxH <= 6, `${id}: sizes`);
    const keys = d.props.map((p) => p.key);
    assert.strictEqual(new Set(keys).size, keys.length, `${id}: duplicate setting`);
  }
});
t('categories counted in the palette add up', () => {
  const total = W.CATEGORIES.reduce((a, c) => a + W.order.filter((id) => W.registry[id].category === c.id).length, 0);
  assert.strictEqual(total, W.order.length);
});
t('calculator: precedence, signs, decimals', () => {
  const calc = W.registry.calculator.calc;
  assert.strictEqual(calc('7×6−2'), 40);
  assert.strictEqual(calc('2+3×4'), 14);
  assert.strictEqual(calc('10÷4'), 2.5);
  assert.strictEqual(calc('−5+2'), -3);
  assert.strictEqual(calc('.5×4'), 2);
  assert.strictEqual(calc(''), 0);
  assert.ok(!Number.isFinite(calc('1÷0')));
});
console.log(`widgets: ${n} checks passed (${W.order.length} widgets)`);

// Feeds: input checks run before any request, so these need no network.
const { feed, FEEDS } = require('../feeds');
(async () => {
  let m = 0;
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re); m++; };
  await bad('nope', {}, /unknown feed/);
  await bad('github', { repo: '../../etc' }, /owner\/name/);
  await bad('github', { repo: 'a/b?x=1' }, /owner\/name/);
  await bad('currency', { base: 'EUR', to: 'dollars' }, /currency code/);
  await bad('crypto', { coins: '!!!' }, /coins/);
  await bad('ping', { host: 'localhost' }, /host name/);
  await bad('ping', { host: '127.0.0.1' }, /host name/);
  assert.ok(FEEDS.includes('apod') && FEEDS.length === 10); m++;
  console.log(`feeds: ${m} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
