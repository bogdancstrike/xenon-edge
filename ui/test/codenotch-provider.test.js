// Codenotch: the provider against a fake worker (what it runs, what it
// refuses, AC-5.9.1/5.9.3), and the vendored renderer through a recording
// context (it may only use what the plugin's canvas adapter implements).
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CodenotchProvider } = require('../providers/codenotch');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'el-codenotch-'));
const log = path.join(tmp, 'calls.jsonl');
const worker = path.join(tmp, 'worker');
// Records its argv; --snapshot prints a snapshot, or fails when told to.
fs.writeFileSync(worker, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (fs.existsSync(${JSON.stringify(path.join(tmp, 'fail'))})) { process.stderr.write('boom: worker broke\\n'); process.exit(3); }
if (args[0] === '--search') { console.log(JSON.stringify({ query: args[1], results: [{ name: 'Cluj', label: 'Cluj, Romania', latitude: 46.77, longitude: 23.6 }] })); process.exit(0); }
console.log(JSON.stringify({ version: 't', generatedAt: 1, settings: { clock24: true }, widgets: {},
  providers: [{ id: 'claude', enabled: true, status: 'ok', windows: [{ id: 'session', fraction: 0.4 }] },
              { id: 'cursor', enabled: false, status: 'disabled', windows: [] }] }));
`, { mode: 0o755 });
const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

(async () => {
  const c = new CodenotchProvider({ worker });
  const states = [];
  c.on('state', (s) => states.push(s));

  // AC-5.9.1: the worker's snapshot, republished as it is.
  const s1 = await c.act('codenotch.state');
  assert.strictEqual(s1.ready, true);
  assert.strictEqual(s1.worker, 'custom');
  assert.deepStrictEqual(s1.providers.map((p) => p.id), ['claude', 'cursor']);
  assert.strictEqual(s1.providers[0].windows[0].fraction, 0.4);
  assert.deepStrictEqual(calls().pop(), ['--snapshot']);
  assert.strictEqual(states.length, 1);

  // Actions go to the worker in its own argument shapes.
  await c.act('codenotch.set', { key: 'clock24', value: false });
  assert.deepStrictEqual(calls().slice(-2), [['--set', 'clock24', 'false'], ['--snapshot']]);
  await c.act('codenotch.autoContinue', { key: 'claude#abc-123', on: true });
  assert.deepStrictEqual(calls().slice(-2)[0], ['--auto-continue', 'claude#abc-123', 'on']);
  await c.act('codenotch.disable', { id: 'claude' });
  assert.deepStrictEqual(calls().slice(-2)[0], ['--disable', 'claude']);
  const found = await c.act('codenotch.search', { place: '  Cluj  ' });
  assert.strictEqual(found[0].label, 'Cluj, Romania');
  assert.deepStrictEqual(calls().pop(), ['--search', 'Cluj']);
  await c.act('codenotch.location', { location: found[0] });
  const loc = calls().find((a) => a[0] === '--location');
  assert.deepStrictEqual(JSON.parse(loc[1]), { label: 'Cluj, Romania', latitude: 46.77, longitude: 23.6 });
  await c.act('codenotch.location', { location: {} });
  assert.deepStrictEqual(JSON.parse(calls().filter((a) => a[0] === '--location').pop()[1]), {});

  // What it refuses, before the worker ever runs.
  const before = calls().length;
  await assert.rejects(c.act('codenotch.set', { key: 'disabled', value: [] }), /cannot be changed/);
  await assert.rejects(c.act('codenotch.set', { key: 'weatherLat', value: 1 }), /cannot be changed/);
  await assert.rejects(c.act('codenotch.autoContinue', { key: 'claude#x; not-a-key', on: true }), /bad session key/);
  await assert.rejects(c.act('codenotch.enable', { id: '../../etc' }), /bad provider id/);
  await assert.rejects(c.act('codenotch.location', { location: { label: 'X', latitude: 'north' } }), /bad coordinates/);
  await assert.rejects(c.act('codenotch.nope', {}), /unknown action/);
  assert.strictEqual(calls().length, before, 'a refused action must not run the worker');

  // AC-5.9.3: a failed scan keeps the last real snapshot and says why.
  fs.writeFileSync(path.join(tmp, 'fail'), '');
  const s2 = await c.act('codenotch.refresh');
  assert.strictEqual(s2.ready, true);
  assert.strictEqual(s2.providers[0].windows[0].fraction, 0.4);
  assert.match(s2.error, /boom: worker broke/);
  fs.unlinkSync(path.join(tmp, 'fail'));
  assert.strictEqual((await c.act('codenotch.refresh')).error, '');

  // No worker at all: a clear error, not a crash.
  const none = new CodenotchProvider({ worker: path.join(tmp, 'missing') });
  const s3 = await none.act('codenotch.state');
  assert.strictEqual(s3.ready, false);
  assert.ok(s3.error);

  // The renderer through a recording context: every cairo call it makes must
  // be one the plugin's adapter implements.
  global.window = global;
  require('../bundled-plugins/dev.edgeline.codenotch/codenotch-bundle.js');
  require('../bundled-plugins/dev.edgeline.codenotch/sample.js');
  const C = global.CN;
  const adapter = fs.readFileSync(path.join(__dirname, '../bundled-plugins/dev.edgeline.codenotch/main.js'), 'utf8');
  const implemented = new Set([...adapter.matchAll(/^\s{4}(\w+)\(/gm)].map((m) => m[1]));
  const used = new Set();
  const cr = new Proxy({}, { get: (_t, k) => { used.add(String(k)); return () => ({ width: 10, x_advance: 10 }); } });
  C.setTextEngine(() => {}, () => 10);
  const snap = global.CN_SAMPLE();
  C.configureBands(snap.settings);
  const ps = C.orderProviders(snap.providers.filter((p) => p.enabled), snap.settings);
  for (const edge of ['top', 'bottom', 'right']) {
    C.drawNotch(cr, { providers: ps, widgets: Object.keys(C.WIDGET_EXTENT), data: snap.widgets, settings: snap.settings, edge, progress: 1, phase: 1 });
  }
  for (const p of ps) C.drawCard(cr, p, C.D.cardWidth, 600, { ...snap.settings, forecast: true });
  for (const k of Object.keys(C.WIDGET_EXTENT)) C.drawWidgetCard(cr, C.widgetCard(k, snap.widgets[k], snap.settings), C.D.cardWidth, snap.settings);
  for (const p of ps) C.ring(cr, p, 30, 30, 0, 1, { weeklyRing: 'outer', windowClock: true });
  const missing = [...used].filter((k) => !implemented.has(k) && k !== 'then');
  assert.deepStrictEqual(missing, [], `render.js calls cairo methods the adapter lacks: ${missing.join(', ')}`);
  // A missing figure is a dash, never 0% (AC-5.9.3).
  assert.strictEqual(C.widgetValue('cpu', {}), '—');
  assert.ok(!/0%/.test(C.percentText(undefined, {})), 'no reading must not read as 0%');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('codenotch-provider: ok');
})().catch((e) => { console.error(e); process.exit(1); });
