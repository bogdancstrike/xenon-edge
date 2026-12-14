#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Draws EVERY registered widget in the running app's real preview frames and
// checks each tile: it drew (no "could not draw"), it shows something, no
// "undefined" / "NaN" / "[object Object]" text, nothing sticks out of its
// tile, no script error in the frame. Every widget is drawn at its default
// size and at its smallest. Sheets are saved as PNGs for a look by eye.
//
//   node tools/widget-audit/audit.js [--out DIR] [--only substr[,substr…]] [--sizes def,min,max] [--each setting] [--port N]
//
// --each draws a widget once per option of that select setting (e.g. --each face
// draws every clock face), named widget[setting=value] in the report.
//
// Needs the app running with --remote-debugging-port=9334, or the port given
// with --port or EDGELINE_DEBUG_PORT (see
// docs/screenshots/README.md). Draws with sample readings (props.demo), so no
// account data shows. Only adds a temporary overlay to the control window and
// removes it afterwards; no page, setting or plugin data is changed.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = path.resolve(opt('--out', path.join(os.tmpdir(), 'xenon-edge-widget-audit')));
const ONLY = opt('--only', '');
const EACH = opt('--each', '');
const SIZES = opt('--sizes', 'def,min').split(',');
const PORT = Number(opt('--port', process.env.EDGELINE_DEBUG_PORT || 9334));

let ws, seq = 0;
const pending = new Map();
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((p) => p.type === 'page' && /index\.html/.test(p.url));
  if (!t) throw new Error('control window not found: is the app running with --remote-debugging-port=9334?');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  };
}
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result && r.result.result ? r.result.result.value : undefined;
}

// Runs in the control window. Packs widgets onto 16 x 6 grid pages (shelf
// packing), draws each page in a 1280 x 360 preview frame, then inspects it.
const IN_PAGE = String.raw`
window.__audit = {
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  ids(only) { return Object.keys(EW.registry).filter((k) => !only || only.split(',').some((o) => k.includes(o))).sort(); },
  pack(ids, which, each) {
    const pages = []; let cur = null, x = 0, y = 0, rowH = 0;
    const size = (def) => {
      const s = def.size || {};
      const v = s[which] || s.def || [4, 3];
      return [Math.max(1, Math.min(16, v[0])), Math.max(1, Math.min(6, v[1]))];
    };
    const fresh = () => { cur = { id: 'audit-' + pages.length, name: 'Audit', layout: 'grid', grid: { cols: 16, rows: 6 }, skin: 'night', tiles: [] }; pages.push(cur); x = 0; y = 0; rowH = 0; };
    fresh();
    const items = [];
    for (const id of ids) {
      const f = each && (EW.registry[id].props || []).find((p) => p.key === each && p.type === 'select');
      if (f) for (const [v] of f.options) items.push({ id, props: { demo: true, [each]: v }, tag: '[' + each + '=' + v + ']' });
      else items.push({ id, props: { demo: true }, tag: '' });
    }
    items.forEach((it, i) => {
      const [w, h] = size(EW.registry[it.id]);
      if (x + w > 16) { x = 0; y += rowH; rowH = 0; }
      if (y + h > 6) fresh();
      cur.tiles.push({ id: 't' + i, plugin: it.id, props: it.props, tag: it.tag, x, y, w, h });
      x += w; rowH = Math.max(rowH, h);
    });
    return pages;
  },
  async draw(page) {
    const old = document.getElementById('xe-audit'); if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'xe-audit';
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;width:1280px;height:360px;background:#000';
    document.body.append(host);
    const f = document.createElement('iframe');
    f.src = 'dashboard.html?preview';
    f.style.cssText = 'width:1280px;height:360px;border:0;display:block';
    host.append(f);
    await new Promise((r) => f.addEventListener('load', r, { once: true }));
    const errors = [];
    try {
      f.contentWindow.addEventListener('error', (e) => errors.push(String(e.message || e.error)));
      f.contentWindow.addEventListener('unhandledrejection', (e) => errors.push('promise: ' + String(e.reason && e.reason.message || e.reason)));
      const ce = f.contentWindow.console.error.bind(f.contentWindow.console);
      f.contentWindow.console.error = (...a) => { errors.push('console: ' + a.map(String).join(' ').slice(0, 200)); ce(...a); };
    } catch {}
    // The same state the editor's previews get: the agent's system snapshot,
    // notifications, screen time and the plugin providers.
    if (!this.extra) {
      const call = (m, p) => api.call(m, p).catch(() => null);
      this.extra = { system: await call('system.status'), notes: await call('notifications.list'), activity: await call('activity.get', { days: 7 }) };
    }
    const x = this.extra;
    const post = () => f.contentWindow.postMessage({
      type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: true,
      plugins: EW.pluginFrames && EW.pluginFrames.list, ddc: state.ddcRaw || null,
      profiles: (typeof ed !== 'undefined' && ed.profiles) || null,
      providers: typeof edProviders !== 'undefined' ? edProviders : undefined,
      ...(x.system ? { system: x.system } : {}), ...(x.notes ? { notes: x.notes } : {}), ...(x.activity ? { activity: x.activity } : {}),
    }, '*');
    for (let i = 0; i < 7; i++) { post(); await this.wait(650); }
    return { errors, frame: f };
  },
  inspect(page, frame) {
    const doc = frame.contentDocument;
    const out = [];
    for (const t of page.tiles) {
      const el = doc.querySelector('[data-tile="' + t.id + '"]');
      const r = { widget: t.plugin + (t.tag || ''), cells: [t.w, t.h], problems: [] };
      if (!el) { r.problems.push('not on the page'); out.push(r); continue; }
      const box = el.getBoundingClientRect();
      const card = el.querySelector('.card') || el;
      const text = (card.innerText || '').replace(/\s+/g, ' ').trim();
      const why = card.querySelector('.why');
      if (why && /could not draw/.test(why.textContent)) r.problems.push(why.textContent.trim());
      if (/\bundefined\b|\bNaN\b|\[object Object\]|Infinity%/.test(text)) r.problems.push('bad text: ' + (text.match(/.{0,30}(undefined|NaN|\[object Object\]|Infinity%).{0,30}/) || [text.slice(0, 60)])[0]);
      // A card with no size shows nothing, whatever is inside it (the scene
      // tiles once had a card two pixels tall, and a canvas "in" it).
      const cb = card.getBoundingClientRect();
      if (card !== el && (cb.width < box.width * 0.5 || cb.height < box.height * 0.5))
        r.problems.push('the card does not fill its tile (' + Math.round(cb.width) + 'x' + Math.round(cb.height) + ' of ' + Math.round(box.width) + 'x' + Math.round(box.height) + ')');
      const visual = card.querySelector('canvas, svg, img, iframe, video, .skel[aria-label]');
      // Spacer and colour block are meant to be blank.
      if (!text && !visual && !/^(spacer|color-block)$/.test(t.plugin)) r.problems.push('empty');
      // Anything visible drawn outside the tile's own box.
      let worst = 0, culprit = '';
      // A magnified tile (the full-screen view): measured in its own pixels.
      const zoom = (box.width / (el.offsetWidth || box.width)) || 1;
      for (const c of card.querySelectorAll('*')) {
        const cs = getComputedStyle(c);
        if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed') continue;
        if (c.closest('[data-audit-scroll]')) continue;   // a ticker or prompter moves its text past the edges on purpose
        const b = c.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        // Clipped by an ancestor inside the card: not visible outside.
        let clipped = false;
        for (let a = c.parentElement; a && a !== el.parentElement; a = a.parentElement) {
          const ac = getComputedStyle(a);
          // Items below the viewport of a scrollable list remain reachable.
          if ((['auto', 'scroll'].includes(ac.overflowY) && a.scrollHeight > a.clientHeight)
            || (['auto', 'scroll'].includes(ac.overflowX) && a.scrollWidth > a.clientWidth)) { clipped = true; break; }
          if (ac.overflow !== 'visible' || ac.overflowX !== 'visible' || ac.overflowY !== 'visible') {
            const ab = a.getBoundingClientRect();
            if (b.left >= ab.left - 1 && b.right <= ab.right + 1 && b.top >= ab.top - 1 && b.bottom <= ab.bottom + 1) continue;
            if (a !== card && a !== el && ab.left >= box.left - 1 && ab.right <= box.right + 1 && ab.top >= box.top - 1 && ab.bottom <= box.bottom + 1) { clipped = true; break; }
          }
        }
        if (clipped) continue;
        // An inline box is as tall as its font's ascent and descent, whatever
        // the line height: above and below, that is not ink. Its line (the
        // block it is in) is measured in its own turn.
        const inline = cs.display === 'inline';
        const over = Math.max(box.left - b.left, b.right - box.right, inline ? 0 : box.top - b.top, inline ? 0 : b.bottom - box.bottom) / zoom;
        if (over > worst) { worst = over; culprit = c.tagName.toLowerCase() + (c.className && typeof c.className === 'string' ? '.' + c.className.split(' ')[0] : ''); }
      }
      if (worst > 3) r.problems.push('sticks out ' + Math.round(worst) + 'px (' + culprit + ')');
      // Text partly hidden by a box inside the card (a pill cut in half). An
      // ellipsis is a deliberate cut and does not count.
      const cbox = card.getBoundingClientRect();
      let cut = '';
      for (const c of card.querySelectorAll('*')) {
        if (cut) break;
        if (![...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const cs = getComputedStyle(c);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' || cs.animationName !== 'none') continue;
        const b = c.getBoundingClientRect();
        if (b.width < 2 || b.height < 2) continue;
        for (let a = c.parentElement; a && a !== card.parentElement; a = a.parentElement) {
          const ac = getComputedStyle(a);
          if (ac.animationName !== 'none') break; // a ticker moves its text through the box on purpose
          if (a.hasAttribute('data-audit-scroll')) break; // a prompter or marquee moves its text past the edges on purpose
          if (ac.overflow === 'visible' && ac.overflowX === 'visible' && ac.overflowY === 'visible') continue;
          if (ac.overflowY === 'auto' || ac.overflowY === 'scroll') break; // a scrolling list is meant to hide rows
          if (ac.textOverflow === 'ellipsis' || ac.webkitLineClamp !== 'none' || ac.animationName !== 'none') break; // cut on purpose (… or a ticker)
          const ab = a.getBoundingClientRect();
          const inside = b.left >= ab.left - 1 && b.right <= ab.right + 1 && b.top >= ab.top - 1 && b.bottom <= ab.bottom + 1;
          const outside = b.right <= ab.left || b.left >= ab.right || b.bottom <= ab.top || b.top >= ab.bottom;
          if (!inside && !outside) {
            const lost = Math.max(ab.left - b.left, b.right - ab.right, ab.top - b.top, b.bottom - ab.bottom);
            if (lost > Math.max(6, b.height * 0.3)) cut = 'cut off ' + Math.round(lost) + 'px: "' + c.textContent.trim().slice(0, 24) + '"';
          }
          break;
        }
      }
      if (cut) r.problems.push(cut);
      // How much of the tile its content uses: a 24 x 12 grid over the card's
      // inner box; a cell counts when a piece of content (text, a picture, a
      // chart, a bar) overlaps it. Containers that span most of the card do
      // not count, or every tile would look full.
      const pad = parseFloat(getComputedStyle(card).paddingLeft) || 0;
      const IX = cbox.left + pad, IY = cbox.top + pad, IW = cbox.width - 2 * pad, IH = cbox.height - 2 * pad;
      if (IW > 20 && IH > 20 && !/^(spacer|color-block|image|section-label)$/.test(t.plugin) && !card.classList.contains('plugin-card')) {
        const GX = 24, GY = 12;
        const hit = Array.from({ length: GY }, () => new Array(GX).fill(false));
        const mark = (b) => {
          if (!b || b.width < 1 || b.height < 1) return;
          const x0 = Math.max(0, Math.floor((b.left - IX) / IW * GX)), x1 = Math.min(GX - 1, Math.floor((b.right - 1 - IX) / IW * GX));
          const y0 = Math.max(0, Math.floor((b.top - IY) / IH * GY)), y1 = Math.min(GY - 1, Math.floor((b.bottom - 1 - IY) / IH * GY));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) hit[y][x] = true;
        };
        const seen = (c) => (c.checkVisibility ? c.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true);
        // Text: the boxes of the glyphs themselves, not the block they sit in.
        const tw = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        const range = doc.createRange();
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          if (!n.textContent.trim() || !seen(n.parentElement)) continue;
          range.selectNodeContents(n);
          for (const b of range.getClientRects()) mark(b);
        }
        // Pictures, charts and icons are content at any size; plain boxes
        // with a fill or an edge (bars, buttons, chips) when not the backdrop.
        for (const c of card.querySelectorAll('*')) {
          if (!seen(c)) continue;
          const b = c.getBoundingClientRect();
          if (/^(svg|canvas|img|video|i)$/i.test(c.tagName)) { if (!c.closest('svg') || c.tagName.toLowerCase() === 'svg') mark(b); continue; }
          if (c.closest('svg')) continue;
          const cs = getComputedStyle(c);
          const boxy = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0;
          const isButton = c.tagName === 'BUTTON' || c.getAttribute('role') === 'button';
          if (boxy && (isButton || b.width * b.height <= IW * IH * 0.6)) mark(b);
        }
        const cells = hit.flat().filter(Boolean).length;
        r.fill = Math.round(cells / (GX * GY) * 100);
        // The tallest run of empty rows and the widest run of empty columns.
        let band = 0, run = 0;
        for (let y = 0; y < GY; y++) { run = hit[y].some(Boolean) ? 0 : run + 1; band = Math.max(band, run); }
        let col = 0; run = 0;
        for (let x = 0; x < GX; x++) { run = hit.some((row) => row[x]) ? 0 : run + 1; col = Math.max(col, run); }
        r.emptyRows = Math.round(band / GY * 100);
        r.emptyCols = Math.round(col / GX * 100);
        if (r.emptyRows >= 40 || r.emptyCols >= 40 || r.fill < 25) r.problems.push('space not used: fill ' + r.fill + '%, empty band ' + Math.max(r.emptyRows, r.emptyCols) + '%');
      }
      r.text = text.slice(0, 80);
      r.rect = [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)];
      out.push(r);
    }
    return out;
  },
  clear() { const o = document.getElementById('xe-audit'); if (o) o.remove(); },
};
'ok'`;

// The in-page checks are shared with focus.js (every widget, full screen).
if (require.main !== module) { module.exports = { IN_PAGE }; return; }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await connect();
  await send('Page.enable');
  await evaluate(IN_PAGE);
  const ids = await evaluate(`__audit.ids(${JSON.stringify(ONLY)})`);
  console.log(`${ids.length} widgets`);
  const report = [];
  try {
    for (const which of SIZES) {
      const pages = await evaluate(`JSON.parse(JSON.stringify(__audit.pack(__audit.ids(${JSON.stringify(ONLY)}), ${JSON.stringify(which)}, ${JSON.stringify(EACH)})))`);
      for (let i = 0; i < pages.length; i++) {
        const res = await evaluate(`(async () => {
          const page = ${JSON.stringify(pages[i])};
          const { errors, frame } = await __audit.draw(page);
          return { errors, tiles: __audit.inspect(page, frame) };
        })()`);
        const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1280, height: 360, scale: 1 } });
        const file = path.join(OUT, `${which}-${String(i + 1).padStart(2, '0')}.png`);
        fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
        for (const t of res.tiles) report.push({ size: which, sheet: path.basename(file), ...t });
        if (res.errors.length) report.push({ size: which, sheet: path.basename(file), widget: '(frame)', problems: [...new Set(res.errors)] });
        const bad = res.tiles.filter((t) => t.problems.length).length + (res.errors.length ? 1 : 0);
        console.log(`${which} sheet ${i + 1}/${pages.length}: ${res.tiles.length} tiles, ${bad} with problems`);
      }
    }
  } finally {
    await evaluate('__audit.clear()').catch(() => {});
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const bad = report.filter((r) => r.problems && r.problems.length);
  console.log(`\n${report.length} draws, ${bad.length} with problems. Report: ${path.join(OUT, 'report.json')}`);
  for (const b of bad) console.log(`  [${b.size}] ${b.widget} ${b.cells ? b.cells.join('x') : ''} ${b.sheet}: ${b.problems.join('; ')}`);
  ws.close();
  process.exit(0);
})().catch((err) => { console.error(err.message); process.exit(1); });
