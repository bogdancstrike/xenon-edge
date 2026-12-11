// Docker Monitor: the tile. State comes from the "docker" topic (Xenon-Edge's
// Docker provider, which talks to the local daemon); buttons call docker.*.
// Five tabs: Overview, Containers, Compose, Storage, Diagnostics. Container
// details and logs open in a sheet over the tile.
'use strict';

const M = window.DockerModel;
const { bytes, rate, pct, ago, uptime, esc } = M;
const app = document.getElementById('app');
const sheet = document.getElementById('sheet');

let props = {};
let live = null;
let demo = null;
let tab = null;
const ui = { cfilter: 'all', csort: 'cpu', storage: 'images', diag: 'health', evsev: 'all', armed: {}, busy: {} };
let openSheet = null;           // { kind: 'container', id } | { kind: 'logs' }
const inspected = {};          // id -> docker.inspect result
let logs = null;                // { id, project, lines, level, query, follow, stick, at, timer }

const TABS = [
  ['overview', 'Overview', 'gauge'], ['containers', 'Containers', 'box'], ['compose', 'Compose', 'layers'],
  ['storage', 'Storage', 'disk'], ['diagnostics', 'Diagnostics', 'shield'],
];
const ICON = {
  gauge: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l4-5"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  layers: '<path d="M12 4l9 5-9 5-9-5z"/><path d="M3 14l9 5 9-5"/>',
  disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  restart: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
  logs: '<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', pull: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  live: '<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="9"/>',
  whale: '<path d="M2 13h17c1.5-2.5 3-3.2 4-3.2-.6 1.6-1.6 2.6-3 3.2-1.4 4.8-6 8-12 8-4 0-6-3-6-8z" fill="currentColor" stroke="none"/><g fill="currentColor" stroke="none"><rect x="4" y="9" width="3" height="3" rx=".5"/><rect x="8" y="9" width="3" height="3" rx=".5"/><rect x="12" y="9" width="3" height="3" rx=".5"/><rect x="8" y="5" width="3" height="3" rx=".5"/><rect x="12" y="5" width="3" height="3" rx=".5"/></g>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;

const isDemo = () => !!props.demo || (edgeline.isPreview() && !(live && live.available));
// Which of the plugin's widgets this tile is (manifest "widgets"): the full
// monitor, or one focused view drawn by views.js.
const VIEW = () => props.view || 'full';
function S() {
  if (isDemo()) { if (!demo) demo = M.demo(); return demo; }
  return live;
}

async function act(action, params, key) {
  const s = S();
  if (s && s.demo) { edgeline.toast('Sample data: nothing was changed'); return null; }
  if (key) { ui.busy[key] = true; render(); renderSheet(); }
  try { return await edgeline.call(action, params || {}); } catch (e) {
    edgeline.toast(e.message || String(e), { timeoutMs: 5000 });
    return null;
  } finally {
    if (key) { delete ui.busy[key]; render(); renderSheet(); }
  }
}

// Stop, restart and removing images need a second tap within 4 s.
function armed(key) { return ui.armed[key] && Date.now() < ui.armed[key]; }
function arm(key) {
  ui.armed[key] = Date.now() + 4000;
  setTimeout(() => { if (ui.armed[key] && Date.now() >= ui.armed[key]) { delete ui.armed[key]; render(); renderSheet(); } }, 4100);
  render();
  renderSheet();
}

// ---------------------------------------------------------------- drawing

function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  if (h < 190 || w < 360) return 'mini';
  if (h > w * 1.1) return 'tall';
  return w < 760 ? 'compact' : 'full';
}

function spark(values, cls = '', max) {
  const v = (values || []).filter((x) => x >= 0);
  if (v.length < 2) return `<svg class="spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none"></svg>`;
  const top = Math.max(max || 0, ...v, 1e-9);
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 100).toFixed(2)},${(29 - (x / top) * 27).toFixed(2)}`).join(' ');
  return `<svg class="spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none"><polygon class="area" points="0,30 ${pts} 100,30"/><polyline points="${pts}"/></svg>`;
}

// Two series over the last hour (the first drawn on top).
function chart(history, a, b, { max, label, fmt } = {}) {
  const h = (history || []).slice(-360);
  const top = Math.max(max || 0, ...h.map((p) => Math.max(p[a] || 0, b ? p[b] || 0 : 0)), 1e-9);
  const line = (k, cls) => {
    if (h.length < 2) return '';
    const pts = h.map((p, i) => `${((i / (h.length - 1)) * 100).toFixed(2)},${(39 - ((p[k] || 0) / top) * 36).toFixed(2)}`).join(' ');
    return `<polygon class="area ${cls}" points="0,40 ${pts} 100,40"/><polyline class="${cls}" points="${pts}"/>`;
  };
  const now = h.length ? h[h.length - 1] : {};
  const mins = Math.round((h.length * 10) / 60);
  return `<div class="chart"><div class="chart-top"><span>${esc(label || '')}</span><span class="v">${fmt ? fmt(now[a] || 0) : ''}${b && fmt ? ` <i>/ ${fmt(now[b] || 0)}</i>` : ''}</span></div>
    <svg viewBox="0 0 100 40" preserveAspectRatio="none"><line x1="0" y1="21" x2="100" y2="21" class="grid"/>${b ? line(b, 'b') : ''}${line(a, 'a')}</svg>
    <div class="chart-x"><span>${mins ? `${mins} min ago` : 'collecting…'}</span><span>now</span></div></div>`;
}

function bar(frac, cls = '') {
  const f = Math.max(0, Math.min(1, frac || 0));
  return `<div class="bar ${cls}"><i style="width:${(f * 100).toFixed(1)}%"></i></div>`;
}

const crashed = (c) => c.state === 'exited' && c.exitCode && c.exitCode !== 143 && c.exitCode !== 130;
const stateLabel = (c) => (c.health === 'unhealthy' ? 'unhealthy' : crashed(c) ? `exit ${c.exitCode}` : c.state);
const stateCls = (c) => (c.health === 'unhealthy' || crashed(c) ? 'bad' : c.state);

function header(s, lay) {
  const d = s.daemon || {};
  const c = M.counts(s);
  const tabs = TABS.map(([id, label, ic]) => {
    const badge = id === 'diagnostics' ? (s.alerts || []).length : id === 'containers' ? c.running : id === 'compose' ? (s.projects || []).length : 0;
    return `<button class="tab ${tab === id ? 'on' : ''}" data-tab="${id}">${icon(ic)}<span class="tl">${label}</span>${badge ? `<b class="badge ${id === 'diagnostics' ? 'warn' : ''}">${badge}</b>` : ''}</button>`;
  }).join('');
  return `<header class="hd">
    <div class="brand">${icon('whale', 'whale')}<div class="bt"><b>Docker</b><small><i class="dot ${s.available ? 'running' : 'exited'}"></i>${s.available ? `v${esc(d.version || '?')}${lay === 'full' ? ` · ${esc(d.driver || '')} · cgroup v${esc(d.cgroup || '?')}` : ''}` : 'offline'}${s.demo ? ' · sample' : ''}</small></div></div>
    <nav class="tabs">${tabs}</nav></header>`;
}

// ---- Overview

function overview(s, lay) {
  const c = M.counts(s);
  const t = M.totals(s);
  const h = s.host || {};
  const d = s.daemon || {};
  const ncpu = d.cpus || h.ncpu || 1;
  const memTotal = h.memTotal || d.memTotal || 1;
  const stat = (n, l, cls, go) => `<button class="stat ${cls}" ${go}><b>${n}</b><span>${l}</span></button>`;
  const running = M.filterContainers(s.containers, { filter: 'running', sort: 'cpu' });
  // Nothing running: list the most recent containers instead, so a stopped
  // stack is one tap from its Start button.
  const top = (running.length ? running : (s.containers || []).slice().sort((a, b) => b.created - a.created)).slice(0, lay === 'full' ? 6 : 4);
  const tot = (s.df && s.df.totals) || null;
  const disk = tot ? tot.images + tot.containers + tot.volumes + tot.cache : 0;
  const sec = M.security(s);
  // The overview keeps to container news; Diagnostics › Events has it all.
  const ev = (s.events || []).filter((e) => e.type === 'container' && !/^(kill|stop|exec_|attach|resize|top)/.test(e.action)).slice(0, 6);
  const peak = Math.max(0, ...(s.history || []).map((p) => Math.max(p.cpu / ncpu, p.hostCpu || 0)));
  const cpuMax = Math.min(100, Math.max(10, Math.ceil((peak * 1.25) / 10) * 10));
  const hist = (s.history || []).map((p) => ({ ...p, cpuM: p.cpu / ncpu }));
  // Cards by width: host + top (narrow), + events, + the CPU chart (wide).
  const W = window.innerWidth;
  const cards = lay === 'tall' ? 3 : W >= 1180 ? 4 : W >= 820 ? 3 : 2;
  const wide = cards === 4;
  const withEvents = cards >= 3;
  return `<div class="ov ${lay} c${cards}">
    <div class="ov-stats">
      ${stat(c.running, 'running', 'run', 'data-go="containers" data-filter="running"')}
      ${stat(c.stopped, 'stopped', 'stop', 'data-go="containers" data-filter="stopped"')}
      ${stat(c.paused, 'paused', 'pause', 'data-go="containers" data-filter="all"')}
      ${stat(c.unhealthy, 'unhealthy', c.unhealthy ? 'bad' : 'muted', 'data-go="containers" data-filter="unhealthy"')}
      ${stat((s.images || []).length, 'images', 'muted', 'data-go="storage" data-storage="images"')}
      ${stat(sec.score, 'security', `score s${sec.score >= 85 ? 'ok' : sec.score >= 60 ? 'mid' : 'bad'}`, 'data-go="diagnostics" data-diag="health"')}
    </div>
    <div class="ov-grid">
      <section class="card host">
        <div class="ct">HOST</div>
        <div class="meter"><div class="ml"><span>CPU</span><b>${pct(h.cpu || 0)}</b></div>${bar((h.cpu || 0) / 100, 'host')}${bar(t.cpu / ncpu / 100, 'dock')}
          <div class="mfoot"><i class="k dock"></i>containers ${pct(t.cpu / ncpu)} · ${ncpu} CPUs · load ${(h.load || 0).toFixed(2)}</div></div>
        <div class="meter"><div class="ml"><span>Memory</span><b>${bytes(h.memUsed || 0)} <i>/ ${bytes(memTotal)}</i></b></div>${bar((h.memUsed || 0) / memTotal, 'host')}${bar(t.mem / memTotal, 'dock')}
          <div class="mfoot"><i class="k dock"></i>containers ${bytes(t.mem)} · net ↓${rate(t.rx)} ↑${rate(t.tx)}</div></div>
        <button class="meter disk" data-go="storage"><div class="ml"><span>Docker disk</span><b>${tot ? bytes(disk) : '…'}</b></div>${tot ? `<div class="dfbar">${[['images', tot.images], ['containers', tot.containers], ['volumes', tot.volumes], ['cache', tot.cache]].map(([k, v]) => `<i class="${k}" style="flex-grow:${(v / (disk || 1)).toFixed(4)}"></i>`).join('')}</div>` : bar(0)}
          <div class="mfoot">${tot ? `${bytes(tot.imagesReclaim + tot.volumesReclaim)} reclaimable · ${(s.volumes || []).length} volumes` : 'measuring…'}</div></button>
        <div class="facts mini-facts"><span>${esc(d.os || '')}</span><span>kernel ${esc(d.kernel || '?')}</span></div>
      </section>
      ${wide ? `<section class="card hist">${chart(hist, 'cpuM', 'hostCpu', { label: `CPU · CONTAINERS / HOST · 0–${cpuMax}%`, fmt: (v) => pct(v), max: cpuMax })}</section>` : ''}
      <section class="card topc"><div class="ct">${running.length ? 'TOP CONTAINERS' : 'NOTHING RUNNING · RECENT'}<button class="more" data-go="containers">All ›</button></div>
        ${top.length ? top.map((x) => (x.state === 'running'
    ? `<button class="trow" data-c="${esc(x.id)}"><i class="dot ${stateCls(x)}"></i><span class="n">${esc(x.name)}</span>${spark(x.spark, 'mini')}<span class="v">${pct(x.cpu)}</span><span class="v2">${bytes(x.mem)}</span></button>`
    : `<button class="trow off" data-c="${esc(x.id)}"><i class="dot ${stateCls(x)}"></i><span class="n">${esc(x.name)}</span><span class="v2 wide">${esc(stateLabel(x))} · ${esc((x.status || '').replace(/^Exited \(\d+\) /, ''))}</span></button>`)).join('') : '<div class="empty">No containers yet</div>'}
      </section>
      ${withEvents ? `<section class="card evs"><div class="ct">RECENT EVENTS<button class="more" data-go="diagnostics" data-diag="events">All ›</button></div>
        ${ev.length ? ev.map((e) => `<div class="erow ${e.sev}"><i class="dot ${e.sev}"></i><span class="n">${esc(e.name)}</span><span class="tx">${esc(e.text)}</span><span class="t">${ago(e.t)}</span></div>`).join('') : '<div class="empty">Quiet so far</div>'}</section>` : ''}
    </div></div>`;
}

// ---- Containers

function containers(s, lay) {
  const list = M.filterContainers(s.containers, { filter: ui.cfilter, sort: ui.csort, showStopped: props.showStopped !== false });
  const chip = (k, v, l) => `<button class="chip ${ui[k] === v ? 'on' : ''}" data-set="${k}" data-v="${v}">${l}</button>`;
  const c = M.counts(s);
  const rows = list.map((x) => {
    const memLine = x.memLimit ? `${bytes(x.mem)} <i>/ ${bytes(x.memLimit, 0)}</i>` : bytes(x.mem);
    const live = x.state === 'running'
      ? `${lay !== 'compact' ? spark(x.spark, 'mini') : ''}<span class="cv cpu">${pct(x.cpu)}</span><span class="cv mem">${memLine}${x.memLimit ? bar(x.memPct / 100, x.memPct > 85 ? 'hot' : '') : ''}</span>${lay === 'full' ? `<span class="cv net">↓${rate(x.rxRate)}<br>↑${rate(x.txRate)}</span>` : ''}<span class="cv up">${uptime(x.startedAt)}</span>`
      : `<span class="cv st">${esc(stateLabel(x))}</span><span class="cv up">${esc((x.status || '').replace(/^Exited \(\d+\) /, ''))}</span>`;
    return `<button class="crow ${stateCls(x)}" data-c="${esc(x.id)}"><i class="dot ${stateCls(x)}"></i>
      <span class="cn"><b>${esc(x.name)}</b><small>${x.project ? `<em>${esc(x.project)}</em> ` : ''}${esc(x.image)}</small></span>${live}</button>`;
  }).join('');
  return `<div class="tabpane">
    <div class="tools">${chip('cfilter', 'all', `All ${c.total}`)}${chip('cfilter', 'running', `Running ${c.running}`)}${chip('cfilter', 'stopped', `Stopped ${c.stopped}`)}${chip('cfilter', 'unhealthy', 'Problems')}
      <span class="sp"></span>${chip('csort', 'cpu', 'CPU')}${chip('csort', 'mem', 'Memory')}${chip('csort', 'name', 'Name')}</div>
    <div class="scroll list" data-sk="containers">${rows || '<div class="empty">No containers here</div>'}</div></div>`;
}

function containerSheet(s, id) {
  const x = (s.containers || []).find((c) => c.id === id);
  if (!x) return `<div class="sh-head"><div class="sh-t"><b>Gone</b></div><button class="x" data-close>${icon('close')}</button></div><div class="empty">This container no longer exists.</div>`;
  const running = x.state === 'running';
  const btn = (verb, label, ic, cls = '', confirm = false) => {
    const key = `c:${x.id}:${verb}`;
    const on = armed(key);
    return `<button class="abtn ${cls} ${on ? 'armed' : ''} ${ui.busy[key] ? 'busy' : ''}" data-cact="${verb}" data-id="${esc(x.id)}" data-confirm="${confirm ? 1 : ''}">${icon(ic)}<span>${on ? 'Tap again' : label}</span></button>`;
  };
  const actions = running
    ? btn('stop', 'Stop', 'stop', 'danger', true) + btn('restart', 'Restart', 'restart', '', true) + btn('pause', 'Pause', 'pause')
    : x.state === 'paused' ? btn('resume', 'Resume', 'play', 'go') + btn('stop', 'Stop', 'stop', 'danger', true)
      : btn('start', 'Start', 'play', 'go');
  const sec = (s.findings || []).filter((f) => f.id === x.id);
  const memMax = x.memLimit || ((s.daemon && s.daemon.memTotal) || 1);
  const ncpu = x.cpuLimit || (s.daemon && s.daemon.cpus) || 1;
  const facts = [
    ['Image', esc(x.image)], ['Status', esc(x.status)], x.health ? ['Health', esc(x.health)] : null,
    ['Restarts', `${x.restarts || 0}${x.restartPolicy ? ` · policy ${esc(x.restartPolicy)}` : ''}`],
    ['Limits', `${x.cpuLimit ? `${x.cpuLimit} CPU` : 'no CPU limit'} · ${x.memLimit ? bytes(x.memLimit, 0) : 'no memory limit'}`],
    x.ports.length ? ['Ports', x.ports.map((p) => `${esc(p.ip && p.ip !== '0.0.0.0' ? `${p.ip}:` : '')}${p.pub}→${p.priv}/${p.type}`).join(', ')] : null,
    x.networks.length ? ['Networks', esc(x.networks.join(', '))] : null,
    x.project ? ['Compose', `${esc(x.project)} · ${esc(x.service)}`] : null,
    ['ID', esc(x.short)],
  ].filter(Boolean);
  const ins = inspected[x.id];
  if (ins) {
    facts.splice(1, 0, ['Command', `<code>${esc(ins.cmd || '—')}</code>`]);
    facts.push(['User', esc(ins.user || 'root')]);
    if (ins.workdir) facts.push(['Workdir', `<code>${esc(ins.workdir)}</code>`]);
    facts.push(['Created', `${ago(ins.created)} ago`]);
  }
  const side = ins ? `
      ${ins.mounts.length ? `<div class="ct">MOUNTS · ${ins.mounts.length}</div><div class="mounts">${ins.mounts.map((m) => `<div class="mnt"><span class="pill ${m.type === 'volume' ? 'ok' : 'muted'}">${esc(m.type)}</span><code>${esc(m.source.length > 40 ? `…${m.source.slice(-38)}` : m.source)}</code><span class="arrow">→</span><code>${esc(m.dest)}</code>${m.rw ? '' : '<span class="pill">ro</span>'}</div>`).join('')}</div>` : ''}
      ${ins.env.length ? `<div class="ct">ENVIRONMENT · ${ins.env.length} <small>names only</small></div><div class="envs">${ins.env.map((e) => `<span>${esc(e)}</span>`).join('')}</div>` : ''}` : '<div class="empty">Reading details…</div>';
  return `<div class="sh-head"><i class="dot big ${stateCls(x)}"></i><div class="sh-t"><b>${esc(x.name)}</b><small>${esc(stateLabel(x))}${running ? ` · up ${uptime(x.startedAt)}` : ''}</small></div>
      <button class="abtn" data-logs="${esc(x.id)}">${icon('logs')}<span>Logs</span></button><button class="x" data-close>${icon('close')}</button></div>
    <div class="sh-body scroll" data-sk="csheet">
      <div class="acts">${actions}</div>
      ${running ? `<div class="gauges">
        <div class="g"><span>CPU</span><b>${pct(x.cpu)}</b>${bar(x.cpu / ncpu / 100, x.cpu / ncpu > 85 ? 'hot' : '')}<small>${x.cpuLimit ? `of ${x.cpuLimit} CPU` : `of ${ncpu} CPUs`}</small></div>
        <div class="g"><span>Memory</span><b>${bytes(x.mem)}</b>${bar(x.mem / memMax, x.mem / memMax > 0.85 ? 'hot' : '')}<small>${x.memLimit ? `of ${bytes(x.memLimit, 0)}` : 'no limit'}</small></div>
        <div class="g"><span>Network</span><b>↓ ${rate(x.rxRate)}</b><small>↑ ${rate(x.txRate)} · ${bytes(x.rx)} in</small></div>
        <div class="g"><span>Disk I/O</span><b>R ${rate(x.readRate)}</b><small>W ${rate(x.writeRate)} · ${x.pids} processes</small></div>
      </div>
      <div class="card sparkcard">${spark(x.spark, 'wide')}<div class="chart-x"><span>CPU, last ${Math.max(1, Math.round(((x.spark || []).length * 10) / 60))} min</span><span>now</span></div></div>` : ''}
      <div class="sh-cols"><div class="sh-col"><dl class="facts">${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
      ${sec.length ? `<div class="ct">CHECKS</div>${sec.map((f) => `<div class="frow ${f.sev}"><i class="sev ${f.sev}">${f.sev}</i><span>${esc(f.text)}</span></div>`).join('')}` : ''}</div>
      <div class="sh-col">${side}</div></div>
    </div>`;
}

// ---- Compose

function compose(s, lay) {
  const ps = s.projects || [];
  if (!ps.length) return '<div class="tabpane"><div class="empty big">No Compose projects found.<small>Containers started with docker compose show up here, grouped by project.</small></div></div>';
  const cards = ps.map((p) => {
    const b = (verb, label, ic, cls = '', confirm = false) => {
      const key = `p:${p.name}:${verb}`;
      return `<button class="abtn sm ${cls} ${armed(key) ? 'armed' : ''} ${ui.busy[key] ? 'busy' : ''}" data-pact="${verb}" data-name="${esc(p.name)}" data-confirm="${confirm ? 1 : ''}">${icon(ic)}<span>${armed(key) ? 'Tap again' : label}</span></button>`;
    };
    return `<section class="proj ${p.state}">
      <div class="ph"><i class="dot ${p.unhealthy ? 'bad' : p.state === 'running' ? 'running' : p.state === 'partial' ? 'paused' : 'exited'}"></i>
        <div class="pt"><b>${esc(p.name)}</b><small>${p.running}/${p.total} running · ${pct(p.cpu)} CPU · ${bytes(p.mem)}${p.unhealthy ? ` · <em>${p.unhealthy} unhealthy</em>` : ''}</small></div>
        <div class="pa">${p.running < p.total ? b('start', 'Up', 'play', 'go') : ''}${p.running ? b('restart', 'Restart', 'restart', '', true) + b('stop', 'Stop', 'stop', 'danger', true) : ''}<button class="abtn sm" data-plogs="${esc(p.name)}">${icon('logs')}<span>Logs</span></button></div></div>
      <div class="svcs">${p.services.map((v) => `<button class="svc ${v.state}" data-c="${esc(v.id)}"><i class="dot ${v.health === 'unhealthy' ? 'bad' : v.state}"></i><span>${esc(v.name)}</span><small>${v.state === 'running' ? pct(v.cpu) : esc(v.state)}</small></button>`).join('')}</div>
    </section>`;
  }).join('');
  return `<div class="tabpane"><div class="scroll list projs ${lay}" data-sk="compose">${cards}</div></div>`;
}

// ---- Storage

function storage(s) {
  const t = (s.df && s.df.totals) || null;
  const chip = (v, l) => `<button class="chip ${ui.storage === v ? 'on' : ''}" data-set="storage" data-v="${v}">${l}</button>`;
  let body = '';
  if (ui.storage === 'images') {
    const imgs = s.images || [];
    const unused = imgs.filter((i) => !i.containers);
    const rows = imgs.map((i) => {
      const tag = i.tags[0] || '<none>';
      const key = `pull:${tag}`;
      return `<div class="irow ${i.dangling ? 'dangling' : ''}"><span class="cn"><b>${esc(tag)}</b><small>${esc(i.short)}${i.tags.length > 1 ? ` · +${i.tags.length - 1} tags` : ''} · ${ago(i.created)} old</small></span>
        <span class="cv">${bytes(i.size)}</span><span class="pill ${i.dangling ? 'warn' : i.containers ? 'ok' : 'muted'}">${i.dangling ? 'dangling' : i.containers ? `in use · ${i.containers}` : 'unused'}</span>
        ${i.tags.length ? `<button class="abtn sm ${ui.busy[key] ? 'busy' : ''}" data-pull="${esc(tag)}">${icon('pull')}<span>${ui.busy[key] ? 'Pulling…' : 'Pull'}</span></button>` : '<span class="abtn sm ghost"></span>'}</div>`;
    }).join('');
    const pk = armed('prune:dangling'), pa = armed('prune:all');
    body = `<div class="tools sub"><span>${imgs.length} images · ${bytes(imgs.reduce((a, i) => a + i.size, 0))}</span><span class="sp"></span>
      <button class="abtn sm ${pk ? 'armed' : ''} ${ui.busy['prune:dangling'] ? 'busy' : ''}" data-prune="dangling">${icon('trash')}<span>${pk ? 'Tap again' : `Dangling (${imgs.filter((i) => i.dangling).length})`}</span></button>
      <button class="abtn sm danger ${pa ? 'armed' : ''} ${ui.busy['prune:all'] ? 'busy' : ''}" data-prune="all">${icon('trash')}<span>${pa ? 'Tap again' : `All unused (${unused.length})`}</span></button></div>
      <div class="scroll list" data-sk="images">${rows || '<div class="empty">No images</div>'}</div>`;
  } else if (ui.storage === 'volumes') {
    body = `<div class="scroll list" data-sk="volumes">${(s.volumes || []).map((v) => `<div class="irow"><span class="cn"><b>${esc(v.name.length > 30 ? `${v.name.slice(0, 14)}…` : v.name)}</b><small>${esc(v.driver)}${v.project ? ` · ${esc(v.project)}` : ''} · ${ago(v.created)} old</small></span>
      <span class="cv">${v.size >= 0 ? bytes(v.size) : '…'}</span><span class="pill ${v.users.length ? 'ok' : 'muted'}">${v.users.length ? esc(v.users.slice(0, 2).join(', ')) + (v.users.length > 2 ? ` +${v.users.length - 2}` : '') : 'not mounted'}</span></div>`).join('') || '<div class="empty">No volumes</div>'}</div>`;
  } else {
    body = `<div class="scroll list" data-sk="networks">${(s.networks || []).map((n) => `<div class="irow"><span class="cn"><b>${esc(n.name)}</b><small>${esc(n.driver)} · ${esc(n.scope)}${n.internal ? ' · internal' : ''}${n.subnet ? ` · ${esc(n.subnet)}` : ''}</small></span>
      <span class="cv">${n.containers.length}</span><span class="pill ${n.containers.length ? 'ok' : 'muted'}">${n.containers.length ? esc(n.containers.slice(0, 3).join(', ')) + (n.containers.length > 3 ? ` +${n.containers.length - 3}` : '') : n.builtin ? 'built in' : 'unused'}</span></div>`).join('') || '<div class="empty">No networks</div>'}</div>`;
  }
  let df = '<div class="dfkey">Measuring disk use…</div>';
  if (t) {
    const parts = [['images', t.images, 'Images'], ['containers', t.containers, 'Containers'], ['volumes', t.volumes, 'Volumes'], ['cache', t.cache, 'Build cache']];
    const all = parts.reduce((a, p) => a + p[1], 0) || 1;
    df = `<div class="dfbar">${parts.map(([k, v]) => `<i class="${k}" style="flex-grow:${(v / all).toFixed(4)}"></i>`).join('')}</div>
      <div class="dfkey">${parts.map(([k, v, l]) => `<span><i class="k ${k}"></i>${l} <b>${bytes(v)}</b></span>`).join('')}<span class="rc">reclaimable <b>${bytes((t.imagesReclaim || 0) + (t.volumesReclaim || 0))}</b></span></div>`;
  }
  return `<div class="tabpane"><div class="dfwrap">${df}</div>
    <div class="tools">${chip('images', `Images ${(s.images || []).length}`)}${chip('volumes', `Volumes ${(s.volumes || []).length}`)}${chip('networks', `Networks ${(s.networks || []).length}`)}</div>${body}</div>`;
}

// ---- Diagnostics

function diagnostics(s) {
  const chip = (v, l) => `<button class="chip ${ui.diag === v ? 'on' : ''}" data-set="diag" data-v="${v}">${l}</button>`;
  const sec = M.security(s);
  let body = '';
  if (ui.diag === 'health') {
    const runningIds = new Set((s.containers || []).filter((c) => c.state === 'running').map((c) => c.id));
    body = `<div class="secsum"><div class="score s${sec.score >= 85 ? 'ok' : sec.score >= 60 ? 'mid' : 'bad'}"><b>${sec.score}</b><small>/ 100</small></div>
        <div class="sevs"><span class="sev high">${sec.by.high} high</span><span class="sev medium">${sec.by.medium} medium</span><span class="sev low">${sec.by.low} low</span><span class="sev info">${sec.by.info} info</span>
        <small>on ${sec.running} running container${sec.running === 1 ? '' : 's'}; stopped ones are listed after, dimmed</small></div></div>
      <div class="scroll list" data-sk="health">${sec.findings.map((f) => `<button class="frow ${f.sev} ${runningIds.has(f.id) ? '' : 'stopped'}" data-c="${esc(f.id)}"><i class="sev ${f.sev}">${f.sev}</i><b>${esc(f.name)}</b><span>${esc(f.text)}</span></button>`).join('') || '<div class="empty">Nothing to report</div>'}</div>`;
  } else if (ui.diag === 'events') {
    const evs = (s.events || []).filter((e) => ui.evsev === 'all' || e.sev !== 'info');
    body = `<div class="tools sub"><button class="chip ${ui.evsev === 'all' ? 'on' : ''}" data-set="evsev" data-v="all">All</button><button class="chip ${ui.evsev === 'warn' ? 'on' : ''}" data-set="evsev" data-v="warn">Problems</button><span class="sp"></span><small class="muted">live from the daemon</small></div>
      <div class="scroll list" data-sk="events">${evs.map((e) => `<div class="erow ${e.sev}"><i class="dot ${e.sev}"></i><span class="t">${new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span><span class="ty">${esc(e.type)}</span><span class="n">${esc(e.name)}</span><span class="tx">${esc(e.text)}</span></div>`).join('') || '<div class="empty">No events since the monitor started</div>'}</div>`;
  } else if (ui.diag === 'alerts') {
    body = `<div class="tools sub"><small class="muted">CPU above ${props.cpuAlert || 90}% · memory above ${props.memAlert || 90}% of its limit · crashes · out of memory · unhealthy${props.notify !== false ? ' · also as panel notifications' : ''}</small><span class="sp"></span>${(s.alerts || []).length ? '<button class="abtn sm" data-clear-alerts>Clear</button>' : ''}</div>
      <div class="scroll list" data-sk="alerts">${(s.alerts || []).map((a) => `<div class="arow ${a.sev}">${icon('bell')}<span class="cn"><b>${esc(a.title)}</b><small>${esc(a.text)}</small></span><span class="t">${ago(a.t)}</span></div>`).join('') || '<div class="empty">No alerts. All quiet.</div>'}</div>`;
  } else {
    const ncpu = (s.daemon && s.daemon.cpus) || 1;
    const mt = (s.host && s.host.memTotal) || 1;
    const rs = (s.containers || []).filter((c) => c.restarts > 0).sort((a, b) => b.restarts - a.restarts).slice(0, 6);
    const hist = (s.history || []).map((p) => ({ ...p, cpuM: p.cpu / ncpu }));
    body = `<div class="scroll list hgrid" data-sk="history">
      <div class="card">${chart(hist, 'cpuM', 'hostCpu', { label: 'CPU · CONTAINERS / HOST', fmt: (v) => pct(v), max: 100 })}</div>
      <div class="card">${chart(hist, 'mem', 'hostMem', { label: 'MEMORY · CONTAINERS / HOST', fmt: (v) => bytes(v), max: mt })}</div>
      <div class="card">${chart(hist, 'rx', 'tx', { label: 'NETWORK · IN / OUT', fmt: (v) => rate(v) })}</div>
      <div class="card"><div class="ct">${rs.length ? 'RESTARTS' : 'UPTIME'}</div>${(rs.length ? rs : M.filterContainers(s.containers, { filter: 'running', sort: 'name' }).slice(0, 6)).map((c) => `<div class="trow"><i class="dot ${stateCls(c)}"></i><span class="n">${esc(c.name)}</span><span class="v">${c.restarts || 0} restarts</span><span class="v2">${c.state === 'running' ? `up ${uptime(c.startedAt)}` : esc(c.state)}</span></div>`).join('') || '<div class="empty">No containers</div>'}</div>
    </div>`;
  }
  return `<div class="tabpane"><div class="tools">${chip('health', `Health & security${sec.live.length ? ` <b class="badge ${sec.by.high ? 'warn' : ''}">${sec.live.length}</b>` : ''}`)}${chip('events', 'Events')}${chip('alerts', `Alerts${(s.alerts || []).length ? ` <b class="badge warn">${s.alerts.length}</b>` : ''}`)}${chip('history', 'History')}</div>${body}</div>`;
}

// ---- Small tiles: counts and totals; a tap opens the Containers tab.

function mini(s) {
  const c = M.counts(s);
  const t = M.totals(s);
  const ncpu = (s.daemon && s.daemon.cpus) || 1;
  return `<div class="dkmini">${icon('whale', 'whale')}
    <span class="mn"><b>${c.running}</b><small>of ${c.total} running</small></span>
    ${c.unhealthy ? `<span class="mbad">${c.unhealthy} unhealthy</span>` : ''}
    <span class="mm"><span>CPU <b>${pct(t.cpu / ncpu)}</b></span><span>RAM <b>${bytes(t.mem)}</b></span></span></div>`;
}

function offline(s) {
  return `<div class="offline">${icon('whale', 'whale big')}<b>Docker is not reachable</b><small>${esc((s && s.error) || 'Waiting for the daemon…')}</small>
    <small class="muted">${esc((s && s.socket) || '/var/run/docker.sock')}</small></div>`;
}

// Scroll positions survive redraws.
function keepScroll(root, fn) {
  const pos = {};
  for (const el of root.querySelectorAll('[data-sk]')) pos[el.dataset.sk] = el.scrollTop;
  fn();
  for (const el of root.querySelectorAll('[data-sk]')) if (pos[el.dataset.sk]) el.scrollTop = pos[el.dataset.sk];
}

function render() {
  const s = S();
  const lay = layout();
  const view = VIEW();
  document.body.className = `dk theme-${props.theme || 'harbor'} lay-${lay} view-${view}`;
  document.body.style.setProperty('--dk-accent', props.accent || '#2496ed');
  document.body.style.setProperty('--dk-k', String((Number(props.textSize) || 100) / 100));
  if (!tab) tab = 'overview';
  keepScroll(app, () => {
    if (!s) { app.innerHTML = `<div class="offline">${icon('whale', 'whale big')}<b>Connecting to Docker…</b></div>`; return; }
    if (!s.available) { app.innerHTML = offline(s); return; }
    if (view !== 'full') { app.innerHTML = DV.draw(view, s); return; }
    if (lay === 'mini') { app.innerHTML = mini(s); return; }
    const pane = { overview, containers, compose, storage, diagnostics }[tab] || overview;
    app.innerHTML = `${header(s, lay)}<main class="pane">${pane(s, lay)}</main>`;
  });
  if (view !== 'full') DV.after(view);
}

// ---------------------------------------------------------------- sheets

function renderSheet() {
  if (!openSheet) { sheet.hidden = true; sheet.innerHTML = ''; return; }
  const s = S();
  if (!s) return;
  sheet.hidden = false;
  keepScroll(sheet, () => {
    if (openSheet.kind === 'container') sheet.innerHTML = `<div class="sh">${containerSheet(s, openSheet.id)}</div>`;
    else if (openSheet.kind === 'list') sheet.innerHTML = `<div class="sh">${listSheet(s)}</div>`;
    else if (openSheet.kind === 'logs' && logs) sheet.innerHTML = `<div class="sh logs">${logsSheet(s)}</div>`;
  });
  if (openSheet.kind === 'logs' && logs && logs.follow && logs.stick) {
    const box = sheet.querySelector('.loglines');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

function logsSheet(s) {
  const title = logs.project ? `${logs.project} (Compose)` : ((s.containers || []).find((c) => c.id === logs.id) || {}).name || 'logs';
  const shown = M.filterLogs(logs.lines, { level: logs.level, query: logs.query });
  const errs = logs.lines.filter((l) => l.level === 'error').length;
  const warns = logs.lines.filter((l) => l.level === 'warn').length;
  const lv = (v, l) => `<button class="chip ${logs.level === v ? 'on' : ''}" data-loglevel="${v}">${l}</button>`;
  const q = logs.query ? new RegExp(esc(logs.query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null;
  const mark = (t) => (q ? esc(t).replace(q, (m) => `<mark>${m}</mark>`) : esc(t));
  const time = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '');
  return `<div class="sh-head">${icon('logs')}<div class="sh-t"><b>${esc(title)}</b><small>${logs.lines.length} lines · ${errs} errors · ${warns} warnings</small></div>
      <button class="abtn ${logs.follow ? 'on' : ''}" data-follow>${icon('live')}<span>${logs.follow ? 'Live' : 'Paused'}</span></button>
      <button class="abtn" data-savelogs>${icon('download')}<span>Save</span></button><button class="x" data-close>${icon('close')}</button></div>
    <div class="tools">${lv('all', 'All')}${lv('warn', `Warnings + errors ${warns + errs}`)}${lv('error', `Errors ${errs}`)}<span class="sp"></span>
      <label class="search">${icon('search')}<input id="logq" placeholder="Search" value="${esc(logs.query)}" autocomplete="off" spellcheck="false"></label></div>
    <div class="loglines scroll" data-sk="loglines">${shown.map((l) => `<div class="ll ${l.level}"><span class="lt">${time(l.t)}</span>${l.source ? `<span class="ls">${esc(l.source)}</span>` : ''}<span class="lx">${mark(l.text)}</span></div>`).join('') || '<div class="empty">No lines match</div>'}</div>`;
}

// A counter on the Overview widget opens the containers it counts.
function listSheet(s) {
  const titles = { running: 'Running', stopped: 'Stopped', unhealthy: 'Problems', all: 'All containers' };
  return `<div class="sh-head">${icon('box')}<div class="sh-t"><b>${titles[ui.cfilter] || 'Containers'}</b><small>Tap one for details, actions and logs</small></div><button class="x" data-close>${icon('close')}</button></div>
    ${containers(s, layout() === 'full' ? 'full' : 'compact')}`;
}

async function loadInspect(id) {
  const s = S();
  if (s && s.demo) {
    const c = (s.containers || []).find((x) => x.id === id) || {};
    inspected[id] = { cmd: c.image && c.image.startsWith('postgres') ? 'docker-entrypoint.sh postgres' : '/app/bin/server --port 8080', user: c.name === 'prometheus' ? 'root' : 'app', workdir: '/app', created: c.created,
      env: ['PATH', 'TZ', 'LOG_LEVEL', 'DATABASE_URL', 'REDIS_URL'], mounts: c.project === 'shop' ? [{ type: 'volume', source: 'shop_pgdata', dest: '/var/lib/postgresql/data', rw: true }, { type: 'bind', source: '~/src/shop/config', dest: '/app/config', rw: false }] : [] };
  } else {
    try { inspected[id] = await edgeline.call('docker.inspect', { id }); } catch { return; }
  }
  if (openSheet && openSheet.kind === 'container' && openSheet.id === id) renderSheet();
}

async function openLogs(id, project) {
  stopLogs();
  logs = { id, project, lines: [], level: 'all', query: '', follow: true, stick: true, at: 0, timer: null };
  openSheet = { kind: 'logs' };
  renderSheet();
  await pullLogs(true);
  if (logs) logs.timer = setInterval(() => { if (logs && logs.follow) pullLogs(false); }, 2000);
}
async function pullLogs(first) {
  if (!logs) return;
  const s = S();
  let r;
  if (s && s.demo) r = first ? M.demoLogs(logs.project || 'shop-api') : null;
  else {
    try { r = await edgeline.call('docker.logs', { id: logs.id, project: logs.project, tail: first ? 400 : 200, since: first ? 0 : logs.at }); } catch (e) {
      if (first) edgeline.toast(e.message || String(e));
      return;
    }
  }
  if (!logs || !r) return;
  const box = sheet.querySelector('.loglines');
  logs.stick = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  logs.lines = logs.lines.concat(r.lines || []).slice(-2000);
  if (r.lines && r.lines.length) logs.at = r.lines[r.lines.length - 1].t || r.at;
  else if (first) logs.at = r.at;
  if (first || (r.lines && r.lines.length)) renderSheet();
}
function stopLogs() { if (logs && logs.timer) clearInterval(logs.timer); logs = null; }
function closeSheet() { stopLogs(); openSheet = null; renderSheet(); }

// ---------------------------------------------------------------- input

// A finger on the panel arrives as touch, which scrolls lists by itself. A
// mouse (or a pen) does not: drag the lists by hand, and a drag is not a tap.
let drag = null;
let dragged = false;
document.addEventListener('pointerdown', (e) => {
  dragged = false;
  if (e.pointerType === 'touch') { drag = null; return; }
  const el = e.target.closest('.scroll');
  drag = el && !e.target.closest('input') ? { el, y: e.clientY, top: el.scrollTop, moved: false } : null;
});
document.addEventListener('pointermove', (e) => {
  if (!drag || !(e.buttons & 1)) return;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.abs(dy) < 8) return;
  drag.moved = true;
  dragged = true;
  drag.el.scrollTop = drag.top - dy;
});
document.addEventListener('pointerup', () => { drag = null; });

const PAST = { start: 'Started', stop: 'Stopped', restart: 'Restarted', pause: 'Paused', resume: 'Resumed' };

document.addEventListener('click', async (e) => {
  if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); return; }
  if (e.target.closest('.dkmini')) {
    if (VIEW() === 'full') tab = 'containers';
    else { ui.cfilter = 'all'; openSheet = { kind: 'list' }; renderSheet(); }
    return;
  }
  const b = e.target.closest('button');
  if (!b) return;
  const s = S();
  const d = b.dataset;
  if (d.tab) { tab = d.tab; render(); return; }
  if (d.go) {
    tab = d.go;
    if (d.filter) ui.cfilter = d.filter;
    if (d.storage) ui.storage = d.storage;
    if (d.diag) ui.diag = d.diag;
    render();
    return;
  }
  if (d.set) { ui[d.set] = d.v; render(); renderSheet(); return; }
  if (d.list) { ui.cfilter = d.list; openSheet = { kind: 'list' }; renderSheet(); return; }
  if (DV.onClick(d)) return;
  if (d.c) {
    stopLogs();
    openSheet = { kind: 'container', id: d.c };
    renderSheet();
    loadInspect(d.c);
    return;
  }
  if (d.close !== undefined) { closeSheet(); return; }
  if (d.logs) { openLogs(d.logs, ''); return; }
  if (d.plogs) { openLogs('', d.plogs); return; }
  if (d.cact) {
    const key = `c:${d.id}:${d.cact}`;
    if (d.confirm && !armed(key)) { arm(key); return; }
    delete ui.armed[key];
    const ok = await act('docker.container', { id: d.id, verb: d.cact }, key);
    if (ok) edgeline.toast(PAST[d.cact] || 'Done');
    return;
  }
  if (d.pact) {
    const key = `p:${d.name}:${d.pact}`;
    if (d.confirm && !armed(key)) { arm(key); return; }
    delete ui.armed[key];
    const r = await act('docker.project', { name: d.name, verb: d.pact }, key);
    if (r) edgeline.toast(`${d.name}: ${PAST[d.pact].toLowerCase()} ${r.done} container${r.done === 1 ? '' : 's'}`);
    return;
  }
  if (d.pull) {
    const r = await act('docker.pull', { image: d.pull }, `pull:${d.pull}`);
    if (r) edgeline.toast(r.updated ? `${r.image}: a newer image was pulled` : `${r.image} is up to date`, { timeoutMs: 4000 });
    return;
  }
  if (d.prune) {
    const key = `prune:${d.prune}`;
    if (!armed(key)) { arm(key); return; }
    delete ui.armed[key];
    const r = await act('docker.pruneImages', { all: d.prune === 'all' }, key);
    if (r) edgeline.toast(`Removed ${r.removed} image${r.removed === 1 ? '' : 's'}, freed ${bytes(r.reclaimed)}`, { timeoutMs: 4000 });
    return;
  }
  if (d.clearAlerts !== undefined) { await act('docker.clearAlerts', {}); return; }
  if (d.follow !== undefined && logs) { logs.follow = !logs.follow; if (logs.follow) pullLogs(false); renderSheet(); return; }
  if (d.savelogs !== undefined && logs) {
    if (s && s.demo) { edgeline.toast('Sample data: nothing was saved'); return; }
    const r = await act('docker.saveLogs', { id: logs.id, project: logs.project });
    if (r) edgeline.toast(`Saved ${r.lines} lines to ${r.file.replace(/^.*\/Downloads\//, 'Downloads/')}`, { timeoutMs: 5000 });
    return;
  }
  if (d.loglevel && logs) { logs.level = d.loglevel; renderSheet(); }
}, true);

sheet.addEventListener('input', (e) => {
  if (e.target.id !== 'logq' || !logs) return;
  logs.query = e.target.value;
  const pos = e.target.selectionStart;
  renderSheet();
  const inp = document.getElementById('logq');
  if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openSheet) closeSheet(); });

// ---------------------------------------------------------------- start

let thresholdsKey = '';
function pushThresholds() {
  // Only tiles that show the alert settings set them: a focused widget
  // without them must not reset another tile's choice to the defaults.
  if (VIEW() !== 'full' && VIEW() !== 'events') return;
  const key = `${props.cpuAlert}|${props.memAlert}|${props.notify}`;
  if (key === thresholdsKey || props.demo || edgeline.isPreview()) return;
  thresholdsKey = key;
  edgeline.call('docker.setThresholds', { cpu: props.cpuAlert || 90, mem: props.memAlert || 90, notify: props.notify !== false }).catch(() => {});
}

edgeline.ready(() => {
  props = edgeline.props();
  tab = props.tab || 'overview';
  DV.applyProps(props);
  edgeline.onProps((p) => {
    if (p.tab !== props.tab) tab = p.tab || 'overview';
    props = p;
    DV.applyProps(p);
    demo = null;
    pushThresholds();
    render();
    renderSheet();
  });
  edgeline.subscribe('docker', (s) => {
    live = s;
    render();
    if (openSheet && openSheet.kind === 'container') renderSheet();
  });
  // Ask now (that starts the provider), then every 20 s while shown: the
  // provider stops polling when no tile has asked for a while.
  const ping = () => {
    if (!edgeline.visible() && !edgeline.isPreview()) return;
    edgeline.call('docker.state', {}).then((s) => { if (s && !live) { live = s; render(); } }).catch(() => {});
  };
  ping();
  setInterval(ping, 20000);
  pushThresholds();
  render();
});
window.addEventListener('resize', () => render());
