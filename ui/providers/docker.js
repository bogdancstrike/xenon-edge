// Xenon-Edge: Docker, for the Docker Monitor plugin.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Speaks the Docker Engine API over the daemon's Unix socket (DOCKER_HOST,
// else /var/run/docker.sock, else the rootless socket). Nothing is run
// through a shell. It polls only while a tile follows the "docker" topic:
// containers and their stats every few seconds, images, volumes and
// networks less often, disk usage rarely; daemon events stream in.
//
// State (topic "docker"): daemon, host, containers (with live stats),
// compose projects, images, volumes, networks, events, alerts, findings
// (health and security) and an hour of history. Actions: docker.<verb>.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { EventEmitter } = require('events');

const FAST_MS = 3000;           // containers + stats
const MEDIUM_MS = 30000;        // images, volumes, networks, inspect
const SLOW_MS = 120000;         // system/df (sizes; heavy)
const HISTORY_STEP_MS = 10000;  // one history point per 10 s
const HISTORY_POINTS = 360;     // an hour
const EVENTS_KEPT = 80;
const LOG_LINES_MAX = 2000;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
const IMAGE_REF = /^[a-zA-Z0-9][a-zA-Z0-9._\-/:@]{0,254}$/;

function socketPath(env = process.env) {
  const host = env.DOCKER_HOST || '';
  if (host.startsWith('unix://')) return host.slice(7);
  if (host) return null;        // tcp:// and ssh:// are not supported here
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
  for (const p of ['/var/run/docker.sock', path.join(env.XDG_RUNTIME_DIR || `/run/user/${uid}`, 'docker.sock')]) {
    try { if (fs.statSync(p).isSocket()) return p; } catch { /* next */ }
  }
  return '/var/run/docker.sock';
}

// Docker's log stream for containers without a TTY: frames of
// [stream, 0, 0, 0, size(4, big-endian)] + payload. With a TTY it is plain.
function demux(buf) {
  const out = [];
  if (buf.length >= 8 && buf[0] <= 2 && buf[1] === 0 && buf[2] === 0 && buf[3] === 0) {
    let i = 0;
    while (i + 8 <= buf.length) {
      const stream = buf[i] === 2 ? 'err' : 'out';
      const size = buf.readUInt32BE(i + 4);
      const chunk = buf.slice(i + 8, i + 8 + size).toString('utf8');
      for (const line of chunk.split('\n')) if (line) out.push({ stream, line });
      i += 8 + size;
    }
    return out;
  }
  for (const line of buf.toString('utf8').split('\n')) if (line) out.push({ stream: 'out', line });
  return out;
}

// "2026-12-11T10:00:00.123456789Z message" -> { t, text }.
function splitTimestamp(line) {
  const m = line.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)\s([\s\S]*)$/);
  return m ? { t: Date.parse(m[1]), text: m[2] } : { t: 0, text: line };
}

const LEVEL = [
  ['error', /\b(error|err|fatal|panic|exception|traceback|critical|crit|failed|failure|segfault|oom)\b/i],
  ['warn', /\b(warn|warning|deprecated|timeout|timed out|retry(ing)?|refused)\b/i],
];
function levelOf(text, stream) {
  for (const [lv, re] of LEVEL) if (re.test(text)) return lv;
  return stream === 'err' ? 'warn' : 'info';
}

// One container's CPU %, from two samples of its cumulative counters.
function cpuPercent(prev, cur) {
  if (!prev || !cur) return 0;
  const dc = cur.cpu - prev.cpu;
  const ds = cur.system - prev.system;
  if (dc <= 0 || ds <= 0) return 0;
  return (dc / ds) * (cur.ncpu || 1) * 100;
}

function memUsed(m) {
  if (!m || !m.usage) return 0;
  const s = m.stats || {};
  // cgroup v2 reports inactive_file, v1 total_inactive_file.
  const cache = s.inactive_file ?? s.total_inactive_file ?? 0;
  return Math.max(0, m.usage - cache);
}

function sum(o, k) { return Object.values(o || {}).reduce((a, x) => a + (Number(x[k]) || 0), 0); }

function blkio(b) {
  let r = 0, w = 0;
  for (const e of (b && b.io_service_bytes_recursive) || []) {
    const op = String(e.op || '').toLowerCase();
    if (op === 'read') r += e.value; else if (op === 'write') w += e.value;
  }
  return { r, w };
}

// Health and security checks over one container's inspect data.
function findingsFor(c, ins) {
  const out = [];
  if (!ins) return out;
  const hc = ins.HostConfig || {};
  const cfg = ins.Config || {};
  const add = (sev, code, text) => out.push({ id: c.id, name: c.name, sev, code, text });
  if (hc.Privileged) add('high', 'privileged', 'runs privileged (full access to the host)');
  const user = String(cfg.User || '');
  if (!user || user === 'root' || user === '0' || user.startsWith('0:') || user.startsWith('root:')) add('medium', 'root', 'runs as root inside the container');
  for (const m of ins.Mounts || []) {
    if (/docker\.sock$/.test(m.Source || '')) add('high', 'docker-sock', 'has the Docker socket mounted (can control the host)');
  }
  if (hc.NetworkMode === 'host') add('medium', 'host-net', 'uses the host network');
  if (hc.PidMode === 'host') add('high', 'host-pid', 'shares the host PID namespace');
  for (const cap of hc.CapAdd || []) {
    if (/SYS_ADMIN|NET_ADMIN|ALL|SYS_PTRACE|SYS_MODULE/.test(cap)) add('medium', 'cap', `adds capability ${cap}`);
  }
  for (const [port, binds] of Object.entries(hc.PortBindings || {})) {
    for (const b of binds || []) {
      const ip = b.HostIp || '';
      if (!ip || ip === '0.0.0.0' || ip === '::') add('low', 'exposed', `publishes ${port} on all interfaces (port ${b.HostPort || '?'})`);
    }
  }
  if (!hc.Memory) add('low', 'no-mem-limit', 'has no memory limit');
  if (!hc.NanoCpus && !hc.CpuQuota) add('low', 'no-cpu-limit', 'has no CPU limit');
  if (!cfg.Healthcheck || (cfg.Healthcheck.Test || [])[0] === 'NONE') add('info', 'no-health', 'has no health check');
  if (ins.State && ins.State.Running && ins.State.Health && ins.State.Health.Status === 'unhealthy') add('high', 'unhealthy', 'is failing its health check');
  if ((ins.RestartCount || 0) >= 3) add('medium', 'restarts', `has restarted ${ins.RestartCount} times`);
  if (ins.State && ins.State.OOMKilled) add('high', 'oom', 'was killed for running out of memory');
  return out;
}

class DockerProvider extends EventEmitter {
  constructor({ log, socket, now, request, readProc, notify } = {}) {
    super();
    this.log = log || (() => {});
    this.sock = socket === undefined ? socketPath() : socket;
    this.now = now || Date.now;
    this.req = request || ((opts) => this.httpRequest(opts));
    this.readProc = readProc || ((p) => fs.readFileSync(p, 'utf8'));
    this.notify = notify || (() => {});
    this.timers = [];
    this.running = false;
    this.prev = new Map();        // id -> { cpu, system, ncpu, rx, tx, r, w, at }
    this.inspect = new Map();     // id -> inspect JSON
    this.inspectAt = 0;
    this.hostPrev = null;
    this.eventsReq = null;
    this.history = [];            // { t, cpu, mem, rx, tx, hostCpu, hostMem, running }
    this.perHistory = new Map();  // id -> [{ t, cpu, mem }]
    this.lastHistory = 0;
    this.alerted = new Map();     // key -> time, so one alert is not repeated
    this.killedAt = new Map();    // container name -> time of its last kill event
    this.thresholds = { cpu: 90, mem: 90, notify: true };
    this.wantedAt = 0;            // last time a tile asked; polling stops 90 s after
    this.st = { available: false, error: '', socket: this.sock || '', daemon: null, host: null, containers: [], projects: [],
      images: [], volumes: [], networks: [], df: null, events: [], alerts: [], findings: [], history: [], updatedAt: 0 };
  }

  snapshot() { return JSON.parse(JSON.stringify({ ...this.st, history: this.history.slice(-HISTORY_POINTS) })); }
  emitState() { this.emit('state', this.snapshot()); }

  // ------------------------------------------------------------- transport

  httpRequest({ method = 'GET', path: p, body, timeout = 8000, raw = false }) {
    return new Promise((resolve, reject) => {
      if (!this.sock) { reject(new Error('DOCKER_HOST is not a unix:// socket')); return; }
      const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
      const r = http.request({ socketPath: this.sock, path: p, method, timeout,
        headers: { Host: 'docker', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (res.statusCode >= 400) {
            let msg = buf.toString('utf8');
            try { msg = JSON.parse(msg).message || msg; } catch { /* text */ }
            reject(new Error(msg.trim() || `Docker answered ${res.statusCode}`));
            return;
          }
          if (raw) { resolve(buf); return; }
          if (!buf.length) { resolve(null); return; }
          try { resolve(JSON.parse(buf.toString('utf8'))); } catch { resolve(buf.toString('utf8')); }
        });
      });
      r.on('timeout', () => r.destroy(new Error('Docker did not answer in time')));
      r.on('error', (e) => reject(e.code === 'EACCES'
        ? new Error(`no permission for ${this.sock}: add yourself to the docker group (sudo usermod -aG docker $USER) and log in again`)
        : e.code === 'ENOENT' || e.code === 'ECONNREFUSED' ? new Error('the Docker daemon is not running') : e));
      if (data) r.write(data);
      r.end();
    });
  }

  get(p, opts = {}) { return this.req({ path: p, ...opts }); }
  post(p, body, opts = {}) { return this.req({ method: 'POST', path: p, body, ...opts }); }

  // ---------------------------------------------------------------- polling

  start() {
    this.wantedAt = this.now();
    if (this.running) return;
    this.running = true;
    const every = (ms, fn) => { fn(); this.timers.push(setInterval(fn, ms)); };
    every(FAST_MS, () => this.pollFast().catch(() => {}));
    every(MEDIUM_MS, () => this.pollMedium().catch(() => {}));
    every(SLOW_MS, () => this.pollSlow().catch(() => {}));
    this.followEvents();
  }

  stop() {
    this.running = false;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    if (this.eventsReq) { try { this.eventsReq.destroy(); } catch { /* gone */ } }
    this.eventsReq = null;
  }

  setError(err) {
    const msg = String((err && err.message) || err || '');
    if (this.st.available || this.st.error !== msg) {
      this.st.available = false;
      this.st.error = msg;
      this.emitState();
    }
  }

  readHost() {
    try {
      const cpu = this.readProc('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
      const idle = cpu[3] + (cpu[4] || 0);
      const total = cpu.reduce((a, b) => a + b, 0);
      let pct = 0;
      if (this.hostPrev) {
        const dt = total - this.hostPrev.total;
        pct = dt > 0 ? (1 - (idle - this.hostPrev.idle) / dt) * 100 : 0;
      }
      this.hostPrev = { idle, total };
      const mem = Object.fromEntries(this.readProc('/proc/meminfo').split('\n').map((l) => l.split(':')).filter((x) => x[1])
        .map(([k, v]) => [k.trim(), Number(v.trim().split(' ')[0]) * 1024]));
      return { cpu: Math.max(0, Math.min(100, pct)), memTotal: mem.MemTotal || 0, memUsed: (mem.MemTotal || 0) - (mem.MemAvailable || 0),
        load: Number(this.readProc('/proc/loadavg').split(' ')[0]) || 0, ncpu: os.cpus().length };
    } catch { return null; }
  }

  async pollFast() {
    // Tiles say they are still there every 20 s; nobody watching, no polling.
    if (this.running && this.now() - this.wantedAt > 90000) { this.stop(); return; }
    let list;
    try {
      list = await this.get('/containers/json?all=1&size=0');
      if (!this.st.daemon) await this.readDaemon();
    } catch (err) { this.setError(err); return; }
    const now = this.now();
    const running = list.filter((c) => c.State === 'running');
    const stats = await Promise.all(running.map((c) => this.get(`/containers/${c.Id}/stats?stream=false&one-shot=true`, { timeout: 4000 }).catch(() => null)));
    const byId = new Map(running.map((c, i) => [c.Id, stats[i]]));
    const containers = list.map((c) => this.shapeContainer(c, byId.get(c.Id), now));
    // Forget samples of containers that are gone.
    const ids = new Set(list.map((c) => c.Id));
    for (const k of [...this.prev.keys()]) if (!ids.has(k)) this.prev.delete(k);
    for (const k of [...this.perHistory.keys()]) if (!ids.has(k)) this.perHistory.delete(k);
    this.st.containers = containers;
    this.st.host = this.readHost();
    this.st.available = true;
    this.st.error = '';
    this.st.updatedAt = now;
    if (now - this.inspectAt > MEDIUM_MS || containers.some((c) => !this.inspect.has(c.id))) await this.refreshInspect(containers);
    for (const c of containers) {
      const ins = this.inspect.get(c.id);
      if (!ins) continue;
      const hc = ins.HostConfig || {};
      c.restarts = ins.RestartCount || 0;
      c.startedAt = Date.parse((ins.State && ins.State.StartedAt) || '') || 0;
      c.finishedAt = Date.parse((ins.State && ins.State.FinishedAt) || '') || 0;
      c.exitCode = ins.State ? ins.State.ExitCode : 0;
      c.memLimit = c.memLimit || hc.Memory || 0;
      c.cpuLimit = hc.NanoCpus ? hc.NanoCpus / 1e9 : (hc.CpuQuota && hc.CpuPeriod ? hc.CpuQuota / hc.CpuPeriod : 0);
      c.restartPolicy = (hc.RestartPolicy && hc.RestartPolicy.Name) || '';
    }
    this.st.projects = this.projects(containers);
    this.st.findings = containers.flatMap((c) => findingsFor(c, this.inspect.get(c.id)));
    this.record(now, containers);
    this.checkThresholds(containers);
    this.emitState();
  }

  async readDaemon() {
    const [v, info] = await Promise.all([this.get('/version'), this.get('/info')]);
    this.st.daemon = { version: v.Version, api: v.ApiVersion, os: info.OperatingSystem, kernel: info.KernelVersion, driver: info.Driver,
      cpus: info.NCPU, memTotal: info.MemTotal, rootless: (info.SecurityOptions || []).some((s) => /rootless/.test(s)),
      cgroup: info.CgroupVersion, warnings: (info.Warnings || []).slice(0, 5) };
  }

  shapeContainer(c, s, now) {
    const name = ((c.Names && c.Names[0]) || c.Id.slice(0, 12)).replace(/^\//, '');
    const labels = c.Labels || {};
    const health = /\((healthy|unhealthy|health: starting)\)/.exec(c.Status || '');
    const out = {
      id: c.Id, short: c.Id.slice(0, 12), name, image: c.Image, state: c.State, status: c.Status, created: c.Created * 1000,
      health: health ? health[1].replace('health: ', '') : '',
      project: labels['com.docker.compose.project'] || '', service: labels['com.docker.compose.service'] || '',
      workdir: labels['com.docker.compose.project.working_dir'] || '',
      ports: (c.Ports || []).filter((p) => p.PublicPort).map((p) => ({ ip: p.IP || '', pub: p.PublicPort, priv: p.PrivatePort, type: p.Type })),
      networks: Object.keys((c.NetworkSettings && c.NetworkSettings.Networks) || {}),
      mounts: (c.Mounts || []).map((m) => ({ type: m.Type, name: m.Name || '', source: m.Source || '', dest: m.Destination })),
      cpuReady: false, cpu: 0, mem: 0, memLimit: 0, memPct: 0, rxRate: 0, txRate: 0, readRate: 0, writeRate: 0, rx: 0, tx: 0, pids: 0,
      restarts: 0, startedAt: 0, exitCode: 0, cpuLimit: 0, restartPolicy: '',
    };
    if (s && s.cpu_stats && s.cpu_stats.cpu_usage) {
      const cur = { cpu: s.cpu_stats.cpu_usage.total_usage, system: s.cpu_stats.system_cpu_usage || 0,
        ncpu: s.cpu_stats.online_cpus || (s.cpu_stats.cpu_usage.percpu_usage || []).length || 1,
        rx: sum(s.networks, 'rx_bytes'), tx: sum(s.networks, 'tx_bytes'), ...blkio(s.blkio_stats), at: now };
      const prev = this.prev.get(c.Id);
      out.cpuReady = !!prev && cur.system > prev.system && cur.cpu >= prev.cpu;
      out.cpu = Math.round(cpuPercent(prev, cur) * 10) / 10;
      out.mem = memUsed(s.memory_stats);
      // A container without a limit reports the host's memory as its limit.
      const limit = (s.memory_stats && s.memory_stats.limit) || 0;
      const total = (this.st.daemon && this.st.daemon.memTotal) || 0;
      out.memLimit = limit && total && limit < total ? limit : 0;
      out.memPct = (out.memLimit || total) ? (out.mem / (out.memLimit || total)) * 100 : 0;
      out.rx = cur.rx;
      out.tx = cur.tx;
      out.pids = (s.pids_stats && s.pids_stats.current) || 0;
      if (prev) {
        const dt = Math.max(0.5, (now - prev.at) / 1000);
        out.rxRate = Math.max(0, (cur.rx - prev.rx) / dt);
        out.txRate = Math.max(0, (cur.tx - prev.tx) / dt);
        out.readRate = Math.max(0, (cur.r - prev.r) / dt);
        out.writeRate = Math.max(0, (cur.w - prev.w) / dt);
      }
      this.prev.set(c.Id, cur);
    }
    const h = this.perHistory.get(c.Id);
    out.spark = h ? h.slice(-30).map((p) => p.cpu) : [];
    return out;
  }

  projects(containers) {
    const map = new Map();
    for (const c of containers) {
      if (!c.project) continue;
      if (!map.has(c.project)) map.set(c.project, { name: c.project, workdir: c.workdir, services: [], running: 0, total: 0, cpu: 0, mem: 0, unhealthy: 0 });
      const p = map.get(c.project);
      p.services.push({ id: c.id, name: c.service || c.name, container: c.name, state: c.state, status: c.status, health: c.health, cpu: c.cpu, mem: c.mem });
      p.total += 1;
      if (c.state === 'running') p.running += 1;
      if (c.health === 'unhealthy') p.unhealthy += 1;
      p.cpu += c.cpu;
      p.mem += c.mem;
    }
    return [...map.values()].map((p) => ({ ...p, state: p.running === p.total ? 'running' : p.running ? 'partial' : 'stopped' }))
      .sort((a, b) => b.running - a.running || a.name.localeCompare(b.name));
  }

  record(now, containers) {
    if (now - this.lastHistory < HISTORY_STEP_MS) return;
    this.lastHistory = now;
    const run = containers.filter((c) => c.state === 'running');
    const host = this.st.host || {};
    this.history.push({ t: now, cpu: Math.round(run.reduce((a, c) => a + c.cpu, 0) * 10) / 10, mem: run.reduce((a, c) => a + c.mem, 0),
      rx: run.reduce((a, c) => a + c.rxRate, 0), tx: run.reduce((a, c) => a + c.txRate, 0),
      hostCpu: Math.round((host.cpu || 0) * 10) / 10, hostMem: host.memUsed || 0, running: run.length });
    if (this.history.length > HISTORY_POINTS) this.history.splice(0, this.history.length - HISTORY_POINTS);
    for (const c of run) {
      if (!this.perHistory.has(c.id)) this.perHistory.set(c.id, []);
      const h = this.perHistory.get(c.id);
      h.push({ t: now, cpu: c.cpu, mem: c.mem });
      if (h.length > HISTORY_POINTS) h.splice(0, h.length - HISTORY_POINTS);
    }
  }

  alert(key, sev, title, text) {
    const now = this.now();
    const last = this.alerted.get(key) || 0;
    if (now - last < 10 * 60000) return;   // once per 10 minutes per subject
    this.alerted.set(key, now);
    this.st.alerts.unshift({ t: now, sev, title, text });
    this.st.alerts = this.st.alerts.slice(0, 30);
    if (this.thresholds.notify && sev !== 'info') this.notify({ summary: title, body: text, urgency: sev === 'high' ? 2 : 1 });
  }

  checkThresholds(containers) {
    const ncpu = (this.st.daemon && this.st.daemon.cpus) || 1;
    for (const c of containers) {
      if (c.state !== 'running') continue;
      // Percent of the CPUs it may use: its limit, else the whole machine.
      const cpuShare = c.cpuLimit ? c.cpu / c.cpuLimit : c.cpu / ncpu;
      if (cpuShare >= this.thresholds.cpu) this.alert(`cpu:${c.id}`, 'medium', `${c.name}: high CPU`, `${Math.round(c.cpu)}% CPU${c.cpuLimit ? ` of a ${c.cpuLimit}-CPU limit` : ''}`);
      if (c.memLimit && c.memPct >= this.thresholds.mem) this.alert(`mem:${c.id}`, 'high', `${c.name}: memory near its limit`, `${Math.round(c.memPct)}% of ${Math.round(c.memLimit / 1048576)} MiB`);
      if (c.health === 'unhealthy') this.alert(`health:${c.id}`, 'high', `${c.name} is unhealthy`, 'its health check is failing');
    }
  }

  async refreshInspect(containers) {
    this.inspectAt = this.now();
    const res = await Promise.all(containers.map((c) => this.get(`/containers/${c.id}/json`, { timeout: 4000 }).catch(() => null)));
    containers.forEach((c, i) => { if (res[i]) this.inspect.set(c.id, res[i]); });
    for (const k of [...this.inspect.keys()]) if (!containers.some((c) => c.id === k)) this.inspect.delete(k);
  }

  async pollMedium() {
    if (!this.st.available) return;
    try {
      const [images, vols, nets] = await Promise.all([this.get('/images/json'), this.get('/volumes'), this.get('/networks')]);
      const used = new Map();
      for (const c of this.st.containers) used.set(c.image, (used.get(c.image) || 0) + 1);
      const dfImages = new Map(((this.st.df && this.st.df.images) || []).map((i) => [i.id, i.containers]));
      this.st.images = images.map((i) => {
        const tags = (i.RepoTags || []).filter((t) => t !== '<none>:<none>');
        const byTag = tags.reduce((a, t) => a + (used.get(t) || 0), 0) + (used.get(i.Id) || 0);
        return { id: i.Id, short: i.Id.replace('sha256:', '').slice(0, 12), tags, size: i.Size, created: i.Created * 1000,
          dangling: !tags.length, containers: dfImages.has(i.Id) && dfImages.get(i.Id) >= 0 ? dfImages.get(i.Id) : byTag };
      }).sort((a, b) => b.size - a.size);
      const dfVols = new Map(((this.st.df && this.st.df.volumes) || []).map((v) => [v.name, v]));
      const users = new Map();
      for (const c of this.st.containers) for (const m of c.mounts) if (m.type === 'volume' && m.name) users.set(m.name, [...(users.get(m.name) || []), c.name]);
      this.st.volumes = ((vols && vols.Volumes) || []).map((v) => ({ name: v.Name, driver: v.Driver, created: Date.parse(v.CreatedAt) || 0,
        size: dfVols.has(v.Name) ? dfVols.get(v.Name).size : -1, users: users.get(v.Name) || [],
        project: (v.Labels || {})['com.docker.compose.project'] || '' })).sort((a, b) => b.size - a.size);
      const byNet = new Map();
      for (const c of this.st.containers) for (const n of c.networks) byNet.set(n, [...(byNet.get(n) || []), c.name]);
      this.st.networks = nets.map((n) => ({ id: n.Id, name: n.Name, driver: n.Driver, scope: n.Scope, internal: !!n.Internal,
        subnet: ((n.IPAM && n.IPAM.Config) || []).map((x) => x.Subnet).filter(Boolean).join(', '), containers: byNet.get(n.Name) || [],
        builtin: ['bridge', 'host', 'none'].includes(n.Name) })).sort((a, b) => b.containers.length - a.containers.length || a.name.localeCompare(b.name));
      this.emitState();
    } catch { /* the fast poll reports the daemon's state */ }
  }

  async pollSlow() {
    if (!this.st.available) return;
    try {
      const df = await this.get('/system/df', { timeout: 30000 });
      const vsize = (v) => (v.UsageData && v.UsageData.Size >= 0 ? v.UsageData.Size : -1);
      this.st.df = {
        images: (df.Images || []).map((i) => ({ id: i.Id, size: i.Size, containers: i.Containers })),
        volumes: (df.Volumes || []).map((v) => ({ name: v.Name, size: vsize(v), refs: (v.UsageData && v.UsageData.RefCount) || 0 })),
        totals: {
          images: (df.Images || []).reduce((a, i) => a + i.Size, 0),
          imagesReclaim: (df.Images || []).filter((i) => !i.Containers).reduce((a, i) => a + i.Size, 0),
          containers: (df.Containers || []).reduce((a, c) => a + (c.SizeRw || 0), 0),
          volumes: (df.Volumes || []).reduce((a, v) => a + Math.max(0, vsize(v)), 0),
          volumesReclaim: (df.Volumes || []).filter((v) => !(v.UsageData && v.UsageData.RefCount)).reduce((a, v) => a + Math.max(0, vsize(v)), 0),
          cache: (df.BuildCache || []).reduce((a, b) => a + (b.Size || 0), 0),
        },
      };
      await this.pollMedium();
    } catch { /* sizes stay as they were */ }
  }

  // Daemon events, streamed while started. Reconnects after a pause.
  followEvents() {
    if (!this.running || !this.sock || this.eventsReq) return;
    const filters = encodeURIComponent(JSON.stringify({ type: ['container', 'image', 'volume', 'network'] }));
    const r = http.request({ socketPath: this.sock, path: `/events?filters=${filters}`, method: 'GET', headers: { Host: 'docker' } }, (res) => {
      let buf = '';
      res.on('data', (c) => {
        buf += c.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          try { this.onEvent(JSON.parse(line)); } catch { /* partial */ }
        }
      });
      res.on('end', () => { this.eventsReq = null; if (this.running) setTimeout(() => this.followEvents(), 5000); });
    });
    r.on('error', () => { this.eventsReq = null; if (this.running) setTimeout(() => this.followEvents(), 10000); });
    r.end();
    this.eventsReq = r;
  }

  onEvent(e) {
    const action = String(e.Action || e.status || '');
    const attrs = (e.Actor && e.Actor.Attributes) || {};
    const name = attrs.name || (e.Actor && e.Actor.ID ? e.Actor.ID.slice(0, 12) : '');
    if (/^(exec_|top|attach|resize|commit|copy|archive-path|export|health_status: healthy)/.test(action)) return;
    // Volume mounts come with every container start: noise.
    if (e.Type === 'volume' && /^(mount|unmount)$/.test(action)) return;
    const t = e.timeNano ? Math.round(e.timeNano / 1e6) : (e.time || 0) * 1000;
    let sev = 'info';
    let text = action;
    if (e.Type === 'container' && action === 'kill') this.killedAt.set(name, t);
    if (e.Type === 'container' && action === 'die') {
      const code = Number(attrs.exitCode || 0);
      // 143 and 130 are SIGTERM and SIGINT: an ordinary stop. A 137 right
      // after a kill event is docker kill / rm -f / a stop that timed out,
      // not a crash (an out-of-memory kill comes without one).
      const killed = t - (this.killedAt.get(name) || -Infinity) < 20000;
      this.killedAt.delete(name);
      sev = code && code !== 143 && code !== 130 && !(killed && code === 137) ? 'high' : 'info';
      text = sev === 'high' ? `exited with code ${code}` : 'stopped';
      if (sev === 'high') this.alert(`die:${name}:${t}`, 'high', `${name} crashed`, `exited with code ${code}${code === 137 ? ' (killed: out of memory or SIGKILL)' : ''}`);
    } else if (action === 'oom') {
      sev = 'high';
      text = 'ran out of memory';
      this.alert(`oom:${name}:${t}`, 'high', `${name} ran out of memory`, 'the kernel killed a process in it');
    } else if (action.startsWith('health_status')) {
      sev = /unhealthy/.test(action) ? 'high' : 'info';
      text = action.replace('health_status: ', 'health: ');
    } else if (action === 'restart') sev = 'medium';
    else if (action === 'kill') text = `kill (${attrs.signal || '?'})`;
    this.st.events.unshift({ t, type: e.Type, action, name, sev, text });
    this.st.events = this.st.events.slice(0, EVENTS_KEPT);
    if (e.Type === 'container' && /^(start|die|stop|pause|unpause|destroy|create|restart|health_status)/.test(action)) {
      clearTimeout(this.kick);
      this.kick = setTimeout(() => this.pollFast().catch(() => {}), 400);
    } else this.emitState();
  }

  // ---------------------------------------------------------------- actions

  container(id) {
    const c = this.st.containers.find((x) => x.id === id || x.name === id || x.short === id);
    if (!c) throw new Error('no such container');
    return c;
  }

  async logs({ id, tail = 300, since = 0, project }) {
    const n = Math.max(10, Math.min(LOG_LINES_MAX, Number(tail) || 300));
    const targets = project ? this.st.containers.filter((c) => c.project === String(project)) : [this.container(String(id || ''))];
    if (!targets.length) throw new Error('no such project');
    const all = [];
    for (const c of targets) {
      const q = `stdout=1&stderr=1&timestamps=1&tail=${n}${since ? `&since=${Math.floor(Number(since) / 1000)}` : ''}`;
      const buf = await this.get(`/containers/${c.id}/logs?${q}`, { raw: true, timeout: 8000 });
      for (const { stream, line } of demux(buf)) {
        const { t, text } = splitTimestamp(line);
        if (since && t && t <= since) continue;
        all.push({ t, stream, text: text.slice(0, 2000), level: levelOf(text, stream), source: targets.length > 1 ? (c.service || c.name) : '' });
      }
    }
    all.sort((a, b) => a.t - b.t);
    return { lines: all.slice(-n), at: this.now() };
  }

  async saveLogs({ id, project }) {
    const { lines } = await this.logs({ id, project, tail: LOG_LINES_MAX });
    const name = String(project || this.container(String(id || '')).name).replace(/[^a-zA-Z0-9_.-]/g, '_');
    const dir = path.join(os.homedir(), 'Downloads');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date(this.now()).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const file = path.join(dir, `docker-${name}-${stamp}.log`);
    fs.writeFileSync(file, `${lines.map((l) => `${l.t ? new Date(l.t).toISOString() : ''} ${l.source ? `[${l.source}] ` : ''}${l.stream === 'err' ? 'E ' : ''}${l.text}`).join('\n')}\n`);
    return { file, lines: lines.length };
  }

  async containerAction(id, verb) {
    const c = this.container(String(id || ''));
    const map = { start: 'start', stop: 'stop', restart: 'restart', pause: 'pause', resume: 'unpause' };
    if (!map[verb]) throw new Error('unknown action');
    await this.post(`/containers/${c.id}/${map[verb]}${verb === 'stop' || verb === 'restart' ? '?t=10' : ''}`, undefined, { timeout: 30000 });
    setTimeout(() => this.pollFast().catch(() => {}), 300);
    return true;
  }

  async projectAction(name, verb) {
    const cs = this.st.containers.filter((c) => c.project === name);
    if (!cs.length) throw new Error('no such project');
    if (!['start', 'stop', 'restart'].includes(verb)) throw new Error('unknown action');
    const todo = cs.filter((c) => (verb === 'start' ? c.state !== 'running' : verb === 'stop' ? c.state === 'running' || c.state === 'paused' : true));
    const res = await Promise.allSettled(todo.map((c) => this.post(`/containers/${c.id}/${verb}${verb !== 'start' ? '?t=10' : ''}`, undefined, { timeout: 60000 })));
    setTimeout(() => this.pollFast().catch(() => {}), 300);
    const failed = res.filter((r) => r.status === 'rejected');
    if (failed.length) throw new Error(`${failed.length} of ${todo.length} failed: ${failed[0].reason.message}`);
    return { done: todo.length };
  }

  async pull(ref) {
    const r = String(ref || '');
    if (!IMAGE_REF.test(r) || r.includes('<none>')) throw new Error('not an image name');
    const at = r.lastIndexOf(':');
    const slash = r.lastIndexOf('/');
    const [from, tag] = at > slash ? [r.slice(0, at), r.slice(at + 1)] : [r, 'latest'];
    const before = (this.st.images.find((i) => i.tags.includes(`${from}:${tag}`)) || {}).id || '';
    const out = await this.post(`/images/create?fromImage=${encodeURIComponent(from)}&tag=${encodeURIComponent(tag)}`, undefined, { timeout: 600000, raw: true });
    const err = out.toString('utf8').split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x && x.error);
    if (err) throw new Error(err.error);
    await this.pollMedium();
    const after = (this.st.images.find((i) => i.tags.includes(`${from}:${tag}`)) || {}).id || '';
    return { updated: !!before && !!after && before !== after, image: `${from}:${tag}` };
  }

  async act(action, p = {}) {
    this.wantedAt = this.now();
    switch (action) {
      case 'docker.state': this.start(); return this.snapshot();
      case 'docker.logs': return this.logs(p);
      case 'docker.inspect': {
        const c = this.container(String(p.id || ''));
        const ins = this.inspect.get(c.id) || await this.get(`/containers/${c.id}/json`);
        const cfg = ins.Config || {};
        const hc = ins.HostConfig || {};
        return {
          id: c.id, name: c.name, image: cfg.Image, cmd: [].concat(ins.Path || [], ins.Args || []).join(' ').slice(0, 400),
          created: Date.parse(ins.Created) || 0, startedAt: Date.parse(ins.State && ins.State.StartedAt) || 0,
          restartPolicy: (hc.RestartPolicy && hc.RestartPolicy.Name) || 'no', restarts: ins.RestartCount || 0,
          env: (cfg.Env || []).map((e) => e.split('=')[0]).slice(0, 40),   // names only, never values
          workdir: cfg.WorkingDir || '', user: cfg.User || 'root',
          memLimit: hc.Memory || 0, cpuLimit: hc.NanoCpus ? hc.NanoCpus / 1e9 : 0, healthcheck: !!(cfg.Healthcheck && (cfg.Healthcheck.Test || [])[0] !== 'NONE'),
          mounts: (ins.Mounts || []).map((m) => ({ type: m.Type, source: m.Name || m.Source, dest: m.Destination, rw: m.RW })),
          ports: c.ports, networks: Object.entries((ins.NetworkSettings && ins.NetworkSettings.Networks) || {}).map(([n, v]) => ({ name: n, ip: v.IPAddress })),
          history: (this.perHistory.get(c.id) || []).slice(-120),
        };
      }
      case 'docker.saveLogs': return this.saveLogs(p);
      case 'docker.container': return this.containerAction(p.id, String(p.verb || ''));
      case 'docker.project': return this.projectAction(String(p.name || ''), String(p.verb || ''));
      case 'docker.pull': return this.pull(p.image);
      case 'docker.pruneImages': {
        const filters = encodeURIComponent(JSON.stringify({ dangling: [p.all ? 'false' : 'true'] }));
        const r = await this.post(`/images/prune?filters=${filters}`, undefined, { timeout: 120000 });
        await this.pollSlow();
        return { removed: ((r && r.ImagesDeleted) || []).length, reclaimed: (r && r.SpaceReclaimed) || 0 };
      }
      case 'docker.setThresholds':
        this.thresholds = { cpu: Math.max(10, Math.min(100, Number(p.cpu) || 90)), mem: Math.max(10, Math.min(100, Number(p.mem) || 90)), notify: p.notify !== false };
        return this.thresholds;
      case 'docker.clearAlerts': this.st.alerts = []; this.emitState(); return true;
      default: throw new Error(`unknown action ${action}`);
    }
  }
}

module.exports = { DockerProvider, demux, splitTimestamp, levelOf, cpuPercent, memUsed, findingsFor, socketPath, ID };
