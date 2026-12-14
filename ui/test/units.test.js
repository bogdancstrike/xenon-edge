// SPDX-License-Identifier: GPL-3.0-or-later
// One place converts and labels rates and sizes (the kit), and every tile and
// the Home page print the same traffic as the same number with the same unit.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { W, K, ctx, document, draw } = require('./helpers/widget-rig')(['widgets-system.js', 'widgets-plus.js', 'widgets-faces.js', 'widgets-desktop.js', 'widgets-community.js']);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const RENDERER = path.join(__dirname, '..', 'renderer');

t('network speed is in bits, in steps of a thousand; disks and sizes in bytes, in steps of 1024', () => {
  assert.strictEqual(K.mbitOf(1), 8.388608, '1 MiB/s is 8 388 608 bits per second');
  assert.strictEqual(K.mbitOf(-1), -1);
  assert.deepStrictEqual([...K.netRate(1.5)], ['12.6', 'Mbit/s']);
  assert.deepStrictEqual([...K.netRate(20)], ['168', 'Mbit/s']);
  assert.deepStrictEqual([...K.netRate(0.05)], ['419', 'kbit/s']);
  assert.deepStrictEqual([...K.netRate(150)], ['1.26', 'Gbit/s']);
  assert.deepStrictEqual([...K.netRate(-1)], ['—', 'Mbit/s']);
  assert.strictEqual(K.netRateText(1.5), '12.6 Mbit/s');
  assert.deepStrictEqual([...K.mbitRate(94.2)], ['94.2', 'Mbit/s'], 'a speed test result, already in Mbit/s');
  assert.strictEqual(K.linkSpeedText(1000), '1 Gbit/s');
  assert.strictEqual(K.linkSpeedText(2500), '2.5 Gbit/s');
  assert.strictEqual(K.linkSpeedText(100), '100 Mbit/s');
  assert.strictEqual(K.linkSpeedText(0), '');
  assert.deepStrictEqual([...K.diskRate(12.5)], ['12.5', 'MiB/s']);
  assert.deepStrictEqual([...K.diskRate(2048)], ['2.00', 'GiB/s']);
  assert.strictEqual(K.diskRateText(250), '250 MiB/s');
  assert.strictEqual(K.sizeText(512 * 1024), '512 KiB');
  assert.strictEqual(K.sizeText(300 * 1024 ** 2), '300 MiB');
  assert.strictEqual(K.sizeText(1.5 * 1024 ** 3), '1.5 GiB');
  assert.strictEqual(K.sizeText(2 * 1024 ** 4), '2.0 TiB');
  assert.strictEqual(K.sizeText(-1), '—');
  // The shared readings use the same conversion and the same labels.
  assert.strictEqual(K.METRICS.netRx.unit, 'Mbit/s');
  assert.strictEqual(K.METRICS.netTx.unit, 'Mbit/s');
  assert.strictEqual(K.METRICS.diskRead.unit, 'MiB/s');
  assert.strictEqual(K.METRICS.netRx.get({ netRxMBs: 1.5 }), K.mbitOf(1.5));
});

// 1.5 MiB/s down, 0.25 MiB/s up, a disk reading 12.5 MiB/s.
const S = { sampledAtMs: Date.now(), cpuLoadPct: 10, ramPct: 30, ramUsedGiB: 4, ramTotalGiB: 16, diskUsedPct: 40, cpuCores: 8, uptimeSec: 3600,
  netRxMBs: 1.5, netTxMBs: 0.25, netInterface: 'enp5s0', netRxTotalGiB: 2, netTxTotalGiB: 1,
  diskDevice: 'nvme0n1', diskReadMBs: 12.5, diskWriteMBs: 3, disks: [{ name: 'nvme0n1', read: 12.5, write: 3 }], gpus: [] };
const DOWN = '12.6', UP = '2.1', UNIT = 'Mbit/s';

t('the same traffic prints the same number on every tile', () => {
  K.sample(S);
  const net = { network: { state: 'connected', internet: 'full', primary: { type: 'ethernet', name: 'Wired', iface: 'enp5s0', ip4: '192.0.2.10', speedMbps: 1000 }, devices: [] } };
  const tiles = [
    ['network', {}, {}, [DOWN, UP]],
    ['net-graph', {}, {}, [DOWN, UP]],
    ['gauge', { metric: 'netRx' }, {}, [DOWN]],
    ['stat', { metric: 'netRx' }, {}, [DOWN]],
    ['graph', { metric: 'netRx' }, {}, [DOWN]],
    ['multi-stat', { m1: 'netRx', m2: 'netTx', m3: 'cpu', m4: 'ram' }, {}, [DOWN, UP]],
    ['sparklines', {}, {}, [DOWN]],
    ['sensor-list', { preset: 'network' }, {}, [DOWN, UP]],
    ['sensor-pair', { a: 'netRx', b: 'netTx' }, {}, [DOWN, UP]],
    ['sensor-chart', { metric: 'netRx' }, {}, [DOWN]],
    ['speedometer', { metric: 'netRx' }, {}, [DOWN]],
    ['network-dashboard', {}, { extra: { system: net }, w: 6, h: 4 }, [DOWN, UP]],
  ];
  for (const [id, props, opts, want] of tiles) {
    assert.ok(W.registry[id], `${id} is defined`);
    const text = draw(id, props, { s: S, ...opts }).textContent;
    for (const num of want) assert.ok(text.includes(num), `${id} prints ${num}: ${text}`);
    assert.ok(text.includes(UNIT), `${id} says ${UNIT}: ${text}`);
    assert.ok(!/\bMb\/s|\bMB\/s|Mbps|\bGb\/s/.test(text), `${id} uses no other spelling: ${text}`);
  }
  // A link's rated speed, and a disk's rate, come from the same helper.
  const dash = draw('network-dashboard', {}, { s: S, extra: { system: net }, w: 6, h: 4 }).textContent;
  assert.ok(dash.includes('1 Gbit/s link'), dash);
  const disk = draw('disk-io', {}, { s: S }).textContent;
  assert.ok(disk.includes('12.5 MiB/s read') && disk.includes('write 3.0 MiB/s'), disk);
});

t('the Home page prints the same numbers', () => {
  // The Home page's "this machine" card, drawn with the same kit.
  const flat = (x) => (x == null || x === false ? '' : Array.isArray(x) ? x.map(flat).join(' ') : typeof x === 'object' ? x.text : String(x));
  const el = (tag, attrs, ...kids) => ({ text: kids.map(flat).join(' ') });
  const box = vm.createContext({ el, state: { sensors: S }, EdgeWidgets: W, PAGES: {}, console, Date, Math, document });
  vm.runInContext(`${fs.readFileSync(path.join(RENDERER, 'page-home.js'), 'utf8')}\n;this.homeGlance = homeGlance;`, box);
  const home = box.homeGlance().text;
  assert.ok(home.includes(`${DOWN} ${UNIT}`) && home.includes(`${UP} ${UNIT}`), home);
  assert.ok(home.includes('read 12.5 MiB/s') && home.includes('write 3.0 MiB/s'), home);
});

t('a speed test result and the live rate use one unit', () => {
  const uses = W._community.speedUses({ down: 94.2, up: 18.5, ping: 12, jitter: 2, loss: 0 });
  assert.ok(uses.some((u) => u[3] === '94.2 Mbit/s down') && uses.some((u) => u[3] === '18.5 Mbit/s up'), JSON.stringify(uses));
});

t('no tile and no Home page spells a rate or converts one itself', () => {
  const files = fs.readdirSync(RENDERER).filter((f) => (/^widgets-.*\.js$/.test(f) && !/^widgets-scenes/.test(f)) || f === 'page-home.js');
  const bad = [];
  for (const f of files) {
    fs.readFileSync(path.join(RENDERER, f), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return;
      if (/['"`> ](Mb\/s|MB\/s|Gb\/s|GB\/s|[kK]B\/s|Mbps|Gbps|[kK]bps)\b/.test(line) || /8\.388608|\* ?8 ?\/ ?1e6/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepStrictEqual(bad, [], `use K.netRate / K.mbitRate / K.diskRate / K.UNITS: ${bad.join(', ')}`);
});

console.log(`units: ${n} checks passed`);
