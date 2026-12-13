// Settings › Accessibility: the preferences, what a window does with them,
// the minimum text size, and the contrast high-contrast mode really gives,
// worked out from the colours in the style sheets (not from a table here).
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { APP_PREFS_DEFAULTS, MIN_TEXT_SIZES, mergeAppPrefs, readAppPrefs, resetPatch } = require('../app-prefs');
const A = require('../renderer/a11y.js');

const R = path.join(__dirname, '..', 'renderer');
const read = (f) => fs.readFileSync(path.join(R, f), 'utf8');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

// ------------------------------------------------------------ preferences
t('defaults: nothing changes until a setting is turned on', () => {
  assert.strictEqual(APP_PREFS_DEFAULTS.largeTargets, false);
  assert.strictEqual(APP_PREFS_DEFAULTS.highContrast, false);
  assert.strictEqual(APP_PREFS_DEFAULTS.minTextPx, 0);
  assert.strictEqual(APP_PREFS_DEFAULTS.reduceMotion, 'system');
});
t('valid values are taken', () => {
  const p = mergeAppPrefs({}, { largeTargets: 1, highContrast: true, minTextPx: 14, reduceMotion: 'on' });
  assert.deepStrictEqual([p.largeTargets, p.highContrast, p.minTextPx, p.reduceMotion], [true, true, 14, 'on']);
  assert.strictEqual(mergeAppPrefs({}, { minTextPx: '16' }).minTextPx, 16);
  assert.strictEqual(mergeAppPrefs({}, { reduceMotion: 'off' }).reduceMotion, 'off');
});
t('bad values keep the old ones', () => {
  const cur = mergeAppPrefs({}, { minTextPx: 16, reduceMotion: 'on' });
  for (const bad of [13, 99, -1, 'big', null, '', true, NaN, {}]) assert.strictEqual(mergeAppPrefs(cur, { minTextPx: bad }).minTextPx, 16, `minTextPx ${String(bad)}`);
  for (const bad of ['sometimes', 1, null, {}, '']) assert.strictEqual(mergeAppPrefs(cur, { reduceMotion: bad }).reduceMotion, 'on', `reduceMotion ${String(bad)}`);
});
t('every offered text size is accepted, and only those', () => {
  assert.deepStrictEqual([...MIN_TEXT_SIZES], A.MIN_TEXT_SIZES);
  for (const s of MIN_TEXT_SIZES) assert.strictEqual(mergeAppPrefs({}, { minTextPx: s }).minTextPx, s);
});
t('older settings: Reduce motion was a switch', () => {
  assert.strictEqual(readAppPrefs({ reduceMotion: true }).reduceMotion, 'on');
  assert.strictEqual(readAppPrefs({ reduceMotion: false }).reduceMotion, 'system');
  assert.strictEqual(readAppPrefs({}).reduceMotion, 'system');
  assert.strictEqual(readAppPrefs({ reduceMotion: 'nonsense' }).reduceMotion, 'system');
  assert.strictEqual(mergeAppPrefs({ reduceMotion: true }, {}).reduceMotion, 'on');
  assert.strictEqual(mergeAppPrefs({}, { reduceMotion: true }).reduceMotion, 'on');
  assert.strictEqual(readAppPrefs(null).zoom, 100);
});
t('reset puts every setting back, the new ones included', () => {
  // Everything moved off its default, through the same door the app uses.
  const changed = mergeAppPrefs({}, {
    accent: '#8B5CFF', zoom: 130, compactSidebar: true, reduceMotion: 'on', largeTargets: true, minTextPx: 18, highContrast: true,
    startHidden: true, openDashboardAtStart: true, closeAction: 'quit', startPage: 'pet', startMode: 'dashboard', lastDashboard: true,
    rotateSec: 60, idleDimMin: 9, idleDimLevel: 50, nightDim: true, nightFrom: '21:00', nightTo: '06:00', nightLevel: 70,
    pixelShift: true, hideCursor: true, shadeGear: true, tapSound: true, tapVolume: 80, tapDetails: false, holdArrange: false,
    panelOrientation: 'portrait', bgMotion: 'off', language: 'ro', fileManager: 'a.desktop', terminal: 'b.desktop', muteIndicator: 'full',
    pageRulesPauseUntil: 99, pageRulesOn: true, pageRulesBack: false, pageRules: [{ app: 'steam', page: 'games', on: true }],
  });
  const untouched = Object.keys(APP_PREFS_DEFAULTS).filter((k) => JSON.stringify(changed[k]) === JSON.stringify(APP_PREFS_DEFAULTS[k]));
  assert.deepStrictEqual(untouched, [], 'this test must move every setting; add the new one above');
  const back = mergeAppPrefs(changed, resetPatch());
  // startMode has no "never chosen" value to go back to: reset means "as I left it".
  assert.deepStrictEqual(back, { ...APP_PREFS_DEFAULTS, startMode: 'last' });
});

// ------------------------------------------------------- what a window does
t('motion follows the system unless told otherwise', () => {
  assert.strictEqual(A.resolve({ reduceMotion: 'system' }, true).reduceMotion, true);
  assert.strictEqual(A.resolve({ reduceMotion: 'system' }, false).reduceMotion, false);
  assert.strictEqual(A.resolve({ reduceMotion: 'on' }, false).reduceMotion, true);
  assert.strictEqual(A.resolve({ reduceMotion: 'off' }, true).reduceMotion, false);
  assert.strictEqual(A.resolve({}, true).reduceMotion, true);
  assert.strictEqual(A.resolve({ reduceMotion: true }, false).reduceMotion, true);    // an older file
  assert.strictEqual(A.resolve(null, false).minTextPx, 0);
  assert.strictEqual(A.resolve({ minTextPx: 13 }, false).minTextPx, 0);
});

// A document with just enough to take classes and style sheets.
function fakeWindow(sheets, systemReduce) {
  const cls = () => { const s = new Set(); return { toggle: (c, on) => { if (on) s.add(c); else s.delete(c); }, contains: (c) => s.has(c), list: s }; };
  const vars = new Map();
  const html = { classList: cls(), style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: (k) => vars.get(k) || '', removeProperty: (k) => vars.delete(k) } };
  const document = { documentElement: html, body: { classList: cls() }, styleSheets: sheets || [], querySelectorAll: () => [] };
  return { document, matchMedia: () => ({ matches: !!systemReduce, addEventListener() {} }), vars };
}
function rule(selectorText, decls) {
  const m = new Map(Object.entries(decls));
  return { selectorText, style: { getPropertyValue: (k) => m.get(k) || '', getPropertyPriority: () => '', setProperty: (k, v) => m.set(k, v) }, get: (k) => m.get(k) };
}
function applyIn(win, prefs, opts) {
  // a11y.js reads its window when it is loaded: load a copy bound to this one.
  const src = read('a11y.js');
  const mod = { exports: {} };
  new Function('window', 'module', 'globalThis', src)(win, mod, win);   // eslint-disable-line no-new-func
  const api = mod.exports;
  api.apply(prefs, opts);
  return api;
}
t('the state is on the root element, under the names the style sheets use', () => {
  const win = fakeWindow([], false);
  applyIn(win, { reduceMotion: 'on', largeTargets: true, highContrast: true, minTextPx: 16 }, { textFloor: true });
  const html = win.document.documentElement;
  for (const c of ['reduce-motion', 'a11y-large-targets', 'a11y-high-contrast', 'a11y-min-text']) assert.ok(html.classList.contains(c), c);
  assert.ok(win.document.body.classList.contains('reduce-motion'), 'body.reduce-motion (the older name) is kept');
  assert.strictEqual(win.vars.get('--a11y-min-text'), '16px');
  const css = read('a11y.css');
  for (const c of ['.reduce-motion', '.a11y-large-targets', '.a11y-high-contrast']) assert.ok(css.includes(c), `a11y.css has no rule for ${c}`);
});
t('off means off: no class, no variable', () => {
  const win = fakeWindow([], true);
  const api = applyIn(win, { reduceMotion: 'off', minTextPx: 0 }, { textFloor: true });
  assert.deepStrictEqual([...win.document.documentElement.classList.list], []);
  assert.strictEqual(win.vars.size, 0);
  assert.strictEqual(api.reducedMotion(), false);
});
t('"follow the system" reduces motion when the desktop asks', () => {
  const win = fakeWindow([], true);
  const api = applyIn(win, { reduceMotion: 'system' });
  assert.ok(win.document.documentElement.classList.contains('reduce-motion'));
  assert.strictEqual(api.reducedMotion(), true);
});
t('the control window takes no text floor (it has Interface size)', () => {
  const sheet = { href: 'file:///x/styles.css', cssRules: [rule('.a', { 'font-size': '11px' })] };
  const win = fakeWindow([sheet], false);
  applyIn(win, { minTextPx: 16 });
  assert.strictEqual(sheet.cssRules[0].get('font-size'), '11px');
  assert.ok(!win.document.documentElement.classList.contains('a11y-min-text'));
});

// ------------------------------------------------------ minimum text size
t('a font size is rewritten to hold the floor', () => {
  assert.strictEqual(A.flooredSize('11px'), 'max(var(--a11y-min-text), 11px)');
  assert.strictEqual(A.flooredSize('clamp(10px, min(6cqh, 3cqw), 14px)'), 'max(var(--a11y-min-text), clamp(10px, min(6cqh, 3cqw), 14px))');
  assert.strictEqual(A.flooredSize('.62em'), 'max(var(--a11y-min-text), .62em)');
  assert.strictEqual(A.flooredSize('var(--m)'), 'max(var(--a11y-min-text), var(--m))');
  assert.strictEqual(A.flooredSize('x-small'), 'max(var(--a11y-min-text), 10px)');
});
t('sizes that must stay as they are', () => {
  for (const v of ['inherit', 'unset', 'smaller', '0', '0px', '0em', '', null, undefined, 'max(var(--a11y-min-text), 11px)']) assert.strictEqual(A.flooredSize(v), null, String(v));
});
t('the style sheets are rewritten once, and put back when the floor goes', () => {
  const tile = rule('.w-cpu .sub', { 'font-size': 'clamp(9px, 3cqh, 13px)' });
  const nested = rule('.w-x .y', { 'font-size': '.7em' });
  const svgText = rule('.ring svg text', { 'font-size': '8px' });
  const noSize = rule('.w-x', { color: 'red' });
  const icons = rule('.fa-xs', { 'font-size': '.75em' });
  const sheets = [
    { href: 'file:///x/dashboard.css', cssRules: [tile, noSize, svgText, { cssRules: [nested], conditionText: '(min-width: 1px)' }] },
    { href: 'file:///x/node_modules/@fortawesome/fontawesome-free/css/all.min.css', cssRules: [icons] },
    { href: 'https://elsewhere/x.css', get cssRules() { throw new Error('SecurityError'); } },
  ];
  const win = fakeWindow(sheets, false);
  const api = applyIn(win, { minTextPx: 14 }, { textFloor: true });
  assert.strictEqual(tile.get('font-size'), 'max(var(--a11y-min-text), clamp(9px, 3cqh, 13px))');
  assert.strictEqual(nested.get('font-size'), 'max(var(--a11y-min-text), .7em)', 'rules inside @media / @container');
  assert.strictEqual(svgText.get('font-size'), '8px', 'text in a drawing is in the drawing\'s units');
  assert.strictEqual(icons.get('font-size'), '.75em', 'the icon font is left alone');
  assert.strictEqual(win.vars.get('--a11y-min-text'), '14px');
  // Another size: only the variable moves.
  api.apply({ minTextPx: 18 });
  assert.strictEqual(win.vars.get('--a11y-min-text'), '18px');
  assert.strictEqual(tile.get('font-size'), 'max(var(--a11y-min-text), clamp(9px, 3cqh, 13px))', 'not wrapped twice');
  api.apply({ minTextPx: 0 });
  assert.strictEqual(tile.get('font-size'), 'clamp(9px, 3cqh, 13px)');
  assert.strictEqual(nested.get('font-size'), '.7em');
  assert.ok(!win.document.documentElement.classList.contains('a11y-min-text'));
});
t('every font-size in the panel\'s style sheets can take the floor', () => {
  // The values as written; anything flooredSize() cannot wrap would escape it.
  const files = fs.readdirSync(R).filter((f) => /^(dashboard|widgets-.*|backgrounds)\.css$/.test(f));
  let seen = 0;
  const odd = [];
  for (const f of files) {
    for (const m of read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/font-size\s*:\s*([^;}]+)/g)) {
      seen++;
      const v = m[1].replace(/!important/, '').trim();
      const out = A.flooredSize(v);
      if (!out && !/^(inherit|0)$/.test(v)) odd.push(`${f}: ${v}`);
    }
  }
  assert.ok(seen > 1000, `only ${seen} font sizes found`);
  assert.deepStrictEqual(odd, []);
});

// ------------------------------------------------------------- contrast
const hex = (h) => {
  let v = h.trim();
  if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  assert.ok(m, `not a colour: ${h}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// color-mix(in srgb, a p%, b)
const mix = (a, p, b) => a.map((v, i) => v * p / 100 + b[i] * (1 - p / 100));
const themeBlocks = (css, re) => { const out = {}; for (const m of css.matchAll(re)) { const vars = {}; for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) vars[d[1]] = d[2].trim(); out[m[1]] = vars; } return out; };
const a11yCss = read('a11y.css').replace(/\/\*[\s\S]*?\*\//g, '');
// The percentages as written in a11y.css: --name: color-mix(in srgb, var(--from) N%, var(--to))
function mixesOf(block) {
  const out = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*color-mix\(in srgb,\s*var\((--[\w-]+)\)\s*([\d.]+)%,\s*var\((--[\w-]+)\)\)/g)) out[m[1]] = { from: m[2], pct: Number(m[3]), to: m[4] };
  return out;
}

const report = [];
t('control window: high contrast lifts every grey text tier past 7:1 on every surface', () => {
  const themes = themeBlocks(read('styles.css'), /\[data-theme="([\w-]+)"\]\s*\{([^}]*)\}/g);
  assert.deepStrictEqual(Object.keys(themes).sort(), ['fedora-dark', 'fedora-light', 'nixos-dark', 'nixos-light', 'ubuntu-dark', 'ubuntu-light']);
  const block = /\.a11y-high-contrast body\[data-theme\]\s*\{([^}]*)\}/.exec(a11yCss);
  assert.ok(block, 'the control window\'s high-contrast block is missing');
  const mixes = mixesOf(block[1]);
  for (const k of ['--text2', '--text3', '--text4', '--text5', '--border', '--border2', '--line']) assert.ok(mixes[k], `${k} is not set in high contrast`);
  let before = 99, after = 99, borderBefore = 99, borderAfter = 99;
  for (const [name, v] of Object.entries(themes)) {
    const surfaces = ['--bg', '--sidebar', '--card', '--sunken', '--sel'].map((s) => hex(v[s]));
    for (const tier of ['--text2', '--text3', '--text4', '--text5']) {
      const m = mixes[tier];
      const hc = mix(hex(v[m.from]), m.pct, hex(v[m.to]));
      for (const s of surfaces) {
        before = Math.min(before, contrast(hex(v[tier]), s));
        const r = contrast(hc, s);
        after = Math.min(after, r);
        assert.ok(r >= 7, `${name} ${tier}: ${r.toFixed(2)}:1`);
      }
    }
    // Borders against what they outline: the page and the cards.
    for (const b of ['--border', '--border2', '--line']) {
      const m = mixes[b];
      const hc = mix(hex(v[m.from]), m.pct, hex(v[m.to]));
      for (const s of [hex(v['--bg']), hex(v['--card'])]) {
        borderBefore = Math.min(borderBefore, contrast(hex(v[b]), s));
        const r = contrast(hc, s);
        borderAfter = Math.min(borderAfter, r);
        assert.ok(r >= 3, `${name} ${b}: ${r.toFixed(2)}:1`);
      }
    }
  }
  assert.ok(before < 4.5, 'the plain themes were expected to have a tier under 4.5 (else this mode does nothing)');
  report.push(`control window, 6 themes, worst case: grey text ${before.toFixed(2)} -> ${after.toFixed(2)}, borders ${borderBefore.toFixed(2)} -> ${borderAfter.toFixed(2)}`);
});

t('panel: high contrast gives secondary text at least 4.5:1 on every skin', () => {
  const skins = themeBlocks(read('dashboard.css'), /:root\[data-theme="([\w-]+)"\]\s*\{([^}]*)\}/g);
  assert.ok(Object.keys(skins).length >= 9, `found ${Object.keys(skins).length} skins`);
  const block = /:root\.a11y-high-contrast\[data-theme\], :root\.a11y-high-contrast\[data-theme\] #board \.card\s*\{([^}]*)\}/.exec(a11yCss);
  assert.ok(block, 'the panel\'s high-contrast block is missing');
  const mixes = mixesOf(block[1]);
  // The ink rule as written: white under this luminance, else black.
  const cut = /\(([\d.]+) - y\) \* 1000/.exec(block[1]);
  assert.ok(cut, 'the ink is not picked by luminance');
  const ink = (surface) => (lum(surface) < Number(cut[1]) ? [255, 255, 255] : [0, 0, 0]);
  assert.ok(/--text:\s*var\(--a11y-ink\)\s*!important/.test(block[1]), '--text must be the ink');
  let before = 99, after = 99, lineBefore = 99, lineAfter = 99, inkMin = 99;
  for (const [name, v] of Object.entries(skins)) {
    for (const sv of ['--bg', '--card']) {
      const s = hex(v[sv]);
      const i = ink(s);
      inkMin = Math.min(inkMin, contrast(i, s));
      for (const tier of ['--text2', '--kicker']) {
        before = Math.min(before, contrast(hex(v[tier]), s));
        const m = mixes[tier];
        assert.deepStrictEqual([m.from, m.to], ['--a11y-ink', '--a11y-surface']);
        const r = contrast(mix(i, m.pct, s), s);
        after = Math.min(after, r);
        assert.ok(r >= 4.5, `${name} ${tier} on ${sv}: ${r.toFixed(2)}:1`);
      }
      for (const b of ['--line', '--btn-line']) {
        lineBefore = Math.min(lineBefore, contrast(hex(v[b]), s));
        const m = mixes[b];
        const r = contrast(mix(i, m.pct, s), s);
        lineAfter = Math.min(lineAfter, r);
        assert.ok(r >= 3, `${name} ${b} on ${sv}: ${r.toFixed(2)}:1`);
      }
    }
  }
  report.push(`panel, ${Object.keys(skins).length} skins, worst case: secondary text ${before.toFixed(2)} -> ${after.toFixed(2)}, lines ${lineBefore.toFixed(2)} -> ${lineAfter.toFixed(2)}, main text at least ${inkMin.toFixed(2)}`);
});

t('panel: on any surface at all the ink is the stronger of white and black', () => {
  const block = /:root\.a11y-high-contrast\[data-theme\], :root\.a11y-high-contrast\[data-theme\] #board \.card\s*\{([^}]*)\}/.exec(a11yCss);
  const cut = Number(/\(([\d.]+) - y\) \* 1000/.exec(block[1])[1]);
  let worst = 99, seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 4000; i++) {
    const s = [rnd() * 255, rnd() * 255, rnd() * 255];
    const chosen = lum(s) < cut ? [255, 255, 255] : [0, 0, 0];
    const r = contrast(chosen, s);
    assert.ok(r >= Math.max(contrast([255, 255, 255], s), contrast([0, 0, 0], s)) - 0.02, `surface ${s.map(Math.round)}: ${r.toFixed(2)}`);
    worst = Math.min(worst, r);
  }
  assert.ok(worst >= 4.5, `worst ${worst.toFixed(2)}`);
  report.push(`panel, 4000 random surfaces (your own skin colours): main text at least ${worst.toFixed(2)}`);
});

t('the focus ring shows on any colour', () => {
  const ring = /:focus-visible\s*\{([^}]*)\}/.exec(a11yCss);
  assert.ok(ring, 'no :focus-visible rule');
  assert.ok(/outline:\s*2px solid var\(--a11y-ring\)\s*!important/.test(ring[1]), 'the outline must win over inline outline:none');
  assert.ok(/box-shadow:[^;]*var\(--a11y-ring-halo\)\s*!important/.test(ring[1]));
  const vars = /:root\s*\{\s*--a11y-ring:\s*(#[0-9a-f]{6});\s*--a11y-ring-halo:\s*(#[0-9a-f]{6});/i.exec(a11yCss);
  assert.ok(vars);
  const [light, dark] = [hex(vars[1]), hex(vars[2])];
  let worst = 99, seed = 3;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 4000; i++) {
    const bg = [rnd() * 255, rnd() * 255, rnd() * 255];
    worst = Math.min(worst, Math.max(contrast(light, bg), contrast(dark, bg)));
  }
  assert.ok(worst >= 4.5, `worst ${worst.toFixed(2)}`);
  report.push(`focus ring, 4000 random backgrounds: the better of its two tones is at least ${worst.toFixed(2)}`);
  // Both windows load the style sheet and the script.
  for (const page of ['index.html', 'dashboard.html']) {
    const html = read(page);
    assert.ok(html.includes('href="a11y.css"'), `${page} does not load a11y.css`);
    assert.ok(html.includes('src="a11y.js"'), `${page} does not load a11y.js`);
    assert.ok(html.lastIndexOf('rel="stylesheet"') === html.indexOf('rel="stylesheet" href="a11y.css"') || /a11y\.css">\s*<\/head>/.test(html), `${page}: a11y.css must be the last style sheet in <head>`);
  }
});

t('control window: the accent reads as text and under text in high contrast', () => {
  const themes = themeBlocks(read('styles.css'), /\[data-theme="([\w-]+)"\]\s*\{([^}]*)\}/g);
  const m = /--a11y-accent:\s*color-mix\(in srgb, var\(--accent\) ([\d.]+)%, var\(--text\)\)/.exec(a11yCss);
  assert.ok(m, 'the accent is not adjusted in high contrast');
  assert.ok(/\.a11y-high-contrast body\[data-theme\] > \* \{[^}]*--accent: var\(--a11y-accent\);[^}]*--on-accent: color\(from var\(--a11y-accent\) xyz-d65/.test(a11yCss), 'the adjusted accent is not put to use');
  let asTextBefore = 99, asText = 99, onItBefore = 99, onIt = 99;
  for (const [name, v] of Object.entries(themes)) {
    const before = hex(v['--accent']);
    const accent = mix(before, Number(m[1]), hex(v['--text']));
    const ink = lum(accent) < 0.179 ? [255, 255, 255] : [0, 0, 0];
    onItBefore = Math.min(onItBefore, contrast(hex(v['--on-accent']), before));
    onIt = Math.min(onIt, contrast(ink, accent));
    for (const sv of ['--bg', '--sidebar', '--card', '--sunken', '--sel']) {
      asTextBefore = Math.min(asTextBefore, contrast(before, hex(v[sv])));
      const r = contrast(accent, hex(v[sv]));
      asText = Math.min(asText, r);
      assert.ok(r >= 4.5, `${name} accent on ${sv}: ${r.toFixed(2)}:1`);
    }
  }
  assert.ok(onIt >= 4.5, `text on the accent: ${onIt.toFixed(2)}:1`);
  report.push(`control window accent, worst case: as text ${asTextBefore.toFixed(2)} -> ${asText.toFixed(2)}, text on it ${onItBefore.toFixed(2)} -> ${onIt.toFixed(2)}`);
});

// ---------------------------------------------------- large touch targets
t('control window: every kind of control has a 48 px rule', () => {
  const rules = a11yCss.split('}').filter((r) => r.includes('.a11y-large-targets body')).join('}');
  for (const c of ['.btn', '.btn-small', '.chip', '.seg-btn', '.nav-item', '.more-item', '.icon-btn', '.more-btn', '.set-swatch', '.win-buttons button',
    '.toggle::after', 'input[type="range"]', 'select', 'input[type="text"]', '.link-btn', '.profile-pill', '.pv-status']) assert.ok(rules.includes(c), `no large-target rule for ${c}`);
  assert.ok(!/min-(height|width):\s*(?!48px)\d+px/.test(rules), 'a large-target minimum that is not 48 px');
});

// A tile with buttons at given places (left, top, width, height), for targetFor().
function tile(boxes) {
  const card = { nodeName: 'CARD' };
  const inside = (r, o) => r !== o && r[0] >= o[0] && r[1] >= o[1] && r[0] + r[2] <= o[0] + o[2] && r[1] + r[3] <= o[1] + o[3];
  const mk = (b, i) => ({ name: `b${i}`, disabled: !!b[4], getBoundingClientRect: () => ({ left: b[0], top: b[1], width: b[2], height: b[3] }), closest: () => null,
    // Buttons drawn inside this one are its descendants.
    querySelectorAll: () => buttons.filter((k, j) => inside(boxes[j], b)) });
  const buttons = boxes.map(mk);
  card.querySelectorAll = () => buttons;
  // What a tap lands on: a button when inside one, else the tile's background.
  const background = { closest: (sel) => (sel === '.card' ? card : null) };
  const hitAt = (x, y) => {
    // The innermost (smallest) button under the point, as elementFromPoint gives.
    const b = buttons.filter((k) => { const r = k.getBoundingClientRect(); return x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height; })
      .sort((p, q) => p.getBoundingClientRect().width - q.getBoundingClientRect().width)[0];
    return b ? { closest: (sel) => (sel === A.PRESSABLE ? b : null), button: b } : background;
  };
  const doc = { getElementById: () => ({ offsetWidth: 2560, offsetHeight: 720, getBoundingClientRect: () => ({ width: 2560, height: 720 }) }) };
  return { doc, buttons, at: (x, y) => { const hit = hitAt(x, y); const to = A.targetFor(doc, hit, x, y); return to === hit ? hit.button : to; } };
}
t('panel: a tap beside a small button counts as a tap on it', () => {
  // A 28 px star at 100,100.
  const tl = tile([[100, 100, 28, 28]]);
  assert.strictEqual(tl.at(114, 114), tl.buttons[0], 'a direct hit');
  assert.strictEqual(tl.at(92, 114), tl.buttons[0], '8 px to the left: inside its 48 px box');
  assert.strictEqual(tl.at(114, 137), tl.buttons[0], '9 px below');
  assert.strictEqual(tl.at(89, 114), null, '11 px to the left: outside');
  assert.strictEqual(tl.at(114, 139), null, '11 px below: outside');
  // The box that answers is 48 x 48.
  let w = 0, hgt = 0;
  for (let x = 60; x < 170; x++) if (tl.at(x, 114)) w++;
  for (let y = 60; y < 170; y++) if (tl.at(114, y)) hgt++;
  assert.ok(w >= 48 && w <= 49 && hgt >= 48 && hgt <= 49, `${w} x ${hgt}`);
});
t('panel: a tap that hits a button is never moved, and between two the nearer one wins', () => {
  // Two 30 px rows, 4 px apart.
  const tl = tile([[0, 0, 300, 30], [0, 34, 300, 30]]);
  assert.strictEqual(tl.at(150, 29), tl.buttons[0], 'the last pixel of the first row is still the first row');
  assert.strictEqual(tl.at(150, 35), tl.buttons[1]);
  assert.strictEqual(tl.at(150, 31), tl.buttons[0], 'in the gap, nearer the first');
  assert.strictEqual(tl.at(150, 33), tl.buttons[1], 'in the gap, nearer the second');
  // A button that is big enough gets nothing extra.
  const big = tile([[100, 100, 80, 60]]);
  assert.strictEqual(big.at(95, 130), null);
  // A disabled one takes no taps.
  const off = tile([[100, 100, 28, 28, true]]);
  assert.strictEqual(off.at(92, 114), null);
});
t('panel: a small button inside a row that is itself pressed gets its 48 px too', () => {
  // A 600 x 60 row with a 28 px star at its right end.
  const tl = tile([[0, 0, 600, 60], [560, 16, 28, 28]]);
  assert.strictEqual(tl.at(574, 30), tl.buttons[1], 'the star');
  assert.strictEqual(tl.at(552, 30), tl.buttons[1], '8 px left of the star: the star, not the row');
  assert.strictEqual(tl.at(574, 8), tl.buttons[1], '8 px above the star');
  assert.strictEqual(tl.at(540, 30), tl.buttons[0], '20 px left of the star: the row');
  assert.strictEqual(tl.at(100, 30), tl.buttons[0], 'the rest of the row is the row');
});
t('panel: a tap outside any tile is left alone', () => {
  assert.strictEqual(A.targetFor({ getElementById: () => null }, { closest: () => null }, 5, 5), null);
  assert.strictEqual(A.targetFor({ getElementById: () => null }, null, 5, 5), null);
});

// -------------------------------------------------- warnings without colour
t('warnings carry a mark, a pattern or a shape, in the shared styles', () => {
  const marks = /warnings without colour[\s\S]*$/.exec(read('a11y.css'))[0].replace(/\/\*[\s\S]*?\*\//g, '');
  // The kit's own parts: bar(), ring(), the big number, the status light.
  for (const sel of ['.bar.warn .fill', '.bar.hot .fill', '.ring:has(.value.hot) .ring-value::after', '.w-bignum .n', '.w-multi .cell:is(.hot, .bad) .n::after', '.w-health .light', '.home-dot'])
    assert.ok(marks.includes(sel), `no colour-independent mark for ${sel}`);
  assert.ok(/content: "\\f071"/.test(marks) && /content: "\\f06a"/.test(marks), 'a warning and a critical glyph');
  assert.ok(/repeating-linear-gradient\(135deg/.test(marks) && /repeating-linear-gradient\(90deg/.test(marks), 'two different stripes');
  assert.ok((marks.match(/clip-path: polygon/g) || []).length >= 2, 'two different dot shapes');
  // The marks are not behind a setting.
  assert.ok(!/\.a11y-(high-contrast|large-targets)/.test(marks));
});

t('reduced motion reaches plugins and scripts', () => {
  assert.ok(/\.reduce-motion \*/.test(a11yCss), 'a11y.css');
  const kit = fs.readFileSync(path.join(R, '..', 'plugin-kit', 'edgeline.css'), 'utf8');
  assert.ok(/\.reduce-motion \*/.test(kit), 'the plugin kit');
  const bridge = fs.readFileSync(path.join(R, '..', 'plugin-kit', 'bridge.js'), 'utf8');
  assert.ok(/toggle\('reduce-motion', t\.motion === 'reduce'\)/.test(bridge), 'the bridge puts the class on a plugin page');
  assert.ok(/motion: a\.reduceMotion \? 'reduce' : 'full'/.test(read('plugin-frames.js')), 'the host sends it to plugins');
  assert.ok(/EdgeA11y\.reducedMotion\(\)/.test(read('stage.js')), 'tile easing asks the setting');
});

for (const line of report) console.log(`  ${line}`);
console.log(`a11y: ${n} checks passed`);
