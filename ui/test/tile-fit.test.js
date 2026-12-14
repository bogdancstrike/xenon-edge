// SPDX-License-Identifier: GPL-3.0-or-later
// Tiles that drew badly at some sizes, and what keeps them from doing it
// again: the Time Tracker counts its layout in units of its own font (which
// grows with the tile), the league table picks its columns by its font, the
// Volume tile one row high has no heading above its slider, and the GitHub
// tile shortens a long count.
'use strict';
const assert = require('assert');
const { W, ctx, draw, find, text, clean } = require('./helpers/widget-rig')(['widgets-activity.js', 'widgets-web2.js', 'widgets-desktop.js', 'widgets-fun.js', 'widgets-more.js', 'widgets-community.js', 'widgets-ai.js']);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const all = (c, cls) => c.querySelectorAll(`.${cls}`);

// ------------------------------------------------------------ time tracker
const APPS = [['code', 'Visual Studio Code', 9000], ['firefox', 'Firefox', 4200], ['org.gnome.Ptyxis', 'Terminal', 3000], ['slack', 'Slack', 1800],
  ['org.gimp.gimp', 'GNU Image Manipulation Program', 1500], ['steam_app_570', 'Dota 2', 1200], ['org.gnome.Nautilus', 'Files', 900], ['spotify', 'Spotify', 600]]
  .map(([key, name, seconds]) => ({ key, name, seconds }));
const dk = (i) => { const d = new Date(Date.now() - i * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = (i, k) => ({ date: dk(i), total: APPS.reduce((a, x) => a + Math.round(x.seconds * k), 0), apps: APPS.map((x) => ({ ...x, seconds: Math.round(x.seconds * k) })) });
const ACT = { source: 'companion', idleMinutes: 5, today: dk(0), current: { key: 'code', name: 'Visual Studio Code', sinceMs: Date.now() - 6e5, idle: false, locked: false },
  days: [6, 5, 4, 3, 2, 1, 0].map((i, j) => day(i, [0.6, 0.9, 0.4, 1.1, 0.8, 0.7, 1][j])) };
const tracker = (w, h, props = {}, activity = ACT) => draw('time-tracker', props, { extra: { activity }, act: () => {}, w, h });

// The tile's parts as dashboard.css sizes them (line height 1.2), in px at
// the font the tile set: an independent count of what was drawn.
function tallness(c, w, h) {
  const fs = parseFloat(c.style.fontSize);
  assert.ok(fs >= 14 && fs <= 50, `the tile set its font (${c.style.fontSize})`);
  const TW = w * 160, TH = h * 120, pad = Math.min(22, 0.18 * Math.min(TW, TH));
  const rows = (cls) => (find(c, cls) ? all(find(c, cls), 'row').length : 0);
  const list = (k) => (k ? k * (0.86 * 1.2 * fs + 0.22 * fs + 3) + (k - 1) * 0.45 * fs : 0);
  const gap = 0.55 * fs;
  const chart = 4.5 * fs;                                  // the least a ring or the bars take
  const now = find(c, 'tt-now') ? gap + 0.78 * fs * (1.2 + 0.9) : 0;
  const goal = find(c, 'tt-goal') ? gap + 0.74 * 1.2 * fs + 0.3 * fs + 6 : 0;
  const key = find(c, 'tt-key') ? gap + 0.72 * 1.2 * fs : 0;   // one line at least
  let body;
  if (find(c, 'tt-full')) body = Math.max(chart + 0.8 * fs + list(rows('tt-legend')), 2 * 0.66 * 1.2 * fs + 1.5 * fs + chart + list(rows('tt-apps')));
  else if (find(c, 'tt-split') || find(c, 'tt-week')) body = chart;
  else if (c.classList.contains('tt-stacked')) body = chart + gap + list(rows('tt-legend'));
  else if (find(c, 'tt-apps')) body = list(rows('tt-apps'));
  else body = Math.max(chart, list(rows('tt-legend')));
  return { need: 18 + gap + body + key + goal + now, have: TH - 2 * pad, fs, IW: TW - 2 * pad };
}

t('time tracker: what it draws fits the tile at every size', () => {
  const sizes = [[8, 6], [6, 6], [5, 6], [6, 4], [4, 4], [12, 6], [8, 4], [5, 3], [3, 6], [3, 4], [4, 2], [10, 4], [4, 3], [6, 3]];
  for (const [w, h] of sizes) for (const props of [{}, { goalHours: 6 }, { view: 'today' }, { view: 'week' }, { view: 'apps' }, { rows: 12 }]) {
    const c = tracker(w, h, props);
    clean(c);
    if (c.classList.contains('tt-tiny')) continue;       // the ring alone: it takes the tile's box
    const m = tallness(c, w, h);
    assert.ok(m.need <= m.have + 1, `${w}x${h} ${JSON.stringify(props)}: needs ${Math.round(m.need)} px of ${Math.round(m.have)} at ${m.fs} px`);
  }
});

t('time tracker: a large tile keeps its lists, at a font they fit at', () => {
  // The fault: at 8x6 and 6x6 five apps were counted at 46 px a row, and the tile's font made a row 90.
  for (const [w, h] of [[8, 6], [6, 6], [5, 6]]) {
    const c = tracker(w, h);
    assert.ok(find(c, 'tt-full'), `${w}x${h} shows everything at once`);
    assert.strictEqual(all(find(c, 'tt-apps'), 'row').length, 5, 'the five rows asked for');
    assert.ok(find(c, 'tt-now'), 'and the app in focus');
    const fs = parseFloat(c.style.fontSize);
    assert.ok(fs >= 30 && fs < 50, `at a font that holds them (${fs})`);
  }
  // Fewer rows asked for: a larger font, never past the tile's own.
  assert.ok(parseFloat(tracker(8, 6, { rows: 2 }).style.fontSize) > parseFloat(tracker(8, 6).style.fontSize));
  assert.ok(parseFloat(tracker(8, 6, { rows: 1, now: false }).style.fontSize) <= 50);
});

t('time tracker: a goal on the default size does not push the key over the charts', () => {
  const plain = tracker(6, 4), goal = tracker(6, 4, { goalHours: 6 });
  assert.ok(find(goal, 'tt-split') && find(goal, 'tt-goal') && find(goal, 'tt-now') && find(goal, 'tt-key'));
  assert.ok(parseFloat(goal.style.fontSize) < parseFloat(plain.style.fontSize), 'one more line: a smaller font, not an overlap');
});

t('time tracker: a narrow list shows the short names whole, not the long ones cut', () => {
  // (In this rig a cell is 160 px wide, so four of them are a "split" tile: today's view is asked for.)
  const c = tracker(4, 4, { view: 'today' });
  const names = all(find(c, 'tt-legend'), 'long').map((e) => e.textContent);
  assert.deepStrictEqual(names, ['Dev', 'Web', 'Chat', 'Design'], names.join());
  assert.strictEqual(all(c, 'pct').length, 0, 'and leaves the share out');
  assert.ok(/^Development \d+%$/.test(all(find(c, 'tt-legend'), 'name')[0].title), 'the full name and share stay in the title');
  // Wide enough: the full names and the share.
  const wide = tracker(8, 4, { view: 'today' });
  assert.strictEqual(all(find(wide, 'tt-legend'), 'long')[0].textContent, 'Development');
  assert.ok(all(wide, 'pct').length > 0);
});

t('time tracker: the ring never takes the width its list needs', () => {
  // Today's view on a tall tile: side by side left the list 4 em. It stacks.
  const tall = tracker(5, 6, { view: 'today' });
  assert.ok(tall.classList.contains('tt-stacked'));
  assert.strictEqual(all(find(tall, 'tt-legend'), 'long')[0].textContent, 'Development', 'with the whole width for the list');
  // Side by side: the ring's size is set, and leaves the list its 7.6 em.
  const c = tracker(4, 4, { view: 'today' });
  const m = tallness(c, 4, 4);
  const ring = parseFloat(find(c, 'tt-donut').style.maxHeight);
  assert.ok(ring >= 3 && m.IW / m.fs - ring - 1.1 >= 7.5, `ring ${ring} em of ${(m.IW / m.fs).toFixed(1)}`);
  // Everything at once on five columns: the ring fits its column.
  const full = tracker(5, 6);
  const f = tallness(full, 5, 6);
  assert.ok(parseFloat(find(full, 'tt-donut').style.maxHeight) <= (f.IW / f.fs - 1.4) * 0.4 + 0.01);
});

t('time tracker: the times above the week\'s bars are as long as a bar has room', () => {
  const vals = (c) => all(c, 'val').map((e) => e.textContent).filter(Boolean);
  assert.ok(vals(tracker(12, 6)).every((v) => /^\d+h( \d+m)?$|^\d+m$/.test(v)), vals(tracker(12, 6)).join());
  const tight = vals(tracker(6, 6));
  assert.ok(tight.length === 7 && tight.every((v) => /^\d+\.\dh$|^\d+m$/.test(v)), `short times where the long ones ran into each other: ${tight.join()}`);
  assert.strictEqual(all(tracker(6, 6), 'val')[0].title, '3h 42m', 'the exact time stays in the title');
});

t('time tracker: a note only where it fits, otherwise a pill', () => {
  const x11 = { ...ACT, source: 'x11' };
  const big = tracker(6, 4, {}, x11);
  assert.ok(find(big, 'tt-note') && !find(big, 'tt-pill') && /Only XWayland apps are seen/.test(big.textContent));
  const m = tallness(big, 6, 4);
  const note = 0.7 * m.fs * (2 * 1.3 + 0.9);
  assert.ok(m.need + 0.55 * m.fs + note <= m.have + 1, `the note is counted too: ${Math.round(m.need + note)} of ${Math.round(m.have)}`);
  const small = tracker(4, 2, {}, x11);
  assert.ok(!find(small, 'tt-note') && find(small, 'tt-pill'), 'no room: the same said in the heading');
});

// ------------------------------------------------------------ league table
t('league table: columns by the table\'s own font, names never a letter each', () => {
  const table = (w, h) => draw('league-table', {}, { preview: true, w, h });
  const fontOf = (c) => parseFloat(find(c, 'w2-tables').style.getPropertyValue('--t'));
  const cols = (c) => all(c, 'w2-thead')[0].children.map((e) => e.textContent).filter(Boolean);
  // The fault: 4x6 has tall rows, so a large font, and eight columns of it left the name 3 em.
  const c = table(4, 6);
  const inner = (4 * 157.6 - 14) - 44;
  assert.deepStrictEqual(cols(c), ['#', 'Team', 'P', 'W', 'D', 'L', 'GD', 'Pts']);
  assert.ok(fontOf(c) <= inner / 26.9 + 0.1 && fontOf(c) >= 16, `the font comes down to hold them: ${fontOf(c)}`);
  assert.ok(/Harbor City/.test(c.textContent), 'full names');
  // Narrower: W D L go (they would need a font under 16 px), and what stays gets the largest font it fits at.
  const narrow = table(3, 6);
  const w3 = (3 * 157.6 - 14) - 44;
  assert.deepStrictEqual(cols(narrow), ['#', 'Team', 'P', 'GD', 'Pts']);
  assert.ok(w3 / 26.9 < 16 && Math.abs(fontOf(narrow) - w3 / 22.5) < 0.1, `font ${fontOf(narrow)}`);
  assert.ok(/Harbor City/.test(narrow.textContent));
  clean(narrow);
  // Room to spare: every column, at the font the rows give.
  assert.deepStrictEqual(cols(table(8, 4)), ['#', 'Team', 'P', 'W', 'D', 'L', 'GD', 'Pts']);
});

// ----------------------------------------------------------- notifications
t('notifications: one line of text each where that lets one more in whole', () => {
  const list = ['Slack', 'Mail', 'Calendar', 'Steam'].map((app, i) => ({ app, summary: `Message ${i}`, body: 'A text long enough to take two lines of the tile when it is given them.', whenMs: Date.now() - 60000 }));
  const notes = (w, h, k = 4) => find(draw('notifications', {}, { s: { notifyActive: true, notifications: list.slice(0, k) }, w, h }), 'list');
  assert.ok(notes(4, 4).classList.contains('tight'), 'two fit with one line each, one with two lines');
  assert.ok(!notes(4, 6).classList.contains('tight'), 'three fit either way: two lines each');
  assert.ok(!notes(4, 4, 1).classList.contains('tight'), 'a single notification keeps its two lines');
  assert.strictEqual(all(notes(4, 6), 'item').length, 4, 'a tall tile: the rest is in the page; the style sheet hides what does not fit whole');
  // A wide tile lays them out in columns: only the rows that fit are drawn (5x3: two columns, one row).
  assert.strictEqual(all(notes(5, 3), 'item').length, 2);
  assert.strictEqual(all(notes(8, 3), 'item').length, 3);
});

// ------------------------------------------------------------------ volume
t('volume: one row high has the slider only, with the output named in it', () => {
  const audio = { available: true, output: { id: 51, name: 'Analog Stereo', volume: 62, muted: false } };
  const vol = (h, props = {}) => draw('volume', props, { extra: { system: { audio } }, w: 5, h });
  const low = vol(1);
  assert.ok(!find(low, 'head'), 'no heading above the row: it pushed the row out of the tile');
  assert.strictEqual(text(low, 'ds-out'), 'Analog Stereo');
  assert.strictEqual(find(low, 'ds-out').title, 'Analog Stereo');
  assert.ok(/62%/.test(low.textContent));
  assert.ok(!find(vol(1, { device: false }), 'ds-out'), 'the name can still be switched off');
  const tall = vol(2);
  assert.ok(find(tall, 'head') && /Analog Stereo/.test(text(tall, 'head')) && !find(tall, 'ds-out'));
});

// ------------------------------------------------------------- github repo
t('github repository: a long count is shortened, the exact one kept', () => {
  const repo = (f) => draw('github-repo', {}, { extra: { feed: () => ({ ok: true, name: 'owner/project', lang: 'C', desc: '', pushed: new Date().toISOString(), ...f }) } });
  const cells = (c) => all(c, 'cell').map((e) => [e.children[0].textContent, e.title]);
  let c = repo({ stars: 12843, forks: 970, issues: 12 });
  assert.deepStrictEqual(cells(c).slice(0, 3), [['★ 12.8k', '12843 stars'], ['970', '970 forks'], ['12', '12 issues']]);
  c = repo({ stars: 1284, forks: 97, issues: 0 });
  assert.deepStrictEqual(cells(c).slice(0, 3).map((x) => x[0]), ['★ 1284', '97', '0']);
  assert.strictEqual(cells(repo({ stars: 1234567, forks: 250000, issues: 1 }))[0][0], '★ 1.2M');
  assert.strictEqual(cells(repo({ stars: 1234567, forks: 250000, issues: 1 }))[1][0], '250k');
});

// -------------------------------------------------------------- speed test
t('speed test: three rows hold one row of uses, and the history only where it has room', () => {
  ctx.localStorage.setItem('xe-speed-v1', JSON.stringify({ list: [{ down: 94.2, up: 18.5, ping: 12, jitter: 2, loss: 0, at: Date.now() - 60000, server: 'Test' }, { down: 91, up: 18, ping: 13, jitter: 2, loss: 0, at: Date.now() - 4e6, server: 'Test' }] }));
  const speed = (w, h) => draw('speed-test', {}, { extra: { feed: () => null }, w, h });
  const shows = (w, h) => { const c = speed(w, h); return [all(c, 'sp-use').length, all(c, 'sp-trend').length]; };
  assert.deepStrictEqual(shows(6, 3), [3, 0], 'three columns of 220 px: three uses, not four squeezed into two rows');
  assert.deepStrictEqual(shows(4, 3), [2, 0]);
  assert.deepStrictEqual(shows(8, 3), [4, 0]);
  assert.deepStrictEqual(shows(6, 4), [4, 0], 'four rows: every use, in two rows, and no history under them');
  assert.deepStrictEqual(shows(8, 4), [4, 1], 'one row of uses leaves the history its room');
  assert.deepStrictEqual(shows(6, 5), [4, 1]);
  assert.deepStrictEqual(shows(5, 2), [0, 0]);
  ctx.localStorage.clear();
});

// --------------------------------------------------------------- local llm
t('local LLM: the heading says estimate at every size, shorter on a two-cell tile', () => {
  const gpu = { gpus: [{ id: 'g0', name: 'GeForce RTX 4070', memTotalMB: 12282, memUsedMB: 2100, loadPct: 12 }], gpuIdsShown: ['g0'] };
  const kicker = (w, h) => find(draw('ai-local-llm', {}, { s: gpu, w, h }), 'kicker').textContent;
  assert.strictEqual(kicker(2, 2), 'LLM FIT ESTIMATE', 'the long one stuck out of a two-cell tile by 10 px');
  assert.strictEqual(kicker(4, 3), 'LOCAL LLM · FIT ESTIMATE');
});

console.log(`tile-fit: ${n} checks passed`);
