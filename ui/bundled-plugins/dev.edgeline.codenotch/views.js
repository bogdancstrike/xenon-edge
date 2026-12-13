// Codenotch on the Edge: the focused widgets (manifest "widgets"), drawn as
// HTML in Codenotch's own palette so they stay crisp and easy to tap:
// claude / codex (usage rings), sessions, attention, limits, status.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// main.js owns the data and calls CNViews.render(root, ctx) whenever it
// changes; countdowns and "for 4m" timers tick here once a second without a
// full redraw. Like the notch, nothing is invented: a missing figure is a dash.
(function () {
  'use strict';
  const C = window.CN;
  const GLYPH_TEXT = { copilot: 'GH', kimi: 'K', extension: '+', ollama: 'OL', lmstudio: 'LM' };
  const STATE = { busy: 'Working', waiting: 'Waiting', idle: 'Idle' };
  let cur = null;           // the last ctx drawn
  let sig = '';
  let rows = [];            // tappable session rows of the last draw
  const seenWaiting = new Set();   // "Got it" on the attention widget

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => Date.now() / 1000;
  const fin = (f) => Number.isFinite(f);

  // ---------------------------------------------------------------- formats
  function span(sec) {
    const s = Math.max(0, Math.floor(sec));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m >= 10) return `${m}m`;
    return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  }
  function untilText(at, pre) {
    if (!fin(at) || !at) return '';
    const left = at - now();
    return left <= 0 ? 'Reset pending' : `${pre}${span(left)}`;
  }
  function sinceText(at) {
    if (!fin(at) || !at) return '';
    const s = Math.max(0, now() - at);
    if (s < 60) return `${Math.floor(s)}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  }
  const until = (at, pre = 'Resets in ') => `<span data-until="${at || 0}" data-pre="${esc(pre)}">${esc(untilText(at, pre))}</span>`;
  const since = (at) => `<span data-since="${at || 0}">${esc(sinceText(at))}</span>`;
  const pctText = (f, s) => C.percentText(f, s || {});
  const shortLabel = (w) => {
    const l = String((w && w.label) || '');
    if (w && w.windowSeconds === 18000) return '5-hour';
    if (/^current session$/i.test(l)) return 'Session';
    if (w && Math.abs((w.windowSeconds || 0) - 604800) < 86400 && /all models|weekly limit/i.test(l)) return 'Weekly';
    return l.replace(/\s*\(weekly limit\)/i, ' weekly').replace(/ limit$/i, '');
  };

  function glyph(p, cls = '') {
    const name = p && p.glyph;
    const loops = C.GLYPHS[name];
    if (!loops) return `<span class="cv-glyph txt ${cls}">${esc(GLYPH_TEXT[name] || 'AI')}</span>`;
    const d = loops.map((loop) => `M${loop.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join('L')}Z`).join('');
    return `<svg class="cv-glyph ${cls}" viewBox="-0.04 -0.04 1.08 1.08" aria-hidden="true"><path fill-rule="evenodd" d="${d}"/></svg>`;
  }

  // An arc of a ring, 0..1 from the top, clockwise.
  function arc(r, frac, color, width, cls = '') {
    const c = 2 * Math.PI * r;
    const f = Math.max(0, Math.min(1, frac));
    if (f <= 0) return '';
    return `<circle class="${cls}" cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${(f * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/>`;
  }
  function track(r, width) { return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${C.P.track}" stroke-width="${width}"/>`; }
  // A tick on a ring at the share of the window already gone: ahead of it
  // means spending faster than the clock.
  function paceTick(r, w, width) {
    const e = C.elapsedWindow(w);
    if (e === null) return '';
    const a = e * 2 * Math.PI - Math.PI / 2;
    const r1 = r - width / 2 - 1.5, r2 = r + width / 2 + 1.5;
    return `<line class="cv-pace" x1="${(50 + r1 * Math.cos(a)).toFixed(2)}" y1="${(50 + r1 * Math.sin(a)).toFixed(2)}" x2="${(50 + r2 * Math.cos(a)).toFixed(2)}" y2="${(50 + r2 * Math.sin(a)).toFixed(2)}"/>`;
  }
  function miniRing(p, s) {
    const w = C.headline(p, s);
    const f = w ? w.fraction : NaN;
    return `<svg class="cv-mring" viewBox="0 0 100 100" aria-hidden="true">${track(40, 14)}${fin(f) ? arc(40, f, C.band(f), 14) : ''}</svg>`;
  }
  const busyIn = (p) => (p.sessions || []).some((x) => x.state === 'busy');

  // ---------------------------------------------------------------- pieces
  function message(title, line, p) {
    return `<div class="cv-msg">${p ? glyph(p, 'big') : '<span class="cv-notch"></span>'}<b>${esc(title)}</b>${line ? `<small>${esc(line)}</small>` : ''}</div>`;
  }
  function sampleTag(ctx) { return ctx.sample ? '<span class="cv-sample">Sample</span>' : ''; }
  function status(p) {
    if (p.status === 'stale' && p.updatedAt) return `<span class="amber">Last reading ${Math.max(0, Math.floor((now() - p.updatedAt) / 60))} min ago</span>`;
    if (p.status !== 'ok' && p.status !== 'demo' && p.message) return `<span class="amber">${esc(p.message)}</span>`;
    return '';
  }
  function allSessions(ctx) {
    const out = [];
    for (const p of ctx.providers) for (const ss of p.sessions || []) out.push({ p, ss });
    return out;
  }

  // ------------------------------------------------------ Claude / Codex rings
  function pickProvider(ctx, kind) {
    const want = String(ctx.props.account || '').trim().toLowerCase();
    const mine = ctx.providers.filter((p) => p.kind === kind || p.id === kind || String(p.id).startsWith(`${kind}:`));
    if (want) {
      const hit = mine.find((p) => p.id.toLowerCase() === want || String(p.name).toLowerCase() === want)
        || mine.find((p) => `${p.id} ${p.name}`.toLowerCase().includes(want));
      if (hit) return hit;
    }
    return mine.find((p) => (p.windows || []).length) || mine[0] || null;
  }

  function usage(ctx, kind) {
    const s = ctx.settings;
    const p = pickProvider(ctx, kind);
    const name = kind === 'codex' ? 'Codex' : 'Claude';
    if (!p) {
      const any = ((ctx.data && ctx.data.providers) || []).find((q) => q.kind === kind);
      return message(any && !any.enabled ? `${name} is off in Codenotch` : `${name} is not set up here`,
        any && !any.enabled ? 'Turn it on in the settings (hold the tile).' : `Sign in with the ${kind} CLI and it shows up here.`, { glyph: kind === 'codex' ? 'openai' : 'claude' });
    }
    const main = C.headline(p, s);
    const week = C.weeklyWindow(p, s);
    const rest = (p.windows || []).filter((w) => w !== main && w !== week && fin(w.fraction));
    const f = main ? main.fraction : NaN;
    const busy = busyIn(p) && ctx.props.animate !== false;
    const ring = `<svg class="cv-ring" viewBox="0 0 100 100" aria-hidden="true">
      ${track(44, 7)}${fin(f) ? arc(44, f, C.band(f), 7) : ''}${main ? paceTick(44, main, 7) : ''}
      ${week ? track(34.5, 4) + arc(34.5, week.fraction, C.band(week.fraction), 4) : ''}
      ${busy ? '<g class="cv-orbit"><circle cx="50" cy="6" r="2.2" fill="#00FF88"/></g>' : ''}</svg>`;
    const centre = `<div class="cv-centre">${glyph(p)}<b>${fin(f) ? esc(pctText(f, s)) : '—'}</b><small>${main ? esc(shortLabel(main)) : 'No reading'}</small></div>`;
    const W = window.innerWidth, H = window.innerHeight;
    const tiny = H < 190 || W < 440;
    if (tiny) {
      return `<div class="cv-usage tiny"><div class="cv-ringbox">${ring}${centre}</div>
        <div class="cv-under">${main ? until(main.resetsAt) : esc(p.message || '')}</div>${sampleTag(ctx)}</div>`;
    }
    const forecastOn = ctx.props.showForecast !== false && (p.status === 'ok' || p.status === 'demo');
    const line = (w, big) => {
      const fc = forecastOn ? C.forecast(w) : null;
      const warn = fc && /run out|exhausted/i.test(fc);
      return `<div class="cv-win ${big ? 'big' : ''}"><div class="cv-wl"><span>${esc(w.label)}</span><b style="color:${C.band(w.fraction)}">${esc(pctText(w.fraction, s))}</b></div>
        <div class="cv-bar"><i style="width:${(Math.max(0, Math.min(1, w.fraction)) * 100).toFixed(1)}%;background:${C.band(w.fraction)}"></i>${C.elapsedWindow(w) !== null ? `<em style="left:${(C.elapsedWindow(w) * 100).toFixed(1)}%"></em>` : ''}</div>
        <div class="cv-wf">${until(w.resetsAt)}${fc ? `<span class="${warn ? 'amber' : ''}">${esc(fc)}</span>` : ''}</div></div>`;
    };
    const wins = [main, week, ...rest].filter(Boolean);
    const sess = p.sessions || [];
    const working = sess.filter((x) => x.state === 'busy').length;
    const waiting = sess.filter((x) => x.state === 'waiting').length;
    const st = status(p);
    const age = !ctx.sample && p.updatedAt ? `<span>Updated ${Math.max(0, Math.floor((now() - p.updatedAt) / 60))} min ago</span>` : '';
    const foot = `<div class="cv-foot">${st || `${working ? `<span class="green">● ${working} working</span>` : ''}${waiting ? `<span class="amber">● ${waiting} waiting</span>` : ''}${!working && !waiting ? '<span>No sessions running</span>' : ''}`}${!st ? age : ''}${sampleTag(ctx)}</div>`;
    const side = `<div class="cv-side"><div class="cv-title">${esc(p.name)}</div>${wins.length ? wins.slice(0, H < 300 ? 2 : 4).map((w, i) => line(w, i === 0)).join('') : `<div class="cv-none">${esc(p.message || 'No allowance reported')}</div>`}${foot}</div>`;
    return `<div class="cv-usage ${W / H >= 1.25 ? 'row' : 'col'}"><div class="cv-ringbox">${ring}${centre}</div>${side}</div>`;
  }

  // ---------------------------------------------------------------- Sessions
  function sessionRow(ctx, x, i, compact) {
    const { p, ss } = x;
    const a = ss.autoContinue;
    const st = ss.state || 'idle';
    return `<div class="cv-srow ${st}">${glyph(p)}<div class="cv-st"><b>${esc(ss.name || 'Session')}</b><small>${esc(p.name)}${ss.detail ? ` · ${esc(ss.detail)}` : ''}</small></div>
      <span class="cv-pill ${st}"><i></i>${STATE[st] || esc(st)}</span><span class="cv-el">${since(ss.since)}</span>
      ${a && !compact ? `<button class="cv-auto ${a.on ? 'on' : ''} ${a.available ? '' : 'na'}" data-auto="${i}" title="Auto-continue"><span>↻ Auto</span><i class="cv-sw"><i></i></i><small>${esc(C.autoContinueText(a))}</small></button>` : ''}</div>`;
  }
  function sessions(ctx) {
    const filter = ctx.props.sessionFilter || 'all';
    const order = { waiting: 0, busy: 1, idle: 2 };
    const list = allSessions(ctx).filter(({ ss }) => filter === 'all' || (filter === 'waiting' ? ss.state === 'waiting' : ss.state !== 'idle'))
      .sort((a, b) => (order[a.ss.state] ?? 3) - (order[b.ss.state] ?? 3) || (a.ss.since || 0) - (b.ss.since || 0));
    rows = list;
    const all = allSessions(ctx);
    const working = all.filter((x) => x.ss.state === 'busy').length;
    const waiting = all.filter((x) => x.ss.state === 'waiting').length;
    const compact = window.innerWidth < 520;
    const head = window.innerHeight >= 170 ? `<div class="cv-head"><b>Sessions</b><span>${working ? `<span class="green">${working} working</span>` : ''}${waiting ? `<span class="amber">${waiting} waiting</span>` : ''}${!working && !waiting && all.length ? `${all.length} idle` : ''}</span>${sampleTag(ctx)}</div>` : '';
    const empty = filter === 'all' ? 'No sessions running' : filter === 'waiting' ? 'Nothing is waiting for you' : 'Nothing is working right now';
    return `<div class="cv-sessions">${head}<div class="cv-list">${list.map((x, i) => sessionRow(ctx, x, i, compact)).join('')
      || `<div class="cv-empty"><b>${empty}</b><small>Claude Code, Codex and the other tools show up here while they run.</small></div>`}</div></div>`;
  }

  // ---------------------------------------------------------------- Needs you
  function nearLimits(ctx) {
    const crit = C.criticalLevel();
    const out = [];
    for (const p of ctx.providers) {
      if (p.status !== 'ok' && p.status !== 'demo' && p.status !== 'stale') continue;
      for (const w of p.windows || []) {
        if (fin(w.fraction) && w.fraction >= crit && !w.overageAllowed && (!w.resetsAt || w.resetsAt > now())) out.push({ p, w });
      }
    }
    return out.sort((a, b) => b.w.fraction - a.w.fraction);
  }
  function attention(ctx) {
    const s = ctx.settings;
    const waiting = allSessions(ctx).filter((x) => x.ss.state === 'waiting').sort((a, b) => (a.ss.since || 0) - (b.ss.since || 0));
    const working = allSessions(ctx).filter((x) => x.ss.state === 'busy').length;
    const limits = ctx.props.limitWarn === false ? [] : nearLimits(ctx);
    // A session that stopped waiting may ask again later: forget it was seen.
    const nowWaiting = new Set(waiting.map((x) => x.ss.key || x.ss.name));
    for (const k of [...seenWaiting]) if (!nowWaiting.has(k)) seenWaiting.delete(k);
    const fresh = waiting.filter((x) => !seenWaiting.has(x.ss.key || x.ss.name));
    const alerts = ((ctx.data && ctx.data.alerts) || []).filter((a) => now() - (a.createdAt || 0) < 3600).slice(-3).reverse();
    const small = window.innerHeight < 190;
    if (waiting.length) {
      const first = waiting[0];
      const more = waiting.slice(1, small ? 1 : 4);
      return `<div class="cv-attn wait ${fresh.length ? 'pulse' : ''}"><div class="cv-ah"><span class="cv-bell">!</span><div class="cv-at">
          <b>${waiting.length === 1 ? 'Waiting for your input' : `${waiting.length} sessions need you`}</b>
          <small>${glyph(first.p, 'inline')} ${esc(first.ss.name || 'Session')} · ${esc(first.p.name)} · for ${since(first.ss.since)}</small></div>
          ${fresh.length ? '<button class="cv-btn" data-seen="1">Got it</button>' : ''}</div>
        ${more.length ? `<div class="cv-alist">${more.map((x) => `<div>${glyph(x.p, 'inline')}<b>${esc(x.ss.name || 'Session')}</b><span>${esc(x.p.name)}</span><em>${since(x.ss.since)}</em></div>`).join('')}</div>` : ''}
        ${!small && first.ss.detail ? `<div class="cv-adetail">${esc(first.ss.detail)}</div>` : ''}${sampleTag(ctx)}</div>`;
    }
    if (limits.length) {
      const { p, w } = limits[0];
      return `<div class="cv-attn limit ${w.fraction >= 1 ? 'out' : ''}"><div class="cv-ah">${glyph(p, 'big')}<div class="cv-at">
          <b>${esc(p.name)} · ${esc(shortLabel(w))} at ${esc(pctText(w.fraction, s))}</b><small>${until(w.resetsAt)}${limits.length > 1 ? ` · ${limits.length - 1} more near the limit` : ''}</small></div></div>
        ${!small ? `<div class="cv-bar big"><i style="width:${Math.min(100, w.fraction * 100).toFixed(1)}%;background:${C.band(w.fraction)}"></i></div>` : ''}
        ${!small && alerts.length ? `<div class="cv-alog">${alerts.map((a) => `<div><b>${esc(a.title)}</b> ${esc(a.message)}</div>`).join('')}</div>` : ''}${sampleTag(ctx)}</div>`;
    }
    const nextReset = ctx.providers.map((p) => C.headline(p, s)).filter((w) => w && w.resetsAt > now()).sort((a, b) => a.resetsAt - b.resetsAt)[0];
    return `<div class="cv-attn calm"><div class="cv-ah"><span class="cv-check">✓</span><div class="cv-at"><b>All clear</b>
        <small>${working ? `${working} working · ` : ''}nothing is waiting for you${nextReset ? ` · next reset in ${until(nextReset.resetsAt, '')}` : ''}</small></div></div>
      ${!small && alerts.length ? `<div class="cv-alog">${alerts.map((a) => `<div><b>${esc(a.title)}</b> ${esc(a.message)}</div>`).join('')}</div>` : ''}${sampleTag(ctx)}</div>`;
  }

  // ------------------------------------------------------------- All limits
  function limits(ctx) {
    const s = ctx.settings;
    const sort = ctx.props.limitSort || 'used';
    const items = [];
    const quiet = [];
    ctx.providers.forEach((p, pi) => {
      const ws = (p.windows || []).filter((w) => fin(w.fraction));
      if (!ws.length) { quiet.push(p); return; }
      ws.forEach((w, wi) => items.push({ p, w, pi, wi }));
    });
    const by = {
      used: (a, b) => b.w.fraction - a.w.fraction,
      reset: (a, b) => (a.w.resetsAt || Infinity) - (b.w.resetsAt || Infinity),
      provider: (a, b) => a.pi - b.pi || a.wi - b.wi,
    }[sort] || ((a, b) => a.pi - b.pi || a.wi - b.wi);
    items.sort(by);
    const forecastOn = ctx.props.showForecast !== false;
    const row = ({ p, w }) => {
      const e = C.elapsedWindow(w);
      const fc = forecastOn && (p.status === 'ok' || p.status === 'demo') ? C.forecast(w) : null;
      const warn = fc && /run out|exhausted/i.test(fc);
      return `<div class="cv-lrow ${p.status === 'stale' ? 'stale' : ''}">${glyph(p)}<div class="cv-lmain"><div class="cv-ll"><span><b>${esc(p.name)}</b> ${esc(w.label)}</span><em style="color:${C.band(w.fraction)}">${esc(pctText(w.fraction, s))}</em></div>
        <div class="cv-bar"><i style="width:${(Math.max(0, Math.min(1, w.fraction)) * 100).toFixed(1)}%;background:${C.band(w.fraction)}"></i>${e !== null ? `<em style="left:${(e * 100).toFixed(1)}%"></em>` : ''}</div>
        <div class="cv-wf">${until(w.resetsAt)}${warn ? `<span class="amber">${esc(fc)}</span>` : p.status === 'stale' ? '<span class="amber">old reading</span>' : ''}</div></div></div>`;
    };
    const quietRows = quiet.map((p) => `<div class="cv-lrow quiet">${glyph(p)}<div class="cv-lmain"><div class="cv-ll"><span><b>${esc(p.name)}</b></span><em>—</em></div><div class="cv-wf"><span>${esc(p.message || (C.isRuntime(p) ? C.runtimeLabel(p) : 'No allowance reported'))}</span></div></div></div>`).join('');
    const head = window.innerHeight >= 200 ? `<div class="cv-head"><b>Allowances</b><span>${items.length} limit${items.length === 1 ? '' : 's'} · ${{ used: 'most used first', reset: 'next reset first', provider: 'by tool' }[sort] || ''}</span>${sampleTag(ctx)}</div>` : '';
    return `<div class="cv-limits">${head}<div class="cv-lgrid">${items.map(row).join('') + quietRows || '<div class="cv-empty"><b>No allowances to show</b><small>Turn an AI tool on in the settings (hold the tile).</small></div>'}</div></div>`;
  }

  // -------------------------------------------------------------- Status bar
  function statusBar(ctx) {
    const s = ctx.settings;
    const all = allSessions(ctx);
    const working = all.filter((x) => x.ss.state === 'busy').length;
    const waiting = all.filter((x) => x.ss.state === 'waiting').length;
    const W = window.innerWidth;
    const shown = ctx.providers.filter((p) => C.headline(p, s) || C.isRuntime(p)).slice(0, W < 500 ? 2 : W < 800 ? 3 : 8);
    const rings = shown.map((p) => {
      const w = C.headline(p, s);
      return `<span class="cv-sb-p ${busyIn(p) ? 'busy' : ''}"><span class="cv-sb-r">${miniRing(p, s)}${glyph(p)}</span><b>${C.isRuntime(p) ? esc(C.runtimeLabel(p)) : esc(pctText(w && w.fraction, s))}</b>${W >= 1100 && w ? `<small>${until(w.resetsAt, '')}</small>` : ''}</span>`;
    }).join('');
    const right = `${waiting ? `<span class="cv-sb-b wait"><i></i>${waiting} waiting</span>` : ''}${working ? `<span class="cv-sb-b work"><i></i>${working}${W >= 640 ? ' working' : ''}</span>` : ''}${!waiting && !working && W >= 520 ? '<span class="cv-sb-b idle">idle</span>' : ''}`;
    return `<div class="cv-status">${rings || '<span class="cv-sb-none">No AI tools</span>'}<span class="cv-sp"></span>${right}${sampleTag(ctx)}</div>`;
  }

  const VIEWS = {
    claude: (ctx) => usage(ctx, 'claude'), codex: (ctx) => usage(ctx, 'codex'),
    sessions, attention, limits, status: statusBar,
  };

  // ---------------------------------------------------------------- drawing
  function look(root, ctx) {
    const tone = (n) => C.tone(ctx.settings, n);
    root.className = `cv bg-${ctx.props.background || 'shell'} v-${ctx.view}${ctx.props.animate === false ? ' still' : ''}`;
    root.style.setProperty('--dim', tone('dim'));
    root.style.setProperty('--muted', tone('muted'));
    root.style.setProperty('--faint', tone('faint'));
    root.style.setProperty('--k', String((Number(ctx.props.textSize) || 100) / 100));
  }

  function render(root, ctx) {
    cur = { root, ctx };
    look(root, ctx);
    const d = ctx.data;
    let html;
    if (!d) html = message('Reading your AI tools…', 'Codenotch is starting');
    else if (!ctx.sample && !d.ready && d.error) html = message('Codenotch could not run', d.error);
    else html = (VIEWS[ctx.view] || VIEWS.status)(ctx);
    const key = `${ctx.view}|${window.innerWidth}x${window.innerHeight}|${html}`;
    if (key === sig) return;
    sig = key;
    root.innerHTML = html;
  }

  function tick() {
    if (!cur || cur.root.hidden) return;
    for (const el of cur.root.querySelectorAll('[data-until]')) {
      const t = untilText(Number(el.dataset.until), el.dataset.pre || '');
      if (el.textContent !== t) el.textContent = t;
    }
    for (const el of cur.root.querySelectorAll('[data-since]')) {
      const t = sinceText(Number(el.dataset.since));
      if (el.textContent !== t) el.textContent = t;
    }
  }
  setInterval(tick, 1000);

  function onClick(e) {
    if (!cur) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.auto !== undefined) {
      const x = rows[Number(b.dataset.auto)];
      const a = x && x.ss.autoContinue;
      if (x && a) cur.ctx.toggleAuto(x.p, { key: x.ss.key, on: !!a.on, available: !!a.available });
      return;
    }
    if (b.dataset.seen !== undefined) {
      for (const x of allSessions(cur.ctx)) if (x.ss.state === 'waiting') seenWaiting.add(x.ss.key || x.ss.name);
      sig = '';
      render(cur.root, cur.ctx);
    }
  }

  window.CNViews = { render, onClick, VIEWS: Object.keys(VIEWS), forget() { sig = ''; } };
})();
