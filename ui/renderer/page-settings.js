// EdgeLine: the Settings page.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

/** One row of the settings list: label on the left, control on the right. */
// A control gets its row's label as its accessible name when it has none of
// its own: a switch or a slider is otherwise announced as just "switch".
function nameControl(control, label) {
  if (typeof label !== 'string' || !control || control.nodeType !== 1) return;
  const bare = (n) => !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby');
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) || (control.tagName === 'BUTTON' && !control.textContent.trim())) {
    if (bare(control)) control.setAttribute('aria-label', label);
    return;
  }
  if (control.classList.contains('set-chips') || control.classList.contains('set-swatches')) {
    if (bare(control)) { control.setAttribute('role', 'group'); control.setAttribute('aria-label', label); }
    return;
  }
  const inner = [...control.querySelectorAll('input, select, button.toggle')].filter(bare);
  if (inner.length === 1) inner[0].setAttribute('aria-label', label);
}

function settingRow(label, control, opts = {}) {
  nameControl(control, label);
  // Keyed by its label: a row that appears above (Night hours under Night
  // dimming) must not make patch() turn each later row into its neighbour.
  return el('div', { class: 'set-row', 'data-key': opts.key || (typeof label === 'string' ? `row:${label}` : null) },
    el('div', { class: 'set-row-text' },
      el('div', { class: 'set-row-label' }, label),
      opts.note ? el('div', { class: 'set-row-note' }, opts.note) : null),
    el('div', { class: 'set-row-ctl' }, control));
}

const valueText = (text, colour) =>
  el('div', { style: `font-size:13px;color:${colour || 'var(--text3)'};white-space:nowrap` }, text);
const valueMono = (text) =>
  el('div', { class: 'mono', style: 'font-size:12px;color:var(--text3);white-space:nowrap' }, text);

function toggle(on, onclick, opts = {}) {
  return el('button', {
    class: `toggle${on ? ' on' : ''}${opts.lg ? ' lg' : ''}`,
    role: 'switch', 'aria-checked': on ? 'true' : 'false',
    'aria-label': opts.label || null,
    disabled: !!opts.disabled,
    onclick,
  }, el('div', { class: 'knob' }));
}

const shortcutUi = { status: null, error: '', loading: false };

function updatesCard() {
  const u = state.update || { state: 'idle' };
  // Both versions, side by side. The line used to show the agent's version
  // with the interface's as a fallback, which is how a 0.4.2 agent left over
  // from before an upgrade served a 0.6.1 interface for a day without anyone
  // being able to see it. The interface replaces such an agent itself now;
  // this row is where the state is visible if that ever fails.
  const version = state.app.version || '—';
  const agentVersion = state.system.version || (state.connected ? '—' : 'not running');
  const mismatch = !!(state.connected && state.system.version && state.app.version
    && state.system.version !== state.app.version);
  const codename = state.system.codename || '';
  const available = u.state === 'available';
  const checking = u.state === 'checking';

  const badgeText = available ? 'update available' : checking ? 'checking'
    : u.state === 'failed' ? 'check failed' : 'up to date';

  return el('div', { class: 'card set-card' },
    el('div', { class: 'set-card-head', style: 'flex-wrap:wrap' },
      el('i', { class: 'fa-solid fa-cloud-arrow-down' }), el('b', {}, 'Updates'),
      el('div', {
        style: 'font-size:11.5px;padding:2px 9px;border-radius:11px;'
             + (available
                 ? 'background:var(--accent);color:var(--on-accent)'
                 : 'border:1px solid var(--border2);color:var(--text3)'),
      }, badgeText),
      el('div', { style: 'margin-left:auto;font-size:12px;color:var(--text5)' },
        checking ? 'contacting release feed…' : u.error ? u.error : '')),

    el('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap' },
      el('div', { style: 'display:flex;flex-direction:column;gap:5px;min-width:0' },
        el('div', { style: 'font-size:14px' },
          `Xenon-Edge ${version} `,
          codename ? el('span', { style: 'color:var(--text3)' }, `“${codename}”`) : null),
        el('div', { class: 'card-sub' },
          available ? `${u.version} is available` : 'the newest stable release'),
        el('div', { class: 'mono', style: `font-size:12px;color:${mismatch ? '#f99b11' : 'var(--text4)'}` },
          mismatch
            ? `interface ${version} · agent ${agentVersion}: the agent serving the panel is another version; quit Xenon-Edge from the tray and start it again`
            : `interface ${version} · agent ${agentVersion}`)),
      el('div', { style: 'margin-left:auto;display:flex;align-items:center;gap:12px' },
        el('button', {
          class: `btn btn-small${available ? ' btn-accent' : ''}`,
          disabled: !state.connected || checking,
          onclick: () => {
            if (available && u.url) { api.openExternal(u.url); return; }
            state.update = { state: 'checking' };
            render();
            api.call('updates.check', { manual: true }).catch(() => {});
          },
        }, icon('fa-solid fa-arrows-rotate', 'margin-right:7px;font-size:12px'),
           available ? 'Open release' : checking ? 'Checking…' : 'Check for updates'))),

    available && u.version
      ? el('div', { style: 'border-top:1px solid var(--border);padding-top:12px;display:flex;flex-direction:column;gap:7px' },
          el('div', { style: 'font-size:13px;color:var(--text3)' }, `${u.version} — release notes`),
          el('div', { style: 'font-size:12px;color:var(--text5)' },
            'Install it the way you installed this one.'))
      : null,

    el('div', { style: 'border-top:1px solid var(--border);padding-top:12px;display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap' },
      el('div', { style: 'font-size:14px;color:var(--text2);flex:1' }, 'Check automatically on launch'),
      el('div', { style: 'margin-left:auto' },
        toggle(state.system.updatesEnabled !== false, async () => {
          try {
            await api.call('updates.settings', { enabled: !(state.system.updatesEnabled !== false) });
            await refreshAll();
          } catch { /* ignore */ }
        }, { lg: true, disabled: !state.connected, label: 'Check automatically on launch' })),
      el('div', { style: 'font-size:11.5px;color:var(--text5);flex-basis:100%' },
        'One request to github.com a day. Nothing is downloaded or installed.')));
}

// Where the dashboard goes: the Edge, any other monitor (whole, or a 32:9
// strip at its top or bottom) or a normal window. For setups without an
// Edge, and for ones with more screens than one.
const screenUi = { data: null, loading: false };
function loadPanelScreen() {
  if (screenUi.loading) return;
  screenUi.loading = true;
  api.panelScreenGet().then((d) => { screenUi.data = d; screenUi.loading = false; render(); }).catch(() => { screenUi.loading = false; });
}
function setPanelScreen(patch) {
  api.panelScreenSet(patch).then((panel) => { if (panel) state.app.panel = panel; screenUi.data = null; loadPanelScreen(); }).catch(() => {});
}
function panelScreenCard() {
  if (!screenUi.data) { loadPanelScreen(); return el('div', { class: 'card', style: 'padding:var(--card-pad)' }, el('div', { class: 'card-sub' }, 'Looking at your screens…')); }
  const { prefs, displays, panel } = screenUi.data;
  const auto = !prefs.screen || prefs.screen === 'auto';
  const chosen = displays.find((d) => d.id === prefs.screen);
  const area = auto ? null : prefs.area || 'full';
  const shape = (w, h) => { const k = Math.min(150 / w, 34 / h); return el('div', { style: `width:${Math.round(w * k)}px;height:${Math.round(h * k)}px` }); };
  const screenBtn = (id, title, sub, on, w, h) => el('button', { class: `ps-screen${on ? ' on' : ''}`, onclick: () => setPanelScreen({ screen: id }) },
    el('div', { class: 'ps-shape' }, w ? shape(w, h) : el('i', { class: 'fa-solid fa-wand-magic-sparkles', style: 'font-size:22px;color:var(--accent)' })),
    el('b', {}, title), el('span', {}, sub));
  const areaBtn = (id, label, mini, disabled) => el('button', {
    class: `ps-area${area === id ? ' on' : ''}`, disabled: disabled || null, onclick: () => setPanelScreen({ area: id }),
  }, el('div', { class: 'ps-mini' }, el('i', { style: mini })), label);
  const where = !panel ? 'No screen found.'
    : panel.isEdge && panel.area === 'full' ? `The dashboard fills the XENEON EDGE, and touch belongs to it while it shows.${panel.how === 'guessed' ? ' (The Edge was guessed from its size: the agent could not name the monitors.)' : ''}`
    : panel.area === 'window' ? `The dashboard opens as a normal window${panel.isEdge ? ' on the Edge' : ` on ${panel.label}`}: move it, resize it, put it on any screen.`
    : `The dashboard covers ${panel.area === 'full' ? 'all of' : `a ${panel.width}×${panel.height} strip at the ${panel.area} of`} ${panel.isEdge ? 'the Edge' : panel.label}. The mouse works on it as usual.`;
  return el('div', { class: 'card set-card ps-card' },
    el('div', { class: 'set-card-head' }, el('i', { class: 'fa-solid fa-display' }), el('b', {}, 'Dashboard screen'), el('span', {}, 'where the dashboard shows')),
    el('div', { class: 'ps-grid' },
      screenBtn('auto', 'Automatic', 'the XENEON EDGE when connected, else a window on the main screen', auto),
      displays.map((d) => screenBtn(d.id, d.edge ? 'XENEON EDGE' : d.label,
        `${d.width}×${d.height}${d.primary ? ' · main screen' : ''}${d.edgeHow === 'guessed' ? ' · guessed from its size' : ''}`,
        !auto && prefs.screen === d.id, d.width, d.height))),
    !auto && chosen ? el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      el('div', { style: 'font-size:12px;color:var(--text4);text-transform:uppercase;letter-spacing:.06em' }, 'Use'),
      el('div', { class: 'ps-areas' },
        areaBtn('full', 'Whole screen', 'inset:2px'),
        areaBtn('bottom', 'Strip at the bottom', 'left:2px;right:2px;bottom:2px;height:9px'),
        areaBtn('top', 'Strip at the top', 'left:2px;right:2px;top:2px;height:9px'),
        areaBtn('window', 'A window', 'left:14px;right:14px;top:9px;bottom:9px'))) : null,
    (auto ? panel && panel.area === 'window' : area === 'window')
      ? settingRow('Keep the window above other windows', toggle(!!prefs.onTop, () => setPanelScreen({ onTop: !prefs.onTop })), { last: true }) : null,
    el('div', { style: 'display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text3)' },
      el('span', { class: `home-dot ${panel ? 'ok' : 'bad'}` }), where));
}

// ------------------------------------------------------- interface settings
const ACCENTS = [['#e95420', 'Ubuntu orange'], ['#E0322E', 'Red'], ['#E8508A', 'Pink'], ['#8B5CFF', 'Violet'], ['#3C8DFF', 'Blue'],
  ['#18B3A8', 'Teal'], ['#3DAA5C', 'Green'], ['#F2A33A', 'Amber']];
const setUi = { msg: '', apps: null, appsLoading: false };
function prefs() { return state.appPrefs || {}; }
function setPref(patch) {
  state.appPrefs = { ...prefs(), ...patch };
  api.appPrefsSet(patch).then((p) => { if (p) state.appPrefs = p; render(); }).catch(() => {});
}
function prefToggle(key) { return toggle(!!prefs()[key], () => setPref({ [key]: !prefs()[key] })); }
function prefSlider(key, min, max, step, fmt, opts = {}) {
  const v = Number(prefs()[key]) || 0;
  const out = el('span', { class: 'v' }, fmt(v));
  return el('div', { class: 'set-slider' },
    el('input', {
      type: 'range', min, max, step, value: v,
      'aria-label': opts.label || null,
      oninput: (e) => { live(out).textContent = fmt(Number(e.target.value)); },
      onchange: (e) => setPref({ [key]: Number(e.target.value) }),
    }), out);
}
function prefChips(key, options) {
  return el('div', { class: 'set-chips', style: options.length <= 2 ? 'flex-wrap:nowrap' : null }, options.map(([v, label]) =>
    el('button', { class: `chip${prefs()[key] === v ? ' on' : ''}`, 'aria-pressed': prefs()[key] === v ? 'true' : 'false', onclick: () => setPref({ [key]: v }) }, label)));
}
function prefTime(key) {
  return el('input', {
    class: 'set-time', type: 'text', maxlength: 5, value: prefs()[key] || '', placeholder: 'hh:mm',
    onchange: (e) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(e.target.value.trim());
      if (m && +m[1] < 24 && +m[2] < 60) setPref({ [key]: `${m[1].padStart(2, '0')}:${m[2]}` });
      else e.target.value = prefs()[key];
    },
  });
}
function setCard(iconCls, title, note, ...rows) {
  const list = rows.flat().filter(Boolean);
  return el('div', { class: 'card set-card', 'data-key': `card:${title}` },
    el('div', { class: 'set-card-head' }, el('i', { class: iconCls, 'aria-hidden': 'true' }), el('b', {}, title), note ? el('span', {}, note) : null),
    list);
}
const minutes = (v) => (v ? `${v} min` : 'Off');
const seconds = (v) => (!v ? 'Off' : v < 60 ? `${v} s` : `${Math.floor(v / 60)} min${v % 60 ? ` ${v % 60} s` : ''}`);
const pctTxt = (v) => `${v}%`;

// #rrggbb -> [hue 0-359, lightness 0-100]
function hexHueLight(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [22, 52];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round((h * 60 + 360) % 360), Math.round(l * 100)];
}
function accentSliders(p) {
  const [h0, l0] = hexHueLight(p.accent || getComputedStyle(document.body).getPropertyValue('--accent').trim());
  const cur = { h: h0, l: Math.min(75, Math.max(30, l0)) };
  const hex = () => window.EdgeWidgets.hslHex(cur.h, 82, cur.l);
  const val = el('span', { class: 'acc-val', style: 'color:var(--text3)' }, p.accent ? p.accent : 'theme');
  const show = () => { const c = hex(); live(val).textContent = c; live(hueIn).style.setProperty('--l', `${cur.l}%`); applyAppPrefsUi({ ...prefs(), accent: c }); };
  const commit = () => setPref({ accent: hex() });
  const hueIn = el('input', { type: 'range', class: 'acc-hue', min: 0, max: 359, step: 1, value: cur.h, title: 'Hue', 'aria-label': 'Accent hue', style: `--l:${cur.l}%`,
    oninput: (e) => { cur.h = Number(e.target.value); show(); }, onchange: commit });
  const lightIn = el('input', { type: 'range', class: 'acc-light', min: 30, max: 75, step: 1, value: cur.l, title: 'Lightness', 'aria-label': 'Accent lightness',
    oninput: (e) => { cur.l = Number(e.target.value); show(); }, onchange: commit });
  return el('div', { class: 'set-slider', style: 'gap:12px' }, hueIn, lightIn, val);
}

function appearanceCard() {
  const p = prefs();
  const custom = p.accent && !ACCENTS.some(([c]) => c.toLowerCase() === p.accent.toLowerCase());
  return setCard('fa-solid fa-palette', 'Appearance', null,
    settingRow('Theme',
      el('div', { class: 'set-chips' },
        el('button', { class: `chip${state.themeAuto ? ' on' : ''}`, onclick: () => { setTheme('auto'); render(); } }, 'Match system'),
        THEMES.map((t) => el('button', { class: `chip${!state.themeAuto && state.theme === t.id ? ' on' : ''}`, onclick: () => { setTheme(t.id); render(); } }, t.label)))),
    settingRow('Accent colour',
      el('div', { class: 'set-swatches' },
        el('button', { class: `set-swatch auto${!p.accent ? ' on' : ''}`, title: 'The theme’s own', onclick: () => setPref({ accent: '' }) }),
        ACCENTS.map(([c, label]) => el('button', { class: `set-swatch${p.accent && p.accent.toLowerCase() === c.toLowerCase() ? ' on' : ''}`, title: label, style: `background:${c}`, onclick: () => setPref({ accent: c }) })),
        el('input', { class: `set-swatch-pick${custom ? ' on' : ''}`, type: 'color', title: 'Your own colour', value: p.accent || '#e95420', onchange: (e) => setPref({ accent: e.target.value }) })),
      { note: 'Buttons, switches, the active page and highlights.' }),
    settingRow('Accent hue', accentSliders(p), { note: 'Or fine-tune: drag for any colour, the second slider for lighter or darker.' }),
    settingRow('Interface size', prefSlider('zoom', 70, 160, 5, pctTxt), { note: 'Zoom for this window. Ctrl+scroll works too.' }),
    settingRow('Compact sidebar', prefToggle('compactSidebar'), { note: 'Icons only; names show on hover.' }),
    settingRow('Language', prefChips('language', [['en', 'English'], ['ro', 'Română']]), { note: 'The interface language. Plugins and the Documentation text may stay in English.', last: true }));
}

// Settings that make the window and the panel easier to see and to press.
// They apply as soon as they change, in this window, on the panel and in the
// panel's previews (a11y.js puts them on each window's root element).
function accessibilityCard() {
  const p = prefs();
  const motion = window.EdgeA11y ? EdgeA11y.motionMode(p.reduceMotion) : 'system';
  const reduced = window.EdgeA11y ? EdgeA11y.reducedMotion() : false;
  const sizes = (window.EdgeA11y ? EdgeA11y.MIN_TEXT_SIZES : [0, 12, 14, 16, 18]).map((n) => [n, n ? `${n} px` : 'Off']);
  return setCard('fa-solid fa-universal-access', 'Accessibility', 'applies live',
    settingRow('Large touch targets', prefToggle('largeTargets'),
      { note: 'In this window buttons, switches, sliders and chips grow to at least 48 px. On the panel tiles keep their layout, and a tap just beside a small button counts as a tap on it.' }),
    settingRow('Minimum text size', prefChips('minTextPx', sizes),
      { note: p.minTextPx
        ? 'No text on the panel is drawn smaller than this. Tiles keep their size, so a small tile may shorten a long line with an ellipsis.'
        : 'Off: tiles use the sizes they were designed with. Pick a size and no text on the panel is drawn smaller.' }),
    settingRow('High contrast', prefToggle('highContrast'),
      { note: 'Stronger text and borders on top of the theme and the panel skin in use. Secondary text becomes almost as strong as the main text.' }),
    settingRow('Reduce motion', el('div', { class: 'set-chips' }, [['system', 'Follow the system'], ['on', 'On'], ['off', 'Off']].map(([v, label]) =>
      el('button', { class: `chip${motion === v ? ' on' : ''}`, 'aria-pressed': motion === v ? 'true' : 'false', onclick: () => setPref({ reduceMotion: v }) }, label))),
    { note: motion === 'on' ? 'Animations are off in this window, on the panel and in plugins. The pet still walks.'
      : motion === 'off' ? 'Animations play, whatever the desktop setting says.'
        : reduced ? 'Animations are reduced when your desktop asks for less motion. Right now it does, so they are reduced.'
          : 'Animations are reduced when your desktop asks for less motion. Right now it does not, so they play.',
    last: true }));
}

// Whether closing leaves an icon in the top bar: asked once, then kept fresh
// by the main process.
const trayUi = { st: null, asked: false };
function trayLoad() {
  if (trayUi.asked || !api.trayHost) return;
  trayUi.asked = true;
  api.trayHost().then((st) => { trayUi.st = st; if (state.tab === 'settings') render(); }).catch(() => {});
  api.onEvent((m) => { if (m && m.event === 'tray-host') { trayUi.st = m.data; if (state.tab === 'settings') render(); } });
}

function startupCard() {
  trayLoad();
  const noTray = !!trayUi.st && !trayUi.st.visible;
  const tabs = [['home', 'Home'], ['profiles', 'Profiles'], ['plugins', 'Plugins'], ['dashboard', 'Dashboard'], ['pet', 'Pet'], ['picture', 'Picture'], ['touch', 'Touch'], ['docs', 'Documentation'], ['settings', 'Settings']];
  return setCard('fa-solid fa-power-off', 'Startup and window', null,
    settingRow('Start on login',
      toggle(!!state.autostart, async () => {
        const r = await api.autostartSet(!state.autostart);
        if (r && r.ok) state.autostart = r.enabled;
        render();
      }),
      { note: 'Opens Xenon-Edge in the tray and starts the agent with it.' }),
    settingRow('Start in the tray', prefToggle('startHidden'), { note: 'Even when you open it yourself: no window until you click the tray icon.' }),
    settingRow('Panel at start', el('select', { class: 'set-select', onchange: (e) => setPref({ startMode: e.target.value }) },
      [['desktop', 'Desktop'], ['dashboard', 'Dashboard'], ['last', 'As I left it']].map(([v, label]) => {
        const cur = prefs().startMode || (prefs().openDashboardAtStart ? 'dashboard' : 'last');
        return el('option', { value: v, selected: cur === v || null }, label);
      })),
      { note: 'What the Edge shows when Xenon-Edge starts: your desktop, the dashboard, or whichever it was showing when you last switched.' }),
    settingRow('First page', el('select', { class: 'set-select', onchange: (e) => setPref({ startPage: e.target.value }) },
      tabs.map(([v, label]) => el('option', { value: v, selected: prefs().startPage === v || null }, label))),
      { note: 'The page this window opens on.' }),
    settingRow('Close button', prefChips('closeAction', [['tray', noTray ? 'Keep running' : 'Hide to tray'], ['quit', 'Quit']]),
      { note: prefs().closeAction === 'quit' ? 'Closing the window quits Xenon-Edge and takes the dashboard off the panel.'
        : noTray ? 'Closing hides the window; the dashboard and the agent keep running. This desktop shows no tray icons (on GNOME they need AppIndicator support turned on), so open Xenon-Edge again from the app menu to get the window back.'
          : 'Closing hides the window; the dashboard and the agent keep running.' }),
    settingRow('Quit', el('button', { class: 'btn btn-small', onclick: () => {
      if (confirm('Quit Xenon-Edge? The dashboard leaves the panel until you start it again.')) api.windowAction('quit');
    } }, icon('fa-solid fa-power-off'), ' Quit Xenon-Edge'),
    { note: 'Stops the app and takes the dashboard off the panel.', last: true }));
}

// The global input lock lives in the pages document (defaults.inputLock), so
// the panel and every page see the same value.
const lockUi = { on: null, loading: false };
function inputLockToggle() {
  if (lockUi.on === null && !lockUi.loading) {
    lockUi.loading = true;
    api.call('pages.get').then((d) => { lockUi.on = !!(d.defaults && d.defaults.inputLock); lockUi.loading = false; render(); })
      .catch(() => { lockUi.loading = false; });
  }
  return toggle(!!lockUi.on, async () => { await setInputLock(!lockUi.on); render(); });
}
async function setInputLock(on) {
  for (let tries = 0; tries < 3; tries++) {
    const d = await api.call('pages.get');
    const rev = d.rev; delete d.rev;
    d.defaults = { ...(d.defaults || {}), inputLock: on };
    try { await api.call('pages.set', { doc: d, baseRev: rev }); lockUi.on = on; lockUi.error = ''; return; }
    catch (err) { if (!/conflict/.test(err.message)) { lockUi.error = err.message; return; } }
  }
}

// "Mouse can enter the dashboard screen": off by default, which keeps the
// pointer off the Edge while the dashboard shows (the agent asks GNOME Shell,
// through the Xenon-Edge Companion, for barriers on the Edge's borders).
const fenceUi = { st: null, comp: null, loading: false, hooked: false, msg: '' };
function fenceLoad() {
  if (fenceUi.loading) return;
  fenceUi.loading = true;
  Promise.all([api.call('pointer.fence').catch(() => null), api.companionState ? api.companionState().catch(() => null) : null])
    .then(([st, comp]) => { fenceUi.st = st; fenceUi.comp = comp; fenceUi.loading = false; render(); });
  if (!fenceUi.hooked) {
    fenceUi.hooked = true;
    api.onEvent((m) => { if (m && m.event === 'pointer.fence') { fenceUi.st = m.data; if (state.tab === 'settings') render(); } });
  }
}
function mouseEntersRow() {
  if (!fenceUi.st && !fenceUi.loading) fenceLoad();
  const st = fenceUi.st || {};
  const comp = fenceUi.comp || {};
  const mouseEnters = st.enabled === false;
  let note = mouseEnters
    ? 'The pointer moves onto the panel as onto any screen (Input lock above decides whether its clicks count).'
    : 'Off: in dashboard mode the pointer stops at the Edge\'s border, as if the Edge were not there: it never rests on the panel and none of the cursor is drawn on it. A dock that hides on that border still opens when you push against it.';
  let fix = null;
  if (!mouseEnters && fenceUi.st && !st.available) {
    if (comp.installed && !comp.enabled) {
      note += ' Needs the Xenon-Edge Companion GNOME extension: turn it on, then log out and back in once.';
      fix = el('button', { class: 'btn btn-small', onclick: async () => {
        const r = await api.companionEnable();
        fenceUi.msg = r && r.ok ? 'Turned on. Log out and back in once and GNOME loads it.' : `Could not turn it on: ${(r && r.error) || 'unknown error'}`;
        fenceUi.st = null; fenceLoad();
      } }, 'Turn on companion');
    } else if (comp.installed) {
      // The common case after installing: GNOME on Wayland only finds new
      // extensions at login, so the fence cannot work in this session yet.
      fenceUi.needsLogin = true;
    } else {
      note += ' Needs the Xenon-Edge Companion GNOME extension, which comes with the Xenon-Edge package.';
    }
  } else if (!mouseEnters && st.fenced) {
    note += ` Active now (${st.barriers} border${st.barriers === 1 ? '' : 's'}).`;
  }
  // GNOME keeps the companion it loaded at login. The one from before this
  // update put its barrier on the border itself, which could stop a hiding
  // dock from opening and left the pointer on the panel's first row, so it
  // is not used: the new one takes over at the next login.
  const outdated = !mouseEnters && !!st.outdated;
  if (fenceUi.msg) note += ` ${fenceUi.msg}`;
  const login = outdated || (!mouseEnters && fenceUi.st && !st.available && comp.installed && comp.enabled)
    ? el('div', { class: 'banner warn set-fence-login' }, icon('fa-solid fa-triangle-exclamation'),
      el('span', {}, el('b', {}, outdated ? 'Updated, not active yet. ' : 'Not active yet. '), outdated
        ? 'This session still runs the previous Xenon-Edge Companion, whose pointer stop could keep a hiding dock from opening. It is switched off until GNOME loads the new one: log out and back in once.'
        : 'GNOME loads the Xenon-Edge Companion, which stops the pointer at the Edge, only when you log in. Log out and back in once and this works from then on.'),
      el('button', { class: 'btn btn-small', onclick: () => {
        if (confirm('Log out now? Save your work first: every app in this session closes.')) api.call('session.logout').catch((err) => { fenceUi.msg = err.message; render(); });
      } }, 'Log out now…'))
    : null;
  return [settingRow('Mouse can enter the dashboard screen',
    el('div', { style: 'display:flex;align-items:center;gap:10px' }, fix,
      toggle(mouseEnters, async () => {
        try { fenceUi.st = await api.call('pointer.fence.set', { enabled: mouseEnters }); } catch (err) { fenceUi.msg = err.message; }
        // Letting the mouse in means using it there: show the pointer and
        // let its clicks through.
        if (!mouseEnters) {
          if (prefs().hideCursor) setPref({ hideCursor: false });
          if (lockUi.on) await setInputLock(false);
        }
        render();
      })),
    { note }), login];
}

function panelCard() {
  const p = prefs();
  const orient = p.panelOrientation || 'auto';
  return setCard('fa-solid fa-display', 'Dashboard on the panel', 'applies live',
    settingRow('Orientation', prefChips('panelOrientation', [['auto', 'Automatic'], ['landscape', 'Landscape'], ['portrait', 'Portrait']]),
      { note: orient === 'auto'
        ? 'Follows the screen: turn the Edge in Settings › Displays › Orientation and every page is laid out for portrait (touch turns with it).'
        : `Always ${orient}, whatever the screen's shape. Useful for a dashboard in a window or on another monitor.` }),
    settingRow('Animated backgrounds', prefChips('bgMotion', [['on', 'Always move'], ['battery', 'Still on battery'], ['off', 'Always still']]),
      { note: 'A page\'s background (page editor › Background). Moving ones stop anyway while the dashboard is hidden or Reduce motion is on.' }),
    settingRow('Cycle pages', prefSlider('rotateSec', 0, 600, 5, seconds),
      { note: 'Moves to the next page of the running profile on its own. A touch pauses it for a minute.' }),
    settingRow('Dim when idle', prefSlider('idleDimMin', 0, 120, 1, minutes),
      { note: 'Darkens the dashboard after this long without a touch or a mouse move over it. A touch wakes it.' }),
    p.idleDimMin ? settingRow('Dim to', prefSlider('idleDimLevel', 5, 90, 5, pctTxt)) : null,
    settingRow('Night dimming', prefToggle('nightDim'), { note: 'Darker at night, between the hours below.' }),
    p.nightDim ? settingRow('Night hours', el('div', { style: 'display:flex;align-items:center;gap:8px' }, prefTime('nightFrom'), 'to', prefTime('nightTo'))) : null,
    p.nightDim ? settingRow('Night brightness', prefSlider('nightLevel', 5, 90, 5, pctTxt)) : null,
    settingRow('Burn-in protection', prefToggle('pixelShift'), { note: 'Shifts the whole dashboard by a pixel or two every few minutes.' }),
    settingRow('Input lock', inputLockToggle(), {
      note: 'In dashboard mode the mouse cannot press anything on the panel; touch still works. Pages can override this in the editor.'
        + (lockUi.error ? ` Could not save: ${lockUi.error}` : '') }),
    mouseEntersRow(),
    settingRow('Hide the mouse pointer', prefToggle('hideCursor'), { note: 'Over the dashboard only.' }),
    settingRow('Microphone muted', prefChips('muteIndicator', [['off', 'Off'], ['pill', 'Pill'], ['full', 'Banner']]),
      { note: 'While your microphone is muted the panel says so on every page, and a tap unmutes it. Muting also flashes a big MUTED for a moment.' }),
    settingRow('Quick settings button', prefToggle('shadeGear'), { note: 'A button in the top-right corner of the dashboard that opens quick settings. Swiping down from the top edge opens them too.' }),
    settingRow('Hold a tile to arrange', prefToggle('holdArrange'), { note: 'Hold a tile on the panel for a moment to move tiles around, hide them (−) or bring hidden ones back, right there on the glass. Done or 30 seconds untouched ends it.' }),
    settingRow('Tap a tile to open it', prefToggle('tapDetails'), { note: 'Tap a tile where it is not one of its own buttons and it opens full screen, with its choices as filters and a Close button. A sensor tile (CPU, GPU, memory, temperatures, network, disks, power, fans, or a gauge or graph) opens a chart of the last 2 minutes, hour or day first. A tile that uses every tap itself opens from hold › the full-screen button.' }),
    settingRow('Tap sound', prefToggle('tapSound'), { note: 'A soft click on every tap on the panel.', last: !p.tapSound }),
    p.tapSound ? settingRow('Tap volume', prefSlider('tapVolume', 0, 100, 5, pctTxt), { last: true }) : null);
}

function systemCard() {
  if (!shortcutUi.status && !shortcutUi.loading) {
    shortcutUi.loading = true;
    api.shortcutGet().then((st) => { shortcutUi.status = st; shortcutUi.loading = false; render(); })
      .catch(() => { shortcutUi.loading = false; });
  }
  const sys = state.system;
  const bus = sys.i2cBus >= 0 ? `auto (i2c-${sys.i2cBus})` : 'auto (not found)';
  const active = (typeof profileState !== 'undefined' && profileState.active) || '';
  return setCard('fa-solid fa-keyboard', 'Keyboard and monitor', null,
    settingRow('Alt + ` switches desktop / dashboard',
      shortcutUi.status && shortcutUi.status.supported
        ? toggle(!!shortcutUi.status.enabled, async () => {
            const r = await api.shortcutSet(!shortcutUi.status.enabled);
            if (r && r.ok) shortcutUi.status = r;
            else shortcutUi.error = (r && r.error) || 'could not change the shortcut';
            render();
          })
        : valueText(shortcutUi.status ? 'GNOME only' : '…', 'var(--text5)'),
      { note: shortcutUi.error || 'Press to switch; hold for the page menu on the panel. GNOME’s own Alt+` is moved out of the way and put back if you turn this off.' }),
    settingRow('Apply profile at startup', valueText(active || 'none'),
      { note: active ? 'The agent restores the saved touch mode. Picture values are held by the panel itself.' : 'Save a profile to use this.' }),
    settingRow('ddcutil path', valueMono(sys.ddcutilPath || 'not found'), { note: sys.ddcutilPath ? null : 'Picture control needs ddcutil on PATH.' }),
    settingRow('I2C bus', valueText(bus), { note: 'Found by matching the panel’s model string, because the bus number moves between reboots.', last: true }));
}

function backupCard() {
  const sys = state.system;
  const say = (m) => { const bad = /^Not |could not|failed/i.test(m); if (window.UI) UI.toast(m, { kind: bad ? 'error' : 'ok', ms: bad ? 8000 : 5000 }); setUi.msg = bad ? m : ''; render(); };
  function promptBackup(title, detail, action, fields, submit) {
    const dialog = el('dialog', { class: 'backup-dialog', 'aria-label': title });
    const cancel = el('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancel');
    const go = el('button', { type: 'submit', class: 'btn btn-accent' }, action);
    dialog.append(el('form', { onsubmit: (ev) => {
      ev.preventDefault();
      if (submit() !== false) dialog.close();
    } }, el('h2', {}, title), el('p', {}, detail), ...fields, el('div', { class: 'set-btns' }, cancel, go)));
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }
  // "3 passwords or tokens, 5 web addresses and the data of 4 plugins", or ''.
  const t = (text) => (window.I18N ? I18N.t(text) : text);
  const tn = (count, one, many) => t(count === 1 ? one : many.replace('{n}', count));
  const sensitiveList = (c) => {
    const parts = [];
    if (c && c.secrets) parts.push(tn(c.secrets, '1 password or token', '{n} passwords or tokens'));
    if (c && c.addresses) parts.push(tn(c.addresses, '1 web address', '{n} web addresses'));
    if (c && c.plugins) parts.push(tn(c.plugins, 'the data of 1 plugin', 'the data of {n} plugins'));
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${t('and')} ${parts[parts.length - 1]}` : parts[0] || '';
  };
  const exportFile = (options) => api.settingsExport(options).then((r) => {
    if (!r?.ok) return;
    const left = sensitiveList(r.left), holds = sensitiveList(r.holds);
    say(`${tn(r.counts.pages, 'Saved 1 page to', 'Saved {n} pages to')} ${r.path}.`
      + (left ? ` ${t('Left out:')} ${left}.` : holds ? ` ${t('The file holds')} ${holds}: ${t('keep it private.')}` : ''));
  }).catch((e) => say(`Not saved. ${e.message || e}`));
  // What is in a backup depends on who will hold the file, so ask, and show
  // what this one would carry before anything is written.
  const doExport = () => api.settingsExportPreview().catch(() => null).then((c) => {
    const holds = sensitiveList(c);
    const kinds = [
      ['all', 'Everything', 'To restore on this PC or move to another of yours. Widget settings are saved as they are, passwords included.'],
      ['redact', 'Without secrets', 'For a place less private than this PC. Passwords, tokens, request headers and web addresses in widget settings are left empty, and what plugins store themselves is left out.'],
      ['layout', 'Layout only', 'To show someone your pages: which tiles sit where, with no settings, names or plugin data at all.'],
    ];
    const radios = kinds.map(([value], i) => el('input', { type: 'radio', name: 'backup-kind', value, checked: i === 0 }));
    const rows = kinds.map(([, label, note], i) => el('label', { class: 'backup-kind' }, radios[i],
      el('span', {}, el('b', {}, label), el('small', {}, note))));
    promptBackup('Export settings',
      holds ? `${t('Your settings hold')} ${holds}.` : 'Nothing in your widget settings looks like a password, a token or a web address.',
      'Choose where to save', rows, () => {
        const kind = (radios.find((r) => r.checked) || radios[0]).value;
        exportFile(kind === 'layout' ? { layout: true } : kind === 'redact' ? { redact: true } : {});
      });
  });
  const failed = (e) => say(`Not imported. ${e.message || e}`);
  function review(info) {
    if (!info) return;
    const checks = info.groups.map(([value]) => el('input', { type: 'checkbox', value, checked: true }));
    const rows = checks.map((box, i) => el('label', {}, box, ' ', info.groups[i][1]));
    promptBackup(`Restore from ${info.from}`,
      `Only restore files you trust. Selected sections replace current settings (${info.pages} pages in the file). A private, unencrypted recovery copy will be saved locally first.`,
      'Restore selected', rows, () => {
        const keys = checks.filter((c) => c.checked).map((c) => c.value);
        if (!keys.length) return false;
        api.settingsImport(info.id, keys).then((r) => {
          say(`${r.ok ? 'Imported' : 'Could not restore everything'} ${r.done.join(', ')}. ${r.error || ''} Recovery copy saved in ${r.safety}`);
          if (typeof refreshAll === 'function') refreshAll();
          if (typeof loadProfiles === 'function') loadProfiles();
          api.appPrefsGet().then((p) => { if (p && typeof applyAppPrefsUi === 'function') applyAppPrefsUi(p); }).catch(() => {});
        }).catch(failed);
      });
  }
  const doImport = () => api.settingsInspect().then(review).catch(failed);
  const openEncrypted = () => {
    const password = el('input', { class: 'input', type: 'password', 'aria-label': 'Passphrase',
      placeholder: 'Passphrase', required: true, autocomplete: 'current-password' });
    promptBackup('Open an older encrypted backup', 'Enter the passphrase used when exporting.',
      'Choose file', [password], () => { api.settingsInspect(password.value).then(review).catch(failed); });
  };
  return setCard('fa-solid fa-box-archive', 'Backup', 'JSON export and selective restore',
    el('div', { class: 'set-btns' },
      el('button', { class: 'btn btn-small btn-accent', onclick: doExport }, icon('fa-solid fa-file-export', 'margin-right:7px'), 'Export settings…'),
      el('button', { class: 'btn btn-small', onclick: doImport }, icon('fa-solid fa-file-import', 'margin-right:7px'), 'Import settings…'),
      moreMenu(() => [
        { label: 'Open older encrypted backup…', icon: 'fa-solid fa-lock-open', onclick: openEncrypted },
        { label: 'Open the settings folder', icon: 'fa-solid fa-folder-open', onclick: () => api.openConfigFolder() },
        'sep',
        { label: 'Reset this page to defaults…', icon: 'fa-solid fa-rotate-left', danger: true, onclick: () => {
          if (!confirm('Put the interface settings on this page back to their defaults? Pages, profiles and the pet stay as they are.')) return;
          // The theme is kept by this window, not with the other settings.
          setTheme('auto');
          api.resetAppPrefs().then(() => say('The settings on this page are back to their defaults.')).catch((e) => say('Not reset. ' + e.message));
        } },
      ], { label: 'More backup actions' })),
    setUi.msg ? el('div', { class: 'set-msg' }, setUi.msg) : null,
    el('div', { class: 'set-msg' }, 'A backup is one JSON file, readable by anyone who has it. Export shows what yours would hold and offers three kinds: everything, everything but passwords and web addresses, or the bare layout. Sign-ins to accounts and plugin permissions are never in a backup.'),
    el('div', { class: 'mono', style: 'font-size:12px;line-height:1.6;color:var(--text4);word-break:break-all;padding:0 16px 14px' },
      el('div', {}, sys.configPath || '—'), el('div', {}, sys.profilesPath || '—')));
}

// The file manager and terminal the launcher uses (Files and Terminal
// buttons, folders, commands shown in a terminal).
function defaultAppsCard() {
  const p = prefs();
  const d = setUi.apps;
  if (!d && !setUi.appsLoading && api.defaultApps) {
    setUi.appsLoading = true;
    api.defaultApps().then((r) => { setUi.apps = r; setUi.appsLoading = false; render(); }).catch(() => { setUi.appsLoading = false; });
  }
  const pick = (key, list, sysId, sysName, what) => el('select', {
    class: 'set-select', 'aria-label': what,
    onchange: (e) => { setPref({ [key]: e.target.value }); },
  },
  el('option', { value: '', selected: !p[key] || null }, sysName ? `Automatic: ${sysName}` : 'Automatic'),
  ...(list || []).map((a) => el('option', { value: a.id, selected: p[key] === a.id || null }, a.name)));
  return setCard('fa-solid fa-window-restore', 'Default apps', 'For the launcher',
    settingRow('File manager', d ? pick('fileManager', d.fileManagers, d.system.fileManager, d.system.fileManagerName, 'File manager')
      : valueText('Looking…'), { note: 'Opens the Files button and folder buttons.' }),
    settingRow('Terminal', d ? pick('terminal', d.terminals, d.system.terminal, d.system.terminalName, 'Terminal')
      : valueText('Looking…'), { note: 'Opens the Terminal button and commands set to show in a terminal.', last: true }));
}

// Redrawn with patch(): sensor readings arrive about once a second while this
// page is open, and a rebuilt page took keyboard focus away from whatever
// button or switch had it.
PAGES.settings = (host) => {
  patch(host,
    pageHeadBar('Settings', 'THE APP, THE PANEL AND YOUR MACHINE'),
    // One wall of cards in balanced columns: no row leaves a hole under a
    // short card, whatever the window's width.
    el('div', { class: 'set-grid' },
      // Order chosen so the three columns come out about the same height:
      // screen + look + network | panel + GPU | the rest.
      panelScreenCard(),
      appearanceCard(),
      accessibilityCard(),
      SettingsSources.cards()[0],
      panelCard(),
      SettingsSources.cards()[1],
      startupCard(),
      systemCard(),
      SettingsClipboard.card(),
      SettingsPageRules.card(),
      defaultAppsCard(),
      updatesCard(),
      backupCard(),
      SettingsPageVersions.card()));
};
