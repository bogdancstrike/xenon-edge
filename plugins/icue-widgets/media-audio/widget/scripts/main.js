/* Media & Audio Control Center - widget logic. No "use strict" (iCUE globals). */
var MediaApp = (function () {
  var X = Xenon;
  var QS = new URLSearchParams(location.search);
  var DEMO = QS.get('demo') === '1';
  var DEV_TOKEN = QS.get('token') || '';
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;
  var app = $('app');

  Object.assign(window.XenonIcons, {
    disc: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><path d="M12 2a10 10 0 0 1 10 10"/>',
  });

  // ---------------------------------------------------------------- state
  var media = { title: '', artist: '', album: '', thumb: '', playing: false };
  var audio = null;            // last /state payload
  var appRows = {};            // key -> { el, range, app }
  var holdUntil = {};          // key -> timestamp: ignore polled values while the user is adjusting
  var source = { key: null, since: 0, candidate: null };
  var mediaApi = null;
  var mediaWired = false;
  var poller = null;
  var specStream = null, levelStream = null;
  var lastSpectrumAt = 0;
  var target = [], current = [], caps = [];
  var colors = { a: '#38bdf8', b: '#818cf8', text: '#e8eef9' };
  var settings = {};

  function iconUrl(path) {
    return X.companion + path + (DEV_TOKEN ? '?token=' + encodeURIComponent(DEV_TOKEN) : '');
  }

  // ---------------------------------------------------------------- now playing
  function setMedia(next) {
    var trackChanged = next.title !== media.title || next.artist !== media.artist;
    var thumbChanged = next.thumb !== media.thumb;
    media = next;
    var has = !!(media.title || media.artist);
    $('title').textContent = has ? (media.title || 'Unknown title') : 'Nothing playing';
    $('artist').textContent = has ? (media.artist || '') : 'Start music in Spotify, YouTube or any media app';
    $('album').textContent = media.album || '';
    if (trackChanged) {
      var meta = document.querySelector('.meta');
      meta.classList.remove('x-fade'); void meta.offsetWidth; meta.classList.add('x-fade');
    }
    if (thumbChanged) applyArtwork(media.thumb);
    setPlaying(media.playing && has);
  }

  function setPlaying(p) {
    media.playing = p;
    body.classList.toggle('playing', !!p);
    body.classList.toggle('paused', !p);
    $('playStateText').textContent = p ? 'Playing' : (media.title ? 'Paused' : 'Idle');
    $('btnPlay').innerHTML = p ? X.icon('pause') : X.icon('play', 'ico-play');
  }

  function applyArtwork(thumb) {
    var img = $('artImg');
    if (!thumb) {
      body.classList.remove('has-art');
      img.removeAttribute('src');
      document.documentElement.style.removeProperty('--art-url');
      resetArtColor();
      return;
    }
    img.onload = function () {
      body.classList.add('has-art');
      document.documentElement.style.setProperty('--art-url', 'url("' + thumb + '")');
      extractColor(img);
    };
    img.src = thumb;
  }

  // Dominant, vivid color of the artwork -> local accent.
  var artColor = null;
  function extractColor(img) {
    try {
      var c = document.createElement('canvas'); c.width = c.height = 32;
      var g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 32);
      var d = g.getImageData(0, 0, 32, 32).data;
      var buckets = {};
      for (var i = 0; i < d.length; i += 4) {
        var hsl = rgbToHsl(d[i], d[i + 1], d[i + 2]);
        if (hsl[2] < 0.12 || hsl[2] > 0.92) continue;
        var w = hsl[1] * (1 - Math.abs(hsl[2] - 0.5)) + 0.02;
        var k = Math.round(hsl[0] * 18);
        var b = buckets[k] || (buckets[k] = { w: 0, h: 0, s: 0, l: 0 });
        b.w += w; b.h += hsl[0] * w; b.s += hsl[1] * w; b.l += hsl[2] * w;
      }
      var best = null;
      Object.keys(buckets).forEach(function (k) { if (!best || buckets[k].w > best.w) best = buckets[k]; });
      if (!best) { resetArtColor(); return; }
      artColor = [best.h / best.w, best.s / best.w, best.l / best.w];
      applyArtColor();
    } catch (e) { resetArtColor(); }
  }
  function applyArtColor() {
    var st = app.style;
    if (!artColor || !X.bool('useArtworkColor', true)) { resetArtColor(true); return; }
    var light = X.get('theme', 'midnight') === 'frost';
    var h = artColor[0], s = Math.max(0.5, Math.min(0.95, artColor[1] * 1.15));
    var l = light ? Math.max(0.36, Math.min(0.48, artColor[2])) : Math.max(0.58, Math.min(0.7, artColor[2] + 0.1));
    var a = hslToHex(h, s, l), b = hslToHex((h + 0.09) % 1, s * 0.9, l * (light ? 1.05 : 0.92));
    st.setProperty('--accent', a); st.setProperty('--accent-2', b);
    document.documentElement.style.setProperty('--ambient-1', a);
    document.documentElement.style.setProperty('--ambient-2', b);
    readColors();
  }
  function resetArtColor(keepCache) {
    if (!keepCache) artColor = null;
    app.style.removeProperty('--accent'); app.style.removeProperty('--accent-2');
    document.documentElement.style.removeProperty('--ambient-1');
    document.documentElement.style.removeProperty('--ambient-2');
    X.applyTheme();
    readColors();
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var dd = max - min;
      s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
      h = max === r ? (g - b) / dd + (g < b ? 6 : 0) : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToHex(h, s, l) {
    function f(n) {
      var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
      var c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(c * 255).toString(16).padStart(2, '0');
    }
    return '#' + f(0) + f(8) + f(4);
  }

  // ---------------------------------------------------------------- iCUE media plugin
  function onMediaPlugin() {
    if (DEMO) return;
    var p = window.plugins && window.plugins.Mediadataprovider;
    if (!p || (typeof pluginMediadataprovider_initialized !== 'undefined' && !pluginMediadataprovider_initialized)) return;
    if (!mediaApi && typeof SimpleMediaApiWrapper !== 'undefined') mediaApi = new SimpleMediaApiWrapper(p);
    if (!mediaWired) {
      mediaWired = true;
      ['songNameChanged', 'artistChanged', 'albumChanged', 'thumbnailChanged'].forEach(function (sig) {
        if (p[sig] && p[sig].connect) p[sig].connect(refreshMediaSoon);
      });
      if (p.isPlayingChanged && p.isPlayingChanged.connect) {
        p.isPlayingChanged.connect(function () {
          if (!mediaApi) return;
          mediaApi.getIsPlaying().then(function (v) { setPlaying(!!v && !!(media.title || media.artist)); }).catch(function () {});
        });
      }
    }
    refreshMedia();
  }
  var refreshTimer = null;
  function refreshMediaSoon() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshMedia, 120); }
  function refreshMedia() {
    if (!mediaApi) return;
    Promise.all([mediaApi.getSongName(), mediaApi.getArtist(), mediaApi.getAlbum(), mediaApi.getThumbnail(), mediaApi.getIsPlaying()])
      .then(function (r) {
        setMedia({ title: r[0] || '', artist: r[1] || '', album: r[2] || '', thumb: r[3] || '', playing: !!r[4] });
      })
      .catch(function (e) { console.warn('media refresh failed', e); });
  }

  function transport(action) {
    var p = window.plugins && window.plugins.Mediadataprovider;
    if (DEMO) { demoTransport(action); return; }
    if (p && mediaApi) {
      if (action === 'play') { p.triggerPlayPause(); setPlaying(!media.playing); }
      if (action === 'next') p.triggerNextTrack();
      if (action === 'prev') p.triggerPreviousTrack();
      setTimeout(refreshMedia, 450);
      return;
    }
    // no iCUE media plugin (e.g. preview): use media keys through the companion
    X.post('/api/media-audio/media-key', { key: action === 'play' ? 'playpause' : action })
      .then(function () { if (action === 'play') setPlaying(!media.playing); })
      .catch(function () { X.toast('Media controls unavailable', 'bad'); });
  }

  // ---------------------------------------------------------------- mixer
  function sessionIcon(a) {
    if (a.system) return X.icon('bell');
    return '<img alt="" src="' + X.esc(iconUrl(a.icon)) + '" onerror="this.replaceWith(document.createRange().createContextualFragment(Xenon.icon(\'music\')))"/>';
  }

  function renderAudio(st) {
    audio = st;
    var now = Date.now();
    // master + mic
    if (st.output) {
      if (!(holdUntil.out > now)) { outRange.set(st.output.volume); miniRange.set(st.output.volume); }
      $('outNum').textContent = Math.round(st.output.volume);
      $('miniNum').textContent = Math.round(st.output.volume);
      setMuteBtn($('outMute'), st.output.muted, 'volume', 'volumeX');
      setMuteBtn($('miniMute'), st.output.muted, 'volume', 'volumeX');
      $('rowOut').classList.toggle('muted', st.output.muted);
      $('outRange').classList.toggle('muted', st.output.muted);
      $('miniRange').classList.toggle('muted', st.output.muted);
      $('outName').textContent = shortName(st.output.name);
      $('deviceName').textContent = shortName(st.output.name);
      $('deviceIcon').innerHTML = X.icon(deviceIcon(st.output.name, 'output'));
    }
    if (st.input) {
      if (!(holdUntil['in'] > now)) inRange.set(st.input.volume);
      $('inNum').textContent = Math.round(st.input.volume);
      setMuteBtn($('inMute'), st.input.muted, 'mic', 'micOff');
      $('inRange').classList.toggle('muted', st.input.muted);
      $('inName').textContent = shortName(st.input.name);
    }
    // apps
    var list = $('apps');
    var hideSys = X.bool('hideSystemSounds', true);
    var apps = st.apps.filter(function (a) { return !(hideSys && a.system); });
    $('appCount').textContent = apps.length + (apps.length === 1 ? ' app' : ' apps');
    var seen = {};
    apps.forEach(function (a, idx) {
      seen[a.key] = true;
      var row = appRows[a.key];
      if (!row) row = appRows[a.key] = createAppRow(a);
      row.app = a;
      row.el.querySelector('.name').textContent = a.name;
      row.el.querySelector('.sub').textContent = a.active ? 'Playing' : (a.pids.length > 1 ? a.pids.length + ' streams' : 'Idle');
      row.el.classList.toggle('active', !!a.active);
      row.el.classList.toggle('muted', !!a.muted);
      setMuteBtn(row.el.querySelector('.mute'), a.muted, 'volume', 'volumeX');
      if (!(holdUntil[a.key] > now)) { row.range.set(a.volume); row.el.querySelector('.vol-num').textContent = Math.round(a.volume); }
      if (list.children[idx] !== row.el) list.insertBefore(row.el, list.children[idx] || null);
    });
    Object.keys(appRows).forEach(function (k) {
      if (!seen[k]) { appRows[k].el.remove(); delete appRows[k]; }
    });
    if (!apps.length && !list.querySelector('.x-empty')) list.innerHTML = '<div class="x-empty">' + X.icon('volume') + '<div>No apps are playing audio</div></div>';
    if (apps.length) { var e = list.querySelector('.x-empty'); if (e) e.remove(); }
    renderDevices();
  }

  function createAppRow(a) {
    var el = X.el('div', 'arow');
    el.innerHTML = '<div class="app-ico">' + sessionIcon(a) + '</div>' +
      '<div class="mlabel"><span class="name"></span><span class="sub"></span></div>' +
      '<div class="x-range"></div><span class="vol-num num">--</span>' +
      '<button class="x-btn round ghost mute" aria-label="Mute"></button>';
    var row = { el: el, app: a };
    row.range = X.range(el.querySelector('.x-range'), function (v, final) {
      holdUntil[row.app.key] = Date.now() + 1800;
      el.querySelector('.vol-num').textContent = v;
      X.post('/api/media-audio/app', { pid: row.app.pid, volume: v }).catch(failed);
      if (final) refreshSoon();
    });
    X.tap(el.querySelector('.mute'), function () {
      var m = !row.app.muted; row.app.muted = m;
      el.classList.toggle('muted', m);
      setMuteBtn(el.querySelector('.mute'), m, 'volume', 'volumeX');
      holdUntil[row.app.key] = Date.now() + 1500;
      X.post('/api/media-audio/app', { pid: row.app.pid, muted: m }).then(refreshSoon, failed);
    });
    return row;
  }

  function setMuteBtn(btn, muted, on, off) {
    var want = muted ? off : on;
    if (btn.__ico !== want) { btn.innerHTML = X.icon(want); btn.__ico = want; }
    btn.classList.toggle('on', !!muted);
  }

  function shortName(n) {
    if (!n) return '';
    var m = /^(.*?)\s*\((.*)\)\s*$/.exec(n);
    return m ? (m[2].length < 30 && /^(speakers?|headphones?|headset( earphone)?|microphone( array)?|line( in| out)?|headset microphone)$/i.test(m[1]) ? m[2] : m[1]) : n;
  }
  function deviceIcon(name, flow) {
    var n = String(name || '');
    if (flow === 'input') return /headset|headphone|hyperx|arctis|cloud/i.test(n) ? 'headphones' : 'mic';
    if (/headphone|headset|earbud|airpods|buds|hyperx|arctis|cloud|wh-|wf-/i.test(n)) return 'headphones';
    if (/monitor|display|nvidia|hdmi|displayport|amd high definition|intel.*display|aorus|odyssey|lg |dell/i.test(n)) return 'monitor';
    return 'speaker';
  }

  function renderDevices() {
    if (!audio) return;
    fillDeviceList($('outList'), audio.outputs, 'output');
    fillDeviceList($('inList'), audio.inputs, 'input');
    if ($('sheet').classList.contains('show')) fillDeviceList($('sheetList'), sheetFlow === 'input' ? audio.inputs : audio.outputs, sheetFlow);
  }

  function fillDeviceList(listEl, devices, flow) {
    var sig = JSON.stringify(devices.map(function (d) { return [d.id, d.isDefault]; }));
    if (listEl.__sig === sig) return;
    listEl.__sig = sig;
    listEl.innerHTML = '';
    if (!devices.length) { listEl.innerHTML = '<div class="x-empty">No ' + flow + ' devices</div>'; return; }
    devices.forEach(function (d) {
      var row = X.el('div', 'x-row drow selectable' + (d.isDefault ? ' selected' : ''));
      var pretty = shortName(d.name);
      row.innerHTML = '<span class="d-ico">' + X.icon(deviceIcon(d.name, flow)) + '</span>' +
        '<div class="grow"><div class="d-name">' + X.esc(pretty) + '</div><div class="d-sub">' + X.esc(pretty !== d.name ? d.name : (d.description || '')) + (d.isDefaultComm && !d.isDefault ? ' - communications' : '') + '</div></div>' +
        '<span class="d-check">' + X.icon('check') + '</span>';
      X.tap(row, function () { setDefaultDevice(d, flow, row); });
      listEl.appendChild(row);
    });
  }

  function setDefaultDevice(d, flow, row) {
    if (d.isDefault) return;
    row.classList.add('busy');
    X.post('/api/media-audio/default', { deviceId: d.id }).then(function () {
      X.toast((flow === 'input' ? 'Input: ' : 'Output: ') + shortName(d.name), 'ok');
      closeSheet();
      refreshSoon(150);
    }, function (e) { row.classList.remove('busy'); failed(e); });
  }

  var sheetFlow = 'output';
  function openSheet(flow) {
    if (!audio) return;
    sheetFlow = flow || 'output';
    $('tabOut').classList.toggle('active', sheetFlow === 'output');
    $('tabIn').classList.toggle('active', sheetFlow === 'input');
    $('sheetList').__sig = null;
    fillDeviceList($('sheetList'), sheetFlow === 'input' ? audio.inputs : audio.outputs, sheetFlow);
    $('sheet').classList.add('show');
  }
  function closeSheet() { $('sheet').classList.remove('show'); }

  function failed(e) { X.toast((e && e.message) || 'Request failed', 'bad'); }
  var refreshT = null;
  function refreshSoon(ms) { clearTimeout(refreshT); refreshT = setTimeout(function () { if (poller) poller.now(); }, ms || 350); }

  // ---------------------------------------------------------------- levels + source detection
  function onLevels(lv) {
    outRange.level(lv.output || 0);
    miniRange.level(lv.output || 0);
    inRange.level(lv.input || 0);
    var loudest = null, max = 0.015;
    Object.keys(lv.apps || {}).forEach(function (k) {
      var row = appRows[k];
      if (row) row.range.level(lv.apps[k]);
      if (k !== 'system' && lv.apps[k] > max) { max = lv.apps[k]; loudest = k; }
    });
    // sticky source: switch only when another app stays loudest for ~1 s
    var now = Date.now();
    if (loudest && loudest !== source.key) {
      if (source.candidate !== loudest) { source.candidate = loudest; source.since = now; }
      else if (now - source.since > 900 || !source.key) { source.key = loudest; source.candidate = null; showSource(); }
    } else if (loudest === source.key) source.candidate = null;
  }
  function showSource() {
    var row = source.key && appRows[source.key];
    var chip = $('source');
    if (!row) { chip.classList.remove('known'); return; }
    var a = row.app;
    $('sourceName').textContent = a.name;
    if (a.icon) { $('sourceIcon').src = iconUrl(a.icon); chip.classList.add('has-icon'); } else chip.classList.remove('has-icon');
    chip.classList.add('known');
  }

  // ---------------------------------------------------------------- visualizer
  var viz = $('viz'), ring = $('ringViz');
  var vctx = viz.getContext('2d'), rctx = ring.getContext('2d');
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  function vizStyle() { return X.get('visualizerStyle', 'bars'); }
  function bandCount() { return Math.max(16, Math.min(96, Math.round(X.num('visualizerBands', 48) / 8) * 8)); }

  function sizeCanvas(c) {
    var w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }
  function readColors() {
    var cs = getComputedStyle(app);
    colors.a = cs.getPropertyValue('--accent').trim() || colors.a;
    colors.b = cs.getPropertyValue('--accent-2').trim() || colors.b;
    colors.text = cs.getPropertyValue('--text').trim() || colors.text;
  }

  function ensureBands(n) {
    if (target.length === n) return;
    target = new Array(n).fill(0); current = new Array(n).fill(0); caps = new Array(n).fill(0);
  }

  function idleBands(t) {
    var n = target.length, amp = media.playing ? 0.12 : 0.05;
    for (var i = 0; i < n; i++) {
      var x = i / n;
      target[i] = 0.03 + amp * (0.55 + 0.45 * Math.sin(t * 1.6 + x * 9)) * (0.6 + 0.4 * Math.sin(t * 0.7 + x * 23));
    }
  }
  function demoBands(t) {
    var n = target.length, beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 2.05)), 6);
    for (var i = 0; i < n; i++) {
      var x = i / n;
      var bass = Math.exp(-x * 7) * (0.55 + 0.45 * beat);
      var mids = 0.45 * (0.5 + 0.5 * Math.sin(t * 3.1 + x * 14)) * Math.exp(-Math.pow((x - 0.35) * 3, 2));
      var hats = 0.3 * Math.pow(Math.abs(Math.sin(t * 8.2 + x * 41)), 3) * x;
      target[i] = Math.min(1, 0.1 + bass + mids + hats + Math.random() * 0.05);
    }
  }

  var lastFrame = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (ts - lastFrame < 22) return; // ~45 fps cap
    lastFrame = ts;
    var style = vizStyle();
    if (style === 'off') return;
    ensureBands(bandCount());
    var t = ts / 1000;
    if (DEMO && media.playing) demoBands(t);
    else if (Date.now() - lastSpectrumAt > 600 || !media.playing && !DEMO && maxOf(target) < 0.02) idleBands(t);
    for (var i = 0; i < target.length; i++) {
      var v = target[i];
      current[i] += (v - current[i]) * (v > current[i] ? 0.55 : 0.18);
      caps[i] = Math.max(caps[i] - 0.008, current[i]);
    }
    if (style === 'ring') drawRing(); else drawStrip(style);
  }
  function maxOf(a) { var m = 0; for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }

  function drawStrip(style) {
    sizeCanvas(viz);
    var w = viz.width, h = viz.height, g = vctx, n = current.length;
    g.clearRect(0, 0, w, h);
    if (w < 4 || h < 4) return;
    var grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, colors.b); grad.addColorStop(1, colors.a);
    if (style === 'wave') { drawWave(g, w, h, grad); return; }
    var slot = w / n, bw = Math.max(1, slot * 0.62), r = Math.min(bw / 2, 6 * dpr);
    var mirror = style === 'mirror';
    g.fillStyle = grad;
    for (var i = 0; i < n; i++) {
      var v = current[i], x = i * slot + (slot - bw) / 2;
      var bh = Math.max(2 * dpr, v * (mirror ? h * 0.96 : h * 0.86));
      var y = mirror ? (h - bh) / 2 : h - bh;
      roundRect(g, x, y, bw, bh, r);
    }
    if (!mirror) {
      g.fillStyle = X.rgba(colors.text, 0.75);
      for (var j = 0; j < n; j++) {
        if (caps[j] < 0.09) continue;
        var cy = h - Math.max(2 * dpr, caps[j] * h * 0.86) - 4 * dpr;
        g.fillRect(j * slot + (slot - bw) / 2, cy, bw, Math.max(1.5, 2 * dpr));
      }
    }
  }

  function drawWave(g, w, h, grad) {
    var n = current.length, mid = h / 2;
    for (var layer = 0; layer < 2; layer++) {
      var k = layer ? 0.55 : 1;
      g.beginPath();
      g.moveTo(0, mid);
      for (var i = 0; i <= n; i++) {
        var v = current[Math.min(n - 1, i)] * k, x = (i / n) * w, y = mid - v * h * 0.46;
        var px = ((i - 0.5) / n) * w;
        if (i === 0) g.lineTo(x, y); else g.quadraticCurveTo(px, mid - current[Math.max(0, i - 1)] * k * h * 0.46, x, y);
      }
      for (var j = n; j >= 0; j--) {
        var v2 = current[Math.min(n - 1, j)] * k;
        g.lineTo((j / n) * w, mid + v2 * h * 0.46);
      }
      g.closePath();
      var hg = g.createLinearGradient(0, 0, w, 0);
      hg.addColorStop(0, X.rgba(colors.b, layer ? 0.5 : 0.28));
      hg.addColorStop(1, X.rgba(colors.a, layer ? 0.5 : 0.28));
      g.fillStyle = hg;
      g.fill();
    }
    g.strokeStyle = X.rgba(colors.a, 0.9);
    g.lineWidth = 1.5 * dpr;
    g.beginPath();
    for (var m = 0; m < n; m++) { var xx = (m / (n - 1)) * w, yy = mid - current[m] * h * 0.46; if (m) g.lineTo(xx, yy); else g.moveTo(xx, yy); }
    g.stroke();
  }

  function drawRing() {
    sizeCanvas(ring);
    var w = ring.width, h = ring.height, g = rctx, n = current.length;
    g.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h / 2, r0 = w * 0.35 + 5 * dpr, maxLen = w / 2 - r0 - 2 * dpr;
    var total = n * 2, lw = Math.max(1.5 * dpr, (2 * Math.PI * r0 / total) * 0.55);
    g.lineCap = 'round';
    g.lineWidth = lw;
    for (var i = 0; i < total; i++) {
      var bi = i < n ? i : total - 1 - i;
      var v = current[bi], len = Math.max(2 * dpr, v * maxLen);
      var ang = (i / total) * Math.PI * 2 - Math.PI / 2;
      var cos = Math.cos(ang), sin = Math.sin(ang);
      g.strokeStyle = i % 2 ? colors.a : colors.b;
      g.globalAlpha = 0.55 + 0.45 * v;
      g.beginPath();
      g.moveTo(cx + cos * r0, cy + sin * r0);
      g.lineTo(cx + cos * (r0 + len), cy + sin * (r0 + len));
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.fill();
  }

  function openSpectrum() {
    if (specStream) { specStream.close(); specStream = null; }
    if (vizStyle() === 'off' || DEMO) return;
    specStream = X.stream('/api/media-audio/spectrum?bands=' + bandCount(), {
      spectrum: function (f) {
        if (!f || !f.bands) return;
        ensureBands(f.bands.length);
        for (var i = 0; i < f.bands.length; i++) target[i] = f.bands[i];
        lastSpectrumAt = Date.now();
      },
    });
  }

  // ---------------------------------------------------------------- demo mode
  var demoTracks = [
    { title: 'Neon Skyline', artist: 'Midnight Arcade', album: 'Afterglow Drive', hues: ['#7c3aed', '#22d3ee', '#0f172a'] },
    { title: 'Golden Hour Static', artist: 'Lumen & The Haze', album: 'Low Sun Sessions', hues: ['#f97316', '#facc15', '#7c2d12'] },
    { title: 'Deep Water Signal', artist: 'Aria Kepler', album: 'Pressure Lines', hues: ['#0ea5e9', '#14b8a6', '#082f49'] },
    { title: 'Velvet Circuit', artist: 'NOVA//KID', album: 'Analog Hearts', hues: ['#ec4899', '#a855f7', '#1e1b4b'] },
  ];
  var demoIdx = 0;
  function demoArt(t) {
    var c = document.createElement('canvas'); c.width = c.height = 300;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, 300, 300);
    lg.addColorStop(0, t.hues[0]); lg.addColorStop(1, t.hues[2]);
    g.fillStyle = lg; g.fillRect(0, 0, 300, 300);
    var rg = g.createRadialGradient(210, 90, 10, 210, 90, 170);
    rg.addColorStop(0, t.hues[1]); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 300, 300);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
    for (var i = 0; i < 7; i++) { g.beginPath(); g.arc(90, 220, 30 + i * 22, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.font = '700 26px Segoe UI'; g.fillText(t.artist.toUpperCase(), 22, 46);
    return c.toDataURL('image/png');
  }
  function demoShow(playing) {
    var t = demoTracks[demoIdx];
    setMedia({ title: t.title, artist: t.artist, album: t.album, thumb: demoArt(t), playing: playing });
  }
  function demoTransport(action) {
    if (action === 'play') { setPlaying(!media.playing); return; }
    demoIdx = (demoIdx + (action === 'next' ? 1 : demoTracks.length - 1)) % demoTracks.length;
    demoShow(true);
  }

  // ---------------------------------------------------------------- settings / layout
  function applySettings() {
    var style = vizStyle();
    ['bars', 'mirror', 'wave', 'ring', 'off'].forEach(function (s) { body.classList.toggle('viz-' + s, s === style); });
    var mixer = X.bool('showMixer', true) && X.online !== false;
    body.classList.toggle('mixer-on', mixer);
    body.classList.toggle('no-mixer', !mixer);
    body.classList.toggle('backdrop-on', X.bool('artBackdrop', true));
    var sig = style + '|' + bandCount();
    if (settings.sig !== sig) { settings.sig = sig; openSpectrum(); }
    if (settings.theme !== X.get('theme') || settings.useArt !== X.bool('useArtworkColor', true) || settings.accent !== X.get('accentColor') || settings.custom !== X.bool('useCustomAccent', false)) {
      settings.theme = X.get('theme'); settings.useArt = X.bool('useArtworkColor', true); settings.accent = X.get('accentColor'); settings.custom = X.bool('useCustomAccent', false);
      if (artColor) applyArtColor(); else readColors();
    }
    if (settings.hideSys !== X.bool('hideSystemSounds', true)) { settings.hideSys = X.bool('hideSystemSounds', true); if (audio) renderAudio(audio); }
  }

  // ---------------------------------------------------------------- wiring
  var outRange, inRange, miniRange;
  function init() {
    Xenon.init({ companion: 'optional' });
    $('btnPrev').innerHTML = X.icon('prev');
    $('btnNext').innerHTML = X.icon('next');
    $('sheetClose').innerHTML = X.icon('x');
    $('artEmpty').innerHTML = X.icon('music');
    $('outIco').innerHTML = X.icon('speaker');
    $('inIco').innerHTML = X.icon('mic');
    setPlaying(false);
    X.tap($('btnPlay'), function () { transport('play'); });
    X.tap($('btnNext'), function () { transport('next'); });
    X.tap($('btnPrev'), function () { transport('prev'); });

    function masterChange(v, final) {
      holdUntil.out = Date.now() + 1800;
      $('outNum').textContent = v; $('miniNum').textContent = v;
      outRange.set(v); miniRange.set(v);
      X.post('/api/media-audio/endpoint', { flow: 'output', volume: v }).catch(failed);
      if (final) refreshSoon();
    }
    outRange = X.range($('outRange'), masterChange);
    miniRange = X.range($('miniRange'), masterChange);
    inRange = X.range($('inRange'), function (v, final) {
      holdUntil['in'] = Date.now() + 1800;
      $('inNum').textContent = v;
      X.post('/api/media-audio/endpoint', { flow: 'input', volume: v }).catch(failed);
      if (final) refreshSoon();
    });
    function toggleOut() {
      if (!audio || !audio.output) return;
      var m = !audio.output.muted; audio.output.muted = m;
      setMuteBtn($('outMute'), m, 'volume', 'volumeX'); setMuteBtn($('miniMute'), m, 'volume', 'volumeX');
      X.post('/api/media-audio/endpoint', { flow: 'output', muted: m }).then(refreshSoon, failed);
    }
    X.tap($('outMute'), toggleOut);
    X.tap($('miniMute'), toggleOut);
    X.tap($('inMute'), function () {
      if (!audio || !audio.input) return;
      var m = !audio.input.muted; audio.input.muted = m;
      setMuteBtn($('inMute'), m, 'mic', 'micOff');
      X.post('/api/media-audio/endpoint', { flow: 'input', muted: m }).then(refreshSoon, failed);
    });
    X.tap($('deviceChip'), function () { openSheet('output'); });
    X.tap($('tabOut'), function () { openSheet('output'); });
    X.tap($('tabIn'), function () { openSheet('input'); });
    X.tap($('sheetClose'), closeSheet);
    $('sheet').addEventListener('pointerup', function (e) { if (e.target === $('sheet')) closeSheet(); });

    X.onSettings(applySettings);
    X.onResize(function () { readColors(); });
    X.onOnline(function (on) {
      body.classList.toggle('companion-off', !on);
      applySettings();
      if (on && poller) poller.now();
    });
    applySettings();

    poller = X.poll('/api/media-audio/state', 2500, renderAudio);
    levelStream = X.stream('/api/media-audio/levels', { levels: onLevels });
    readColors();
    requestAnimationFrame(frame);

    if (DEMO) demoShow(true);
    else if (typeof pluginMediadataprovider_initialized !== 'undefined' && pluginMediadataprovider_initialized) onMediaPlugin();
  }

  init();
  return { onMediaPlugin: onMediaPlugin };
})();
