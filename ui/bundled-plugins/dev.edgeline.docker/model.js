// Docker Monitor: pure helpers (formatting, filtering, summaries, sample data).
// SPDX-License-Identifier: GPL-3.0-or-later
// Loaded by the tile before main.js, and by ui/test/docker.test.js.
(function (root) {
  'use strict';

  const bytes = (n, digits = 1) => {
    if (!(n >= 0)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let v = n;
    while (v >= 1000 && i < u.length - 1) { v /= 1000; i += 1; }
    return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(digits)} ${u[i]}`;
  };
  const rate = (n) => (n >= 1 ? `${bytes(n)}/s` : '0 B/s');
  const pct = (n) => (n >= 10 || n === 0 ? `${Math.round(n)}%` : `${n.toFixed(1)}%`);
  const ago = (ms, now = Date.now()) => {
    const s = Math.max(0, (now - ms) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
  };
  const uptime = (ms, now = Date.now()) => {
    if (!ms) return '';
    const s = Math.max(0, (now - ms) / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Counts for the overview.
  function counts(st) {
    const c = { running: 0, stopped: 0, paused: 0, unhealthy: 0, restarting: 0, total: 0 };
    for (const x of (st && st.containers) || []) {
      c.total += 1;
      if (x.state === 'running') c.running += 1;
      else if (x.state === 'paused') c.paused += 1;
      else if (x.state === 'restarting') c.restarting += 1;
      else c.stopped += 1;
      if (x.health === 'unhealthy') c.unhealthy += 1;
    }
    return c;
  }

  function totals(st) {
    const run = ((st && st.containers) || []).filter((c) => c.state === 'running');
    return { cpu: run.reduce((a, c) => a + (c.cpu || 0), 0), mem: run.reduce((a, c) => a + (c.mem || 0), 0),
      rx: run.reduce((a, c) => a + (c.rxRate || 0), 0), tx: run.reduce((a, c) => a + (c.txRate || 0), 0) };
  }

  const STATE_ORDER = { running: 0, restarting: 1, paused: 2, created: 3, exited: 4, dead: 5 };
  function filterContainers(list, { filter = 'all', sort = 'cpu', showStopped = true, query = '' } = {}) {
    const q = String(query || '').toLowerCase();
    let out = (list || []).filter((c) => {
      if (!showStopped && filter === 'all' && c.state !== 'running' && c.state !== 'paused' && c.state !== 'restarting') return false;
      if (filter === 'running' && c.state !== 'running') return false;
      if (filter === 'stopped' && (c.state === 'running' || c.state === 'paused')) return false;
      if (filter === 'unhealthy' && c.health !== 'unhealthy' && !(c.state === 'exited' && c.exitCode && c.exitCode !== 143 && c.exitCode !== 130)) return false;
      if (q && !`${c.name} ${c.image} ${c.project}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const by = {
      cpu: (a, b) => b.cpu - a.cpu || b.mem - a.mem,
      mem: (a, b) => b.mem - a.mem || b.cpu - a.cpu,
      name: (a, b) => a.name.localeCompare(b.name),
    }[sort] || ((a, b) => 0);
    out = out.sort((a, b) => (STATE_ORDER[a.state] ?? 9) - (STATE_ORDER[b.state] ?? 9) || by(a, b));
    return out;
  }

  const SEV = { high: 0, medium: 1, low: 2, info: 3 };
  // A 0..100 score: 100 is no findings on running containers.
  function security(st) {
    const running = new Set(((st && st.containers) || []).filter((c) => c.state === 'running').map((c) => c.id));
    const all = ((st && st.findings) || []).slice().sort((a, b) => (running.has(b.id) - running.has(a.id)) || SEV[a.sev] - SEV[b.sev] || a.name.localeCompare(b.name));
    const live = all.filter((f) => running.has(f.id));
    const by = { high: 0, medium: 0, low: 0, info: 0 };
    for (const f of live) by[f.sev] += 1;
    const score = Math.max(0, Math.round(100 - by.high * 18 - by.medium * 7 - by.low * 2 - by.info * 0.5));
    return { findings: all, live, by, score, running: running.size };
  }

  // Lines matching the log filter and the search, newest last.
  function filterLogs(lines, { level = 'all', query = '' } = {}) {
    const q = String(query || '').toLowerCase();
    return (lines || []).filter((l) => (level === 'all' || (level === 'error' ? l.level === 'error' : l.level !== 'info'))
      && (!q || l.text.toLowerCase().includes(q) || (l.source || '').toLowerCase().includes(q)));
  }

  // A stable hex id for a sample name.
  function hexOf(name, len) {
    let h = 2166136261, out = '';
    while (out.length < len) {
      for (const ch of `${name}${out.length}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      out += h.toString(16).padStart(8, '0');
    }
    return out.slice(0, len);
  }

  // Sample host for the editor's preview and the "Sample data" option.
  function demo(now = Date.now()) {
    const C = (name, image, state, cpu, memMb, extra = {}) => ({
      id: hexOf(name, 64), short: hexOf(name, 12), name, image, state,
      status: state === 'running' ? `Up ${extra.up || '3 hours'}` : `Exited (${extra.exitCode ?? 0}) 2 hours ago`, created: now - 86400000 * 3,
      health: extra.health || '', project: extra.project || '', service: extra.service || name, workdir: '',
      ports: extra.ports || [], networks: extra.networks || ['bridge'], mounts: [],
      cpu, mem: memMb * 1048576, memLimit: extra.limit ? extra.limit * 1048576 : 0, memPct: extra.limit ? (memMb / extra.limit) * 100 : memMb / 327.68,
      rxRate: cpu * 2100, txRate: cpu * 900, readRate: extra.read || 0, writeRate: extra.write || 0, pids: Math.round(cpu) + 4,
      restarts: extra.restarts || 0, startedAt: state === 'running' ? now - (extra.upMs || 3 * 3600000) : 0, exitCode: extra.exitCode || 0,
      cpuLimit: extra.cpus || 0, restartPolicy: extra.policy || 'unless-stopped',
      spark: Array.from({ length: 30 }, (_, i) => Math.max(0, cpu * (0.6 + 0.5 * Math.sin(i / 3 + name.length)))),
    });
    const containers = [
      C('shop-api', 'acme/shop-api:2.4.1', 'running', 23.4, 412, { project: 'shop', service: 'api', limit: 1024, cpus: 2, health: 'healthy', ports: [{ ip: '0.0.0.0', pub: 8080, priv: 8080, type: 'tcp' }], networks: ['shop_default'] }),
      C('shop-web', 'nginx:1.27-alpine', 'running', 1.8, 28, { project: 'shop', service: 'web', health: 'healthy', ports: [{ ip: '0.0.0.0', pub: 443, priv: 443, type: 'tcp' }], networks: ['shop_default'] }),
      C('shop-db', 'postgres:17', 'running', 6.2, 690, { project: 'shop', service: 'db', limit: 2048, health: 'healthy', write: 180000, networks: ['shop_default'] }),
      C('shop-worker', 'acme/shop-api:2.4.1', 'running', 41.7, 960, { project: 'shop', service: 'worker', limit: 1024, health: 'unhealthy', restarts: 4, networks: ['shop_default'] }),
      C('shop-cache', 'valkey/valkey:8', 'running', 0.9, 64, { project: 'shop', service: 'cache', limit: 256, networks: ['shop_default'] }),
      C('grafana', 'grafana/grafana:12.1', 'running', 2.6, 188, { project: 'monitoring', service: 'grafana', ports: [{ ip: '127.0.0.1', pub: 3000, priv: 3000, type: 'tcp' }], networks: ['monitoring'] }),
      C('prometheus', 'prom/prometheus:v3.4', 'running', 4.9, 356, { project: 'monitoring', service: 'prometheus', write: 52000, networks: ['monitoring'] }),
      C('node-exporter', 'prom/node-exporter:v1.9', 'paused', 0, 12, { project: 'monitoring', service: 'node-exporter', networks: ['monitoring'] }),
      C('ollama', 'ollama/ollama:0.12', 'running', 12.4, 3820, { upMs: 26 * 3600000, ports: [{ ip: '0.0.0.0', pub: 11434, priv: 11434, type: 'tcp' }] }),
      C('backup-job', 'restic/restic:0.18', 'exited', 0, 0, { exitCode: 1 }),
      C('mailpit', 'axllent/mailpit:v1.27', 'exited', 0, 0, { exitCode: 0 }),
    ];
    const projects = [];
    for (const p of ['shop', 'monitoring']) {
      const cs = containers.filter((c) => c.project === p);
      const running = cs.filter((c) => c.state === 'running').length;
      projects.push({ name: p, workdir: `~/src/${p}`, services: cs.map((c) => ({ id: c.id, name: c.service, container: c.name, state: c.state, status: c.status, health: c.health, cpu: c.cpu, mem: c.mem })),
        running, total: cs.length, cpu: cs.reduce((a, c) => a + c.cpu, 0), mem: cs.reduce((a, c) => a + c.mem, 0), unhealthy: cs.filter((c) => c.health === 'unhealthy').length,
        state: running === cs.length ? 'running' : running ? 'partial' : 'stopped' });
    }
    const history = Array.from({ length: 360 }, (_, i) => {
      const t = now - (359 - i) * 10000;
      const wave = Math.sin(i / 25) * 0.5 + Math.sin(i / 7) * 0.2 + (i > 300 ? 0.6 : 0);
      return { t, cpu: Math.max(2, 70 + 35 * wave), mem: (6.1 + 0.4 * Math.sin(i / 60)) * 1e9, rx: 60000 + 30000 * Math.abs(Math.sin(i / 9)), tx: 25000 + 10000 * Math.abs(Math.cos(i / 11)),
        hostCpu: Math.max(4, 18 + 9 * wave), hostMem: (14.2 + 0.5 * Math.sin(i / 60)) * 1e9, running: 8 };
    });
    const images = [
      ['ollama/ollama:0.12', 3.42e9, 1], ['postgres:17', 4.53e8, 1], ['grafana/grafana:12.1', 7.1e8, 1], ['acme/shop-api:2.4.1', 3.9e8, 2],
      ['prom/prometheus:v3.4', 3.1e8, 1], ['acme/shop-api:2.3.0', 3.85e8, 0], ['node:22-bookworm', 1.12e9, 0], ['', 6.4e8, 0], ['', 2.1e8, 0],
      ['nginx:1.27-alpine', 4.8e7, 1], ['valkey/valkey:8', 1.2e8, 1], ['restic/restic:0.18', 4.4e7, 1],
    ].map(([tag, size, used], i) => ({ id: `sha256:${String(i).padStart(2, '0')}${'b'.repeat(62)}`, short: `${String(i).padStart(2, '0')}bbbbbbbbbb`, tags: tag ? [tag] : [], size, created: now - i * 6 * 86400000, dangling: !tag, containers: used }));
    const volumes = [['shop_pgdata', 2.8e9, ['shop-db'], 'shop'], ['ollama_models', 1.86e10, ['ollama'], ''], ['monitoring_prom', 1.4e9, ['prometheus'], 'monitoring'],
      ['monitoring_grafana', 4.2e7, ['grafana'], 'monitoring'], ['a3f9c2e1d07b', 3.1e8, [], ''], ['old_pgdata', 9.6e8, [], '']]
      .map(([name, size, users, project]) => ({ name, driver: 'local', created: now - 86400000 * 20, size, users, project }));
    const networks = [
      { id: 'n1', name: 'shop_default', driver: 'bridge', scope: 'local', internal: false, subnet: '172.20.0.0/16', containers: ['shop-api', 'shop-web', 'shop-db', 'shop-worker', 'shop-cache'], builtin: false },
      { id: 'n2', name: 'monitoring', driver: 'bridge', scope: 'local', internal: false, subnet: '172.21.0.0/16', containers: ['grafana', 'prometheus', 'node-exporter'], builtin: false },
      { id: 'n3', name: 'bridge', driver: 'bridge', scope: 'local', internal: false, subnet: '172.17.0.0/16', containers: ['ollama'], builtin: true },
      { id: 'n4', name: 'host', driver: 'host', scope: 'local', internal: false, subnet: '', containers: [], builtin: true },
    ];
    const F = (c, sev, code, text) => ({ id: containers.find((x) => x.name === c).id, name: c, sev, code, text });
    const findings = [
      F('shop-worker', 'high', 'unhealthy', 'is failing its health check'), F('shop-worker', 'medium', 'restarts', 'has restarted 4 times'),
      F('prometheus', 'medium', 'root', 'runs as root inside the container'), F('ollama', 'low', 'exposed', 'publishes 11434/tcp on all interfaces (port 11434)'),
      F('ollama', 'low', 'no-mem-limit', 'has no memory limit'), F('shop-web', 'low', 'exposed', 'publishes 443/tcp on all interfaces (port 443)'),
      F('grafana', 'info', 'no-health', 'has no health check'), F('ollama', 'info', 'no-health', 'has no health check'),
    ];
    const ev = (m, name, action, text, sev) => ({ t: now - m * 60000, type: 'container', action, name, text, sev });
    return {
      available: true, error: '', demo: true, socket: '/var/run/docker.sock',
      daemon: { version: '29.1.0', api: '1.52', os: 'Ubuntu 26.04 LTS', kernel: '7.0.0', driver: 'overlayfs', cpus: 16, memTotal: 6.4e10, cgroup: '2', warnings: [] },
      host: { cpu: 22, memTotal: 6.4e10, memUsed: 1.46e10, load: 2.3, ncpu: 16 },
      containers, projects, images, volumes, networks, findings, history,
      df: { totals: { images: 7.83e9, imagesReclaim: 2.35e9, containers: 4.1e8, volumes: 2.41e10, volumesReclaim: 1.27e9, cache: 2.2e9 } },
      events: [ev(1, 'shop-worker', 'health_status: unhealthy', 'health: unhealthy', 'high'), ev(4, 'shop-worker', 'restart', 'restart', 'medium'),
        ev(9, 'backup-job', 'die', 'exited with code 1', 'high'), ev(26, 'node-exporter', 'pause', 'pause', 'info'), ev(48, 'shop-api', 'start', 'start', 'info'),
        ev(49, 'shop-api', 'die', 'stopped', 'info'), ev(95, 'ollama', 'start', 'start', 'info')],
      alerts: [{ t: now - 60000, sev: 'high', title: 'shop-worker is unhealthy', text: 'its health check is failing' },
        { t: now - 9 * 60000, sev: 'high', title: 'backup-job crashed', text: 'exited with code 1' },
        { t: now - 32 * 60000, sev: 'medium', title: 'shop-worker: memory near its limit', text: '94% of 1024 MiB' }],
      updatedAt: now,
    };
  }

  function demoLogs(name, now = Date.now()) {
    const L = [
      ['info', 'GET /api/orders 200 12ms'], ['info', 'GET /api/cart 200 4ms'], ['warn', 'slow query: SELECT * FROM orders WHERE … took 812ms'],
      ['info', 'POST /api/checkout 201 88ms'], ['error', 'ERROR payment gateway: connection refused (retrying in 2s)'], ['warn', 'retrying payment gateway (attempt 2/5)'],
      ['info', 'payment gateway reconnected'], ['info', 'GET /healthz 200 1ms'], ['error', 'Traceback (most recent call last): worker.py line 214 in process_job'],
      ['error', 'TimeoutError: job 8812 exceeded 30s'], ['info', 'job 8813 done in 1.2s'], ['info', 'GET /api/products?page=2 200 9ms'],
    ];
    return { lines: Array.from({ length: 48 }, (_, i) => { const [level, text] = L[i % L.length]; return { t: now - (48 - i) * 7000, stream: level === 'error' ? 'err' : 'out', level, text: `[${name}] ${text}`, source: '' }; }), at: now };
  }

  root.DockerModel = { bytes, rate, pct, ago, uptime, esc, counts, totals, filterContainers, security, filterLogs, demo, demoLogs };
})(typeof window !== 'undefined' ? window : globalThis);
