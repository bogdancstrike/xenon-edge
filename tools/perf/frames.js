#!/usr/bin/env node
// Xenon-Edge: what each window of the running app is busy with.
// SPDX-License-Identifier: GPL-3.0-or-later
//
//   node tools/perf/frames.js <port> [seconds]
//
// The app must run with --remote-debugging-port=<port>. For every window and
// plugin tile it prints one JSON line: CPU spent in tasks, script, layout and
// style (percent of one core), frame callbacks a second (requestAnimationFrame),
// DOM changes a second, which timers fire and how often, and the CSS or
// script animations that are running (an endless one keeps the whole window
// being composed at the screen's rate).
//
// A panel that is idle should show 0 frame callbacks and no endless
// animation running free. docs/PERFORMANCE.md has the method.
//
// It wraps requestAnimationFrame and the timers of the page it looks at to
// count them; the wrappers stay until that window reloads.
const [port, secsArg] = process.argv.slice(2);
const SECS = Number(secsArg || 10);
const INSTRUMENT = `(() => {
  if (window.__perf) return 'already';
  const p = window.__perf = { raf: 0, timers: {}, mut: 0, t0: performance.now() };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => { p.raf++; f(t); });
  const si = window.setInterval.bind(window);
  window.setInterval = (f, ms, ...a) => { const k = 'interval ' + ms; return si((...x) => { p.timers[k] = (p.timers[k] || 0) + 1; return f(...x); }, ms, ...a); };
  const st = window.setTimeout.bind(window);
  window.setTimeout = (f, ms, ...a) => { const k = 'timeout ' + (ms || 0); return st((...x) => { p.timers[k] = (p.timers[k] || 0) + 1; return typeof f === 'function' ? f(...x) : undefined; }, ms, ...a); };
  new MutationObserver((l) => { p.mut += l.length; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  return 'ok';
})()`;
const REPORT = `(() => {
  const p = window.__perf; const dt = (performance.now() - p.t0) / 1000;
  const anims = document.getAnimations().filter((a) => a.playState === 'running');
  const names = {};
  for (const a of anims) {
    const t = a.effect && a.effect.target;
    const inf = a.effect && a.effect.getComputedTiming().iterations === Infinity;
    const vis = t && t.getClientRects().length > 0;
    const k = (a.animationName || a.transitionProperty || 'waapi') + (inf ? ' [endless]' : '') + (vis ? '' : ' [not shown]') + ' on ' + (t ? (t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className) || t.tagName : '?');
    names[k] = (names[k] || 0) + 1;
  }
  return { secs: +dt.toFixed(1), rafPerSec: +(p.raf / dt).toFixed(1), mutationsPerSec: +(p.mut / dt).toFixed(1),
    timersPerSec: Object.fromEntries(Object.entries(p.timers).map(([k, v]) => [k, +(v / dt).toFixed(2)]).filter(([, v]) => v >= 0.2).sort((a, b) => b[1] - a[1]).slice(0, 8)),
    running: anims.length, animations: Object.fromEntries(Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 14)), hidden: document.hidden };
})()`;
(async () => {
  const list = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => ['page', 'iframe', 'webview'].includes(t.type));
  const out = [];
  await Promise.all(list.map(async (t) => {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let id = 0; const wait = new Map();
    const send = (method, params = {}) => new Promise((res) => { wait.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
    ws.onmessage = (m) => { const r = JSON.parse(m.data); if (r.id && wait.has(r.id)) { wait.get(r.id)(r); wait.delete(r.id); } };
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    await send('Performance.enable');
    const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
    await ev(INSTRUMENT);
    const m0 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
    await new Promise((r) => setTimeout(r, SECS * 1000));
    const m1 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
    const pct = (k) => +(100 * (m1[k] - m0[k]) / SECS).toFixed(2);
    out.push({ url: t.url.replace(/^.*\/renderer\//, '').replace(/^file:.*\//, '').slice(0, 70), type: t.type,
      cpuPct: { task: pct('TaskDuration'), script: pct('ScriptDuration'), layout: pct('LayoutDuration'), style: pct('RecalcStyleDuration') },
      nodes: m1.Nodes, ...(await ev(REPORT)) });
    ws.close();
  }));
  out.sort((a, b) => b.cpuPct.task - a.cpuPct.task);
  for (const o of out) console.log(JSON.stringify(o));
  process.exit(0);
})();
