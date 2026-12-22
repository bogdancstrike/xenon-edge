// Xenon-Edge widgets (widgets-gaming). SPDX-License-Identifier: GPL-3.0-or-later
//
// The Gaming category. A game session read from MangoHud's own logs (FPS, the
// 1 % low, a 60 s trace, CPU and GPU peaks, a debrief once the game closes, a
// play log and a break reminder); the games installed through Steam, Heroic
// and Lutris as covers you tap to start; patch notes for your games, free
// games and deals across stores, release dates; Dota 2 matches, the
// Helldivers 2 war and the Lichess daily puzzle; and table and touch games
// that need no network (a word game, minesweeper, a stacker, blackjack, a
// life counter and an initiative tracker).
//
// Everything from the network or from local files comes through the g_*
// feeds in feeds-gaming.js; nothing here reads a file or a URL itself.
// Previews show sample data marked SAMPLE until the real answer arrives.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, svg, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'gaming')) W.CATEGORIES.push({ id: 'gaming', label: 'Gaming', icon: 'fa-solid fa-gamepad' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const pad2 = (n) => String(n).padStart(2, '0');
  const lines = (text, max = 40) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);

  // The tile in pixels: the real rect on the panel and in previews, the grid
  // cell size otherwise.
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 30);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  // The head row: the kicker's 15 px type at 1.35, plus the card's gap.
  const headPx = (d) => 15 * 1.35 + d.gap;
  const rowsFit = (availPx, minPx) => Math.max(1, Math.floor(availPx / minPx));

  // ------------------------------------------------------------ formatting
  const NF = new Map();
  function nf(opts) {
    const k = JSON.stringify(opts);
    if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat('en-US', opts)); } catch { NF.set(k, null); } }
    return NF.get(k);
  }
  const minus = (s) => String(s).replace(/-/g, '−');
  function num(v, dp = 0) {
    if (!finite(v)) return '—';
    const f = nf({ minimumFractionDigits: dp, maximumFractionDigits: dp });
    return minus(f ? f.format(v) : v.toFixed(dp));
  }
  function compact(v) {
    if (!finite(v)) return '—';
    if (Math.abs(v) < 1e4) return num(v);
    const f = nf({ notation: 'compact', maximumFractionDigits: 1 });
    return f ? f.format(v) : String(Math.round(v));
  }
  function money(v) { return finite(v) ? (v === 0 ? 'Free' : `$${v.toFixed(2)}`) : '—'; }
  // A span of seconds as 2h 14m, 14m or 45s.
  function span(sec) {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const hh = Math.floor(m / 60);
    if (hh < 48) return m % 60 ? `${hh}h ${pad2(m % 60)}m` : `${hh}h`;
    return `${Math.floor(hh / 24)}d ${hh % 24}h`;
  }
  // A clock: 1:02:03 or 4:05.
  function clock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
    return hh ? `${hh}:${pad2(mm)}:${pad2(s % 60)}` : `${mm}:${pad2(s % 60)}`;
  }
  function ago(ms, now = Date.now()) {
    if (!(ms > 0)) return '';
    const s = Math.max(0, (now - ms) / 1000);
    if (s < 90) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`;
    return `${Math.round(s / (86400 * 30))}mo ago`;
  }
  const DF = new Map();
  function fdate(t, opts) {
    const k = `${K.locale() || ''}|${JSON.stringify(opts)}`;
    if (!DF.has(k)) { try { DF.set(k, new Intl.DateTimeFormat(K.locale(), opts)); } catch { DF.set(k, null); } }
    const f = DF.get(k);
    return f ? f.format(new Date(t)) : new Date(t).toISOString().slice(0, 10);
  }
  const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const daysTo = (t, now = Date.now()) => Math.round((dayStart(t) - dayStart(now)) / 864e5);
  const hours = (min) => (min >= 600 ? `${Math.round(min / 60)} h` : min >= 60 ? `${(min / 60).toFixed(1)} h` : `${Math.round(min)} min`);

  // ------------------------------------------------------------ the tile UI

  // A head row: the kicker on the left, an optional SAMPLE badge and a meta
  // on the right. Returns the right-hand box.
  function top(c, kicker, meta, sample, metaCls) {
    const e = head(kicker, null);
    const right = add(h('span', 'gm-hr'), sample ? h('span', 'gm-sample', 'SAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null);
    e.append(right);
    c.append(e);
    return right;
  }
  // Live data through the kit's one feed reader (skeleton while waiting, a
  // failure card with Try again, a stale chip on old data). In the editor's
  // preview, sample data marked SAMPLE stands in until the answer arrives.
  const FAIL_TEXT = {
    g_fps: 'MangoHud logs not readable', g_sessions: 'MangoHud logs not readable', g_library: 'Game library not readable',
    g_news: 'Steam news not available', g_free: 'Giveaways and deals not available', g_releases: 'Release dates not available',
    g_dota: 'Dota 2 matches not available', g_helldivers: 'The galactic war is not available', g_puzzle: 'Today’s puzzle is not available',
  };
  function withData(c, ctx, name, params, sample, draw, rows = 3) {
    const extra = ctx.extra || {};
    const f = typeof extra.feed === 'function' ? extra.feed(name, params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    return K.withFeed(c, extra, name, params, (x) => draw(x, false), { rows, failText: FAIL_TEXT[name] || 'Not available' });
  }
  // Opens a page in the desktop browser (never from the editor's preview).
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  // Saved settings with what a tap just changed laid over them for a few
  // seconds, so the tile answers at once instead of after the round trip.
  function persisted(ctx, key) {
    const st = state(`gm-over:${key}:${ctx.tile ? ctx.tile.id : ''}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
      if (ctx.rerender) ctx.rerender();
    };
    return { p, save };
  }
  // A list that shares the tile's height: --n rows, each sized from it.
  function list(cls, n) {
    const l = h('div', `gm-list${cls ? ` ${cls}` : ''}`);
    l.style.setProperty('--n', String(Math.max(1, n)));
    return l;
  }
  // A label over a value.
  function stat(label, value, unit, cls) {
    return add(h('div', `gm-stat${cls ? ` ${cls}` : ''}`), h('div', 'gm-stat-l', label),
      add(h('div', 'gm-stat-v'), h('span', null, value), unit ? h('span', 'gm-unit', unit) : null));
  }
  // Updates part of a tile between the panel's full renders for as long as
  // the element is on screen.
  function ticker(el, ms, fn) {
    const id = setInterval(() => {
      if (!el.isConnected) { clearInterval(id); return; }
      try { fn(); } catch { clearInterval(id); }
    }, ms);
    return id;
  }
  function ibtn(cls, fa, text, onPress) {
    const b = button(cls, null, onPress);
    if (fa) add(b, icon(fa));
    if (text !== undefined && text !== null && text !== '') add(b, h('span', null, text));
    return b;
  }
  // A uniform random integer below n.
  function rnd(n) {
    if (!(n > 1)) return 0;
    const c = root.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      const lim = Math.floor(0x100000000 / n) * n;
      const a = new Uint32Array(1);
      do c.getRandomValues(a); while (a[0] >= lim);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // A note in the tile that fades after a few seconds (a launch that failed).
  function flash(st, text) { st.msg = text; st.msgAt = Date.now(); }
  function flashEl(st) {
    if (!st.msg || Date.now() - st.msgAt > 6000) return null;
    return add(h('div', 'gm-flash'), icon('fa-solid fa-circle-exclamation'), h('span', null, st.msg));
  }
  // Starts a game through the launcher (steam://, heroic://, lutris:).
  function launchGame(ctx, g, st) {
    if (ctx.preview || !g || !/^(steam:\/\/rungameid\/\d+|heroic:\/\/launch\?[\w=&%.:-]+|lutris:rungameid\/\d+)$/.test(g.launch || '')) return;
    st.started = g.id; st.startedAt = Date.now();
    const r = ctx.act('launch', { kind: 'url', target: g.launch, browser: '' });
    if (r && typeof r.then === 'function') {
      r.then((res) => {
        if (res && res.ok === false) { flash(st, `Could not start ${g.name}: ${res.error || 'the launcher refused'}`); st.started = ''; }
        if (ctx.rerender) ctx.rerender();
      }).catch(() => {});
    }
    if (ctx.rerender) ctx.rerender();
  }
  const SRC_ICON = { steam: 'fa-brands fa-steam', heroic: 'fa-solid fa-shield-halved', lutris: 'fa-solid fa-wine-glass' };

  // An FPS line: values (null for gaps) on a 0..scale axis, with an optional
  // target line. Area under the line; the lowest point marked.
  function fpsLine(vals, scale, target, cls) {
    const n = Math.max(2, vals.length);
    const s = svg('svg', { class: `gm-line${cls ? ` ${cls}` : ''}`, viewBox: `0 0 ${n - 1} 100`, preserveAspectRatio: 'none' });
    const y = (v) => (100 - clamp(v / scale, 0, 1) * 94 - 3).toFixed(2);
    if (target > 0 && target < scale) s.append(svg('line', { x1: 0, x2: n - 1, y1: y(target), y2: y(target), class: 'gm-target', 'vector-effect': 'non-scaling-stroke' }));
    let seg = [];
    const flush = () => {
      if (seg.length > 1) {
        const pts = seg.map(([i, v]) => `${i},${y(v)}`).join(' ');
        s.append(svg('polygon', { points: `${seg[0][0]},100 ${pts} ${seg[seg.length - 1][0]},100`, class: 'gm-area' }));
        s.append(svg('polyline', { points: pts, 'vector-effect': 'non-scaling-stroke' }));
      }
      seg = [];
    };
    vals.forEach((v, i) => { if (finite(v)) seg.push([i, v]); else flush(); });
    flush();
    return s;
  }
  // Green at or above the target, amber close to it, red well under.
  const fpsTone = (v, target) => (!finite(v) || !(target > 0) ? '' : v >= target * 0.97 ? 'gm-ok' : v >= target * 0.75 ? 'gm-warn' : 'gm-hot');
  const tempTone = (t) => (!finite(t) ? '' : t >= 90 ? 'gm-hot' : t >= 80 ? 'gm-warn' : '');

  // ======================================================= game session

  // MangoHud names a log after the game's executable: make it readable.
  function prettyGame(name) {
    const s = String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d{2,})/g, '$1 $2').replace(/([a-z]{3,})(\d)$/, '$1 $2').replace(/\s+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Game';
  }
  const FOLDER_PROP = { key: 'folder', label: 'MangoHud log folder (inside your home folder)', type: 'text', default: '~/.local/share/MangoHud' };
  const TARGET_PROP = { key: 'target', label: 'Target FPS (colours the numbers)', type: 'number', default: 60, min: 0, max: 500 };

  function sampleFps(live) {
    const now = Date.now();
    const trace = Array.from({ length: 60 }, (_, i) => Math.round((141 + 9 * Math.sin(i / 5) + (i % 19 === 7 ? -41 : 0) + (i % 7) * 0.8) * 10) / 10);
    const minutes = Array.from({ length: 96 }, (_, i) => Math.round(128 + 14 * Math.sin(i / 9) - (i > 40 && i < 46 ? 30 : 0)));
    const dur = 96 * 60;
    return {
      found: true, folder: '~/.local/share/MangoHud', count: 14,
      session: {
        game: 'Cyberpunk2077', live, start: now - dur * 1000 - (live ? 0 : 25 * 60e3), end: now - (live ? 0 : 25 * 60e3), last: now - (live ? 0 : 25 * 60e3), duration: dur,
        fps: { now: 146, avg: 138.6, p1: 96.4, p01: 71.2, p97: 158, min: 52, max: 171 }, frametime: { avg: 7.2, max: 31.4 }, rows: 57600,
        peaks: { cpuLoad: 71, gpuLoad: 99, cpuTemp: 83, gpuTemp: 76, vram: 9.6, gpuPower: 287, ram: 14.2 },
        avgs: { cpuLoad: 48, gpuLoad: 94, cpuTemp: 72, gpuTemp: 68, gpuPower: 251 },
        trace, minutes, sys: { cpu: 'AMD Ryzen 7 7800X3D 8-Core Processor', gpu: 'AMD Radeon RX 7900 XT', os: 'Fedora Linux 43', driver: 'Mesa 25.2.4' },
      },
      recent: [{ game: 'eldenring', start: now - 26 * 3600e3, duration: 7400 }, { game: 'HollowKnight', start: now - 50 * 3600e3, duration: 2900 }],
    };
  }
  function sampleSessions() {
    const now = Date.now();
    const H = 3600e3;
    const mk = (game, ago, mins, avg, p1, live) => ({ game, start: now - ago * H, duration: mins * 60, live: !!live, fps: { avg, p1, p01: Math.round(p1 * 0.8) }, frametime: { avg: Math.round(10000 / avg) / 10 }, peaks: { gpuTemp: 74, cpuTemp: 81 }, avgs: {} });
    const sessions = [mk('Cyberpunk2077', 1.6, 96, 138.6, 96.4, true), mk('eldenring', 26, 123, 59.8, 51.2), mk('HollowKnight', 50, 48, 299, 240),
      mk('BaldursGate3', 74, 185, 92.4, 61.7), mk('cs2', 98, 41, 311, 188), mk('Hades II', 122, 67, 165, 142), mk('RDR2', 170, 140, 88.1, 63.4), mk('Factorio', 200, 210, 60, 59.6)];
    const days = {};
    for (let i = 0; i < 14; i++) {
      const d = new Date(now - i * 864e5);
      days[`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`] = [5800, 7400, 0, 2900, 11100, 0, 2460, 4020, 8400, 0, 12600, 3000, 0, 6100][i];
    }
    return { found: true, folder: '~/.local/share/MangoHud', sessions, total: 38, days };
  }

  // The honest empty state: where we looked and how to turn logging on.
  function setupHelp(c, f, d, s) {
    const body = add(h('div', `gm-setup${d.IW > 700 && d.IH < 300 ? ' gm-row-layout' : ''}`));
    const txt = add(h('div', 'gm-setup-t'), add(h('div', 'gm-setup-h'), icon('fa-solid fa-gauge-high'), h('span', null, 'No MangoHud logs yet')));
    const short = d.IH < 170 || d.IW < 380;
    if (short) add(txt, h('div', 'gm-setup-p', `Turn on MangoHud logging to ${f.folder || '~/.local/share/MangoHud'} and start a game with mangohud.`));
    else {
      const ol = add(h('ol', 'gm-setup-ol'),
        add(h('li'), h('span', null, 'In '), h('code', null, '~/.config/MangoHud/MangoHud.conf'), h('span', null, ' add '), h('code', null, `output_folder=${f.folder || '~/.local/share/MangoHud'}`), h('span', null, ', '), h('code', null, 'autostart_log=1'), h('span', null, ' and '), h('code', null, 'log_interval=100')),
        add(h('li'), h('span', null, 'Start games with '), h('code', null, 'mangohud %command%'), h('span', null, ' (Steam: Properties › Launch options).')),
        d.IH > 300 ? add(h('li'), h('span', null, 'Play. This tile reads the log as it grows and shows a debrief when the game closes.')) : null);
      add(txt, ol);
    }
    add(body, txt);
    if (!short && (d.IH > 300 || d.IW > 700)) add(body, sysStrip(s, null, d));
    add(c, body);
  }
  // Live readings from the panel's own sensors, with the session's peaks.
  function sysStrip(s, peaks, d) {
    s = s || {};
    const pk = peaks || {};
    const vram = s.gpuMemTotalGiB > 0 ? s.gpuMemUsedGiB : null;
    const cell = (label, v, unit, peak, tone) => add(h('div', `gm-sys ${tone || ''}`), h('div', 'gm-sys-l', label),
      add(h('div', 'gm-sys-v'), h('span', null, v), h('span', 'gm-unit', unit)), peak ? h('div', 'gm-sys-p', peak) : null);
    const showPeak = d.IH > 330;
    return add(h('div', 'gm-sysrow'),
      cell('GPU', finite(s.gpuUtilPct) && s.gpuUtilPct >= 0 ? num(s.gpuUtilPct) : '—', '%', showPeak && finite(pk.gpuLoad) ? `peak ${num(pk.gpuLoad)}%` : ''),
      cell('GPU TEMP', finite(s.gpuTempC) && s.gpuTempC > 0 ? num(s.gpuTempC) : '—', '°C', showPeak && finite(pk.gpuTemp) ? `peak ${num(pk.gpuTemp)}°` : '', tempTone(s.gpuTempC)),
      cell('CPU TEMP', finite(s.cpuTempC) && s.cpuTempC > 0 ? num(s.cpuTempC) : '—', '°C', showPeak && finite(pk.cpuTemp) ? `peak ${num(pk.cpuTemp)}°` : '', tempTone(s.cpuTempC)),
      cell('VRAM', vram !== null ? num(vram, 1) : '—', K.UNITS.size.G, showPeak && finite(pk.vram) ? `peak ${num(pk.vram, 1)}` : ''));
  }

  // What the lows are, and how much they rest on: MangoHud writes one line
  // per sample, and the low is a percentile of those lines, not of frames.
  function lowsNote(ss) {
    if (!ss || !finite(ss.rows) || ss.rows <= 0) return '';
    return `Lows: the FPS that 99 % and 99.9 % of ${K.numberText(ss.rows)} log samples beat${ss.partial ? ' (part of the log)' : ''}`;
  }

  W.define({
    id: 'gm-fps', name: 'Game FPS', category: 'gaming', icon: 'fa-solid fa-gauge-high',
    desc: 'Frames per second while you play, from MangoHud’s log: now, a 60 s trace and temperatures, then a debrief when the game closes. The 1 % low is the FPS that 99 % of the log’s samples beat.',
    size: { min: [2, 2], def: [6, 3], max: [16, 6] },
    props: [FOLDER_PROP, TARGET_PROP],
    render(c, ctx) {
      const { props: p, tile, s } = ctx;
      c.classList.add('w-gm-fps');
      const d = dims(tile);
      const target = clamp(Number(p.target) || 0, 0, 500);
      withData(c, ctx, 'g_fps', { folder: p.folder }, () => sampleFps(true), (f, sample) => {
        if (!f.found || !f.session) { top(c, 'GAME FPS', d.IW > 300 ? 'MANGOHUD' : '', sample); return setupHelp(c, f, d, s); }
        const ss = f.session;
        const live = ss.live;
        top(c, prettyGame(ss.game).toUpperCase(), live ? '' : (d.IW > 340 ? `ENDED ${ago(ss.last).toUpperCase()}` : 'ENDED'), sample);
        if (live) c.querySelector('.gm-hr').prepend(add(h('span', 'gm-live'), h('i', 'gm-dot'), h('span', null, 'LIVE')));
        const fps = ss.fps || {};
        const heroV = live ? fps.now : fps.avg;
        const tiny = d.IW < 330 || d.IH < 130;
        const tall = d.IH >= 250 && !tiny;
        const body = add(h('div', `gm-fps-body ${tiny ? 'gm-tiny' : tall ? 'gm-tall' : 'gm-wide'}`));
        const hero = add(h('div', 'gm-fps-hero'),
          add(h('div', `gm-fps-n ${fpsTone(heroV, target)}`), h('span', null, finite(heroV) ? num(heroV) : '—'), h('span', 'gm-unit', live ? 'FPS' : 'AVG FPS')),
          h('div', 'gm-fps-sub', live ? `1% low ${num(fps.p1)} · avg ${num(fps.avg)}` : `${span(ss.duration)} played · 1% low ${num(fps.p1)}`));
        add(body, hero);
        if (!tiny) {
          const stats = add(h('div', 'gm-fps-stats'),
            stat('1% LOW', num(fps.p1), '', fpsTone(fps.p1, target * 0.8)),
            stat('0.1% LOW', num(fps.p01), '', fpsTone(fps.p01, target * 0.7)),
            live ? stat('AVERAGE', num(fps.avg), '', fpsTone(fps.avg, target)) : stat('PEAK GPU', finite(ss.peaks && ss.peaks.gpuTemp) ? num(ss.peaks.gpuTemp) : '—', '°C', tempTone(ss.peaks && ss.peaks.gpuTemp)),
            stat(live ? 'PLAYING' : 'FRAME TIME', live ? span(ss.duration) : num(ss.frametime && ss.frametime.avg, 1), live ? '' : 'ms'));
          add(body, stats);
          const vals = live ? (ss.trace || []) : (ss.minutes || []);
          const hi = Math.max(target * 1.2, ...vals.filter(finite)) * 1.08 || 100;
          const chart = add(h('div', 'gm-fps-chart'), fpsLine(vals, hi, target, live ? '' : 'gm-past'),
            h('div', 'gm-chart-l', live ? 'LAST 60 S' : 'WHOLE SESSION'),
            target > 0 && target < hi ? h('div', 'gm-chart-t', `${num(target)}`) : null);
          chart.style.setProperty('--ty', `${(100 - clamp(target / hi, 0, 1) * 94 - 3).toFixed(1)}%`);
          add(body, chart);
          if (tall && d.IH > 360 && live) add(body, sysStrip(s, ss.peaks, d));
        }
        add(c, body);
        const how = lowsNote(ss);
        c.title = how;
        if (tall && how) add(c, h('div', 'gm-how', how));
      });
    },
  });

  // A sentence about how smooth the run was, from the lows against the mean.
  function verdict(fps) {
    if (!finite(fps.avg) || !finite(fps.p1) || fps.avg <= 0) return { tone: '', text: 'Not enough frames logged for a verdict.' };
    const r = fps.p1 / fps.avg;
    const pctOf = Math.round(r * 100);
    if (r >= 0.75) return { tone: 'gm-ok', text: `Smooth: the 1% low held ${pctOf}% of the average.` };
    if (r >= 0.55) return { tone: 'gm-warn', text: `Some stutter: the 1% low fell to ${pctOf}% of the average.` };
    return { tone: 'gm-hot', text: `Heavy stutter: the 1% low fell to ${pctOf}% of the average.` };
  }

  W.define({
    id: 'gm-debrief', name: 'Session debrief', category: 'gaming', icon: 'fa-solid fa-flag-checkered',
    desc: 'Your last game session from MangoHud: average FPS, 1 % and 0.1 % lows, frame time, the whole run as a line, and the peak temperatures.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [FOLDER_PROP, TARGET_PROP],
    render(c, ctx) {
      const { props: p, tile, s } = ctx;
      c.classList.add('w-gm-debrief');
      const d = dims(tile);
      const target = clamp(Number(p.target) || 0, 0, 500);
      withData(c, ctx, 'g_fps', { folder: p.folder }, () => sampleFps(false), (f, sample) => {
        if (!f.found || !f.session) { top(c, 'DEBRIEF', '', sample); return setupHelp(c, f, d, s); }
        const ss = f.session;
        const fps = ss.fps || {};
        const pk = ss.peaks || {};
        top(c, `DEBRIEF · ${prettyGame(ss.game).toUpperCase()}`, ss.live ? 'IN PROGRESS' : d.IW > 380 ? `${fdate(ss.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase()} · ${span(ss.duration).toUpperCase()}` : span(ss.duration).toUpperCase(), sample, ss.live ? 'gm-ok' : '');
        const v = verdict(fps);
        const small = d.IH < 170 || d.IW < 420;
        add(c, add(h('div', `gm-verdict ${v.tone}`), h('i', `gm-vdot ${v.tone}`), h('span', null, v.text)));
        const big = add(h('div', `gm-db-stats${small ? ' gm-big' : ''}`),
          stat('AVG FPS', num(fps.avg), '', fpsTone(fps.avg, target)),
          stat('1% LOW', num(fps.p1), '', fpsTone(fps.p1, target * 0.8)),
          small ? null : stat('0.1% LOW', num(fps.p01), '', fpsTone(fps.p01, target * 0.7)),
          small ? null : stat('FRAME TIME', num(ss.frametime && ss.frametime.avg, 1), 'ms'),
          !small && d.IW > 900 ? stat('PLAYED', span(ss.duration), '') : null);
        add(c, big);
        if (!small) {
          const vals = ss.minutes || [];
          const hi = Math.max(target * 1.2, ...vals.filter(finite)) * 1.08 || 100;
          add(c, add(h('div', 'gm-db-chart'), fpsLine(vals, hi, fps.avg, 'gm-past'), h('div', 'gm-chart-l', `FPS OVER ${span(ss.duration).toUpperCase()} · DASHED = AVERAGE`)));
          if (d.IH > 300) {
            const chip = (l, val, tone) => add(h('span', `gm-chip ${tone || ''}`), h('span', null, l), h('b', null, val));
            add(c, add(h('div', 'gm-chips'),
              chip('CPU', finite(pk.cpuTemp) ? `${num(pk.cpuTemp)}°C` : '—', tempTone(pk.cpuTemp)),
              chip('GPU', finite(pk.gpuTemp) ? `${num(pk.gpuTemp)}°C` : '—', tempTone(pk.gpuTemp)),
              chip('GPU LOAD', finite(pk.gpuLoad) ? `${num(pk.gpuLoad)}%` : '—'),
              finite(pk.vram) ? chip('VRAM', `${num(pk.vram, 1)} ${K.UNITS.size.G}`) : null,
              finite(pk.gpuPower) ? chip('POWER', `${num(pk.gpuPower)} W`) : null,
              d.IW > 1100 && ss.sys && ss.sys.gpu ? h('span', 'gm-chip-note', ss.sys.gpu) : null));
          }
        }
      });
    },
  });

  W.define({
    id: 'gm-sessions', rows: '.gm-list', name: 'Play log', category: 'gaming', icon: 'fa-solid fa-list-check',
    desc: 'Your recent game sessions from MangoHud’s logs: when, how long and how smooth, with play time per day for the last two weeks.',
    size: { min: [3, 2], def: [5, 3], max: [12, 6] },
    props: [FOLDER_PROP, { key: 'days', label: 'Play time per day (bars)', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile, s } = ctx;
      c.classList.add('w-gm-sessions');
      const d = dims(tile);
      withData(c, ctx, 'g_sessions', { folder: p.folder, count: 20 }, sampleSessions, (f, sample) => {
        if (!f.found) { top(c, 'PLAY LOG', '', sample); return setupHelp(c, f, d, s); }
        const now = Date.now();
        const days = f.days || {};
        const keyOf = (t) => { const x = new Date(t); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
        const week = Array.from({ length: 7 }, (_, i) => days[keyOf(now - i * 864e5)] || 0).reduce((a, b) => a + b, 0);
        top(c, 'PLAY LOG', week > 0 ? `${span(week).toUpperCase()} THIS WEEK` : `${f.total || 0} SESSIONS`, sample);
        let used = headPx(d);
        if (p.days && d.IH > 250) {
          const vals = Array.from({ length: 14 }, (_, i) => ({ t: now - (13 - i) * 864e5, v: days[keyOf(now - (13 - i) * 864e5)] || 0 }));
          const max = Math.max(3600, ...vals.map((x) => x.v));
          const bars = h('div', 'gm-days');
          for (const x of vals) {
            const fill = h('div', 'gm-day-fill');
            fill.style.height = `${Math.max(x.v > 0 ? 4 : 0, (x.v / max) * 100).toFixed(1)}%`;
            const b = add(h('div', `gm-day${dayStart(x.t) === dayStart(now) ? ' gm-today' : ''}`), add(h('div', 'gm-day-bar'), fill),
              h('div', 'gm-day-l', fdate(x.t, { weekday: 'narrow' })));
            b.title = `${fdate(x.t, { weekday: 'short', day: 'numeric', month: 'short' })}: ${span(x.v)}`;
            add(bars, b);
          }
          add(c, bars);
          used += Math.min(0.3 * d.IH, 150) + d.gap;
        }
        const ses = f.sessions || [];
        if (!ses.length) return add(c, h('div', 'gm-empty', 'No sessions logged yet.'));
        const per = rowsFit(d.IH - used, d.IH > 400 ? 52 : 40);
        const n = Math.min(ses.length, per);
        const l = list('gm-ses-list', n);
        const wide = d.IW > 520, wider = d.IW > 760;
        for (const x of ses.slice(0, n)) {
          const fps = x.fps || {};
          add(l, add(h('div', `gm-row${x.live ? ' gm-on' : ''}`),
            h('span', 'gm-c-name', prettyGame(x.game)),
            x.live ? h('span', 'gm-badge gm-ok', 'LIVE') : null,
            wider ? h('span', 'gm-c-when', fdate(x.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })) : h('span', 'gm-c-when', ago(x.start, now)),
            h('span', 'gm-c-num', span(x.duration)),
            wide && finite(fps.avg) ? h('span', 'gm-c-fps', `${num(fps.avg)} fps`) : null,
            wider && finite(fps.p1) ? h('span', 'gm-c-low', `1% ${num(fps.p1)}`) : null));
        }
        add(c, l);
      });
    },
  });

  // ------------------------------------------------------- break reminder

  // A game counts as running while MangoHud writes a log, or (without one)
  // while the GPU stays busy: on after a minute above 50 %, off after three
  // minutes under 30 %. A tap can also start or stop the clock.
  const brk = new Map();
  function breakState(id) {
    if (!brk.has(id)) brk.set(id, { manual: 0, autoSince: 0, lowSince: 0, hiSince: 0, breakUntil: 0, breakEnd: 0, snooze: 0, day: '', today: 0, tick: 0, manualOff: 0 });
    return brk.get(id);
  }
  W.define({
    id: 'gm-break', name: 'Break reminder', category: 'gaming', icon: 'fa-solid fa-mug-hot',
    desc: 'How long you have been playing and when the next break is due; it notices games by MangoHud’s log or a busy GPU, or by a tap.',
    size: { min: [2, 2], def: [4, 2], max: [8, 4] },
    live: 1000,
    props: [
      { key: 'every', label: 'Remind me every (minutes)', type: 'number', default: 60, min: 10, max: 240 },
      { key: 'length', label: 'Break length (minutes)', type: 'number', default: 5, min: 1, max: 30 },
      { key: 'gpu', label: 'Count a busy GPU as playing', type: 'bool', default: true },
      FOLDER_PROP,
    ],
    render(c, ctx) {
      const { props: p, tile, s, preview, rerender } = ctx;
      c.classList.add('w-gm-break');
      const d = dims(tile);
      const st = breakState(tile.id);
      const now = Date.now();
      const every = clamp(Number(p.every) || 60, 10, 240) * 60;
      const len = clamp(Number(p.length) || 5, 1, 30) * 60;
      const extra = ctx.extra || {};
      const f = typeof extra.feed === 'function' ? extra.feed('g_fps', { folder: p.folder }) : null;
      const mango = f && f.ok && f.found && f.session && f.session.live ? f.session : null;
      // GPU detection.
      const g = s && finite(s.gpuUtilPct) ? s.gpuUtilPct : -1;
      if (p.gpu && g >= 0) {
        if (g >= 50) { st.lowSince = 0; if (!st.hiSince) st.hiSince = now; if (!st.autoSince && now - st.hiSince > 60e3) st.autoSince = st.hiSince; }
        else { st.hiSince = 0; if (g < 30) { if (!st.lowSince) st.lowSince = now; if (st.autoSince && now - st.lowSince > 180e3) st.autoSince = 0; } }
      }
      let since = 0, how = '';
      if (preview) { since = now - 47 * 60e3; how = 'SAMPLE'; }
      else if (st.manual) { since = st.manual; how = 'MANUAL'; }
      else if (mango && mango.start !== st.mangoOff) { since = mango.start; how = 'MANGOHUD'; }
      else if (p.gpu && st.autoSince && st.autoSince > st.manualOff) { since = st.autoSince; how = 'GPU BUSY'; }
      const onBreak = st.breakUntil > now;
      if (st.breakUntil && !onBreak && !st.breakEnd) st.breakEnd = st.breakUntil;
      const from = Math.max(since, st.breakEnd || 0);
      const playing = since > 0 && !onBreak;
      const played = playing ? (now - from) / 1000 : 0;
      // Today's total.
      const day = new Date(now).toDateString();
      if (st.day !== day) { st.day = day; st.today = 0; }
      if (playing && st.tick && !preview) st.today += Math.min(5, (now - st.tick) / 1000);
      st.tick = now;
      const snoozed = st.snooze > now;
      const due = playing && played >= every && !snoozed;
      const left = snoozed ? (st.snooze - now) / 1000 : Math.max(0, every - played);
      c.classList.toggle('gm-due', due);
      top(c, due ? 'TIME FOR A BREAK' : onBreak ? 'ON A BREAK' : 'PLAY TIME', d.IW > 260 ? (preview ? '' : how) : '', preview);
      const body = add(h('div', `gm-brk-body${d.IW / d.IH > 1.7 ? ' gm-row-layout' : ''}`));
      const frac = onBreak ? 1 - (st.breakUntil - now) / (len * 1000) : playing ? clamp(played / every, 0, 1) : 0;
      const ring = K.ring(frac, onBreak ? clock((st.breakUntil - now) / 1000) : playing ? clock(played) : '—',
        onBreak ? 'stretch · water' : playing ? (due ? 'break due' : `break in ${span(left)}`) : 'not playing', { warnAt: due ? 0 : 2 });
      ring.classList.add('gm-brk-ring');
      if ((onBreak ? clock((st.breakUntil - now) / 1000) : playing ? clock(played) : '').length > 5) ring.classList.add('gm-long');
      add(body, ring);
      const side = add(h('div', 'gm-brk-side'));
      const stats = h('div', 'gm-brk-stats');
      add(side, stats);
      if (d.IW > 300 || d.IH > 260) {
        add(stats, add(h('div', 'gm-brk-line'), h('span', 'gm-brk-k', 'TODAY'), h('span', 'gm-brk-v', span(preview ? 2 * 3600 + 14 * 60 : Math.max(st.today, playing ? (now - Math.max(from, dayStart(now))) / 1000 : 0)))));
        if (d.IH > 140) add(stats, add(h('div', 'gm-brk-line'), h('span', 'gm-brk-k', 'EVERY'), h('span', 'gm-brk-v', span(every))));
      }
      const btns = add(h('div', 'gm-btns'));
      const act = (fn) => () => { if (preview) return; fn(); if (rerender) rerender(); };
      if (onBreak) add(btns, ibtn('gm-btn', 'fa-solid fa-play', 'Back to it', act(() => { st.breakEnd = now; st.breakUntil = 0; })));
      else if (playing) {
        add(btns, ibtn(`gm-btn${due ? ' gm-primary' : ''}`, 'fa-solid fa-mug-hot', 'Break', act(() => { st.breakUntil = now + len * 1000; st.breakEnd = 0; st.snooze = 0; })));
        if (due) add(btns, ibtn('gm-btn', 'fa-regular fa-clock', '+10 min', act(() => { st.snooze = now + 10 * 60e3; })));
        else add(btns, ibtn('gm-btn', 'fa-solid fa-stop', 'Stop', act(() => { st.manual = 0; st.autoSince = 0; st.manualOff = now; st.breakEnd = 0; if (mango) st.mangoOff = mango.start; })));
      } else add(btns, ibtn('gm-btn gm-primary', 'fa-solid fa-play', 'Start', act(() => { st.manual = now; st.breakEnd = 0; st.snooze = 0; })));
      add(side, btns);
      add(body, side);
      add(c, body);
    },
  });

  // ========================================================= your games

  const SOURCES_PROP = { key: 'sources', label: 'Launchers', type: 'select', default: 'steam,heroic,lutris', options: [['steam,heroic,lutris', 'Steam, Heroic and Lutris'], ['steam', 'Steam only'], ['heroic', 'Heroic only'], ['lutris', 'Lutris only']] };
  function sampleLibrary() {
    const now = Date.now();
    const H = 3600e3;
    const g = (name, src, last, mins) => ({ id: `${src}:${name}`, source: src, name, launch: '', last: now - last * H, playtime: mins, cover: '', hero: '' });
    return { found: { steam: true, heroic: true, lutris: true }, total: 42, sort: 'recent', games: [
      g('Cyberpunk 2077', 'steam', 2, 7940), g('Elden Ring', 'steam', 26, 12300), g('Hollow Knight', 'steam', 50, 2880), g('Baldur’s Gate 3', 'steam', 74, 18800),
      g('Hades II', 'steam', 122, 4020), g('Alan Wake 2', 'heroic', 170, 1300), g('Factorio', 'steam', 200, 31400), g('Celeste', 'lutris', 260, 840),
      g('Disco Elysium', 'heroic', 300, 2200), g('Outer Wilds', 'steam', 340, 1260), g('Stardew Valley', 'steam', 400, 9100), g('Portal 2', 'steam', 500, 980),
      g('Death Stranding', 'heroic', 600, 3300), g('Slay the Spire', 'steam', 700, 6600), g('Doom Eternal', 'steam', 800, 1900), g('Tunic', 'lutris', 900, 720),
      g('Control', 'heroic', 1000, 1440), g('Sekiro', 'steam', 1100, 3500), g('Inscryption', 'steam', 1200, 1100), g('Hitman 3', 'steam', 1300, 2100),
      g('Satisfactory', 'steam', 1400, 8000), g('Returnal', 'steam', 1500, 900), g('Pentiment', 'steam', 1600, 1200), g('Cocoon', 'steam', 1700, 360),
    ] };
  }
  // A cover: the launcher's own art, or a calm made-up one with the name.
  function hueOf(name) { let x = 0; for (const ch of String(name)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; }
  function coverEl(g, big) {
    if (g.cover && /^data:image\//.test(g.cover)) {
      const im = h('img', 'gm-cover-img');
      im.src = g.cover; im.alt = '';
      return im;
    }
    const ph = add(h('div', 'gm-cover-ph'), h('i', `gm-ph-ic ${SRC_ICON[g.source] || 'fa-solid fa-gamepad'}`), h('div', 'gm-ph-name', g.name));
    ph.style.setProperty('--hue', String(hueOf(g.name)));
    if (big) ph.classList.add('gm-big');
    return ph;
  }
  function libraryEmpty(c, f) {
    const looked = Object.keys(f.found || {}).filter((k) => f.found[k]);
    add(c, add(h('div', 'gm-setup gm-calm'), add(h('div', 'gm-setup-t'), add(h('div', 'gm-setup-h'), icon('fa-solid fa-gamepad'), h('span', null, 'No installed games found')),
      h('div', 'gm-setup-p', looked.length ? `${looked.map((x) => x[0].toUpperCase() + x.slice(1)).join(', ')} ${looked.length > 1 ? 'are' : 'is'} here, but no installed games were listed.`
        : 'Looked for Steam, Heroic and Lutris in your home folder (native and Flatpak). Install a game, or pick another launcher in the settings.'))));
  }

  W.define({
    id: 'gm-library', name: 'Game library', category: 'gaming', icon: 'fa-solid fa-table-cells-large',
    desc: 'Your installed Steam, Heroic and Lutris games as covers, most recently played first. Tap a cover to start the game.',
    size: { min: [2, 2], def: [8, 3], max: [16, 6] },
    props: [SOURCES_PROP,
      { key: 'sort', label: 'Order', type: 'select', default: 'recent', options: [['recent', 'Recently played'], ['playtime', 'Most played'], ['name', 'By name']] },
      { key: 'title', label: 'Title row', type: 'bool', default: true },
      { key: 'hours', label: 'Show play time', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-gm-library');
      const d = dims(tile);
      const st = state(`gm-lib:${tile.id}`, {});
      const showHead = p.title && d.IH > 190;
      const avail = d.IH - (showHead ? headPx(d) : 0);
      const gap = clamp(d.gap, 6, 12);
      const rows = Math.max(1, Math.round((avail + gap) / (d.IH > 500 ? 300 : 340)));
      const ch = (avail - (rows - 1) * gap) / rows;
      const cols = Math.max(1, Math.round((d.IW + gap) / (ch / 1.5 + gap)));
      const want = clamp(cols * rows, 4, 60);
      withData(c, ctx, 'g_library', { sources: p.sources, sort: p.sort, count: want <= 12 ? 12 : want <= 24 ? 24 : want <= 36 ? 36 : 60 }, sampleLibrary, (f, sample) => {
        const games = f.games || [];
        if (showHead) top(c, 'LIBRARY', `${f.total || games.length} GAMES`, sample);
        else if (sample) top(c, 'LIBRARY', '', sample);
        if (!games.length) return libraryEmpty(c, f);
        const grid = h('div', 'gm-covers');
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
        for (const g of games.slice(0, cols * rows)) {
          const cell = button(`gm-cover${st.started === g.id && Date.now() - st.startedAt < 8000 ? ' gm-starting' : ''}`, null, () => launchGame(ctx, g, st));
          add(cell, coverEl(g, ch > 220));
          if (p.hours && g.playtime > 0 && ch > 150) add(cell, add(h('span', 'gm-cover-chip'), h('i', SRC_ICON[g.source] || 'fa-solid fa-gamepad'), h('span', null, hours(g.playtime))));
          add(grid, cell);
        }
        add(c, grid);
        const fl = flashEl(st);
        if (fl) add(c, fl);
      });
    },
  });

  W.define({
    id: 'gm-continue', name: 'Continue playing', category: 'gaming', icon: 'fa-solid fa-circle-play',
    desc: 'The game you played last, big, with its play time and a Play button, and the few before it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [SOURCES_PROP],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-gm-continue');
      const d = dims(tile);
      const st = state(`gm-cont:${tile.id}`, {});
      withData(c, ctx, 'g_library', { sources: p.sources, sort: 'recent', count: 6, heroes: 1 }, sampleLibrary, (f, sample) => {
        const games = (f.games || []).slice(0, 6);
        if (!games.length) { top(c, 'CONTINUE', '', sample); return libraryEmpty(c, f); }
        const g = games[0];
        const wide = d.IW > 2.1 * d.IH && d.IW > 640;
        const body = add(h('div', `gm-cont-body${wide ? ' gm-row-layout' : ''}`));
        const hero = button('gm-cont-hero', null, () => launchGame(ctx, g, st));
        add(body, hero);
        if (g.hero && /^data:image\//.test(g.hero)) { const im = h('img', 'gm-cont-art'); im.src = g.hero; im.alt = ''; add(hero, im); }
        else if (g.cover && /^data:image\//.test(g.cover)) { const im = h('img', 'gm-cont-art gm-blur'); im.src = g.cover; im.alt = ''; add(hero, im); }
        else { const ph = h('div', 'gm-cont-ph'); ph.style.setProperty('--hue', String(hueOf(g.name))); add(hero, ph); }
        const info = add(h('div', 'gm-cont-info'),
          add(h('div', 'gm-cont-k'), h('span', null, 'CONTINUE'), sample ? h('span', 'gm-sample', 'SAMPLE') : null),
          h('div', 'gm-cont-name', g.name),
          h('div', 'gm-cont-meta', [g.last ? `Last played ${ago(g.last)}` : '', g.playtime ? `${hours(g.playtime)} played` : ''].filter(Boolean).join(' · ')));
        const startNow = st.started === g.id && Date.now() - st.startedAt < 8000;
        add(hero, info, add(h('div', `gm-play${startNow ? ' gm-starting' : ''}`), icon(startNow ? 'fa-solid fa-spinner' : 'fa-solid fa-play'), d.IW > 420 ? h('span', null, startNow ? 'Starting' : 'Play') : null));
        if (wide) {
          const more = games.slice(1, 1 + clamp(Math.floor((d.IW * 0.42) / Math.max(90, d.IH * 0.5)), 1, 5));
          const side = h('div', 'gm-cont-more');
          side.style.gridTemplateColumns = `repeat(${more.length}, minmax(0, 1fr))`;
          for (const x of more) add(side, add(button('gm-cover', null, () => launchGame(ctx, x, st)), coverEl(x, false)));
          if (more.length) add(body, side);
        }
        add(c, body);
        const fl = flashEl(st);
        if (fl) add(c, fl);
      });
    },
  });

  // ========================================================= the web

  function sampleNews() {
    const now = Date.now();
    const H = 3600e3;
    const it = (app, game, title, ago2, patch, text) => ({ app, game, title, url: 'https://store.steampowered.com/news/', at: now - ago2 * H, patch, text, source: 'Community Announcements' });
    return { auto: true, patches: true, apps: [], capsules: {}, items: [
      it('1091500', 'Cyberpunk 2077', 'Hotfix 2.31', 5, true, 'Fixed an issue where some quests could not progress · Improved stability on Linux and Steam Deck · Fixed missing reflections in Dogtown'),
      it('1245620', 'Elden Ring', 'Patch 1.16.1 notes', 30, true, 'Balance adjustments to several weapon skills · Fixed a bug with multiplayer summoning signs'),
      it('1145350', 'Hades II', 'The Warsong Update is live', 54, true, 'New Arcana cards · New weapon aspects · Quality of life changes to the Crossroads'),
      it('367520', 'Hollow Knight', 'Version 1.5.78 patch notes', 90, true, 'Fixed rare save corruption when quitting during a transition'),
      it('1086940', 'Baldur’s Gate 3', 'Hotfix #34', 140, true, 'Resolved crash when loading saves with many companions · Fixed tooltip flicker'),
      it('730', 'Counter-Strike 2', 'Counter-Strike 2 Update', 170, true, 'MAPS · Inferno · Fixed grenade exploit spot · Fixed various gaps in the world'),
      it('892970', 'Valheim', 'Patch 0.220.5', 230, true, 'Fixed fish not being caught in some biomes'),
    ] };
  }
  W.define({
    id: 'gm-patches', rows: '.gm-list', name: 'Patch radar', category: 'gaming', icon: 'fa-solid fa-satellite-dish',
    desc: 'Patch notes and news for your games from Steam: the ones you played last, or the app ids you list. Tap one to read it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'apps', label: 'Games (Steam app ids, or auto for the ones you played last)', type: 'text', default: 'auto' },
      { key: 'patches', label: 'Patch notes only', type: 'bool', default: true },
      { key: 'open', label: 'Tap opens the post', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-gm-patches');
      const d = dims(tile);
      const open = opener(ctx);
      withData(c, ctx, 'g_news', { apps: p.apps, patches: p.patches, count: 20 }, sampleNews, (f, sample) => {
        const items = f.items || [];
        const now = Date.now();
        const fresh = items.filter((x) => now - x.at < 3 * 864e5).length;
        top(c, p.patches ? 'PATCH RADAR' : 'GAME NEWS', fresh ? `${fresh} NEW THIS WEEK` : d.IW > 360 ? `${(f.apps || []).length || ''} GAMES`.trim() : '', sample);
        if (!items.length) return add(c, h('div', 'gm-empty', p.patches ? 'No patch notes in the latest posts.' : 'No news yet.'));
        const avail = d.IH - headPx(d);
        const rich = d.IW > 560 && avail > 230;
        const per = rowsFit(avail, rich ? 76 : 44);
        const cols = d.IW > 1500 ? 2 : 1;
        const n = Math.min(items.length, per * cols);
        const l = list(`gm-news-list${cols > 1 ? ' gm-2col' : ''}${rich ? ' gm-rich' : ''}`, Math.min(per, Math.ceil(n / cols)));
        for (const x of items.slice(0, n)) {
          const cap = (f.capsules || {})[x.app];
          const row = p.open ? button('gm-row gm-tap', null, () => open(x.url)) : h('div', 'gm-row');
          const pic = cap && /^data:image\//.test(cap) && d.IW > 420 ? (() => { const im = h('img', 'gm-cap'); im.src = cap; im.alt = ''; return im; })()
            : d.IW > 420 ? (() => { const ph = h('span', 'gm-cap gm-cap-ph', String(x.game || '?').slice(0, 1)); ph.style.setProperty('--hue', String(hueOf(x.game))); return ph; })() : null;
          add(l, add(row, pic, add(h('span', 'gm-c-body'), add(h('span', 'gm-c-top'), h('span', 'gm-c-game', x.game), x.patch && (rich || d.IW > 560) ? h('span', 'gm-badge', 'PATCH') : null),
            h('span', 'gm-c-title', x.title), rich && x.text ? h('span', 'gm-c-text', x.text) : null),
          h('span', `gm-c-when${now - x.at < 864e5 ? ' gm-new' : ''}`, ago(x.at, now).replace(' ago', ''))));
        }
        add(c, l);
      });
    },
  });

  function sampleFree() {
    const now = Date.now();
    return { show: 'both', partial: false,
      giveaways: [
        { title: 'Tunnel Runner', store: 'Epic Games Store', worth: '$19.99', end: now + 5 * 864e5, users: 81200, url: 'https://www.gamerpower.com/', image: '' },
        { title: 'Pixel Harbor', store: 'GOG', worth: '$9.99', end: now + 2 * 864e5, users: 23900, url: 'https://www.gamerpower.com/', image: '' },
        { title: 'Lantern Keeper', store: 'Steam', worth: '$14.99', end: now + 36 * 3600e3, users: 15400, url: 'https://www.gamerpower.com/', image: '' },
        { title: 'Starfold Tactics', store: 'Itch.io', worth: '$4.99', end: 0, users: 9800, url: 'https://www.gamerpower.com/', image: '' },
      ],
      deals: [
        { title: 'Hollow Knight', sale: 7.49, normal: 14.99, savings: 50, store: 'Steam', rating: 97, url: 'https://www.cheapshark.com/', image: '' },
        { title: 'Celeste', sale: 4.99, normal: 19.99, savings: 75, store: 'GOG', rating: 97, url: 'https://www.cheapshark.com/', image: '' },
        { title: 'Disco Elysium', sale: 9.99, normal: 39.99, savings: 75, store: 'Fanatical', rating: 92, url: 'https://www.cheapshark.com/', image: '' },
        { title: 'Outer Wilds', sale: 12.49, normal: 24.99, savings: 50, store: 'Humble Store', rating: 95, url: 'https://www.cheapshark.com/', image: '' },
      ] };
  }
  W.define({
    id: 'gm-free', name: 'Free games & deals', category: 'gaming', icon: 'fa-solid fa-gift',
    desc: 'Games free to keep right now on every store (GamerPower) beside the best-rated deals under your price (CheapShark). Tap one to open it.',
    size: { min: [3, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'show', label: 'Show', type: 'select', default: 'both', options: [['both', 'Free games and deals'], ['giveaways', 'Free games only'], ['deals', 'Deals only']] },
      { key: 'platform', label: 'Free games on', type: 'select', default: 'pc', options: [['pc', 'PC (all stores)'], ['steam', 'Steam'], ['epic-games-store', 'Epic Games Store'], ['gog', 'GOG'], ['itchio', 'itch.io'], ['ps5', 'PlayStation 5'], ['xbox-series-xs', 'Xbox Series'], ['switch', 'Nintendo Switch'], ['android', 'Android']] },
      { key: 'maxPrice', label: 'Deals up to (US $)', type: 'number', default: 15, min: 1, max: 200 },
      { key: 'open', label: 'Tap opens the store page', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-gm-free');
      const d = dims(tile);
      const open = opener(ctx);
      const avail0 = d.IH - headPx(d);
      const want = Math.max(1, Math.floor((d.IW + d.gap) / ((avail0 > 110 ? 210 : 230) + d.gap))) * (avail0 > 420 ? 2 : 1);
      const per = clamp(p.show === 'both' ? Math.ceil(want / 2) : want, 4, 16);
      withData(c, ctx, 'g_free', { show: p.show, platform: p.platform, maxPrice: p.maxPrice, count: per <= 8 ? 8 : 16 }, sampleFree, (f, sample) => {
        const gv = (f.giveaways || []).map((x) => ({ ...x, kind: 'free' }));
        const dl = (f.deals || []).map((x) => ({ ...x, kind: 'deal' }));
        const now = Date.now();
        top(c, p.show === 'deals' ? 'DEALS' : p.show === 'giveaways' ? 'FREE TO KEEP' : 'FREE & DEALS',
          d.IW > 380 ? [gv.length ? `${gv.length} FREE` : '', dl.length ? `UNDER $${clamp(Number(p.maxPrice) || 15, 1, 200)}` : ''].filter(Boolean).join(' · ') : '', sample);
        const avail = d.IH - headPx(d);
        const pics = avail > 110;
        const rows = avail > 420 ? 2 : 1;
        const maxCols = Math.max(1, Math.floor((d.IW + d.gap) / ((pics ? 210 : 230) + d.gap)));
        const take = maxCols * rows;
        // Free games first, deals after, alternating when there are both.
        const all = [];
        for (let i = 0; all.length < take && (i < gv.length || i < dl.length); i++) {
          if (p.show !== 'deals' && gv[i]) all.push(gv[i]);
          if (p.show !== 'giveaways' && dl[i] && all.length < take) all.push(dl[i]);
        }
        if (!all.length) return add(c, h('div', 'gm-empty', 'Nothing free or on sale right now.'));
        // Fewer cards than room: the same rows, wider cards.
        const cols = Math.min(maxCols, Math.max(1, Math.ceil(all.length / rows)));
        const strip = h('div', `gm-strip${pics ? '' : ' gm-nopic'}`);
        strip.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        strip.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
        for (const x of all) {
          const card = p.open && x.url ? button('gm-card gm-tap', null, () => open(x.url)) : h('div', 'gm-card');
          if (pics) {
            const pic = h('div', 'gm-card-pic');
            if (x.image && /^data:image\//.test(x.image)) { const im = h('img', null); im.src = x.image; im.alt = ''; add(pic, im); }
            else { pic.classList.add('gm-cap-ph'); pic.style.setProperty('--hue', String(hueOf(x.title))); add(pic, h('span', null, x.title)); }
            add(pic, x.kind === 'free' ? h('span', 'gm-tag gm-free-tag', 'FREE') : h('span', 'gm-tag', `−${x.savings}%`));
            add(card, pic);
          }
          add(card, h('div', 'gm-card-t', x.title));
          if (x.kind === 'free') {
            add(card, add(h('div', 'gm-card-m'), !pics ? h('span', 'gm-tag gm-free-tag', 'FREE') : null, h('span', 'gm-card-store', x.store),
              x.worth ? h('s', 'gm-card-was', x.worth) : null, x.end > now ? h('span', 'gm-card-end', `ends ${span((x.end - now) / 1000)}`) : null));
          } else {
            add(card, add(h('div', 'gm-card-m'), !pics ? h('span', 'gm-tag', `−${x.savings}%`) : null, h('span', 'gm-card-store', x.store),
              h('s', 'gm-card-was', money(x.normal)), h('b', 'gm-card-price', money(x.sale))));
          }
          add(strip, card);
        }
        add(c, strip);
      });
    },
  });

  // ------------------------------------------------------- release radar
  // One game per line: "Name | 2027-03-14" for a date you know, or a Steam
  // app id ("steam:1030300" or just the number) to follow its store date.
  function parseReleases(text) {
    const out = [];
    for (const l of lines(text, 30)) {
      const parts = l.split('|').map((x) => x.trim());
      const id = (parts.find((x) => /^(steam:)?\d{2,9}$/i.test(x)) || '').replace(/^steam:/i, '');
      const dm = parts.map((x) => /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(x)).find(Boolean);
      const name = parts.find((x) => x && !/^(steam:)?\d{2,9}$/i.test(x) && !/^\d{4}-\d{1,2}-\d{1,2}$/.test(x)) || '';
      if (dm) {
        const at = new Date(+dm[1], +dm[2] - 1, +dm[3]).getTime();
        if (Number.isFinite(at)) out.push({ name: name || 'Untitled', at, exact: true, appid: id });
      } else if (id) out.push({ name, appid: id, at: 0 });
    }
    return out;
  }
  function releaseText(r, now) {
    if (!r.at) return r.text || 'Date to be announced';
    const disp = r.display || 'date_full';
    if (disp === 'date_month') return fdate(r.at, { month: 'long', year: 'numeric' });
    if (disp === 'date_quarter') return `Q${Math.floor(new Date(r.at).getMonth() / 3) + 1} ${new Date(r.at).getFullYear()}`;
    if (disp === 'date_year') return String(new Date(r.at).getFullYear());
    if (disp === 'text_comingsoon') return r.text || 'Coming soon';
    return fdate(r.at, { weekday: 'short', day: 'numeric', month: 'short', year: new Date(r.at).getFullYear() !== new Date(now).getFullYear() ? 'numeric' : undefined });
  }
  function sampleReleases() {
    const now = Date.now();
    const D = 864e5;
    return { items: [
      { name: 'Starfall Odyssey', at: dayStart(now + 9 * D), exact: true }, { name: 'Iron Harbor', at: dayStart(now + 23 * D), exact: true },
      { name: 'Moonlit Garden', at: dayStart(now + 61 * D), display: 'date_month' }, { name: 'Project Ember', at: dayStart(now + 140 * D), display: 'date_quarter' },
      { name: 'Hollow Pines', at: dayStart(now - 3 * D), exact: true }, { name: 'Neon Drift 2', at: 0, text: 'Coming soon' },
    ] };
  }
  W.define({
    id: 'gm-releases', rows: '.gm-list', name: 'Release radar', category: 'gaming', icon: 'fa-solid fa-calendar-days',
    desc: 'Countdowns to the games you are waiting for: type a date, or a Steam app id to follow the date on its store page.',
    size: { min: [2, 2], def: [5, 3], max: [12, 6] },
    props: [{ key: 'games', label: 'Games, one per line: “Name | 2027-03-14” or a Steam app id', type: 'textarea', default: '' },
      { key: 'open', label: 'Tap opens the store page', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile, preview } = ctx;
      c.classList.add('w-gm-releases');
      const d = dims(tile);
      const open = opener(ctx);
      const mine = parseReleases(p.games);
      const ids = mine.filter((x) => x.appid && !x.exact).map((x) => x.appid);
      const draw = (items, sample) => {
        const now = Date.now();
        const up = items.filter((x) => x.at && daysTo(x.at, now) >= 0).sort((a, b) => a.at - b.at);
        const out = items.filter((x) => x.at && daysTo(x.at, now) < 0 && daysTo(x.at, now) > -30).sort((a, b) => b.at - a.at);
        const tba = items.filter((x) => !x.at);
        const all = [...up, ...tba, ...out];
        top(c, 'RELEASE RADAR', up.length && d.IW > 300 ? `${up.length} COMING` : '', sample);
        if (!all.length) return add(c, h('div', 'gm-empty', 'Nothing upcoming in your list.'));
        const next = up[0];
        const showHero = next && d.IH > 150;
        const wide = d.IW > 2.2 * d.IH && d.IW > 600;
        const body = add(h('div', `gm-rel-body${wide ? ' gm-row-layout' : ''}`));
        if (showHero) {
          const dd = daysTo(next.at, now);
          add(body, add(p.open && next.url ? button('gm-rel-hero gm-tap', null, () => open(next.url)) : h('div', 'gm-rel-hero'),
            add(h('div', 'gm-rel-n'), h('span', null, dd === 0 ? 'Today' : String(dd)), dd ? h('span', 'gm-unit', dd === 1 ? 'DAY' : 'DAYS') : null),
            h('div', 'gm-rel-name', next.name), h('div', 'gm-rel-date', releaseText(next, now))));
        }
        const rest = showHero ? all.filter((x) => x !== next) : all;
        const availH = wide ? d.IH - headPx(d) : d.IH - headPx(d) - (showHero ? Math.min(0.55 * d.IH, 220) : 0);
        if (rest.length && availH > 40) {
          const per = rowsFit(availH, 40);
          const n = Math.min(rest.length, per);
          const l = list('gm-rel-list', n);
          for (const x of rest.slice(0, n)) {
            const dd = x.at ? daysTo(x.at, now) : null;
            const row = p.open && x.url ? button('gm-row gm-tap', null, () => open(x.url)) : h('div', 'gm-row');
            add(l, add(row, h('span', 'gm-c-name', x.name || `App ${x.appid}`), d.IW > 380 ? h('span', 'gm-c-when', releaseText(x, now)) : null,
              h('span', `gm-c-num${dd !== null && dd < 0 ? ' gm-dim' : ''}`, dd === null ? 'TBA' : dd < 0 ? 'out' : dd === 0 ? 'today' : `${dd} d`)));
          }
          add(body, l);
        }
        add(c, body);
      };
      if (!mine.length) {
        if (preview) return draw(sampleReleases().items, true);
        top(c, 'RELEASE RADAR', '');
        return add(c, add(h('div', 'gm-setup'), add(h('div', 'gm-setup-t'), add(h('div', 'gm-setup-h'), icon('fa-solid fa-calendar-days'), h('span', null, 'Add the games you are waiting for')),
          h('div', 'gm-setup-p', 'In the settings, one per line: “Name | 2027-03-14”, or a Steam app id (the number in its store address) to follow its date.'))));
      }
      if (!ids.length) return draw(mine.map((x) => ({ ...x, url: x.appid ? `https://store.steampowered.com/app/${x.appid}` : '' })), false);
      withData(c, ctx, 'g_releases', { apps: ids.join(',') }, sampleReleases, (f, sample) => {
        if (sample) return draw(f.items, true);
        const by = {};
        for (const x of f.items || []) by[x.appid] = x;
        draw(mine.map((x) => {
          const s2 = x.exact ? null : by[x.appid];
          return s2 ? { ...x, name: x.name || s2.name, at: s2.at, display: s2.display, text: s2.text, url: s2.url } : { ...x, url: x.appid ? `https://store.steampowered.com/app/${x.appid}` : '' };
        }), false);
      });
    },
  });

  // ------------------------------------------------------------- Dota 2
  function sampleDota() {
    const now = Date.now();
    const H = 3600e3;
    const heroes = ['Pudge', 'Invoker', 'Lion', 'Juggernaut', 'Crystal Maiden', 'Axe', 'Shadow Fiend', 'Earthshaker', 'Sniper', 'Phantom Assassin'];
    const attrs = ['str', 'int', 'int', 'agi', 'int', 'str', 'agi', 'str', 'agi', 'agi'];
    const matches = Array.from({ length: 20 }, (_, i) => ({ id: String(8000000000 + i), hero: heroes[i % 10], attr: attrs[i % 10], win: [1, 1, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0][i] === 1,
      k: (i * 7) % 14, d: (i * 3) % 9 + 1, a: (i * 5) % 19, duration: 1900 + (i * 211) % 1500, at: now - (3 + i * 9) * H, gpm: 420 + (i * 37) % 300, xpm: 500 + (i * 41) % 300, lh: 120 + i * 9, party: 1 }));
    return { name: 'Player One', id: '0', avatar: '', rank: 'Archon 3', leaderboard: 0, wl: { win: 12, lose: 8 }, matches, url: 'https://www.opendota.com/' };
  }
  const ATTR = { str: 'gm-str', agi: 'gm-agi', int: 'gm-int', all: 'gm-uni' };
  W.define({
    id: 'gm-dota', rows: '.gm-list', name: 'Dota 2 matches', category: 'gaming', icon: 'fa-solid fa-shield',
    desc: 'Your recent Dota 2 matches from OpenDota: wins and losses, hero, kills, deaths and assists, and your rank. Needs public match data on.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'account', label: 'Dota 2 friend id (from OpenDota or Dotabuff)', type: 'text', default: '' },
      { key: 'open', label: 'Tap opens the match on OpenDota', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile, preview } = ctx;
      c.classList.add('w-gm-dota');
      const d = dims(tile);
      const open = opener(ctx);
      const draw = (f, sample) => {
        const ms = f.matches || [];
        const wl = f.wl || { win: ms.filter((m) => m.win).length, lose: ms.filter((m) => !m.win).length };
        const games = wl.win + wl.lose;
        top(c, 'DOTA 2', d.IW > 340 ? [f.rank ? f.rank.toUpperCase() : '', f.leaderboard ? `#${f.leaderboard}` : ''].filter(Boolean).join(' · ') : '', sample);
        const showTop = d.IH > 150;
        if (showTop) {
          const av = f.avatar && /^data:image\//.test(f.avatar) ? (() => { const im = h('img', 'gm-av'); im.src = f.avatar; im.alt = ''; return im; })() : h('span', 'gm-av gm-av-ph', String(f.name || '?').slice(0, 1).toUpperCase());
          const wr = games ? Math.round((100 * wl.win) / games) : 0;
          const strip = h('div', 'gm-results');
          for (const m of ms.slice(0, 20).reverse()) add(strip, h('i', m.win ? 'gm-w' : 'gm-l'));
          add(c, add(h('div', 'gm-dota-top'), av, add(h('div', 'gm-dota-who'), h('div', 'gm-dota-name', f.name), h('div', 'gm-dota-sub', games ? `${wl.win}–${wl.lose} in the last ${games} · ${wr}% won` : 'no recent matches')),
            d.IW > 520 ? strip : null));
        }
        const avail = d.IH - headPx(d) - (showTop ? 64 + d.gap : 0);
        if (!ms.length) return add(c, h('div', 'gm-empty', 'No recent matches.'));
        if (avail < 34) return null;
        const per = rowsFit(avail, 40);
        const cols = d.IW > 1400 ? 2 : 1;
        const n = Math.min(ms.length, per * cols);
        const l = list(`gm-dota-list${cols > 1 ? ' gm-2col' : ''}`, Math.min(per, Math.ceil(n / cols)));
        for (const m of ms.slice(0, n)) {
          const row = p.open && !sample ? button('gm-row gm-tap', null, () => open(`https://www.opendota.com/matches/${m.id}`)) : h('div', 'gm-row');
          add(l, add(row, h('span', `gm-wl ${m.win ? 'gm-w' : 'gm-l'}`, m.win ? 'W' : 'L'), h('i', `gm-attr ${ATTR[m.attr] || ''}`), h('span', 'gm-c-name', m.hero),
            h('span', 'gm-c-kda', `${m.k}/${m.d}/${m.a}`), d.IW / cols > 520 ? h('span', 'gm-c-num', `${m.gpm} gpm`) : null,
            d.IW / cols > 480 ? h('span', 'gm-c-num', clock(m.duration)) : null, h('span', 'gm-c-when', ago(m.at).replace(' ago', ''))));
        }
        return add(c, l);
      };
      if (!clip2(p.account)) {
        if (preview) return draw(sampleDota(), true);
        top(c, 'DOTA 2', '');
        return add(c, add(h('div', 'gm-setup'), add(h('div', 'gm-setup-t'), add(h('div', 'gm-setup-h'), icon('fa-solid fa-shield'), h('span', null, 'Add your Dota 2 friend id')),
          h('div', 'gm-setup-p', 'Find it in Dota 2 under your profile, or on opendota.com. In Dota 2 › Settings › Social, turn on “Expose public match data”.'))));
      }
      withData(c, ctx, 'g_dota', { account: p.account }, sampleDota, draw);
    },
  });
  const clip2 = (v) => String(v == null ? '' : v).trim();

  // ------------------------------------------------------- Helldivers 2
  function sampleHd() {
    const camp = (planet, sector, enemy, players, liberation, defense, left) => ({ planet, sector, enemy, players, liberation, defense: !!defense, left: left || 0, regen: 3 });
    return { war: 801, players: 48160, impact: 0.03, byFaction: { automatons: 36970, terminids: 7652, illuminate: 1185 },
      campaigns: [camp('Duma Tyr', 'Nanos', 'automatons', 28816, 41.2), camp('Brilliance', 'Orion', 'terminids', 3233, 12.6), camp('Curia', 'Marspira', 'automatons', 3178, 63.4, true, 75780),
        camp('Luxuriant', 'Jin Xi', 'terminids', 1696, 8.1), camp('Aesir Pass', 'Hydra', 'automatons', 1178, 3.8), camp('Matar Bay', 'Ursa', 'automatons', 1055, 22.7),
        camp('Overgoe Prime', 'Orion', 'terminids', 931, 0.4), camp('Alaraph', 'Trigon', 'illuminate', 228, 63.8)],
      major: { title: 'MAJOR ORDER', brief: 'Hold one of two designated planets to slow the Automaton advance, or liberate a fallen world to save its citizens.', left: 301342,
        tasks: [{ text: 'Hold Duma Tyr', done: true }, { text: 'Hold Curia', done: false }, { text: 'Liberate Matar Bay', done: false }], reward: 45 } };
  }
  const ENEMY = { terminids: 'Terminids', automatons: 'Automatons', illuminate: 'Illuminate', humans: 'Super Earth', unknown: 'Unknown' };
  W.define({
    id: 'gm-helldivers', rows: '.gm-list', name: 'Helldivers 2 war', category: 'gaming', icon: 'fa-solid fa-jet-fighter-up',
    desc: 'The galactic war in Helldivers 2: the Major Order and its time left, and the fronts with their liberation and how many divers fight there.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'brief', label: 'Show the Major Order’s briefing', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-gm-helldivers');
      const d = dims(tile);
      withData(c, ctx, 'g_helldivers', {}, sampleHd, (f, sample) => {
        top(c, 'GALACTIC WAR', `${compact(f.players)} DIVERS`, sample);
        const wide = d.IW > 1.9 * d.IH && d.IW > 700;
        const body = add(h('div', `gm-hd-body${wide ? ' gm-row-layout' : ''}`));
        const mo = f.major;
        const roomMo = mo && (wide || d.IH > 200);
        if (roomMo) {
          const done = mo.tasks.filter((t) => t.done).length;
          const box = add(h('div', 'gm-mo'), add(h('div', 'gm-mo-top'), h('span', 'gm-mo-k', mo.title || 'MAJOR ORDER'), h('span', 'gm-mo-left', mo.left > 0 ? `${span(mo.left)} left` : '')));
          if (p.brief && mo.brief && (wide ? d.IH > 250 : d.IH > 420)) add(box, h('div', 'gm-mo-brief', mo.brief));
          const tl = h('div', 'gm-mo-tasks');
          const room = wide ? Math.max(1, Math.floor((d.IH - headPx(d) - 80) / 34)) : d.IH > 330 ? 4 : 0;
          // All the objectives, or just the count when they do not all fit.
          const maxT = room >= mo.tasks.length ? room : 0;
          for (const t of mo.tasks.slice(0, maxT)) add(tl, add(h('div', `gm-mo-task${t.done ? ' gm-done' : ''}`), h('i', t.done ? 'fa-solid fa-square-check' : 'fa-regular fa-square'), h('span', null, t.text)));
          if (maxT) add(box, tl);
          else add(box, h('div', 'gm-mo-brief gm-one', `${done} of ${mo.tasks.length} objectives done`));
          if (mo.reward && (wide || d.IH > 360)) add(box, add(h('div', 'gm-mo-reward'), icon('fa-solid fa-medal'), h('span', null, `${mo.reward} medals`)));
          add(body, box);
        }
        const camps = f.campaigns || [];
        const avail = wide ? d.IH - headPx(d) : d.IH - headPx(d) - (roomMo ? (d.IH > 330 ? 170 : 74) : 0);
        if (camps.length && avail > 34) {
          const per = rowsFit(avail, 42);
          const cols = wide && d.IW > 1500 ? 2 : 1;
          const n = Math.min(camps.length, per * cols);
          const l = list(`gm-hd-list${cols > 1 ? ' gm-2col' : ''}`, Math.min(per, Math.ceil(n / cols)));
          const roomy = (wide ? d.IW * 0.6 : d.IW) / cols > 520;
          for (const x of camps.slice(0, n)) {
            const b = h('span', 'gm-hd-bar');
            const fill = h('span', 'gm-hd-fill');
            fill.style.width = `${clamp(x.liberation, 0, 100).toFixed(1)}%`;
            add(b, fill);
            add(l, add(h('div', `gm-row gm-${x.enemy}`), h('i', 'gm-fdot'), add(h('span', 'gm-c-name'), h('span', null, x.planet), roomy && x.sector ? h('span', 'gm-c-sec', x.sector) : null),
              x.defense ? h('span', 'gm-badge gm-hot', roomy ? `DEFEND · ${span(x.left)}` : 'DEFEND') : null,
              b, h('span', 'gm-c-num', `${num(x.liberation, 1)}%`), roomy ? h('span', 'gm-c-pl', compact(x.players)) : null));
          }
          add(body, l);
        }
        add(c, body);
        if (!wide && d.IW > 900 && d.IH > 520 && f.byFaction) {
          add(c, add(h('div', 'gm-chips'), ...Object.entries(f.byFaction).map(([k, v]) => add(h('span', `gm-chip gm-${k}`), h('i', 'gm-fdot'), h('span', null, ENEMY[k] || k), h('b', null, compact(v))))));
        }
      });
    },
  });

  // ===================================================== the daily puzzle

  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  function fenBoard(fen) {
    const b = [];
    for (const row of String(fen).split(' ')[0].split('/')) {
      const r = [];
      for (const ch of row) { if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) r.push(''); else r.push(ch); }
      b.push(r.slice(0, 8));
    }
    while (b.length < 8) b.push(['', '', '', '', '', '', '', '']);
    return b.slice(0, 8);
  }
  const sqOf = (s) => ({ c: s.charCodeAt(0) - 97, r: 8 - Number(s[1]) });
  const nameOf = (r, c) => `${String.fromCharCode(97 + c)}${8 - r}`;
  const isWhite = (pc) => !!pc && pc === pc.toUpperCase();
  // Plays a move given as UCI (e2e4, e7e8q) on a copy of the board, with
  // castling, en passant and promotion.
  function applyUci(board, uci) {
    const b = board.map((r) => r.slice());
    const f = sqOf(uci.slice(0, 2)), t = sqOf(uci.slice(2, 4));
    const pc = b[f.r][f.c];
    if (!pc) return b;
    if (/p/i.test(pc) && f.c !== t.c && !b[t.r][t.c]) b[f.r][t.c] = '';
    if (/k/i.test(pc) && Math.abs(t.c - f.c) === 2) {
      const rookFrom = t.c > f.c ? 7 : 0, rookTo = t.c > f.c ? 5 : 3;
      b[f.r][rookTo] = b[f.r][rookFrom]; b[f.r][rookFrom] = '';
    }
    b[t.r][t.c] = uci[4] ? (isWhite(pc) ? uci[4].toUpperCase() : uci[4].toLowerCase()) : pc;
    b[f.r][f.c] = '';
    return b;
  }
  function samplePuzzle() {
    return { id: 'sample', fen: 'r4rk1/pp1q1ppp/2n5/2p3N1/3p1P2/3P2Pb/PPPBBK1P/R2Q4 w - - 1 1', solution: ['g3g4', 'h3g4', 'e2g4'], rating: 1880, plays: 112124,
      themes: ['middlegame', 'advantage', 'short'], lastMove: 'd8d7', players: [], perf: 'Rapid', url: 'https://lichess.org/training/daily' };
  }
  W.define({
    id: 'gm-chess-puzzle', name: 'Chess puzzle', category: 'gaming', icon: 'fa-solid fa-chess-knight',
    desc: 'Lichess’s puzzle of the day, played on the panel: tap a piece, then its square. A hint and the answer are a tap away.',
    size: { min: [2, 2], def: [6, 4], max: [10, 6] },
    props: [{ key: 'coords', label: 'Square names on the board', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile, preview, rerender } = ctx;
      c.classList.add('w-gm-chess-puzzle');
      const d = dims(tile);
      const open = opener(ctx);
      withData(c, ctx, 'g_puzzle', {}, samplePuzzle, (f, sample) => {
        const st = state(`gm-pz:${tile.id}`, {});
        const reset = () => Object.assign(st, { id: f.id, board: fenBoard(f.fen), ply: 0, sel: null, msg: '', msgAt: 0, solved: false, wrong: 0, hint: false, last: f.lastMove ? [f.lastMove.slice(0, 2), f.lastMove.slice(2, 4)] : null, busy: false });
        if (st.id !== f.id || !st.board) reset();
        const white = / w /.test(f.fen);
        const sol = f.solution || [];
        const side = d.IW - d.IH > 170;
        const showHead = !side;
        if (showHead) top(c, 'DAILY PUZZLE', st.solved ? 'SOLVED' : `${white ? 'WHITE' : 'BLACK'} TO MOVE`, sample, st.solved ? 'gm-ok' : '');
        const boardPx = Math.floor(Math.max(80, Math.min(side ? d.IH : d.IH - headPx(d), side ? d.IW - 170 : d.IW)) / 8) * 8;
        const body = add(h('div', `gm-pz-body${side ? ' gm-row-layout' : ''}`));
        const brd = h('div', 'gm-board');
        brd.style.width = `${boardPx}px`; brd.style.height = `${boardPx}px`;
        brd.style.setProperty('--sq', `${boardPx / 8}px`);
        const expect = sol[st.ply] || '';
        const press = (name) => {
          if (preview || st.solved || st.busy) return;
          const s0 = sqOf(name);
          const pc = st.board[s0.r][s0.c];
          const mine = pc && isWhite(pc) === white;
          if (!st.sel || (mine && st.sel !== name)) { if (mine) st.sel = name; rerender(); return; }
          if (st.sel === name) { st.sel = null; rerender(); return; }
          const uci = st.sel + name;
          st.sel = null;
          if (expect && uci === expect.slice(0, 4)) {
            st.board = applyUci(st.board, expect);
            st.last = [expect.slice(0, 2), expect.slice(2, 4)];
            st.ply += 1; st.hint = false; st.msg = ''; st.wrong = 0;
            if (st.ply >= sol.length) { st.solved = true; rerender(); return; }
            st.busy = true;
            setTimeout(() => {
              const rep = sol[st.ply];
              if (rep && st.id === f.id) { st.board = applyUci(st.board, rep); st.last = [rep.slice(0, 2), rep.slice(2, 4)]; st.ply += 1; }
              st.busy = false;
              if (st.ply >= sol.length) st.solved = true;
              rerender();
            }, 550);
          } else { st.wrong += 1; st.msg = st.wrong > 1 ? 'Still not it. Try the hint.' : 'Not the move. Try again.'; st.msgAt = Date.now(); }
          rerender();
        };
        for (let i = 0; i < 64; i++) {
          const vr = Math.floor(i / 8), vc = i % 8;
          const r = white ? vr : 7 - vr, cc = white ? vc : 7 - vc;
          const name = nameOf(r, cc);
          const pc = st.board[r][cc];
          const cls = ['gm-sq', (r + cc) % 2 ? 'gm-dk' : 'gm-lt'];
          if (st.sel === name) cls.push('gm-sel');
          if (st.last && st.last.includes(name)) cls.push('gm-lastmv');
          if (st.hint && expect && expect.slice(0, 2) === name) cls.push('gm-hint');
          const sq = button(cls.join(' '), null, () => press(name));
          if (pc) add(sq, h('span', `gm-pc ${isWhite(pc) ? 'gm-pw' : 'gm-pb'}`, `${GLYPH[pc.toLowerCase()] || ''}︎`));
          if (p.coords && boardPx >= 200) {
            if (vc === 0) add(sq, h('span', 'gm-rk', String(8 - r)));
            if (vr === 7) add(sq, h('span', 'gm-fl', String.fromCharCode(97 + cc)));
          }
          add(brd, sq);
        }
        add(body, brd);
        const info = h('div', 'gm-pz-info');
        const msgOn = st.msg && Date.now() - st.msgAt < 5000;
        if (side) {
          add(info, add(h('div', 'gm-pz-k'), h('span', null, 'DAILY PUZZLE'), sample ? h('span', 'gm-sample', 'SAMPLE') : null));
          add(info, h('div', `gm-pz-turn${st.solved ? ' gm-ok' : ''}`, st.solved ? 'Solved' : st.busy ? 'Opponent…' : `${white ? 'White' : 'Black'} to move`));
          add(info, h('div', `gm-pz-msg${msgOn ? ' gm-hot' : ''}`, msgOn ? st.msg : st.solved ? `Found in ${Math.ceil(sol.length / 2)} move${sol.length > 2 ? 's' : ''}.` : `Find the best move · ${Math.ceil(sol.length / 2)} to play`));
          if (d.IH > 260) add(info, add(h('div', 'gm-pz-meta'), h('span', null, `Rating ${f.rating || '—'}`), f.plays ? h('span', null, `${compact(f.plays)} plays`) : null));
          if (d.IH > 330 && (f.themes || []).length) add(info, add(h('div', 'gm-chips'), ...f.themes.slice(0, 3).map((t) => h('span', 'gm-chip', t.replace(/([A-Z])/g, ' $1').toLowerCase()))));
        } else if (msgOn) add(info, h('div', 'gm-pz-msg gm-hot', st.msg));
        const btns = add(h('div', 'gm-btns'),
          !st.solved ? ibtn('gm-btn', 'fa-regular fa-lightbulb', d.IW > 420 ? 'Hint' : '', () => { if (preview) return; st.hint = true; rerender(); }) : null,
          ibtn('gm-btn', 'fa-solid fa-rotate-left', d.IW > 420 ? 'Again' : '', () => { if (preview) return; reset(); rerender(); }),
          side && d.IW > 520 ? ibtn('gm-btn', 'fa-solid fa-arrow-up-right-from-square', 'Lichess', () => open(f.url)) : null);
        if (side || d.IH - boardPx - headPx(d) > 40) add(info, btns);
        add(body, info);
        add(c, body);
      });
    },
  });

  // ======================================================== five letters

  const WORDS = ('about above actor acute admit adopt adult after again agent agree ahead alarm album alert alien align alike alive allow alone along alter amber among angel anger angle angry apart apple apply arena argue arise armor array arrow aside asset audio avoid awake award aware '
    + 'bacon badge basic beach beard beast begin being bench berry birth black blade blame blank blast blaze bleak blend bless blind block bloom board boast bonus boost booth brain brake brand brave bread break brick bride brief bring broad brook brown brush build built bunch burst buyer '
    + 'cabin cable camel candy canoe cargo carry catch cause chain chair chalk charm chart chase cheap check cheek cheer chess chest chief child chill chord civic claim class clean clear clerk click cliff climb clock close cloth cloud coach coast cocoa color comet coral couch count court cover craft crane crash crawl cream crest crisp crowd crown crumb crust curve cycle '
    + 'daily dance dealt death debut decay delay delta dense depth diary dizzy dodge donor doubt dough draft drain drama drawn dream dress drift drill drink drive drone dwarf eager eagle early earth easel eight elbow elder elect elite ember empty enemy enjoy enter entry equal error essay event every exact exile exist extra '
    + 'fable faint fairy faith false fancy feast fence ferry fever fiber field fifth fight final flame flash fleet flesh float flock flood floor flour fluid flute focus foggy force forge forth forum found frame frank fresh front frost fruit fully funny '
    + 'gauge ghost giant given glade glass gleam globe glory glove grace grade grain grand grant grape graph grasp grass grave great green greet grief grill grind group grove guard guess guest guide guild '
    + 'habit happy harsh haste haven heart heavy hedge hello hinge hobby honey honor horse hotel house human humor hurry ideal image index inner input irony issue ivory jelly jewel joint jolly judge juice jumbo '
    + 'karma kayak knife knock known label laser latch later laugh layer learn lemon level lever light limit linen liver local lodge logic loose lucky lunar lunch lyric magic major maker manor maple march match mayor medal media melon mercy merit metal meter might minor mirth model money month moral motor mount mouse mouth movie music '
    + 'naval nerve never newly night ninja noble noise north novel nurse oasis ocean offer often olive onion opera orbit order organ other otter outer owner oxide ozone '
    + 'paint panel paper party pasta patch pause peace peach pearl pedal penny perch phase phone photo piano piece pilot pixel pizza place plain plane plant plate plaza plume point polar porch pouch power press price pride prime print prize probe proof proud prove pulse punch pupil puppy purse '
    + 'quack queen query quest quick quiet quilt quota quote radar radio raise rally ranch range rapid raven reach react ready realm rebel relax relay reply rider ridge rifle right rigid rival river roast robin robot rocky rogue round route royal rugby ruler rural '
    + 'salad sauce scale scene scent scope score scout scrap sense serve seven shade shake shape share shark sharp sheep shelf shell shift shine shirt shock shore short shout sight silly skill skirt slate sleep slice slide slope smart smile smoke snack snake solar solid solve sound south space spare spark speak spear speed spell spend spice spike spine spoon sport spray squad stack staff stage stair stake stamp stand stark start state steam steel steep stick still stock stone storm story stove straw strip study style sugar suite sunny super surge swamp sweet swift sword '
    + 'table taste teach tempo thank theme thick thief thing think third thorn three throw thumb tiger tight timer title toast token topic torch total touch tough tower toxic trace track trade trail train trait treat trend trial tribe trick troop truck truly trunk trust truth tulip tumor tutor twist '
    + 'ultra uncle under union unity until upper upset urban usage usual valid value valve vapor vault venue verse video vigor vinyl viola virus visit vital vivid vocal voice wagon waist watch water whale wheat wheel while whirl white whole width witch world worry worth woven wrist write '
    + 'yacht yearn yield young youth zebra zesty').split(' ');
  const KEYROWS = ['qwertyuiop', 'asdfghjkl', '⏎zxcvbnm⌫'];
  // Colours for a guess against the answer, counting repeated letters right.
  function score(guess, answer) {
    const res = Array(5).fill('gm-x');
    const left = {};
    for (let i = 0; i < 5; i++) { if (guess[i] === answer[i]) res[i] = 'gm-g'; else left[answer[i]] = (left[answer[i]] || 0) + 1; }
    for (let i = 0; i < 5; i++) if (res[i] !== 'gm-g' && left[guess[i]] > 0) { res[i] = 'gm-y'; left[guess[i]] -= 1; }
    return res;
  }
  const dayNo = (t = Date.now()) => Math.floor((dayStart(t) - new Date(2024, 0, 1).getTime()) / 864e5 + 0.5);
  W.define({
    id: 'gm-wordle', name: 'Five letters', category: 'gaming', icon: 'fa-solid fa-spell-check',
    desc: 'Guess the five-letter word in six tries: green is right, amber is in the word elsewhere. One word a day, or as many as you like.',
    size: { min: [4, 3], def: [8, 4], max: [12, 6] },
    props: [
      { key: 'mode', label: 'Words', type: 'select', default: 'daily', options: [['daily', 'One a day'], ['endless', 'As many as I like']] },
      { key: 'played', label: 'Games played', type: 'number', default: 0, min: 0, max: 100000 },
      { key: 'wins', label: 'Games won', type: 'number', default: 0, min: 0, max: 100000 },
      { key: 'streak', label: 'Current streak', type: 'number', default: 0, min: 0, max: 100000 },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'wordle');
      c.classList.add('w-gm-wordle');
      const d = dims(tile);
      const today = dayNo();
      const st = state(`gm-wd:${tile.id}`, {});
      const daily = p.mode !== 'endless';
      if (!st.answer || (daily && st.day !== today) || st.mode !== p.mode) {
        Object.assign(st, { mode: p.mode, day: today, answer: daily ? WORDS[(today * 7919) % WORDS.length] : WORDS[rnd(WORDS.length)], guesses: [], cur: '', done: '', msg: '', msgAt: 0 });
        if (preview) Object.assign(st, { guesses: ['crane', 'moist'], cur: 'gho' });
      }
      const finish = (won) => {
        st.done = won ? 'won' : 'lost';
        save({ played: (Number(p.played) || 0) + 1, wins: (Number(p.wins) || 0) + (won ? 1 : 0), streak: won ? (Number(p.streak) || 0) + 1 : 0 });
      };
      const key = (k) => {
        if (preview || st.done) return;
        if (k === '⌫') st.cur = st.cur.slice(0, -1);
        else if (k === '⏎') {
          if (st.cur.length < 5) { st.msg = 'Five letters, please'; st.msgAt = Date.now(); }
          else {
            st.guesses.push(st.cur);
            const g = st.cur;
            st.cur = '';
            if (g === st.answer) finish(true); else if (st.guesses.length >= 6) finish(false);
          }
        } else if (st.cur.length < 5) st.cur += k;
        rerender();
      };
      const wins = Number(p.wins) || 0, played = Number(p.played) || 0;
      top(c, 'FIVE LETTERS', d.IW > 420 ? (daily ? `DAY ${today}` : 'ENDLESS') + (played ? ` · ${Math.round((100 * wins) / played)}% WON · STREAK ${Number(p.streak) || 0}` : '') : '', preview);
      const wide = d.IW > 1.25 * d.IH;
      const body = add(h('div', `gm-wd-body${wide ? ' gm-row-layout' : ''}`));
      const avail = d.IH - headPx(d);
      const cell = Math.floor(Math.min(wide ? avail / 6.3 : (avail * 0.55) / 6.3, (wide ? d.IW * 0.42 : d.IW) / 5.4));
      const grid = h('div', 'gm-wd-grid');
      grid.style.setProperty('--cell', `${Math.max(18, cell)}px`);
      const keyState = {};
      for (const g of st.guesses) score(g, st.answer).forEach((cl, i) => { const k = g[i]; if (keyState[k] !== 'gm-g' && !(keyState[k] === 'gm-y' && cl === 'gm-x')) keyState[k] = cl; });
      const msgOn = st.msg && Date.now() - st.msgAt < 2500;
      for (let r = 0; r < 6; r++) {
        const g = st.guesses[r];
        const isCur = !g && r === st.guesses.length && !st.done;
        const sc = g ? score(g, st.answer) : null;
        const rowEl = h('div', `gm-wd-row${isCur && msgOn ? ' gm-shake' : ''}`);
        for (let i = 0; i < 5; i++) {
          const ch = g ? g[i] : isCur ? st.cur[i] || '' : '';
          add(rowEl, h('span', `gm-wd-cell${sc ? ` ${sc[i]}` : ch ? ' gm-typed' : ''}`, ch.toUpperCase()));
        }
        add(grid, rowEl);
      }
      add(body, grid);
      const right = h('div', 'gm-wd-side');
      if (st.done) {
        add(right, add(h('div', `gm-wd-end ${st.done === 'won' ? 'gm-ok' : 'gm-hot'}`),
          h('div', 'gm-wd-end-h', st.done === 'won' ? ['Genius', 'Magnificent', 'Impressive', 'Splendid', 'Great', 'Phew'][st.guesses.length - 1] || 'Solved' : 'The word was'),
          h('div', 'gm-wd-word', st.answer.toUpperCase()),
          h('div', 'gm-wd-end-s', daily ? 'A new word tomorrow.' : ''),
          !daily ? ibtn('gm-btn gm-primary', 'fa-solid fa-rotate-right', 'New word', () => { if (preview) return; st.answer = ''; rerender(); }) : null));
      } else {
        const kb = h('div', 'gm-kb');
        for (const row of KEYROWS) {
          const re = h('div', 'gm-kb-row');
          for (const k of row) add(re, button(`gm-key${keyState[k] ? ` ${keyState[k]}` : ''}${k === '⏎' || k === '⌫' ? ' gm-key-wide' : ''}`, k === '⏎' ? 'ENTER' : k.toUpperCase(), () => key(k)));
          add(kb, re);
        }
        add(right, kb);
      }
      if (msgOn) add(right, h('div', 'gm-wd-msg', st.msg));
      add(body, right);
      add(c, body);
    },
  });

  // ========================================================= minesweeper

  const DENSITY = { easy: 0.12, normal: 0.16, hard: 0.2 };
  W.define({
    id: 'gm-mines', name: 'Minesweeper', category: 'gaming', icon: 'fa-solid fa-bomb',
    desc: 'Clear the field without touching a mine. The board fills the tile; the first tap is always safe, and the flag button marks mines.',
    size: { min: [3, 2], def: [6, 4], max: [16, 6] },
    props: [{ key: 'level', label: 'Difficulty', type: 'select', default: 'normal', options: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']] }],
    render(c, ctx) {
      const { props: p, tile, preview, rerender } = ctx;
      c.classList.add('w-gm-mines');
      const d = dims(tile);
      const avail = d.IH - headPx(d);
      const target = d.IH > 400 ? 46 : 40;
      const cols = clamp(Math.floor(d.IW / target), 5, 40);
      const rows = clamp(Math.floor(avail / target), 4, 16);
      const density = DENSITY[p.level] || DENSITY.normal;
      const st = state(`gm-ms:${tile.id}`, {});
      const fresh = () => Object.assign(st, { cols, rows, level: p.level, mines: Math.max(3, Math.round(cols * rows * density)), cells: Array.from({ length: cols * rows }, () => ({ m: false, n: 0, o: false, f: false })), gen: false, over: '', t0: 0, t1: 0, flag: false, boom: -1 });
      if (st.cols !== cols || st.rows !== rows || st.level !== p.level || !st.cells) fresh();
      const nb = (i) => {
        const x = i % cols, y = Math.floor(i / cols), out = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx, Y = y + dy;
          if (X >= 0 && X < cols && Y >= 0 && Y < rows) out.push(Y * cols + X);
        }
        return out;
      };
      const generate = (safe) => {
        const banned = new Set([safe, ...nb(safe)]);
        const spots = shuffle(st.cells.map((_, i) => i).filter((i) => !banned.has(i))).slice(0, st.mines);
        for (const i of spots) st.cells[i].m = true;
        st.cells.forEach((cl, i) => { cl.n = nb(i).filter((j) => st.cells[j].m).length; });
        st.gen = true; st.t0 = Date.now();
      };
      const reveal = (i) => {
        const q = [i];
        while (q.length) {
          const j = q.pop();
          const cl = st.cells[j];
          if (cl.o || cl.f) continue;
          cl.o = true;
          if (cl.m) { st.over = 'lost'; st.boom = j; st.t1 = Date.now(); return; }
          if (cl.n === 0) for (const k of nb(j)) if (!st.cells[k].o) q.push(k);
        }
        if (st.cells.every((cl) => cl.m || cl.o)) { st.over = 'won'; st.t1 = Date.now(); }
      };
      const tap = (i) => {
        if (preview || st.over) return;
        const cl = st.cells[i];
        if (st.flag && !cl.o) cl.f = !cl.f;
        else if (cl.o && cl.n > 0) {
          // A number with its mines flagged opens the rest around it.
          const around = nb(i);
          if (around.filter((j) => st.cells[j].f).length === cl.n) for (const j of around) if (!st.over) reveal(j);
        } else if (!cl.f) { if (!st.gen) generate(i); reveal(i); }
        rerender();
      };
      if (preview && !st.gen) { generate(Math.floor(cols * rows / 2) + Math.floor(cols / 2)); reveal(Math.floor(cols * rows / 2) + Math.floor(cols / 2)); }
      const flags = st.cells.filter((x) => x.f).length;
      const secs = st.t0 ? ((st.t1 || Date.now()) - st.t0) / 1000 : 0;
      const timeEl = h('span', null, clock(secs));
      const hd = head(st.over === 'won' ? 'CLEARED' : st.over === 'lost' ? 'BOOM' : 'MINESWEEPER', null);
      const right = add(h('span', 'gm-hr'), preview && d.IW > 520 ? h('span', 'gm-sample', 'SAMPLE') : null,
        add(h('span', 'gm-ms-count'), icon('fa-solid fa-bomb'), h('span', null, String(st.mines - flags))),
        add(h('span', 'gm-ms-count'), icon('fa-regular fa-clock'), timeEl),
        ibtn(`gm-mini${st.flag ? ' gm-on' : ''}`, 'fa-solid fa-flag', d.IW > 420 ? (st.flag ? 'Flagging' : 'Flag') : '', () => { if (preview) return; st.flag = !st.flag; rerender(); }),
        ibtn('gm-mini', 'fa-solid fa-rotate-right', d.IW > 520 ? 'New' : '', () => { if (preview) return; fresh(); rerender(); }));
      add(hd, right);
      add(c, hd);
      const grid = h('div', `gm-ms-grid${st.over ? ` gm-${st.over}` : ''}`);
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
      st.cells.forEach((cl, i) => {
        const show = cl.o || (st.over === 'lost' && cl.m);
        const cls = `gm-ms-c${show ? ' gm-open' : ''}${show && cl.m ? ' gm-mine' : ''}${i === st.boom ? ' gm-boom' : ''}${show && !cl.m && cl.n ? ` gm-n${cl.n}` : ''}${!show && cl.f ? ' gm-flagged' : ''}${st.over === 'lost' && cl.f && !cl.m ? ' gm-wrongflag' : ''}`;
        const b = button(cls, null, () => tap(i));
        if (show && cl.m) add(b, icon('fa-solid fa-bomb'));
        else if (show && cl.n) add(b, h('span', null, String(cl.n)));
        else if (!show && cl.f) add(b, icon('fa-solid fa-flag'));
        add(grid, b);
      });
      add(c, grid);
      if (st.t0 && !st.over) ticker(c, 1000, () => { if (!st.over && st.t0) timeEl.textContent = clock((Date.now() - st.t0) / 1000); });
      if (st.over) add(c, add(button(`gm-over gm-${st.over}`, null, () => { if (preview) return; fresh(); rerender(); }), h('div', 'gm-over-h', st.over === 'won' ? `Cleared in ${clock(secs)}` : 'You hit a mine'), h('div', 'gm-over-s', 'Tap for a new field')));
    },
  });

  // ============================================================= stacker

  W.define({
    id: 'gm-stacker', name: 'Stacker', category: 'gaming', icon: 'fa-solid fa-layer-group',
    desc: 'The arcade tower: a row of blocks slides back and forth; tap to drop it on the one below. What hangs over falls off. Reach the top.',
    size: { min: [2, 3], def: [3, 5], max: [6, 6] },
    props: [{ key: 'best', label: 'Best height', type: 'number', default: 0, min: 0, max: 100 }],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'stacker');
      c.classList.add('w-gm-stacker');
      const d = dims(tile);
      const COLS = 7;
      const avail = d.IH - headPx(d);
      const rows = clamp(Math.round(avail / (d.IW / COLS)), 8, 16);
      const st = state(`gm-st:${tile.id}`, {});
      const fresh = () => Object.assign(st, { rows, placed: [], x: 0, w: 3, dir: 1, over: '', cut: null, t: Date.now() });
      if (st.rows !== rows || !st.placed) fresh();
      if (preview && !st.placed.length) Object.assign(st, { placed: [{ x: 2, w: 3 }, { x: 2, w: 3 }, { x: 3, w: 2 }, { x: 3, w: 2 }], x: 1, w: 2 });
      const level = st.placed.length;
      const maxW = (lv) => (lv >= Math.floor(st.rows * 0.66) ? 1 : lv >= Math.floor(st.rows * 0.33) ? 2 : 3);
      const period = () => Math.max(45, 150 - level * 8);
      const drop = () => {
        if (preview) return;
        if (st.over) { fresh(); rerender(); return; }
        const prev = st.placed[level - 1] || { x: 0, w: COLS };
        const a = Math.max(st.x, prev.x), b = Math.min(st.x + st.w, prev.x + prev.w);
        const nw = b - a;
        const cut = [];
        for (let i = st.x; i < st.x + st.w; i++) if (i < a || i >= b) cut.push(i);
        st.cut = cut.length ? { level, cells: cut, at: Date.now() } : null;
        if (nw <= 0) { st.over = 'lost'; }
        else {
          st.placed.push({ x: a, w: nw });
          if (st.placed.length >= st.rows) st.over = 'won';
          else { st.w = Math.min(nw, maxW(st.placed.length)); st.x = st.placed.length % 2 ? 0 : COLS - st.w; st.dir = st.x === 0 ? 1 : -1; }
        }
        if (st.over && st.placed.length > (Number(p.best) || 0)) save({ best: st.placed.length });
        rerender();
      };
      top(c, st.over === 'won' ? 'YOU MADE IT' : st.over ? 'GAME OVER' : 'STACKER', `${level}/${st.rows}${Number(p.best) ? ` · BEST ${p.best}` : ''}`, preview);
      const board = button(`gm-stk${st.over ? ` gm-${st.over}` : ''}`, null, drop);
      board.style.gridTemplateColumns = `repeat(${COLS}, minmax(0, 1fr))`;
      board.style.gridTemplateRows = `repeat(${st.rows}, minmax(0, 1fr))`;
      const moving = [];
      for (let r = st.rows - 1; r >= 0; r--) {
        for (let x = 0; x < COLS; x++) {
          const pl = st.placed[r];
          let cls = 'gm-stk-c';
          if (pl && x >= pl.x && x < pl.x + pl.w) cls += ' gm-on';
          else if (r === level && !st.over && x >= st.x && x < st.x + st.w) cls += ' gm-mv';
          else if (st.cut && st.cut.level === r && st.cut.cells.includes(x) && Date.now() - st.cut.at < 700) cls += ' gm-cut';
          if (r === st.rows - 1) cls += ' gm-goal';
          const e = h('div', cls);
          if (r === level) moving.push(e);
          add(board, e);
        }
      }
      add(c, board);
      if (st.over) add(c, add(h('div', `gm-over gm-${st.over === 'won' ? 'won' : 'lost'}`), h('div', 'gm-over-h', st.over === 'won' ? 'To the top!' : `Height ${level}`), h('div', 'gm-over-s', 'Tap to play again')));
      else if (!preview) {
        const step = () => {
          if (st.x + st.dir < 0 || st.x + st.dir + st.w > COLS) st.dir = -st.dir;
          st.x += st.dir;
          moving.forEach((e, x) => { e.className = `gm-stk-c${x >= st.x && x < st.x + st.w ? ' gm-mv' : ''}${level === st.rows - 1 ? ' gm-goal' : ''}`; });
        };
        ticker(c, period(), step);
      }
    },
  });

  // ============================================================ blackjack

  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  function handValue(cards) {
    let v = 0, aces = 0;
    for (const cd of cards) { const r = cd.r; if (r === 'A') { aces += 1; v += 11; } else v += /[JQK]/.test(r) ? 10 : Number(r); }
    while (v > 21 && aces) { v -= 10; aces -= 1; }
    return { v, soft: aces > 0 };
  }
  function cardEl(cd, hidden) {
    if (hidden) return h('div', 'gm-pcard gm-back');
    const red = cd.s === '♥' || cd.s === '♦';
    return add(h('div', `gm-pcard${red ? ' gm-red' : ''}`), h('span', 'gm-pc-r', cd.r), h('span', 'gm-pc-s', cd.s), h('span', 'gm-pc-big', cd.s));
  }
  W.define({
    id: 'gm-blackjack', name: 'Blackjack', category: 'gaming', icon: 'fa-solid fa-diamond',
    desc: 'Blackjack against the dealer with a six-deck shoe: hit, stand or double. The dealer stands on 17 and blackjack pays 3 to 2. Play chips only.',
    size: { min: [4, 2], def: [6, 3], max: [12, 6] },
    props: [{ key: 'bank', label: 'Chips', type: 'number', default: 1000, min: 0, max: 10000000 },
      { key: 'bet', label: 'Bet', type: 'select', default: '25', options: [['10', '10'], ['25', '25'], ['50', '50'], ['100', '100']] }],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'bj');
      c.classList.add('w-gm-blackjack');
      const d = dims(tile);
      const st = state(`gm-bj:${tile.id}`, () => ({ shoe: [], dealer: [], player: [], phase: 'bet', stake: 0, result: '' }));
      const bank = Number.isFinite(Number(p.bank)) ? Number(p.bank) : 1000;
      const bet = Number(p.bet) || 25;
      const draw = () => {
        if (st.shoe.length < 52) { st.shoe = []; for (let k = 0; k < 6; k++) for (const s of SUITS) for (const r of RANKS) st.shoe.push({ r, s }); shuffle(st.shoe); }
        return st.shoe.pop();
      };
      if (preview && st.phase === 'bet' && !st.player.length) Object.assign(st, { dealer: [{ r: 'K', s: '♠' }, { r: '7', s: '♥' }], player: [{ r: 'A', s: '♦' }, { r: '6', s: '♣' }], phase: 'play', stake: 25 });
      const settle = (bankNow) => {
        const pv = handValue(st.player).v, dv = handValue(st.dealer).v;
        const pbj = st.player.length === 2 && pv === 21, dbj = st.dealer.length === 2 && dv === 21;
        let pay = 0;
        if (pv > 21) st.result = 'Bust';
        else if (pbj && !dbj) { st.result = 'Blackjack!'; pay = st.stake * 2.5; }
        else if (dbj && !pbj) st.result = 'Dealer blackjack';
        else if (dv > 21) { st.result = 'Dealer busts. You win'; pay = st.stake * 2; }
        else if (pv > dv) { st.result = 'You win'; pay = st.stake * 2; }
        else if (pv === dv) { st.result = 'Push'; pay = st.stake; }
        else st.result = 'Dealer wins';
        st.win = pay > st.stake ? 'won' : pay === st.stake ? 'push' : 'lost';
        st.phase = 'done';
        save({ bank: Math.round(bankNow + pay) });
      };
      const dealerPlay = (bankNow) => { while (handValue(st.dealer).v < 17) st.dealer.push(draw()); settle(bankNow); };
      const deal = () => {
        if (preview) return;
        if (bank < bet) return;
        st.player = [draw(), draw()]; st.dealer = [draw(), draw()]; st.stake = bet; st.result = ''; st.phase = 'play';
        const nb = bank - bet;
        save({ bank: nb });
        if (handValue(st.player).v === 21 || handValue(st.dealer).v === 21) settle(nb);
      };
      const hit = () => { if (preview) return; st.player.push(draw()); if (handValue(st.player).v > 21) settle(bank); else if (handValue(st.player).v === 21) dealerPlay(bank); rerender(); };
      const stand = () => { if (preview) return; dealerPlay(bank); rerender(); };
      const dbl = () => { if (preview || bank < st.stake) return; const nb = bank - st.stake; st.stake *= 2; st.player.push(draw()); if (handValue(st.player).v > 21) settle(nb); else dealerPlay(nb); rerender(); };
      top(c, 'BLACKJACK', `${num(bank)} CHIPS`, preview);
      const wide = d.IW > 1.6 * d.IH;
      const body = add(h('div', `gm-bj-body${wide ? ' gm-row-layout' : ''}`));
      const table = h('div', 'gm-bj-table');
      const cardH = Math.floor(Math.min(((wide ? d.IH - headPx(d) : d.IH - headPx(d) - 54) - 2 * 26) / 2, (wide ? d.IW * 0.62 : d.IW) / 5 * 1.4));
      table.style.setProperty('--card-h', `${Math.max(36, cardH)}px`);
      const showDealer = st.phase !== 'play';
      const dv = handValue(showDealer ? st.dealer : st.dealer.slice(0, 1));
      const pv = handValue(st.player);
      const hand = (label, cards, val, hideSecond) => add(h('div', 'gm-bj-hand'),
        add(h('div', 'gm-bj-l'), h('span', null, `${label}${cards.length && val.soft && val.v < 21 && st.phase === 'play' && !hideSecond ? ' · SOFT' : ''}`), cards.length ? h('b', null, String(val.v)) : null),
        add(h('div', 'gm-bj-cards'), ...(cards.length ? cards.map((cd, i) => cardEl(cd, hideSecond && i === 1)) : [h('div', 'gm-pcard gm-slot'), h('div', 'gm-pcard gm-slot')])));
      add(table, hand('DEALER', st.dealer, dv, !showDealer), hand('YOU', st.player, pv, false));
      add(body, table);
      const side = h('div', 'gm-bj-side');
      if (st.phase === 'done') add(side, h('div', `gm-bj-res gm-${st.win}`, st.result));
      else if (st.phase === 'play') add(side, h('div', 'gm-bj-res', `Bet ${st.stake}`));
      const btns = h('div', 'gm-btns');
      if (st.phase === 'play') {
        add(btns, ibtn('gm-btn gm-primary', null, 'Hit', hit), ibtn('gm-btn', null, 'Stand', stand));
        if (st.player.length === 2 && bank >= st.stake) add(btns, ibtn('gm-btn', null, 'Double', dbl));
      } else if (bank >= bet) {
        add(btns, ibtn('gm-btn gm-primary', 'fa-solid fa-play', `Deal ${bet}`, () => { deal(); rerender(); }));
        if (d.IW > 400) for (const b of ['10', '25', '50', '100']) if (b !== String(bet)) add(btns, ibtn('gm-btn gm-chipbtn', null, b, () => save({ bet: b })));
      } else add(btns, ibtn('gm-btn gm-primary', 'fa-solid fa-coins', 'New 1,000 chips', () => save({ bank: 1000 })));
      add(side, btns);
      add(body, side);
      add(c, body);
    },
  });

  // ========================================================= life counter

  const PLAYER_HUES = ['#FF6B3D', '#4FB8FF', '#3DD68C', '#C36BFF'];
  W.define({
    id: 'gm-life', name: 'Life counter', category: 'gaming', icon: 'fa-solid fa-heart-pulse',
    desc: 'Life totals for two to four players (Magic, board games): tap the left of a panel to lose one, the right to gain one; ±5 below.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'players', label: 'Players', type: 'select', default: '2', options: [['2', 'Two'], ['3', 'Three'], ['4', 'Four']] },
      { key: 'start', label: 'Starting life', type: 'number', default: 20, min: 1, max: 999 },
      { key: 'names', label: 'Names (comma separated)', type: 'text', default: 'You, Rival, Player 3, Player 4' },
      { key: 'life', label: 'Life totals (kept as you play)', type: 'text', default: '' },
    ],
    render(c, ctx) {
      const { tile, preview } = ctx;
      const { p, save } = persisted(ctx, 'life');
      c.classList.add('w-gm-life');
      const d = dims(tile);
      const n = clamp(Number(p.players) || 2, 2, 4);
      const start = clamp(Math.round(Number(p.start) || 20), 1, 999);
      let life = String(p.life || '').split(',').map((x) => Math.round(Number(x))).filter((x) => Number.isFinite(x));
      if (life.length !== n) life = Array(n).fill(start);
      if (preview) life = [start, Math.max(1, start - 7), start + 3, Math.max(1, start - 12)].slice(0, n);
      const names = String(p.names || '').split(',').map((x) => x.trim()).filter(Boolean);
      const st = state(`gm-life:${tile.id}`, { delta: {} });
      const change = (i, by) => {
        if (preview) return;
        const nl = life.slice();
        nl[i] = clamp(nl[i] + by, -999, 9999);
        const dl = st.delta[i] && Date.now() - st.delta[i].at < 2500 ? st.delta[i].v : 0;
        st.delta[i] = { v: dl + by, at: Date.now() };
        save({ life: nl.join(',') });
      };
      const grid2 = n === 4 && d.IW < 2.6 * d.IH;
      const grid = h('div', `gm-life-grid${grid2 ? ' gm-2x2' : ''}`);
      grid.style.gridTemplateColumns = `repeat(${grid2 ? 2 : n}, minmax(0, 1fr))`;
      const panelH = grid2 ? d.IH / 2 : d.IH;
      for (let i = 0; i < n; i++) {
        const dead = life[i] <= 0;
        const panel = h('div', `gm-life-p${dead ? ' gm-dead' : ''}`);
        panel.style.setProperty('--pc', PLAYER_HUES[i]);
        add(panel, button('gm-life-half gm-minus', null, () => change(i, -1)), button('gm-life-half gm-plus', null, () => change(i, 1)));
        const dl = st.delta[i] && Date.now() - st.delta[i].at < 2500 ? st.delta[i].v : 0;
        add(panel, add(h('div', 'gm-life-face'), h('div', 'gm-life-name', names[i] || `Player ${i + 1}`),
          add(h('div', 'gm-life-n'), dead ? icon('fa-solid fa-skull') : null, h('span', null, String(life[i]))),
          h('div', `gm-life-d${dl > 0 ? ' gm-up' : dl < 0 ? ' gm-down' : ''}`, dl ? `${dl > 0 ? '+' : '−'}${Math.abs(dl)}` : '')));
        add(panel, h('span', 'gm-life-g gm-g-minus', '−'), h('span', 'gm-life-g gm-g-plus', '+'));
        if (panelH > 200) add(panel, add(h('div', 'gm-life-five'), button('gm-mini', '−5', () => change(i, -5)), button('gm-mini', '+5', () => change(i, 5))));
        add(grid, panel);
      }
      add(c, grid);
      if (preview) add(c, h('span', 'gm-sample gm-corner', 'SAMPLE'));
      add(c, K.confirmButton('gm-life-reset', '↺', 'Reset?', st, 'reset', () => { if (!preview) save({ life: Array(n).fill(start).join(',') }); }));
    },
  });

  // ==================================================== initiative tracker

  const CONDITIONS = ['Poisoned', 'Prone', 'Stunned', 'Frightened', 'Restrained', 'Blinded', 'Charmed', 'Concentrating'];
  function parseParty(text) {
    const out = [];
    for (const l of lines(text, 20)) {
      const f = l.split('|').map((x) => x.trim());
      if (!f[0]) continue;
      const hp = /^(-?\d+)\s*\/\s*(\d+)$/.exec(f[2] || '') || /^(\d+)$/.exec(f[2] || '');
      const max = hp ? Number(hp[2] || hp[1]) : 0;
      out.push({ name: f[0].slice(0, 40), init: Number.isFinite(Number(f[1])) && f[1] !== '' ? Number(f[1]) : 0, hp: hp ? Number(hp[1]) : 0, max,
        ac: /^\d+$/.test(f[3] || '') ? Number(f[3]) : 0, cond: (f[4] || '').split(',').map((x) => x.trim()).filter((x) => CONDITIONS.includes(x)) });
    }
    return out.sort((a, b) => b.init - a.init);
  }
  const partyText = (list) => list.map((x) => [x.name, x.init, x.max ? `${x.hp}/${x.max}` : '', x.ac || '', x.cond.join(', ')].join(' | ').replace(/( \| )+$/, '')).join('\n');
  W.define({
    id: 'gm-initiative', rows: '.gm-list', name: 'Initiative tracker', category: 'gaming', icon: 'fa-solid fa-dragon',
    desc: 'Turn order for tabletop fights (D&D and friends): whose turn, the round, hit points and conditions. Tap a name to change its HP or conditions.',
    size: { min: [4, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'party', label: 'Combatants, one per line: Name | initiative | HP/max | AC | conditions', type: 'textarea',
        default: 'Aria (rogue) | 19 | 27/27 | 15\nGoblin boss | 15 | 21/21 | 17\nBram (cleric) | 12 | 31/31 | 18\nGoblin archer | 9 | 7/7 | 13\nWolf | 6 | 11/11 | 13' },
      { key: 'turn', label: 'Turn (kept as you play)', type: 'number', default: 0, min: 0, max: 19 },
      { key: 'round', label: 'Round (kept as you play)', type: 'number', default: 1, min: 1, max: 999 },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'init');
      c.classList.add('w-gm-initiative');
      const d = dims(tile);
      const party = parseParty(p.party);
      const st = state(`gm-in:${tile.id}`, { sel: -1 });
      const n = party.length;
      const turn = n ? clamp(Number(p.turn) || 0, 0, n - 1) : 0;
      const round = Math.max(1, Number(p.round) || 1);
      const step = (by) => {
        if (preview || !n) return;
        let t = turn, r = round;
        for (let k = 0; k < n; k++) {         // skip the fallen
          t += by;
          if (t >= n) { t = 0; r += 1; } else if (t < 0) { t = n - 1; r = Math.max(1, r - 1); }
          if (!(party[t].max && party[t].hp <= 0)) break;
        }
        save({ turn: t, round: r });
      };
      const hd = head(`ROUND ${round}`, null);
      add(hd, add(h('span', 'gm-hr'), preview ? h('span', 'gm-sample', 'SAMPLE') : null,
        n && d.IW > 460 ? h('span', 'meta', `${party[turn].name.toUpperCase()}’S TURN`) : null,
        ibtn('gm-mini', 'fa-solid fa-backward-step', '', () => step(-1)),
        ibtn('gm-mini gm-on', 'fa-solid fa-forward-step', d.IW > 380 ? 'Next' : '', () => step(1))));
      add(c, hd);
      if (!n) return add(c, h('div', 'gm-empty', 'Add combatants in the settings: Name | initiative | HP/max | AC.'));
      const sel = st.sel >= 0 && st.sel < n ? st.sel : -1;
      const barH = sel >= 0 ? (d.IW > 900 ? 52 : 96) : 0;
      const avail = d.IH - headPx(d) - barH;
      const per = rowsFit(avail, 40);
      const cols = d.IW > 1500 && n > per ? 2 : 1;
      const shown = Math.min(n, per * cols);
      // Keep whoever is acting in view.
      const first = turn >= shown ? turn - shown + 1 : 0;
      const l = list(`gm-in-list${cols > 1 ? ' gm-2col' : ''}`, Math.min(per, Math.ceil(shown / cols)));
      const roomy = d.IW / cols > 560;
      party.slice(first, first + shown).forEach((x, k) => {
        const i = first + k;
        const down = x.max && x.hp <= 0;
        const row = button(`gm-row gm-tap${i === turn ? ' gm-turn' : ''}${i === sel ? ' gm-selrow' : ''}${down ? ' gm-down' : ''}`, null, () => { if (preview) return; st.sel = st.sel === i ? -1 : i; rerender(); });
        const hpBar = h('span', 'gm-hpbar');
        const fill = h('span', `gm-hpfill${x.max && x.hp / x.max <= 0.25 ? ' gm-hot' : x.max && x.hp / x.max <= 0.5 ? ' gm-warn' : ''}`);
        fill.style.width = `${x.max ? clamp((100 * x.hp) / x.max, 0, 100).toFixed(1) : 0}%`;
        add(hpBar, fill);
        add(l, add(row, h('span', 'gm-init', String(x.init)), down ? icon('fa-solid fa-skull gm-skull') : null, h('span', 'gm-c-name', x.name),
          roomy ? add(h('span', 'gm-conds'), ...x.cond.slice(0, 3).map((cd) => h('span', 'gm-cond', cd))) : x.cond.length ? h('span', 'gm-cond', String(x.cond.length)) : null,
          x.max ? hpBar : null, x.max ? h('span', 'gm-c-num', `${x.hp}/${x.max}`) : null,
          x.ac && d.IW > 420 ? add(h('span', 'gm-ac'), icon('fa-solid fa-shield-halved'), h('span', null, String(x.ac))) : null));
      });
      add(c, l);
      if (sel >= 0) {
        const x = party[sel];
        const upd = (fn) => { if (preview) return; const np = party.map((y) => ({ ...y, cond: y.cond.slice() })); fn(np[sel]); const t = party[turn]; const nt = np.sort((a, b) => b.init - a.init).indexOf(np.find((y) => y.name === t.name)); save({ party: partyText(np), turn: Math.max(0, nt) }); };
        const bar = add(h('div', 'gm-in-bar'), h('span', 'gm-in-who', x.name),
          ...[-5, -1, 1, 5].map((v) => button(`gm-mini${v < 0 ? ' gm-dmg' : ' gm-heal'}`, `${v > 0 ? '+' : '−'}${Math.abs(v)}`, () => upd((y) => { y.hp = clamp(y.hp + v, -99, y.max || 999); }))),
          add(h('span', 'gm-in-conds'), ...CONDITIONS.slice(0, d.IW > 1100 ? 8 : d.IW > 800 ? 5 : 3).map((cd) => button(`gm-cond gm-tapc${x.cond.includes(cd) ? ' gm-on' : ''}`, cd,
            () => upd((y) => { y.cond = y.cond.includes(cd) ? y.cond.filter((z) => z !== cd) : [...y.cond, cd]; })))));
        add(c, bar);
      }
    },
  });

  // For the tests: the sample data and the pure helpers.
  W.gaming = {
    samples: { g_fps: () => sampleFps(true), g_fps_done: () => sampleFps(false), g_sessions: sampleSessions, g_library: sampleLibrary, g_news: sampleNews,
      g_free: sampleFree, g_releases: sampleReleases, g_dota: sampleDota, g_helldivers: sampleHd, g_puzzle: samplePuzzle },
    words: WORDS, score, handValue, parseParty, partyText, parseReleases, applyUci, fenBoard, verdict, prettyGame, span, clock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
