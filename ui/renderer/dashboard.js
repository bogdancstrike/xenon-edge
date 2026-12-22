// EdgeLine: the dashboard that lives on the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Authored at exactly 2560x720, the panel's own size, and scaled to fill the
// window. It renders the active page of pages.json (owned by the agent) with
// the shared widget library, and re-renders when the agent says something
// changed.
//
// Two modes. On the panel it talks to the agent. With ?preview it is the
// layout editor's live preview, inside an iframe of the control window: it
// never talks to anything, and draws whatever page and readings the editor
// posts to it, so the editor shows exactly what the panel would.
'use strict';

const W = window.EdgeWidgets;
const board = document.getElementById('board');
const offline = document.getElementById('offline');
const PREVIEW = new URLSearchParams(location.search).has('preview');
const api = PREVIEW ? null : window.edgeline;

let sensors = {};
let pagesDoc = { pages: [], active: '' };
let ddc = null;
let profiles = null;
let liveTimer = 0;
let tileEls = new Map();
let previewPage = null;

// --------------------------------------------------------------- plugins

// Requests from plugin tiles go to the main process; in the editor's preview
// the window around it relays them.
const PF = W.pluginFrames;
const rpcWaits = new Map();
let rpcNext = 1;
PF.hostRpc = PREVIEW
  ? (id, tile, op, args) => new Promise((resolve) => {
    const rid = rpcNext++;
    rpcWaits.set(rid, resolve);
    parent.postMessage({ type: 'plugin-rpc', rid, id, tile, op, args }, '*');
    setTimeout(() => { if (rpcWaits.has(rid)) { rpcWaits.delete(rid); resolve({ ok: false, error: 'timed out' }); } }, 20000);
  })
  : (id, tile, op, args) => api.pluginRpc(id, tile, op, args);
PF.disable = PREVIEW ? null : (id) => api.pluginDisable(id);

// ------------------------------------------------------------ web feeds

// Named feeds (currency, weather, …) come from the main process, which decides
// what is fresh (feed-store.js) and says in _feed how the answer stands and
// when to ask again. This window only remembers what it was told.
let previewFeeds = {};
const feedCache = new Map();   // key -> { value, askAt, fresh, pending }
const feedKey = (name, params) => `${name}|${JSON.stringify(params || {})}`;
function feed(name, params) {
  const key = feedKey(name, params);
  if (PREVIEW) {
    if (!(key in previewFeeds)) { previewFeeds[key] = null; parent.postMessage({ type: 'need-feed', name, params, key }, '*'); }
    return previewFeeds[key];
  }
  let e = feedCache.get(key);
  if (!e) feedCache.set(key, e = { value: null, askAt: 0, fresh: false, pending: false });
  if (!e.pending && Date.now() >= e.askAt) {
    e.pending = true;
    const fresh = e.fresh;
    e.fresh = false;
    Promise.resolve(api.feed(name, params, { fresh })).catch((err) => ({ ok: false, error: (err && err.message) || String(err) })).then((value) => {
      e.value = value;
      e.askAt = Date.now() + ((value && value._feed && value._feed.next) || 60000);
      e.pending = false;
      render();
    });
  }
  return e.value;
}
function feedMeta(name, params) {
  const e = feedCache.get(feedKey(name, params));
  const f = e && e.value && e.value._feed;
  return f && f.at ? { at: f.at, offline: f.failed, stale: Date.now() - f.at > f.stale } : null;
}
// "Try again" on a tile: past every cache, to the source.
function feedRetry(name, params) {
  const key = feedKey(name, params);
  if (PREVIEW) { previewFeeds[key] = null; parent.postMessage({ type: 'need-feed', name, params, key, fresh: true }, '*'); render(); return; }
  const e = feedCache.get(key);
  if (e && !e.pending) { e.askAt = 0; e.fresh = true; render(); }
}
// The weather tiles' feed, by city.
const weatherParams = (city, units) => ({ city: (city || '').trim().toLowerCase(), units });
const weather = (city, units) => feed('weather', weatherParams(city, units));
const weatherRetry = (city, units) => feedRetry('weather', weatherParams(city, units));
const weatherMeta = (city, units) => feedMeta('weather', weatherParams(city, units));

// ----------------------------------------------------------- launcher icons

// App icons and site favicons, fetched once per key by the main process (or,
// in the editor's preview, by the window around it).
let previewIcons = {};
const iconCache = new Map();
let iconRenderQueued = false;
function icon(key) {
  if (PREVIEW) {
    if (!(key in previewIcons)) { previewIcons[key] = null; parent.postMessage({ type: 'need-icon', key }, '*'); }
    return previewIcons[key];
  }
  if (iconCache.has(key)) return iconCache.get(key);
  iconCache.set(key, null);
  api.launcherIcon(key).then((data) => {
    iconCache.set(key, data || null);
    if (data && !iconRenderQueued) { iconRenderQueued = true; setTimeout(() => { iconRenderQueued = false; render(); }, 150); }
  }).catch(() => {});
  return null;
}

// --------------------------------------------------------------- actions

function panelError(error) {
  let box = document.getElementById('panelError');
  if (!box) {
    box = document.createElement('div');
    box.id = 'panelError';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  box.textContent = error.message || String(error);
  clearTimeout(box.timer);
  box.timer = setTimeout(() => box.remove(), 6000);
}

// The panel's edits of the pages (a tile's own settings, arranging, the shade,
// the page menu) all go through this one writer (pages-doc.js).
const Pages = PagesDoc.create({ call: (m, p) => api.call(m, p) });
window.Pages = Pages;
async function setTileProps(tile, patch, owner) {
  const r = await Pages.setTileProps(owner, tile, patch);
  if (r.error) panelError(new Error(r.error));
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

// Input lock (M2): in Theme mode the panel can ignore the desktop mouse, so a
// pointer drifting onto the Edge cannot press anything. Touch still works:
// its clicks are synthetic (not isTrusted), and touch on plugin frames is
// injected while body.injecting is set. Without the GNOME companion the
// pointer is not kept out, only its clicks are dropped.
function applyInputLock() {
  if (PREVIEW) return;
  const page = (pagesDoc.pages || []).find((p) => p.id === pagesDoc.active);
  document.body.classList.toggle('input-locked', !!(W.inputLockFor && W.inputLockFor(pagesDoc, page)));
}
if (!PREVIEW) {
  const swallow = (e) => {
    if (!e.isTrusted || !document.body.classList.contains('input-locked') || document.body.classList.contains('injecting')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'])
    window.addEventListener(t, swallow, { capture: true, passive: false });
}

// Page dots: a moment's reminder of where this page sits in the running
// profile, after any page change (swipe, menu, hotkey, rotation).
let dotsTimer = null;
function showPageDots() {
  if (PREVIEW) return;
  const ids = W.runningPages ? W.runningPages(pagesDoc) : (pagesDoc.pages || []).map((p) => p.id);
  if (ids.length < 2) return;
  let box = document.getElementById('pageDots');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pageDots';
    document.body.append(box);
  }
  const names = new Map((pagesDoc.pages || []).map((p) => [p.id, p.name]));
  box.replaceChildren(
    ...ids.map((id) => { const d = document.createElement('i'); if (id === pagesDoc.active) d.className = 'on'; return d; }),
    Object.assign(document.createElement('span'), { textContent: names.get(pagesDoc.active) || '' }));
  box.classList.add('show');
  clearTimeout(dotsTimer);
  dotsTimer = setTimeout(() => box.classList.remove('show'), 1600);
}

function act(kind, payload, tile, owner = pagesDoc.active) {
  if (PREVIEW) return Promise.resolve({ ok: true, preview: true });
  const call = (m, p) => api.call(m, p).catch(panelError);
  switch (kind) {
    case 'media': call('media.control', typeof payload === 'object' ? payload : { action: payload }); break;
    case 'notifications-clear': call('notifications.clear'); break;
    case 'ddc': call('ddc.set', payload); break;
    case 'page': call('pages.activate', { id: payload }); break;
    case 'mode': call('mode.toggle', { mode: payload }); break;
    case 'profile': call('profiles.apply', { name: payload }).then(refreshProfiles); break;
    case 'launch': return api.launch(payload).catch((err) => ({ ok: false, error: err.message }));
    case 'http': return api.httpRequest(payload).catch((err) => ({ ok: false, error: err.message }));
    case 'page-step': call('pages.activate', { step: payload }); break;
    case 'bright-step': {
      const v = ddc && ddc.values && ddc.values['10'];
      if (!v || !(v.max > 0)) break;
      const next = Math.max(0, Math.min(v.max, Math.round(v.value + payload * v.max / 100)));
      call('ddc.set', { code: 0x10, value: next });
      break;
    }
    case 'props': return setTileProps(tile, payload, owner);
    case 'system': return systemAction(payload);
    case 'notify-dismiss': call('notifications.dismiss', { id: payload }); break;
    case 'companion-enable': call('companion.enable'); break;
    default: break;
  }
}

// ---------------------------------------------------------------- render

function fit() {
  // On the Edge (and bar displays close to 32:9) fill both axes rather than
  // letterboxing: the artboard already has the panel's proportions, and
  // letterboxing turned a pixel's difference into a visible band. On any
  // other shape (a 16:9 monitor, a window) one scale for both axes, centred,
  // so tiles keep their proportions instead of stretching.
  const A = W.artboardOf(activePage());
  let sx = window.innerWidth / A.w;
  let sy = window.innerHeight / A.h;
  if (!(sx > 0) || !(sy > 0)) { sx = 1; sy = 1; }
  let left = 0, top = 0;
  if (Math.abs(sx / sy - 1) > 0.04) {
    const k = Math.min(sx, sy);
    left = Math.round((window.innerWidth - A.w * k) / 2);
    top = Math.round((window.innerHeight - A.h * k) / 2);
    sx = sy = k;
  }
  board.style.setProperty('--sx', String(sx));
  board.style.setProperty('--sy', String(sy));
  board.style.left = `${left}px`;
  board.style.top = `${top}px`;
}

// Landscape or portrait: Settings › Panel can fix it; on Automatic the shape
// of this window decides, so turning the Edge in Settings › Displays (which
// turns the window with it) re-lays every page out for portrait.
let orientPref = 'auto';
function panelOrientation() {
  if (orientPref === 'landscape' || orientPref === 'portrait') return orientPref;
  return window.innerHeight > window.innerWidth * 1.15 ? 'portrait' : 'landscape';
}
let lastOrient = '';
function noteOrientation() {
  const o = panelOrientation();
  document.body.classList.toggle('portrait', o === 'portrait');
  if (!PREVIEW && o !== lastOrient && api.panelOrientation) api.panelOrientation(o);
  lastOrient = o;
}

function activePage() {
  if (PREVIEW) return previewPage;
  const page = (pagesDoc.pages || []).find((p) => p.id === pagesDoc.active) || (pagesDoc.pages || [])[0] || null;
  return W.viewFor(page, panelOrientation());
}

function ctx() {
  return { s: sensors, preview: PREVIEW, act, extra: { ddc, profiles, pages: pagesDoc, weather, weatherRetry, weatherMeta, icon, feed, feedMeta, feedRetry, system, notes, activity } };
}

// ------------------------------------------------------- desktop integrations
// network, power, audio, ... from the agent's SystemHub: read when a page
// needs them, kept fresh by <domain>.changed events while it is shown.
let system = {};
let notes = null;          // the full notification list (notifications.list)
let activity = null;       // time per app (activity.get), for the Time Tracker
let lastSystem = '';
function watchSystem(page) {
  // The mute indicator needs the microphone on every page.
  const domains = [...new Set([...W.pageSystem(page), ...(window.MuteIndicator && MuteIndicator.wants() ? ['audio'] : [])])];
  const key = domains.join(',');
  if (key === lastSystem) return;
  lastSystem = key;
  const agentDomains = domains.filter((d) => W.SYSTEM_DOMAINS.includes(d));
  if (api.systemWatch) api.systemWatch(agentDomains).catch(() => {});
  for (const d of agentDomains) {
    api.call(`${d}.getStatus`).then((st) => { system = { ...system, [d]: st }; PF.push({ system: { [d]: st } }); if (d === 'audio' && window.MuteIndicator) MuteIndicator.update(st); render(); }).catch(() => {});
  }
  if (domains.includes('notifications')) api.call('notifications.list').then((n) => { notes = n; render(); }).catch(() => {});
  if (domains.includes('activity')) api.call('activity.get', { days: 7 }).then((a) => { activity = a; render(); }).catch((e) => { activity = { error: String((e && e.message) || e) }; render(); });
}
// Actions on those domains: { method: 'network.setWifiEnabled', params }.
// Resolves { ok, error?, result? } so a tile can say what went wrong.
const SYSTEM_ACTION = new RegExp(`^(${['network', 'power', 'bluetooth', 'audio', 'services', 'storage', 'session', 'desktop', 'windows'].join('|')})\\.(?!getStatus$)[A-Za-z]{2,40}$`);
function systemAction(p) {
  const method = p && String(p.method || '');
  if (!SYSTEM_ACTION.test(method)) return Promise.resolve({ ok: false, error: 'not a desktop action' });
  return api.call(method, p.params || {}).then((result) => ({ ok: true, result }))
    .catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
}

let lastNeeds = '';
// When the page changes (not on every tick), its tiles come in with a short
// stagger, so a new page reads as arriving rather than blinking into place.
let shownPageId = '';
let enterTimer = 0;
function render() {
  // A slider under a finger or the mouse: redraw when it is let go.
  if (W.kit.sliding) { renderHeld = true; return; }
  // Arranging on the panel (panel-arrange.js): the page stands still, unless
  // it was changed under it (a swipe, the page menu), which ends arranging.
  if (W.panelArranging) {
    if (window.EdgeArrange && pagesDoc.active !== window.EdgeArrange.pageId) { window.EdgeArrange.leave(); return; }
    renderHeld = true;
    return;
  }
  noteOrientation();
  // A tile opened full screen (panel-focus.js) is this page with that one
  // tile moved and resized.
  const page = window.EdgeFocus ? EdgeFocus.page(activePage()) : activePage();
  fit();
  W.applySkin(document.documentElement, page);
  const entering = !!page && page.id !== shownPageId && shownPageId !== '';
  shownPageId = page ? page.id : '';
  tileEls = W.renderPage(board, page, ctx());
  if (window.EdgeFocus) EdgeFocus.sync(tileEls);
  // A tile set to red alert has crossed its line: the whole panel says so.
  document.body.classList.toggle('red-alert', !!board.querySelector('.card.al-red'));
  if (entering && !document.body.classList.contains('reduce-motion')) {
    board.classList.remove('tiles-enter');
    void board.offsetWidth;
    board.classList.add('tiles-enter');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => board.classList.remove('tiles-enter'), 1400);
  }
  const live = W.liveInterval(page);
  clearInterval(liveTimer);
  liveTimer = live ? setInterval(renderLive, live) : 0;
  if (!PREVIEW) {
    const needs = JSON.stringify(W.pageNeeds(page));
    if (needs !== lastNeeds) {
      lastNeeds = needs;
      startStream();
    }
    watchSystem(page);
  }
}
let renderHeld = false;
window.addEventListener('slider-release', () => { if (renderHeld) { renderHeld = false; render(); } });

// Only the tiles that asked for a faster refresh, between full renders.
function renderLive() {
  // Arranging on the panel: tiles stand still. A fast-ticking tile (a timer,
  // a stopwatch) redrawn here lost its dashed cover and its − button.
  if (W.panelArranging) return;
  const page = window.EdgeFocus ? EdgeFocus.page(activePage()) : activePage();
  if (!page) return;
  // A save belongs to this page, also when another is shown by the time it is sent.
  const c = { ...ctx(), page, act: (kind, payload, tile) => act(kind, payload, tile, page.id) };
  for (const t of page.tiles) {
    const def = W.registry[t.plugin];
    const el = tileEls.get(t.id);
    if (def && def.live && el) W.renderTile(el, t, c);
  }
}

// ----------------------------------------------------------------- agent

async function refreshProfiles() {
  try { profiles = await api.call('profiles.list'); } catch { /* next time */ }
}

async function startStream() {
  try {
    const needs = W.pageNeeds(activePage());
    // The panel is the whole point of the sensor stream, so it is started here
    // rather than left to whichever window happens to be open.
    await api.call('sensors.stream', { enabled: true, intervalMs: 1000, processes: !!needs.processes });
  } catch { /* the status handler retries on reconnect */ }
}

async function start() {
  try {
    const all = await api.call('state.all');
    sensors = all.sensors || {};
    if (all.pages) pagesDoc = all.pages;
    if (window.EdgePager && pagesDoc.active) window.EdgePager.active = pagesDoc.active;
    // Gestures bound on the Touch page win over the panel's own.
    window.edgeTouchBindings = (all.touchConfig && all.touchConfig.gestures && all.touchConfig.gestures.bindings) || {};
    W.kit.sample(sensors);
    ddc = await api.call('ddc.state').catch(() => null);
    PF.setList(await api.pluginsList().catch(() => []));
    PF.push({ sensors, pages: pagesDoc, ddc });
    if (!PREVIEW) {
      for (const topic of window.EdgeWidgets.pluginFrames.providerTopics) {
        const st = await api.providerState(topic).catch(() => null);
        if (st) PF.push({ providers: { [topic]: st } });
      }
    }
    await refreshProfiles();
    lastNeeds = '';
    lastSystem = '';   // a (re)connected agent: read and watch again
  } catch { /* the status handler will retry on reconnect */ }
  render();
  applyInputLock();
}

if (PREVIEW) {
  document.body.classList.add('preview');
  offline.classList.remove('show');
  // The editor posts the page being edited and the readings to draw it with.
  window.addEventListener('message', (e) => {
    if (e.source !== parent) return;
    const m = e.data || {};
    if (m.type === 'state') {
      if (m.sensors) { sensors = m.sensors; if (m.sample) W.kit.sample(sensors); }
      if ('page' in m) previewPage = m.page;
      if (m.pages) pagesDoc = m.pages;
      if (m.ddc) ddc = m.ddc;
      if (m.profiles) profiles = m.profiles;
      if (m.system) system = m.system;
      if (m.notes) notes = m.notes;
      if (m.activity) activity = m.activity;
      if (m.feeds) previewFeeds = { ...previewFeeds, ...m.feeds };
      if (m.icons) previewIcons = { ...previewIcons, ...m.icons };
      if (m.plugins) PF.setList(m.plugins);
      PF.push({ sensors, pages: pagesDoc, ddc });
      if (m.providers) PF.push({ providers: m.providers });
      render();
    } else if (m.type === 'plugin-reply') {
      const done = rpcWaits.get(m.rid);
      if (done) { rpcWaits.delete(m.rid); done(m.result); }
    }
  });
  parent.postMessage({ type: 'preview-ready' }, '*');
} else {
  api.onEvent((msg) => {
    if (msg.event === 'sensors') {
      sensors = msg.data;
      W.kit.sample(sensors);
      W.sampleEnergy?.(sensors, pagesDoc);
      PF.push({ sensors });
      render();
    } else if (msg.event === 'pages') {
      const was = pagesDoc && pagesDoc.active;
      pagesDoc = msg.data;
      PF.push({ pages: pagesDoc });
      render();
      applyInputLock();
      if (was && pagesDoc.active !== was) {
        showPageDots();
        if (window.EdgePager) window.EdgePager.arrived(was, pagesDoc.active, W.runningPages ? W.runningPages(pagesDoc) : []);
      }
    } else if (msg.event === 'ddc') {
      ddc = msg.data;
      PF.push({ ddc });
    } else if (msg.event === 'activity') {
      activity = msg.data;
      if (lastSystem.split(',').includes('activity')) render();
    } else if (msg.event === 'notifications') {
      notes = msg.data;
      if (lastSystem.split(',').includes('notifications')) render();
    } else if (typeof msg.event === 'string' && msg.event.endsWith('.changed')) {
      const d = msg.event.slice(0, -8);
      if (W.SYSTEM_DOMAINS.includes(d)) {
        system = { ...system, [d]: msg.data };
        PF.push({ system: { [d]: msg.data } });
        if (d === 'audio' && window.MuteIndicator) MuteIndicator.update(msg.data);
        if (lastSystem.split(',').includes(d)) render();
      }
    }
  });
  api.onPluginsChanged((list) => { PF.setList(list); render(); });
  api.onProviderTopic((m) => { if (m && m.topic) PF.push({ providers: { [m.topic]: m.data } }); });
  api.onStatus((st) => {
    offline.classList.toggle('show', !st.connected);
    if (st.connected) start();
  });
  // The clock has to tick even when no sensor event arrives.
  setInterval(() => { if (!sensors || !sensors.uptimeSec) render(); }, 1000);
  setInterval(refreshProfiles, 30000);
  start();
}

window.addEventListener('resize', () => { fit(); render(); });
fit();

// ---------------------------------------------------------------- settings
// What the Settings page changes on the panel: page cycling, dimming when
// idle and at night, burn-in shift, the mouse pointer, tap sounds, motion.
const dashPrefs = (() => {
  let p = {};
  let lastActive = Date.now(), rotateAt = 0, shiftAt = 0, audio = null;
  const dim = document.createElement('div');
  dim.id = 'dash-dim';
  const minutesOf = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  function nightNow() {
    const d = new Date(), t = d.getHours() * 60 + d.getMinutes();
    const a = minutesOf(p.nightFrom), z = minutesOf(p.nightTo);
    return a <= z ? t >= a && t < z : t >= a || t < z;
  }
  function dimTick() {
    let o = 0;
    if (p.idleDimMin && Date.now() - lastActive > p.idleDimMin * 60000) o = 1 - (p.idleDimLevel || 35) / 100;
    if (p.nightDim && nightNow()) o = Math.max(o, 1 - (p.nightLevel || 55) / 100);
    dim.style.opacity = o.toFixed(2);
  }
  function activity() {
    lastActive = Date.now();
    if (p.rotateSec) rotateAt = Math.max(rotateAt, Date.now() + 60000);
    dimTick();
  }
  function click() {
    if (!p.tapSound) return;
    try {
      audio = audio || new AudioContext();
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(1800, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.04);
      g.gain.setValueAtTime(0.25 * ((p.tapVolume == null ? 40 : p.tapVolume) / 100), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.07);
    } catch { /* no audio */ }
  }
  // Animated backgrounds stop while nobody can see them or when asked to.
  let onBattery = false;
  function bgTick() {
    const motion = p.bgMotion || 'battery';
    // Thumbnails (page strip, template gallery) are small previews: keep them still.
    const thumb = PREVIEW && window.innerWidth < 600;
    W.setBackgroundsPaused(document.hidden || thumb || (window.EdgeA11y ? EdgeA11y.reducedMotion() : p.reduceMotion === true) || motion === 'off' || (motion === 'battery' && onBattery));
  }
  document.addEventListener('visibilitychange', bgTick);
  window.addEventListener('resize', bgTick);
  // "Follow the system" changed with the desktop setting.
  if (window.EdgeA11y) EdgeA11y.onChange = bgTick;
  bgTick();
  if (navigator.getBattery) {
    navigator.getBattery().then((b) => {
      const upd = () => { onBattery = !b.charging; bgTick(); };
      b.addEventListener('chargingchange', upd); upd();
    }).catch(() => {});
  }
  function apply(next) {
    p = next || {};
    if (window.I18N) I18N.setLang(p.language || 'en');
    // Reduce motion, large targets, minimum text size, high contrast: classes
    // on the root element (a11y.js). Before bgTick, which asks about motion.
    if (window.EdgeA11y) EdgeA11y.apply(p, { textFloor: true });
    bgTick();
    if ((p.panelOrientation || 'auto') !== orientPref) { orientPref = p.panelOrientation || 'auto'; render(); }
    document.body.classList.toggle('hide-cursor', !!p.hideCursor);
    document.body.classList.toggle('has-shade-gear', !!p.shadeGear);
    // A changed indicator mode may add or drop the audio watch.
    if (window.MuteIndicator && MuteIndicator.setMode(p.muteIndicator || 'pill')) { lastSystem = ''; render(); }
    if (!p.pixelShift) document.body.style.transform = '';
    rotateAt = Date.now() + (p.rotateSec || 0) * 1000;
    dimTick();
  }
  return {
    init() {
      document.body.append(dim);
      api.appPrefsGet().then(apply).catch(() => {});
      api.onAppPrefs(apply);
      api.onEvent((msg) => {
        if (msg.event !== 'touch.point') return;
        activity();
        if (msg.data && msg.data.phase === 'begin') click();
      });
      for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(ev, activity, { passive: true, capture: true });
      setInterval(() => {
        dimTick();
        if (p.rotateSec && Date.now() >= rotateAt && !W.panelArranging) {
          rotateAt = Date.now() + p.rotateSec * 1000;
          const due = rotateAt;
          api.pageRulesStatus().then((st) => {
            if (due === rotateAt && !st.held && !st.manual && !W.panelArranging) act('page-step', 1);
          }).catch(() => {});
        }
        if (p.pixelShift && Date.now() >= shiftAt) {
          shiftAt = Date.now() + 180000;
          const r = () => Math.round(Math.random() * 4 - 2);
          document.body.style.transform = `translate(${r()}px, ${r()}px)`;
        }
      }, 1000);
    },
  };
})();

if (PREVIEW && window.EdgeA11y) {
  // A preview shows what the panel would: it takes the accessibility settings
  // of the window around it, which also hands it later changes.
  let outer = null;
  try { outer = window.parent !== window && window.parent.EdgeA11y ? window.parent.EdgeA11y.prefs : null; } catch { /* not same-origin */ }
  EdgeA11y.apply(outer || {}, { textFloor: true });
}
if (!PREVIEW) dashPrefs.init();
else if (window.I18N) {
  // Previews (the editor, thumbnails) take the interface language of the window around them.
  try { if (window.parent !== window && window.parent.I18N) I18N.setLang(window.parent.I18N.lang); } catch { /* not same-origin */ }
}
