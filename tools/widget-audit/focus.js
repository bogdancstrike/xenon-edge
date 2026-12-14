#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Opens EVERY registered widget full screen on the running panel, the way a
// finger does, and checks each one:
//   - a tap on the tile opens it (or its chart, for a sensor tile, and the
//     chart's button then opens the tile). The tap lands only where it is
//     nobody's: the audit never presses a widget's own buttons (one of them
//     is "Back to desktop"). A tile that is all controls (or a plugin's
//     frame) is opened the way that works for every tile: hold it, then the
//     full-screen button it gets in arrange mode;
//   - full screen it drew, shows something, nothing sticks out of it, it is
//     on the screen and clear of the rail, and the rail's content fits;
//   - every filter in the rail can be pressed without breaking the tile;
//   - Close closes it and the tile is back exactly where it was;
//   - no script error anywhere along the way.
// A picture of each is saved for a look by eye.
//
//   node tools/widget-audit/focus.js [--out DIR] [--only substr[,substr…]] [--port N] [--portrait]
//
// --portrait lays the panel out as when the Edge stands upright.
//
// Needs the app running with --remote-debugging-port (default 9334, or
// --port / EDGELINE_DEBUG_PORT) and its dashboard window open. Widgets draw
// with sample content (props.demo). The page shown is swapped in memory only
// and put back at the end: no page, setting or plugin data is changed.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { IN_PAGE } = require('./audit.js');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = path.resolve(opt('--out', path.join(os.tmpdir(), 'xenon-edge-focus-audit')));
const ONLY = opt('--only', '');
const PORT = Number(opt('--port', process.env.EDGELINE_DEBUG_PORT || 9334));
const PORTRAIT = args.includes('--portrait');

let ws, seq = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 60000 });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result && r.result.result ? r.result.result.value : undefined;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A tap as the panel sees one: press and release at a point.
async function tap(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

// Runs in the dashboard window.
const HELPERS = String.raw`
window.EW = window.EdgeWidgets;
${'${IN_PAGE}'}
window.__fa = {
  errors: [], saved: null, page: null,
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  ids(only) { return Object.keys(EW.registry).filter((k) => !only || only.split(',').some((o) => k.includes(o))).sort(); },
  begin(portrait) {
    if (this.saved) return;
    this.saved = pagesDoc;
    this.orient = orientPref;
    if (portrait) orientPref = 'portrait';
    addEventListener('error', (e) => this.errors.push(String(e.message || e.error)));
    addEventListener('unhandledrejection', (e) => this.errors.push('promise: ' + String(e.reason && e.reason.message || e.reason)));
    const ce = console.error.bind(console);
    console.error = (...a) => { this.errors.push('console: ' + a.map(String).join(' ').slice(0, 200)); ce(...a); };
  },
  setup(id, n, portrait) {
    this.begin(portrait);
    if (EdgeFocus.isOpen()) EdgeFocus.close();
    if (EdgeDetail.isOpen()) EdgeDetail.close();
    const s = (EW.registry[id].size && EW.registry[id].size.def) || [4, 3];
    const w = Math.max(1, Math.min(16, s[0])), h = Math.max(1, Math.min(6, s[1]));
    // A tile id of its own: widgets keep their state under it.
    this.tid = 't' + n;
    this.page = { id: 'fa', name: 'Audit', layout: 'grid', grid: { cols: 16, rows: 6 }, skin: 'night', tiles: [{ id: this.tid, plugin: id, props: { demo: true }, x: 0, y: 0, w, h }] };
    pagesDoc = { ...this.saved, pages: [this.page], active: 'fa' };
    render();
    this.errors.length = 0;
    return [w, h];
  },
  el() { return document.querySelector('[data-tile="' + this.tid + '"]'); },
  // Measured from the board's corner: the board itself moves a pixel now and
  // then (burn-in protection).
  rect() { const b = this.el().getBoundingClientRect(), o = document.getElementById('board').getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.width, b.height].map((v) => Math.round(v * 10) / 10); },
  state() { return { focus: EdgeFocus.isOpen(), detail: EdgeDetail.isOpen() }; },
  // Points on the tile where a tap is nobody's, the middle first.
  spots() {
    const el = this.el(); const b = el.getBoundingClientRect(); const out = [];
    const fx = [0.5, 0.25, 0.75, 0.08, 0.92, 0.4, 0.6], fy = [0.5, 0.12, 0.88, 0.3, 0.7];
    for (const y of fy) for (const x of fx) {
      const px = b.left + b.width * x, py = b.top + b.height * y;
      const at = document.elementFromPoint(px, py);
      if (at && el.contains(at) && !EW.ownsTap(at, el)) out.push([Math.round(px), Math.round(py), x === 0.5 && y === 0.5]);
    }
    return out;
  },
  fromChart() { const b = document.querySelector('.dt-big'); if (!b) return false; b.click(); return true; },
  // Hold, then the tile's full-screen button: works for every tile.
  viaHold() {
    if (!window.EdgeArrange || !EdgeArrange.enter()) return false;
    const b = this.el().querySelector('.arr-full');
    if (b) b.click();
    // Whatever happened, arranging must not be left on for the next widget.
    if (EdgeArrange.active) EdgeArrange.leave();
    return EdgeFocus.isOpen();
  },
  force() { return EdgeFocus.open(this.tid); },
  inspect() {
    const el = document.querySelector('.tile.focused');
    if (!el) return { problems: ['no focused tile'] };
    const view = EdgeFocus.page(activePage());
    const L = view._focus.layout;
    const r = __audit.inspect({ tiles: [{ ...this.page.tiles[0], w: L.w, h: L.h }] }, { contentDocument: document })[0];
    const b = el.getBoundingClientRect();
    const rail = document.querySelector('.fv-rail');
    const rb = rail.getBoundingClientRect();
    if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) r.problems.push('off the screen');
    if (!(b.right <= rb.left + 1 || b.bottom <= rb.top + 1)) r.problems.push('under the rail');
    for (const part of rail.querySelectorAll('.fv-groups, .fv-head, .fv-foot')) {
      if (part.scrollHeight > part.clientHeight + 2 || part.scrollWidth > part.clientWidth + 2) { r.problems.push('rail content does not fit (' + part.className + ')'); break; }
    }
    if (getComputedStyle(document.querySelector('.fv-x')).display === 'none') r.problems.push('no Close button');
    const xb = document.querySelector('.fv-x').getBoundingClientRect();
    const top = document.elementFromPoint(xb.left + xb.width / 2, xb.top + xb.height / 2);
    if (!top || !top.closest('.fv-x')) r.problems.push('Close is covered by ' + (top ? top.className || top.tagName : 'nothing'));
    r.cells = [L.w, L.h]; r.scale = Math.round(L.scale * 100) / 100;
    r.filters = [...rail.querySelectorAll('.fv-label')].map((x) => x.textContent);
    r.close = [xb.left + xb.width / 2, xb.top + xb.height / 2];
    return r;
  },
  async filters() {
    const notes = [];
    const n = document.querySelectorAll('.fv-group').length;
    for (let i = 0; i < n; i++) {
      const g = document.querySelectorAll('.fv-group')[i];
      if (!g) break;
      let label = g.querySelector('.fv-label').textContent;
      // A group of switches: every one is turned once. Other groups: one press.
      const many = g.classList.contains('fv-switches') ? g.querySelectorAll('.fv-tog').length : 1;
      for (let k = 0; k < many; k++) {
        const gg = document.querySelectorAll('.fv-group')[i];
        if (!gg) break;
        let b;
        if (gg.classList.contains('fv-switches')) { b = gg.querySelectorAll('.fv-tog')[k]; label = b ? 'switch ' + b.textContent : label; }
        else b = gg.querySelector('.fv-chip:not(.on):not(.fv-arrow)') || gg.querySelectorAll('.fv-arrow')[1];
        if (!b) continue;
        const before = JSON.stringify(EdgeFocus.current().over);
        b.click();
        await this.wait(140);
        if (!EdgeFocus.isOpen()) { notes.push('closed by filter "' + label + '"'); return notes; }
        const card = document.querySelector('.tile.focused .card');
        if (!card) { notes.push('tile gone after filter "' + label + '"'); return notes; }
        const why = card.querySelector('.why');
        if (why && /could not draw/.test(why.textContent)) notes.push('filter "' + label + '": ' + why.textContent.trim());
        if (JSON.stringify(EdgeFocus.current().over) === before) notes.push('filter "' + label + '" changed nothing');
        const text = (card.innerText || '').replace(/\s+/g, ' ');
        if (/\bundefined\b|\bNaN\b|\[object Object\]/.test(text)) notes.push('filter "' + label + '": bad text ' + (text.match(/.{0,24}(undefined|NaN|\[object Object\]).{0,24}/) || [''])[0]);
      }
    }
    return notes;
  },
  closed() {
    const el = this.el();
    return { open: EdgeFocus.isOpen(), marks: document.querySelectorAll('.tile.focused, .tile.focus-leaving').length, board: document.getElementById('board').classList.contains('focus-on'),
      transform: el ? el.style.transform : '', rect: el ? this.rect() : null, rail: document.querySelector('.fv-layer') ? document.querySelector('.fv-layer').classList.contains('show') : false };
  },
  drain() { return this.errors.splice(0); },
  end() { if (!this.saved) return; if (EdgeFocus.isOpen()) EdgeFocus.close(); orientPref = this.orient; pagesDoc = this.saved; this.saved = null; render(); },
};
'ok'`.replace('${IN_PAGE}', IN_PAGE.replace(/'ok'\s*$/, ''));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((p) => p.type === 'page' && /dashboard\.html(?!\?preview)/.test(p.url));
  if (!t) throw new Error('dashboard window not found: is the app running with --remote-debugging-port and its dashboard shown?');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  ws.onclose = () => { console.error('the dashboard window went away mid-audit'); process.exit(1); };
  await send('Page.enable');
  await ev(HELPERS);
  const ids = await ev(`__fa.ids(${JSON.stringify(ONLY)})`);
  console.log(`${ids.length} widgets`);
  const report = [];
  try {
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const r = { widget: id, problems: [] };
      try {
        r.from = await ev(`__fa.setup(${JSON.stringify(id)}, ${i}, ${PORTRAIT})`);
        await sleep(260);
        r.home = await ev('__fa.rect()');
        // Where a finger may land without pressing one of the widget's own
        // controls: the middle when it is free, else the first free point.
        const spots = await ev('__fa.spots()');
        r.opens = 'hold, then its full-screen button';
        if (!spots.length) {
          if (!await ev('__fa.viaHold()')) { r.opens = 'not at all'; r.problems.push('hold and the full-screen button did not open it'); }
        } else {
          const [sx, sy, middle] = spots[0];
          await tap(sx, sy);
          await sleep(90);
          const st = await ev('__fa.state()');
          if (st.detail) {
            r.opens = 'chart, then its button';
            if (!await ev('__fa.fromChart()')) r.problems.push('the chart has no button for the tile view');
            await sleep(60);
          } else if (st.focus) r.opens = middle ? 'tap' : 'tap beside its controls';
          else { r.opens = 'a free place, but the tap opened nothing'; r.problems.push('a tap on free ground opened nothing'); }
        }
        if (!(await ev('__fa.state()')).focus) {
          if (r.opens === 'chart, then its button') r.problems.push('did not open from the chart');
          if (!await ev('__fa.force()')) r.problems.push('would not open at all');
        }
        await sleep(420);
        Object.assign(r, await ev('__fa.inspect()').then((v) => ({ ...v, problems: [...r.problems, ...(v.problems || [])] })));
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 62 });
        r.shot = `${String(i + 1).padStart(3, '0')}-${id.replace(/[^a-z0-9.-]+/gi, '_')}.jpg`;
        fs.writeFileSync(path.join(OUT, r.shot), Buffer.from(shot.result.data, 'base64'));
        r.problems.push(...await ev('__fa.filters()'));
        // Close with a tap on the ×, as a person would: it must be where it
        // was before the filters were pressed (a button that moves is missed).
        const now = await ev(`(() => { const x = document.querySelector('.fv-x'); if (!x) return null; const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
        if (r.close && now && Math.hypot(now[0] - r.close[0], now[1] - r.close[1]) > 2) r.problems.push(`Close moved ${Math.round(Math.hypot(now[0] - r.close[0], now[1] - r.close[1]))}px after a filter was pressed`);
        if (now) { await tap(now[0], now[1]); } else { await ev('EdgeFocus.close()'); }
        await sleep(430);
        const c = await ev('__fa.closed()');
        if (c.open) r.problems.push('Close did not close it');
        if (c.marks || c.board || c.rail) r.problems.push('left marks behind after closing');
        if (c.transform && c.transform !== 'none') r.problems.push(`tile still moved after closing (${c.transform})`);
        if (c.rect && r.home.some((v, k) => Math.abs(v - c.rect[k]) > 1)) r.problems.push(`tile not back in place: ${c.rect.join(',')} instead of ${r.home.join(',')}`);
        const errs = await ev('__fa.drain()');
        if (errs.length) r.problems.push(...[...new Set(errs)].map((e) => `error: ${e}`));
      } catch (err) {
        r.problems.push(`audit failed: ${err.message.split('\n')[0]}`);
        await ev('EdgeFocus.close()').catch(() => {});
      }
      delete r.close;
      report.push(r);
      const hard = r.problems.filter((p) => !/^space not used/.test(p));
      if (hard.length) console.log(`  ${id} [${(r.cells || []).join('x')} ×${r.scale}] ${r.opens}: ${hard.join('; ')}`);
      if ((i + 1) % 40 === 0) console.log(`${i + 1}/${ids.length}`);
    }
  } finally {
    await ev('__fa.end()').catch(() => {});
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const hard = report.filter((r) => r.problems.some((p) => !/^space not used/.test(p)));
  const by = {};
  for (const r of report) by[r.opens] = (by[r.opens] || 0) + 1;
  console.log(`\n${report.length} widgets opened full screen; ${hard.length} with problems; ${report.filter((r) => r.problems.some((p) => /^space not used/.test(p))).length} leave space unused.`);
  console.log(`How they open: ${Object.entries(by).map(([k, v]) => `${v} ${k}`).join(', ')}`);
  console.log(`With filters: ${report.filter((r) => r.filters && r.filters.length).length}. Report: ${path.join(OUT, 'report.json')}`);
  ws.onclose = null;
  ws.close();
  process.exit(hard.length ? 2 : 0);
})().catch((err) => { console.error(err.message); process.exit(1); });
