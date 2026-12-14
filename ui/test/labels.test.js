// SPDX-License-Identifier: GPL-3.0-or-later
// Small labels that say what a number is: a request time is not a ping, a
// failure rate is not packet loss, decoration is not a measurement, and an
// estimate says it is one, on the tile and in the editor's widget list.
'use strict';
const assert = require('assert');
const { W, K, ctx, draw, text, find } = require('./helpers/widget-rig')(['widgets-system.js', 'widgets-plus.js', 'widgets-fun.js', 'widgets-media2.js',
  'widgets-community.js', 'widgets-gaming.js', 'widgets-activity.js', 'widgets-ai.js', 'widgets-ai2.js', 'widgets-web2.js']);

let n = 0;
const t = (name, fn) => { ctx.localStorage.clear(); fn(); n++; };
const def = (id) => W.registry[id];
const feed = (answers) => (name) => (name in answers ? { ok: true, ...answers[name] } : null);

t('ping: an HTTPS request time, not an ICMP ping', () => {
  assert.ok(/HTTPS/.test(def('ping').name) && /HTTPS/.test(def('ping').desc));
  const c = draw('ping', { host: 'example.org' }, { extra: { feed: feed({ ping: { up: true, ms: 42, status: 200 } }) } });
  assert.ok(/42\s*ms/.test(c.textContent) && /HTTPS request · HTTP 200/.test(c.textContent), c.textContent);
});

t('speed test: the share of test requests that failed, not packet loss', () => {
  assert.ok(/test requests failed \(not packet loss\)/.test(def('speed-test').desc));
  ctx.localStorage.setItem(W._community.SPEED_KEY, JSON.stringify({ list: [{ down: 94.2, up: 18.5, ping: 12, jitter: 2, loss: 0.1, at: Date.now(), server: 'Cloudflare' }] }));
  const c = draw('speed-test', {}, { extra: { feed: () => null }, w: 5, h: 2 });
  assert.ok(/failed requests 10%/.test(c.textContent) && !/\bloss\b/i.test(c.textContent), c.textContent);
  assert.ok(/94\.2\s*Mbit\/s/.test(c.textContent), c.textContent);
});

t('decorative tiles say they are decoration', () => {
  assert.ok(/Decorative/.test(def('visualizer').name) && /do not follow the sound/.test(def('visualizer').desc));
  const v = draw('visualizer', {}, { s: { nowPlaying: { valid: true, status: 'Playing', title: 'Song' } } });
  assert.ok(/DECORATIVE/.test(v.textContent), v.textContent);
  assert.ok(/not from its sound/.test(def('track-waveform').desc));
  const w = draw('track-waveform', {}, { s: {}, w: 8, h: 2 });
  assert.ok(/DECORATIVE WAVEFORM/.test(w.textContent) && /not from its sound/.test(w.textContent), w.textContent);
  // The one that listens says that it does.
  assert.ok(!def('audio-visualizer') || /really play/.test(def('audio-visualizer').desc));
});

t('GitHub: the tile says how it ranks', () => {
  assert.ok(/Recently created repositories ranked by total stars/.test(def('github-trending').desc));
});

t('fan comparison: a percent against a top speed that was typed in is an estimate', () => {
  const S = { fanRpm: 1180, fanChip: 'nct6798/fan2', gpus: [{ id: 'g0', name: 'NVIDIA GeForce RTX 4070', fanPct: 40 }] };
  let c = draw('fan-noise', {}, { s: S });
  assert.strictEqual(text(c, 'm-q'), 'ESTIMATE');
  assert.ok(/at 59% of the 2000 rpm set as its top speed/.test(c.textContent), c.textContent);
  // A graphics card reports its own percent: measured, no tag.
  c = draw('fan-noise', {}, { s: { fanRpm: -1, gpus: S.gpus } });
  assert.ok(!find(c, 'm-q') && /RTX 4070 at 40%/.test(c.textContent) && !/rpm set/.test(c.textContent), c.textContent);
  assert.ok(/No sound is measured/.test(def('fan-noise').desc));
});

t('FPS: what the lows are and how many samples they rest on', () => {
  const session = { game: 'Game', live: true, start: Date.now() - 6e5, end: Date.now(), last: Date.now(), duration: 600, rows: 5760, partial: false,
    fps: { now: 144, avg: 138.6, p1: 96.4, p01: 71.2 }, frametime: { avg: 7.2, max: 30 }, peaks: {}, avgs: {}, trace: [140, 141, 139], minutes: [138] };
  const c = draw('gm-fps', {}, { extra: { feed: feed({ g_fps: { found: true, session } }) }, w: 8, h: 4 });
  assert.ok(/1% LOW/.test(c.textContent) && /0\.1% LOW/.test(c.textContent), c.textContent);
  assert.ok(/Lows: the FPS that 99 % and 99\.9 % of 5,760 log samples beat/.test(text(c, 'gm-how')), c.textContent);
  // A small tile keeps it as the tile's hint; a log read in part says so.
  const small = draw('gm-fps', {}, { extra: { feed: feed({ g_fps: { found: true, session: { ...session, partial: true } } }) }, w: 3, h: 2 });
  assert.ok(/5,760 log samples beat \(part of the log\)/.test(small.title), small.title);
  assert.ok(/99 % of the log’s samples beat/.test(def('gm-fps').desc));
});

t('time tracker: says when time away cannot be told apart', () => {
  const day = { date: '2026-12-14', total: 5400, apps: [{ key: 'code', name: 'VS Code', seconds: 3600 }, { key: 'firefox', name: 'Firefox', seconds: 1800 }] };
  const base = { source: 'companion', idleMinutes: 5, today: '2026-12-14', current: { key: 'code', name: 'VS Code', sinceMs: Date.now() - 6e5, idle: false, locked: false }, days: [day] };
  const act = () => {};
  let c = draw('time-tracker', { now: false }, { extra: { activity: { ...base, idleAvailable: false } }, act, w: 6, h: 6 });
  assert.ok(/Time away is counted too: this desktop does not report idle time/.test(c.textContent), c.textContent);
  c = draw('time-tracker', {}, { extra: { activity: { ...base, idleAvailable: false } }, act, w: 4, h: 2 });
  assert.ok(/NO IDLE CHECK/.test(c.textContent), c.textContent);
  // Two things to say and room for one note: the other is a pill in the heading.
  c = draw('time-tracker', { now: false }, { extra: { activity: { ...base, source: 'x11', idleAvailable: false } }, act, w: 6, h: 6 });
  assert.ok(/Only XWayland apps are seen/.test(c.textContent) && /NO IDLE CHECK/.test(c.textContent) && !/Time away is counted too/.test(c.textContent), c.textContent);
  // Idle time is read (or the agent does not say): no warning.
  for (const a of [{ ...base, idleAvailable: true }, base]) {
    c = draw('time-tracker', {}, { extra: { activity: a }, act, w: 6, h: 6 });
    assert.ok(!/Time away is counted|NO IDLE CHECK/.test(c.textContent), c.textContent);
  }
  assert.ok(/stops after a few minutes without keyboard or mouse/.test(def('time-tracker').desc));
});

t('cooling: how many idle minutes each side of the comparison rests on', () => {
  const C = W._community;
  const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  // Learning: the count so far, and no verdict.
  ctx.localStorage.setItem(C.COOL_KEY, JSON.stringify({ at: Date.now(), days: {}, base: { c: 40 * 30, n: 30, since: Date.now() } }));
  let c = draw('cooling-health', {}, { s: { cpuLoadPct: 50, cpuTempC: 60 }, w: 4, h: 3 });
  assert.ok(/Learning/.test(c.textContent) && /30 of 120 idle minutes sampled: no verdict yet/.test(c.textContent), c.textContent);
  // Learned: the baseline's minutes, and the minutes and days it is compared with.
  const days = {};
  for (let i = 0; i < 3; i++) days[dk(new Date(now.getTime() - i * 864e5))] = { c: 46 * 50, n: 50 };
  ctx.localStorage.setItem(C.COOL_KEY, JSON.stringify({ at: Date.now(), days, base: { c: 40 * 120, n: 120, since: Date.now() - 30 * 864e5 } }));
  c = draw('cooling-health', {}, { s: { cpuLoadPct: 50, cpuTempC: 60 }, w: 4, h: 3 });
  assert.ok(/baseline 40\.0 °C · 120 idle min/.test(c.textContent), c.textContent);
  assert.ok(/\+6\.0 °C at idle: 150 idle min over 3 days, against 120 when clean/.test(c.textContent), c.textContent);
  const v = C.coolVerdict(JSON.parse(ctx.localStorage.getItem(C.COOL_KEY)), 4);
  assert.ok(v.baseN === 120 && v.recentN === 150 && v.recentDays === 3);
});

t('AI: fit and token figures are estimates, and say so', () => {
  const S = { gpus: [{ id: 'g0', name: 'NVIDIA GeForce RTX 4070', memUsedGiB: 3.2, memTotalGiB: 12, utilPct: 10, tempC: 50, powerW: 60 }] };
  const c = draw('ai-local-llm', {}, { s: S, w: 6, h: 4 });
  assert.ok(/FIT ESTIMATE/.test(c.textContent) && /≈\d+(\.\d)? GiB/.test(c.textContent) && !/\d GB\b/.test(c.textContent), c.textContent);
  assert.ok(/^An estimate/.test(def('ai-local-llm').desc));
  assert.strictEqual(def('ai-tokens').name, 'Token estimate');
  const k = draw('ai-tokens', { text: 'word '.repeat(400) }, { w: 5, h: 3 });
  assert.ok(/TOKEN ESTIMATE/.test(k.textContent) && /≈500 tokens/.test(k.textContent.replace(/\s+/g, ' ')), k.textContent);
});

console.log(`labels: ${n} checks passed`);
