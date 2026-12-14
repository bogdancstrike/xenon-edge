// SPDX-License-Identifier: GPL-3.0-or-later
// Energy cost: every tile keeps its own history (the total kept before that
// goes to the first tile, once), and the figure says which part is measured,
// which is worked out from the CPU's load and which is the owner's own watts.
'use strict';
const assert = require('assert');
const { W, K, ctx, draw, find, text, clean } = require('./helpers/widget-rig')(['widgets-system.js', 'widgets-community.js']);
const C = W._community;

let n = 0;
const t = (name, fn) => { ctx.localStorage.clear(); fn(); n++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const stored = (key) => JSON.parse(ctx.localStorage.getItem(key) || 'null');
const SENS = { cpuLoadPct: 50, packageWatts: 60, packageDomain: 'package-0', gpuPowerW: 90, gpus: [{ id: 'g0', name: 'GPU', powerW: 90 }], gpuIdsShown: ['g0'] };
const doc = (...tiles) => ({ pages: [{ id: 'p1', tiles: tiles.map(([id, props]) => ({ id, plugin: 'energy-cost', props: props || {} })) }] });
const T0 = new Date(2026, 11, 12, 10, 0, 0).getTime();
const run = (d, s, from, seconds) => { for (let i = 0; i <= seconds; i++) W.sampleEnergy({ ...s, sampledAtMs: from + i * 1000 }, d); };

t('each part of the figure has its kind', () => {
  const p = { baseW: 70, cpuW: 120, gpu: true };
  const all = C.energyNow(SENS, p);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(all.parts.map((x) => [x.id, x.quality, Math.round(x.w)]))), [['cpu', 'measured', 60], ['gpu', 'measured', 90], ['rest', 'assumed', 70]]);
  assert.strictEqual(all.quality, 'estimated', 'assumed watts make the whole figure an estimate');
  const model = C.energyNow({ ...SENS, packageWatts: -1 }, p);
  assert.strictEqual(model.parts[0].quality, 'modelled', 'no CPU meter: worked out from its load');
  assert.ok(near(model.parts[0].w, 120 * (0.18 + 0.82 * 0.5)));
  assert.strictEqual(C.energyNow(SENS, { ...p, baseW: 0 }).quality, 'calculated', 'two sensors and nothing assumed: a sum');
  assert.strictEqual(C.energyNow(SENS, { ...p, baseW: 0, gpu: false }).quality, 'measured', 'the CPU meter alone');
  assert.strictEqual(C.energyNow({}, p).quality, 'unavailable');
  assert.ok(C.energyNow({ ...SENS, gpus: [{ id: 'g0', powerW: 90 }, { id: 'g1', powerW: -1 }] }, p).parts[1].partial, 'a card that does not report is said');
});

t('the tile says the kinds in words and never claims a measurement it has not got', () => {
  let c = draw('energy-cost', {}, { s: SENS, w: 5, h: 2, id: 'e1' });
  assert.strictEqual(text(c, 'm-q'), 'ESTIMATE');
  assert.strictEqual(text(c, 'en-sub'), 'CPU + GPU measured · Rest assumed');
  assert.ok(!/drawing now/i.test(c.textContent));
  assert.ok(/counted 0\.0 h today/.test(c.textContent), 'how much of today the total covers');
  c = draw('energy-cost', {}, { s: { ...SENS, packageWatts: -1 }, w: 6, h: 4, id: 'e1' });
  assert.strictEqual(text(c, 'en-sub'), 'GPU measured · CPU modelled · Rest assumed');
  const legend = c.querySelectorAll('en-lg').map((e) => e.textContent);
  assert.deepStrictEqual(legend, ['CPU 71 Wmodelled from load', 'GPU 90 Wmeasured', 'Rest 70 Wassumed']);
  assert.ok(find(c, 'q-modelled') && find(c, 'q-assumed') && find(c, 'q-measured'));
  // Nothing assumed, two sensors: a sum, and it says so.
  c = draw('energy-cost', { baseW: 0 }, { s: SENS, id: 'e1' });
  assert.strictEqual(text(c, 'm-q'), 'ADDED UP');
  assert.strictEqual(text(c, 'en-sub'), 'CPU + GPU measured');
  clean(c);
  assert.ok(/No energy estimate/.test(draw('energy-cost', {}, { s: {}, id: 'e1' }).textContent));
});

t('two tiles keep two histories', () => {
  // The same settings: before, they shared one total.
  const d = doc(['a'], ['b', { baseW: 0, gpu: false }]);
  run(d, SENS, T0, 3600);
  const a = stored(C.energyKeyOf('a')), b = stored(C.energyKeyOf('b'));
  assert.ok(near(a.dayWh, 60 + 90 + 70, 1e-3), `a counted ${a.dayWh} Wh in an hour at 220 W`);
  assert.ok(near(b.dayWh, 60, 1e-3), `b counted ${b.dayWh} Wh in an hour at 60 W`);
  assert.ok(near(a.daySeconds, 3600) && near(b.daySeconds, 3600));
  // A tile added later starts from zero; the others keep counting.
  const d2 = doc(['a'], ['b', { baseW: 0, gpu: false }], ['c']);
  run(d2, SENS, T0 + 3601000, 60);
  assert.ok(near(stored(C.energyKeyOf('c')).daySeconds, 60));
  assert.ok(near(stored(C.energyKeyOf('a')).daySeconds, 3661));
  // Changing a setting changes what is counted from now on, not the history.
  run(doc(['a', { baseW: 20 }]), SENS, T0 + 3662000, 10);
  assert.ok(stored(C.energyKeyOf('a')).dayWh > 220, 'the history survives a new setting');
  // What each tile shows is its own.
  assert.ok(/counted 1\.0 h today/.test(draw('energy-cost', {}, { s: SENS, id: 'a' }).textContent));
  assert.ok(/counted 0\.0 h today/.test(draw('energy-cost', {}, { s: SENS, id: 'c' }).textContent));
});

t('the total kept before goes to the first tile, once', () => {
  const legacy = C.energyNow(SENS, W.propsOf(W.registry['energy-cost'], {})).key;
  assert.ok(legacy.startsWith('xe-energy-v2:'));
  const day = new Date(T0);
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  ctx.localStorage.setItem(legacy, JSON.stringify({ day: key(day), month: key(day).slice(0, 7), dayWh: 500, monthWh: 9000, daySeconds: 7200, monthSeconds: 90000, at: T0 - 1000 }));
  // Fresh ids: no tile of this test has asked for its history before.
  const d = doc(['m1'], ['m2']);
  run(d, SENS, T0, 1);
  const first = stored(C.energyKeyOf('m1')), second = stored(C.energyKeyOf('m2'));
  assert.ok(first.monthWh >= 9000 && first.dayWh >= 500, 'the first tile on the pages continues the old total');
  assert.ok(second.monthWh < 1, 'the second starts its own');
  assert.strictEqual(stored(legacy).movedTo, 'm1');
  // Not handed out again to a tile added later.
  run(doc(['m1'], ['m2'], ['m3']), SENS, T0 + 2000, 1);
  assert.ok(stored(C.energyKeyOf('m3')).monthWh < 1);
});

// ---- the agent's ledger (energy.history) -----------------------------------
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayRow = (date, cpuWh, gpuWh, coveredSec, cpuSec = coveredSec, gpuSec = coveredSec) => ({ date, cpuWh, gpuWh, coveredSec, cpuSec, gpuSec });
const P = { baseW: 70, cpuW: 120, gpu: true };

t('the ledger: measured as it is, the rest over the same covered time', () => {
  const now = new Date(2026, 11, 14, 15, 0, 0);
  // 6 h 20 min of today; two earlier days of the month; one of last month, which is not this month's.
  const hist = { since: '2026-11-30', cpuNow: true, gpuNow: true, gpuCount: 1, maxGapSec: 15,
    days: [dayRow('2026-11-30', 500, 500, 36000), dayRow('2026-12-12', 300, 600, 36000), dayRow('2026-12-13', 0, 0, 0), dayRow('2026-12-14', 190, 380, 22800)] };
  const r = C.energyFromLedger(hist, P, {}, now);
  assert.ok(near(r.day.measuredWh, 570) && near(r.day.cpuWh, 190) && near(r.day.gpuWh, 380));
  assert.ok(near(r.day.restWh, 70 * 22800 / 3600), 'the rest of the machine: its watts times the covered time, not the whole day');
  assert.ok(near(r.day.estimatedWh, r.day.restWh) && near(r.day.cpuEstWh, 0), 'a CPU that was read all along is not estimated');
  assert.ok(near(r.day.wh, 570 + 70 * 22800 / 3600));
  assert.strictEqual(r.day.coveredSec, 22800);
  assert.ok(near(r.month.measuredWh, 900 + 570) && near(r.month.restWh, 70 * (36000 + 22800) / 3600), 'this month only, and a day with nothing recorded adds nothing');
  assert.strictEqual(r.month.days, 2);
  // The graphics card switched off in the tile's settings is left out.
  assert.ok(near(C.energyFromLedger(hist, { ...P, gpu: false }, {}, now).day.measuredWh, 190));
  // The month's pace counts from the first day on record in this month.
  assert.ok(near(r.onRecordDays, 13 + 15 / 24));
  assert.ok(r.projectedWh > r.month.wh);
  const late = C.energyFromLedger({ ...hist, since: '2026-12-12' }, P, {}, now);
  assert.ok(near(late.onRecordDays, 2 + 15 / 24), 'a ledger that began on the 12th has two and a bit days of pace, not thirteen');
});

t('the ledger: the CPU is estimated only for the time it had no reading', () => {
  const now = new Date(2026, 11, 14, 15, 0, 0);
  // Covered 10 h; the CPU's meter answered for 4 h of them.
  const hist = { since: '2026-12-14', days: [dayRow('2026-12-14', 200, 0, 36000, 14400, 0)] };
  // This tile has seen the CPU modelled at 50 W on average today.
  const local = { day: '2026-12-14', month: '2026-12', dayModelWh: 100, dayModelSeconds: 7200 };
  const r = C.energyFromLedger(hist, P, local, now);
  assert.ok(near(r.day.cpuEstWh, 50 * 6), `6 h without a reading at 50 W, got ${r.day.cpuEstWh}`);
  assert.ok(near(r.day.cpuWh, 200), 'what was measured stays as measured');
  assert.ok(near(r.day.estimatedWh, 300 + 700) && near(r.day.measuredWh, 200));
  assert.strictEqual(r.day.cpuBlindSec, 21600);
  // No average yet: the model at the load of this moment stands in.
  assert.ok(near(C.energyFromLedger(hist, P, {}, now, 40).day.cpuEstWh, 240));
  // Nothing to model with: the time is named as not counted, not guessed.
  const lost = C.energyFromLedger(hist, P, {}, now, null);
  assert.ok(near(lost.day.cpuEstWh, 0) && lost.day.cpuLostSec === 21600);
  // The tile's own count keeps the modelled CPU apart for this.
  run(doc(['mod']), { ...SENS, packageWatts: -1 }, T0, 600);
  const kept = stored(C.energyKeyOf('mod'));
  assert.ok(near(kept.dayModelSeconds, 600) && near(kept.dayModelWh, 120 * (0.18 + 0.82 * 0.5) * 600 / 3600, 1e-3));
  // Also while the meter answers, so a meter that only answered later still has a steady stand-in.
  run(doc(['meas']), SENS, T0, 600);
  const m2 = stored(C.energyKeyOf('meas'));
  assert.ok(near(m2.dayModelSeconds, 600) && near(m2.dayWh, 220 * 600 / 3600, 1e-3), 'the model is averaged beside the count, and is not in it');
});

t('how long a figure covers, in words', () => {
  assert.strictEqual(C.coverText(22800), '6 h 20 min');
  assert.strictEqual(C.coverText(30), '<1 min');
  assert.strictEqual(C.coverText(2700), '45 min');
  assert.strictEqual(C.coverText(7200), '2 h');
  assert.strictEqual(C.coverText(212 * 3600 + 900), '212 h');
  assert.strictEqual(C.coverText(10 * 3600 + 900), '10 h');
  assert.strictEqual(C.coverText(9 * 3600 + 900), '9 h 15 min');
});

const tick = () => new Promise((r) => setImmediate(r));
const reset = () => { ctx.localStorage.clear(); Object.assign(C.ledger, { askedAt: 0, asking: false, settled: false, v: null, at: 0 }); };

(async () => {
  // The tile on the panel: asks the agent, shows what it covers.
  reset();
  const today = key(new Date());
  const answer = { since: today, cpuNow: true, gpuNow: true, gpuCount: 1, maxGapSec: 15, days: [dayRow(today, 190, 380, 22800)] };
  const calls = [];
  ctx.edgeline = { call: (method, params) => { calls.push([method, params]); return Promise.resolve(answer); } };
  let c = draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'L1' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(calls)), [['energy.history', { days: 31 }]], 'asked when the tile is first drawn');
  assert.ok(!/counted|over .* of today/.test(c.textContent) && /…/.test(text(c, 'en-cells')), 'no figure while the first answer is on its way');
  await tick();
  c = draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'L1' });
  assert.ok(/over 6 h 20 min of today/.test(c.textContent), 'what today\'s figure covers: ' + c.textContent);
  assert.ok(!/counted .* h today/.test(c.textContent));
  const kwh = (190 + 380 + 70 * 22800 / 3600) / 1000;
  const cells = c.querySelectorAll('en-cell');
  assert.strictEqual(cells[0].textContent, `TODAY€${(kwh * 0.25).toFixed(2)}${kwh.toFixed(2)} kWh`);
  assert.strictEqual(cells[1].textContent, `THIS MONTH€${(kwh * 0.25).toFixed(2)}${kwh.toFixed(1)} kWh in 6 h 20 min`);
  assert.strictEqual(cells[0].title, '0.57 kWh measured + 0.44 kWh estimated');
  const led = c.querySelectorAll('en-led')[0].children.map((x) => x.textContent);
  assert.deepStrictEqual(led, ['Today: 0.57 kWh measured + 0.44 kWh estimated', 'This month: 0.57 kWh measured + 0.44 kWh estimated, over 6 h 20 min on 1 day']);
  assert.strictEqual(text(c, 'm-q'), 'ESTIMATE');
  n++;

  // Two tiles, many redraws: one question a minute, however often they are drawn.
  for (let i = 0; i < 50; i++) { draw('energy-cost', {}, { s: SENS, id: 'L1' }); draw('energy-cost', { baseW: 0 }, { s: SENS, id: 'L2' }); }
  await tick();
  assert.strictEqual(calls.length, 1, 'not asked again within the minute');
  C.ledgerNow(Date.now() + 61000);
  await tick();
  assert.strictEqual(calls.length, 2, 'asked again after a minute');
  C.ledgerNow(Date.now() + 61500);
  assert.strictEqual(calls.length, 2);
  // Each tile applies its own settings to the one answer.
  c = draw('energy-cost', { baseW: 0 }, { s: SENS, w: 6, h: 4, id: 'L2' });
  assert.strictEqual(c.querySelectorAll('en-cell')[0].textContent, 'TODAY€0.140.57 kWh');
  assert.strictEqual(c.querySelectorAll('en-led')[0].children[0].textContent, 'Today: 0.57 kWh measured + 0.00 kWh estimated');
  n++;

  // A CPU with no meter for part of the time: said on the tile.
  reset();
  ctx.edgeline = { call: () => Promise.resolve({ since: today, days: [dayRow(today, 100, 300, 36000, 14400, 18000)] }) };
  draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'L3' });
  await tick();
  c = draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'L3' });
  const more = c.querySelectorAll('en-led')[0].children.map((x) => x.textContent);
  assert.ok(more.includes('CPU worked out from its load for 6 h'), more.join(' | '));
  assert.ok(more.includes('Graphics card measured for 5 h of that'), more.join(' | '));
  n++;

  // An agent that does not know the call: the tile's own count, and no error.
  reset();
  let asked = 0;
  ctx.edgeline = { call: () => { asked++; return Promise.reject(new Error('Method not found: energy.history')); } };
  run(doc(['F1']), SENS, Date.now() - 3600000, 3600);
  draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'F1' });
  await tick();
  c = draw('energy-cost', {}, { s: SENS, w: 6, h: 4, id: 'F1' });
  assert.strictEqual(asked, 1);
  assert.ok(/counted \d+\.\d h today/.test(c.textContent), 'falls back to the count kept in the page: ' + c.textContent);
  assert.ok(!/error|not found|failed/i.test(c.textContent), 'and shows no error for it');
  assert.ok(!c.querySelectorAll('en-led').length);
  assert.ok(/€0\.\d\d/.test(c.querySelectorAll('en-cell')[1].textContent));
  // A call that throws outright, or an answer that is not the ledger's, is the same.
  reset();
  ctx.edgeline = { call: () => { throw new Error('gone'); } };
  draw('energy-cost', {}, { s: SENS, id: 'F2' });
  await tick();
  assert.ok(/counted 0\.0 h today/.test(draw('energy-cost', {}, { s: SENS, id: 'F2' }).textContent));
  reset();
  ctx.edgeline = { call: () => Promise.resolve({ ok: false }) };
  draw('energy-cost', {}, { s: SENS, id: 'F3' });
  await tick();
  assert.ok(/counted 0\.0 h today/.test(draw('energy-cost', {}, { s: SENS, id: 'F3' }).textContent));
  // The editor's preview has no agent: it never asks.
  reset();
  asked = 0;
  ctx.edgeline = { call: () => { asked++; return Promise.resolve(answer); } };
  draw('energy-cost', {}, { s: SENS, id: 'F4', preview: true });
  assert.strictEqual(asked, 0);
  delete ctx.edgeline;
  n++;

  console.log(`energy: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
