// The Power tile: every source it can show, what kind of number each is, and
// what it says when the source cannot be read.
'use strict';
const assert = require('assert');
const { W, K, draw, find, text, clean, same } = require('./helpers/widget-rig')(['widgets-system.js']);

let n = 0;
const check = (name, fn) => { fn(); n++; };

const CPU = { packageWatts: 65, packageDomain: 'package-0' };
const ONE = { gpuPowerW: 140, gpuName: 'NVIDIA GeForce RTX 3080', gpuIdsShown: ['a'], gpus: [{ id: 'a', name: 'NVIDIA GeForce RTX 3080', powerW: 140 }] };
const TWO = { ...ONE, gpus: [...ONE.gpus, { id: 'b', name: 'AMD Radeon RX 7600', powerW: 30 }] };
const BOTH = { ...CPU, ...TWO };

// ---- the readings

check('each source reads what it names', () => {
  assert.strictEqual(K.power(BOTH, 'cpu').value, 65);
  assert.strictEqual(K.power(BOTH, 'gpu').value, 140);
  assert.strictEqual(K.power(BOTH, 'gpu', 'b').value, 30);
  assert.strictEqual(K.power(BOTH, 'gpus').value, 170);
  assert.strictEqual(K.power(BOTH, 'subtotal').value, 205);
});

check('and says what kind of number it is', () => {
  assert.strictEqual(K.power(BOTH, 'cpu').quality, 'measured');
  assert.strictEqual(K.power({ ...CPU, ...ONE }, 'gpus').quality, 'measured', 'one card is one sensor');
  assert.strictEqual(K.power(BOTH, 'gpus').quality, 'calculated', 'two cards are added up');
  assert.strictEqual(K.power(BOTH, 'subtotal').quality, 'calculated');
  assert.strictEqual(K.power(BOTH, 'system').quality, 'estimated');
  assert.strictEqual(K.power({}, 'cpu').quality, 'unavailable');
});

check('the whole-PC estimate is components plus the rest, over the supply efficiency', () => {
  const r = K.power(BOTH, 'system', 'auto', { rest: 55, efficiency: 80 });
  // (65 + 140 + 30 + 55) / 0.8
  assert.ok(Math.abs(r.value - 362.5) < 1e-9, String(r.value));
  same(r.parts.map((p) => [p.id, p.quality]),
    [['cpu', 'measured'], ['a', 'measured'], ['b', 'measured'], ['rest', 'assumed'], ['loss', 'assumed']]);
  // The parts add up to the number shown.
  assert.ok(Math.abs(r.parts.reduce((a, p) => a + p.value, 0) - r.value) < 1e-9);
  // Defaults when the owner set nothing, and nonsense is kept in range.
  const d = K.power(BOTH, 'system');
  assert.ok(Math.abs(d.value - (65 + 170 + K.POWER_DEFAULTS.rest) / (K.POWER_DEFAULTS.efficiency / 100)) < 1e-9);
  assert.ok(Math.abs(K.power(BOTH, 'system', 'auto', { rest: -50, efficiency: 500 }).value - 235) < 1e-9, 'rest 0, efficiency 100');
  assert.strictEqual(K.power(BOTH, 'system', 'auto', { rest: 'x', efficiency: null }).value, d.value);
});

check('an estimate is never made of settings alone', () => {
  const none = K.power({}, 'system');
  assert.strictEqual(none.value, -1);
  assert.strictEqual(none.quality, 'unavailable');
  same(none.missing, ['CPU', 'GPU']);
  // One readable component is enough, and the gap is named.
  const gpuOnly = K.power(ONE, 'system');
  assert.ok(gpuOnly.value > 140);
  same(gpuOnly.missing, ['CPU']);
  // A CPU whose meter cannot be read is guessed from its load, and says so.
  const guessed = K.power({ ...ONE, cpuLoadPct: 50 }, 'system', 'auto', { rest: 0, efficiency: 100, cpuRated: 100 });
  assert.ok(Math.abs(guessed.value - (140 + 100 * (0.18 + 0.82 * 0.5))) < 1e-9, String(guessed.value));
  same(guessed.parts[0], { id: 'cpu', label: 'CPU, from its load', value: 59, quality: 'estimated' });
  same([guessed.missing, guessed.guessed], [[], ['CPU']]);
  // A real reading always wins over the guess.
  same(K.power({ ...BOTH, cpuLoadPct: 50 }, 'system').guessed, []);
  assert.strictEqual(K.cpuFromLoad({}, 100), null, 'no load, no guess');
  assert.ok(Math.abs(K.cpuFromLoad({ cpuLoadPct: 0 }, 100) - 18) < 1e-9, 'an idle chip still draws');
  assert.ok(Math.abs(K.cpuFromLoad({ cpuLoadPct: 250 }, 100) - 100) < 1e-9);
  // A missing reading (-1) never subtracts from anything.
  assert.strictEqual(K.power({ packageWatts: -1, ...ONE }, 'gpus').value, 140);
  assert.strictEqual(K.power({ packageWatts: -1, ...ONE }, 'subtotal').value, -1);
});

check('the new readings are metrics too, with their quality', () => {
  assert.strictEqual(K.measure('gpusPower', BOTH).quality, 'calculated');
  assert.strictEqual(K.measure('systemPower', BOTH).quality, 'estimated');
  assert.strictEqual(K.measure('cpuPower', BOTH).quality, 'measured');
  assert.strictEqual(K.measure('systemPower', {}).available, false);
});

// ---- the tile

const def = W.registry.power;
check('the tile offers every source, and only the settings that source uses', () => {
  const src = def.props.find((p) => p.key === 'source');
  same(src.options.map(([id]) => id), ['auto', 'cpu', 'gpu', 'gpus', 'subtotal', 'system', 'wall', 'battery']);
  const when = (key) => def.props.find((p) => p.key === key).when;
  same(when('rest'), { key: 'source', is: 'system' });
  same(when('efficiency'), { key: 'source', is: 'system' });
  same(when('url'), { key: 'source', is: 'wall' });
  assert.ok(when('gpu').is.includes('gpu') && !when('gpu').is.includes('gpus'));
  assert.ok(def.system.includes('power'), 'the battery source needs the power integration');
});

check('each source draws its watts, its name and its kind', () => {
  const cases = [
    ['cpu', '65', /CPU package-0/, 'MEASURED'],
    ['gpu', '140', /GPU RTX 3080/, 'MEASURED'],
    ['gpus', '170', /2 GPUs/, 'ADDED UP'],
    ['subtotal', '205', /CPU \+ GPU subtotal/, 'ADDED UP'],
    ['system', String(Math.round((65 + 170 + 60) / 0.9)), /Whole PC, estimated/, 'ESTIMATE'],
  ];
  for (const [source, w, name, kind] of cases) {
    const c = draw('power', { source }, { s: BOTH });
    clean(c);
    assert.strictEqual(text(find(c, 'big').children[0]), w, source);
    assert.match(text(c, 'sub'), name, source);
    assert.strictEqual(text(c, 'q'), kind, source);
    assert.ok(find(c, 'q').title, `${source}: the kind is explained on hover`);
  }
});

check('the breakdown shows the working, with assumed parts named as yours', () => {
  const c = draw('power', { source: 'system', view: 'breakdown', rest: 60, efficiency: 90 }, { s: BOTH });
  clean(c);
  assert.ok(c.classList.contains('breakdown'));
  const rows = c.querySelectorAll('part');
  assert.strictEqual(rows.length, 5);
  same(rows.map((r) => r.classList.contains('assumed')), [false, false, false, true, true]);
  assert.ok(rows.every((r) => !r.classList.contains('estimated')), 'nothing here is guessed');
  assert.match(rows[3].textContent, /Everything else.*60 W/);
  assert.match(rows[3].textContent, /set by you/);
  assert.match(rows[0].textContent, /measured/);
  // Automatic: the number on a short tile, the breakdown once there is room.
  assert.ok(!draw('power', { source: 'system' }, { s: BOTH, h: 2 }).classList.contains('breakdown'));
  assert.ok(draw('power', { source: 'system' }, { s: BOTH, h: 3 }).classList.contains('breakdown'));
  assert.ok(!draw('power', { source: 'system', view: 'number' }, { s: BOTH, h: 4 }).classList.contains('breakdown'));
  // One sensor has nothing to break down.
  assert.ok(!draw('power', { source: 'cpu', view: 'breakdown' }, { s: BOTH, h: 4 }).classList.contains('breakdown'));
});

check('a source that cannot be read says so instead of showing a number', () => {
  for (const source of ['cpu', 'gpu', 'gpus', 'subtotal', 'system']) {
    const c = draw('power', { source }, { s: {} });
    clean(c);
    assert.ok(!find(c, 'big'), `${source}: no number`);
    assert.match(c.textContent, /No (GPU )?power reading/i, source);
  }
  assert.match(draw('power', { source: 'system' }, { s: {} }).textContent, /needs the CPU or a GPU/);
  const g = draw('power', { source: 'system', view: 'breakdown' }, { s: { ...ONE, cpuLoadPct: 40 } });
  assert.match(text(g, 'sub'), /CPU guessed from load/);
  assert.match(g.querySelectorAll('part')[0].textContent, /CPU.*guessed/);
  assert.ok(g.querySelectorAll('part')[0].classList.contains('estimated'));
  // The estimate with one component missing names the gap beside the number.
  assert.match(text(draw('power', { source: 'system' }, { s: ONE }), 'sub'), /no CPU reading/);
  assert.match(draw('power', { source: 'wall' }, { s: BOTH }).textContent, /Set up wall meter/);
});

check('the battery source', () => {
  const on = (battery) => ({ system: { power: { available: true, battery } } });
  const c = draw('power', { source: 'battery' }, { s: {}, extra: on({ present: true, state: 'discharging', rateW: 18.4, percent: 71 }) });
  clean(c);
  assert.strictEqual(text(find(c, 'big').children[0]), '18');
  assert.match(text(c, 'sub'), /Battery, discharging · 71%/);
  assert.strictEqual(text(c, 'q'), 'MEASURED');
  assert.match(text(draw('power', { source: 'battery' }, { s: {}, extra: on({ present: true, state: 'charging', rateW: 45, percent: 30 }) }), 'sub'), /charging/);
  // A desktop has none: say so, do not show the CPU instead.
  const none = draw('power', { source: 'battery' }, { s: BOTH, extra: on({ present: false }) });
  assert.match(none.textContent, /No battery/);
  assert.ok(!find(none, 'big'));
});

check('a tile that changes its estimate settings starts a fresh history', () => {
  const a = draw('power', { source: 'system', rest: 60 }, { s: { ...BOTH, sampledAtMs: 1000 }, id: 'h1' });
  draw('power', { source: 'system', rest: 60 }, { s: { ...BOTH, sampledAtMs: 2000 }, id: 'h1' });
  assert.strictEqual(K.state('power:h1', {}).values.length, 2);
  draw('power', { source: 'system', rest: 120 }, { s: { ...BOTH, sampledAtMs: 3000 }, id: 'h1' });
  assert.strictEqual(K.state('power:h1', {}).values.length, 1, 'other settings are another quantity');
  // The same sensor event drawn twice is one sample.
  draw('power', { source: 'system', rest: 120 }, { s: { ...BOTH, sampledAtMs: 3000 }, id: 'h1' });
  assert.strictEqual(K.state('power:h1', {}).values.length, 1);
  clean(a);
});

console.log(`widgets-power: ${n} checks passed`);
