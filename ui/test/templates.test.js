'use strict';
// The ready-made pages (the gallery). Every page:
//   - has a unique id, a name, a group, the one Night look, and a description
//     that says what is on it and names the account or program it needs;
//   - names only real widgets (or a bundled plugin and one of its widgets),
//     with settings those widgets have;
//   - keeps every tile inside the page and within its widget's smallest and
//     largest size; grid tiles never overlap and fill all 96 cells, unless the
//     page is listed as open on purpose;
//   - does not say the same thing twice (two clocks, two "now playing");
//   - carries a tile that redraws many times a second only when the page is
//     listed as a show (a page left on all day must stay cheap).
// tools/widget-audit/pages.js draws them all for a look by eye.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const PLUGINS = path.join(__dirname, '..', 'bundled-plugins');
const ctx = { console, Date, Math, Intl, setTimeout, clearTimeout, setInterval, clearInterval };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
// Every widget file the panel loads, in the panel's own order.
const scripts = [...fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  .filter((f) => /^(palette|widget-kit|widgets-[a-z0-9-]+|stage|profile-presets)\.js$/.test(f));
assert.ok(scripts.includes('stage.js') && scripts.filter((f) => f.startsWith('widgets-')).length >= 20, 'the panel\'s widget files');
for (const f of scripts) vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
const bundled = fs.readdirSync(PLUGINS);
const manifest = (pid) => JSON.parse(fs.readFileSync(path.join(PLUGINS, pid, 'manifest.json'), 'utf8'));
let n = 0;
const t = (name, fn) => { fn(); n++; };

const grid = (tpl) => tpl.layout !== 'canvas';
const cellsOf = (tpl) => {
  const used = new Map();
  for (const x of tpl.tiles)
    for (let cx = x.x; cx < x.x + x.w; cx++)
      for (let cy = x.y; cy < x.y + x.h; cy++) used.set(`${cx},${cy}`, (used.get(`${cx},${cy}`) || 0) + 1);
  return used;
};

t('the gallery: enough pages, unique ids, canvas pages among them', () => {
  assert.ok(W.TEMPLATES.length >= 40, `${W.TEMPLATES.length} templates`);
  assert.ok(W.TEMPLATES.filter((x) => x.layout === 'canvas').length >= 4, 'canvas templates');
  assert.strictEqual(new Set(W.TEMPLATES.map((x) => x.id)).size, W.TEMPLATES.length, 'unique ids');
  assert.strictEqual(new Set(W.TEMPLATES.map((x) => x.name)).size, W.TEMPLATES.length, 'unique names');
  for (const tpl of W.TEMPLATES) assert.ok(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(tpl.id), `${tpl.id}: id`);
  // The first-run System page is the agent's own, never a template.
  assert.ok(!W.TEMPLATES.some((x) => x.id === 'system'), 'no template for the System page');
});

t('every page has a group, and every group has pages', () => {
  const groups = W.TEMPLATE_GROUPS.map(([g]) => g);
  for (const tpl of W.TEMPLATES) {
    assert.ok(groups.includes(tpl.group), `${tpl.id}: group ${tpl.group}`);
    assert.strictEqual(tpl.group === 'canvas', tpl.layout === 'canvas', `${tpl.id}: canvas pages are the Canvas group`);
  }
  for (const g of groups) assert.ok(W.TEMPLATES.filter((x) => x.group === g).length >= 3, `group ${g} has pages`);
});

t('one look: the Night skin over one of the dark backgrounds', () => {
  for (const tpl of W.TEMPLATES) {
    assert.ok(tpl.name && W.SKINS.some((s) => (s.id || s) === tpl.skin), `${tpl.id}: name and skin`);
    assert.strictEqual(tpl.skin, 'night', `${tpl.id}: skin`);
    if (grid(tpl)) {
      assert.ok(W.DARK_BGS.some((b) => b.id === tpl.bg.id), `${tpl.id}: background ${tpl.bg && tpl.bg.id}`);
      assert.ok(!tpl.look, `${tpl.id}: no look of its own`);
    }
  }
});

// What a page needs that not everybody has: said in its description.
const NEEDS = { spotify: /Spotify/, slack: /Slack/, discord: /Discord/, ytmusic: /YouTube Music/, codenotch: /Codenotch/, docker: /Docker/ };
const HYPE = /\b(amazing|awesome|stunning|beautiful|powerful|ultimate|seamless|effortless|blazing|next-level|supercharge|unleash|revolutionary|gorgeous|sleek)\b/i;
t('the description says what is on the page, and what it needs', () => {
  for (const tpl of W.TEMPLATES) {
    const d = tpl.desc || '';
    assert.ok(d.length >= 40 && /[.]$/.test(d), `${tpl.id}: a description in whole sentences ("${d}")`);
    assert.ok(!HYPE.test(d) && !/!/.test(d), `${tpl.id}: plain words`);
    assert.strictEqual(/^Canvas: /.test(d), tpl.layout === 'canvas', `${tpl.id}: canvas pages say so first`);
    for (const x of tpl.tiles) {
      const m = /^plugin:dev\.edgeline\.([a-z-]+)/.exec(x.plugin);
      if (m && NEEDS[m[1]]) assert.ok(NEEDS[m[1]].test(d), `${tpl.id}: uses ${m[1]} without naming it in the description`);
    }
    for (const [id, what] of [['window-switcher', 'the window switcher'], ['time-tracker', 'the time tracker']])
      if (tpl.tiles.some((x) => x.plugin === id)) assert.ok(/Companion/.test(d), `${tpl.id}: ${what} needs the Companion extension`);
  }
});

t('tiles: real widgets, real settings, inside the page, within their size limits', () => {
  for (const tpl of W.TEMPLATES) {
    const page = W.pageFromTemplate(tpl, []);
    const { cols, rows } = page.grid;
    assert.ok(page.tiles.length >= 1, `${tpl.id}: tiles`);
    assert.strictEqual(new Set(page.tiles.map((x) => x.id)).size, page.tiles.length, `${tpl.id}: tile ids`);
    for (const x of page.tiles) {
      const where = `${tpl.id}/${x.plugin}`;
      assert.ok(Number.isInteger(x.x) && Number.isInteger(x.y) && Number.isInteger(x.w) && Number.isInteger(x.h) && x.w >= 1 && x.h >= 1, `${where}: whole cells`);
      assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= cols && x.y + x.h <= rows, `${where}: outside the page`);
      if (x.plugin.startsWith('plugin:')) {
        // "plugin:<id>" or one of its widgets, "plugin:<id>#<widget>"
        const [pid, view] = x.plugin.slice(7).split('#');
        assert.ok(bundled.includes(pid), `${where}: not a bundled plugin`);
        const m = manifest(pid);
        const part = view ? (m.widgets || []).find((w) => w.id === view) : m;
        assert.ok(part, `${where}: the plugin has no widget "${view}"`);
        const size = part.size;
        if (size && grid(tpl)) {
          assert.ok(x.w >= size.min[0] && x.h >= size.min[1], `${where}: ${x.w}x${x.h} below ${size.min}`);
          assert.ok(x.w <= size.max[0] && x.h <= size.max[1], `${where}: ${x.w}x${x.h} above ${size.max}`);
        }
        // A plugin declares its settings once; each of its widgets lists the
        // ones it uses.
        const all = m.props || [];
        const keys = view ? part.props || [] : all.map((s) => s.key);
        for (const [k, v] of Object.entries(x.props)) {
          if (k.startsWith('_')) continue;
          assert.ok(keys.includes(k), `${where}: the plugin has no setting "${k}" here`);
          const f = all.find((s) => s.key === k);
          if (f && f.type === 'select') assert.ok(f.options.some(([o]) => String(o) === String(v)), `${where}: ${k}=${v} is not one of its choices`);
        }
        continue;
      }
      const d = W.registry[x.plugin];
      assert.ok(d, `${where}: unknown widget`);
      const lim = W.sizeLimits(page, x.plugin);
      assert.ok(x.w >= lim.min[0] && x.h >= lim.min[1], `${where}: ${x.w}x${x.h} below ${lim.min}`);
      assert.ok(x.w <= lim.max[0] && x.h <= lim.max[1], `${where}: ${x.w}x${x.h} above ${lim.max}`);
      for (const [k, v] of Object.entries(x.props)) {
        if (k.startsWith('_')) continue; // a tile's own colours
        const f = d.props.find((p) => p.key === k);
        assert.ok(f, `${where}: the widget has no setting "${k}"`);
        if (f.type === 'select') assert.ok(f.options.some(([o]) => String(o) === String(v)), `${where}: ${k}=${v} is not one of its choices`);
      }
    }
  }
});

t('grid pages: no overlaps, and no empty cell unless the page is open on purpose', () => {
  assert.ok(Array.isArray(W.TEMPLATES_OPEN), 'the list of open pages');
  for (const id of W.TEMPLATES_OPEN) assert.ok(W.TEMPLATES.some((x) => x.id === id && grid(x)), `open page ${id} exists`);
  for (const tpl of W.TEMPLATES.filter(grid)) {
    const used = cellsOf(tpl);
    for (const [cell, k] of used) assert.strictEqual(k, 1, `${tpl.id}: tiles overlap at ${cell}`);
    const open = W.TEMPLATES_OPEN.includes(tpl.id);
    if (open) assert.ok(used.size < 96, `${tpl.id}: listed as open but full`);
    else assert.strictEqual(used.size, 96, `${tpl.id}: ${96 - used.size} empty cells`);
  }
});

// Tiles that do the same job: one of a kind is enough on a page.
const SAME_JOB = [
  ['a clock', ['clock', 'flip-clock', 'clock-face', 'analog-clock', 'word-clock', 'binary-clock']],
  ['what is playing', ['now-playing', 'track-card', 'media-mini', 'album-poster', 'media-remote', 'track-progress']],
  ['the weather', ['weather', 'week-weather']],
  ['notifications', ['notifications', 'notification-center']],
  ['a visualizer', ['visualizer', 'audio-visualizer']],
];
t('a page does not say the same thing twice', () => {
  for (const tpl of W.TEMPLATES) {
    const seen = new Set();
    for (const x of tpl.tiles) {
      const key = `${x.plugin}|${JSON.stringify(x.props)}`;
      assert.ok(!seen.has(key), `${tpl.id}: two identical ${x.plugin} tiles`);
      seen.add(key);
    }
    for (const [what, ids] of SAME_JOB) {
      const hits = tpl.tiles.filter((x) => ids.includes(x.plugin)).map((x) => x.plugin);
      assert.ok(hits.length <= 1, `${tpl.id}: ${what} twice (${hits.join(', ')})`);
    }
  }
});

t('tiles that never stop moving are only on the pages listed as a show', () => {
  assert.ok(Array.isArray(W.BUSY_WIDGETS) && Array.isArray(W.TEMPLATES_BUSY));
  for (const id of W.BUSY_WIDGETS) assert.ok(W.registry[id], `busy widget ${id} exists`);
  const busy = (x) => W.BUSY_WIDGETS.includes(x.plugin) || (x.plugin === 'color-block' && x.props.animate === true);
  for (const tpl of W.TEMPLATES) {
    const moving = tpl.tiles.filter(busy).map((x) => x.plugin);
    const listed = W.TEMPLATES_BUSY.includes(tpl.id);
    if (!listed) assert.strictEqual(moving.length, 0, `${tpl.id}:${moving.join(', ')} redraws all the time, on a page not listed as a show`);
    else {
      assert.ok(moving.length, `${tpl.id}: listed as a show but nothing on it moves`);
      assert.ok(['music', 'calm', 'canvas'].includes(tpl.group), `${tpl.id}: a show in the ${tpl.group} group`);
    }
    // A colour block is still unless asked to move: a template says which.
    for (const x of tpl.tiles) if (x.plugin === 'color-block') assert.strictEqual(typeof x.props.animate, 'boolean', `${tpl.id}: colour block says whether it moves`);
  }
  for (const id of W.TEMPLATES_BUSY) assert.ok(W.TEMPLATES.some((x) => x.id === id), `show page ${id} exists`);
  // The everyday, work, machine and desktop pages are the ones left on.
  assert.ok(W.TEMPLATES_BUSY.length <= 6, 'few show pages');
});

t('a page made from a template is the user\'s own copy', () => {
  const tpl = W.TEMPLATES[0];
  const a = W.pageFromTemplate(tpl, []);
  const b = W.pageFromTemplate(tpl, [a.id]);
  assert.strictEqual(a.id, tpl.id);
  assert.strictEqual(b.id, `${tpl.id}-2`);
  a.tiles[0].props.changed = true;
  assert.ok(!('changed' in tpl.tiles[0].props), 'settings are copied, not shared');
  assert.deepStrictEqual([a.grid.cols, a.grid.rows], [16, 6]);
});

t('ready-made profiles only name pages that exist', () => {
  for (const pre of W.PROFILE_PRESETS)
    for (const ref of pre.pages)
      if (ref !== '*' && ref !== 'discord') assert.ok(W.TEMPLATES.some((x) => x.id === ref), `preset ${pre.id}: no template ${ref}`);
});

t('every page turns to portrait whole, with every widget\'s own size limits known', () => {
  for (const tpl of W.TEMPLATES) {
    const page = W.pageFromTemplate(tpl, []);
    const v = W.portraitView(page);
    assert.strictEqual(v.hidden.length, 0, `${tpl.id}: hidden in portrait: ${v.hidden.join(',')}`);
    assert.strictEqual(v.tiles.length, page.tiles.length, `${tpl.id}: tiles in portrait`);
    const used = new Set();
    for (const x of v.tiles) {
      assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= v.grid.cols && x.y + x.h <= v.grid.rows, `${tpl.id}/${x.plugin}: outside the portrait page`);
      if (!grid(tpl)) continue;
      for (let cx = x.x; cx < x.x + x.w; cx++)
        for (let cy = x.y; cy < x.y + x.h; cy++) {
          assert.ok(!used.has(`${cx},${cy}`), `${tpl.id}/${x.plugin}: overlaps in portrait`);
          used.add(`${cx},${cy}`);
        }
    }
  }
});

t('every description and every profile blurb has a Romanian text', () => {
  const ro = { console };
  ro.window = ro; ro.globalThis = ro;
  vm.createContext(ro);
  vm.runInContext(fs.readFileSync(path.join(RENDERER, 'i18n-ro.js'), 'utf8'), ro, { filename: 'i18n-ro.js' });
  const S = ro.I18N_RO.strings;
  for (const tpl of W.TEMPLATES) {
    assert.ok(S[tpl.desc], `${tpl.id}: no Romanian text for its description`);
    // The gallery shows a canvas page's description without the "Canvas: " in front.
    if (!grid(tpl)) assert.ok(S[tpl.desc.replace(/^Canvas: (.)/, (_, ch) => ch.toUpperCase())], `${tpl.id}: no Romanian text for the description as the gallery shows it`);
  }
  for (const pre of W.PROFILE_PRESETS) assert.ok(S[pre.desc], `preset ${pre.id}: no Romanian text for its description`);
});

console.log(`templates: ${n} checks passed (${W.TEMPLATES.length} templates)`);
