// EdgeLine renderer.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Vanilla DOM, no framework and no bundler, matching the convention already
// working in this codebase's sibling projects. The renderer holds no hardware
// state of its own: it takes a snapshot from the agent on connect and then
// follows events, so a reconnect repaints correctly with no special casing.
'use strict';

const api = window.edgeline;

// ---------------------------------------------------------------- helpers

/** Build an element. Children may be nodes or strings. */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') onEv(node, k.slice(2), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

const icon = (cls, style) => el('i', { class: cls, style });
const $ = (sel) => document.querySelector(sel);

/** Replace a container's children in one go. */
function fill(node, ...children) {
  node.replaceChildren(...children.flat().filter(Boolean));
  return node;
}

// Handlers given to el() go through one listener per event type, so patch()
// can hand a kept element the handlers of the element it stands for.
function evDispatch(e) { const f = this.__on && this.__on[e.type]; if (f) return f.call(this, e); }
function onEv(node, type, fn) {
  if (!node.__on) node.__on = Object.create(null);
  if (!(type in node.__on)) node.addEventListener(type, evDispatch);
  node.__on[type] = fn;
}

// patch(node, ...children): like fill(), but keeps the elements already there
// and changes only what differs. An iframe moved in the document reloads, and
// a page full of live previews rebuilt on every change blinks and stalls, so
// pages with frames redraw with this. Every page that follows live data does
// too: a kept element keeps keyboard focus, the caret, its scroll position
// and the press of a finger, which a rebuilt one loses once a second.
// Children are matched by data-key (or data-keep), the rest by position and
// tag. Elements built outside el() carry their state in __data.
//
// With a translation showing (i18n.js) the text on screen is not the English
// the page was built with: what a node stands for is compared, not what it
// shows, so a redraw with nothing new writes nothing.
const patchKey = (n) => (n.nodeType === 1 ? (n.getAttribute('data-keep') || n.getAttribute('data-key') || '') : '');
const I18N_ATTRS = { title: 1, placeholder: 1, 'aria-label': 1 };
function patchAttrNow(a, name) {
  const v = a.getAttribute(name);
  return I18N_ATTRS[name] && a[`__done_${name}`] !== undefined && a[`__done_${name}`] === v ? a[`__en_${name}`] : v;
}
function patchInto(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return b;
  if (a.nodeType !== 1) {
    const now = a.__done !== undefined && a.__en !== undefined && a.nodeValue === a.__done ? a.__en : a.nodeValue;
    if (now !== b.nodeValue) a.nodeValue = b.nodeValue;
    return a;
  }
  const keep = b.getAttribute('data-keep');
  if (keep) return a.getAttribute('data-keep') === keep ? a : b;
  if (a.getAttribute('data-key') !== b.getAttribute('data-key')) return b;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) {
    if (patchAttrNow(a, name) === value) continue;
    // The content security policy refuses a style attribute set as text; the
    // style object is allowed (el() sets it the same way).
    if (name === 'style') a.style.cssText = value; else a.setAttribute(name, value);
  }
  if (a.__on) for (const t in a.__on) if (!b.__on || !(t in b.__on)) a.__on[t] = null;
  if (b.__on) for (const t in b.__on) onEv(a, t, b.__on[t]);
  if (b.__data !== undefined) a.__data = b.__data;
  // A handler written for b may hold b itself or its neighbours: live() takes
  // it to the element that stayed on screen.
  b.__live = a;
  patchKids(a, [...b.childNodes]);
  if (document.activeElement !== a) {
    if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
      if (a.value !== b.value) a.value = b.value;
      if (a.checked !== b.checked) a.checked = b.checked;
    } else if (a.tagName === 'SELECT' && a.selectedIndex !== b.selectedIndex) a.selectedIndex = b.selectedIndex;
  }
  return a;
}
function patchKids(parent, kids) {
  const old = [...parent.childNodes];
  const byKey = new Map();
  const free = [];
  for (const n of old) { const k = patchKey(n); if (k) byKey.set(k, n); else free.push(n); }
  let fi = 0;
  const used = new Set();
  const next = kids.map((b) => {
    const k = patchKey(b);
    let a = null;
    if (k) { a = byKey.get(k) || null; byKey.delete(k); }
    else {
      while (fi < free.length && free[fi].nodeName !== b.nodeName) fi++;
      if (fi < free.length) a = free[fi++];
    }
    const n = a ? patchInto(a, b) : b;
    used.add(n);
    return n;
  });
  for (const n of old) if (!used.has(n)) n.remove();
  let ref = parent.firstChild;
  for (const n of next) {
    if (n === ref) { ref = ref.nextSibling; continue; }
    parent.insertBefore(n, ref);
  }
}
function patch(node, ...children) {
  patchKids(node, children.flat().filter((c) => c !== null && c !== undefined && c !== false)
    .map((c) => (c.nodeType ? c : document.createTextNode(String(c)))));
  return node;
}
// The element on screen that `node` stands for: itself when it was put in the
// document, the kept one when a patch() kept that instead. Handlers that
// reach for an element built beside them (a slider's value label) go through
// this, because the element they were built with may never have been shown.
function live(node) { return (node && node.__live) || node; }

// A node that must not leave the document between redraws (a live frame):
// the node itself while it is off screen, a stand-in while it is on. patch()
// keeps the one on screen and drops the stand-in; after a fill() the stand-in
// is swapped for the node (which then reloads, as before).
function liveNode(node, key) {
  node.setAttribute('data-keep', key);
  if (!node.isConnected) return node;
  const ph = document.createElement(node.tagName);
  ph.setAttribute('data-keep', key);
  ph.className = node.className;
  const heal = () => { if (ph.isConnected) ph.replaceWith(node); };
  queueMicrotask(() => { if (ph.isConnected) heal(); else requestAnimationFrame(heal); });
  return ph;
}

// ---------------------------------------------------------------- state

const state = {
  tab: 'home',
  theme: 'ubuntu-dark',
  themeAuto: true,   // matching the machine rather than an explicit choice
  connected: false,
  system: {},
  device: {},
  ddc: { ready: false, values: {}, features: [], log: [] },
  screen: { available: false },
  touch: {},
  sensors: {},
  update: { state: 'idle' },
  rules: { enabled: false, rules: [], focused: {} },
  color: { available: false },
  touchConfig: { gestures: { enabled: false, bindings: {} }, lockZone: {} },
  app: {},
  autostart: false,
};

const listeners = new Set();
function onState(fn) { listeners.add(fn); }
function emit() { for (const fn of listeners) fn(); }

/** Latest cached value for a VCP code, or null when the agent has none yet. */
function vcp(code) {
  const key = code.toString(16).padStart(2, '0');
  const v = state.ddc.values[key];
  return v && v.value >= 0 ? v : null;
}

/** The panel's own description of a feature, or null when unsupported. */
function feature(code) {
  return state.ddc.features.find((f) => f.code === code) || null;
}

// ---------------------------------------------------------------- pages

const PAGES = {};   // filled in by page modules below

// The repository this build comes from (footer, Home, Documentation).
const REPO = 'https://github.com/bogdancstrike/xenon-edge';

// A page is rebuilt from scratch on every state change, and sensor updates
// arrive about once a second. Rebuilding while someone is using a dropdown,
// colour chooser or text field replaces the very element they are holding: an
// open dropdown collapsed mid-choice and typed text vanished. So a container
// whose form control has focus is left alone, and the first render after focus
// leaves brings it up to date.
function holdingFormControl(container) {
  const a = document.activeElement;
  return !!(a && container && container.contains(a) && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName));
}

function render() {
  for (const [name, page] of Object.entries(PAGES)) {
    const host = document.getElementById(`page-${name}`);
    if (!host) continue;
    const active = name === state.tab;
    host.classList.toggle('active', active);
    if (active && (page.selfGuarded || !holdingFormControl(host))) page(host);
  }
  renderChrome();

  // Modals live outside the page host so switching tabs behind one is not
  // possible and so they are not rebuilt by a page re-render.
  let layer = document.getElementById('modal-layer');
  if (!layer) {
    layer = el('div', { id: 'modal-layer' });
    document.body.append(layer);
  }
  const modal =
    (typeof rulesModal === 'function' && rulesEditor.open) ? rulesModal()
    : (typeof gesturesModal === 'function' && typeof touchUi !== 'undefined' && touchUi.gesturesOpen)
        ? gesturesModal()
    : null;
  // The same rule for a modal's fields, but a modal that has been closed is
  // always removed, focused or not. An open one is patched, so its buttons
  // keep keyboard focus through the readings that redraw it.
  const kind = !modal ? '' : (typeof rulesEditor !== 'undefined' && rulesEditor.open) ? 'rules' : 'gestures';
  if (!(modal && holdingFormControl(layer))) {
    if (kind && kind === layer.__kind) patch(layer, modal);
    else layer.replaceChildren(...(modal ? [modal] : []));
    layer.__kind = kind;
  }
}

// While the agent is away every page is showing old or no data: say so at
// the top of whatever page is open, with the two things that can help.
function renderAgentBanner() {
  const main = $('#main');
  if (!main) return;
  let b = $('#agentBanner');
  if (state.connected) { if (b) b.remove(); return; }
  if (!b) {
    b = el('div', { id: 'agentBanner', class: 'agent-banner', role: 'alert' });
    main.prepend(b);
  }
  const lost = state.agentLostAt;
  const busy = state.agentStarting;
  const go = async () => {
    state.agentStarting = true; renderAgentBanner();
    try {
      const r = await api.startAgent();
      if (r && r.ok === false) UI.toast('Could not start the agent: edgeline-agent was not found. Reinstall Xenon-Edge (./install.sh).', { kind: 'error' });
    } catch (e) { UI.toast(`Could not start the agent: ${e.message}`, { kind: 'error' }); }
    setTimeout(() => { state.agentStarting = false; renderAgentBanner(); }, 2500);
  };
  b.replaceChildren(
    el('i', { class: 'fa-solid fa-plug-circle-xmark agent-banner-ic', 'aria-hidden': 'true' }),
    el('div', { class: 'agent-banner-text' },
      el('strong', {}, lost ? 'Lost the connection to the Xenon-Edge agent' : 'The Xenon-Edge agent is not running'),
      el('span', {}, lost
        ? `Since ${new Date(lost).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Values on this page may be out of date; it reconnects by itself every few seconds.`
        : 'The panel, touch, brightness and pages need it. It normally starts with your session.')),
    el('button', { class: 'btn btn-small btn-primary', disabled: busy || null, onclick: go },
      busy ? el('i', { class: 'fa-solid fa-circle-notch fa-spin' }) : null, busy ? ' Starting…' : (lost ? 'Reconnect now' : 'Start the agent')));
}

function hardwareStatus() {
  const display = !!state.app?.edgePresent;
  const usb = !!(state.connected && state.device?.present);
  const control = !!(state.connected && state.ddc?.ready);
  const label = display && usb ? 'Display + USB' : display ? 'Display detected' : usb ? 'USB only' : 'Not detected';
  return { display, usb, control, label };
}

function renderChrome() {
  renderAgentBanner();
  const st = $('#tbStatus');
  const txt = $('#tbStatusText');
  if (state.connected && state.ddc.ready) {
    st.classList.remove('down');
    const bus = (state.ddc.message || '').match(/bus (\d+)/);
    const m = state.ddc.monitor;
    const name = !m || m.edge ? 'Xeneon Edge' : (m.model || 'Monitor');
    txt.textContent = `${name} · i2c-${m ? m.bus : bus ? bus[1] : '?'}`;
  } else if (state.connected) {
    st.classList.add('down');
    txt.textContent = `${hardwareStatus().label} · DDC unavailable`;
  } else {
    st.classList.add('down');
    txt.textContent = 'agent not running';
  }

  const pill = $('#profilePill');
  if (pill) {
    // The running profile (a collection of pages); a click opens a switcher.
    const doc = typeof ed !== 'undefined' ? ed.doc : null;
    if (!doc && state.connected && typeof edLoad === 'function') edLoad();
    const running = doc && window.EdgeWidgets.runningProfile ? window.EdgeWidgets.runningProfile(doc) : null;
    pill.textContent = running ? `Profile: ${running.name} \u25be` : 'Profile: all pages \u25be';
    pill.onclick = (e) => { e.stopPropagation(); toggleProfileMenu(pill); };
  }

  const det = $('#footDetect');
  // Plain words with a green or amber dot: is the panel there?
  const hw = hardwareStatus();
  det.textContent = state.connected ? `EDGE · ${hw.label}` : 'Agent not running';
  det.className = state.connected && hw.display ? 'ok' : 'bad';

  // The repository this build actually comes from, and somewhere to ask for
  // things. Wired here rather than as an href because the content security
  // policy forbids inline handlers, and opened through the main process so the
  // sandboxed renderer never navigates itself away from the app.
  $('#footRepo').onclick = () => api.openExternal(REPO);
  $('#footIssue').onclick = () => api.openExternal(`${REPO}/issues/new`);
}

// ---------------------------------------------------------------- shell

function setTab(tab) {
  // A tab that no longer exists (a saved first page, an old link) opens Home.
  if (typeof PAGES !== 'undefined' && !PAGES[tab]) tab = 'home';
  // The Touch page subscribes to raw contacts while it is open.
  if (state.tab === 'touch' && tab !== 'touch' && typeof touchUi !== 'undefined' && touchUi.subscribed) {
    touchUi.subscribed = false;
    touchUi.points.clear();
    api.call('touch.unsubscribe').catch(() => {});
  }
  state.tab = tab;
  for (const b of document.querySelectorAll('.nav-item')) {
    b.classList.toggle('active', b.dataset.tab === tab);
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  render();
}

const THEMES = [
  { id: 'ubuntu-dark',  label: 'Ubuntu dark' },
  { id: 'ubuntu-light', label: 'Ubuntu light' },
  { id: 'fedora-dark',  label: 'Fedora dark' },
  { id: 'fedora-light', label: 'Fedora light' },
  { id: 'nixos-dark',   label: 'NixOS dark' },
  { id: 'nixos-light',  label: 'NixOS light' },
];

// The theme is either an explicit choice or "auto", which matches the machine:
// the Ubuntu, Fedora or NixOS family from /etc/os-release, light or dark from
// the desktop, followed live.
//
// Only a choice made in the picker is saved, under its own key. The old code
// saved whatever theme it applied, including the first-run default, so that
// default was locked in as if someone had picked it and the app never followed
// the desktop again. Values under the old "theme" key are ignored for exactly
// that reason: they cannot be told apart from a real choice.
const THEME_CHOICE_KEY = 'themeChoice';

function systemTheme() {
  const family = ['ubuntu', 'fedora', 'nixos'].includes(state.app.distro) ? state.app.distro : 'ubuntu';
  return `${family}-${state.app.prefersDark ? 'dark' : 'light'}`;
}

/** Show a theme without saving anything. */
function applyTheme(theme) {
  if (!THEMES.some((t) => t.id === theme)) return;
  state.theme = theme;
  document.body.dataset.theme = theme;
  render();
}

/** A choice from the picker: a theme id, or 'auto' to match the machine again. */
function setTheme(choice) {
  if (choice !== 'auto' && !THEMES.some((t) => t.id === choice)) return;
  state.themeAuto = choice === 'auto';
  try { localStorage.setItem(THEME_CHOICE_KEY, choice); } catch { /* private mode */ }
  applyTheme(state.themeAuto ? systemTheme() : choice);
}

function savedThemeChoice() {
  try {
    const saved = localStorage.getItem(THEME_CHOICE_KEY);
    if (saved && THEMES.some((t) => t.id === saved)) return saved;
  } catch { /* fall through */ }
  return 'auto';
}

function wireShell() {
  for (const b of document.querySelectorAll('.nav-item'))
    b.addEventListener('click', () => setTab(b.dataset.tab));
  for (const b of document.querySelectorAll('[data-win]')) {
    b.addEventListener('click', () => api.windowAction(b.dataset.win));
    if (b.title && !b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title);
  }
  // The profile switcher and the two footer links are divs in the markup:
  // give them a role, a place in the Tab order and Enter / Space.
  for (const [sel, role] of [['#profilePill', 'button'], ['#footRepo', 'link'], ['#footIssue', 'link']]) {
    const n = document.querySelector(sel);
    if (!n) continue;
    n.setAttribute('role', role);
    n.tabIndex = 0;
    if (role === 'button') n.setAttribute('aria-haspopup', 'menu');
    n.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      n.click();
    });
  }
  const side = document.getElementById('sidebar');
  if (side) side.setAttribute('aria-label', 'Pages');
}

// ---------------------------------------------------------------- agent

async function refreshAll() {
  try {
    const session = ed.session;
    const all = await api.call('state.all');
    if (session !== ed.session) return;
    if (all.pages) { edAccept(all.pages); edMigrateLegacy(0); }
    const recovery = all.system && all.system.pageRecovery;
    if (recovery && recovery !== state.system.pageRecovery) {
      // Settings lists every earlier version that is kept and restores one.
      if (confirm(`Dashboard recovery\n\n${recovery}\n\nOpen Settings to see the earlier versions of your pages that are kept?`))
        setTab('settings');
    }
    Object.assign(state, {
      system: all.system || {},
      device: all.device || {},
      ddc: all.ddc || state.ddc,
      screen: all.screen || state.screen,
      touch: all.touch || {},
      sensors: all.sensors || {},
      rules: all.rules || state.rules,
      color: all.color || state.color,
      touchConfig: all.touchConfig || state.touchConfig,
      autoBrightness: all.autoBrightness || state.autoBrightness,
    });
  } catch {
    // Leave the last known state on screen rather than blanking the UI.
  }
  if (typeof loadProfiles === 'function') await loadProfiles();
  // The overlay follows the mode on a fresh connect too, not just on the event.
  // Starting the app already in Ripple mode used to leave the panel with no
  // feedback at all.
  syncRippleOverlay();
  emit();
  render();
}

// The overlay only makes sense while the digitizer is floating and therefore
// driving no pointer.
function syncRippleOverlay() {
  const want = state.touch && state.touch.mode === 'ripple';
  api.ripple(!!want).catch(() => {});
  if (!want && typeof touchUi !== 'undefined') touchUi.points.clear();
}

// A setting the main process could not write (a full disk, a read-only
// folder): say so. Electron puts its own words before the reason.
function notSaved(err) {
  UI.toast(`Not saved: ${String((err && err.message) || err).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')}`, { kind: 'error' });
}

// What belongs to one connection to the agent and must not outlive it:
// page revisions, and every subscription. A restarted agent has forgotten who
// was listening, so a flag left on here would mean never asking again.
function forgetAgentSession() {
  edPages.forget();
  Object.assign(ed, { session: ed.session + 1,
    streaming: false, loading: false, drag: null, sentSensors: null });
  Object.assign(homeUi, { streaming: false, displayAsked: false, display: null });
  // The Touch page subscribes while it is open; drawn again after the
  // reconnect, it subscribes again. Contacts held when the agent went are gone.
  if (typeof touchUi !== 'undefined') { touchUi.subscribed = false; touchUi.points.clear(); }
}

function wireAgent() {
  api.onStatus((st) => {
    const was = state.connected;
    state.connected = st.connected;
    if (st.connected) {
      if (state.agentLostAt && window.UI) UI.toast('Connected to the agent again.');
      state.agentLostAt = 0;
      refreshAll();
    } else {
      if (was) {
        if (!state.agentLostAt) state.agentLostAt = Date.now();
        forgetAgentSession();
        edBump();
      }
      emit(); render();
    }
  });

  api.onEvent((msg) => {
    const d = msg.data || {};
    switch (msg.event) {
      case 'ddc': state.ddc = d; break;
      case 'screen': state.screen = d; break;
      case 'ddcLog':
        state.ddc.log = [...(state.ddc.log || []), d.line].slice(-40);
        break;
      case 'device': state.device = d; break;
      case 'touch':
        state.touch = d;
        syncRippleOverlay();
        break;
      case 'sensors': state.sensors = d; if (window.EdgeWidgets && EdgeWidgets.kit) EdgeWidgets.kit.sample(d); break;
      case 'rules': state.rules = d; break;
      case 'touchConfig': state.touchConfig = d; break;
      case 'autoBrightness': state.autoBrightness = d; break;
      case 'gesture':
        // Shown briefly on the Touch page so a binding can be confirmed
        // without watching a log.
        if (typeof touchUi !== 'undefined') {
          touchUi.lastGesture = { ...d, at: Date.now() };
          if (state.tab === 'touch') render();
        }
        return;
      case 'ui.action':
        // Actions the agent cannot perform itself, because they are windows
        // rather than devices.
        // Page changes are the agent's own now (pages.activate).
        if (d.action === 'dashboard-toggle' && typeof toggleDashboard === 'function') toggleDashboard();
        return;
      case 'focus':
        state.rules = { ...state.rules, focused: d };
        break;
      case 'update': state.update = d; break;
      case 'profiles':
        if (typeof loadProfiles === 'function') loadProfiles();
        return;
      case 'touch.point': {
        // Drives the touch-test card. The ripple overlay is a separate window
        // and receives the same event independently.
        if (typeof touchUi === 'undefined') return;
        if (d.phase === 'end') touchUi.points.delete(d.id);
        else touchUi.points.set(d.id, d);
        if (state.tab === 'touch') render();
        return;
      }
      default: return;
    }
    emit();
    render();
  });
}

// ---------------------------------------------------------------- boot

async function boot() {
  wireShell();
  wireAgent();

  state.app = await api.appInfo();
  try { state.autostart = (await api.autostartGet()).enabled; } catch { /* leave false */ }
  if (state.app.startTheme) {
    // A screenshot run's --edgeline-theme: shown, never saved.
    state.themeAuto = false;
    applyTheme(state.app.startTheme);
  } else {
    const choice = savedThemeChoice();
    state.themeAuto = choice === 'auto';
    applyTheme(state.themeAuto ? systemTheme() : choice);
  }
  api.onSystemTheme((v) => {
    state.app.prefersDark = !!(v && v.prefersDark);
    if (state.themeAuto) applyTheme(systemTheme());
  });
  if (typeof api.onDisplaysChanged === 'function') {
    api.onDisplaysChanged((v) => {
      if (state.app && v && typeof v.edgePresent === 'boolean') {
        state.app.edgePresent = v.edgePresent;
        if ('panel' in v) state.app.panel = v.panel;
        if (typeof screenUi !== 'undefined') screenUi.data = null;
        render();
      }
    });
  }
  if (state.app.startTab) state.tab = state.app.startTab;
  try { applyAppPrefsUi(state.appPrefs = await api.appPrefsGet()); } catch { /* older main */ }
  if (api.onAppPrefs) api.onAppPrefs((p) => { state.appPrefs = p; applyAppPrefsUi(p); if (state.tab === 'settings') render(); });
  // The panel's quick settings can ask for a page of this window.
  if (api.onOpenTab) api.onOpenTab((tab) => { if (document.querySelector(`.nav-item[data-tab="${tab}"]`)) setTab(tab); });
  const st = await api.connected();
  state.connected = st.connected;
  if (st.connected) await refreshAll();
  setTab(state.tab);
}

// Settings that change the control window itself.
function applyAppPrefsUi(p) {
  if (!p) return;
  // On body: the theme's variables live on body[data-theme], which would win over <html>.
  const root = document.body.style;
  if (p.accent) {
    const hex = p.accent.slice(1);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const mix = (k) => `#${[r, g, b].map((c) => Math.round(c + (255 - c) * k).toString(16).padStart(2, '0')).join('')}`;
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-hi', mix(0.25));
    root.setProperty('--on-accent', lum > 0.6 ? '#1a1512' : '#ffffff');
  } else { root.removeProperty('--accent'); root.removeProperty('--accent-hi'); root.removeProperty('--on-accent'); }
  document.body.classList.toggle('compact-sidebar', !!p.compactSidebar);
  // Reduce motion, large touch targets, high contrast (a11y.js, a11y.css).
  if (window.EdgeA11y) EdgeA11y.apply(p);
  for (const b of document.querySelectorAll('#sidebar .nav-item')) if (!b.title) b.title = b.textContent.trim();
  if (window.I18N) I18N.setLang(p.language || 'en');
}

document.addEventListener('DOMContentLoaded', boot);


// The title bar's profile switcher.
function toggleProfileMenu(anchor) {
  const old = document.getElementById('profileMenu');
  if (old) { old.remove(); return; }
  const doc = typeof ed !== 'undefined' ? ed.doc : null;
  const list = ((doc && doc.profiles) || []).filter((p) => p.enabled !== false);
  const menu = el('div', { id: 'profileMenu', class: 'pf-menu' },
    ...list.map((p) => el('button', {
      class: `pf-menu-item${doc.profile === p.id ? ' on' : ''}`, style: `--c:${p.color || 'var(--accent)'}`,
      onclick: () => { menu.remove(); if (typeof pfRun === 'function') pfRun(p.id); },
    }, el('i', { class: p.icon || 'fa-solid fa-layer-group' }), el('span', {}, p.name),
      el('span', { class: 'pf-menu-n' }, String(p.pages.length)))),
    el('button', { class: 'pf-menu-item manage', onclick: () => { menu.remove(); setTab('profiles'); } },
      el('i', { class: 'fa-solid fa-sliders' }), el('span', {}, 'Manage profiles…')));
  const r = anchor.getBoundingClientRect();
  menu.style.top = `${r.bottom + 6}px`;
  menu.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  document.body.append(menu);
  setTimeout(() => document.addEventListener('click', function off(e) {
    if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('click', off); }
  }), 0);
}
