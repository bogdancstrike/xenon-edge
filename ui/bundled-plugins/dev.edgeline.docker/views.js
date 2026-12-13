// Docker Monitor: the focused widgets (manifest "widgets"). Each is a view of
// the same page, picked by props.view: overview, containers, container,
// compose, logs, events. The full monitor (no view) is drawn by main.js.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Loaded before main.js; the helpers used here (icon, spark, chart, bar, act,
// armed, ui, S, stateCls…) are main.js globals, looked up when a view draws.
'use strict';

const DV = (function () {
  const vt = { id: '', lines: [], at: 0, timer: null, level: 'all', follow: true, stick: true, demoTick: 0 };
  const hist = {};          // container id -> { at, points } from docker.inspect
  const seen = {};          // the props a view last applied (to notice changes)

  const clamp01 = (f) => Math.max(0, Math.min(1, Number(f) || 0));
  const W = () => window.innerWidth;
  const H = () => window.innerHeight;

  // A container by name, Compose service, id or part of a name; empty: the busiest.
  function pick(s, want) {
    const cs = (s && s.containers) || [];
    const q = String(want || '').trim().toLowerCase();
    if (q) {
      return cs.find((c) => c.name.toLowerCase() === q) || cs.find((c) => (c.service || '').toLowerCase() === q)
        || cs.find((c) => c.short === q || c.id.startsWith(q)) || cs.find((c) => c.name.toLowerCase().includes(q)) || null;
    }
    return M.filterContainers(cs, { filter: 'running', sort: 'cpu' })[0] || cs[0] || null;
  }

  function ring(frac, cls = '') {
    const r = 42;
    const c = 2 * Math.PI * r;
    return `<svg class="vring ${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="${r}"/>`
      + `<circle class="val" cx="50" cy="50" r="${r}" stroke-dasharray="${(clamp01(frac) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/></svg>`;
  }
  function gauge(frac, big, label, sub) {
    const hot = frac > 0.85 ? 'hot' : frac > 0.65 ? 'warm' : '';
    return `<div class="vg ${hot}">${ring(frac)}<div class="vgv"><b>${big}</b><span>${esc(label)}</span></div>${sub ? `<small>${sub}</small>` : ''}</div>`;
  }
  function head(ic, title, sub, right = '') {
    return `<div class="vh">${icon(ic, ic === 'whale' ? 'whale' : 'vhi')}<div class="vht"><b>${esc(title)}</b>${sub ? `<small>${sub}</small>` : ''}</div><span class="sp"></span>${right}</div>`;
  }
  function chip(key, v, label) {
    return `<button class="chip ${ui[key] === v ? 'on' : ''}" data-set="${key}" data-v="${v}">${label}</button>`;
  }
  // A container button that needs a second tap for stop and restart.
  function cbtn(x, verb, label, ic, cls, confirm, iconOnly) {
    const key = `c:${x.id}:${verb}`;
    const on = armed(key);
    return `<button class="abtn sm ${cls} ${on ? 'armed' : ''} ${ui.busy[key] ? 'busy' : ''} ${iconOnly && !on ? 'ico' : ''}" data-cact="${verb}" data-id="${esc(x.id)}" data-confirm="${confirm ? 1 : ''}" title="${label}">${icon(ic)}${iconOnly && !on ? '' : `<span>${on ? 'Tap again' : label}</span>`}</button>`;
  }
  function actionsFor(x, iconOnly) {
    if (x.state === 'running') return cbtn(x, 'restart', 'Restart', 'restart', '', true, iconOnly) + cbtn(x, 'stop', 'Stop', 'stop', 'danger', true, iconOnly);
    if (x.state === 'paused') return cbtn(x, 'resume', 'Resume', 'play', 'go', false, iconOnly) + cbtn(x, 'stop', 'Stop', 'stop', 'danger', true, iconOnly);
    if (x.state === 'restarting') return cbtn(x, 'stop', 'Stop', 'stop', 'danger', true, iconOnly);
    return cbtn(x, 'start', 'Start', 'play', 'go', false, iconOnly);
  }
  const problems = (s) => M.filterContainers(s.containers, { filter: 'unhealthy' }).length;

  // ---------------------------------------------------------------- Overview

  function overview(s) {
    if (H() < 150 || W() < 400) return mini(s);
    const c = M.counts(s);
    const t = M.totals(s);
    const h = s.host || {};
    const d = s.daemon || {};
    const ncpu = d.cpus || h.ncpu || 1;
    const memTotal = h.memTotal || d.memTotal || 1;
    const bad = problems(s);
    const stat = (n, l, cls, filter) => `<button class="vstat ${cls}" data-list="${filter}"><b>${n}</b><span>${l}</span></button>`;
    const stats = `<div class="vstats">${stat(c.running, 'running', 'run', 'running')}${stat(c.stopped, 'stopped', c.stopped ? 'stop' : 'muted', 'stopped')}`
      + `${stat(c.paused + c.restarting, c.restarting ? 'paused · restarting' : 'paused', c.paused + c.restarting ? 'pause' : 'muted', 'all')}${stat(bad, 'problems', bad ? 'bad' : 'muted', 'unhealthy')}</div>`;
    const gauges = `<div class="vgauges">${gauge(t.cpu / ncpu / 100, pct(t.cpu / ncpu), 'CPU', `host ${pct(h.cpu || 0)} · ${ncpu} CPUs`)}`
      + `${gauge(t.mem / memTotal, bytes(t.mem), 'Memory', `host ${bytes(h.memUsed || 0)} of ${bytes(memTotal)}`)}</div>`;
    const tall = H() >= 330;
    const row = W() / H() >= 2.1;
    let foot = '';
    if (tall) {
      const hst = (s.history || []).map((p) => ({ ...p, cpuM: p.cpu / ncpu }));
      const peak = Math.max(0, ...hst.map((p) => Math.max(p.cpuM, p.hostCpu || 0)));
      const top = Math.min(100, Math.max(10, Math.ceil((peak * 1.25) / 10) * 10));
      foot = `<div class="card vchart">${chart(hst, 'cpuM', 'hostCpu', { label: `CPU · CONTAINERS / HOST · 0–${top}%`, fmt: (v) => pct(v), max: top })}</div>`;
    }
    const sub = `v${esc(d.version || '?')} · ↓${rate(t.rx)} ↑${rate(t.tx)}${s.demo ? ' · sample' : ''}`;
    return `<div class="vview vo ${row ? 'row' : 'col'} ${tall ? 'tall' : ''}">${H() >= 220 ? head('whale', 'Docker', sub) : ''}
      <div class="vo-main">${stats}${gauges}</div>${foot}</div>`;
  }

  // -------------------------------------------------------------- Containers

  function containers(s) {
    const narrow = W() < 640;
    const wide = W() >= 1000;
    const c = M.counts(s);
    const list = M.filterContainers(s.containers, { filter: ui.vfilter, sort: ui.vsort, showStopped: props.showStopped !== false });
    const rows = list.map((x) => {
      const run = x.state === 'running';
      const mid = run
        ? `${wide ? spark(x.spark, 'mini') : ''}<span class="vnum"><b>${x.cpuReady === false ? '—' : pct(x.cpu)}</b><small>CPU · 100%/core</small></span>`
          + `<span class="vnum"><b>${bytes(x.mem)}</b><small>${x.memLimit ? `of ${bytes(x.memLimit, 0)}` : 'memory'}</small></span>`
          + `${narrow ? '' : `<span class="vnum dim"><b>${uptime(x.startedAt)}</b><small>up</small></span>`}`
        : `<span class="vst">${esc(stateLabel(x))}${narrow ? '' : ` · ${esc((x.status || '').replace(/^Exited \(\d+\) /, ''))}`}</span>`;
      return `<div class="vrow ${stateCls(x)} ${run ? '' : 'off'}">
        <button class="vname" data-c="${esc(x.id)}"><i class="dot ${stateCls(x)}"></i><span class="cn"><b>${esc(x.name)}</b><small>${x.project ? `<em>${esc(x.project)}</em> ` : ''}${esc(x.image)}</small></span></button>
        <div class="vmid">${mid}</div><div class="vacts">${actionsFor(x, narrow)}${wide ? `<button class="abtn sm ico" data-logs="${esc(x.id)}" title="Logs">${icon('logs')}</button>` : ''}</div></div>`;
    }).join('');
    const bad = problems(s);
    const tools = `<div class="tools vtools">${icon('box', 'vhi')}${chip('vfilter', 'all', `All ${c.total}`)}${chip('vfilter', 'running', `Running ${c.running}`)}`
      + `${chip('vfilter', 'stopped', `Stopped ${c.stopped}`)}${chip('vfilter', 'unhealthy', `Problems${bad ? ` <b class="badge warn">${bad}</b>` : ''}`)}`
      + `${narrow ? '' : `<span class="sp"></span>${chip('vsort', 'cpu', 'CPU')}${chip('vsort', 'mem', 'Memory')}${chip('vsort', 'name', 'Name')}`}</div>`;
    return `<div class="vview vc ${narrow ? 'narrow' : ''}">${tools}<div class="scroll list" data-sk="vlist">${rows || '<div class="empty">No containers here</div>'}</div></div>`;
  }

  // ---------------------------------------------------- One container's stats

  function history(s, x) {
    if (s.demo || !x || x.state !== 'running') return;
    const hst = hist[x.id];
    if (hst && Date.now() - hst.at < 30000) return;
    hist[x.id] = { at: Date.now(), points: (hst && hst.points) || null };
    edgeline.call('docker.inspect', { id: x.id }).then((r) => {
      if (r && Array.isArray(r.history)) { hist[x.id].points = r.history; render(); }
    }).catch(() => {});
  }

  function container(s) {
    const x = pick(s, props.container);
    if (!x) {
      const want = String(props.container || '').trim();
      return `<div class="offline">${icon('box', 'whale big')}<b>${want ? `No container called “${esc(want)}”` : 'No containers yet'}</b>
        <small>${want ? 'Check the name in this widget’s settings. Empty shows the busiest one.' : 'Start one and it shows up here.'}</small></div>`;
    }
    history(s, x);
    const run = x.state === 'running';
    const d = s.daemon || {};
    const ncpu = x.cpuLimit || d.cpus || 1;
    const memMax = x.memLimit || (s.host && s.host.memTotal) || d.memTotal || 1;
    const small = H() < 200 || W() < 420;
    const iconOnly = W() < 560;
    const auto = !String(props.container || '').trim();
    const top = `<div class="vch"><i class="dot big ${stateCls(x)}"></i><button class="vct" data-c="${esc(x.id)}"><b>${esc(x.name)}</b>
        <small>${esc(stateLabel(x))}${run ? ` · up ${uptime(x.startedAt)}` : ''}${small ? '' : ` · ${esc(x.image)}`}${auto && run && !small ? ' · busiest' : ''}</small></button>
        <span class="sp"></span><div class="vacts">${actionsFor(x, iconOnly)}${small ? '' : `<button class="abtn sm ico" data-logs="${esc(x.id)}" title="Logs">${icon('logs')}</button>`}</div></div>`;
    if (!run) {
      return `<div class="vview vct1">${top}<div class="vidle">${icon('box', 'whale big')}<b>${esc(stateLabel(x))}</b><small>${esc(x.status || '')}</small>
        ${x.restarts ? `<small>${x.restarts} restarts · policy ${esc(x.restartPolicy || 'no')}</small>` : ''}</div></div>`;
    }
    const gauges = `<div class="vgauges">${gauge(x.cpu / ncpu / 100, x.cpuReady === false ? '—' : pct(x.cpu), 'CPU · 100%/core', x.cpuLimit ? `of ${x.cpuLimit} CPU` : `of ${ncpu} CPUs`)}`
      + `${gauge(x.mem / memMax, bytes(x.mem), 'Memory', x.memLimit ? `of ${bytes(x.memLimit, 0)}` : 'no limit')}</div>`;
    if (small) return `<div class="vview vct1 small">${top}${gauges}</div>`;
    const fact = (k, v, sub) => `<div class="vf"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const facts = `<div class="vfacts">${fact('Network', `↓ ${rate(x.rxRate)}`, `↑ ${rate(x.txRate)}`)}${fact('Disk', `R ${rate(x.readRate)}`, `W ${rate(x.writeRate)}`)}`
      + `${fact('Processes', x.pids || 0)}${fact('Restarts', x.restarts || 0, x.health ? `health: ${esc(x.health)}` : '')}</div>`;
    const pts = (hist[x.id] && hist[x.id].points) || (x.spark || []).map((cpu) => ({ cpu }));
    const wantChart = W() >= 700 || H() >= 330;
    const ch = wantChart ? `<div class="card vchart">${chart(pts, 'cpu', null, { label: 'CPU', fmt: (v) => pct(v) })}</div>` : '';
    return `<div class="vview vct1 ${W() / H() >= 1.8 ? 'row' : 'col'}">${top}<div class="vct-body">${gauges}${ch}${facts}</div></div>`;
  }

  // ----------------------------------------------------------------- Compose

  function compose(s) {
    const want = String(props.project || '').trim().toLowerCase();
    const ps = (s.projects || []).filter((p) => !want || p.name.toLowerCase() === want);
    if (want && ps.length === 1) return project(ps[0]);
    if (!ps.length) {
      return `<div class="vview"><div class="empty big">${want ? `No Compose project called “${esc(props.project)}”.` : 'No Compose projects found.'}<small>Containers started with docker compose show up here, grouped by project.</small></div></div>`;
    }
    const run = ps.reduce((a, p) => a + p.running, 0);
    const all = ps.reduce((a, p) => a + p.total, 0);
    const lay = W() >= 1000 ? 'full' : 'compact';
    const body = window.compose({ ...s, projects: ps }, lay);
    return `<div class="vview vcomp">${H() >= 230 ? head('layers', 'Compose', `${ps.length} project${ps.length === 1 ? '' : 's'} · ${run}/${all} running`) : ''}${body}</div>`;
  }

  function project(p) {
    const b = (verb, label, ic, cls = '', confirm = false) => {
      const key = `p:${p.name}:${verb}`;
      return `<button class="abtn sm ${cls} ${armed(key) ? 'armed' : ''} ${ui.busy[key] ? 'busy' : ''}" data-pact="${verb}" data-name="${esc(p.name)}" data-confirm="${confirm ? 1 : ''}">${icon(ic)}<span>${armed(key) ? 'Tap again' : label}</span></button>`;
    };
    const s = S();
    const byId = new Map(((s && s.containers) || []).map((c) => [c.id, c]));
    const tiles = p.services.map((v) => {
      const c = byId.get(v.id) || {};
      const memFrac = c.memLimit ? c.mem / c.memLimit : 0;
      return `<button class="vsvc ${v.state}" data-c="${esc(v.id)}"><span class="vsn"><i class="dot ${v.health === 'unhealthy' ? 'bad' : v.state}"></i><b>${esc(v.name)}</b></span>
        ${v.state === 'running' ? `<span class="vsv"><b>${pct(v.cpu)}</b><small>${bytes(v.mem)}</small></span>${c.memLimit ? bar(memFrac, memFrac > 0.85 ? 'hot' : '') : ''}` : `<span class="vsv"><small>${esc(v.state)}</small></span>`}</button>`;
    }).join('');
    const dot = p.unhealthy ? 'bad' : p.state === 'running' ? 'running' : p.state === 'partial' ? 'paused' : 'exited';
    return `<div class="vview vproj"><div class="vch"><i class="dot big ${dot}"></i><div class="vct"><b>${esc(p.name)}</b>
        <small>${p.running < p.total ? '<em>Partial</em> · ' : ''}${p.running}/${p.total} running · ${pct(p.cpu)} CPU · ${bytes(p.mem)}${p.unhealthy ? ` · <em>${p.unhealthy} unhealthy</em>` : ''}</small></div><span class="sp"></span>
        <div class="vacts">${p.running < p.total ? b('start', 'Up', 'play', 'go') : ''}${p.running ? b('restart', 'Restart', 'restart', '', true) + b('stop', 'Stop', 'stop', 'danger', true) : ''}<button class="abtn sm" data-plogs="${esc(p.name)}">${icon('logs')}<span>Logs</span></button></div></div>
      <div class="scroll vsvcs" data-sk="vsvcs">${tiles}</div></div>`;
  }

  // ---------------------------------------------------------------- Log tail

  function tailTarget(s) { return pick(s, props.container); }

  function stopTail() { if (vt.timer) clearInterval(vt.timer); vt.timer = null; vt.id = ''; vt.lines = []; vt.at = 0; }

  async function pull(first) {
    const s = S();
    const id = vt.id;
    if (!id || !s) return;
    let r = null;
    if (s.demo) {
      const x = (s.containers || []).find((c) => c.id === id);
      const name = (x && x.name) || 'app';
      if (first) r = M.demoLogs(name);
      else {
        const all = M.demoLogs(name).lines;
        vt.demoTick += 1;
        const l = all[vt.demoTick % all.length];
        r = { lines: [{ ...l, t: Date.now() }], at: Date.now() };
      }
    } else {
      try { r = await edgeline.call('docker.logs', { id, tail: first ? 200 : 100, since: first ? 0 : vt.at }); } catch (e) {
        if (first) { vt.error = e.message || String(e); render(); }
        return;
      }
    }
    if (!r || vt.id !== id) return;
    vt.error = '';
    vt.lines = vt.lines.concat(r.lines || []).slice(-600);
    if (r.lines && r.lines.length) vt.at = r.lines[r.lines.length - 1].t || r.at;
    else if (first) vt.at = r.at;
    if (first || (r.lines && r.lines.length)) render();
  }

  function startTail(id) {
    stopTail();
    vt.id = id;
    vt.stick = true;
    pull(true);
    vt.timer = setInterval(() => {
      if (!vt.follow || (!edgeline.visible() && !edgeline.isPreview())) return;
      pull(false);
    }, (S() && S().demo) ? 2500 : 2000);
  }

  function logs(s) {
    const x = tailTarget(s);
    if (!x) { stopTail(); return container(s); }
    if (vt.id !== x.id) startTail(x.id);
    const shown = M.filterLogs(vt.lines, { level: vt.level });
    const errs = vt.lines.filter((l) => l.level === 'error').length;
    const warns = vt.lines.filter((l) => l.level === 'warn').length;
    const narrow = W() < 620;
    const time = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '');
    const lv = (v, l) => `<button class="chip ${vt.level === v ? 'on' : ''}" data-vlevel="${v}">${l}</button>`;
    const lines = shown.map((l) => `<div class="ll ${l.level}">${narrow ? '' : `<span class="lt">${time(l.t)}</span>`}<span class="lx">${esc(l.text)}</span></div>`).join('');
    return `<div class="vview vlog">
      <div class="vch"><i class="dot ${stateCls(x)}"></i><button class="vct" data-c="${esc(x.id)}"><b>${esc(x.name)}</b><small>${vt.lines.length} lines · ${errs} errors · ${warns} warnings</small></button><span class="sp"></span>
        ${narrow ? '' : lv('all', 'All') + lv('warn', 'Warnings') + lv('error', 'Errors')}
        <button class="abtn sm ${vt.follow ? 'on' : ''}" data-vfollow>${icon(vt.follow ? 'live' : 'pause')}<span>${vt.follow ? 'Live' : 'Paused'}</span></button>
        <button class="abtn sm ico" data-logs="${esc(x.id)}" title="Search and save">${icon('search')}</button></div>
      <div class="loglines scroll" data-sk="vlog">${vt.error ? `<div class="empty">${esc(vt.error)}</div>` : lines || `<div class="empty">${x.state === 'running' ? 'Waiting for output…' : 'No output'}</div>`}</div></div>`;
  }

  // -------------------------------------------------------- Events and alerts

  function events(s) {
    const alerts = s.alerts || [];
    const evs = (s.events || []).filter((e) => ui.vev === 'all' || e.sev !== 'info');
    const narrow = W() < 560;
    const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const right = `${narrow ? '' : chip('vev', 'all', 'All') + chip('vev', 'warn', 'Problems')}${alerts.length ? '<button class="abtn sm" data-clear-alerts>Clear</button>' : ''}`;
    const al = alerts.slice(0, H() >= 330 ? 4 : 2).map((a) => `<div class="arow ${a.sev}">${icon('bell')}<span class="cn"><b>${esc(a.title)}</b><small>${esc(a.text)}</small></span><span class="t">${ago(a.t)}</span></div>`).join('');
    const rows = evs.map((e) => `<div class="vev ${e.sev}"><span class="t">${time(e.t)}</span><i class="dot ${e.sev}"></i><span class="n">${esc(e.name)}</span><span class="tx">${esc(e.text)}</span>${narrow ? '' : `<span class="ty">${esc(e.type)}</span>`}</div>`).join('');
    return `<div class="vview vevents">${head('bell', 'Events', alerts.length ? `<em>${alerts.length} alert${alerts.length === 1 ? '' : 's'}</em>` : 'live from the daemon', right)}
      ${al ? `<div class="valerts">${al}</div>` : ''}
      <div class="scroll list" data-sk="vev">${rows || `<div class="empty">${ui.vev === 'all' ? 'No events since the monitor started' : 'No problems. All quiet.'}</div>`}</div></div>`;
  }

  // -------------------------------------------------------------- dispatch

  const VIEWS = { overview, containers, container, compose, logs, events };

  function draw(view, s) {
    if (view !== 'logs' && vt.id) stopTail();
    return (VIEWS[view] || overview)(s);
  }

  // After a redraw: the log tail stays pinned to its newest line.
  function after(view) {
    if (view !== 'logs' || !vt.stick) return;
    const box = app.querySelector('[data-sk="vlog"]');
    if (box) box.scrollTop = box.scrollHeight;
  }

  // A view's settings seed its own filters; tapping a chip changes them
  // until the settings change again.
  function applyProps(p) {
    const changed = (k) => {
      if (k in seen && seen[k] === p[k]) return false;
      seen[k] = p[k];
      return true;
    };
    if (changed('listFilter')) ui.vfilter = p.listFilter || 'all';
    if (changed('listSort')) ui.vsort = p.listSort || 'cpu';
    if (changed('eventFilter')) ui.vev = p.eventFilter || 'all';
    if (changed('logLevel')) vt.level = p.logLevel || 'all';
    if (changed('container') && vt.id) stopTail();
  }

  function onClick(d) {
    if (d.vfollow !== undefined) { vt.follow = !vt.follow; if (vt.follow) { vt.stick = true; pull(false); } render(); return true; }
    if (d.vlevel) { vt.level = d.vlevel; vt.stick = true; render(); return true; }
    return false;
  }

  document.addEventListener('scroll', (e) => {
    const el = e.target;
    if (!el || !el.dataset || el.dataset.sk !== 'vlog') return;
    vt.stick = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
  }, true);

  return { draw, after, applyProps, onClick, pick, VIEWS: Object.keys(VIEWS) };
})();
