// The full-screen detail view a tile opens on the panel: which readings it
// shows for a tile, that it opens on one with data, and that a reading this
// computer does not give is named as missing instead of "collecting" forever.
'use strict';
const assert = require('assert');
const rig = require('./helpers/widget-rig')(['widgets-system.js']);
const { W, K, ctx, draw, same } = rig;

ctx.document.getElementById = () => null;
ctx.addEventListener = () => {};
ctx.location = { search: '' };
rig.run('panel-detail.js');
const D = ctx.EdgeDetail;

let n = 0;
const check = (name, fn) => { fn(); n++; };
const text = () => ctx.document.body.textContent;
const tabs = () => D.current().metrics.map((r) => (typeof r === 'string' ? r : r.own));
const tile = (props, id = 't1') => ({ id, plugin: 'power', props });

// A desktop like the owner's: the kernel keeps the CPU's energy counter to
// root, the graphics card reports its power.
const GPU_ONLY = (t, w = 140) => ({ sampledAtMs: t, packageWatts: -1, cpuLoadPct: 30, gpuPowerW: w, gpuName: 'RTX', gpuIdsShown: ['a'], gpus: [{ id: 'a', name: 'RTX', powerW: w }] });

check('the Power tile opens on the source it shows', () => {
  same(D.metricsFor(tile({})).slice(0, 2), ['power', 'cpuPower']);
  same(D.metricsFor(tile({ source: 'gpu' }))[0], 'gpuPower');
  same(D.metricsFor(tile({ source: 'gpus' }))[0], 'gpusPower');
  same(D.metricsFor(tile({ source: 'subtotal' }))[0], 'subtotal');
  // Sources whose history belongs to the tile are charted from the tile.
  for (const source of ['system', 'wall', 'battery']) assert.strictEqual(D.metricsFor(tile({ source }, 'x9'))[0].own, 'power:x9', source);
  // The estimate with the owner's figures is not followed by the stock one.
  assert.ok(!D.metricsFor(tile({ source: 'system' })).includes('systemPower'));
  // Other tiles are as before.
  same(D.metricsFor({ plugin: 'cpu', props: {} }), ['cpu', 'cpuTemp', 'load1', 'cpuPower']);
});

check('with nothing sampled yet it is collecting, not missing', () => {
  D.open(tile({}), D.metricsFor(tile({})));
  assert.match(text(), /Collecting readings/);
  D.close();
});

for (let i = 0; i < 5; i++) K.sample(GPU_ONLY(1000 + i * 1000, 140 + i));

check('a tile set to the default source shows data on a machine without a CPU counter', () => {
  D.open(tile({}), D.metricsFor(tile({})));
  // This was the fault: the view opened on the CPU package, which never comes.
  assert.ok(!/Collecting readings/.test(text()), text().slice(0, 200));
  assert.ok(!/No reading/.test(text()));
  assert.match(text(), /144/, 'the newest GPU reading');
  assert.match(text(), /MEASURED/);
  same(tabs()[0], 'power');
  // Tabs are only readings that exist here: no CPU package, no CPU + GPU.
  assert.ok(!tabs().includes('cpuPower') && !tabs().includes('subtotal'), tabs().join());
  assert.ok(tabs().includes('gpuPower') && tabs().includes('systemPower'));
  D.close();
});

check('a tile set to a source this computer does not give says so, and why', () => {
  D.open(tile({ source: 'cpu' }), D.metricsFor(tile({ source: 'cpu' })));
  assert.ok(!/Collecting readings/.test(text()));
  assert.match(text(), /No reading from this source/);
  assert.match(text(), /only root/);
  same(tabs()[0], 'cpuPower');
  assert.ok(tabs().length > 1, 'the readings that do exist are one tap away');
  D.close();
});

check('the estimate opens on the tile\'s own figures and is labelled', () => {
  const t = tile({ source: 'system', rest: 200, efficiency: 80 }, 'est');
  for (let i = 0; i < 4; i++) draw('power', t.props, { id: 'est', s: GPU_ONLY(9000 + i * 1000) });
  D.open(t, D.metricsFor(t));
  assert.match(text(), /Whole PC, estimated/);
  assert.match(text(), /ESTIMATE/);
  assert.ok(!/Collecting readings|No reading/.test(text()), text().slice(0, 200));
  // (140 + 120 W CPU guessed at 30% load * (0.18 + 0.82*0.3) + 200) / 0.8
  const want = Math.round((140 + 120 * (0.18 + 0.82 * 0.3) + 200) / 0.8);
  assert.match(text(), new RegExp(String(want)), `the tile's own number, ${want} W`);
  // Its history is two minutes long: no Hour or Day to offer.
  assert.ok(!/Hour|Day/.test(text()));
  D.close();
});

check('a wall meter that has not answered yet is still collecting', () => {
  const t = tile({ source: 'wall', url: 'http://meter.local/w' }, 'wall1');
  D.open(t, D.metricsFor(t));
  assert.match(text(), /Collecting readings/);
  D.close();
  assert.ok(!D.isOpen());
});

console.log(`panel-detail: ${n} checks passed`);
