// Keyboard focus survives live updates (audit 4.3).
//
// The control window redraws the open page on every reading from the agent,
// about once a second. Pages that rebuilt themselves with fill() replaced the
// focused button, and focus fell back to <body>. They now redraw with patch(),
// which keeps the elements. This runs the real page code (app.js and the
// page-*.js files) against a fake document, focuses every control of every
// page in turn, pushes live updates through render() and checks the control
// is still the focused one. The same check with patch() swapped for the old
// fill() must fail, or it proves nothing.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const fakeDom = require('./helpers/fake-dom');

const RENDERER = path.join(__dirname, '..', 'renderer');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

// What the main process and the agent answer, enough to draw every card.
const ANSWERS = {
  panelScreenGet: { prefs: { screen: 'auto' }, displays: [{ id: 1, label: 'DP-1', width: 2560, height: 720, edge: true }, { id: 2, label: 'HDMI-1', width: 1920, height: 1080, primary: true }], panel: { isEdge: true, area: 'full', label: 'DP-1', width: 2560, height: 720 } },
  trayHost: { visible: true },
  shortcutGet: { supported: true, enabled: true },
  defaultApps: { fileManagers: [{ id: 'a.desktop', name: 'Files' }], terminals: [{ id: 't.desktop', name: 'Terminal' }], system: { fileManager: 'a.desktop', fileManagerName: 'Files', terminal: 't.desktop', terminalName: 'Terminal' } },
  companionState: { installed: true, enabled: true },
  pageRulesStatus: { held: null, manual: false, events: [] },
  deviceLabelGet: 'Black',
  pluginsList: [
    { id: 'dev.example.one', name: 'One', version: '1.0', enabled: true, permissions: [{ key: 'net', label: 'Use the network', available: true }], grants: { net: true }, props: [], size: { min: [2, 2], max: [8, 4] } },
    { id: 'dev.example.two', name: 'Two', version: '2.1', enabled: false, permissions: [], grants: {}, props: [], size: { min: [2, 2], max: [8, 4] } },
  ],
  clip: { enabled: true, paused: false, items: [{ fav: true }], skipped: 0, where: '~/.local/share', limit: 100, expiryDays: 7, skipSecrets: true, moveUsedToTop: true, denyApps: ['keepassxc'] },
};
const CALLS = {
  'pages.get': { rev: 1, pages: [{ id: 'main', name: 'Main' }], defaults: { inputLock: false } },
  'pointer.fence': { enabled: true, available: true, fenced: true, barriers: 2 },
  'sensors.gpus': { gpus: [{ id: 'g0', name: 'GPU 0', memTotalGiB: 8, source: 'nvml' }, { id: 'g1', name: 'GPU 1', memTotalGiB: 4, source: 'sysfs' }], selected: [] },
  'sensors.interfaces': { interfaces: [{ name: 'eth0', up: true, rxBytes: 1e9, txBytes: 1e8 }, { name: 'docker0', up: true, virtual: true, rxBytes: 1, txBytes: 1 }], selected: '' },
  'activity.get': { days: [] },
  'ddc.monitors': { monitors: [{ key: 'a', edge: true, bus: 6, connector: 'DP-1' }, { key: 'b', model: 'Other', bus: 7, connector: 'HDMI-1', mfg: 'ACME' }], target: '' },
};

function boot({ rebuild = false } = {}) {
  const { document, window, counts } = fakeDom();
  const api = new Proxy({}, {
    get(_t, name) {
      if (name === 'call') return (method) => (method in CALLS ? Promise.resolve(JSON.parse(JSON.stringify(CALLS[method]))) : new Promise(() => {}));
      if (/^on[A-Z]/.test(name)) return () => {};
      if (name === 'pathForFile') return () => '';
      if (name in ANSWERS) return () => Promise.resolve(JSON.parse(JSON.stringify(ANSWERS[name])));
      return () => new Promise(() => {});
    },
  });
  window.edgeline = api;
  window.EdgeWidgets = { pluginFrames: { setList() {} }, hslHex: () => '#e95420', kit: null };
  window.EdgeA11y = require('../renderer/a11y.js');
  // The shell of index.html that app.js writes to.
  const mk = (tag, id, cls) => { const e = document.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; return e; };
  const main = mk('main', 'main');
  for (const p of ['picture', 'touch', 'home', 'dashboard', 'profiles', 'pet', 'settings', 'docs', 'plugins']) main.append(mk('div', `page-${p}`, 'page'));
  document.body.append(mk('div', 'tbStatus'), mk('span', 'tbStatusText'), mk('div', 'profilePill'), mk('div', 'footDetect'), mk('div', 'footRepo'), mk('div', 'footIssue'), main);
  vm.createContext(window);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), window, { filename: f });
  for (const f of ['app.js', 'more-menu.js', 'pages.js', 'ui-kit.js', 'page-picture.js', 'auto-brightness.js', 'page-touch.js',
    'settings-sources.js', 'settings-clipboard.js', 'settings-pagerules.js', 'settings-pageversions.js', 'page-settings.js', 'page-docs.js', 'page-plugins.js', 'rules-modal.js']) run(f);
  // The behaviour before the fix: every redraw replaces the page's elements.
  if (rebuild) vm.runInContext('patch = function (node, ...children) { return fill(node, ...children); };', window);
  const ev = (code) => vm.runInContext(code, window);
  ev(`
    state.connected = true;
    state.app = { version: '0.8.0', edgePresent: true, distro: 'ubuntu', prefersDark: true, panel: { isEdge: true, area: 'full', label: 'DP-1' } };
    state.appPrefs = { accent: '', zoom: 100, nightDim: true, idleDimMin: 5, tapSound: true, pageRulesOn: true, pageRules: [{ app: 'steam', page: 'main', on: true }], reduceMotion: 'system', minTextPx: 0, startPage: 'home', closeAction: 'tray', bgMotion: 'battery', muteIndicator: 'pill', panelOrientation: 'auto', language: 'en' };
    state.system = { version: '0.8.0', sessionType: 'x11', i2cBus: 6, ddcutilPath: '/usr/bin/ddcutil', updatesEnabled: true, configPath: '/c', profilesPath: '/p' };
    state.ddc = { ready: true, log: ['get 10 ok'], monitor: { edge: true, bus: 6, key: 'a' },
      values: { 10: { value: 40, max: 100 }, 12: { value: 50, max: 100 }, 87: { value: 2, max: 4 }, 14: { value: 11, max: 11 }, 16: { value: 200, max: 255 }, 18: { value: 200, max: 255 }, '1a': { value: 200, max: 255 }, 60: { value: 15, max: 18 }, d6: { value: 1, max: 5 } },
      features: [{ code: 0x10 }, { code: 0x12 }, { code: 0x87 }, { code: 0x14, values: [{ code: 5, label: '6500 K' }, { code: 11, label: 'User 1' }] }, { code: 0x60, values: [{ code: 15, label: 'DisplayPort-1' }, { code: 17, label: 'HDMI-1' }, { code: 3, label: 'DVI-1' }] }, { code: 0xd6 }, { code: 0x04 }] };
    state.screen = { available: true, brightness: 60 };
    state.touch = { mode: 'main-cursor', displayMode: 'desktop', owner: 'desktop', gnomeMapping: true, evdev: { available: true, node: '/dev/input/event7', name: 'wch.cn TouchScreen' } };
    state.touchConfig = { gestures: { enabled: true, bindings: { 'swipe-left': 'page-next' } }, lockZone: { enabled: true, side: 'right', fraction: 0.4 }, availableActions: { none: 'do nothing', 'page-next': 'next page' } };
    state.color = { available: true, defaultProfile: '/x/edge.icc' };
    state.rules = { enabled: true, rules: [{ app: 'gimp', profile: 'Photo' }], focused: { valid: true, wmClassFull: 'gimp.Gimp' } };
    state.sensors = { cpuPercent: 10, netInterface: 'eth0' };
  `);
  return { document, window, counts, ev };
}
const settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));

// A live update, as wireAgent() delivers it: new readings, then render().
function liveUpdate(app, i) {
  app.ev(`
    state.sensors = { cpuPercent: ${10 + i}, netInterface: 'eth0', tick: ${i} };
    state.ddc.log = [...state.ddc.log, 'get 10 ok ${i}'].slice(-40);
    touchUi.points.set(1, { id: 1, nx: ${(0.1 + i * 0.01).toFixed(3)}, ny: 0.5 });
    // The plugin list came back from the main process; the docs are drawn again.
    pvBump(); docsUi.drawn = null;
    emit(); render();
  `);
}

async function open(app, tab) {
  app.ev(`setTab(${JSON.stringify(tab)})`);
  for (let i = 0; i < 4; i++) { await settle(); app.ev('render()'); }
  return app.document.getElementById(`page-${tab}`);
}
const controls = (host) => host.querySelectorAll('button, input, select, a').filter((c) => !c.disabled && c.isConnected);
const name = (c) => `${c.tagName.toLowerCase()}${c.className ? `.${c.className.split(' ')[0]}` : ''} "${(c.textContent || c.getAttribute('aria-label') || c.getAttribute('title') || '').trim().slice(0, 28)}"`;

// Focus each control of a page, push updates, count the ones that lost focus.
async function lostFocus(app, tab) {
  const host = await open(app, tab);
  const list = controls(host);
  const lost = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c.isConnected) { lost.push(`${name(c)} (gone before its turn)`); continue; }
    c.focus();
    // The docs page draws once per search; a form field holds the page still.
    for (let k = 0; k < 3; k++) liveUpdate(app, i * 3 + k);
    if (app.document.activeElement !== c || !c.isConnected) lost.push(name(c));
    c.blur();
  }
  return { total: list.length, lost };
}

(async () => {
  const PAGES = ['settings', 'picture', 'touch', 'plugins', 'docs'];

  // ---- every page keeps focus on whatever has it
  for (const tab of PAGES) {
    const app = boot();
    const r = await lostFocus(app, tab);
    t(`${tab}: there is something to focus`, () => assert.ok(r.total >= 5, `only ${r.total} controls drawn`));
    t(`${tab}: no control loses focus to a live update`, () => assert.deepStrictEqual(r.lost, [], `${r.lost.length} of ${r.total} lost focus: ${r.lost.slice(0, 6).join(', ')}`));
    console.log(`  ${tab}: ${r.total} controls kept focus through 3 live updates each`);
  }

  // ---- the same check catches the old behaviour (fill() on every update)
  for (const tab of ['settings', 'picture', 'touch']) {
    const app = boot({ rebuild: true });
    const r = await lostFocus(app, tab);
    const buttons = r.lost.filter((x) => x.startsWith('button')).length;
    t(`${tab}: rebuilding the page loses focus (what the audit saw)`, () => assert.ok(buttons >= 3, `expected buttons to lose focus with fill(), ${buttons} did`));
  }

  // ---- the caret, the typed text and the element itself stay
  {
    const app = boot();
    const host = await open(app, 'picture');
    const box = host.querySelectorAll('input').find((i) => i.getAttribute('type') === 'text');
    box.focus(); box.value = 'Whi'; box.setSelectionRange(2, 2);
    // A field with focus holds its page still (holdingFormControl); a redraw
    // forced past that must still leave what was typed alone.
    app.ev("PAGES.picture(document.getElementById('page-picture'))");
    t('typed text is kept', () => assert.strictEqual(box.value, 'Whi'));
    t('the caret is kept', () => assert.strictEqual(box.selectionStart, 2));
    t('the field is the same element', () => assert.ok(box.isConnected && app.document.activeElement === box));
    box.blur();
    const slider = host.querySelectorAll('input').find((i) => i.getAttribute('type') === 'range' && i.getAttribute('aria-label') === 'Backlight');
    const label = slider.nextElementSibling;
    liveUpdate(app, 1); liveUpdate(app, 2);
    t('a slider is not replaced under the finger', () => assert.ok(slider.isConnected));
    // Its handler was built by a later redraw, around a label that was never
    // shown: it must still write to the label on screen.
    slider.value = '77';
    slider.dispatchEvent({ type: 'input' });
    t('a slider still updates the value beside it after redraws', () => assert.strictEqual(label.textContent, '77'));
  }

  // ---- a redraw with nothing new writes nothing to the document
  {
    const app = boot();
    await open(app, 'settings');
    app.ev('render()');
    const host = app.document.getElementById('page-settings');
    const all = () => { const out = []; host.walk((x) => out.push(x)); return out; };
    const nodesBefore = all();
    const inPage = { ...app.counts };
    app.ev("PAGES.settings(document.getElementById('page-settings')); PAGES.settings(document.getElementById('page-settings'));");
    const dp = Object.fromEntries(Object.keys(inPage).map((k) => [k, app.counts[k] - inPage[k]]));
    t('an unchanged Settings page is not touched', () => assert.deepStrictEqual({ writes: dp.liveWrites, text: dp.textWrites, removes: dp.removes }, { writes: 0, text: 0, removes: 0 }, JSON.stringify(dp)));
    t('every node of the page is the one that was there', () => {
      const now = all();
      assert.strictEqual(now.length, nodesBefore.length);
      assert.ok(now.every((x, i) => x === nodesBefore[i]));
    });
    assert.ok(host.childNodes.length > 0);
  }

  // ---- a live update costs less DOM work than the rebuild it replaces
  {
    const work = async (rebuild) => {
      const app = boot({ rebuild });
      await open(app, 'settings');
      const before = { ...app.counts };
      for (let i = 0; i < 10; i++) liveUpdate(app, i);
      return Object.fromEntries(Object.keys(before).map((k) => [k, Math.round((app.counts[k] - before[k]) / 10)]));
    };
    const [was, now] = [await work(true), await work(false)];
    console.log(`  Settings, per live update: a rebuild replaces ${was.liveNodes} nodes of the page in ${was.liveWrites} writes; patch touches ${now.liveNodes} in ${now.liveWrites}`);
    t('a live update changes far less of the document than a rebuild', () => assert.ok(now.liveNodes * 20 < was.liveNodes, `${now.liveNodes} against ${was.liveNodes}`));
  }

  // ---- with a translation showing, patch compares what a node stands for
  {
    const app = boot();
    const { document } = app;
    const host = document.createElement('div');
    document.body.append(host);
    app.window.__host = host;
    const draw = (label) => app.ev(`patch(__host, el('button', { title: 'Close', 'aria-label': 'Close' }, ${JSON.stringify(label)}))`);
    draw('Save');
    const btn = host.firstChild;
    const text = btn.firstChild;
    // What i18n.js does to a node it translates.
    text.__en = 'Save'; text.data = 'Salvează'; text.__done = 'Salvează';
    btn.__en_title = 'Close'; btn.setAttribute('title', 'Închide'); btn.__done_title = 'Închide';
    const before = { ...app.counts };
    draw('Save');
    t('a translated text node is left alone', () => assert.strictEqual(text.data, 'Salvează'));
    t('a translated attribute is left alone', () => assert.strictEqual(btn.getAttribute('title'), 'Închide'));
    t('no write at all for an unchanged, translated element', () => assert.strictEqual(app.counts.textWrites - before.textWrites, 0));
    draw('Save all');
    t('new English replaces the translation (i18n.js translates it again)', () => assert.strictEqual(text.data, 'Save all'));
    t('the element is still the same one', () => assert.strictEqual(host.firstChild, btn));
  }

  // ---- styles go through the style object (a style attribute is refused by the CSP)
  {
    const app = boot();
    const host = app.document.createElement('div');
    app.document.body.append(host);
    app.window.__host = host;
    app.ev("patch(__host, el('div', { style: 'opacity:1' }, 'a'))");
    const box = host.firstChild;
    t('a changed style is applied without setAttribute', () => assert.doesNotThrow(() => app.ev("patch(__host, el('div', { style: 'opacity:.45' }, 'a'))")));
    t('and it took effect', () => assert.strictEqual(box.style.getPropertyValue('opacity'), '.45'));
    t('live() finds the element that stayed', () => {
      app.ev("__b = el('div', { style: 'opacity:1' }, 'a'); patch(__host, __b);");
      assert.strictEqual(app.ev('live(__b)'), box);
      assert.strictEqual(app.ev('live(__host)'), host);
    });
  }

  // ---- keyed rows: a row that appears above must not turn rows into their neighbours
  {
    const app = boot();
    const host = await open(app, 'settings');
    const tap = host.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Tap sound');
    t('the Tap sound switch is named for a screen reader', () => assert.ok(tap, 'no switch with aria-label "Tap sound"'));
    tap.focus();
    app.ev('state.appPrefs = { ...state.appPrefs, nightDim: false, idleDimMin: 0 }; render();');
    t('rows leaving above keep the focused switch', () => assert.ok(tap.isConnected && app.document.activeElement === tap));
    app.ev('state.appPrefs = { ...state.appPrefs, nightDim: true, idleDimMin: 9 }; render();');
    t('rows arriving above keep the focused switch', () => assert.ok(tap.isConnected && app.document.activeElement === tap));
    t('and it is still the Tap sound switch', () => assert.strictEqual(tap.getAttribute('aria-label'), 'Tap sound'));
  }

  console.log(`focus-patch: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
