// EdgeLine widgets: system telemetry from the agent's sensor stream.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, spark, ring, bar, none, head, whole, gib, netRate, diskRate, uptimeText, history, METRICS } = K;

  const shortGpu = (n) => String(n || '').replace(/^(NVIDIA|AMD|Advanced Micro Devices,? Inc\.?)\s+/i, '')
    .replace(/^GeForce\s+/i, '').replace(/\s*\[.*\]$/, '');

  function pickGpus(s, which) {
    const all = s.gpus || [];
    if (which && which !== 'auto') return all.filter((g) => g.id === which);
    const shown = (s.gpuIdsShown || []).map((id) => all.find((g) => g.id === id)).filter(Boolean);
    return shown.length ? shown : all.slice(0, 1);
  }
  const GPU_PROP = { key: 'gpu', label: 'Card', type: 'gpu', default: 'auto' };

  function bigValue(num, unit, chars) {
    return add(h('div', 'value'), h('span', 'num', num), h('span', 'unit', unit));
  }

  W.define({
    id: 'cpu', charts: ['cpu', 'cpuTemp', 'load1', 'cpuPower'], family: 'cpu', name: 'CPU', category: 'system', icon: 'fa-solid fa-microchip',
    readings: true,
    desc: 'Total load with a history line, temperature and topology.',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [{ key: 'graph', label: 'History line', type: 'bool', default: true }],
    render(c, { s, props: p }) {
      c.classList.add('w-load');
      const meta = [];
      if (s.cpuTempC >= 0) meta.push(`${Math.round(s.cpuTempC)}°C`);
      if (s.cpuCores > 0 && s.cpuThreads > 0) meta.push(`${s.cpuCores}C/${s.cpuThreads}T`);
      add(c, head('CPU', meta.join(' · ')), bigValue(whole(s.cpuLoadPct), '%'));
      if (p.graph) add(c, add(h('div', 'chart'), spark(history('m:cpu').slice(-60), 'cpu', 60, true)));
    },
  });

  W.define({
    id: 'cpu-cores', charts: ['cpu', 'cpuTemp'], family: 'cpu', name: 'CPU threads', category: 'system', icon: 'fa-solid fa-table-cells',
    readings: true,
    desc: 'Load per logical CPU, sampled about once a second.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [{ key: 'style', label: 'Style', type: 'select', default: 'bars', options: [['bars', 'Bars'], ['heat', 'Heat map']] }],
    render(c, { s, props: p }) {
      c.classList.add('w-cores');
      const cores = s.cpuCoresPct || [];
      add(c, head('THREADS', cores.length ? `${cores.length} threads · ${whole(s.cpuLoadPct)}%` : ''));
      if (!cores.length) return none(c, 'waiting for samples');
      const grid = h('div', `cores ${p.style === 'heat' ? 'heat' : 'bars'}`);
      grid.style.setProperty('--n', String(cores.length));
      for (const v of cores) {
        const cell = h('div', 'core');
        const f = Math.max(0, Math.min(100, v)) / 100;
        if (p.style === 'heat') cell.style.setProperty('--f', f.toFixed(3));
        else add(cell, (() => { const fill = h('div', 'fill'); fill.style.height = `${(f * 100).toFixed(1)}%`; return fill; })());
        if (f > 0.85) cell.classList.add('hot');
        add(grid, cell);
      }
      add(c, grid);
    },
  });

  function gaugeWidget(id, name, icon, metric, desc, charts, family) {
    W.define({
      id, charts, family, readings: true, name, category: 'system', icon, desc,
      size: { min: [2, 2], def: [3, 3], max: [8, 6] },
      props: [],
      render(c, { s }) {
        c.classList.add('w-gauge');
        const r = K.reading(metric, s);
        const m = r.m;
        add(c, head(m.short, metric === 'gpuTemp' ? shortGpu(s.gpuName) : ''));
        if (r.state === 'absent' || r.state === 'waiting') return K.noReading(c, r);
        add(c, ring(r.v >= 0 ? r.v / m.max : -1, r.v >= 0 ? `${Math.round(r.v)}${m.unit}` : '—', r.word || null, { warnAt: m.warn, hotAt: m.hot }));
      },
    });
  }
  gaugeWidget('cpu-temp', 'CPU temperature', 'fa-solid fa-temperature-half', 'cpuTemp', 'CPU package temperature as a gauge.', ['cpuTemp', 'cpu'], 'cpu');

  W.define({
    id: 'gpu', charts: ['gpu', 'gpuTemp', 'vram', 'gpuPower'], family: 'gpu', name: 'GPU', category: 'system', icon: 'fa-solid fa-display',
    readings: true,
    desc: 'GPU load with history; one card or two side by side.',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [GPU_PROP, { key: 'graph', label: 'History line', type: 'bool', default: true }],
    render(c, { s, props: p }) {
      c.classList.add('w-load');
      const shown = pickGpus(s, p.gpu);
      if (!shown.length) {
        add(c, head('GPU'));
        return none(c, 'no GPU telemetry', 'NVML is not answering and no amdgpu card reports through sysfs');
      }
      add(c, head('GPU', shown.length === 1
        ? [shown[0].tempC >= 0 ? `${Math.round(shown[0].tempC)}°C` : '', shortGpu(shown[0].name)].filter(Boolean).join(' · ')
        : `${shown.length} cards`));
      const wrap = h('div', `gpus${shown.length > 1 ? ' two' : ''}`);
      for (const g of shown) {
        const row = add(h('div', 'gpu-row'), bigValue(whole(g.utilPct), '%'));
        if (shown.length > 1) add(row, h('div', 'name', shortGpu(g.name)));
        if (p.graph) add(row, add(h('div', 'chart'), spark(history(`gpu:${g.id}`).slice(-60), 'gpu', 60, true)));
        add(wrap, row);
      }
      add(c, wrap);
    },
  });

  W.define({
    id: 'gpu-detail', charts: ['gpu', 'gpuTemp', 'vram', 'gpuPower'], family: 'gpu', name: 'GPU details', category: 'system', icon: 'fa-solid fa-gauge-high',
    readings: true,
    desc: 'Temperature, clocks, memory, power and fan of one card.',
    size: { min: [3, 2], def: [4, 3], max: [8, 6] },
    props: [GPU_PROP],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-kv');
      const g = pickGpus(s, p.gpu)[0];
      if (!g) { add(c, head('GPU')); return none(c, 'no GPU telemetry'); }
      add(c, head('GPU', shortGpu(g.name)));
      // A big tile: each reading as a card with its level, and the load over
      // the last minute along the bottom, instead of a short list in a corner.
      if (tile && tile.w >= 4 && tile.h >= 3) {
        c.classList.add('gd-big');
        const cell = (k, v, frac, hot) => add(h('div', `gd-cell${hot ? ' hot' : ''}`), h('div', 'gd-k', k), h('div', 'gd-v', v),
          frac >= 0 ? add(h('div', 'gd-bar'), Object.assign(h('div', 'gd-fill'), { style: `width:${Math.round(Math.min(1, frac) * 100)}%` })) : null);
        const grid = h('div', 'gd-grid');
        add(grid,
          cell('LOAD', g.utilPct >= 0 ? `${Math.round(g.utilPct)}%` : '—', g.utilPct >= 0 ? g.utilPct / 100 : -1, g.utilPct >= 90),
          cell('TEMP', g.tempC >= 0 ? `${Math.round(g.tempC)}°C` : '—', g.tempC >= 0 ? g.tempC / 95 : -1, g.tempC >= 83),
          cell(g.memTotalGiB > 0 ? `VRAM · ${Math.round(g.memTotalGiB)} GiB` : 'VRAM', g.memTotalGiB > 0 ? `${g.memUsedGiB.toFixed(1)} GiB` : '—', g.memTotalGiB > 0 ? g.memUsedGiB / g.memTotalGiB : -1, g.memTotalGiB > 0 && g.memUsedGiB / g.memTotalGiB > 0.92),
          cell('POWER', g.powerW >= 0 ? `${g.powerW.toFixed(0)} W` : '—', g.powerW >= 0 ? g.powerW / Math.max(100, ...history(`gpuPower:${g.id}`).filter((v) => v >= 0)) : -1),
          cell('FAN', g.fanPct >= 0 ? `${Math.round(g.fanPct)}%` : '—', g.fanPct >= 0 ? g.fanPct / 100 : -1),
          cell('CLOCK', g.clockMHz > 0 ? `${g.clockMHz >= 1000 ? (g.clockMHz / 1000).toFixed(2) + ' GHz' : g.clockMHz + ' MHz'}` : '—', -1),
        );
        add(c, grid);
        if (tile.h >= 4) add(c, add(h('div', 'chart gd-chart'), spark(history(`gpu:${g.id}`).slice(-60), 'gpu', 60, true)));
        return;
      }
      const rows = [
        ['Load', g.utilPct >= 0 ? `${Math.round(g.utilPct)} %` : '—'],
        ['Temperature', g.tempC >= 0 ? `${Math.round(g.tempC)} °C` : '—'],
        ['Memory', g.memTotalGiB > 0 ? `${g.memUsedGiB.toFixed(1)} / ${Math.round(g.memTotalGiB)} GiB` : '—'],
        ['Core clock', g.clockMHz > 0 ? `${g.clockMHz} MHz` : '—'],
        ['Memory clock', g.memClockMHz > 0 ? `${g.memClockMHz} MHz` : '—'],
        ['Power', g.powerW >= 0 ? `${g.powerW.toFixed(0)} W` : '—'],
        ['Fan', g.fanPct >= 0 ? `${Math.round(g.fanPct)} %` : '—'],
      ];
      const list = h('div', 'kv');
      for (const [k, v] of rows) add(list, h('div', 'k', k), h('div', 'v', v));
      add(c, list);
    },
  });
  gaugeWidget('gpu-temp', 'GPU temperature', 'fa-solid fa-fire', 'gpuTemp', 'GPU core temperature as a gauge.', ['gpuTemp', 'gpu'], 'gpu');

  W.define({
    id: 'memory', charts: ['ram', 'swap'], name: 'Memory', category: 'system', icon: 'fa-solid fa-memory',
    readings: true,
    desc: 'RAM in use, with swap underneath.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [
      { key: 'style', label: 'Style', type: 'select', default: 'bar', options: [['bar', 'Bar'], ['ring', 'Ring']] },
      { key: 'swap', label: 'Show swap', type: 'bool', default: true },
      { key: 'graph', label: 'History line (bar style)', type: 'bool', default: true },
    ],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      add(c, head('MEMORY', s.ramTotalGiB > 0 ? `${Math.round(s.ramTotalGiB)} GiB` : ''));
      if (!(s.ramPct >= 0)) return none(c, 'no reading');
      if (p.style === 'ring') {
        add(c, ring(s.ramPct / 100, `${Math.round(s.ramPct)}%`, `${s.ramUsedGiB.toFixed(1)} GiB`, { warnAt: 0.8, hotAt: 0.92 }));
      } else {
        add(c, add(h('div', 'big'), h('span', null, whole(s.ramPct)), h('span', 'unit', '%')));
        add(c, h('div', 'sub', `${s.ramUsedGiB.toFixed(1)} of ${s.ramTotalGiB.toFixed(0)} GiB used`));
        add(c, bar(s.ramPct / 100));
        // The room left over shows how memory moved over the last minutes.
        if (p.graph) add(c, add(h('div', 'chart mem-chart'), spark(history('m:ram').slice(-60), 'ram', 100, true)));
      }
      if (p.swap && s.swapTotalGiB > 0)
        add(c, h('div', 'sub dim', `swap ${s.swapUsedGiB.toFixed(1)} / ${s.swapTotalGiB.toFixed(0)} GiB`));
    },
  });

  W.define({
    id: 'load', charts: ['load1', 'cpu'], family: 'cpu', name: 'Load average', category: 'system', icon: 'fa-solid fa-weight-hanging',
    readings: true,
    desc: '1, 5 and 15 minute load against the thread count, and process counts.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [],
    render(c, { s, tile }) {
      c.classList.add('w-loadavg');
      const threads = s.cpuThreads > 0 ? s.cpuThreads : 1;
      add(c, head('LOAD', s.procsTotal > 0 ? `${s.procsRunning} running · ${s.procsTotal} procs` : ''));
      if (!(s.load1 >= 0)) return none(c, 'no reading');
      // Three rows or more: the 1-minute load over the last minutes above
      // the numbers, scaled to the thread count.
      if (tile && tile.h >= 3) {
        // Scaled to the busiest moment shown (at least one thread's worth),
        // so a quiet machine still draws a readable line.
        const hist = history('m:load1').slice(-90);
        add(c, add(h('div', 'chart'), spark(hist, 'cpu', Math.max(1, ...hist, s.load1) * 1.25, true)));
      }
      const row = h('div', 'loads');
      for (const [label, v] of [['1 MIN', s.load1], ['5 MIN', s.load5], ['15 MIN', s.load15]])
        add(row, add(h('div', 'l'), h('div', 'v', v.toFixed(2)), bar(v / threads), h('div', 'u', label)));
      add(c, row);
    },
  });

  // Choices that depend on this computer (its disks, its fans) are read from
  // the newest sensor snapshot each time the settings form is drawn.
  const ALL_DISKS = '*';
  const DISK_PROP = { key: 'device', label: 'Disk', type: 'select', default: '',
    get options() {
      const s = K.latest() || {};
      return [['', 'Busiest disk (automatic)'], [ALL_DISKS, 'All disks added up'], ...(s.disks || []).map((d) => [d.name, d.name])];
    } };
  const FAN_PROP = { key: 'sensor', label: 'Fan', type: 'select', default: '',
    get options() {
      const s = K.latest() || {};
      return [['', 'Fastest fan (automatic)'], ...(s.fans || []).map((f) => [f.id, K.valid(f.rpm) ? `${f.id} · ${Math.round(f.rpm)} rpm now` : f.id])];
    } };

  W.define({
    id: 'disk-io', charts: ['diskRead', 'diskWrite'], family: ['disks', 2], name: 'Disk I/O', category: 'system', icon: 'fa-solid fa-hard-drive',
    readings: true,
    desc: 'Read and write throughput of one disk you pick, of all disks added up, or of whichever is busiest right now.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [{ key: 'graph', label: 'History line', type: 'bool', default: false }, DISK_PROP],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      const device = (p.device || '').trim();
      const disks = s.disks || [];
      let read, write, label, past, quality = 'measured';
      if (device === ALL_DISKS) {
        // Every whole disk added up: a sum, and the tile says so.
        const got = disks.filter((d) => K.valid(d.read) && K.valid(d.write));
        read = got.length ? got.reduce((a, d) => a + d.read, 0) : -1;
        write = got.length ? got.reduce((a, d) => a + d.write, 0) : -1;
        label = disks.length === 1 ? disks[0].name : `${disks.length} disks`;
        past = 'diskRead:*';
        if (got.length > 1) quality = 'calculated';
      } else if (device) {
        const disk = disks.find((d) => d.name === device);
        // The disk that was picked is gone: say so, never another disk's numbers.
        if (!disk) { add(c, head('DISK', device)); return none(c, 'Disk not connected', `${device} is not there now. Pick another in this tile's settings.`); }
        ({ read, write } = disk);
        label = device;
        past = `diskRead:${device}`;
      } else {
        // Automatic follows the busiest disk, and names the one it shows.
        read = s.diskReadMBs; write = s.diskWriteMBs;
        label = s.diskDevice ? `${s.diskDevice} · busiest` : '';
        past = 'm:diskRead';
      }
      add(c, K.readingHead('DISK', { quality }, label));
      const [r, ru] = diskRate(read);
      const [w, wu] = diskRate(write);
      add(c, add(h('div', 'big'), h('span', null, r), h('span', 'unit', ` ${ru} read`)));
      add(c, h('div', 'sub', `write ${w} ${wu}`));
      if (p.graph) add(c, add(h('div', 'chart'), spark(history(past).slice(-60), 'gpu', 5, true)));
      else if (s.diskUsedPct >= 0) add(c, h('div', 'sub dim', `${Math.round(s.diskUsedPct)}% of / used`));
    },
  });

  W.define({
    id: 'storage', charts: ['disk'], family: ['disks', 1], name: 'Storage', category: 'system', icon: 'fa-solid fa-database',
    readings: true,
    desc: 'How full each mounted drive is.',
    size: { min: [3, 2], def: [4, 3], max: [16, 6] },
    props: [{ key: 'hide', label: 'Hide mount points (comma separated)', type: 'text', default: '' }],
    render(c, { s, props: p }) {
      c.classList.add('w-storage');
      const hidden = String(p.hide || '').split(',').map((x) => x.trim()).filter(Boolean);
      const mounts = (s.mounts || []).filter((m) => !hidden.includes(m.mount));
      add(c, head('STORAGE', mounts.length ? `${mounts.length} drive${mounts.length === 1 ? '' : 's'}` : ''));
      if (!mounts.length) return none(c, 'waiting for the first reading');
      const list = h('div', 'mounts');
      for (const m of mounts.slice(0, 6)) {
        const pct = m.usedPct / 100;
        add(list, add(h('div', 'mount'),
          add(h('div', 'line'), h('span', 'name', m.mount), h('span', 'free', `${gib(m.freeGiB)} free`)),
          bar(pct, pct > 0.9 ? 'hot' : pct > 0.8 ? 'warn' : '')));
      }
      add(c, list);
    },
  });

  W.define({
    id: 'network', charts: ['netRx', 'netTx'], family: 'network', name: 'Network', category: 'system', icon: 'fa-solid fa-network-wired',
    readings: true,
    desc: 'Download and upload rates with history.',
    size: { min: [2, 2], def: [3, 2], max: [16, 6] },
    props: [{ key: 'graph', label: 'History line', type: 'bool', default: true }],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      add(c, head('NETWORK', s.netInterface || ''));
      const [d, du] = netRate(s.netRxMBs);
      const [u, uu] = netRate(s.netTxMBs);
      add(c, add(h('div', 'big'), h('span', 'arrow', '↓'), h('span', null, d), h('span', 'unit', ` ${du}`)));
      add(c, h('div', 'sub', `↑ ${u} ${uu}`));
      if (p.graph) add(c, add(h('div', 'chart'), spark(history('m:netRx').slice(-60), 'gpu', 1, true)));
    },
  });

  W.define({
    id: 'network-info', family: 'network', name: 'Network info', category: 'system', icon: 'fa-solid fa-circle-info',
    readings: true,
    desc: 'Interface, addresses, MAC and traffic since boot.',
    size: { min: [3, 2], def: [4, 2], max: [8, 6] },
    props: [{ key: 'private', label: 'Hide addresses and MAC', type: 'bool', default: false }, { key: 'ipv6', label: 'Show IPv6', type: 'bool', default: false }],
    render(c, { s, props: p }) {
      c.classList.add('w-kv');
      add(c, head('NETWORK', s.netInterface || ''));
      const addrs = (s.netAddresses || []).filter((a) => p.ipv6 || !a.includes(':'));
      const list = h('div', 'kv');
      const row = (k, v) => add(list, h('div', 'k', k), h('div', 'v', v));
      if (!p.private) {
        row('Address', addrs[0] || '—');
        for (const a of addrs.slice(1, 3)) row('', a);
        if (s.netMac) row('MAC', s.netMac);
      }
      if (s.netRxTotalGiB >= 0) row('Received', gib(s.netRxTotalGiB));
      if (s.netTxTotalGiB >= 0) row('Sent', gib(s.netTxTotalGiB));
      add(c, list);
    },
  });

  const POWER_SOURCES = [
    ['auto', 'CPU package, falling back to GPU'], ['cpu', 'CPU package'], ['gpu', 'One GPU'], ['gpus', 'All GPUs'],
    ['subtotal', 'CPU + one GPU'], ['system', 'Whole PC (estimate)'], ['wall', 'Whole PC at the wall (external meter)'],
    ['battery', 'Battery (charging or discharging)']];
  // A history that belongs to one tile: sources that depend on the tile's own
  // settings (the estimate, a meter address) cannot share the common one.
  function tilePowerHistory(tile, identity, stamp, v) {
    const st = K.state(`power:${tile.id}`, {});
    if (st.id !== identity) Object.assign(st, { id: identity, at: null, values: [] });
    if (st.at !== stamp) {
      st.at = stamp;
      st.values.push(K.valid(v) ? v : -1);
      if (st.values.length > 90) st.values.shift();
    }
    return st.values;
  }
  const watts = (v) => (v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(0) : v.toFixed(1));

  // What the detail view charts: the source of the owner's choosing first,
  // then the other power readings. A source whose history belongs to the tile
  // (a wall meter, the battery, an estimate with the owner's own figures) is
  // charted from the tile's own two minutes.
  const POWER_FIRST = { auto: 'power', cpu: 'cpuPower', gpu: 'gpuPower', gpus: 'gpusPower', subtotal: 'subtotal' };
  const POWER_ALL = ['cpuPower', 'gpuPower', 'gpusPower', 'subtotal', 'systemPower'];
  const POWER_OWN = { wall: 'Wall meter', battery: 'Battery', system: 'Whole PC, estimated' };
  function powerCharts(tile) {
    const src = (tile.props && tile.props.source) || 'auto';
    const own = POWER_OWN[src] ? [{ own: `power:${tile.id}`, label: POWER_OWN[src], short: 'THIS TILE', unit: 'W', quality: src === 'system' ? 'estimated' : 'measured' }] : [];
    // An estimate with the owner's figures is the tile's own; the shared one
    // (with the stock figures) would show another number.
    if (src === 'system') return [...own, ...POWER_ALL.filter((id) => id !== 'systemPower')];
    const first = POWER_FIRST[src];
    return [...own, ...(first ? [first] : []), ...POWER_ALL.filter((id) => id !== first)];
  }

  W.define({
    id: 'power', charts: powerCharts, name: 'Power', category: 'system', icon: 'fa-solid fa-bolt', system: ['power'],
    readings: true,
    desc: 'Power draw of what you choose: the CPU, one GPU or all of them, CPU and GPU added up, an estimate of the whole PC, a wall meter, or the battery. Each says whether it is measured, added up or estimated.',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'source', label: 'Show the power of', type: 'select', default: 'auto', options: POWER_SOURCES },
      { ...GPU_PROP, when: { key: 'source', is: ['auto', 'gpu', 'subtotal'] } },
      { key: 'view', label: 'Layout', type: 'select', default: 'auto', options: [
        ['auto', 'Automatic'], ['number', 'Number and history'], ['breakdown', 'Breakdown by part']] },
      { key: 'rest', label: 'Everything without a sensor: board, memory, drives, fans, USB (W)', type: 'number',
        default: K.POWER_DEFAULTS.rest, min: 0, max: 2000, step: 5, when: { key: 'source', is: 'system' } },
      { key: 'efficiency', label: 'Power supply efficiency (%)', type: 'number',
        default: K.POWER_DEFAULTS.efficiency, min: 50, max: 100, step: 1, when: { key: 'source', is: 'system' } },
      { key: 'cpuRated', label: 'CPU rated power, used only while its own meter cannot be read (W)', type: 'number',
        default: K.POWER_DEFAULTS.cpuRated, min: 15, max: 600, step: 5, when: { key: 'source', is: 'system' } },
      { key: 'url', label: 'Wall meter address (JSON or text in W)', type: 'text', default: '', when: { key: 'source', is: 'wall' } },
      { key: 'path', label: 'Meter JSON path', type: 'text', default: '', placeholder: 'state', when: { key: 'source', is: 'wall' } },
      { key: 'headers', label: 'Meter request headers', type: 'textarea', default: '', when: { key: 'source', is: 'wall' } },
    ],
    render(c, { s, props: p, extra, tile }) {
      c.classList.add('w-power');
      const mode = POWER_SOURCES.some(([id]) => id === p.source) ? p.source : 'auto';
      let v, source, past, quality, parts = [], hint = '';
      // A wall meter and the battery are not part of the sensor stream: the
      // tile judges their age itself.
      if (mode === 'wall' || mode === 'battery') c.dataset.live = 'own';
      if (mode === 'wall') {
        if (!p.url) return none(c, 'Set up wall meter', 'Enter a meter address returning watts');
        const args = { url: p.url, path: p.path, headers: p.headers, regex: '', _ttlSec: 10 };
        const f = extra?.feed?.('probe_value', args);
        if (!f) return K.skeleton(c, 2);
        if (!f.ok) return K.failed(c, 'Wall meter', f.error, () => extra.feedRetry?.('probe_value', args));
        if (!K.valid(f.value)) return none(c, 'Expected watts', 'Check the meter path and units');
        if (!f.at || Date.now() - f.at > 30000) return none(c, 'Wall meter stale');
        source = 'Wall meter';
        quality = 'measured';
        v = f.value;
        past = tilePowerHistory(tile, `wall:${JSON.stringify([p.url, p.path])}`, f.at, v);
      } else if (mode === 'battery') {
        const pw = extra?.system?.power;
        if (pw === undefined) return K.skeleton(c, 2);
        const b = pw?.battery;
        if (!b?.present) return none(c, 'No battery', 'This computer runs on mains power. Pick another source.');
        const charging = b.state === 'charging';
        v = K.valid(b.rateW) ? b.rateW : -1;
        if (!K.valid(v)) return none(c, 'No battery reading', 'The battery does not report its rate');
        source = b.state === 'full' ? 'Battery, full' : charging ? 'Battery, charging' : 'Battery, discharging';
        quality = 'measured';
        hint = K.valid(b.percent) ? `${Math.round(b.percent)}%` : '';
        past = tilePowerHistory(tile, 'battery', s.sampledAtMs || Math.floor(Date.now() / 1000), v);
      } else {
        const reading = K.power(s, mode, p.gpu, { rest: p.rest, efficiency: p.efficiency, cpuRated: p.cpuRated });
        ({ value: v, source, quality, parts } = reading);
        if (mode === 'system') {
          past = tilePowerHistory(tile, reading.identity, s.sampledAtMs || Math.floor(Date.now() / 1000), v);
          hint = reading.missing.length ? `no ${reading.missing.join(' or ')} reading`
            : reading.guessed.length ? 'CPU guessed from load' : '';
        } else {
          past = history(reading.history);
        }
        if (!K.valid(v)) {
          return mode === 'system'
            ? none(c, 'No power reading', 'An estimate needs the CPU or a GPU to be readable')
            : mode === 'gpus' ? none(c, 'No GPU power reading', 'No graphics card reports its power')
              : none(c, 'No power reading', 'Check CPU package or selected GPU availability');
        }
      }
      const kicker = add(h('div', 'kicker'), h('span', null, 'POWER'));
      add(kicker, K.qualityTag(quality, { always: true, title: quality === 'estimated'
        ? 'Includes the watts and efficiency you set for the parts that have no sensor' : '' }));
      const left = add(h('div', 'left'), kicker);
      const label = h('div', 'sub', [source.replace(/^GPU (NVIDIA |AMD )?(GeForce )?/, 'GPU '), hint].filter(Boolean).join(' · '));
      label.title = source;
      add(left, add(h('div', 'big'), h('span', null, watts(v)), h('span', 'unit', ' W')), label);
      // The breakdown shows the working: every part, with the assumed ones
      // marked as yours. It needs room for its rows.
      const rows = parts.filter((x) => K.valid(x.value));
      const wants = p.view === 'breakdown' || (p.view !== 'number' && rows.length > 1 && (tile?.h || 2) >= 3);
      if (wants && rows.length > 1) {
        c.classList.add('breakdown');
        const total = rows.reduce((a, x) => a + x.value, 0) || 1;
        const list = h('div', 'parts');
        for (const x of rows) {
          const fill = h('i');
          fill.style.width = `${Math.max(1, (100 * x.value) / total).toFixed(1)}%`;
          const name = h('span', 'name', x.label.replace(/^CPU\b.*$/, 'CPU'));
          name.title = x.label;
          add(list, add(h('div', `part ${x.quality === 'measured' ? 'measured' : 'assumed'} ${x.quality}`), name, add(h('span', 'bar'), fill),
            h('span', 'w', `${watts(x.value)} W`), h('span', 'how', { assumed: 'set by you', estimated: 'guessed' }[x.quality] || 'measured')));
        }
        add(c, left, list);
        return;
      }
      add(c, left, add(h('div', 'chart'), spark(past.slice(-90), 'power', 50, true)));
    },
  });

  W.define({
    id: 'fans', charts: ['fan', 'cpuTemp'], name: 'Fans', category: 'system', icon: 'fa-solid fa-fan',
    readings: true,
    desc: 'The speed of one fan you pick, or of whichever is fastest right now, and the graphics card\'s fan.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [{ key: 'graph', label: 'Show history', type: 'bool', default: true }, FAN_PROP],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      const sensor = (p.sensor || '').trim();
      if (sensor) {
        const matches = (s.fans || []).filter((f) => f.id === sensor);
        // The fan that was picked is gone: say so, never another fan's speed.
        if (matches.length !== 1) {
          add(c, head('FANS', sensor));
          return none(c, matches.length ? 'Two fans share this name' : 'Fan not found', `${sensor} is not reported now. Pick another in this tile's settings.`);
        }
        s = { ...s, fanRpm: matches[0].rpm, fanChip: sensor };
      }
      // Automatic follows the fastest fan, and names the one it shows.
      add(c, head('FANS', sensor || (s.fanChip ? `${s.fanChip} · fastest` : '')));
      const gpuFan = (s.gpus || []).find((g) => g.fanPct >= 0);
      if (!(s.fanRpm >= 0) && !gpuFan) return none(c, 'no fan sensor', 'the board does not report fan speed to Linux');
      // The board's fan is the big number when there is one; a GPU-only
      // machine gets its GPU fan as the big number, not a footnote.
      // A fan that turns at the fan's own speed fills the rest of the tile.
      const pct = s.fanRpm >= 0 ? Math.min(1, s.fanRpm / 2500) : gpuFan.fanPct / 100;
      const fan = add(h('div', 'fan-glyph'), h('i', 'fa-solid fa-fan'));
      fan.style.setProperty('--fan-s', pct > 0.02 ? `${(1.6 - 1.3 * pct).toFixed(2)}s` : '0s');
      fan.classList.toggle('still', !(pct > 0.02));
      add(c, fan);
      if (s.fanRpm >= 0) {
        add(c, add(h('div', 'big'), h('span', null, whole(s.fanRpm)), h('span', 'unit', ' rpm')));
        if (gpuFan) add(c, h('div', 'sub', `GPU fan ${Math.round(gpuFan.fanPct)} %`));
        // Like CPU or memory: the last minute under the number, so a big
        // tile shows the fan spinning up and down, not one figure.
        if (p.graph === true) add(c, add(h('div', 'chart'), spark(history(sensor ? `fan:${sensor}` : 'm:fan').slice(-60), 'cpu', 1500, true)));
      } else {
        add(c, add(h('div', 'big'), h('span', null, String(Math.round(gpuFan.fanPct))), h('span', 'unit', ' %')));
        add(c, h('div', 'sub', gpuFan.fanPct > 0 ? 'GPU fan' : 'GPU fan · resting (0 rpm mode)'));
      }
    },
  });

  W.define({
    id: 'processes', name: 'Top processes', category: 'system', icon: 'fa-solid fa-list-ol',
    readings: true,
    desc: 'The busiest processes by CPU, with memory.',
    size: { min: [3, 2], def: [4, 3], max: [8, 6] },
    needs: { processes: true },
    props: [{ key: 'count', label: 'Rows', type: 'select', default: 'auto',
      options: [['auto', 'As many as fit'], ...[2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), String(n)])] }],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-procs');
      add(c, head('PROCESSES', s.procsTotal > 0 ? `${s.procsTotal}` : ''));
      const procs = s.topProcs || [];
      if (!procs.length) return none(c, 'gathering…');
      const t = h('div', 'table');
      add(t, h('div', 'th', 'NAME'), h('div', 'th r', 'CPU'), h('div', 'th r', 'MEM'));
      // Auto: about one and a half rows per grid row, so a tall tile lists
      // more processes instead of spacing five far apart.
      const rows = p.count === 'auto' || !(Number(p.count) > 0) ? Math.max(3, Math.min(8, Math.floor(((tile && tile.h) || 3) * 1.5))) : Number(p.count);
      for (const pr of procs.slice(0, rows)) {
        add(t, h('div', 'name', pr.name), h('div', 'r', `${pr.cpuPct.toFixed(1)}%`),
          h('div', 'r dim', pr.memMiB >= 1024 ? `${(pr.memMiB / 1024).toFixed(1)}G` : `${Math.round(pr.memMiB)}M`));
      }
      add(c, t);
    },
  });

  W.define({
    id: 'system-info', name: 'System info', category: 'system', icon: 'fa-solid fa-server',
    readings: true,
    desc: 'Host, uptime, CPU, memory and GPUs at a glance.',
    size: { min: [3, 2], def: [4, 3], max: [8, 6] },
    props: [{ key: 'private', label: 'Hide hostname', type: 'bool', default: false }],
    render(c, { s, props: p }) {
      c.classList.add('w-kv');
      add(c, head('SYSTEM', p.private ? '' : s.hostName || ''));
      const list = h('div', 'kv');
      const row = (k, v) => add(list, h('div', 'k', k), h('div', 'v', v));
      row('Uptime', uptimeText(s.uptimeSec));
      if (s.cpuCores > 0) row('CPU', `${s.cpuCores} cores · ${s.cpuThreads} threads`);
      if (s.ramTotalGiB > 0) row('Memory', `${Math.round(s.ramTotalGiB)} GiB`);
      for (const g of (s.gpus || []).slice(0, 2)) row('GPU', shortGpu(g.name));
      if (s.procsTotal > 0) row('Processes', String(s.procsTotal));
      add(c, list);
    },
  });

  W.define({
    id: 'failed-units', name: 'Service health', category: 'system', icon: 'fa-solid fa-heart-pulse',
    readings: true,
    desc: 'systemd units in a failed state, or all clear.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [],
    render(c, { s }) {
      c.classList.add('w-health');
      add(c, head('SERVICES'));
      if (!K.valid(s.failedUnits)) return none(c, 'no reading');
      if (s.failedUnits === 0) { add(c, add(h('div', 'ok'), h('span', 'dot'), h('span', null, 'All services OK'))); return; }
      add(c, add(h('div', 'bad'), h('span', 'dot'), h('span', null, `${s.failedUnits} failed`)));
      const list = h('div', 'units');
      const names = (s.failedUnitNames || []).slice(0, 6);
      list.style.setProperty('--n', String(Math.max(1, names.length)));
      for (const n of names) add(list, h('div', 'unit', n.replace(/\.service$/, '')));
      add(c, list);
    },
  });

  W.define({
    id: 'battery', family: ['power', 3], name: 'Battery', category: 'system', icon: 'fa-solid fa-battery-three-quarters',
    readings: true,
    desc: 'Charge and state, on machines with a battery.',
    size: { min: [2, 2], def: [2, 2], max: [6, 6] },
    props: [],
    render(c, { s }) {
      c.classList.add('w-gauge');
      add(c, head('BATTERY', s.batteryStatus || ''));
      if (!(s.batteryPct >= 0)) return none(c, 'battery unavailable', 'No battery level reported by Linux');
      add(c, ring(s.batteryPct / 100, `${s.batteryPct}%`, null, {}));
    },
  });

  // Generic tiles: any metric, chosen in settings.
  const METRIC_PROP = { key: 'metric', label: 'Shows', type: 'select', default: 'cpu', options: K.metricOptions() };
  // r is the reading (K.reading): its source names the tile unless a label is set.
  const metricLabel = (p, r) => {
    const m = r.m;
    return (p.label || (r.source === m.label ? m.short : m.unit === 'W' ? r.source : `${m.short} · ${r.source}`)).toUpperCase();
  };
  const LABEL_PROP = { key: 'label', label: 'Label (empty = automatic)', type: 'text', default: '' };

  W.define({
    id: 'gauge', family: ['readings', 1], name: 'Gauge', category: 'system', icon: 'fa-solid fa-circle-notch',
    readings: true,
    desc: 'Any reading as a ring gauge with warning colours.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [METRIC_PROP, LABEL_PROP, { key: 'max', label: 'Full scale (auto when 0)', type: 'number', default: 0, min: 0, max: 100000 }],
    render(c, { s, props: p }) {
      c.classList.add('w-gauge');
      const r = K.reading(p.metric, s);
      const m = r.m;
      add(c, K.readingHead(metricLabel(p, r), r, p.max > 0 ? `0–${p.max} ${m.unit}` : ''));
      // A reading this computer does not give says so, and why; one that
      // dropped out of the last sample keeps the dial, empty.
      if (r.state === 'absent' || r.state === 'waiting') return K.noReading(c, r);
      const max = p.max > 0 ? p.max : m.max || Math.max(1, ...history(`m:${r.id}`).filter((x) => x >= 0)) * 1.2;
      add(c, ring(r.v >= 0 ? r.v / max : -1, r.text, r.v >= 0 ? m.unit : r.word, { warnAt: m.warn, hotAt: m.hot }));
    },
  });

  W.define({
    id: 'graph', family: ['readings', 2], name: 'Graph', category: 'system', icon: 'fa-solid fa-chart-line',
    readings: true,
    desc: 'Any reading over the last minutes, large.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [METRIC_PROP, LABEL_PROP,
      { key: 'span', label: 'Time span', type: 'select', default: '60', options: [['30', '30 s'], ['60', '1 min'], ['120', '2 min']] }],
    render(c, { s, props: p }) {
      c.classList.add('w-graph');
      const r = K.reading(p.metric, s);
      const m = r.m;
      const hd = K.readingHead(metricLabel(p, r), r);
      add(c, hd);
      if (r.state === 'absent') return K.noReading(c, r);
      add(hd, h('span', r.v >= 0 ? 'now' : 'now m-word', r.v >= 0 ? `${r.text} ${m.unit}` : r.word));
      add(c, add(h('div', 'chart'), spark(history(`m:${r.id}`).slice(-Number(p.span || 60)), 'cpu', m.max || 1, true)));
    },
  });

  W.define({
    id: 'stat', family: ['readings', 3], name: 'Big number', category: 'system', icon: 'fa-solid fa-hashtag',
    readings: true,
    desc: 'Any reading as one large figure.',
    size: { min: [2, 1], def: [3, 2], max: [8, 6] },
    props: [METRIC_PROP, LABEL_PROP, { key: 'graph', label: 'History line behind the number', type: 'bool', default: true }],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-bignum');
      const r = K.reading(p.metric, s);
      const m = r.m;
      const label = metricLabel(p, r);
      const kicker = add(h('div', 'kicker'), h('span', null, label), K.qualityTag(r.quality, { label }));
      // With room for it, a reading this computer does not give says why.
      if (r.state === 'absent' && (tile?.h || 2) >= 2) { add(c, kicker); return K.noReading(c, r); }
      // The last minute, faint, under the figure: the tile is never bare.
      const past = p.graph ? history(`m:${r.id}`).slice(-60) : [];
      if (past.length > 2) add(c, add(h('div', 'bn-back'), spark(past, 'cpu', m.max || 1, true)));
      add(c, kicker);
      const unit = h('span', r.v >= 0 ? 'unit' : 'unit m-word', r.v >= 0 ? m.unit : r.word);
      if (r.why) unit.title = r.why;
      add(c, add(h('div', 'n'), h('span', null, r.text), unit));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
