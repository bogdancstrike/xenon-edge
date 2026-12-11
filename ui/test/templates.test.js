'use strict';
// Page templates: every tile names a real widget (or a bundled plugin), fits
// the page, respects the widget's size limits, and grid tiles never overlap.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console, Date, Math, Intl, setTimeout, clearTimeout };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['palette.js', 'widget-kit.js', 'widgets-time.js', 'widgets-system.js', 'widgets-more.js', 'widgets-launcher.js', 'widgets-plus.js', 'widgets-fun.js', 'widgets-desktop.js', 'widgets-activity.js', 'stage.js', 'profile-presets.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
const bundled = fs.readdirSync(path.join(__dirname, '..', 'bundled-plugins'));
let n = 0;

assert.ok(W.TEMPLATES.length >= 20, `${W.TEMPLATES.length} templates`);
assert.ok(W.TEMPLATES.filter((t) => t.layout === 'canvas').length >= 4, 'canvas templates');
assert.strictEqual(new Set(W.TEMPLATES.map((t) => t.id)).size, W.TEMPLATES.length, 'unique ids');
n++;

for (const tpl of W.TEMPLATES) {
  const page = W.pageFromTemplate(tpl, []);
  const { cols, rows } = page.grid;
  assert.ok(tpl.name && tpl.desc && W.SKINS.some((s) => (s.id || s) === tpl.skin), `${tpl.id}: name, desc, skin`);
  assert.strictEqual(new Set(page.tiles.map((t) => t.id)).size, page.tiles.length, `${tpl.id}: tile ids`);
  for (const t of page.tiles) {
    const where = `${tpl.id}/${t.plugin}`;
    if (t.plugin.startsWith('plugin:')) {
      // "plugin:<id>" or one of its widgets, "plugin:<id>#<widget>"
      const [pid, view] = t.plugin.slice(7).split('#');
      assert.ok(bundled.includes(pid), `${where}: not a bundled plugin`);
      if (view) {
        const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'bundled-plugins', pid, 'manifest.json'), 'utf8'));
        assert.ok((m.widgets || []).some((w) => w.id === view), `${where}: the plugin has no widget "${view}"`);
      }
    }
    else assert.ok(W.registry[t.plugin], `${where}: unknown widget`);
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= cols && t.y + t.h <= rows, `${where}: outside the page`);
    if (!W.registry[t.plugin]) continue;
    const lim = W.sizeLimits(page, t.plugin);
    assert.ok(t.w >= lim.min[0] && t.h >= lim.min[1], `${where}: ${t.w}x${t.h} below ${lim.min}`);
    assert.ok(t.w <= lim.max[0] && t.h <= lim.max[1], `${where}: ${t.w}x${t.h} above ${lim.max}`);
  }
  if (!W.isCanvas(page)) {
    const used = new Set();
    for (const t of page.tiles)
      for (let x = t.x; x < t.x + t.w; x++)
        for (let y = t.y; y < t.y + t.h; y++) {
          assert.ok(!used.has(`${x},${y}`), `${tpl.id}: tiles overlap at ${x},${y}`);
          used.add(`${x},${y}`);
        }
  }
  n++;
}

for (const pre of W.PROFILE_PRESETS)
  for (const ref of pre.pages)
    if (ref !== '*' && ref !== 'discord') assert.ok(W.TEMPLATES.some((t) => t.id === ref), `preset ${pre.id}: no template ${ref}`);
n++;
console.log(`templates: ${n} checks passed (${W.TEMPLATES.length} templates)`);
