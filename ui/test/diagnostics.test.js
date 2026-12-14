// Diagnostics: facts in, checks out. Every case is made-up facts, so no
// agent, panel or desktop is needed.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const D = require('../diagnostics');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const find = (r, id) => r.groups.flatMap((g) => g.checks).find((c) => c.id === id);

// A machine where everything is as it should be.
const healthy = () => ({
  at: '2026-12-14 07:30 UTC',
  system: { distro: 'Ubuntu 26.04', kernel: '7.0.0', desktop: 'ubuntu:GNOME', electron: '39.0.0' },
  app: { version: '0.8.0', kind: 'deb', sandbox: true, sessionType: 'wayland', crashes: { recent: 0, last: '' }, autostart: { enabled: true } },
  agent: { connected: true, version: '0.8.0', perf: { windowSec: 7200, lagP99: 1.7, cpuPct: 0.9, rssKb: 54776 } },
  info: { sessionType: 'wayland', ddcutil: '2.2.5' },
  device: { present: true, accessible: true, product: 'XENEON EDGE', serial: '274926345656' },
  ddc: { ready: true, message: 'Edge found on i2c bus 7' },
  display: { found: true, active: true, connector: 'DP-2', heightPx: 720, widthPx: 2560, scale: 1.25 },
  dashboard: { open: true, where: 'edge' },
  touch: { checks: [{ check: 'Touch controller', detail: 'on the USB bus', fix: '', status: 'ok' }, { check: 'Last frame', detail: 'no touch seen yet', fix: '', status: 'skipped' }] },
  companion: { gnome: true, installed: true, enabled: true, running: true, outdated: false, runningVersion: 5 },
  fence: { enabled: true, active: true, fenced: true, error: '' },
  tray: { visible: true },
  sensors: { cpuTempC: 55, packageWatts: 41.2, packageDomain: 'package-0', gpuOk: true, gpuName: 'GPU', gpuSource: 'nvml', gpuPowerW: 23, fanRpm: 900, fanChip: 'nct6798', batteryPct: -1, notifyActive: true },
  sensorsAgeMs: 400,
  plugins: [{ id: 'a', name: 'Notes', enabled: true }, { id: 'b', name: 'Docker', enabled: false }],
});

test('nothing known is never reported as fine', () => {
  const r = D.evaluate({});
  assert.equal(r.counts.ok, 0, 'no check may pass on no facts');
  assert.equal(find(r, 'agent.connection').status, 'problem');
  for (const id of ['app.version', 'app.crashes', 'app.autostart', 'panel.usb', 'panel.display', 'panel.ddc', 'panel.dashboard', 'touch.none', 'desk.session', 'desk.companion', 'desk.fence', 'desk.tray', 'read.none', 'plug.none']) {
    assert.equal(find(r, id).status, 'unknown', id);
  }
});

test('a healthy machine has no problems and no notes', () => {
  const r = D.evaluate(healthy());
  assert.equal(r.counts.problem, 0);
  assert.equal(r.counts.warn, 0);
  assert.equal(r.counts.unknown, 0);
  assert.equal(find(r, 'read.battery').status, 'off', 'no battery is not a fault');
  assert.equal(find(r, 'touch.1').status, 'off', 'a check the agent skipped is not a pass');
  assert.match(find(r, 'touch.1').detail, /^Not looked at/);
  assert.match(find(r, 'panel.display').detail, /DP-2, 2560 × 720 at 125 %/);
  assert.match(find(r, 'plug.count').detail, /1 of 2 on: Notes/);
});

test('the agent connected says nothing about the panel: each link is its own check', () => {
  const f = healthy();
  f.device = { present: false };
  f.ddc = { ready: false, message: 'No display found' };
  f.display = { found: false };
  f.dashboard = { open: true, where: 'window' };
  const r = D.evaluate(f);
  assert.equal(find(r, 'agent.connection').status, 'ok');
  assert.equal(find(r, 'panel.usb').status, 'problem');
  assert.equal(find(r, 'panel.display').status, 'problem');
  assert.equal(find(r, 'panel.ddc').status, 'problem');
  assert.equal(find(r, 'panel.dashboard').status, 'warn');
  for (const id of ['panel.usb', 'panel.display', 'panel.ddc']) assert.ok(find(r, id).fix, `${id} says what to do`);
});

test('a panel on USB that the user may not open is a permission problem, with the way out', () => {
  const f = healthy();
  f.device = { present: true, accessible: false, product: 'XENEON EDGE' };
  const c = find(D.evaluate(f), 'panel.usb');
  assert.equal(c.status, 'problem');
  assert.match(c.fix, /udev/);
});

test('companion installed and on but not running: log out once, and the pointer stop says the same', () => {
  const f = healthy();
  f.companion = { gnome: true, installed: true, enabled: true, running: false, outdated: false, runningVersion: 0 };
  f.fence = { enabled: true, active: true, fenced: false, error: '' };
  const r = D.evaluate(f);
  assert.equal(find(r, 'desk.companion').status, 'problem');
  assert.match(find(r, 'desk.companion').fix, /Log out and back in/);
  assert.equal(find(r, 'desk.fence').status, 'problem');
  assert.match(find(r, 'desk.fence').fix, /Log out and back in/);
});

test('the pointer stop: off, waiting, in force and broken are four different things', () => {
  const f = healthy();
  const st = (fence) => { f.fence = fence; return find(D.evaluate(f), 'desk.fence').status; };
  assert.equal(st({ enabled: false }), 'off');
  assert.equal(st({ enabled: true, active: false, fenced: false }), 'off');
  assert.equal(st({ enabled: true, active: true, fenced: true }), 'ok');
  assert.equal(st({ enabled: true, active: true, fenced: false }), 'problem');
});

test('an older companion still running, no tray, and a desktop that is not GNOME', () => {
  const f = healthy();
  f.companion.outdated = true; f.companion.runningVersion = 3;
  f.tray = { visible: false };
  let r = D.evaluate(f);
  assert.equal(find(r, 'desk.companion').status, 'warn');
  assert.match(find(r, 'desk.companion').detail, /\(3\)/);
  assert.equal(find(r, 'desk.tray').status, 'warn');
  assert.match(find(r, 'desk.tray').fix, /app grid/);
  f.companion = { gnome: false, installed: false, enabled: false, running: false };
  r = D.evaluate(f);
  assert.equal(find(r, 'desk.companion').status, 'off');
});

test('readings this machine does not have are not known, with the reason; stale readings are a problem', () => {
  const f = healthy();
  Object.assign(f.sensors, { packageWatts: -1, fanRpm: -1, cpuTempC: -1, gpuOk: false, notifyActive: false, notifyError: 'refused' });
  let r = D.evaluate(f);
  for (const id of ['read.cpuPower', 'read.fans', 'read.cpuTemp', 'read.gpu']) {
    assert.equal(find(r, id).status, 'unknown', id);
    assert.ok(find(r, id).fix, `${id} explains`);
  }
  assert.equal(find(r, 'read.notify').status, 'warn');
  assert.equal(find(r, 'read.notify').detail, 'refused');
  assert.equal(find(r, 'read.fresh').status, 'ok');
  f.sensorsAgeMs = 95000;
  r = D.evaluate(f);
  assert.equal(find(r, 'read.fresh').status, 'problem');
  assert.match(find(r, 'read.fresh').detail, /2 min old/);
});

test('the app itself: no sandbox, a different agent, a slow agent, crashes, login entry off', () => {
  const f = healthy();
  f.app.sandbox = false; f.app.kind = 'appimage';
  f.agent.version = '0.7.0';
  f.agent.perf.lagP99 = 48;
  f.app.crashes = { recent: 2, last: '2026-12-11 23:54 process GPU gone: crashed (exit 133)' };
  f.app.autostart = { enabled: false };
  const r = D.evaluate(f);
  assert.equal(find(r, 'app.sandbox').status, 'warn');
  assert.match(find(r, 'app.sandbox').fix, /\.deb/);
  assert.match(find(r, 'app.version').detail, /AppImage/);
  assert.equal(find(r, 'agent.version').status, 'warn');
  assert.equal(find(r, 'agent.load').status, 'warn');
  assert.equal(find(r, 'app.crashes').status, 'warn');
  assert.match(find(r, 'app.crashes').detail, /2 in the last seven days/);
  assert.equal(find(r, 'app.autostart').status, 'off');
  assert.equal(find(D.evaluate(healthy()), 'agent.version'), undefined, 'no version row when they match');
  f.app.kind = 'deb';
  assert.match(find(D.evaluate(f), 'app.sandbox').detail, /--no-sandbox/, 'off for another reason than the AppImage says its own');
  // Connected, but one answer did not come: that check says so, the others stand.
  const g = healthy();
  g.touch = null; g.ddc = null;
  assert.match(find(D.evaluate(g), 'touch.none').detail, /did not answer/);
  assert.match(find(D.evaluate(g), 'panel.ddc').detail, /did not answer/);
  assert.equal(find(D.evaluate(g), 'panel.usb').status, 'ok');
});

test('the report: every check with its state, fixes only where something is wrong, nothing private', () => {
  const f = healthy();
  f.device.accessible = false;
  f.ddc = { ready: false, message: 'open /home/ana/.config/edgeline failed on anas-pc' };
  f.sensors.gpuName = 'card at 10:FF:E0:85:D9:C2';
  const r = D.evaluate(f);
  const text = D.report(r, { home: '/home/ana', user: 'ana', host: 'anas-pc' });
  assert.match(text, /^Xenon-Edge diagnostics/);
  assert.match(text, /Ubuntu 26\.04 · kernel 7\.0\.0/);
  assert.match(text, /\[PROBLEM\] USB control channel/);
  assert.match(text, /What to do: The package installs the udev rule/);
  assert.match(text, /\[OK\] Agent: Connected, version 0\.8\.0/);
  assert.ok(!/\[OK\][^\n]*\n {4}What to do/.test(text), 'a check that is fine carries no fix');
  assert.ok(!text.includes('/home/ana') && !text.includes('anas-pc') && !/10:FF:E0/i.test(text), 'home, host and network address are gone');
  assert.match(text, /open ~\/\.config\/edgeline failed on <host>/);
  assert.match(text, /card at <mac>/);
  // A healthy panel's serial is cut to its last four.
  assert.match(D.report(D.evaluate(healthy()), {}), /serial …5656/);
  assert.ok(!D.report(D.evaluate(healthy()), {}).includes('274926345656'));
});

test('a user name is removed as a word, not out of other words', () => {
  assert.equal(D.sanitize('bo runs about; /srv/bo/x and bo-data', { user: 'bo' }), '<user> runs about; /srv/<user>/x and bo-data');
  assert.equal(D.sanitize('a.b and axb', { host: 'a.b' }), '<host> and axb', 'a dot in a name is a dot');
  assert.equal(D.sanitize('x', { user: 'x' }), 'x', 'a one-letter name is left alone');
  assert.equal(D.duration(45), '45 s');
  assert.equal(D.duration(600), '10 min');
  assert.equal(D.duration(7200), '2 h');
  assert.equal(D.duration(400000), '5 days');
});

test('wiring: the page, its three calls and their handlers are all there', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const html = read('renderer/index.html');
  assert.match(html, /data-tab="diagnostics"/);
  assert.match(html, /id="page-diagnostics"/);
  assert.match(html, /<script src="page-diagnostics\.js"><\/script>/);
  assert.ok(html.indexOf('page-diagnostics.js') > html.indexOf('pages.js'), 'after the page helpers it uses');
  const page = read('renderer/page-diagnostics.js');
  assert.match(page, /PAGES\.diagnostics = /);
  assert.ok(!/setInterval|requestAnimationFrame/.test(page), 'the page does not poll');
  const pre = read('preload.js'), main = read('main/diagnostics-ipc.js');
  for (const [fn, channel] of [['diagnosticsRun', 'diagnostics-run'], ['diagnosticsCopy', 'diagnostics-copy'], ['diagnosticsSave', 'diagnostics-save']]) {
    assert.ok(page.includes(`api.${fn}(`), `${fn} is used`);
    assert.ok(pre.includes(`${fn}: () => ipcRenderer.invoke('${channel}')`), `${fn} is exposed`);
    assert.ok(main.includes(`ipcMain.handle('${channel}'`), `${channel} is handled`);
  }
  // Every state the checks can have has a word and an icon on the page.
  for (const s of D.STATUSES) assert.match(page, new RegExp(`\\b${s}: \\{ word: '`), s);
});

console.log(`diagnostics: ${n} tests passed`);
