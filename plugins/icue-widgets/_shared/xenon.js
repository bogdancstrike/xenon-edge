/* Xenon Edge widget runtime - settings, theming, sizing, companion client, UI helpers.
   No "use strict": iCUE injects widget properties as sloppy-mode globals. */
(function () {
  // Dev preview outside iCUE: index.html?token=<companion token>&port=47850&theme=neon
  var QS = new URLSearchParams(location.search);
  var DEV_TOKEN = QS.get('token') || '';
  var COMPANION = 'http://localhost:' + (QS.get('port') || '47850');
  var X = {};
  window.Xenon = X;
  X.dev = !!DEV_TOKEN;

  X.companion = COMPANION;
  // Absolute companion URL for <img src> etc.; adds the dev token outside iCUE.
  X.url = X.withToken = function (path) {
    var u = /^https?:/.test(path) ? path : COMPANION + path;
    return DEV_TOKEN ? u + (u.indexOf("?") >= 0 ? "&" : "?") + "token=" + encodeURIComponent(DEV_TOKEN) : u;
  };
  X.settings = {};
  X.defaults = {};
  X.online = null;
  var settingsListeners = [];
  var onlineListeners = [];

  // ---------------------------------------------------------------- property defaults from <meta x-icue-property>
  function parseDefault(raw) {
    if (raw == null) return undefined;
    var s = String(raw).trim();
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    var m = /^'(.*)'$/.exec(s) || /^"(.*)"$/.exec(s);
    if (m) return m[1];
    return undefined; // JS expression we cannot evaluate here
  }
  var propNames = [];
  Array.prototype.forEach.call(document.querySelectorAll('meta[name="x-icue-property"]'), function (m) {
    var name = m.getAttribute('content');
    propNames.push(name);
    X.defaults[name] = parseDefault(m.getAttribute('data-default'));
  });

  function readSettings(payload) {
    var fromPayload = (payload && payload.settings) || {};
    var next = {};
    var changed = false;
    propNames.forEach(function (n) {
      var v;
      if (fromPayload[n] !== undefined) v = fromPayload[n];
      else if (typeof window[n] !== 'undefined') v = window[n];
      else if (QS.has(n)) v = parseDefault(QS.get(n)) !== undefined ? parseDefault(QS.get(n)) : QS.get(n);
      else v = X.defaults[n];
      next[n] = v;
      if (!sameValue(X.settings[n], v)) changed = true;
    });
    X.settings = next;
    return changed;
  }
  function sameValue(a, b) {
    if (a === b) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  X.get = function (name, fallback) {
    var v = X.settings[name];
    return v === undefined || v === null || v === '' ? fallback : v;
  };
  X.num = function (name, fallback) {
    var v = Number(X.settings[name]);
    return isFinite(v) ? v : fallback;
  };
  X.bool = function (name, fallback) {
    var v = X.settings[name];
    if (v === undefined || v === null) return fallback;
    return v === true || v === 'true' || v === 1;
  };
  X.onSettings = function (fn) { settingsListeners.push(fn); };

  // ---------------------------------------------------------------- theming
  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String(hex || ''));
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
  }
  function colorValue(v) {
    if (!v) return null;
    if (typeof v === 'string') return v.length === 9 && v[0] === '#' ? '#' + v.slice(3) : v; // #AARRGGBB -> #RRGGBB
    return null;
  }

  function applyTheme() {
    var root = document.documentElement;
    var theme = X.get('theme', 'midnight');
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-card', X.get('cardStyle', 'glass'));
    root.setAttribute('data-ambient', String(X.bool('ambient', true)));
    var st = root.style;
    ['--accent', '--accent-2', '--text', '--bg', '--ambient-1', '--ambient-2'].forEach(function (p) { st.removeProperty(p); });
    var accent = colorValue(X.get('accentColor'));
    if (theme === 'icue') {
      var text = colorValue(X.get('textColor'));
      var bg = colorValue(X.get('backgroundColor'));
      if (accent) st.setProperty('--accent', accent);
      if (text) st.setProperty('--text', text);
      if (bg) st.setProperty('--bg', bg);
    } else if (X.bool('useCustomAccent', false) && accent) {
      st.setProperty('--accent', accent);
      st.setProperty('--ambient-1', accent);
    }
    var transparency = X.num('transparency', 0);
    st.setProperty('--bg-opacity', String(Math.max(0, Math.min(100, 100 - transparency)) / 100));
  }
  X.applyTheme = applyTheme;

  // Read a resolved CSS color token (for canvas drawing).
  X.css = function (name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  };
  X.rgba = function (color, alpha) {
    var c = String(color || '').trim();
    var rgb = hexToRgb(c);
    if (rgb) return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
    var m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) { var p = m[1].split(',').map(function (s) { return s.trim(); }); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + alpha + ')'; }
    return c;
  };

  // ---------------------------------------------------------------- sizing (Xeneon Edge slots)
  var SLOTS = [
    { id: 'hs', w: 840, h: 344 }, { id: 'hm', w: 840, h: 696 }, { id: 'hl', w: 1688, h: 696 }, { id: 'hxl', w: 2536, h: 696 },
    { id: 'vs', w: 696, h: 416 }, { id: 'vm', w: 696, h: 840 }, { id: 'vl', w: 696, h: 1688 }, { id: 'vxl', w: 696, h: 2536 },
  ];
  X.size = { w: 0, h: 0, slot: 'hs', scale: 1, wide: true };
  var sizeListeners = [];
  X.onResize = function (fn) { sizeListeners.push(fn); };

  function updateSize() {
    var w = window.innerWidth, h = window.innerHeight;
    if (!w || !h) return;
    var best = SLOTS[0], bestD = Infinity;
    SLOTS.forEach(function (s) {
      var d = Math.abs(Math.log((w / h) / (s.w / s.h))) * 3 + Math.abs(Math.log(w / s.w)) + Math.abs(Math.log(h / s.h));
      if (d < bestD) { bestD = d; best = s; }
    });
    // Scale so the content looks identical in every slot that shares a short edge.
    var scale = Math.min(w / 840, h / 344, 1.25);
    if (w < h) scale = Math.min(w / 696, h / 416, 1.25) * 0.86;
    scale = Math.max(0.45, scale);
    X.size = { w: w, h: h, slot: best.id, scale: scale, wide: w >= h, tall: h > w };
    var body = document.body;
    if (body) {
      body.className = body.className.replace(/\bslot-\w+\b|\bis-(wide|tall|preview)\b|\bsz-\w+\b/g, '').trim();
      var sz = best.id.replace(/^[hv]/, '');
      body.classList.add('slot-' + best.id, 'sz-' + sz, w >= h ? 'is-wide' : 'is-tall');
      if (w < 480) body.classList.add('is-preview');
    }
    document.documentElement.style.setProperty('--s', scale.toFixed(3));
    sizeListeners.forEach(function (fn) { try { fn(X.size); } catch (e) { console.error(e); } });
  }
  window.addEventListener('resize', function () { requestAnimationFrame(updateSize); });

  // ---------------------------------------------------------------- iCUE lifecycle
  var started = false;
  function onIcue(payload) {
    var changed = readSettings(payload);
    if (changed || !started) {
      applyTheme();
      settingsListeners.forEach(function (fn) { try { fn(X.settings); } catch (e) { console.error(e); } });
    }
  }
  X.handleIcueEvent = onIcue;

  // Poll as a fallback: iCUE does not always deliver onDataUpdated to the page.
  setInterval(function () { onIcue(); }, 1000);

  X.isPreview = function () { return !!(window.iCUE && window.iCUE.isPreview); };

  // ---------------------------------------------------------------- companion client
  function setOnline(v) {
    if (X.online === v) return;
    X.online = v;
    onlineListeners.forEach(function (fn) { try { fn(v); } catch (e) { console.error(e); } });
    var ov = document.getElementById('x-offline');
    if (ov && X.companionMode === 'required') ov.classList.toggle('show', !v);
    var badge = document.getElementById('x-offline-badge');
    if (badge) badge.style.display = v ? 'none' : '';
  }
  X.onOnline = function (fn) { onlineListeners.push(fn); if (X.online !== null) fn(X.online); };

  X.api = function (path, opts) {
    opts = opts || {};
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || 8000);
    var init = { method: opts.method || 'GET', signal: ctrl.signal, cache: 'no-store', headers: {} };
    if (DEV_TOKEN) init.headers['X-Xenon-Token'] = DEV_TOKEN;
    if (opts.body !== undefined) {
      init.method = opts.method || 'POST';
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch(COMPANION + path, init).then(function (r) {
      clearTimeout(timer);
      setOnline(true);
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) { var err = new Error((data && data.error) || ('HTTP ' + r.status)); err.status = r.status; err.data = data; throw err; }
        return data;
      });
    }, function (e) {
      clearTimeout(timer);
      if (e && e.name !== 'AbortError') setOnline(false);
      throw e;
    });
  };
  X.post = function (path, body) { return X.api(path, { body: body || {} }); };

  // Poll an endpoint on an interval while the companion is reachable.
  X.poll = function (path, intervalMs, onData, onError) {
    var stopped = false, timer = null;
    function tick() {
      if (stopped) return;
      X.api(path).then(function (d) { if (!stopped) onData(d); }, function (e) { if (onError) onError(e); })
        .then(function () { if (!stopped) timer = setTimeout(tick, X.online === false ? Math.max(intervalMs, 3000) : intervalMs); });
    }
    tick();
    return { stop: function () { stopped = true; clearTimeout(timer); }, now: function () { clearTimeout(timer); tick(); } };
  };

  // Server-sent events with automatic reconnect.
  X.stream = function (path, handlers) {
    var es = null, stopped = false, retry = null;
    function connect() {
      if (stopped) return;
      var url = COMPANION + path + (DEV_TOKEN ? (path.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(DEV_TOKEN) : '');
      try { es = new EventSource(url); } catch (e) { setOnline(false); retry = setTimeout(connect, 3000); return; }
      es.onopen = function () { setOnline(true); if (handlers.open) handlers.open(); };
      es.onerror = function () {
        if (es) es.close();
        setOnline(false);
        if (handlers.error) handlers.error();
        retry = setTimeout(connect, 3000);
      };
      Object.keys(handlers).forEach(function (ev) {
        if (ev === 'open' || ev === 'error') return;
        es.addEventListener(ev, function (e) {
          var data; try { data = JSON.parse(e.data); } catch (err) { data = e.data; }
          handlers[ev](data);
        });
      });
    }
    connect();
    return { close: function () { stopped = true; clearTimeout(retry); if (es) es.close(); } };
  };

  // ---------------------------------------------------------------- DOM helpers
  X.$ = function (sel, root) { return (root || document).querySelector(sel); };
  X.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  X.el = function (tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  X.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  X.icon = function (name, cls) {
    var body = (window.XenonIcons || {})[name] || window.XenonIcons.app;
    return '<svg class="x-ico ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  };

  // Touch-friendly tap: fires once per press, with press feedback and debounce.
  X.tap = function (el, fn, opts) {
    opts = opts || {};
    var last = 0, downAt = null;
    el.addEventListener('pointerdown', function (e) {
      downAt = { x: e.clientX, y: e.clientY };
      el.classList.add('x-pressed');
    });
    function release() { el.classList.remove('x-pressed'); }
    el.addEventListener('pointerleave', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerup', function (e) {
      release();
      if (downAt && (Math.abs(e.clientX - downAt.x) > 14 || Math.abs(e.clientY - downAt.y) > 14)) { downAt = null; return; } // was a scroll
      downAt = null;
      var now = Date.now();
      if (now - last < (opts.debounce || 300)) return;
      last = now;
      fn(e);
    });
  };

  // Long-press helper (returns true from fn to swallow the following tap).
  X.longPress = function (el, fn, ms) {
    var t = null;
    el.addEventListener('pointerdown', function (e) { t = setTimeout(function () { t = null; fn(e); }, ms || 550); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, function () { clearTimeout(t); }); });
  };

  // Horizontal drag slider bound to a .x-range element. onChange(value 0..100, final)
  X.range = function (el, onChange) {
    el.innerHTML = '<div class="track"><div class="fill"></div><div class="level"></div></div><div class="thumb"></div>';
    var fill = el.querySelector('.fill'), thumb = el.querySelector('.thumb'), level = el.querySelector('.level');
    var value = 0, dragging = false, lastSent = 0;
    function render(v) { fill.style.width = v + '%'; thumb.style.left = v + '%'; }
    function fromEvent(e) {
      var r = el.getBoundingClientRect();
      return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 100);
    }
    el.addEventListener('pointerdown', function (e) {
      dragging = true; el.setPointerCapture(e.pointerId);
      value = fromEvent(e); render(value); onChange(value, false); lastSent = Date.now();
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      value = fromEvent(e); render(value);
      if (Date.now() - lastSent > 60) { lastSent = Date.now(); onChange(value, false); }
    });
    function end(e) { if (!dragging) return; dragging = false; value = fromEvent(e); render(value); onChange(value, true); }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', function () { dragging = false; });
    return {
      set: function (v) { if (!dragging) { value = v; render(v); } },
      level: function (p) { level.style.width = Math.round(Math.max(0, Math.min(1, p)) * value) + '%'; },
      get dragging() { return dragging; },
    };
  };

  // Toast message
  var toastTimer = null;
  X.toast = function (msg, kind) {
    var t = document.getElementById('x-toast');
    if (!t) { t = X.el('div', 'x-toast'); t.id = 'x-toast'; document.body.appendChild(t); }
    var icon = kind === 'bad' ? 'alert' : kind === 'ok' ? 'check' : 'sparkles';
    t.className = 'x-toast ' + (kind || '');
    t.innerHTML = X.icon(icon) + '<span>' + X.esc(msg) + '</span>';
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  };

  // ---------------------------------------------------------------- SVG components
  var ringId = 0;
  // Creates a 270-degree ring gauge inside el. Returns { set(fraction, color?) }.
  X.ring = function (el, opts) {
    opts = opts || {};
    var id = 'xr' + (ringId++);
    var stroke = opts.stroke || 9;
    var r = 50 - stroke / 2 - 2, c = 2 * Math.PI * r, arc = c * 0.75;
    el.classList.add('x-ring');
    var svg = '<svg viewBox="0 0 100 100"><defs><linearGradient id="' + id + '" x1="0" y1="1" x2="1" y2="0">' +
      '<stop offset="0" style="stop-color:var(--accent-2)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient></defs>' +
      '<circle class="track" cx="50" cy="50" r="' + r + '" stroke-width="' + stroke + '" stroke-dasharray="' + arc + ' ' + c + '"/>' +
      '<circle class="arc glow" cx="50" cy="50" r="' + r + '" stroke-width="' + stroke + '" style="stroke:url(#' + id + ')" stroke-dasharray="' + arc + ' ' + c + '" stroke-dashoffset="' + arc + '"/>' +
      '<circle class="arc main" cx="50" cy="50" r="' + r + '" stroke-width="' + stroke + '" style="stroke:url(#' + id + ')" stroke-dasharray="' + arc + ' ' + c + '" stroke-dashoffset="' + arc + '"/></svg>';
    el.insertAdjacentHTML('afterbegin', svg);
    var arcs = el.querySelectorAll('.arc');
    return {
      set: function (fraction, color) {
        var f = Math.max(0, Math.min(1, fraction || 0));
        for (var i = 0; i < arcs.length; i++) {
          arcs[i].style.strokeDashoffset = String(arc * (1 - f));
          arcs[i].style.stroke = color || 'url(#' + id + ')';
        }
      },
    };
  };

  // Sparkline into an <svg> element. data: array of numbers. opts: {max, min, color}
  var sparkId = 0;
  X.sparkline = function (svgEl, data, opts) {
    opts = opts || {};
    var w = 100, h = 30;
    var vals = (data || []).filter(function (v) { return v != null && isFinite(v); });
    if (vals.length < 2) { svgEl.innerHTML = ''; return; }
    var max = opts.max != null ? opts.max : Math.max.apply(null, vals);
    var min = opts.min != null ? opts.min : Math.min(0, Math.min.apply(null, vals));
    if (max === min) max = min + 1;
    var n = data.length, pts = [];
    for (var i = 0; i < n; i++) {
      var v = data[i]; if (v == null || !isFinite(v)) continue;
      pts.push([(i / (n - 1)) * w, h - ((v - min) / (max - min)) * (h - 2) - 1]);
    }
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join(' ');
    var id = svgEl.__gid || (svgEl.__gid = 'xs' + (sparkId++));
    var color = opts.color || 'var(--accent)';
    svgEl.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svgEl.setAttribute('preserveAspectRatio', 'none');
    svgEl.classList.add('x-spark');
    svgEl.innerHTML = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity="0.35"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path class="area" fill="url(#' + id + ')" d="' + line + ' L' + pts[pts.length - 1][0].toFixed(2) + ' ' + h + ' L' + pts[0][0].toFixed(2) + ' ' + h + ' Z"/>' +
      '<path class="line" style="stroke:' + color + '" d="' + line + '"/>';
  };

  // ---------------------------------------------------------------- formatting
  X.fmt = {
    pct: function (v, d) { return v == null || !isFinite(v) ? '--' : Number(v).toFixed(d || 0); },
    n: function (v, d) { return v == null || !isFinite(v) ? '--' : Number(v).toFixed(d == null ? 0 : d); },
    bytes: function (b, d) {
      if (b == null || !isFinite(b)) return '--';
      var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
      while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++; }
      return b.toFixed(d == null ? (b < 10 && i > 0 ? 1 : 0) : d) + ' ' + u[i];
    },
    rate: function (bps) {
      if (bps == null || !isFinite(bps)) return { v: '--', u: 'B/s' };
      var u = ['B/s', 'KB/s', 'MB/s', 'GB/s'], i = 0;
      while (bps >= 1000 && i < u.length - 1) { bps /= 1024; i++; }
      return { v: bps.toFixed(bps < 10 && i > 0 ? 1 : 0), u: u[i] };
    },
    tokens: function (t) {
      if (t == null || !isFinite(t)) return '--';
      if (t >= 1e9) return (t / 1e9).toFixed(2) + 'B';
      if (t >= 1e6) return (t / 1e6).toFixed(t >= 1e8 ? 0 : 1) + 'M';
      if (t >= 1e3) return (t / 1e3).toFixed(t >= 1e5 ? 0 : 1) + 'K';
      return String(Math.round(t));
    },
    money: function (v) { return v == null || !isFinite(v) ? '--' : '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2)); },
    duration: function (ms) {
      if (ms == null || !isFinite(ms) || ms < 0) return '--';
      var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
      if (h) return h + 'h ' + String(m).padStart(2, '0') + 'm';
      if (m) return m + 'm ' + String(s % 60).padStart(2, '0') + 's';
      return (s % 60) + 's';
    },
    ago: function (ts) {
      if (!ts) return '';
      var d = (Date.now() - new Date(ts).getTime()) / 1000;
      if (d < 45) return 'now';
      if (d < 3600) return Math.round(d / 60) + 'm ago';
      if (d < 86400) return Math.round(d / 3600) + 'h ago';
      return Math.round(d / 86400) + 'd ago';
    },
  };

  // ---------------------------------------------------------------- bootstrap
  // Xenon.init({ title, companion: 'required' | 'optional' | 'none', offlineHint })
  X.init = function (opts) {
    opts = opts || {};
    X.companionMode = opts.companion || 'required';
    var body = document.body;
    if (!document.getElementById('x-bg')) {
      body.insertAdjacentHTML('afterbegin', '<div id="x-bg"></div><div id="x-ambient"></div>');
    }
    if (X.companionMode !== 'none' && !document.getElementById('x-offline')) {
      body.insertAdjacentHTML('beforeend',
        '<div class="x-overlay" id="x-offline"><div class="box">' + X.icon('plug', 'icon') +
        '<h2>Waiting for Xenon Edge Companion</h2>' +
        '<p>' + (opts.offlineHint || 'This widget gets its data from the companion service on this PC.') + '<br/>Start it with <code>companion\\start.ps1</code> or enable autostart.</p>' +
        '<div class="x-scan"></div></div></div>');
    }
    updateSize();
    onIcue();
    started = true;
    if (X.companionMode !== 'none') {
      X.api('/api/ping', { timeout: 3000 }).catch(function () {});
    }
  };
})();
