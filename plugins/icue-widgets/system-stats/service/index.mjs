// System Stats service: CPU / GPU / RAM / VRAM / network / disks with rolling history.
// Sources: Windows performance counters (typeperf), Node os, nvidia-smi (shared poller),
// PowerShell storage cmdlets. CPU temperature + fans come from iCUE sensors in the widget.
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';

const COUNTERS = [
  '\\Processor Information(_Total)\\% Processor Utility',
  '\\Processor Information(_Total)\\% Processor Performance',
  '\\Processor Information(_Total)\\Processor Frequency',
  '\\Network Interface(*)\\Bytes Received/sec',
  '\\Network Interface(*)\\Bytes Sent/sec',
  '\\PhysicalDisk(_Total)\\Disk Read Bytes/sec',
  '\\PhysicalDisk(_Total)\\Disk Write Bytes/sec',
];

class Ring {
  constructor(size) { this.size = size; this.items = []; }
  push(v) { this.items.push(v); if (this.items.length > this.size) this.items.shift(); }
  since(ts) { return this.items.filter((s) => s.t > ts); }
}

function parseCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function round(v, d = 1) { return v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d; }

export default async function register(ctx) {
  const cfg = ctx.defaults({ sampleMs: 1000, diskRefreshMs: 300000 });

  // ------------------------------------------------------------------ perf counters
  const perf = { cpu: null, perfPct: null, baseMHz: null, netDown: 0, netUp: 0, diskRead: 0, diskWrite: 0, adapters: [] };
  let header = null;
  let typeperf = null;

  function startTypeperf() {
    const intervalSec = Math.max(1, Math.round(cfg.sampleMs / 1000));
    typeperf = spawn('typeperf', [...COUNTERS, '-si', String(intervalSec)], { windowsHide: true });
    let buf = '';
    typeperf.stdout.setEncoding('utf8');
    typeperf.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('"')) continue;
        const cols = parseCsvLine(line);
        if (cols[0].startsWith('(PDH-CSV')) { header = cols; continue; }
        if (!header) continue;
        let down = 0, up = 0;
        const adapters = {};
        cols.forEach((v, i) => {
          if (i === 0) return;
          const name = header[i] || '';
          const n = parseFloat(v);
          if (!Number.isFinite(n)) return;
          if (name.endsWith('% Processor Utility')) perf.cpu = Math.min(100, n);
          else if (name.endsWith('% Processor Performance')) perf.perfPct = n;
          else if (name.endsWith('Processor Frequency')) perf.baseMHz = n;
          else if (name.endsWith('Disk Read Bytes/sec')) perf.diskRead = n;
          else if (name.endsWith('Disk Write Bytes/sec')) perf.diskWrite = n;
          else if (name.includes('Network Interface(')) {
            const adapter = /Network Interface\((.*)\)\\/.exec(name)?.[1] || '?';
            adapters[adapter] = adapters[adapter] || { name: adapter, down: 0, up: 0 };
            if (name.endsWith('Bytes Received/sec')) { down += n; adapters[adapter].down = n; }
            else { up += n; adapters[adapter].up = n; }
          }
        });
        perf.netDown = down;
        perf.netUp = up;
        perf.adapters = Object.values(adapters).filter((a) => !/isatap|teredo|loopback|pseudo/i.test(a.name));
        sample();
      }
    });
    typeperf.on('exit', () => { if (!stopped) setTimeout(startTypeperf, 3000); });
  }

  // ------------------------------------------------------------------ CPU per-core (os.cpus deltas)
  let lastCpus = os.cpus();
  function coreLoads() {
    const now = os.cpus();
    const loads = now.map((c, i) => {
      const p = lastCpus[i];
      if (!p) return 0;
      const idle = c.times.idle - p.times.idle;
      const total = Object.values(c.times).reduce((a, b) => a + b, 0) - Object.values(p.times).reduce((a, b) => a + b, 0);
      return total > 0 ? Math.round((1 - idle / total) * 100) : 0;
    });
    lastCpus = now;
    return loads;
  }

  // ------------------------------------------------------------------ disks (slow refresh)
  let disks = [];
  let disksAt = 0;
  function refreshDisks() {
    const ps = `
$ErrorActionPreference='SilentlyContinue'
$out = foreach ($d in Get-PhysicalDisk) {
  $vols = @(Get-Partition -DiskNumber $d.DeviceId | Where-Object DriveLetter | ForEach-Object {
    $v = Get-Volume -DriveLetter $_.DriveLetter
    [pscustomobject]@{ letter = [string]$_.DriveLetter; label = $v.FileSystemLabel; size = [int64]$v.Size; free = [int64]$v.SizeRemaining }
  })
  $rel = $null
  try { $rel = $d | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
  [pscustomobject]@{
    id = [string]$d.DeviceId; name = $d.FriendlyName; media = [string]$d.MediaType; bus = [string]$d.BusType
    health = [string]$d.HealthStatus; status = ($d.OperationalStatus -join ','); size = [int64]$d.Size
    temperature = $rel.Temperature; wear = $rel.Wear; powerOnHours = $rel.PowerOnHours; volumes = $vols
  }
}
$out | ConvertTo-Json -Depth 4 -Compress`;
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 30000, maxBuffer: 1 << 20 }, (err, stdout) => {
      if (err) { ctx.log.warn('disk query failed: ' + err.message); return; }
      try {
        let list = JSON.parse(stdout.trim() || '[]');
        if (!Array.isArray(list)) list = [list];
        disks = list.filter((d) => !/virtual/i.test(d.name || '') && d.bus !== 'File Backed Virtual').map((d) => {
          const used = d.volumes.reduce((a, v) => a + (v.size - v.free), 0);
          const total = d.volumes.reduce((a, v) => a + v.size, 0);
          return {
            id: d.id, name: d.name, media: d.media, bus: d.bus, health: d.health, status: d.status, size: d.size,
            temperature: d.temperature ?? null, wear: d.wear ?? null, powerOnHours: d.powerOnHours ?? null,
            usedPct: total ? round((used / total) * 100) : null, used, total,
            volumes: d.volumes.map((v) => ({ ...v, usedPct: v.size ? round(((v.size - v.free) / v.size) * 100) : null })),
          };
        }).sort((a, b) => Number(a.id) - Number(b.id));
        disksAt = Date.now();
      } catch (e) { ctx.log.warn('disk parse failed: ' + e.message); }
    });
  }

  // ------------------------------------------------------------------ snapshot + history
  const fast = new Ring(900);      // 15 min @ 1 s
  const slow = new Ring(480);      // 2 h @ 15 s
  let slowAcc = [];
  let latest = null;
  const streams = new Set();

  function sample() {
    const gpu = ctx.nvidia.gpus[0] || null;
    const total = os.totalmem(), free = os.freemem();
    const cores = coreLoads();
    const freq = perf.baseMHz && perf.perfPct ? perf.baseMHz * perf.perfPct / 100 : null;
    latest = {
      t: Date.now(),
      cpu: {
        name: (os.cpus()[0]?.model || 'CPU').replace(/\s+/g, ' ').replace(/\(R\)|\(TM\)|CPU|@.*$/gi, '').replace(/\d+-Core Processor/i, '').trim(),
        threads: cores.length, load: round(perf.cpu), freqMHz: round(freq, 0), baseMHz: perf.baseMHz, cores,
      },
      ram: { usedBytes: total - free, totalBytes: total, pct: round(((total - free) / total) * 100) },
      gpu: gpu && {
        name: gpu.name.replace(/NVIDIA |GeForce /g, ''), load: gpu.util, temp: gpu.temp, power: round(gpu.power),
        powerLimit: round(gpu.powerLimit, 0), clockMHz: gpu.clock, memClockMHz: gpu.memClock, clockMaxMHz: gpu.clockMax,
        fanPct: gpu.fan, pstate: gpu.pstate,
      },
      vram: gpu && { usedMB: gpu.vramUsedMB, totalMB: gpu.vramTotalMB, pct: gpu.vramTotalMB ? round((gpu.vramUsedMB / gpu.vramTotalMB) * 100) : null },
      gpus: ctx.nvidia.gpus.length,
      net: { down: Math.round(perf.netDown), up: Math.round(perf.netUp), adapters: perf.adapters.filter((a) => a.down + a.up > 0).map((a) => ({ name: a.name, down: Math.round(a.down), up: Math.round(a.up) })) },
      disk: { read: Math.round(perf.diskRead), write: Math.round(perf.diskWrite) },
      uptimeSec: Math.round(os.uptime()),
    };
    const point = {
      t: latest.t, cpu: latest.cpu.load, gpu: gpu?.util ?? null, ram: latest.ram.pct, vram: latest.vram?.pct ?? null,
      gpuTemp: gpu?.temp ?? null, gpuPower: latest.gpu?.power ?? null, cpuFreq: latest.cpu.freqMHz,
      down: latest.net.down, up: latest.net.up, read: latest.disk.read, write: latest.disk.write,
    };
    fast.push(point);
    slowAcc.push(point);
    if (slowAcc.length >= 15) {
      const avg = { t: point.t };
      for (const k of Object.keys(point)) {
        if (k === 't') continue;
        const vals = slowAcc.map((p) => p[k]).filter((v) => v != null);
        avg[k] = vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
      }
      slow.push(avg);
      slowAcc = [];
    }
    for (const s of streams) s.send('sample', { snapshot: latest, point });
    if (Date.now() - disksAt > cfg.diskRefreshMs) { disksAt = Date.now(); refreshDisks(); }
  }

  let stopped = false;
  startTypeperf();
  refreshDisks();

  // ------------------------------------------------------------------ routes
  ctx.get('/snapshot', async () => ({ ...latest, disks, disksAt }));
  ctx.get('/history', async (req, res, { query }) => {
    const range = query.get('range') || '15m';
    const ms = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '2h': 7200e3 }[range] || 900e3;
    const src = ms > 900e3 ? slow : fast;
    return { range, points: src.since(Date.now() - ms) };
  });
  ctx.get('/disks', async () => ({ disks, updatedAt: disksAt }));
  ctx.post('/disks/refresh', async () => { refreshDisks(); return { ok: true, message: 'Disk refresh started' }; });
  ctx.stream('/stream', (s) => {
    streams.add(s);
    if (latest) s.send('sample', { snapshot: latest, point: fast.items[fast.items.length - 1] });
    s.send('disks', { disks });
    const diskTimer = setInterval(() => s.send('disks', { disks }), 60000);
    return () => { streams.delete(s); clearInterval(diskTimer); };
  });

  ctx.setStatus(() => ({
    ok: !!latest,
    cpu: latest?.cpu.name,
    gpu: latest?.gpu?.name || (ctx.nvidia.available === false ? 'no NVIDIA GPU (use iCUE sensors)' : 'waiting'),
    disks: disks.length,
    setup: 'CPU temperature and fan speeds come from iCUE sensors: pick them in the widget settings. Run the companion as administrator to also get SSD wear/temperature.',
  }));

  return { stop() { stopped = true; try { typeperf?.kill(); } catch {} } };
}
