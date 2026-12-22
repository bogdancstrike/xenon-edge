// What a widget says about itself (W.define) is enough: the stage, the detail
// view and the Style strip name no widget, and no list of files can drift.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..', 'renderer');
const read = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const files = fs.readdirSync(R).filter((f) => /^widgets-.*\.js$/.test(f)).sort();
const { W, K } = require('./helpers/widget-rig')([...files, 'widget-families.js']);
const defs = Object.values(W.registry);
let n = 0;
const test = (name, fn) => { try { fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } n++; };

const missing = (page, all) => {
  const tags = [...page.matchAll(/<script src="(widgets-[^"]+)"/g)].map((m) => m[1]);
  return all.filter((f) => !tags.includes(f));
};
test('AC-8.6.3 every widget file is in both pages, in the same order', () => {
  const order = [];
  for (const page of ['index.html', 'dashboard.html']) {
    assert.deepEqual(missing(read(page), files).map((f) => `${f} is not in ${page}`), []);
    order.push([...read(page).matchAll(/<script src="(widgets-[^"]+)"/g)].map((m) => m[1]).join());
  }
  assert.equal(order[0], order[1]);
  assert.deepEqual(missing('<script src="widgets-a.js">', ['widgets-a.js', 'widgets-b.js']), ['widgets-b.js']);
});

test('npm test finds tests by name', () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).scripts.test, 'node test/run.js');
});

test('AC-8.6.2 every chart reading declared is one the kit measures', () => {
  const charted = defs.filter((d) => d.charts);
  assert.ok(charted.length >= 20, `${charted.length} widgets have charts`);
  for (const d of charted) {
    const source = d.props.find((p) => p.key === 'source');
    for (const src of source ? source.options.map(([v]) => v) : ['']) {
      const list = typeof d.charts === 'function' ? d.charts({ id: 't', props: { source: src } }) : d.charts;
      assert.ok(list.length, d.id);
      for (const r of list) assert.ok(typeof r === 'string' ? K.METRICS[r] : r.own && r.label, `${d.id} ${src}: ${JSON.stringify(r)}`);
    }
  }
});

test('AC-8.6.1 a list that must show whole rows is declared by the widget that draws it', () => {
  // Each declared class is really used by that widget's file, and a list
  // with a counted row (fill) is one of its own.
  const source = files.map(read).join('\n');
  for (const d of defs) for (const sel of [d.rows, d.fill].filter(Boolean).join(', ').split(', ').filter(Boolean)) {
    const cls = /^\.([\w-]+)(:not\(\.[\w-]+\))?$/.exec(sel);
    assert.ok(cls, `${d.id}: ${sel} is one class`);
    assert.ok(source.split(cls[1]).length > 2, `${d.id}: ${cls[1]} is drawn somewhere`);
  }
  assert.ok(defs.filter((d) => d.rows).length >= 50);
});

test('families are ones with a name, and every place is taken once', () => {
  const known = new Set(W.FAMILIES.map((f) => f.id));
  const places = new Set();
  for (const d of defs.filter((x) => x.family)) {
    const [id, at] = [].concat(d.family);
    assert.ok(known.has(id), `${d.id}: no family "${id}"`);
    if (at === undefined) continue;
    assert.ok(!places.has(`${id} ${at}`), `${d.id}: place ${at} in ${id} is taken`);
    places.add(`${id} ${at}`);
  }
});

test('the stage, the detail view and the Style strip name no widget', () => {
  for (const f of ['panel-detail.js', 'widget-families.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /plugin === '/, f);
  }
  const stage = read('stage.js');
  assert.doesNotMatch(stage.slice(stage.indexOf('function renderTileInto'), stage.indexOf('const fitCache')), /-list|\.w-todo|\.w-health/);
});
console.log(`widget-definition: ${n} passed`);
