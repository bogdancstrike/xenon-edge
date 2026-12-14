// SPDX-License-Identifier: GPL-3.0-or-later
// The two health tiles (Health light, System health) share one evaluation,
// K.health: a list of checks, each Normal / Warning / Critical / Unavailable /
// Waiting. A check without a reading is never counted as passed, and the
// tiles say how many checks the verdict rests on.
'use strict';
const assert = require('assert');
const { K, draw, find, text, clean, same } = require('./helpers/widget-rig')(['widgets-system.js', 'widgets-desktop.js', 'widgets-plus.js']);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const OK = { cpuLoadPct: 10, cpuTempC: 52, gpuTempC: 60, ramPct: 40, diskUsedPct: 44, gpuMemUsedGiB: 3, gpuMemTotalGiB: 12, failedUnits: 0, batteryPct: -1 };
const NO_GPU = { ...OK, gpuTempC: -1, gpuMemUsedGiB: 0, gpuMemTotalGiB: 0 };
const NET = { available: true, state: 'connected', internet: 'full' };
const DESK = { network: NET, services: { available: true, failed: 0 }, power: { available: true, battery: { present: false } } };
const states = (H) => Object.fromEntries(H.checks.map((c) => [c.id, c.state]));

t('all six checks have a reading and are normal: All good', () => {
  const H = K.health(OK);
  assert.strictEqual(H.total, 6);
  assert.strictEqual(H.available, 6);
  assert.strictEqual(H.level, 'normal');
  assert.strictEqual(H.title, 'All good');
  assert.strictEqual(H.coverage, '6 of 6');
  assert.strictEqual(H.basis, '6 of 6 checks normal');
  same(H.checks.map((c) => c.name), ['CPU temperature', 'GPU temperature', 'Memory', 'Root disk', 'GPU memory', 'Services']);
  assert.ok(H.checks.every((c) => c.label === 'Normal' && c.value !== '—'));
});

t('a missing check never counts towards All good', () => {
  const H = K.health(NO_GPU);
  assert.strictEqual(H.level, 'unknown');
  assert.strictEqual(H.title, 'Partial data');
  assert.strictEqual(H.coverage, '4 of 6');
  assert.strictEqual(H.basis, '4 of 6 checks available');
  same(H.missing, ['GPU temperature', 'GPU memory']);
  assert.strictEqual(states(H).gpuTemp, 'unavailable');
  assert.strictEqual(H.checks.find((c) => c.id === 'gpuTemp').label, 'Unavailable');
  // Even one: five normal checks and no word from systemd is not "All good".
  assert.notStrictEqual(K.health({ ...OK, failedUnits: -1 }).title, 'All good');
  assert.notStrictEqual(K.health({ ...OK, failedUnits: undefined }).title, 'All good');
});

t('before the first snapshot every check is waiting, not unavailable', () => {
  const H = K.health({});
  assert.strictEqual(H.available, 0);
  assert.ok(H.checks.every((c) => c.state === 'waiting' && c.label === 'Waiting'));
  assert.strictEqual(H.title, 'Waiting for readings');
  assert.strictEqual(K.health({ cpuLoadPct: 3 }).title, 'No readings', 'a snapshot with none of the six');
  assert.strictEqual(K.health({}).checked, 0);
});

t('warnings and criticals are found among the checks that can be read', () => {
  const warm = K.health({ ...NO_GPU, cpuTempC: 80 });
  assert.strictEqual(warm.level, 'warning');
  assert.strictEqual(warm.title, 'Keep an eye');
  assert.strictEqual(states(warm).cpuTemp, 'warning');
  assert.strictEqual(warm.coverage, '4 of 6', 'the coverage is still said');
  const bad = K.health({ ...OK, ramPct: 97, failedUnits: 2 });
  assert.strictEqual(bad.level, 'critical');
  assert.strictEqual(bad.title, 'Needs attention');
  same(bad.issues.map((i) => i[0]), ['bad', 'bad']);
  assert.ok(/2 failed services/.test(bad.issues[1][1]));
  assert.strictEqual(K.health({ ramPct: 97 }).issues[0][0], 'bad');
});

t('the desktop adds the internet and, where there is one, the battery', () => {
  const H = K.health(OK, DESK, { desktop: true });
  assert.strictEqual(H.total, 7, 'no battery on a desktop: seven checks');
  assert.strictEqual(H.title, 'All good');
  assert.strictEqual(states(H).network, 'normal');
  const lap = K.health(OK, { ...DESK, power: { available: true, battery: { present: true, percent: 9, state: 'discharging' } } }, { desktop: true });
  assert.strictEqual(lap.total, 8);
  assert.strictEqual(states(lap).battery, 'critical');
  assert.strictEqual(states(K.health(OK, { ...DESK, power: { available: true, battery: { present: true, percent: 9, state: 'charging' } } }, { desktop: true })).battery, 'normal');
  // No word about the network yet: it waits, and the verdict is not All good.
  const early = K.health(OK, {}, { desktop: true });
  assert.strictEqual(states(early).network, 'waiting');
  assert.strictEqual(early.title, 'Partial data');
  assert.strictEqual(early.coverage, '6 of 7');
  assert.strictEqual(states(K.health(OK, { ...DESK, network: { available: false } }, { desktop: true })).network, 'unavailable');
  assert.strictEqual(K.health(OK, { ...DESK, network: { available: true, state: 'disconnected' } }, { desktop: true }).title, 'Needs attention');
  assert.strictEqual(K.health(OK, { ...DESK, network: { available: true, state: 'connected', internet: 'portal' } }, { desktop: true }).title, 'Keep an eye');
  // systemd's own answer wins over the snapshot's figure.
  assert.strictEqual(states(K.health(OK, { ...DESK, services: { available: true, failed: 3 } }, { desktop: true })).services, 'critical');
});

t('both tiles draw that one evaluation, with the coverage at every size', () => {
  const extra = { system: DESK };
  for (const [s, title, light, system] of [[OK, 'All good', '6 of 6', '7 of 7'], [NO_GPU, 'Partial data', '4 of 6', '5 of 7'], [{ ...OK, cpuTempC: 95 }, 'Needs attention', '6 of 6', '7 of 7']]) {
    for (const [w, hgt] of [[2, 1], [4, 2], [6, 4], [10, 6]]) {
      const a = draw('health', {}, { s, w, h: hgt });
      const b = draw('system-health', {}, { s, extra, w, h: hgt });
      assert.ok(a.textContent.includes(title) && a.textContent.includes(light), `health ${w}x${hgt}: ${a.textContent}`);
      assert.ok(b.textContent.includes(title) && b.textContent.includes(system), `system-health ${w}x${hgt}: ${b.textContent}`);
      clean(a); clean(b);
      // A tall tile lists every check with its state in words.
      assert.strictEqual(a.querySelectorAll('hc-row').length, hgt >= 3 ? 6 : 0);
      assert.strictEqual(b.querySelectorAll('hc-row').length, hgt >= 3 ? 7 : 0);
    }
  }
  const tall = draw('health', {}, { s: { ...NO_GPU, cpuTempC: 80 }, w: 6, h: 4 });
  const rows = tall.querySelectorAll('hc-row').map((r) => [text(r, 'hc-name'), text(r, 'hc-val'), text(r, 'hc-state')]);
  assert.deepStrictEqual(rows[0], ['CPU temperature', '80 °C', 'Warning']);
  assert.deepStrictEqual(rows[1], ['GPU temperature', '—', 'Unavailable']);
  assert.deepStrictEqual(rows[2], ['Memory', '40%', 'Normal']);
  assert.deepStrictEqual(rows[5], ['Services', 'none failed', 'Normal']);
  // Small: the missing checks are named in the line under the verdict.
  assert.ok(/No reading: GPU temperature, GPU memory/.test(draw('health', {}, { s: NO_GPU }).textContent));
  assert.ok(find(draw('health', {}, { s: NO_GPU }), 'unknown'), 'a grey light, not a green one');
  assert.ok(!find(draw('health', {}, { s: NO_GPU }), 'ok'));
  assert.ok(/Waiting/.test(draw('health', {}, { s: {}, w: 6, h: 4 }).textContent));
});

console.log(`health: ${n} checks passed`);
