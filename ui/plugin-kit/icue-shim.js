// EdgeLine: the iCUE widget runtime, emulated on top of the plugin bridge.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Injected after bridge.js and before the widget's own scripts, so an iCUE
// widget finds what iCUE gives it: settings as globals, tr(), uniqueId,
// window.iCUE, icueEvents callbacks, localStorage, and the Qt WebChannel
// shaped data providers (plugins.Sensorsdataprovider, .Mediadataprovider,
// .Notificationsprovider).
// Providers with no Linux equivalent report themselves as not initialised and
// never fire onInitialized, so the widget shows its own fallback.
(function () {
  var edgeline = window.edgeline;
  var boot = window.__edgelineBoot || {};
  var tr = window.__edgelineTr || {};
  var qs = new URLSearchParams(location.search);
  var initial = {};
  try { initial = JSON.parse(qs.get('p') || '{}') || {}; } catch (e) { initial = {}; }

  window.tr = function (s) { return tr[s] != null ? tr[s] : s; };
  window.uniqueId = boot.tile;
  window.iCUE = { isPreview: qs.get('preview') === '1', platform: 'linux', host: 'EdgeLine', language: 'en' };
  window.iCUE_initialized = false;

  // ---------------------------------------------------------------- storage
  // Opaque-origin pages have no localStorage, and widgets use it freely. This
  // one is kept per tile by the host, preloaded so reads are synchronous.
  var ls = (boot.storage && boot.storage.__ls && typeof boot.storage.__ls === 'object') ? boot.storage.__ls : {};
  var saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { edgeline.storage.set('__ls', ls).catch(function (e) { console.warn('localStorage: ' + e.message); }); }, 300);
  }
  function makeStorage(data, save) {
    var has = function (k) { return Object.prototype.hasOwnProperty.call(data, k); };
    return {
      getItem: function (k) { k = String(k); return has(k) ? data[k] : null; },
      setItem: function (k, v) { data[String(k)] = String(v); save(); },
      removeItem: function (k) { delete data[String(k)]; save(); },
      clear: function () { Object.keys(data).forEach(function (k) { delete data[k]; }); save(); },
      key: function (i) { var k = Object.keys(data)[i]; return k === undefined ? null : k; },
      get length() { return Object.keys(data).length; },
    };
  }
  var local = makeStorage(ls, persist);
  var session = makeStorage({}, function () {});
  try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return local; } }); } catch (e) { /* keep */ }
  try { Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return session; } }); } catch (e) { /* keep */ }

  // ---------------------------------------------------------------- Qt-style plumbing
  function signal() {
    var l = [];
    var f = function () {
      var a = arguments;
      l.slice().forEach(function (cb) { try { cb.apply(null, a); } catch (e) { console.error(e); } });
    };
    f.connect = function (cb) { if (typeof cb === 'function') l.push(cb); };
    f.disconnect = function (cb) { var i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); };
    return f;
  }
  // iCUE methods take a request id and answer through asyncResponse.
  function asyncMethod(plugin, fn) {
    return function (requestId) {
      var args = Array.prototype.slice.call(arguments, 1);
      setTimeout(function () {
        var v;
        try { v = fn.apply(null, args); } catch (e) { v = null; }
        plugin.asyncResponse(requestId, v === undefined ? null : v);
      }, 0);
    };
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function providerEvents(id) { return window['plugin' + cap(id) + 'Events'] || {}; }
  function setInitialised(id, v) { window['plugin' + cap(id) + '_initialized'] = v; }

  var providers = boot.providers || [];
  var wants = {};
  providers.forEach(function (p) { wants[p.id] = p.ok; setInitialised(p.id, false); });
  window.plugins = window.plugins || {};

  // ---------------------------------------------------------------- sensors
  var sensors = {};
  function addSensor(out, id, name, device, units, type, value) {
    if (value === undefined || value === null || value < 0 || !isFinite(value)) return;
    out[id] = { id: id, name: name, device: device, units: units, type: type, kind: type, value: Math.round(value * 10) / 10 };
  }
  function sensorsFrom(s) {
    var out = {};
    if (!s) return out;
    addSensor(out, 'cpu.temp', 'CPU Package', 'CPU', '°C', 'temperature', s.cpuTempC);
    addSensor(out, 'cpu.load', 'CPU Load', 'CPU', '%', 'load', s.cpuLoadPct);
    addSensor(out, 'cpu.power', 'CPU Package Power', 'CPU', 'W', 'power', s.packageWatts);
    addSensor(out, 'ram.load', 'Memory Load', 'Memory', '%', 'load', s.ramPct);
    addSensor(out, 'ram.used', 'Memory Used', 'Memory', 'GB', 'other', s.ramUsedGiB);
    addSensor(out, 'disk.load', 'Disk Used', s.diskDevice || 'Disk', '%', 'load', s.diskUsedPct);
    addSensor(out, 'fan.0', 'Fan', s.fanChip || 'Motherboard', 'RPM', 'fan', s.fanRpm > 0 ? s.fanRpm : undefined);
    (s.gpus || []).forEach(function (g, i) {
      var dev = g.name || 'GPU ' + (i + 1);
      addSensor(out, 'gpu.' + i + '.temp', 'GPU Temperature', dev, '°C', 'temperature', g.tempC);
      addSensor(out, 'gpu.' + i + '.load', 'GPU Load', dev, '%', 'load', g.utilPct);
      addSensor(out, 'gpu.' + i + '.power', 'GPU Power', dev, 'W', 'power', g.powerW);
      addSensor(out, 'gpu.' + i + '.clock', 'GPU Core Clock', dev, 'MHz', 'clock', g.clockMHz);
      addSensor(out, 'gpu.' + i + '.fan', 'GPU Fan', dev, '%', 'fan', g.fanPct);
      if (g.memTotalGiB > 0) addSensor(out, 'gpu.' + i + '.vram', 'GPU Memory Load', dev, '%', 'load', 100 * g.memUsedGiB / g.memTotalGiB);
    });
    return out;
  }

  var Sensors = {
    asyncResponse: signal(), sensorValueChanged: signal(), sensorAdded: signal(), sensorRemoved: signal(),
    sensorsChanged: signal(),
  };
  var get = function (field) { return function (id) { var x = sensors[id]; return x ? x[field] : null; }; };
  Sensors.getAllSensorIds = asyncMethod(Sensors, function () { return Object.keys(sensors); });
  Sensors.getSensorValue = asyncMethod(Sensors, get('value'));
  Sensors.getSensorUnits = asyncMethod(Sensors, get('units'));
  Sensors.getSensorName = asyncMethod(Sensors, get('name'));
  Sensors.getSensorDeviceName = asyncMethod(Sensors, get('device'));
  Sensors.getSensorType = asyncMethod(Sensors, get('type'));
  Sensors.getSensorKind = asyncMethod(Sensors, get('kind'));
  Sensors.sensorIsConnected = asyncMethod(Sensors, function (id) { return !!sensors[id]; });
  // Used in property defaults: getDefaultSensorIdBlock('temperature', 'package').
  Sensors.getDefaultSensorIdBlock = function (type, hint) {
    var t = String(type || '').toLowerCase();
    var h = String(hint || '').toLowerCase();
    if (/gpu/.test(h)) return t === 'load' ? 'gpu.0.load' : 'gpu.0.temp';
    if (t === 'temperature') return 'cpu.temp';
    if (t === 'load') return /mem|ram/.test(h) ? 'ram.load' : 'cpu.load';
    if (t === 'fan') return 'fan.0';
    if (t === 'power') return 'cpu.power';
    return 'cpu.temp';
  };
  Sensors.getDefaultSensorId = Sensors.getDefaultSensorIdBlock;
  if (wants.sensorsdataprovider) window.plugins.Sensorsdataprovider = Sensors;

  // ---------------------------------------------------------------- media
  var media = { title: '', artist: '', album: '', art: '', playing: false };
  var Media = {
    asyncResponse: signal(), songNameChanged: signal(), artistChanged: signal(), albumChanged: signal(),
    thumbnailChanged: signal(), isPlayingChanged: signal(),
  };
  Media.getSongName = asyncMethod(Media, function () { return media.title; });
  Media.getArtist = asyncMethod(Media, function () { return media.artist; });
  Media.getAlbum = asyncMethod(Media, function () { return media.album; });
  Media.getThumbnail = asyncMethod(Media, function () { return media.art; });
  Media.getIsPlaying = asyncMethod(Media, function () { return media.playing; });
  var control = function (action) { return function () { edgeline.call('media.control', { action: action }).catch(function () {}); }; };
  Media.triggerPlayPause = control('playpause');
  Media.triggerNextTrack = control('next');
  Media.triggerPreviousTrack = control('previous');
  if (wants.mediadataprovider) window.plugins.Mediadataprovider = Media;

  // ---------------------------------------------------------------- notifications
  // iCUE's Notifications provider is a count and a change signal.
  var noteCount = 0;
  var Notes = { asyncResponse: signal(), notificationCountChanged: signal() };
  Notes.getNotificationCount = asyncMethod(Notes, function () { return noteCount; });
  if (wants.notificationsprovider) window.plugins.Notificationsprovider = Notes;

  // ---------------------------------------------------------------- settings
  var RESERVED = /^(location|top|parent|self|window|document|frames|opener|length|closed|history|navigator|plugins|iCUE|edgeline|localStorage|sessionStorage)$/;
  var defs = boot.props || [];
  function evalDefault(expr) {
    try { return (0, eval)(expr); } catch (e) { return undefined; }
  }
  function applyProps(p) {
    defs.forEach(function (d) {
      if (RESERVED.test(d.key)) return;
      var v = p && p[d.key] !== undefined ? p[d.key] : d.default;
      if ((v === undefined || v === '' || (d.type === 'sensor' && v === 'auto')) && d.expr) v = evalDefault(d.expr);
      if (d.type === 'color' && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) v = '#ff' + v.slice(1);
      window[d.key] = v;
    });
  }
  applyProps(initial);

  function call(obj, name, arg) {
    if (obj && typeof obj[name] === 'function') { try { obj[name](arg); } catch (e) { console.error(e); } }
  }

  edgeline.ready(function () {
    window.iCUE.isPreview = edgeline.isPreview();
    applyProps(edgeline.props());
    window.iCUE_initialized = true;
    call(window.icueEvents, 'onICUEInitialized');
    edgeline.onProps(function (p) {
      applyProps(p);
      if (window.iCUE_initialized) call(window.icueEvents, 'onDataUpdated');
    });

    if (wants.sensorsdataprovider) {
      var sensorsReady = false;
      edgeline.subscribe('sensors', function (snap) {
        var next = sensorsFrom(snap);
        var before = sensors;
        sensors = next;
        if (!sensorsReady) {
          sensorsReady = true;
          setInitialised('sensorsdataprovider', true);
          call(providerEvents('sensorsdataprovider'), 'onInitialized');
          return;
        }
        Object.keys(next).forEach(function (id) {
          if (!before[id]) Sensors.sensorAdded(id);
          else if (before[id].value !== next[id].value) Sensors.sensorValueChanged(id, next[id].value);
        });
        Object.keys(before).forEach(function (id) { if (!next[id]) Sensors.sensorRemoved(id); });
      });
    }
    if (wants.notificationsprovider) {
      var notesReady = false;
      edgeline.subscribe('notifications', function (list) {
        var n = Array.isArray(list) ? list.length : 0;
        var changed = n !== noteCount;
        noteCount = n;
        if (!notesReady) {
          notesReady = true;
          setInitialised('notificationsprovider', true);
          call(providerEvents('notificationsprovider'), 'onInitialized');
          return;
        }
        if (changed) Notes.notificationCountChanged();
      });
    }
    if (wants.mediadataprovider) {
      var mediaReady = false;
      edgeline.subscribe('media', function (np) {
        var n = np || {};
        var next = {
          title: n.valid === false ? '' : (n.title || ''), artist: n.artist || '', album: n.album || '',
          art: n.art || '', playing: n.status === 'Playing',
        };
        var prev = media;
        media = next;
        if (!mediaReady) {
          mediaReady = true;
          setInitialised('mediadataprovider', true);
          call(providerEvents('mediadataprovider'), 'onInitialized');
          return;
        }
        if (prev.title !== next.title) Media.songNameChanged(next.title);
        if (prev.artist !== next.artist) Media.artistChanged(next.artist);
        if (prev.album !== next.album) Media.albumChanged(next.album);
        if (prev.art !== next.art) Media.thumbnailChanged(next.art);
        if (prev.playing !== next.playing) Media.isPlayingChanged(next.playing);
      });
    }
  });
}());
