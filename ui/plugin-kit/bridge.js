// EdgeLine plugin bridge, api 1: injected first into every plugin page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The page runs in a sandboxed iframe with an opaque origin and no network.
// Everything it can reach goes through window.edgeline, which talks to the
// host over a private MessagePort handed over once by the parent frame.
(function () {
  'use strict';
  if (window.edgeline) return;
  var boot = window.__edgelineBoot || {};
  var port = null;
  var queue = [];
  var nextId = 1;
  var waits = new Map();
  var subs = new Map();
  var last = new Map();
  var state = { props: {}, theme: {}, slot: { w: 0, h: 0, cols: 0, rows: 0, size: 'M', orientation: 'landscape' }, visible: true, preview: false, ready: false };
  var listeners = { props: [], theme: [], slot: [], visible: [], ready: [], storage: [] };

  function send(m) { if (port) port.postMessage(m); else if (queue.length < 500) queue.push(m); }
  function request(m) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      waits.set(id, { resolve: resolve, reject: reject });
      m.id = id;
      send(m);
    });
  }
  function fire(kind, v) {
    listeners[kind].forEach(function (cb) { try { cb(v); } catch (e) { console.error(e); } });
  }
  // The host's Settings › Accessibility arrive with the theme (motion,
  // targets, contrast, min-text). They become classes on the root element,
  // the same names the host's own windows use, so the kit's style sheet and a
  // plugin's own can follow them:
  //   html.reduce-motion  html.a11y-large-targets  html.a11y-high-contrast
  //   --edgeline-min-text: the smallest text size asked for (0px = none)
  function applyA11y(t) {
    var cl = document.documentElement.classList;
    cl.toggle('reduce-motion', t.motion === 'reduce');
    cl.toggle('a11y-large-targets', t.targets === 'large');
    cl.toggle('a11y-high-contrast', t.contrast === 'more');
    cl.toggle('a11y-min-text', !!t['min-text'] && t['min-text'] !== '0px');
    if (document.body) document.body.classList.toggle('reduce-motion', t.motion === 'reduce');
  }
  function applyTheme(t) {
    var st = document.documentElement.style;
    applyA11y(t || {});
    if (t && (t.scheme === 'light' || t.scheme === 'dark')) st.colorScheme = t.scheme;
    Object.keys(t || {}).forEach(function (k) {
      if (/^[a-z0-9-]+$/i.test(k)) st.setProperty('--edgeline-' + k, String(t[k]));
    });
  }

  function onMessage(e) {
    var m = e.data || {};
    switch (m.t) {
      case 'init':
        state.props = m.props || {}; state.theme = m.theme || {}; state.slot = m.slot || state.slot;
        state.visible = m.visible !== false; state.preview = !!m.preview; state.ready = true;
        applyTheme(state.theme);
        document.documentElement.classList.toggle('edgeline-preview', state.preview);
        fire('props', state.props); fire('theme', state.theme); fire('slot', state.slot); fire('ready', api);
        break;
      case 'props': state.props = m.props || {}; fire('props', state.props); break;
      case 'theme': state.theme = m.theme || {}; applyTheme(state.theme); fire('theme', state.theme); break;
      case 'slot': state.slot = m.slot || state.slot; fire('slot', state.slot); break;
      case 'visible': state.visible = !!m.visible; fire('visible', state.visible); break;
      case 'storage': fire('storage', { key: m.key === undefined ? null : m.key }); break;
      case 'topic': {
        last.set(m.topic, m.data);
        (subs.get(m.topic) || []).forEach(function (cb) { try { cb(m.data); } catch (err) { console.error(err); } });
        break;
      }
      case 'reply': {
        var w = waits.get(m.id);
        if (!w) break;
        waits.delete(m.id);
        if (m.ok) w.resolve(m.value); else w.reject(new Error(m.error || 'failed'));
        break;
      }
      default: break;
    }
  }

  // A tap on plain ground (not a button, link, field or slider, nor anything
  // that asks for clicks or looks clickable) is told to the dashboard, which
  // opens the tile full screen. The page's own controls keep their taps.
  var CONTROLS = 'button, a, input, select, textarea, label, summary, canvas, video, [role="button"], [role="slider"], [role="tab"], [role="switch"], [role="checkbox"], [role="link"], [role="menuitem"], [contenteditable], [data-own-tap], .btn, .tappable, .slider, .toggle';
  var addListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (type === 'click' && this instanceof Element && this !== document.documentElement && this !== document.body) this._tapsClick = true;
    return addListener.call(this, type, fn, opts);
  };
  var down = null;
  addListener.call(document, 'pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  addListener.call(document, 'click', function (e) {
    if (e.defaultPrevented || state.preview) return;
    if (down && (Math.abs(e.clientX - down.x) > 14 || Math.abs(e.clientY - down.y) > 14 || Date.now() - down.t > 600)) return;
    var t = e.target;
    if (!t || !t.closest || t.closest(CONTROLS)) return;
    for (var n = t; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n._tapsClick || typeof n.onclick === 'function' || getComputedStyle(n).cursor === 'pointer') return;
    }
    send({ t: 'tap' });
  });

  window.addEventListener('message', function (e) {
    if (port || e.source !== window.parent) return;
    var d = e.data;
    if (!d || d.type !== 'edgeline-connect' || !e.ports || !e.ports[0]) return;
    port = e.ports[0];
    port.onmessage = onMessage;
    queue.splice(0).forEach(function (m) { port.postMessage(m); });
  });

  var api = {
    api: '1',
    id: boot.id || '',
    tile: boot.tile || '',
    // Live data. Returns an unsubscribe function. The callback also gets the
    // last value at once if one has arrived.
    subscribe: function (topic, cb) {
      topic = String(topic);
      if (!subs.has(topic)) { subs.set(topic, []); send({ t: 'sub', topic: topic }); }
      subs.get(topic).push(cb);
      if (last.has(topic)) { try { cb(last.get(topic)); } catch (e) { console.error(e); } }
      return function () {
        var l = subs.get(topic) || [];
        var i = l.indexOf(cb);
        if (i >= 0) l.splice(i, 1);
        if (!l.length) { subs.delete(topic); send({ t: 'unsub', topic: topic }); }
      };
    },
    call: function (action, params) { return request({ t: 'call', action: String(action), params: params || {} }); },
    props: function () { return state.props; },
    onProps: function (cb) { listeners.props.push(cb); if (state.ready) cb(state.props); },
    theme: function () { return state.theme; },
    onTheme: function (cb) { listeners.theme.push(cb); if (state.ready) cb(state.theme); },
    slot: function () { return state.slot; },
    onSlot: function (cb) { listeners.slot.push(cb); if (state.ready) cb(state.slot); },
    visible: function () { return state.visible; },
    onVisibility: function (cb) { listeners.visible.push(cb); },
    isPreview: function () { return state.preview; },
    ready: function (cb) {
      if (cb) { if (state.ready) cb(api); else listeners.ready.push(cb); return undefined; }
      return new Promise(function (r) { if (state.ready) r(api); else listeners.ready.push(r); });
    },
    storage: {
      get: function (k) { return request({ t: 'rpc', op: 'storage', args: { op: 'get', key: k } }); },
      set: function (k, v) { return request({ t: 'rpc', op: 'storage', args: { op: 'set', key: k, value: v } }); },
      del: function (k) { return request({ t: 'rpc', op: 'storage', args: { op: 'del', key: k } }); },
      keys: function () { return request({ t: 'rpc', op: 'storage', args: { op: 'keys' } }); },
      // Fires when this tile's data changed in another window (the editor's
      // preview and the panel share it), with the key that changed.
      onChange: function (cb) { listeners.storage.push(cb); },
    },
    fetch: function (url, init) { return request({ t: 'rpc', op: 'fetch', args: { url: String(url), init: init || {} } }); },
    secrets: {
      has: function (n) { return request({ t: 'rpc', op: 'secret', args: { op: 'has', name: n } }); },
      set: function (n, v) { return request({ t: 'rpc', op: 'secret', args: { op: 'set', name: n, value: v } }); },
      clear: function (n) { return request({ t: 'rpc', op: 'secret', args: { op: 'clear', name: n } }); },
    },
    toast: function (msg, opts) { send({ t: 'toast', msg: String(msg).slice(0, 200), timeoutMs: (opts && opts.timeoutMs) || 3000 }); },
    openExternal: function (url) { return request({ t: 'rpc', op: 'open', args: { url: String(url) } }); },
    log: function (level, msg) { send({ t: 'log', level: level, msg: String(msg) }); },
  };
  // The desktop integrations: edgeline.system.<domain>.status(),
  // .watch(cb) (returns an unsubscribe function) and any action of the
  // domain by name, e.g. edgeline.system.network.setWifiEnabled({ enabled: false }).
  // Needs the topic:system.<domain> permission to read and
  // action:system.<domain>.control to change anything.
  var SYSTEM = ['network', 'power', 'bluetooth', 'audio', 'services', 'storage', 'session', 'desktop', 'printers'];
  function systemDomain(domain) {
    var run = function (action, params) {
      return request({ t: 'rpc', op: 'system', args: { domain: domain, action: action, params: params || {} } });
    };
    var base = {
      status: function () { return run('getStatus'); },
      watch: function (cb) {
        var stop = api.subscribe('system.' + domain, cb);
        // The editor's previews get no live feed: one read fills them in.
        if (!last.has('system.' + domain)) run('getStatus').then(function (v) { if (!last.has('system.' + domain)) cb(v); }, function () {});
        return stop;
      },
      call: run,
    };
    return typeof Proxy === 'function' ? new Proxy(base, {
      get: function (t, k) {
        if (k in t || typeof k !== 'string') return t[k];
        return function (params) { return run(k, params); };
      },
    }) : base;
  }
  api.system = {};
  SYSTEM.forEach(function (d) { api.system[d] = systemDomain(d); });
  Object.freeze(api.system);
  window.edgeline = Object.freeze(api);

  // Errors and blocked requests go to the plugin's log in the Plugins page.
  ['warn', 'error'].forEach(function (level) {
    var orig = console[level];
    console[level] = function () {
      try { send({ t: 'log', level: level, msg: Array.prototype.map.call(arguments, String).join(' ') }); } catch (e) { /* ignore */ }
      return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (e) {
    send({ t: 'log', level: 'error', msg: (e.message || 'error') + (e.filename ? ' (' + e.filename.replace(/^edgeline-plugin:\/\/[^/]+\//, '') + ':' + e.lineno + ')' : '') });
  });
  window.addEventListener('unhandledrejection', function (e) {
    send({ t: 'log', level: 'error', msg: 'unhandled: ' + (e.reason && e.reason.message || e.reason) });
  });
  document.addEventListener('securitypolicyviolation', function (e) {
    send({ t: 'violation', msg: 'blocked ' + e.effectiveDirective + ': ' + (e.blockedURI || 'inline') });
  });
  // No peer-to-peer either (the window also refuses non-proxied UDP).
  ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate'].forEach(function (k) {
    try { Object.defineProperty(window, k, { value: undefined, configurable: false, writable: false }); } catch (e) { /* ignore */ }
  });
  window.open = function () { send({ t: 'violation', msg: 'blocked window.open; use edgeline.openExternal' }); return null; };

  // A heartbeat, so the host can tell a busy loop from a quiet plugin.
  setInterval(function () { send({ t: 'beat' }); }, 1000);
  try {
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (en) { if (en.duration > 200) send({ t: 'long', ms: Math.round(en.duration) }); });
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) { /* not supported */ }
}());
