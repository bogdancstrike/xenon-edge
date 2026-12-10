/* System Stats widget. Companion: /api/system-stats/*. iCUE Sensors plugin: CPU temp, fans, extra sensors. */
var StatsApp = (function () {
  var X = window.Xenon;
  var $ = function (id) { return document.getElementById(id); };
  var DEMO = new URLSearchParams(location.search).has('demo');

  var rings = {};
  var history = [];          // points from the companion (+ local temps)
  var localTemps = [];       // {t, cpuTemp, cpuPower}
  var snapshot = null;
  var disks = [];
  var graphMode = 'load';
  var sensorApi = null;
  var sensors = {};          // id -> {id, name, device, units, kind, value}
  var alertState = { cpu: false, gpu: false };

  // ---------------------------------------------------------------- helpers
  function tempOut(c) {
    if (c == null || !isFinite(c)) return null;
    return X.get('tempUnit', 'c') === 'f' ? c * 9 / 5 + 32 : c;
  }
  function tempUnitLabel() { return X.get('tempUnit', 'c') === 'f' ? '°F' : '°C'; }
  function gb(bytes) { return bytes == null ? '--' : (bytes / 1073741824).toFixed(bytes >= 1e11 ? 0 : 1); }
  function setText(id, v) { var e = $(id); if (e && e.textContent !== String(v)) e.textContent = v; }
  function loadColor(pct) {
    if (pct == null) return '';
    if (pct >= 90) return 'var(--bad)';
    if (pct >= 75) return 'var(--warn)';
    return '';
  }

  function fillIcons() {
    X.$$('[data-ico]').forEach(function (e) { e.innerHTML = X.icon(e.getAttribute('data-ico')); });
    X.$$('.fact.temp .ico').forEach(function (e) { e.innerHTML = X.icon('thermo'); });
  }

  // ---------------------------------------------------------------- render snapshot
  function render() {
    var s = snapshot;
    if (!s) return;
    var cpuTemp = currentCpuTemp();
    var gpuTemp = s.gpu ? s.gpu.temp : sensorValue(X.get('gpuTempSensor'));

    // CPU
    setText('cpuName', s.cpu.name);
    setText('cpuLoad', X.fmt.n(s.cpu.load));
    rings.cpu.set((s.cpu.load || 0) / 100, loadColor(s.cpu.load));
    setText('cpuFreq', s.cpu.freqMHz ? (s.cpu.freqMHz / 1000).toFixed(2) : '--');
    setText('cpuThreads', s.cpu.threads);
    setText('cpuTemp', cpuTemp == null ? '--' : X.fmt.n(tempOut(cpuTemp)));
    setText('cpuTempU', tempUnitLabel());
    tempClass('cpuTempFact', cpuTemp, X.num('cpuAlert', 88));

    // GPU
    if (s.gpu) {
      setText('gpuName', s.gpu.name);
      setText('gpuLoad', X.fmt.n(s.gpu.load));
      rings.gpu.set((s.gpu.load || 0) / 100, loadColor(s.gpu.load));
      setText('gpuPower', X.fmt.n(s.gpu.power));
      setText('gpuClock', X.fmt.n(s.gpu.clockMHz));
      setText('gpuFan', X.fmt.n(s.gpu.fanPct));
    } else {
      setText('gpuName', 'No NVIDIA GPU');
    }
    setText('gpuTemp', gpuTemp == null ? '--' : X.fmt.n(tempOut(gpuTemp)));
    setText('gpuTempU', tempUnitLabel());
    tempClass('gpuTempFact', gpuTemp, X.num('gpuAlert', 83));

    // RAM
    setText('ramTotal', gb(s.ram.totalBytes) + ' GB');
    setText('ramPct', X.fmt.n(s.ram.pct));
    rings.ram.set((s.ram.pct || 0) / 100, loadColor(s.ram.pct));
    setText('ramUsed', gb(s.ram.usedBytes));
    setText('ramFree', gb(s.ram.totalBytes - s.ram.usedBytes));

    // VRAM
    if (s.vram) {
      setText('vramTotal', (s.vram.totalMB / 1024).toFixed(0) + ' GB');
      setText('vramPct', X.fmt.n(s.vram.pct));
      rings.vram.set((s.vram.pct || 0) / 100, loadColor(s.vram.pct));
      setText('vramUsed', (s.vram.usedMB / 1024).toFixed(1));
    }

    // network
    var d = X.fmt.rate(s.net.down), u = X.fmt.rate(s.net.up);
    setText('netDown', d.v); setText('netDownU', d.u);
    setText('netUp', u.v); setText('netUpU', u.u);
    setText('netAdapter', s.net.adapters && s.net.adapters[0] ? shortAdapter(s.net.adapters[0].name) : '');
    setText('sDown', d.v + ' ' + d.u);
    setText('sUp', u.v + ' ' + u.u);
    var io = X.fmt.rate((s.disk.read || 0) + (s.disk.write || 0));
    setText('sDisk', io.v + ' ' + io.u);
    var r = X.fmt.rate(s.disk.read), w = X.fmt.rate(s.disk.write);
    setText('diskIo', 'R ' + r.v + ' ' + r.u + '  ·  W ' + w.v + ' ' + w.u);
    setText('sUptime', X.fmt.duration(s.uptimeSec * 1000));

    renderCores(s.cpu.cores || []);
    renderSparks();
    checkAlerts(cpuTemp, gpuTemp);
  }

  function shortAdapter(n) { return n.replace(/\(R\)|\(TM\)|Family Controller|Wireless LAN Card|Controller/gi, '').replace(/\s+/g, ' ').trim(); }

  function tempClass(id, c, limit) {
    var e = $(id);
    if (!e) return;
    e.classList.toggle('hot', c != null && c >= limit);
    e.classList.toggle('warm', c != null && c < limit && c >= limit - 10);
  }

  function renderSparks() {
    var pts = history.slice(-90);
    var col = function (k) { return pts.map(function (p) { return p[k]; }); };
    X.sparkline($('cpuSpark'), col('cpu'), { min: 0, max: 100 });
    X.sparkline($('gpuSpark'), col('gpu'), { min: 0, max: 100, color: 'var(--accent-2)' });
    X.sparkline($('ramSpark'), col('ram'), { min: 0, max: 100 });
    X.sparkline($('vramSpark'), col('vram'), { min: 0, max: 100, color: 'var(--accent-2)' });
    X.sparkline($('downSpark'), col('down'), { min: 0 });
    X.sparkline($('upSpark'), col('up'), { min: 0, color: 'var(--accent-2)' });
  }

  var coreEls = [];
  function renderCores(loads) {
    var box = $('cores');
    if (coreEls.length !== loads.length) {
      box.innerHTML = '';
      box.style.gridTemplateColumns = 'repeat(' + Math.min(loads.length, 32) + ', 1fr)';
      coreEls = loads.map(function () { var c = X.el('div', 'core', '<i></i>'); box.appendChild(c); return c.firstChild; });
    }
    var max = 0;
    loads.forEach(function (l, i) { coreEls[i].style.height = l + '%'; if (l > max) max = l; });
    setText('coreMax', 'peak ' + max + '%');
  }

  // ---------------------------------------------------------------- disks
  function renderDisks() {
    var box = $('diskList');
    if (!disks.length) { box.innerHTML = '<div class="panel-empty">Reading drives…</div>'; return; }
    box.innerHTML = disks.map(function (d) {
      var ok = /healthy/i.test(d.health);
      var vols = (d.volumes || []).filter(function (v) { return v.size > 2e9; });
      var letters = vols.map(function (v) { return v.letter + ':'; }).join(' ');
      var pct = d.usedPct == null ? 0 : d.usedPct;
      var extra = [];
      if (d.temperature != null) extra.push(X.fmt.n(tempOut(d.temperature)) + tempUnitLabel());
      if (d.wear != null) extra.push((100 - d.wear) + '% life');
      if (d.powerOnHours != null) extra.push(Math.round(d.powerOnHours / 24) + ' days on');
      extra.push(X.fmt.bytes(d.total - d.used, 0) + ' free');
      return '<div class="disk"><div class="name">' + X.esc(d.name) + '<small>' + X.esc(letters || d.media) + '</small></div>' +
        '<span class="x-chip ' + (ok ? 'ok' : 'bad') + '">' + X.esc(ok ? d.media + ' · healthy' : d.health) + '</span>' +
        '<div class="x-bar ' + (pct > 90 ? 'bad' : pct > 75 ? 'warn' : '') + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="detail"><span>' + X.fmt.n(pct) + '% used</span><span>' + extra.join(' · ') + '</span></div></div>';
    }).join('');
  }

  // ---------------------------------------------------------------- iCUE sensors
  function sensorValue(id) {
    if (!id || !sensors[id]) return null;
    var v = parseFloat(sensors[id].value);
    return isFinite(v) && v !== -1 ? v : null;
  }
  function currentCpuTemp() {
    var v = sensorValue(X.get('cpuTempSensor'));
    if (v != null) return v;
    // fall back to any sensor that looks like a CPU package temperature
    for (var id in sensors) {
      var s = sensors[id];
      if (s.kind === 'temp' && /cpu|package|tctl|tdie|ccd/i.test(s.name + ' ' + s.device)) { v = sensorValue(id); if (v != null) return v; }
    }
    return null;
  }
  function classify(units, name) {
    var u = String(units || '').toLowerCase();
    if (u.indexOf('rpm') >= 0) return 'fan';
    if (u.indexOf('°') >= 0 || u === 'c' || u.indexOf('c') === u.length - 1 && u.length <= 2) return 'temp';
    if (u === 'w') return 'power';
    if (u === '%') return /fan|pump/i.test(name) ? 'fanpct' : 'load';
    if (u.indexOf('hz') >= 0) return 'clock';
    if (u === 'v') return 'volt';
    return 'other';
  }

  function onSensorsReady() {
    var plugin = window.plugins && window.plugins.Sensorsdataprovider;
    if (!plugin || sensorApi) return;
    sensorApi = new SimpleSensorApiWrapper(plugin);
    plugin.sensorValueChanged.connect(function (id, value) {
      if (sensors[id]) { sensors[id].value = value; scheduleSensorRender(); }
    });
    if (plugin.sensorAdded) plugin.sensorAdded.connect(function () { loadSensors(); });
    if (plugin.sensorRemoved) plugin.sensorRemoved.connect(function (id) { delete sensors[id]; scheduleSensorRender(); });
    loadSensors();
  }

  function loadSensors() {
    sensorApi.getAllSensorIds().then(function (ids) {
      if (typeof ids === 'string') { try { ids = JSON.parse(ids); } catch (e) { ids = ids.split(','); } }
      return Promise.all((ids || []).map(function (id) {
        return Promise.all([sensorApi.getSensorName(id), sensorApi.getSensorDeviceName(id), sensorApi.getSensorUnits(id), sensorApi.getSensorValue(id)])
          .then(function (r) {
            sensors[id] = { id: id, name: r[0] || 'Sensor', device: r[1] || '', units: r[2] || '', value: r[3], kind: classify(r[2], r[0]) };
          }).catch(function () {});
      }));
    }).then(scheduleSensorRender).catch(function (e) { console.error('sensor load failed', e); });
  }

  var sensorTimer = null;
  function scheduleSensorRender() {
    if (sensorTimer) return;
    sensorTimer = setTimeout(function () { sensorTimer = null; renderFans(); render(); }, 250);
  }

  function renderFans() {
    var fans = Object.keys(sensors).map(function (k) { return sensors[k]; }).filter(function (s) { return s.kind === 'fan'; });
    fans.sort(function (a, b) { return (a.device + a.name).localeCompare(b.device + b.name); });
    var box = $('fanList');
    setText('fanCount', fans.length ? fans.length + ' sensors' : '');
    if (!fans.length) {
      box.innerHTML = '<div class="panel-empty">' + (sensorApi || DEMO ? 'No fan sensors reported by iCUE' : 'Fan speeds appear inside iCUE') + '</div>';
      setText('sFan', '--');
      return;
    }
    var maxRpm = 0;
    box.innerHTML = fans.map(function (f) {
      var rpm = Math.round(parseFloat(f.value) || 0);
      if (rpm > maxRpm) maxRpm = rpm;
      var spin = rpm > 0 ? Math.max(0.25, Math.min(3, 1800 / rpm)) + 's' : '0s';
      var label = /pump/i.test(f.name) ? 'pump' : 'fan';
      return '<div class="fan"><span class="ico spin" style="--spin:' + spin + '">' + X.icon('fan') + '</span><div class="meta">' +
        '<b class="num">' + rpm + '<small>RPM</small></b><span>' + X.esc(f.name) + (f.device ? ' · ' + X.esc(shortDevice(f.device)) : '') + '</span></div></div>';
    }).join('');
    setText('sFan', maxRpm + ' RPM');
    var sf = X.$('.strip-item.fans .ico');
    if (sf) sf.style.setProperty('--spin', maxRpm ? Math.max(0.25, Math.min(3, 1800 / maxRpm)) + 's' : '0s');
  }
  function shortDevice(d) { return String(d).replace(/iCUE|CORSAIR|Corsair/g, '').replace(/\s+/g, ' ').trim(); }

  // ---------------------------------------------------------------- alerts
  function checkAlerts(cpuTemp, gpuTemp) {
    var on = X.bool('alertsEnabled', true);
    var cpuHot = on && cpuTemp != null && cpuTemp >= X.num('cpuAlert', 88);
    var gpuHot = on && gpuTemp != null && gpuTemp >= X.num('gpuAlert', 83);
    X.$('.tile[data-k="cpu"]').classList.toggle('hot', cpuHot);
    X.$('.tile[data-k="gpu"]').classList.toggle('hot', gpuHot);
    var msgs = [];
    if (cpuHot) msgs.push('CPU ' + X.fmt.n(tempOut(cpuTemp)) + tempUnitLabel());
    if (gpuHot) msgs.push('GPU ' + X.fmt.n(tempOut(gpuTemp)) + tempUnitLabel());
    $('alertBanner').classList.toggle('show', msgs.length > 0);
    $('alertFrame').classList.toggle('on', msgs.length > 0);
    if (msgs.length) setText('alertText', 'High temperature — ' + msgs.join('  ·  '));
    alertState = { cpu: cpuHot, gpu: gpuHot };
  }

  // ---------------------------------------------------------------- history graph (canvas)
  var canvas, g2d;
  var GRAPHS = {
    load: { unit: '%', min: 0, max: 100, series: [
      { key: 'cpu', label: 'CPU', color: '--accent' }, { key: 'gpu', label: 'GPU', color: '--accent-2' }, { key: 'ram', label: 'RAM', color: '--ok' }, { key: 'vram', label: 'VRAM', color: '--warn' }] },
    temps: { unit: 'temp', min: 20, series: [
      { key: 'cpuTemp', label: 'CPU', color: '--accent', local: true }, { key: 'gpuTemp', label: 'GPU', color: '--accent-2' }] },
    net: { unit: 'rate', min: 0, series: [
      { key: 'down', label: 'Down', color: '--accent' }, { key: 'up', label: 'Up', color: '--accent-2' }] },
    power: { unit: 'W', min: 0, series: [
      { key: 'gpuPower', label: 'GPU', color: '--accent-2' }, { key: 'cpuPower', label: 'CPU', color: '--accent', local: true }] },
  };
  var RANGE_MS = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '2h': 7200e3 };

  function mergedPoints() {
    var range = RANGE_MS[X.get('graphRange', '5m')] || 300e3;
    var since = Date.now() - range;
    var pts = history.filter(function (p) { return p.t > since; });
    // attach local temp/power samples to the nearest companion point
    if (localTemps.length) {
      var j = 0;
      pts = pts.map(function (p) {
        while (j < localTemps.length - 1 && localTemps[j + 1].t <= p.t) j++;
        var lt = localTemps[j];
        var o = Object.assign({}, p);
        if (lt && Math.abs(lt.t - p.t) < 20000) { o.cpuTemp = lt.cpuTemp; o.cpuPower = lt.cpuPower; }
        return o;
      });
    }
    return { pts: pts, since: since, range: range };
  }

  function fmtAxis(v, unit) {
    if (unit === 'rate') { var r = X.fmt.rate(v); return r.v + ' ' + r.u; }
    if (unit === 'temp') return X.fmt.n(tempOut(v)) + '°';
    return X.fmt.n(v) + unit;
  }

  function drawGraph() {
    if (!canvas || canvas.offsetParent === null) return;
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    var c = g2d;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    var cfg = GRAPHS[graphMode];
    var m = mergedPoints();
    var pts = m.pts;
    var s = X.size.scale;
    var padR = 54 * s, padB = 4 * s, padT = 6 * s;
    var gw = w - padR, gh = h - padB - padT;

    var min = cfg.min != null ? cfg.min : 0, max = cfg.max;
    if (max == null) {
      max = 0;
      pts.forEach(function (p) { cfg.series.forEach(function (sr) { var v = p[sr.key]; if (v != null && v > max) max = v; }); });
      if (cfg.unit === 'temp') max = Math.max(max + 5, 60);
      else if (cfg.unit === 'rate') max = Math.max(max * 1.15, 1024 * 64);
      else max = Math.max(max * 1.15, 10);
      if (cfg.unit === 'temp') { var lo = Infinity; pts.forEach(function (p) { cfg.series.forEach(function (sr) { var v = p[sr.key]; if (v != null && v < lo) lo = v; }); }); min = isFinite(lo) ? Math.max(0, Math.floor((lo - 8) / 10) * 10) : 20; }
    }
    var text = X.css('--faint'), line = X.css('--line');
    c.font = (11 * s) + 'px ' + X.css('--font-num');
    c.textBaseline = 'middle';
    for (var i = 0; i <= 4; i++) {
      var y = padT + gh * (i / 4);
      c.strokeStyle = line; c.lineWidth = 1;
      c.setLineDash(i === 4 ? [] : [3 * s, 5 * s]);
      c.beginPath(); c.moveTo(0, Math.round(y) + 0.5); c.lineTo(gw, Math.round(y) + 0.5); c.stroke();
      c.fillStyle = text;
      c.fillText(fmtAxis(max - (max - min) * (i / 4), cfg.unit), gw + 8 * s, y);
    }
    c.setLineDash([]);
    var legend = [];
    cfg.series.forEach(function (sr) {
      var color = X.css(sr.color);
      var data = pts.filter(function (p) { return p[sr.key] != null; });
      var last = data.length ? data[data.length - 1][sr.key] : null;
      legend.push('<span><i style="background:' + color + '"></i>' + sr.label + ' <b>' + (last == null ? '--' : fmtAxis(last, cfg.unit)) + '</b></span>');
      if (data.length < 2) return;
      var xy = data.map(function (p) {
        return [((p.t - m.since) / m.range) * gw, padT + gh - ((Math.min(max, Math.max(min, p[sr.key])) - min) / (max - min)) * gh];
      });
      c.beginPath();
      c.moveTo(xy[0][0], xy[0][1]);
      for (var k = 1; k < xy.length; k++) {
        var mx = (xy[k - 1][0] + xy[k][0]) / 2;
        c.quadraticCurveTo(xy[k - 1][0], xy[k - 1][1], mx, (xy[k - 1][1] + xy[k][1]) / 2);
      }
      c.lineTo(xy[xy.length - 1][0], xy[xy.length - 1][1]);
      var path = new Path2D();
      // area
      var grad = c.createLinearGradient(0, padT, 0, padT + gh);
      grad.addColorStop(0, X.rgba(color, 0.28)); grad.addColorStop(1, X.rgba(color, 0));
      c.save();
      c.lineTo(xy[xy.length - 1][0], padT + gh); c.lineTo(xy[0][0], padT + gh); c.closePath();
      c.fillStyle = grad; c.fill();
      c.restore();
      // line with glow
      c.beginPath();
      c.moveTo(xy[0][0], xy[0][1]);
      for (k = 1; k < xy.length; k++) {
        mx = (xy[k - 1][0] + xy[k][0]) / 2;
        c.quadraticCurveTo(xy[k - 1][0], xy[k - 1][1], mx, (xy[k - 1][1] + xy[k][1]) / 2);
      }
      c.lineTo(xy[xy.length - 1][0], xy[xy.length - 1][1]);
      c.strokeStyle = color; c.lineWidth = 2.2 * s; c.lineJoin = 'round';
      c.shadowColor = X.rgba(color, 0.6); c.shadowBlur = 10 * s * parseFloat(X.css('--glow') || 0.5);
      c.stroke();
      c.shadowBlur = 0;
      // head dot
      var hx = xy[xy.length - 1];
      c.beginPath(); c.arc(hx[0], hx[1], 3.5 * s, 0, Math.PI * 2); c.fillStyle = color; c.fill();
      void path;
    });
    $('legend').innerHTML = legend.join('');
  }

  function loadHistory() {
    var range = X.get('graphRange', '5m');
    var q = range === '2h' ? '2h' : '15m';
    X.api('/api/system-stats/history?range=' + q).then(function (d) {
      var fresh = d.points || [];
      if (q === '15m' && history.length) {
        var lastT = fresh.length ? fresh[fresh.length - 1].t : 0;
        history = fresh.concat(history.filter(function (p) { return p.t > lastT; }));
      } else history = fresh;
      drawGraph();
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- settings
  function applySettings() {
    document.body.classList.toggle('no-fans', !X.bool('showFans', true));
    document.body.classList.toggle('no-disks', !X.bool('showDisks', true));
    document.body.classList.toggle('no-net', !X.bool('showNetwork', true));
    render(); renderDisks(); drawGraph();
  }

  // ---------------------------------------------------------------- demo data (design review outside iCUE)
  function demoSensors() {
    var list = [
      ['f1', 'Fan 1', 'Commander Core', 'RPM', 1180], ['f2', 'Fan 2', 'Commander Core', 'RPM', 1215], ['f3', 'Fan 3', 'Commander Core', 'RPM', 1190],
      ['p1', 'Pump', 'Commander Core', 'RPM', 2650], ['f4', 'Rear Fan', 'Motherboard', 'RPM', 890], ['t1', 'CPU Package', 'AMD Ryzen 9', '°C', 61],
    ];
    list.forEach(function (s) { sensors[s[0]] = { id: s[0], name: s[1], device: s[2], units: s[3], value: s[4], kind: classify(s[3], s[1]) }; });
    setInterval(function () {
      sensors.t1.value = 55 + Math.random() * 14;
      ['f1', 'f2', 'f3', 'f4'].forEach(function (k) { sensors[k].value = Math.max(600, sensors[k].value + (Math.random() - 0.5) * 40); });
      renderFans();
    }, 1000);
    renderFans();
  }

  // ---------------------------------------------------------------- boot
  function boot() {
    X.init({ companion: 'required', offlineHint: 'System Stats reads CPU, GPU, memory, disk and network data from the companion service.' });
    fillIcons();
    rings.cpu = X.ring($('cpuRing'));
    rings.gpu = X.ring($('gpuRing'));
    rings.ram = X.ring($('ramRing'));
    rings.vram = X.ring($('vramRing'));
    canvas = $('graph');
    g2d = canvas.getContext('2d');

    X.$$('#graphTabs .x-tab').forEach(function (b) {
      X.tap(b, function () {
        graphMode = b.getAttribute('data-g');
        X.$$('#graphTabs .x-tab').forEach(function (o) { o.classList.toggle('active', o === b); });
        drawGraph();
      }, { debounce: 120 });
    });

    var lastRange = null;
    X.onSettings(function () {
      if (X.get('graphRange') !== lastRange) { lastRange = X.get('graphRange'); loadHistory(); }
      applySettings();
    });
    X.onResize(function () { drawGraph(); });

    X.stream('/api/system-stats/stream', {
      sample: function (d) {
        snapshot = d.snapshot;
        if (d.point && (!history.length || d.point.t > history[history.length - 1].t)) {
          history.push(d.point);
          if (history.length > 2000) history.splice(0, history.length - 2000);
        }
        var ct = currentCpuTemp();
        var cpuPower = null;
        for (var id in sensors) { if (sensors[id].kind === 'power' && /cpu|package/i.test(sensors[id].name + sensors[id].device)) { cpuPower = sensorValue(id); break; } }
        localTemps.push({ t: Date.now(), cpuTemp: ct, cpuPower: cpuPower });
        if (localTemps.length > 8000) localTemps.shift();
        render();
        drawGraph();
      },
      disks: function (d) { disks = d.disks || []; renderDisks(); },
      open: function () { loadHistory(); },
    });

    if (DEMO) demoSensors();
    else renderFans();
    renderDisks();
  }

  boot();
  return { onSensorsReady: onSensorsReady };
})();
