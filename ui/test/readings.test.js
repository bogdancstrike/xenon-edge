// SPDX-License-Identifier: GPL-3.0-or-later
// What a sensor tile says about its number: what kind it is (measured, added
// up, estimated), that it is missing and why, and that it has stopped
// arriving. The generic tiles (gauge, big number, graph, four numbers, bars,
// sparklines, sensor list, speedometer, thermometer, …) all go through the
// kit, so they are checked together here.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const RENDERER = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/src="(widgets-[a-z0-9-]+\.js)"/g)].map((m) => m[1]);
const { W, K, draw, find, text, clean, document } = require('./helpers/widget-rig')(files);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const now = Date.now();
const GPU = { id: 'g0', name: 'NVIDIA GeForce RTX 4070', powerW: 92, utilPct: 37, tempC: 61, memUsedGiB: 3, memTotalGiB: 12 };
const FULL = { cpuLoadPct: 12, cpuTempC: 54, ramPct: 40, ramUsedGiB: 12.8, ramTotalGiB: 32, cpuCores: 8, cpuThreads: 16, load5: 0.4, load15: 0.3, diskUsedPct: 44, packageWatts: 48, packageDomain: 'package-0', gpuPowerW: 92, gpuName: GPU.name,
  gpuIdsShown: ['g0'], gpuUtilPct: 37, gpuTempC: 61, gpuMemUsedGiB: 3, gpuMemTotalGiB: 12, gpus: [GPU, { ...GPU, id: 'g1', powerW: 18 }],
  netRxMBs: 1.5, netTxMBs: 0.2, diskReadMBs: 3, diskWriteMBs: 1, fanRpm: 1180, fanChip: 'nct6798/fan2', load1: 0.5, swapTotalGiB: 8, swapUsedGiB: 1, failedUnits: 0 };
// The same machine with no fan sensor, no CPU energy counter and no GPU.
const BARE = { cpuLoadPct: 12, cpuTempC: -1, ramPct: 40, diskUsedPct: 44, packageWatts: -1, gpuPowerW: -1, gpuUtilPct: -1, gpuTempC: -1,
  gpuMemUsedGiB: 0, gpuMemTotalGiB: 0, gpus: [], gpuIdsShown: [], fanRpm: -1, swapTotalGiB: 0, netRxMBs: 0, netTxMBs: 0, diskReadMBs: 0, diskWriteMBs: 0, load1: 0.5 };
const fresh = (s) => ({ ...s, sampledAtMs: Date.now() });

t('the kit says what kind of number a reading is', () => {
  assert.strictEqual(K.measure('cpu', FULL).quality, 'measured');
  assert.strictEqual(K.measure('subtotal', FULL).quality, 'calculated');
  assert.strictEqual(K.measure('gpusPower', FULL).quality, 'calculated');
  assert.strictEqual(K.measure('systemPower', FULL).quality, 'estimated');
  assert.strictEqual(K.measure('fan', BARE).quality, 'unavailable');
  assert.strictEqual(K.qualityTag('measured'), null, 'a plain measurement is not tagged');
  assert.strictEqual(K.qualityTag('measured', { always: true }).textContent, 'MEASURED');
  assert.strictEqual(K.qualityTag('calculated').textContent, 'ADDED UP');
  assert.strictEqual(K.qualityTag('estimated').textContent, 'ESTIMATE');
  assert.strictEqual(K.qualityTag('estimated', { short: true }).textContent, 'EST');
  assert.ok(K.qualityTag('estimated').title.length > 20, 'the tag explains itself');
  // A label that already says "estimate" is not told twice.
  assert.strictEqual(K.qualityTag('estimated', { label: 'PC EST', short: true }), null);
  assert.strictEqual(K.qualityTag('estimated', { label: 'WHOLE PC, ESTIMATED' }), null);
  assert.ok(K.qualityTag('estimated', { label: 'MY PC' }));
});

t('generic tiles tag a sum or an estimate, and leave a measurement alone', () => {
  for (const id of ['gauge', 'stat', 'graph', 'speedometer', 'sensor-chart']) {
    assert.ok(!find(draw(id, { metric: 'cpu' }, { s: FULL }), 'm-q'), `${id}: no tag on a measurement`);
    assert.strictEqual(text(draw(id, { metric: 'subtotal' }, { s: FULL }), 'm-q'), 'ADDED UP', `${id}: a sum`);
    // The automatic label of the estimate says so itself; a label of your own gets the tag.
    const own = draw(id, { metric: 'systemPower', label: 'My PC' }, { s: FULL });
    assert.strictEqual(text(own, 'm-q'), 'ESTIMATE', `${id}: an estimate`);
    assert.ok(/EST/i.test(draw(id, { metric: 'systemPower' }, { s: FULL }).textContent), `${id}: the automatic label says estimate`);
  }
  const four = draw('multi-stat', { m1: 'cpu', m2: 'systemPower', m3: 'subtotal', m4: 'gpusPower' }, { s: FULL });
  assert.deepStrictEqual(four.querySelectorAll('m-q').map((e) => e.textContent), ['SUM', 'SUM'], 'PC EST says it in its name');
  assert.strictEqual(text(draw('sensor-pair', { a: 'subtotal', b: 'cpu' }, { s: FULL }), 'm-q'), 'SUM');
  assert.strictEqual(text(draw('sensor-list', { set: 'custom', r1: 'gpusPower' }, { s: FULL }), 'm-q'), 'SUM');
  // The Power tile always says, measured included.
  assert.strictEqual(text(draw('power', { source: 'cpu' }, { s: FULL }), 'm-q'), 'MEASURED');
  assert.strictEqual(text(draw('power', { source: 'system' }, { s: FULL }), 'm-q'), 'ESTIMATE');
});

t('a reading this computer does not give says so, with the reason', () => {
  assert.strictEqual(K.absence('fan', {}), 'waiting', 'before the first snapshot nothing is called missing');
  assert.strictEqual(K.absence('fan', BARE), 'absent');
  assert.strictEqual(K.reading('fan', BARE).why, 'No fan sensor is exposed to Linux on this computer.');
  assert.strictEqual(K.reading('load1', { cpuLoadPct: 1 }).why, 'This computer does not report it.');
  for (const [id, metric, why] of [['gauge', 'fan', /No fan sensor/], ['stat', 'cpuPower', /only root/], ['graph', 'gpuTemp', /does not report its temperature/],
    ['speedometer', 'gpuPower', /does not report its power/], ['sensor-chart', 'swap', /no swap space/]]) {
    const c = draw(id, { metric }, { s: BARE });
    assert.ok(/No reading from this source/.test(c.textContent) && why.test(c.textContent), `${id}: ${c.textContent}`);
    clean(c);
  }
  assert.ok(/No CPU temperature sensor was found/.test(draw('cpu-temp', {}, { s: BARE }).textContent));
  assert.ok(/graphics driver does not report its memory/.test(draw('vram', {}, { s: BARE }).textContent));
  // In a row of readings: a dash is not enough, the row says "not reported".
  for (const [id, props] of [['multi-stat', { m1: 'fan' }], ['metric-bars', { show_cpuTemp: true }], ['sparklines', {}],
    ['sensor-pair', { a: 'fan' }], ['thermometer', { metric: 'gpuTemp' }], ['sensor-list', { set: 'custom', r1: 'fan' }]]) {
    const c = draw(id, props, { s: BARE });
    assert.ok(/not reported/.test(c.textContent), `${id}: ${c.textContent}`);
    assert.ok(c.querySelectorAll('m-word').length > 0, id);
    clean(c);
  }
  // Nothing has arrived yet: waiting, not "this computer does not report it".
  assert.ok(/Waiting for the first reading/.test(draw('gauge', { metric: 'fan' }, { s: {} }).textContent));
  assert.ok(/waiting/.test(draw('multi-stat', {}, { s: {} }).textContent));
  assert.ok(!/not reported|No reading from this source/.test(draw('sparklines', {}, { s: {} }).textContent));
});

t('a reading that dropped out of one sample keeps its tile, empty', () => {
  for (let i = 0; i < 3; i++) K.sample({ ...FULL, sampledAtMs: now - 3000 + i * 1000 });
  const gone = { ...FULL, fanRpm: -1, sampledAtMs: now };
  K.sample(gone);
  assert.strictEqual(K.absence('fan', gone), 'gap');
  const c = draw('gauge', { metric: 'fan' }, { s: gone });
  assert.ok(find(c, 'ring') && /no reading/.test(c.textContent) && !/No reading from this source/.test(c.textContent), c.textContent);
});

t('a snapshot that stopped arriving is stale: dimmed, with how long', () => {
  assert.strictEqual(K.freshness({ cpuLoadPct: 1 }).stale, false, 'a snapshot without a time is not judged');
  assert.strictEqual(K.freshness(fresh(FULL)).stale, false);
  const old = { ...FULL, sampledAtMs: Date.now() - 20000 };
  const f = K.freshness(old);
  assert.ok(f.stale && f.ageMs >= 20000 && f.ageMs < 21000);
  assert.ok(K.staleAfter() >= 5000, 'a few sensor periods, never under five seconds');
  assert.strictEqual(K.measure('cpu', old).stale, true);
  assert.strictEqual(K.ageText(12000), '12 s');
  assert.strictEqual(K.ageText(240000), '4 min');
  assert.strictEqual(K.ageText(3 * 3600000), '3 h');
  for (const id of ['gauge', 'stat', 'graph', 'multi-stat', 'metric-bars', 'sparklines', 'sensor-list', 'speedometer', 'thermometer',
    'sensor-pair', 'sensor-chart', 'cpu', 'gpu', 'memory', 'network', 'disk-io', 'fans', 'cpu-temp', 'net-graph', 'health', 'system-health']) {
    const live = draw(id, {}, { s: fresh(FULL) });
    assert.ok(!live.classList.contains('m-stale') && !find(live, 'm-stale-chip'), `${id}: fresh`);
    assert.strictEqual(live.dataset.live, 'sensors', `${id}: marked as fed by the sensor stream`);
    const c = draw(id, {}, { s: old });
    assert.ok(c.classList.contains('m-stale'), `${id}: stale`);
    assert.ok(/^no reading for\s*20 s$/.test(text(c, 'm-stale-chip')), `${id}: ${text(c, 'm-stale-chip')}`);
  }
  // The editor's previews are pictures of a layout, not instruments.
  assert.ok(!draw('gauge', {}, { s: old, preview: true }).classList.contains('m-stale'));
  // A wall meter and the battery are not the sensor stream's to judge.
  const wall = draw('power', { source: 'wall', url: 'http://meter.local' }, { s: old, extra: { feed: () => ({ ok: true, value: 180, at: Date.now() }) } });
  assert.strictEqual(wall.dataset.live, 'own');
  assert.ok(!wall.classList.contains('m-stale'));
});

t('tiles already on screen are marked when samples stop', () => {
  // Drawn while fresh, then nothing arrives: no redraw happens, so the kit's
  // watch marks the cards itself.
  const s = fresh(FULL);
  K.sample(s);
  const card = draw('stat', { metric: 'cpu' }, { s });
  assert.ok(!card.classList.contains('m-stale'));
  document.querySelectorAll = (sel) => { assert.strictEqual(sel, '.card[data-live="sensors"]'); return [card]; };
  assert.strictEqual(K.checkStale(Date.now() + 1000), 0, 'still fresh');
  assert.strictEqual(K.checkStale(Date.now() + 30000), 1);
  assert.ok(card.classList.contains('m-stale') && /no reading for\s*30 s/.test(text(card, 'm-stale-chip')));
  assert.strictEqual(K.checkStale(Date.now() + 240000), 1);
  assert.strictEqual(card.querySelectorAll('m-stale-chip').length, 1, 'one chip, its age updated');
  assert.ok(/4 min/.test(text(card, 'm-stale-chip')));
  delete document.querySelectorAll;
});

t('every tile that draws sensor readings is watched for staleness', () => {
  // Tiles whose main content is something else and only borrow a reading
  // (a clock's uptime line, the FPS tile's strip, the AI tiles' VRAM bar).
  const MIXED = new Set(['clock', 'ai-local-llm', 'ai-models', 'ai-model-card', 'ai-vram', 'gm-fps', 'gm-break', 'session-dashboard', 'power-dashboard', 'session-peaks']);
  const reads = /\bs\.(cpu|gpu|ram|swap|net|disk|fan|package|load1|load5|uptime|battery|failed|mounts|procs|topProcs|fans|disks|gpus)\w*|METRICS|K\.measure|K\.reading|K\.power\(|K\.health\(/;
  const missed = [];
  for (const id of W.order) {
    const d = W.registry[id];
    const src = (d.render.draw || d.render).toString();
    if (reads.test(src) && !d.readings && !MIXED.has(id)) missed.push(id);
  }
  assert.deepStrictEqual(missed, [], `sensor tiles without readings: true: ${missed.join(', ')}`);
  assert.ok(W.order.filter((id) => W.registry[id].readings).length >= 40);
});

console.log(`readings: ${n} checks passed`);
