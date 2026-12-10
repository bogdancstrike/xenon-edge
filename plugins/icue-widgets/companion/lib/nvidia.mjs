// Shared NVIDIA GPU poller (nvidia-smi in loop mode). Used by System Stats and the AI monitor.
import { spawn, execFile } from 'node:child_process';

const FIELDS = [
  'index', 'name', 'utilization.gpu', 'utilization.memory', 'memory.used', 'memory.total',
  'temperature.gpu', 'power.draw', 'power.limit', 'clocks.gr', 'clocks.mem', 'clocks.max.gr', 'fan.speed',
  'pstate', 'encoder.stats.sessionCount',
];

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export class NvidiaPoller {
  constructor(log) {
    this.log = log;
    this.gpus = [];
    this.available = null;
    this.updatedAt = 0;
    this.listeners = new Set();
    this.apps = [];
    this.appsAt = 0;
  }

  start(intervalMs = 1000) {
    const args = [`--query-gpu=${FIELDS.join(',')}`, '--format=csv,noheader,nounits', `-lms`, String(intervalMs)];
    let proc;
    try {
      proc = spawn('nvidia-smi', args, { windowsHide: true });
    } catch (e) {
      this.available = false;
      return;
    }
    this.proc = proc;
    let buf = '';
    let batch = [];
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        const cols = line.split(',').map((s) => s.trim());
        if (cols.length < FIELDS.length) continue;
        const gpu = {
          index: num(cols[0]),
          name: cols[1],
          util: num(cols[2]),
          memUtil: num(cols[3]),
          vramUsedMB: num(cols[4]),
          vramTotalMB: num(cols[5]),
          temp: num(cols[6]),
          power: num(cols[7]),
          powerLimit: num(cols[8]),
          clock: num(cols[9]),
          memClock: num(cols[10]),
          clockMax: num(cols[11]),
          fan: num(cols[12]),
          pstate: cols[13],
        };
        // index 0 starts a new sample
        if (gpu.index === 0 && batch.length) this.commit(batch), (batch = []);
        batch.push(gpu);
        if (batch.length && this.expected && batch.length >= this.expected) this.commit(batch), (batch = []);
      }
    });
    proc.on('error', () => { this.available = false; });
    proc.on('exit', () => {
      if (this.stopping) return;
      if (this.available === false || this.available === null) { this.available = false; return; }
      setTimeout(() => this.start(intervalMs), 5000);
    });
  }

  commit(batch) {
    this.gpus = batch;
    this.expected = batch.length;
    this.available = true;
    this.updatedAt = Date.now();
    for (const fn of this.listeners) { try { fn(batch); } catch {} }
  }

  onSample(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  // Per-process GPU memory (compute apps), cached for 5 s.
  async computeApps() {
    if (!this.available) return [];
    if (Date.now() - this.appsAt < 5000) return this.apps;
    this.appsAt = Date.now();
    this.apps = await new Promise((resolve) => {
      execFile('nvidia-smi', ['--query-compute-apps=pid,process_name,used_memory', '--format=csv,noheader,nounits'],
        { windowsHide: true, timeout: 5000 }, (err, stdout) => {
          if (err) return resolve([]);
          resolve(stdout.split(/\r?\n/).filter(Boolean).map((l) => {
            const [pid, name, mem] = l.split(',').map((s) => s.trim());
            return { pid: Number(pid), name: name.split(/[\\/]/).pop(), usedMB: num(mem) };
          }));
        });
    });
    return this.apps;
  }

  stop() { this.stopping = true; try { this.proc?.kill(); } catch {} }
}
