// The Docker Monitor's provider against a fake daemon, and the tile's model.
// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require('assert');
const path = require('path');
const { DockerProvider, demux, splitTimestamp, levelOf, cpuPercent, memUsed, findingsFor, socketPath } = require('../providers/docker');
require('../bundled-plugins/dev.edgeline.docker/model.js');
const M = globalThis.DockerModel;

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- helpers
ok(socketPath({ DOCKER_HOST: 'unix:///tmp/d.sock' }) === '/tmp/d.sock', 'DOCKER_HOST unix socket');
ok(socketPath({ DOCKER_HOST: 'tcp://1.2.3.4:2375' }) === null, 'tcp hosts are not used');
const frame = (stream, text) => { const b = Buffer.from(text); const h = Buffer.alloc(8); h[0] = stream; h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };
const dm = demux(Buffer.concat([frame(1, 'hello\nworld\n'), frame(2, 'oops\n')]));
ok(dm.length === 3 && dm[2].stream === 'err' && dm[1].line === 'world', 'demux splits stdout and stderr frames');
ok(demux(Buffer.from('a\nb\n')).length === 2, 'demux reads a TTY stream as plain lines');
const ts = splitTimestamp('2026-12-11T10:00:00.123456789Z started');
ok(ts.text === 'started' && ts.t === Date.parse('2026-12-11T10:00:00.123Z'), 'timestamp split');
ok(levelOf('ERROR: boom', 'out') === 'error' && levelOf('retrying in 2s', 'out') === 'warn' && levelOf('GET / 200', 'out') === 'info', 'log levels');
ok(levelOf('something', 'err') === 'warn', 'stderr without a level is a warning');
ok(Math.round(cpuPercent({ cpu: 0, system: 0 }, { cpu: 50, system: 1000, ncpu: 4 })) === 20, 'CPU percent');
ok(cpuPercent(null, { cpu: 1, system: 1 }) === 0, 'no CPU before two samples');
ok(memUsed({ usage: 1000, stats: { inactive_file: 300 } }) === 700, 'memory minus page cache');

const C = { id: 'x', name: 'web' };
const codes = (ins) => findingsFor(C, ins).map((f) => f.code).sort().join(',');
ok(codes({ HostConfig: { Privileged: true, Memory: 1, NanoCpus: 1 }, Config: { User: 'app', Healthcheck: { Test: ['CMD', 'x'] } }, Mounts: [] }) === 'privileged', 'privileged only');
ok(codes({ HostConfig: { Memory: 1, NanoCpus: 1, PortBindings: { '80/tcp': [{ HostIp: '', HostPort: '8080' }], '81/tcp': [{ HostIp: '127.0.0.1', HostPort: '81' }] } },
  Config: { User: '', Healthcheck: { Test: ['NONE'] } }, Mounts: [{ Source: '/var/run/docker.sock' }] }) === 'docker-sock,exposed,no-health,root', 'root, socket, exposure, no health; localhost binding is fine');

// ---- the provider against a fake daemon
const T0 = Date.parse('2026-12-11T12:00:00Z');
let now = T0;
const calls = [];
const list = [
  { Id: 'a'.repeat(64), Names: ['/shop-api'], Image: 'acme/api:1', State: 'running', Status: 'Up 2 hours (healthy)', Created: T0 / 1000 - 7200,
    Labels: { 'com.docker.compose.project': 'shop', 'com.docker.compose.service': 'api' }, Ports: [{ IP: '0.0.0.0', PublicPort: 8080, PrivatePort: 80, Type: 'tcp' }], NetworkSettings: { Networks: { shop_default: {} } } },
  { Id: 'b'.repeat(64), Names: ['/shop-db'], Image: 'postgres:17', State: 'exited', Status: 'Exited (1) 3 minutes ago', Created: T0 / 1000 - 7200,
    Labels: { 'com.docker.compose.project': 'shop', 'com.docker.compose.service': 'db' }, Ports: [], NetworkSettings: { Networks: {} } },
];
let tick = 0;
const stats = () => ({ cpu_stats: { cpu_usage: { total_usage: 1e9 + tick * 2e8 }, system_cpu_usage: 1e10 + tick * 1e9, online_cpus: 8 },
  memory_stats: { usage: 300e6, limit: 512e6, stats: { inactive_file: 100e6 } }, networks: { eth0: { rx_bytes: 1000 + tick * 3000, tx_bytes: 500 } },
  blkio_stats: { io_service_bytes_recursive: [] }, pids_stats: { current: 7 } });
const inspect = (id) => ({ Id: id, RestartCount: id[0] === 'b' ? 4 : 0, State: { Running: id[0] === 'a', StartedAt: new Date(T0 - 7200e3).toISOString(), ExitCode: id[0] === 'b' ? 1 : 0 },
  HostConfig: { Memory: id[0] === 'a' ? 512e6 : 0, NanoCpus: 0, RestartPolicy: { Name: 'unless-stopped' } }, Config: { User: 'app', Env: ['SECRET=hunter2', 'PATH=/bin'], Image: 'img' }, Mounts: [] });
const logBuf = Buffer.concat([frame(1, `${new Date(T0 - 2000).toISOString()} GET /orders 200\n`), frame(2, `${new Date(T0 - 1000).toISOString()} ERROR db gone\n`)]);
const request = async ({ method = 'GET', path: p }) => {
  calls.push(`${method} ${p}`);
  if (p === '/version') return { Version: '29.1.0', ApiVersion: '1.52' };
  if (p === '/info') return { OperatingSystem: 'Ubuntu', KernelVersion: '7.0', Driver: 'overlayfs', NCPU: 8, MemTotal: 16e9, CgroupVersion: '2' };
  if (p.startsWith('/containers/json')) return list;
  if (/\/stats\?/.test(p)) return stats();
  if (/\/logs\?/.test(p)) return logBuf;
  if (/^\/containers\/\w+\/json$/.test(p)) return inspect(p.split('/')[2]);
  if (method === 'POST') return '';
  throw new Error(`unexpected ${p}`);
};
const readProc = (f) => (f === '/proc/stat' ? `cpu ${100 + tick * 10} 0 0 ${900 + tick * 90} 0 0 0 0\n` : f === '/proc/meminfo' ? 'MemTotal: 16000000 kB\nMemAvailable: 8000000 kB\n' : '0.5 0.4 0.3 1/100 1');
const notes = [];
const dp = new DockerProvider({ socket: '/fake.sock', now: () => now, request, readProc, notify: (n) => notes.push(n) });

(async () => {
  dp.wantedAt = now;
  await dp.pollFast();
  tick = 1; now += 3000; dp.wantedAt = now;
  await dp.pollFast();
  const st = dp.snapshot();
  ok(st.available && st.daemon.version === '29.1.0', 'daemon read');
  const api = st.containers.find((c) => c.name === 'shop-api');
  ok(api.health === 'healthy' && api.project === 'shop' && api.service === 'api', 'compose labels and health');
  ok(Math.round(api.cpu) === 160, `CPU from two samples (${api.cpu})`);
  ok(api.mem === 200e6 && api.memLimit === 512e6, 'memory and its limit');
  ok(Math.round(api.rxRate) === 1000, 'network rate');
  ok(api.ports[0].pub === 8080 && api.restartPolicy === 'unless-stopped', 'ports and restart policy');
  const proj = st.projects.find((p) => p.name === 'shop');
  ok(proj && proj.running === 1 && proj.total === 2 && proj.state === 'partial', 'compose project grouped');
  ok(st.findings.some((f) => f.code === 'restarts' && f.name === 'shop-db'), 'restart count finding');

  // Logs: since filters, levels, demuxed streams.
  const lg = await dp.act('docker.logs', { id: api.id, tail: 50 });
  ok(lg.lines.length === 2 && lg.lines[1].level === 'error' && lg.lines[1].stream === 'err', 'logs demuxed with levels');
  const lg2 = await dp.act('docker.logs', { id: api.id, since: T0 - 1500 });
  ok(lg2.lines.length === 1 && lg2.lines[0].text === 'ERROR db gone', 'logs since a time');
  const pl = await dp.act('docker.logs', { project: 'shop' });
  ok(pl.lines.every((l) => l.source), 'project logs name their service');

  // Inspect never returns environment values.
  const ins = await dp.act('docker.inspect', { id: 'shop-api' });
  ok(ins.env.join(',') === 'SECRET,PATH' && !JSON.stringify(ins).includes('hunter2'), 'env names only');

  // Actions go to the right endpoints.
  calls.length = 0;
  await dp.act('docker.container', { id: api.id, verb: 'resume' });
  await dp.act('docker.container', { id: 'shop-api', verb: 'stop' });
  ok(calls.includes(`POST /containers/${api.id}/unpause`) && calls.includes(`POST /containers/${api.id}/stop?t=10`), 'resume is unpause; stop waits 10 s');
  await assert.rejects(dp.act('docker.container', { id: api.id, verb: 'rm' }), /unknown action/); n++;
  await assert.rejects(dp.act('docker.container', { id: 'nope', verb: 'start' }), /no such container/); n++;
  calls.length = 0;
  const pr = await dp.act('docker.project', { name: 'shop', verb: 'start' });
  ok(pr.done === 1 && calls.join() === `POST /containers/${'b'.repeat(64)}/start`, 'project start only starts what is stopped');
  await assert.rejects(dp.act('docker.pull', { image: 'not an image!' }), /not an image name/); n++;

  // Events: a crash alerts once; an ordinary stop does not.
  dp.onEvent({ Type: 'container', Action: 'die', Actor: { ID: 'b'.repeat(64), Attributes: { name: 'shop-db', exitCode: '1' } }, time: T0 / 1000 });
  dp.onEvent({ Type: 'container', Action: 'die', Actor: { ID: 'a'.repeat(64), Attributes: { name: 'shop-api', exitCode: '143' } }, time: T0 / 1000 });
  dp.onEvent({ Type: 'volume', Action: 'mount', Actor: { ID: 'v1', Attributes: {} }, time: T0 / 1000 });
  // docker rm -f: a kill event, then exit 137, is not a crash.
  dp.onEvent({ Type: 'container', Action: 'kill', Actor: { ID: 'c'.repeat(64), Attributes: { name: 'tmp', signal: '9' } }, time: T0 / 1000 });
  dp.onEvent({ Type: 'container', Action: 'die', Actor: { ID: 'c'.repeat(64), Attributes: { name: 'tmp', exitCode: '137' } }, time: T0 / 1000 + 1 });
  ok(dp.snapshot().events[0].sev === 'info' && dp.snapshot().events[0].text === 'stopped', 'a kill then 137 is a stop');
  dp.st.events.splice(0, 2);
  const s2 = dp.snapshot();
  ok(s2.events.length === 2 && s2.events[0].text === 'stopped' && s2.events[1].sev === 'high', 'events kept, volume mounts dropped');
  ok(notes.length === 1 && /shop-db crashed/.test(notes[0].title || notes[0].summary || JSON.stringify(notes[0])), 'one crash notification');

  // Thresholds: memory near the limit alerts (dedup within 10 minutes).
  await dp.act('docker.setThresholds', { cpu: 95, mem: 30, notify: false });
  dp.checkThresholds(dp.snapshot().containers);
  dp.checkThresholds(dp.snapshot().containers);
  ok(dp.snapshot().alerts.filter((a) => /memory/.test(a.title)).length === 1, 'memory alert once');
  ok(notes.length === 1, 'notify off keeps alerts out of notifications');

  // Polling stops when no tile has asked for 90 s.
  dp.running = true;
  now += 91000;
  await dp.pollFast();
  ok(dp.running === false, 'idle provider stops');

  // ---- the tile's model
  const d = M.demo(T0);
  const c = M.counts(d);
  ok(c.total === d.containers.length && c.running === 8 && c.unhealthy === 1, 'demo counts');
  ok(M.filterContainers(d.containers, { filter: 'unhealthy' }).map((x) => x.name).join() === 'shop-worker,backup-job', 'problems filter');
  ok(M.filterContainers(d.containers, { filter: 'running', sort: 'cpu' })[0].name === 'shop-worker', 'sorted by CPU');
  ok(M.filterContainers(d.containers, { showStopped: false }).every((x) => x.state !== 'exited'), 'hide stopped');
  const sec = M.security(d);
  ok(sec.score > 0 && sec.score < 100 && sec.findings[0].sev === 'high', 'security score and order');
  ok(M.filterLogs(M.demoLogs('x', T0).lines, { level: 'error' }).every((l) => l.level === 'error'), 'log filter');
  ok(M.filterLogs([{ text: 'Hello', level: 'info' }], { query: 'hell' }).length === 1, 'log search ignores case');
  ok(M.bytes(1536e6) === '1.5 GB' && M.bytes(0) === '0 B' && M.rate(0) === '0 B/s', 'formatting');
  ok(M.esc('<b>"x"</b>') === '&lt;b&gt;&quot;x&quot;&lt;/b&gt;', 'escaping');
  console.log(`docker: ${n} checks passed`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
