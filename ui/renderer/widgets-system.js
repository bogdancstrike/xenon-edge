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
    id: 'cpu', name: 'CPU', category: 'system', icon: 'fa-solid fa-microchip',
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
    id: 'cpu-cores', name: 'CPU threads', category: 'system', icon: 'fa-solid fa-table-cells',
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

  function gaugeWidget(id, name, icon, metric, desc) {
    W.define({
      id, name, category: 'system', icon, desc,
      size: { min: [2, 2], def: [3, 3], max: [8, 6] },
      props: [],
      render(c, { s }) {
        c.classList.add('w-gauge');
        const m = METRICS[metric];
        const v = m.get(s);
        add(c, head(m.short, metric === 'gpuTemp' ? shortGpu(s.gpuName) : ''));
        if (!(v >= 0)) return none(c, 'no reading', 'no sensor reports this on this machine');
        add(c, ring(v / m.max, `${Math.round(v)}${m.unit}`, null, { warnAt: m.warn, hotAt: m.hot }));
      },
    });
  }
  gaugeWidget('cpu-temp', 'CPU temperature', 'fa-solid fa-temperature-half', 'cpuTemp', 'CPU package temperature as a gauge.');

  W.define({
    id: 'gpu', name: 'GPU', category: 'system', icon: 'fa-solid fa-display',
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
    id: 'gpu-detail', name: 'GPU details', category: 'system', icon: 'fa-solid fa-gauge-high',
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
  gaugeWidget('gpu-temp', 'GPU temperature', 'fa-solid fa-fire', 'gpuTemp', 'GPU core temperature as a gauge.');

  W.define({
    id: 'memory', name: 'Memory', category: 'system', icon: 'fa-solid fa-memory',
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
    id: 'load', name: 'Load average', category: 'system', icon: 'fa-solid fa-weight-hanging',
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

  W.define({
    id: 'disk-io', name: 'Disk I/O', category: 'system', icon: 'fa-solid fa-hard-drive',
    desc: 'Read and write throughput of the busiest disk.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [{ key: 'graph', label: 'History line', type: 'bool', default: false },
      { key: 'device', label: 'Disk name (blank for busiest)', type: 'text', default: '', placeholder: 'nvme0n1' }],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      const device = (p.device || '').trim();
      const disk = (s.disks || []).find((d) => d.name === device);
      add(c, head('DISK', device || s.diskDevice || ''));
      if (device && !disk) return none(c, 'disk unavailable', device);
      const [r, ru] = diskRate(disk ? disk.read : s.diskReadMBs);
      const [w, wu] = diskRate(disk ? disk.write : s.diskWriteMBs);
      add(c, add(h('div', 'big'), h('span', null, r), h('span', 'unit', ` ${ru} read`)));
      add(c, h('div', 'sub', `write ${w} ${wu}`));
      if (p.graph) add(c, add(h('div', 'chart'), spark(history(device ? `diskRead:${device}` : 'm:diskRead').slice(-60), 'gpu', 5, true)));
      else if (s.diskUsedPct >= 0) add(c, h('div', 'sub dim', `${Math.round(s.diskUsedPct)}% of / used`));
    },
  });

  W.define({
    id: 'storage', name: 'Storage', category: 'system', icon: 'fa-solid fa-database',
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
    id: 'network', name: 'Network', category: 'system', icon: 'fa-solid fa-network-wired',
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
    id: 'network-info', name: 'Network info', category: 'system', icon: 'fa-solid fa-circle-info',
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

  W.define({
    id: 'power', name: 'Power', category: 'system', icon: 'fa-solid fa-bolt',
    desc: 'One CPU package or GPU, their subtotal, or an external wall meter. Only the meter measures AC input.',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'source', label: 'Power source', type: 'select', default: 'auto', options: [
        ['auto', 'CPU package, falling back to GPU'], ['cpu', 'CPU package'], ['gpu', 'GPU'],
        ['subtotal', 'CPU + GPU subtotal'], ['wall', 'External wall meter (watts)']] },
      GPU_PROP,
      { key: 'url', label: 'Wall meter address (JSON or text in W)', type: 'text', default: '' },
      { key: 'path', label: 'Meter JSON path', type: 'text', default: '', placeholder: 'state' },
      { key: 'headers', label: 'Meter request headers', type: 'textarea', default: '' },
    ],
    render(c, { s, props: p, extra, tile }) {
      c.classList.add('w-power');
      const reading = K.power(s, p.source, p.gpu);
      let v = reading.value, source = reading.source, past = history(reading.history);
      if (p.source === 'wall') {
        if (!p.url) return none(c, 'Set up wall meter', 'Enter a meter address returning watts');
        const args = { url: p.url, path: p.path, headers: p.headers, regex: '', _ttlSec: 10 };
        const f = extra?.feed?.('probe_value', args);
        if (!f) return K.skeleton(c, 2);
        if (!f.ok) return K.failed(c, 'Wall meter', f.error, () => extra.feedRetry?.('probe_value', args));
        if (!K.valid(f.value)) return none(c, 'Expected watts', 'Check the meter path and units');
        if (!f.at || Date.now() - f.at > 30000) return none(c, 'Wall meter stale');
        source = 'Wall meter';
        v = f.value;
        const st = K.state(`wall:${tile.id}`, {});
        const id = JSON.stringify([p.url, p.path]);
        if (st.id !== id) Object.assign(st, { id, at: 0, values: [] });
        if (st.at !== f.at) {
          st.at = f.at;
          st.values.push(v);
          if (st.values.length > 90) st.values.shift();
        }
        past = st.values;
      }
      if (!K.valid(v)) return none(c, 'no power reading', 'Check CPU package or selected GPU availability');
      const left = add(h('div', 'left'), h('div', 'kicker', 'POWER'));
      const label = h('div', 'sub', source.replace(/^GPU (NVIDIA |AMD )?(GeForce )?/, 'GPU '));
      label.title = source;
      add(left, add(h('div', 'big'), h('span', null, Math.round(v)), h('span', 'unit', ' W')), label);
      add(c, left, add(h('div', 'chart'), spark(past.slice(-90), 'power', 50, true)));
    },
  });

  W.define({
    id: 'fans', name: 'Fans', category: 'system', icon: 'fa-solid fa-fan',
    desc: 'Fastest reported fan or a selected hwmon fan, and GPU fan.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [{ key: 'graph', label: 'Show history', type: 'bool', default: true },
      { key: 'sensor', label: 'Fan ID (blank for fastest)', type: 'text', default: '', placeholder: 'nct6798/fan2' }],
    render(c, { s, props: p }) {
      c.classList.add('w-stat');
      const sensor = (p.sensor || '').trim();
      if (sensor) {
        const matches = (s.fans || []).filter((f) => f.id === sensor);
        if (matches.length !== 1) return none(c, matches.length ? 'ambiguous fan ID' : 'fan unavailable', sensor);
        s = { ...s, fanRpm: matches[0].rpm, fanChip: sensor };
      }
      add(c, head('FANS', s.fanChip || ''));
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
    id: 'battery', name: 'Battery', category: 'system', icon: 'fa-solid fa-battery-three-quarters',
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
  const metricLabel = (p, m, s) => {
    const source = K.measure(METRICS[p.metric] ? p.metric : 'cpu', s).source;
    return (p.label || (source === m.label ? m.short : m.unit === 'W' ? source : `${m.short} · ${source}`)).toUpperCase();
  };
  const LABEL_PROP = { key: 'label', label: 'Label (empty = automatic)', type: 'text', default: '' };

  W.define({
    id: 'gauge', name: 'Gauge', category: 'system', icon: 'fa-solid fa-circle-notch',
    desc: 'Any reading as a ring gauge with warning colours.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [METRIC_PROP, LABEL_PROP, { key: 'max', label: 'Full scale (auto when 0)', type: 'number', default: 0, min: 0, max: 100000 }],
    render(c, { s, props: p }) {
      c.classList.add('w-gauge');
      const m = METRICS[p.metric] || METRICS.cpu;
      const v = m.get(s);
      add(c, head(metricLabel(p, m, s), p.max > 0 ? `0–${p.max} ${m.unit}` : ''));
      if (!(v >= 0)) return none(c, 'no reading');
      const max = p.max > 0 ? p.max : m.max || Math.max(1, ...history(`m:${p.metric}`).filter((x) => x >= 0)) * 1.2;
      add(c, ring(v / max, K.metricValueText(m, v), m.unit, { warnAt: m.warn, hotAt: m.hot }));
    },
  });

  W.define({
    id: 'graph', name: 'Graph', category: 'system', icon: 'fa-solid fa-chart-line',
    desc: 'Any reading over the last minutes, large.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [METRIC_PROP, LABEL_PROP,
      { key: 'span', label: 'Time span', type: 'select', default: '60', options: [['30', '30 s'], ['60', '1 min'], ['120', '2 min']] }],
    render(c, { s, props: p }) {
      c.classList.add('w-graph');
      const m = METRICS[p.metric] || METRICS.cpu;
      const v = m.get(s);
      add(c, add(h('div', 'head'), h('span', 'kicker', metricLabel(p, m, s)),
        h('span', 'now', `${K.metricValueText(m, v)} ${m.unit}`)));
      add(c, add(h('div', 'chart'), spark(history(`m:${p.metric}`).slice(-Number(p.span || 60)), 'cpu', m.max || 1, true)));
    },
  });

  W.define({
    id: 'stat', name: 'Big number', category: 'system', icon: 'fa-solid fa-hashtag',
    desc: 'Any reading as one large figure.',
    size: { min: [2, 1], def: [3, 2], max: [8, 6] },
    props: [METRIC_PROP, LABEL_PROP, { key: 'graph', label: 'History line behind the number', type: 'bool', default: true }],
    render(c, { s, props: p }) {
      c.classList.add('w-bignum');
      const m = METRICS[p.metric] || METRICS.cpu;
      const v = m.get(s);
      // The last minute, faint, under the figure: the tile is never bare.
      const past = p.graph ? history(`m:${p.metric}`).slice(-60) : [];
      if (past.length > 2) add(c, add(h('div', 'bn-back'), spark(past, 'cpu', m.max || 1, true)));
      add(c, h('div', 'kicker', metricLabel(p, m, s)));
      add(c, add(h('div', 'n'), h('span', null, K.metricValueText(m, v)), h('span', 'unit', m.unit)));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
