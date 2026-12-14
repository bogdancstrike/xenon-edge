// SPDX-License-Identifier: GPL-3.0-or-later
// The measurement labels have Romanian: what kind of number a reading is,
// missing and stale readings, the health checks, the energy split, the disk
// and fan pickers, and the small labels. Sentences built from parts (a list
// of checks, a part and its kind) are translated part by part by the kit.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const rig = require('./helpers/widget-rig')(['widgets-system.js', 'widgets-plus.js', 'widgets-desktop.js', 'widgets-community.js', 'widgets-gaming.js', 'widgets-activity.js', 'widgets-ai.js', 'widgets-media2.js', 'widgets-fun.js']);
const { W, K, ctx, draw, text } = rig;

// The translation engine and the dictionary, as the page loads them.
const page = { console, Date };
page.globalThis = page; page.window = page;
page.document = { documentElement: {}, body: null, addEventListener() {} };
vm.createContext(page);
for (const f of ['i18n.js', 'i18n-ro.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), page);
const { I18N } = page;
I18N.setLang('ro');

let n = 0;
const ro = (en, want) => {
  const got = I18N.t(en);
  assert.notStrictEqual(got, en, `no Romanian for "${en}"`);
  if (want) assert.strictEqual(got, want);
  n++;
};

// Words and sentences the kit and the tiles show as they are.
for (const en of [
  'ADDED UP', 'ESTIMATE', 'SUM', 'no reading for', 'waiting', 'no reading', 'not reported',
  'Waiting for the first reading', 'No reading right now', 'No reading from this source', 'The last sample came without it.',
  'The agent has stopped sending readings. These are the last ones received.',
  'All good', 'Keep an eye', 'Needs attention', 'Partial data', 'Waiting for readings', 'No readings',
  'CPU temperature', 'GPU temperature', 'Memory', 'Root disk', 'GPU memory', 'Services', 'Battery',
  'Warning', 'Critical', 'Unavailable', 'Waiting', 'none failed', 'every check has a reading and is normal',
  'modelled', 'assumed', 'modelled from load', 'Rest', 'GPU not counted: no reading',
  'Busiest disk (automatic)', 'All disks added up', 'Fastest fan (automatic)', 'Disk not connected', 'Fan not found',
  'PAUSED · DECORATIVE', 'DECORATIVE WAVEFORM', '1% LOW', 'NO IDLE CHECK', 'Token estimate', 'LOCAL LLM · FIT ESTIMATE', 'LLM FIT ESTIMATE',
]) ro(en);
// Why a reading is missing, for every shared reading.
for (const id of Object.keys(K.METRICS)) ro(K.whyMissing(id));
// The editor's texts for the tiles that changed.
for (const id of ['health', 'system-health', 'energy-cost', 'disk-io', 'fans', 'speed-test', 'visualizer', 'track-waveform', 'fan-noise', 'gm-fps', 'time-tracker', 'cooling-health', 'ai-local-llm', 'ai-tokens']) {
  ro(W.registry[id].desc);
}
// The choices of the two new pickers.
for (const [id, key] of [['disk-io', 'device'], ['fans', 'sensor']]) for (const o of W.registry[id].props.find((p) => p.key === key).options) ro(o[1]);
// Texts with a number or a name in them.
ro('4 of 6 checks normal', '4 din 6 verificări normale');
ro('6 of 7 checks available', '6 din 7 verificări disponibile');
ro('· 4 of 6', '· 4 din 6');
ro('counted 3.5 h today', 'contorizat 3.5 h azi');
ro('over 6 h 20 min of today', 'pe 6 h 20 min din ziua de azi');
ro('12.3 kWh in 212 h', '12.3 kWh în 212 h');
ro('Today: 0.57 kWh measured + 0.44 kWh estimated', 'Azi: 0.57 kWh măsurați + 0.44 kWh estimați');
ro('This month: 8.10 kWh measured + 4.20 kWh estimated, over 212 h on 9 days', 'Luna aceasta: 8.10 kWh măsurați + 4.20 kWh estimați, pe 212 h în 9 zile');
ro('This month: 0.57 kWh measured + 0.44 kWh estimated, over 6 h 20 min on 1 day');
ro('0.57 kWh measured + 0.44 kWh estimated', '0.57 kWh măsurați + 0.44 kWh estimați');
ro('CPU not counted for 2 h: no reading');
ro('CPU worked out from its load for 6 h');
ro('Graphics card measured for 5 h of that');
ro('Counted by the agent whenever it runs. Time it was not running is left out, not filled in.');
ro('Counted by this panel, only while it is on.');
ro('nvme0n1 · busiest', 'nvme0n1 · cel mai ocupat');
ro('nct6798/fan2 · 1180 rpm now');
ro('sdz is not there now. Pick another in this tile\'s settings.');
ro('HTTPS request · HTTP 200', 'Cerere HTTPS · HTTP 200');
ro('failed requests 10%', 'cereri eșuate 10%');
ro('94.2 Mbit/s down');
ro('Board (nct6798/fan2) at 59% of the 2000 rpm set as its top speed');
ro('Lows: the FPS that 99 % and 99.9 % of 5,760 log samples beat');
ro('30 of 120 idle minutes sampled: no verdict yet');
ro('+6.0 °C at idle: 150 idle min over 3 days, against 120 when clean');
ro('baseline 40.0 °C · 120 idle min');
ro('nvme0n1 · read 12.5 MiB/s · write 3.0 MiB/s', 'nvme0n1 · citire 12.5 MiB/s · scriere 3.0 MiB/s');

// Sentences built from parts: the kit translates each part.
ctx.I18N = I18N;
const H = K.health({ sampledAtMs: Date.now(), cpuTempC: 93, ramPct: 40, diskUsedPct: 44, failedUnits: 2, gpus: [] });
assert.strictEqual(H.detail(false), 'TEMP. CPU 93°C · 2 servicii căzute · Fără citire: Temperatura GPU, Memorie GPU');
n++;
const S = { cpuLoadPct: 50, packageWatts: -1, gpuPowerW: 90, gpus: [{ id: 'g0', name: 'GPU', powerW: 90 }], gpuIdsShown: ['g0'] };
const e = draw('energy-cost', {}, { s: S, w: 6, h: 4, id: 'ro1' });
assert.strictEqual(text(e, 'en-sub'), 'GPU măsurat · CPU modelat · Restul presupus');
assert.ok(e.querySelectorAll('en-lg').some((x) => /^Restul 70 W/.test(x.textContent)), e.textContent);
n += 2;
delete ctx.I18N;
// English is untouched.
assert.strictEqual(K.health({ sampledAtMs: Date.now(), cpuTempC: 93, ramPct: 40, diskUsedPct: 44, failedUnits: 0, gpus: [] }).detail(false), 'CPU TEMP 93°C · No reading: GPU temperature, GPU memory');
n++;

console.log(`measure-i18n: ${n} checks passed`);
