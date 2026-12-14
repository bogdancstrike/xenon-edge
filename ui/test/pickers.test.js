// SPDX-License-Identifier: GPL-3.0-or-later
// Settings that choose between what this computer has: the disks and fans in
// the agent's snapshot. The choices come from the newest snapshot; a choice
// that is no longer there says so instead of showing something else.
'use strict';
const assert = require('assert');
const { W, K, draw, text, clean, same } = require('./helpers/widget-rig')(['widgets-system.js']);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const prop = (id, key) => W.registry[id].props.find((p) => p.key === key);
const S = { cpuLoadPct: 5, diskDevice: 'nvme0n1', diskReadMBs: 12, diskWriteMBs: 3, diskUsedPct: 40,
  disks: [{ name: 'nvme0n1', read: 12, write: 3 }, { name: 'sda', read: 0.5, write: 0.25 }, { name: 'sdb', read: -1, write: -1 }],
  fanRpm: 1180, fanChip: 'nct6798/fan2', fans: [{ id: 'nct6798/fan1', rpm: 640 }, { id: 'nct6798/fan2', rpm: 1180 }], gpus: [] };

t('before any snapshot the pickers offer only the automatic choice', () => {
  same(prop('disk-io', 'device').options, [['', 'Busiest disk (automatic)'], ['*', 'All disks added up']]);
  same(prop('fans', 'sensor').options, [['', 'Fastest fan (automatic)']]);
  assert.strictEqual(prop('disk-io', 'device').type, 'select');
  assert.strictEqual(prop('fans', 'sensor').type, 'select');
});

t('the choices are the disks and fans the agent reports', () => {
  K.sample({ ...S, sampledAtMs: Date.now() - 1000 });
  K.sample({ ...S, sampledAtMs: Date.now() });
  same(prop('disk-io', 'device').options.map((o) => o[0]), ['', '*', 'nvme0n1', 'sda', 'sdb']);
  same(prop('fans', 'sensor').options, [['', 'Fastest fan (automatic)'], ['nct6798/fan1', 'nct6798/fan1 · 640 rpm now'], ['nct6798/fan2', 'nct6798/fan2 · 1180 rpm now']]);
  // A disk plugged in later appears the next time the form is drawn.
  K.sample({ ...S, disks: [...S.disks, { name: 'sdc', read: 0, write: 0 }], sampledAtMs: Date.now() + 1000 });
  assert.ok(prop('disk-io', 'device').options.some((o) => o[0] === 'sdc'));
});

t('Disk I/O: automatic names the disk it shows, a pinned disk stays, all are added up', () => {
  let c = draw('disk-io', {}, { s: S });
  assert.ok(/nvme0n1 · busiest/.test(c.textContent) && /12\.0 MiB\/s read/.test(c.textContent) && /write 3\.0 MiB\/s/.test(c.textContent), c.textContent);
  assert.ok(!text(c, 'm-q'), 'one disk is a measurement');
  c = draw('disk-io', { device: 'sda' }, { s: S });
  assert.ok(/sda/.test(text(c, 'head')) && /0\.5 MiB\/s read/.test(c.textContent) && /write 0\.3 MiB\/s/.test(c.textContent), c.textContent);
  c = draw('disk-io', { device: '*' }, { s: S });
  assert.strictEqual(text(c, 'm-q'), 'ADDED UP');
  assert.ok(/3 disks/.test(text(c, 'head')) && /12\.5 MiB\/s read/.test(c.textContent) && /write 3\.3 MiB\/s/.test(c.textContent), c.textContent);
  // A disk that is gone: the tile says so, and shows no other disk's numbers.
  c = draw('disk-io', { device: 'sdz' }, { s: S });
  assert.ok(/Disk not connected/.test(c.textContent) && /sdz is not there now/.test(c.textContent) && !/MiB/.test(c.textContent), c.textContent);
  clean(c);
  // The sum has its own history.
  same(K.history('diskRead:*').slice(-1), [12.5]);
  same(K.history('diskRead:sda').slice(-1), [0.5]);
});

t('Fans: automatic names the fan it shows, a pinned fan stays', () => {
  let c = draw('fans', {}, { s: S });
  assert.ok(/nct6798\/fan2 · fastest/.test(text(c, 'head')) && /1180 rpm/.test(c.textContent), c.textContent);
  c = draw('fans', { sensor: 'nct6798/fan1' }, { s: S });
  assert.ok(/nct6798\/fan1/.test(text(c, 'head')) && /640 rpm/.test(c.textContent) && !/1180/.test(c.textContent), c.textContent);
  c = draw('fans', { sensor: 'it87/fan3' }, { s: S });
  assert.ok(/Fan not found/.test(c.textContent) && /it87\/fan3 is not reported now/.test(c.textContent) && !/\d rpm/.test(c.textContent), c.textContent);
  clean(c);
});

t('no picker is offered where the snapshot has no list to pick from', () => {
  // The agent sends one network interface (the one chosen in Settings, or the
  // busiest) and one CPU temperature: there is nothing for a tile to choose
  // between until it sends per-interface rates and a list of sensors.
  for (const id of ['network', 'net-graph', 'network-info', 'cpu-temp'])
    if (W.registry[id]) assert.ok(!W.registry[id].props.some((p) => /iface|interface|sensor/.test(p.key)), id);
});

console.log(`pickers: ${n} checks passed`);
