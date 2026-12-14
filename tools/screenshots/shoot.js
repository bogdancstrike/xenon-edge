#!/usr/bin/env node
// Xenon-Edge: retake the screenshots in docs/screenshots from the running app.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Start a development copy with the debugging ports open, then run this:
//
//   cd ui && npx electron . --remote-debugging-port=9334 --inspect=9335
//   node tools/screenshots/shoot.js                 # every recipe
//   node tools/screenshots/shoot.js panel-night editor-grid   # some
//   node tools/screenshots/shoot.js --list
//   EDGELINE_SHOT_OUT=/some/folder node tools/screenshots/shoot.js   # save elsewhere
//
// Nothing here changes your pages, profiles or settings: panel pages are drawn
// in a temporary preview frame with sample readings, and any setting a recipe
// needs (the Romanian shot) is put back afterwards. Plugin tiles use their
// own sample data (props.demo), so no account shows up in a picture.
'use strict';

const fs = require('fs');
const path = require('path');
const RECIPES = require('./recipes');

// EDGELINE_SHOT_OUT puts the pictures somewhere else (a sandbox that may not write here).
const OUT = path.resolve(process.env.EDGELINE_SHOT_OUT || path.join(__dirname, '../../docs/screenshots'));
const CDP = 'http://127.0.0.1:9334';
const INSPECT = 'http://127.0.0.1:9335';

// --------------------------------------------------------------- CDP plumbing

async function connect(urlEnd) {
  const list = await (await fetch(`${CDP}/json`)).json();
  const t = list.find((x) => x.type === 'page' && x.url.split('?')[0].endsWith(urlEnd));
  if (!t) throw new Error(`no window ${urlEnd}: is the app running with --remote-debugging-port=9334?`);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const ex = r.result.exceptionDetails;
      throw new Error((ex.exception && ex.exception.description) || ex.text);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { send, evaluate, close: () => ws.close() };
}

// The Electron main process (window size), through the Node inspector.
async function mainEval(expr) {
  let list;
  try { list = await (await fetch(`${INSPECT}/json/list`)).json(); } catch { return undefined; }
  const ws = new WebSocket(list[0].webSocketDebuggerUrl);
  await new Promise((res) => { ws.onopen = res; });
  const r = await new Promise((res) => {
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) res(d); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } }));
  });
  ws.close();
  return r.result && r.result.result ? r.result.result.value : undefined;
}

const WIN = `require('electron').BrowserWindow.getAllWindows().find((w) => /index\\.html/.test(w.webContents.getURL()))`;

// ------------------------------------------------------ helpers in the page

// Installed once per window as window.__shot. Recipes call these.
const PRELUDE = String.raw`(() => {
  if (window.__shot) return 'ok';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__shot = {
    wait,
    // Pages drawn full size (2560 x 720 each) in preview frames, sample readings.
    async panels(pages, opts = {}) {
      H.clear();
      const W = opts.portrait ? 360 : 1280, Hh = opts.portrait ? 1280 : 360, gap = opts.gap ?? 14;
      const many = pages.length > 1;
      const cols = opts.cols || 1;
      const host = document.createElement('div');
      host.id = 'xe-shot';
      host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;display:grid;'
        + 'grid-template-columns:repeat(' + cols + ',' + W + 'px);grid-auto-rows:' + Hh + 'px;gap:' + gap + 'px;'
        + 'padding:' + (many ? gap : 0) + 'px;background:' + (opts.bg || '#0b0c0f');
      document.body.append(host);
      for (const page of pages) {
        const f = document.createElement('iframe');
        f.src = 'dashboard.html?preview';
        f.style.cssText = 'width:100%;height:100%;border:0;display:block;border-radius:' + (many ? 10 : 0) + 'px;background:#000';
        host.append(f);
        await new Promise((r) => f.addEventListener('load', r, { once: true }));
        const post = () => f.contentWindow && f.contentWindow.postMessage({
          type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: !opts.live,
          plugins: EW.pluginFrames && EW.pluginFrames.list, ddc: state.ddcRaw || null,
        }, '*');
        post();
        f._post = post;
      }
      // Clocks and graphs move and plugin frames load: post again so late
      // answers (feeds, weather, icons) are drawn.
      for (let i = 0; i < Math.ceil((opts.wait || 3500) / 700); i++) {
        await wait(700);
        for (const f of host.querySelectorAll('iframe')) f._post && f._post();
      }
      const r = host.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    },
    clear() { const o = document.getElementById('xe-shot'); if (o) o.remove(); },
    tpl(id) {
      const t = EW.TEMPLATES.find((x) => x.id === id);
      if (!t) throw new Error('no template ' + id);
      const p = EW.pageFromTemplate(t, []);
      p.id = 'shot-' + id;
      return p;
    },
    // A page that is not in the gallery, for showing one plugin or widget:
    // tiles as [widget, x, y, w, h, props]; 'p:spotify' names a bundled plugin.
    page(id, tiles, opts = {}) {
      const p = EW.pageFromTemplate({ id, name: opts.name || id, skin: opts.skin || 'night', bg: opts.bg, look: opts.look,
        tiles: tiles.map(([plugin, x, y, w, h, props]) => ({ plugin: plugin.replace(/^p:/, 'plugin:dev.edgeline.'), x, y, w, h, props: props || {} })) }, []);
      p.id = 'shot-' + id;
      return p;
    },
    doc(id) { const p = ed.doc.pages.find((x) => x.id === id); if (!p) throw new Error('no page ' + id); return JSON.parse(JSON.stringify(p)); },
    // A grid page of widgets, 4 x 3 cells each by default (8 to a page).
    sheet(ids, opts = {}) {
      const w = opts.w || 4, h = opts.h || 3, per = Math.floor(16 / w);
      return { id: 'shot-sheet', name: 'Widgets', layout: 'grid', grid: { cols: 16, rows: 6 }, skin: opts.skin || 'night',
        look: opts.look, bg: opts.bgFx,
        tiles: ids.map((id, i) => ({ id: 't' + i, plugin: id, props: (opts.props && opts.props[id]) || {},
          x: (i % per) * w, y: Math.floor(i / per) * h, w, h })) };
    },
    async tab(name, scroll) {
      H.clear();
      setTab(name);
      await wait(1800);
      const m = document.querySelector('main');
      if (m) m.scrollTo(0, 0);
      if (scroll) {
        const el = typeof scroll === 'string' ? document.querySelector(scroll) : null;
        if (el) el.scrollIntoView({ block: 'start' });
        else if (m && typeof scroll === 'number') m.scrollTo(0, scroll);
        await wait(500);
      }
      return null;
    },
    rect(sel, pad = 0) {
      const e = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!e) throw new Error('nothing matches ' + sel);
      const r = e.getBoundingClientRect();
      return { x: Math.max(0, r.left - pad), y: Math.max(0, r.top - pad), width: r.width + pad * 2, height: r.height + pad * 2 };
    },
  };
  return 'ok';
})()`;

// ------------------------------------------------------------------- run

// Personal details never reach a public picture: the computer's and the
// user's names, the account a plugin is connected as, and the city set in
// weather tiles are replaced in the window and in every preview frame (same
// origin) just before the capture. Worked out at run time, so nothing private
// is written into this file.
const os = require('os');
const SCRUB = [os.hostname(), os.userInfo().username, ...(process.env.SHOT_SCRUB || '').split(',')]
  .map((x) => String(x || '').trim()).filter((x) => x.length >= 3);
function scrubPage(words) {
  const cities = [];
  // The weather tile finds its own place; the time zone names the same city.
  try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; if (z.includes('/')) cities.push(z.split('/').pop().replace(/_/g, ' ')); } catch { /* none */ }
  try {
    const pages = (window.ed && ed.doc && ed.doc.pages) || [];
    for (const p of pages) for (const t of p.tiles || []) {
      const c = t.props && (t.props.city || t.props.location);
      if (typeof c === 'string' && c.trim().length >= 3) cities.push(c.split(',')[0].trim());
    }
  } catch { /* not the editor */ }
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = (l) => (l.length ? new RegExp(`\\b(${l.map(esc).join('|')})\\b`, 'gi') : null);
  const rx = re(words), cx = re(cities);
  const fix = (t) => {
    let v = t.replace(/(Connected as|Signed in as|Logged in as)\s+[^\s·,]+/gi, '$1 you');
    if (rx) v = v.replace(rx, (m) => (m === m.toUpperCase() ? 'MY-PC' : 'my-pc'));
    if (cx) v = v.replace(cx, (m) => (m === m.toUpperCase() ? 'HOME' : 'Home'));
    return v;
  };
  const walk = (doc) => {
    if (!doc || !doc.body) return;
    const it = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) { const v = fix(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    for (const f of doc.querySelectorAll('iframe')) { try { walk(f.contentDocument); } catch { /* other origin */ } }
  };
  walk(document);
  return true;
}
const SCRUB_JS = `(${scrubPage.toString()})(${JSON.stringify(SCRUB)})`;

async function shoot(win, recipe) {
  await win.evaluate(PRELUDE);
  const clip = await win.evaluate(`(${recipe.run.toString()})(window.__shot)`);
  await new Promise((r) => setTimeout(r, recipe.settle || 400));
  await win.evaluate(SCRUB_JS).catch(() => {});
  const params = { format: 'png' };
  if (clip) { params.clip = { ...clip, scale: 1 }; params.captureBeyondViewport = true; }
  const s = await win.send('Page.captureScreenshot', params);
  if (!s.result) throw new Error(JSON.stringify(s.error || s));
  fs.writeFileSync(path.join(OUT, recipe.file), Buffer.from(s.result.data, 'base64'));
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--list')) { for (const r of RECIPES) console.log(r.file.padEnd(40), r.what || ''); return; }
  const pick = args.filter((a) => !a.startsWith('--'));
  const todo = pick.length ? RECIPES.filter((r) => pick.some((p) => r.file.startsWith(p))) : RECIPES;
  if (!todo.length) { console.error('no recipe matches', pick.join(' ')); process.exit(2); }

  // The control window at the size the screenshots are documented at.
  const was = await mainEval(`(() => { const w = ${WIN}; if (!w) return null; const m = w.isMaximized(); const b = w.getBounds(); w.unmaximize(); w.setContentSize(1600, 1000); return { m, b }; })()`);
  await new Promise((r) => setTimeout(r, 900));
  const wins = {};
  let failed = 0;
  try {
    for (const r of todo) {
      const where = r.window || 'index.html';
      try {
        wins[where] = wins[where] || await connect(where);
        await shoot(wins[where], r);
        console.log('ok  ', r.file);
      } catch (err) {
        failed++;
        console.log('FAIL', r.file, String(err.message || err).split('\n')[0]);
      } finally {
        // Whatever the recipe changed goes back, even when it failed.
        try {
          if (r.after) await wins[where].evaluate(`(${r.after.toString()})(window.__shot)`);
          await wins[where].evaluate('window.__shot && window.__shot.clear()');
        } catch { /* window gone */ }
      }
    }
  } finally {
    for (const w of Object.values(wins)) w.close();
    if (was) await mainEval(`(() => { const w = ${WIN}; w.setBounds(${JSON.stringify(was.b)}); if (${was.m}) w.maximize(); return 1; })()`);
  }
  console.log(`${todo.length - failed} of ${todo.length} taken, into ${path.relative(process.cwd(), OUT)}`);
  process.exit(failed ? 1 : 0);
})();
