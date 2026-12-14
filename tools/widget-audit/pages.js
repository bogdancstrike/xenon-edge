#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Draws EVERY ready-made page (the gallery, W.TEMPLATES in
// ui/renderer/stage.js) at the panel's own size, with sample data, and checks
// it the way audit.js checks single widgets:
//   - the layout: every tile inside the page, no two on the same cell, each
//     within its widget's smallest and largest size, and no empty cell on a
//     grid page (unless the page is open on purpose);
//   - every tile as drawn: it drew, shows something, nothing sticks out or is
//     cut off, and it uses its box (audit.js's checks, tile by tile);
//   - what the page costs to keep on screen: which tiles carry an animation
//     that never ends or a canvas (a preview is a still, so frames are not
//     counted here: tools/perf/frames.js does that on the running panel).
// One picture per page is saved for a look by eye, and report.json beside them.
//
//   node tools/widget-audit/pages.js [--out DIR] [--only substr[,substr…]] [--port N]
//                                    [--size 2560x720] [--doc pages.json] [--range 1-20] [--settle ms] [--real]
//
// --only  draws the pages whose id contains one of the given pieces.
// --doc   draws the pages of a pages document (a pages.json) instead of the
//         gallery; the file is only read.
// --range draws only the pages from the first to the second number, counted
//         from 1 in the gallery's order (for a run in two halves).
//
// Needs the app running with --remote-debugging-port (default 9334, or --port
// / EDGELINE_DEBUG_PORT), like audit.js. Nothing of the machine or of an
// account shows: tiles draw with props.demo, and the page is given made-up
// readings (a busy desktop: load, a track playing, notifications, sound,
// network, power, services) and made-up answers for the web tiles that have
// no sample of their own (weather, rates, Hacker News, …). --real draws with
// what the machine reports instead. A web tile that still gets no answer is
// listed, not counted as a fault. Only a temporary overlay is added to the
// control window and removed afterwards; no page, setting or plugin data is
// changed.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { IN_PAGE } = require('./audit.js');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = path.resolve(opt('--out', path.join(os.tmpdir(), 'xenon-edge-pages-audit')));
const ONLY = opt('--only', '');
const DOC = opt('--doc', '');
const PORT = Number(opt('--port', process.env.EDGELINE_DEBUG_PORT || 9334));
const [SW, SH] = opt('--size', '2560x720').split('x').map(Number);
const SETTLE = Number(opt('--settle', 4200));
const REAL = args.includes('--real');
const RANGE = opt('--range', '').split('-').map(Number);

let ws, seq = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result && r.result.result ? r.result.result.value : undefined;
}

// Runs in the control window, next to audit.js's own helpers (__audit).
const HELPERS = String.raw`
window.__pages = {
  // The gallery as pages a user would get, every tile asked for sample data.
  templates(only) {
    return EW.TEMPLATES
      .filter((t) => !only || only.split(',').some((o) => t.id.includes(o)))
      .map((t) => ({ tpl: { id: t.id, name: t.name, group: t.group, desc: t.desc }, page: this.demo(EW.pageFromTemplate(t, [])) }));
  },
  demo(page) {
    const p = JSON.parse(JSON.stringify(page));
    for (const t of p.tiles) t.props = { ...(t.props || {}), demo: true, ...(/codenotch/.test(t.plugin) ? { sample: true } : {}) };
    return p;
  },

  // ---- made-up readings: a desktop at work, the same on every run ----
  sensors(i, t0) {
    const b = JSON.parse(JSON.stringify(state.sensors || {}));
    const wave = (lo, hi, f, ph) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(i * f + (ph || 0)));
    const cpu = Math.max(3, Math.min(98, wave(18, 58, 0.21) + 7 * Math.sin(i * 1.3)));
    const gpu = Math.max(2, Math.min(99, wave(38, 86, 0.13, 1) + 5 * Math.sin(i * 0.9)));
    const n = 16;
    const gpuOne = { id: 'sample:0', name: 'Sample GPU 16 GB', source: 'sample', utilPct: gpu, tempC: 52 + gpu * 0.26, powerW: 55 + gpu * 2.2,
      memTotalGiB: 16, memUsedGiB: 6.2 + gpu * 0.035, fanPct: 34 + gpu * 0.35, clockMHz: 1450 + gpu * 6, memClockMHz: 2000 };
    return Object.assign(b, {
      sampledAtMs: t0 + i * 1000, hostName: 'desk', cpuThreads: n, cpuCores: 8,
      cpuLoadPct: cpu, cpuTempC: 46 + cpu * 0.42, cpuCoresPct: Array.from({ length: n }, (_, k) => Math.max(1, Math.min(100, cpu + 34 * Math.sin(k * 1.7 + i * 0.4)))),
      load1: 2.4 + cpu / 40, load5: 2.1, load15: 1.6, procsRunning: 4, procsTotal: 412,
      gpuOk: true, gpuName: gpuOne.name, gpuSource: 'sample', gpuUtilPct: gpu, gpuTempC: gpuOne.tempC, gpuPowerW: gpuOne.powerW,
      gpuMemTotalGiB: 16, gpuMemUsedGiB: gpuOne.memUsedGiB, gpus: [gpuOne], gpuIdsShown: ['sample:0'],
      ramTotalGiB: 32, ramUsedGiB: 14.6 + Math.sin(i * 0.05), ramPct: (14.6 + Math.sin(i * 0.05)) / 32 * 100, swapTotalGiB: 8, swapUsedGiB: 0.4,
      netInterface: 'enp5s0', netAddresses: ['192.168.1.20'], netMac: '00:00:5E:00:53:01',
      netRxMBs: wave(0.3, 9.5, 0.17), netTxMBs: wave(0.05, 1.4, 0.29, 2), netRxTotalGiB: 18.4, netTxTotalGiB: 2.1,
      diskDevice: 'nvme0n1', diskReadMBs: wave(0, 42, 0.33), diskWriteMBs: wave(0.2, 18, 0.25, 1), diskUsedPct: 61,
      disks: [{ name: 'nvme0n1', read: wave(0, 42, 0.33), write: wave(0.2, 18, 0.25, 1) }],
      mounts: [{ device: 'nvme0n1p2', fs: 'ext4', mount: '/', totalGiB: 930, usedGiB: 567, freeGiB: 363, usedPct: 61 },
        { device: 'nvme1n1p1', fs: 'ext4', mount: '/data', totalGiB: 1863, usedGiB: 820, freeGiB: 1043, usedPct: 44 }],
      packageWatts: 38 + cpu * 0.95, packageDomain: 'package-0', fanRpm: 820 + cpu * 9, fanChip: 'sample/fan1', fans: [{ id: 'sample/fan1', rpm: 820 + cpu * 9 }],
      failedUnits: 0, failedUnitNames: [], uptimeSec: 3 * 86400 + 5 * 3600 + 1260 + i, batteryPct: -1, batteryStatus: '',
      topProcs: [['firefox', 14.2, 2890], ['code', 9.6, 1740], ['gnome-shell', 4.1, 512], ['node', 3.3, 688], ['Xwayland', 1.9, 164], ['spotify', 1.2, 421], ['dockerd', 0.8, 233], ['pipewire', 0.5, 38]]
        .map(([name, cpuPct, memMiB], k) => ({ pid: 2000 + k * 37, name, cpuPct, memMiB })),
      sessionBusOk: true, notifyActive: true, notifyError: '',
      notifications: this.notes().notifications,
      nowPlaying: { valid: true, player: 'sample', status: 'Playing', title: 'Glass Harbour', artist: 'The Quiet Lights', album: 'Low Tide Radio', positionUs: (74 + i) * 1e6, lengthUs: 226e6 },
      players: [{ valid: true, player: 'sample', status: 'Playing', title: 'Glass Harbour', artist: 'The Quiet Lights', album: 'Low Tide Radio', positionUs: (74 + i) * 1e6, lengthUs: 226e6, volume: 0.7, canSeek: true, canNext: true, canPrevious: true }],
    });
  },
  notes() {
    const now = Date.now();
    const n = (id, app, summary, body, min, urgency) => ({ id, app, summary, body, whenMs: now - min * 60000, urgency: urgency || 1 });
    return { active: true, error: '', notifications: [
      n(4, 'Calendar', 'Design review in 10 minutes', 'Google Meet', 1),
      n(3, 'Software', 'Updates are ready', '12 packages can be updated', 14),
      n(2, 'Files', 'Copy finished', 'photos-2026.tar · 4.2 GB', 38),
      n(1, 'Disk Usage', 'The data drive is 44% full', '', 95) ] };
  },
  system() {
    const GiB = 1024 * 1024 * 1024, MiB = 1024 * 1024;
    const svc = (name, description, sub, memory, scope, active) => ({ name: name + '.service', description, sub, memory: memory * MiB, scope: scope || 'system', active: active || 'active', pid: 900 + memory });
    return {
      audio: { available: true,
        output: { id: 51, name: 'Speakers', volume: 62, muted: false }, input: { id: 60, name: 'Desk microphone', volume: 80, muted: false },
        sinks: [{ id: 51, name: 'Speakers', default: true, volume: 62, muted: false }, { id: 52, name: 'Headset', default: false, volume: 45, muted: false }, { id: 53, name: 'Monitor (HDMI)', default: false, volume: 100, muted: false }],
        sources: [{ id: 60, name: 'Desk microphone', default: true, volume: 80, muted: false }, { id: 61, name: 'Headset microphone', default: false, volume: 70, muted: false }],
        streams: [{ id: 70, app: 'Firefox', name: 'Firefox', title: 'Video', kind: 'playback', volume: 55, muted: false, icon: 'firefox' },
          { id: 71, app: 'Music', name: 'Music', title: 'Glass Harbour', kind: 'playback', volume: 70, muted: false, icon: 'audio-x-generic' },
          { id: 72, app: 'Voice chat', name: 'Voice chat', title: 'Call', kind: 'playback', volume: 90, muted: false, icon: 'call-start' }] },
      bluetooth: { available: true, powered: true, discovering: false, devices: [
        { name: 'Headset', address: '00:00:5E:00:53:10', icon: 'audio-headset', paired: true, connected: true, battery: 72 },
        { name: 'Mouse', address: '00:00:5E:00:53:11', icon: 'input-mouse', paired: true, connected: true, battery: 18 },
        { name: 'Phone', address: '00:00:5E:00:53:12', icon: 'phone', paired: true, connected: false, battery: -1 }] },
      desktop: { available: true, darkStyle: true, dnd: false, nightLight: { automatic: true, enabled: true, active: false, pausedToday: false, temperature: 3200 } },
      network: { available: true, networking: true, wifiEnabled: true, wifiHardware: true, state: 'connected', internet: 'full', vpnActive: false,
        primary: { type: 'wifi', name: 'Home', ssid: 'Home', iface: 'wlp4s0', ip4: '192.168.1.20', strength: 78, speedMbps: 866 },
        wifi: [{ ssid: 'Home', strength: 78, secure: true, band: '5 GHz', active: true, known: true }, { ssid: 'Home 2.4', strength: 64, secure: true, band: '2.4 GHz', active: false, known: true },
          { ssid: 'Office guest', strength: 51, secure: true, band: '5 GHz', active: false, known: false }, { ssid: 'Cafe', strength: 33, secure: false, band: '2.4 GHz', active: false, known: false },
          { ssid: 'Printer setup', strength: 22, secure: false, band: '2.4 GHz', active: false, known: false }],
        vpns: [{ id: 'Work VPN', name: 'Work VPN', uuid: 'sample-1', type: 'wireguard', active: false }, { id: 'Home lab', name: 'Home lab', uuid: 'sample-2', type: 'vpn', active: false }],
        devices: [{ iface: 'wlp4s0', type: 'wifi', state: 'connected', connection: 'Home', ip4: '192.168.1.20' }, { iface: 'enp5s0', type: 'ethernet', state: 'unavailable', connection: '', ip4: '' }] },
      power: { available: true, onBattery: false, battery: { present: false }, devices: [{ kind: 'keyboard', model: 'Keyboard', percent: 64 }],
        profile: { available: true, active: 'balanced', profiles: ['power-saver', 'balanced', 'performance'], degraded: false } },
      printers: { available: true, default: 'Office_Laser', jobs: 0, printers: [{ name: 'Office_Laser', state: 'idle', default: true, message: '' }, { name: 'Photo_Inkjet', state: 'offline', default: false, message: 'offline' }] },
      services: { available: true, failed: 1, systemState: 'degraded',
        system: [svc('backup-nightly', 'Nightly backup', 'failed', 0, 'system', 'failed'), svc('docker', 'Docker engine', 'running', 412), svc('postgresql', 'PostgreSQL', 'running', 286),
          svc('NetworkManager', 'Network Manager', 'running', 24), svc('cups', 'Printing', 'running', 12), svc('ssh', 'OpenSSH server', 'running', 6), svc('bluetooth', 'Bluetooth', 'running', 5), svc('cron', 'Scheduled jobs', 'running', 3)],
        user: [svc('pipewire', 'PipeWire', 'running', 38, 'user'), svc('edgeline-agent', 'Xenon-Edge agent', 'running', 22, 'user')] },
      session: { available: true, user: 'sam', host: 'desk', id: '2', type: 'wayland', desktop: 'ubuntu:GNOME', os: 'Ubuntu 24.04 LTS', kernel: '6.8.0', chassis: 'desktop', uptimeS: 3 * 86400 + 5 * 3600,
        locked: false, idle: false, remote: false, sinceMs: Date.now() - 5 * 3600000, can: { suspend: 'yes', hibernate: 'na', reboot: 'yes', powerOff: 'yes', logout: 'yes' } },
      storage: { available: true, drives: [
        { id: 'usb-1', model: 'USB stick 64 GB', vendor: 'Sample', bus: 'usb', removable: true, ejectable: true, rotational: false, size: 62 * GiB,
          volumes: [{ device: '/dev/sdc1', label: 'TRANSFER', fs: 'exfat', size: 62 * GiB, mounts: ['/media/sam/TRANSFER'], system: false, uuid: 's1' }] },
        { id: 'nvme-0', model: 'NVMe SSD 1 TB', vendor: 'Sample', bus: 'nvme', removable: false, ejectable: false, rotational: false, size: 931 * GiB,
          volumes: [{ device: '/dev/nvme0n1p2', label: '', fs: 'ext4', size: 930 * GiB, mounts: ['/'], system: true, uuid: 's2' }] },
        { id: 'nvme-1', model: 'NVMe SSD 2 TB', vendor: 'Sample', bus: 'nvme', removable: false, ejectable: false, rotational: false, size: 1863 * GiB,
          volumes: [{ device: '/dev/nvme1n1p1', label: 'data', fs: 'ext4', size: 1863 * GiB, mounts: ['/data'], system: false, uuid: 's3' }] }] },
      windows: { available: true, screens: [{ index: 0, connector: 'DP-1', name: 'Main', primary: true }], windows: [
        { id: 1, title: 'stage.js: xenon-edge', app: 'Code', appId: 'code', monitor: 0, screen: 0, focused: true, minimized: false, maximized: true },
        { id: 2, title: 'Pull requests', app: 'Firefox', appId: 'firefox', monitor: 0, screen: 0, focused: false, minimized: false, maximized: false },
        { id: 3, title: 'sam@desk: ~/dev', app: 'Terminal', appId: 'org.gnome.Terminal', monitor: 0, screen: 0, focused: false, minimized: false, maximized: false },
        { id: 4, title: 'Documents', app: 'Files', appId: 'org.gnome.Nautilus', monitor: 0, screen: 0, focused: false, minimized: false, maximized: false },
        { id: 5, title: 'Low Tide Radio', app: 'Music', appId: 'org.gnome.Music', monitor: 0, screen: 0, focused: false, minimized: true, maximized: false }] },
    };
  },
  activity() {
    const day = (k) => { const d = new Date(Date.now() - k * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const apps = (f) => [['code', 'Code', 9400], ['firefox', 'Firefox', 5200], ['org.gnome.Terminal', 'Terminal', 3100], ['slack', 'Slack', 1500], ['steam', 'Steam', 2600], ['gimp', 'GIMP', 900]]
      .map(([key, name, seconds]) => ({ key, wmClass: key, name, seconds: Math.round(seconds * f) }));
    const days = [0.8, 1.1, 0.9, 1.2, 0.5, 0.3, 0.7].map((f, k) => { const a = apps(f); return { date: day(6 - k), apps: a, total: a.reduce((x, y) => x + y.seconds, 0) }; });
    return { companion: true, companionPending: false, source: 'companion', idleMinutes: 5, today: day(0), days,
      current: { idle: false, locked: false, key: 'code', name: 'Code', wmClass: 'code', sinceMs: Date.now() - 23 * 60000 } };
  },
  // Answers for the web tiles that have no sample of their own.
  weather() {
    const d = (k) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
    const daily = [[2, 7, 1, 20], [3, 9, 4, 61, 55], [61, 6, 2, 80], [3, 5, -1, 30], [0, 6, -2, 5], [1, 8, 0, 10], [71, 2, -3, 70], [2, 4, -1, 25]]
      .map(([code, max, min, rain], k) => ({ date: d(k), code, max, min, rain }));
    return { ok: true, place: 'Sample City', temp: 6.4, feels: 3.8, wind: 14, humidity: 71, code: 2, daily };
  },
  feed(name, params) {
    const p = params || {};
    const picture = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><radialGradient id="g" cx="62%" cy="42%" r="75%"><stop offset="0" stop-color="#f6c58a"/><stop offset=".25" stop-color="#b4508f"/><stop offset=".6" stop-color="#2a1d5e"/><stop offset="1" stop-color="#05060d"/></radialGradient></defs><rect width="1600" height="900" fill="url(#g)"/><g fill="#fff">' + Array.from({ length: 90 }, (_, k) => '<circle cx="' + ((k * 487) % 1600) + '" cy="' + ((k * 263) % 900) + '" r="' + (1 + (k % 3) * 0.7) + '" opacity="' + (0.35 + (k % 5) * 0.13) + '"/>').join('') + '</g></svg>');
    switch (name) {
      case 'currency': {
        const all = { USD: 1.0862, RON: 4.9761, GBP: 0.8534, CHF: 0.9412, JPY: 162.4, PLN: 4.31 };
        const want = String(p.to || 'USD, RON, GBP, CHF').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
        return { ok: true, base: p.base || 'EUR', date: new Date().toISOString().slice(0, 10), rates: Object.fromEntries(want.map((c) => [c, all[c] || 1.5])) };
      }
      case 'crypto': {
        const all = { bitcoin: [97240, 1.8], ethereum: [3412, -0.9], solana: [188.4, 4.2], cardano: [0.61, -2.1] };
        return { ok: true, vs: p.vs || 'usd', coins: String(p.coins || 'bitcoin, ethereum, solana').split(',').map((x) => x.trim()).filter(Boolean).map((id) => ({ id, price: (all[id] || [12.3, 0.4])[0], change: (all[id] || [12.3, 0.4])[1] })) };
      }
      case 'air': return { ok: true, european_aqi: 34, pm2_5: 9, pm10: 17, ozone: 48 };
      case 'sun': { const t = new Date().toISOString().slice(0, 10); return { ok: true, utcOffset: -new Date().getTimezoneOffset() * 60, days: [{ sunrise: t + 'T07:41', sunset: t + 'T16:38', daylight: 8 * 3600 + 57 * 60 }] }; }
      case 'github': return { ok: true, name: String(p.repo || 'owner/project').split('/').pop(), lang: 'JavaScript', desc: 'A sample repository description, one line long.', stars: 1284, forks: 97, issues: 23, pushed: new Date(Date.now() - 3 * 3600000).toISOString() };
      case 'hn': return { ok: true, items: [['A terminal emulator written in 900 lines', 412, 163], ['Why the ext4 journal is faster than you think', 356, 98], ['Show HN: a touch strip dashboard for Linux', 291, 74],
        ['The long road to stable Wayland screen sharing', 244, 201], ['Postgres 18 release notes', 198, 55], ['What a 1 % low frame rate really measures', 172, 61], ['Reading kernel sensors without root', 141, 37],
        ['A field guide to systemd timers', 120, 44], ['How flip clocks work', 96, 18], ['Small tools that last', 81, 29]].slice(0, p.count || 6).map(([title, score, comments]) => ({ title, score, comments })) };
      case 'onthisday': return { ok: true, events: [{ year: 1972, text: 'Apollo 17 astronauts begin the last crewed walk on the Moon to date.' }, { year: 1911, text: 'Roald Amundsen’s expedition reaches the South Pole.' }] };
      case 'joke': return { ok: true, text: 'I told my computer I needed a break, and now it will not stop sending me holiday brochures.' };
      case 'apod': return { ok: true, title: 'A sample nebula', source: 'sample picture', image: picture };
      case 'ping': return { ok: true, up: true, ms: 24 + (String(p.host || '').length * 7) % 60, status: 200 };
      case 'b_hourly': {
        const h0 = new Date().getHours();
        const codes = [2, 2, 3, 3, 61, 61, 3, 2, 1, 0, 0, 1];
        return { ok: true, unit: p.units === 'f' ? 'F' : 'C', hours: Array.from({ length: Math.min(48, Number(p.hours) || 24) }, (_, k) => {
          const hr = (h0 + k) % 24;
          return { t: String(hr).padStart(2, '0'), temp: Math.round((6 + 4 * Math.sin(((hr - 9) / 24) * 2 * Math.PI)) * 10) / 10, code: codes[k % codes.length], day: hr >= 7 && hr < 17, pop: [10, 20, 45, 70, 80, 60, 30, 10][k % 8] };
        }) };
      }
      case 'dev_ci': {
        const at = (min) => new Date(Date.now() - min * 60000).toISOString();
        const run = (num, name, title, conclusion, min, took, status) => ({ num, name, title, branch: 'main', status: status || 'completed', conclusion, started: at(min + took), updated: at(min), url: '' });
        return { ok: true, repo: p.repo || 'owner/project', runs: [run(412, 'CI', 'fix: keep the focus through live updates', 'success', 18, 6), run(411, 'CI', 'feat: a page for calls', 'success', 95, 7),
          run(410, 'Package', 'build the .deb', 'failure', 240, 11), run(409, 'CI', 'docs: say what each page shows', 'success', 1500, 6), run(408, 'CI', 'test: the gallery rules', 'success', 2900, 6)] };
      }
      case 'dev_pulls': {
        const at = (h2) => new Date(Date.now() - h2 * 3600000).toISOString();
        const pr = (num, title, author, h2, draft, label) => ({ num, title, author, updated: at(h2), draft: !!draft, labels: label ? [label] : [], url: '' });
        return { ok: true, repo: p.repo || 'owner/project', openPrs: 4, openIssues: 23, items: [pr(187, 'Reflow canvas pages in portrait', 'maria', 2, false, 'layout'), pr(185, 'A sleep timer that dims the panel', 'sam', 9, false, 'widget'),
          pr(181, 'Romanian texts for the new pages', 'ana', 30, true, 'i18n'), pr(176, 'Read fan speeds from more boards', 'jon', 400, false, 'sensors')] };
      }
      case 'dev_status': case 'ai_status': {
        const names = name === 'ai_status' ? ['Claude', 'OpenAI', 'Gemini', 'Hugging Face'] : ['GitHub', 'npm', 'Docker Hub', 'PyPI'];
        return { ok: true, services: names.map((n, k) => ({ id: n.toLowerCase(), name: n, indicator: k === 1 ? 'minor' : 'none', description: k === 1 ? 'Slower answers than usual' : 'All systems operational', url: '', incidents: [], down: [], maint: false })) };
      }
      case 'artwork': return { ok: true, image: picture, title: 'A sample painting', artist: 'Sample Artist', date: '1887', source: 'sample picture' };
      default: return null;
    }
  },
  // What can be said about a page before it is drawn.
  layout(page, open) {
    const out = [];
    const { cols, rows } = page.grid;
    const used = new Map();
    for (const t of page.tiles) {
      if (t.x < 0 || t.y < 0 || t.x + t.w > cols || t.y + t.h > rows) out.push(t.plugin + ': outside the page');
      const d = EW.registry[t.plugin];
      const pf = !d && t.plugin.startsWith('plugin:') && EW.pluginFrames ? EW.pluginFrames.find(t.plugin) : null;
      if (d) {
        const lim = EW.sizeLimits(page, t.plugin);
        if (t.w < lim.min[0] || t.h < lim.min[1]) out.push(t.plugin + ': ' + t.w + 'x' + t.h + ' is below its smallest ' + lim.min.join('x'));
        if (t.w > lim.max[0] || t.h > lim.max[1]) out.push(t.plugin + ': ' + t.w + 'x' + t.h + ' is above its largest ' + lim.max.join('x'));
      } else if (!pf && !t.plugin.startsWith('plugin:')) out.push(t.plugin + ': unknown widget');
      if (EW.isCanvas(page)) continue;
      for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) {
        const k = x + ',' + y;
        if (used.has(k)) out.push(t.plugin + ' overlaps ' + used.get(k) + ' at ' + k);
        used.set(k, t.plugin);
      }
    }
    if (!EW.isCanvas(page) && !open) {
      const holes = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!used.has(x + ',' + y)) holes.push(x + ',' + y);
      if (holes.length) out.push(holes.length + ' empty cells (' + holes.slice(0, 6).join(' ') + (holes.length > 6 ? ' …' : '') + ')');
    }
    return out;
  },
  // audit.js's draw(), at the panel's size.
  async draw(page, W, H, settle, real) {
    const old = document.getElementById('xe-audit'); if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'xe-audit';
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;width:' + W + 'px;height:' + H + 'px;background:#000';
    document.body.append(host);
    const f = document.createElement('iframe');
    f.src = 'dashboard.html?preview';
    f.style.cssText = 'width:' + W + 'px;height:' + H + 'px;border:0;display:block';
    host.append(f);
    await new Promise((r) => f.addEventListener('load', r, { once: true }));
    const errors = [];
    const fw = f.contentWindow;
    try {
      fw.addEventListener('error', (e) => errors.push(String(e.message || e.error)));
      fw.addEventListener('unhandledrejection', (e) => errors.push('promise: ' + String(e.reason && e.reason.message || e.reason)));
      const ce = fw.console.error.bind(fw.console);
      fw.console.error = (...a) => { errors.push('console: ' + a.map(String).join(' ').slice(0, 200)); ce(...a); };
    } catch {}
    if (!__audit.extra) {
      const call = (m, p) => api.call(m, p).catch(() => null);
      __audit.extra = real
        ? { system: await call('system.status'), notes: await call('notifications.list'), activity: await call('activity.get', { days: 7 }) }
        : { system: this.system(), notes: this.notes(), activity: this.activity() };
    }
    const x = __audit.extra;
    // What the frame asks for (weather, web feeds): answered here after the
    // editor's own relay, so a made-up answer is what stays.
    const asked = { feeds: {}, weather: {} };
    const onAsk = (e) => {
      if (e.source !== fw || real) return;
      const m = e.data || {};
      if (m.type === 'need-feed') {
        const v = this.feed(String(m.name || ''), m.params || {});
        if (v) asked.feeds[m.key] = v;
        // The finance tiles draw their own sample while a feed has no answer
        // yet, and the failure once it has one: keep theirs unanswered.
        else if (/^fin_/.test(String(m.name))) asked.feeds[m.key] = null;
        // Games, space, media and calendar tiles draw theirs when the answer
        // is a failure; here the real answer would be "nothing installed".
        else if (/^(g_|sp_|mw_|cal_agenda)/.test(String(m.name))) asked.feeds[m.key] = { ok: false, error: 'sample' };
      }
      if (m.type === 'need-weather') asked.weather[(m.city || '').trim().toLowerCase() + '|' + m.units] = this.weather();
    };
    window.addEventListener('message', onAsk);
    const t0 = Date.now() - 70000;
    let tick = 0;
    const post = (only) => fw.postMessage({
      type: 'state', ...(only ? {} : { page, pages: ed.doc }), sensors: real ? state.sensors : this.sensors(tick++, t0), sample: true,
      ...(only ? {} : {
        plugins: EW.pluginFrames && EW.pluginFrames.list, ddc: state.ddcRaw || null,
        profiles: (typeof ed !== 'undefined' && ed.profiles) || null,
        providers: typeof edProviders !== 'undefined' ? edProviders : undefined,
        ...(x.system ? { system: x.system } : {}), ...(x.notes ? { notes: x.notes } : {}), ...(x.activity ? { activity: x.activity } : {}),
        ...(Object.keys(asked.feeds).length ? { feeds: asked.feeds } : {}), ...(Object.keys(asked.weather).length ? { weather: asked.weather } : {}),
      }),
    }, '*');
    // A minute of readings first, so charts have a past to draw: straight
    // into the frame's own history, without drawing the page each time.
    if (!real) {
      try { for (let i = 0; i < 62; i++) fw.EdgeWidgets.kit.sample(this.sensors(tick++, t0)); }
      catch { for (let i = 0; i < 62; i++) post(true); }
    }
    const rounds = Math.max(3, Math.round(settle / 650));
    for (let i = 0; i < rounds; i++) { post(); await __audit.wait(650); }
    window.removeEventListener('message', onAsk);
    return { errors, frame: f };
  },
  // Per tile: what never stops moving, and the smallest text it shows.
  extras(page, frame) {
    const doc = frame.contentDocument;
    const out = {};
    for (const t of page.tiles) {
      const el = doc.querySelector('[data-tile="' + t.id + '"]');
      if (!el) continue;
      let endless = 0;
      try {
        for (const a of el.getAnimations({ subtree: true })) {
          const tm = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
          if (a.playState === 'running' && tm && tm.iterations === Infinity) endless++;
        }
      } catch {}
      let small = 999, smallText = '';
      const tw = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const s = n.textContent.trim();
        if (s.length < 3 || !n.parentElement) continue;
        if (n.parentElement.checkVisibility && !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const px = parseFloat(getComputedStyle(n.parentElement).fontSize) || 0;
        if (px && px < small) { small = px; smallText = s.slice(0, 24); }
      }
      // The words a web tile uses when its source did not answer (a printer
      // that is "offline" or a cable that is "unavailable" is data, not this).
      const offline = /no connection to the source|closed for now|needs the internet|could not (load|reach|fetch)/i.test(el.innerText || '');
      out[t.id] = { endless, canvases: el.querySelectorAll('canvas').length, smallest: small === 999 ? null : Math.round(small * 10) / 10, smallText, offline };
    }
    return out;
  },
};
'ok'`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((p) => p.type === 'page' && /index\.html/.test(p.url));
  if (!t) throw new Error('control window not found: is the app running with --remote-debugging-port?');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  await send('Page.enable');
  // The control window is smaller than the panel: give it the room.
  await send('Emulation.setDeviceMetricsOverride', { width: Math.max(SW, 1280), height: Math.max(SH, 800), deviceScaleFactor: 1, mobile: false });
  await ev(IN_PAGE);
  await ev(HELPERS);

  let items;
  if (DOC) {
    const doc = JSON.parse(fs.readFileSync(DOC, 'utf8'));
    items = await ev(`(${JSON.stringify(doc.pages)}).filter((p) => !${JSON.stringify(ONLY)} || ${JSON.stringify(ONLY)}.split(',').some((o) => p.id.includes(o))).map((p) => ({ tpl: { id: p.id, name: p.name, group: 'own', desc: '' }, page: __pages.demo(p) }))`);
  } else items = await ev(`__pages.templates(${JSON.stringify(ONLY)})`);
  const open = DOC ? [] : await ev('EW.TEMPLATES_OPEN || []');
  const first = RANGE[0] > 0 ? RANGE[0] : 1;
  items = items.map((it, k) => ({ ...it, n: k + 1 })).filter((it) => it.n >= first && (!(RANGE[1] > 0) || it.n <= RANGE[1]));
  console.log(`${items.length} pages at ${SW}x${SH}`);

  const report = [];
  let faults = 0;
  try {
    for (let i = 0; i < items.length; i++) {
      const { tpl, page } = items[i];
      const r = { id: tpl.id, name: tpl.name, group: tpl.group, layout: page.layout === 'canvas' ? 'canvas' : 'grid', tiles: [], problems: [], notes: [] };
      const moving = [];
      try {
        r.problems.push(...await ev(`__pages.layout(${JSON.stringify(page)}, ${open.includes(tpl.id)})`));
        const res = await ev(`(async () => {
          const page = ${JSON.stringify(page)};
          const d = await __pages.draw(page, ${SW}, ${SH}, ${SETTLE}, ${REAL});
          return { errors: d.errors, tiles: __audit.inspect(page, d.frame), extras: __pages.extras(page, d.frame) };
        })()`);
        const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: SW, height: SH, scale: 1 } });
        r.shot = `${String(items[i].n).padStart(2, '0')}-${tpl.id.replace(/[^a-z0-9.-]+/gi, '_')}.png`;
        fs.writeFileSync(path.join(OUT, r.shot), Buffer.from(shot.result.data, 'base64'));
        res.tiles.forEach((tile, k) => {
          const x = res.extras[page.tiles[k].id] || {};
          const row = { ...tile, ...x };
          // A web tile with no network is not a fault of the page.
          if (x.offline) { row.problems = []; r.notes.push(`${tile.widget}: no answer (needs the network)`); }
          r.tiles.push(row);
          for (const p of row.problems) r.problems.push(`${tile.widget} ${tile.cells.join('x')}: ${p}`);
          if (x.endless || x.canvases) r.notes.push(`${tile.widget}: ${x.endless ? x.endless + ' endless animation(s)' : ''}${x.endless && x.canvases ? ', ' : ''}${x.canvases ? x.canvases + ' canvas' : ''}`);
          if (x.endless || x.canvases) moving.push(tile.widget);
        });
        if (res.errors.length) r.problems.push(...[...new Set(res.errors)].map((e) => `error: ${e}`));
      } catch (err) {
        r.problems.push(`audit failed: ${err.message.split('\n')[0]}`);
      }
      report.push(r);
      if (r.problems.length) faults++;
      r.moving = moving;
      console.log(`${String(i + 1).padStart(2)}/${items.length} ${r.id} [${r.group}] ${r.tiles.length} tiles${moving.length ? ', always moving: ' + [...new Set(moving)].join(', ') : ''}${r.problems.length ? '' : ', clean'}`);
      for (const p of r.problems) console.log(`     ${p}`);
      for (const n of r.notes) if (/no answer/.test(n)) console.log(`     (${n})`);
    }
  } finally {
    await ev('__audit.clear()').catch(() => {});
    await send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  }
  // A run of some pages keeps what an earlier run said about the others.
  let all = report;
  if (ONLY || RANGE[0] > 0) {
    try {
      const old = JSON.parse(fs.readFileSync(path.join(OUT, 'report.json'), 'utf8'));
      all = [...old.filter((o) => !report.some((r) => r.id === o.id)), ...report];
    } catch { /* no earlier report */ }
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(all, null, 1));
  console.log(`\n${report.length} pages drawn, ${faults} with something to look at. Pictures and report.json: ${OUT}`);
  ws.close();
  process.exit(0);
})().catch((err) => { console.error(err.message); process.exit(1); });
