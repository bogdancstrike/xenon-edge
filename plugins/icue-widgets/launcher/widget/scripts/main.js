/* Macro Deck widget */
(function () {
  var X = window.Xenon;
  var $ = X.$;

  // extra icons for deck buttons (only fills names the shared set lacks)
  (function (extra) {
    for (var k in extra) if (!window.XenonIcons[k]) window.XenonIcons[k] = extra[k];
  })({
    volumeLow: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    volumeHigh: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
    record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'
  });

  var deck = { pages: [], errors: [] };
  var version = '';
  var screens = [];        // [{ pageIndex, buttons, sub, subCount }]
  var screenIndex = 0;
  var grid = { cols: 4, rows: 2 };
  var armed = null;        // id of the tile waiting for a confirm tap
  var armTimer = null;
  var busy = {};           // id -> true while a run is in flight
  var initialPageApplied = false;

  var TILE_TARGET = { compact: 108, comfortable: 136, large: 172 };
  var KIND_ICON = { powershell: 'terminal', bash: 'terminal', python: 'python', cmd: 'terminal', workspace: 'layers', multi: 'layers', keys: 'keyboard', text: 'message', url: 'link', folder: 'folder' };
  var CONFIRM_TYPES = { powershell: 1, bash: 1, python: 1, cmd: 1, workspace: 1, multi: 1 };

  // ---------------------------------------------------------------- layout
  function computeGrid() {
    var vp = $('#viewport');
    var W = vp.clientWidth, H = vp.clientHeight;
    var s = X.size.scale || 1;
    var gap = 12 * s;
    var target = (TILE_TARGET[X.get('tileSize', 'comfortable')] || 136) * s;
    var rows = Math.max(1, Math.round((H + gap) / (target + gap)));
    var cellH = (H - (rows - 1) * gap) / rows;
    var aspect = X.size.tall ? 1.0 : 1.08;
    var cols = Math.max(1, Math.round((W + gap) / (cellH * aspect + gap)));
    // keep cells from getting too narrow
    while (cols > 1 && (W - (cols - 1) * gap) / cols < target * 0.72) cols--;
    var cellW = (W - (cols - 1) * gap) / cols;
    return { cols: cols, rows: rows, cellW: cellW, cellH: cellH };
  }

  function buildScreens() {
    var per = grid.cols * grid.rows;
    screens = [];
    deck.pages.forEach(function (page, pi) {
      var n = Math.max(1, Math.ceil(page.buttons.length / per));
      for (var i = 0; i < n; i++) {
        screens.push({ pageIndex: pi, buttons: page.buttons.slice(i * per, (i + 1) * per), sub: i, subCount: n });
      }
    });
  }

  function tileHtml(b, small, delay) {
    var color = ' style="animation-delay:' + (delay || 0) + 'ms' + (b.color ? ';--c:' + X.esc(b.color) : '') + '"';
    var ico = b.iconData
      ? '<span class="ico img"><img src="' + b.iconData + '" alt="" draggable="false"/></span>'
      : '<span class="ico">' + X.icon(b.icon || 'app') + '</span>';
    var kind = KIND_ICON[b.type] ? '<span class="kind">' + X.icon(b.terminal ? 'screen' : KIND_ICON[b.type]) + '</span>' : '';
    return '<button class="tile' + (small ? ' small' : '') + (busy[b.id] || b.running ? ' running' : '') + '" data-id="' + X.esc(b.id) + '"' + color + '>' +
      '<span class="spin"></span>' + ico +
      '<span class="lbl">' + X.esc(b.label) + '</span>' +
      (b.subtitle ? '<span class="sub">' + X.esc(b.subtitle) + '</span>' : '') +
      kind + '<span class="done"></span><span class="confirm-msg">Tap again</span></button>';
  }

  function render() {
    var track = $('#track');
    var vp = $('#viewport');
    grid = computeGrid();
    // keep the same deck page visible when the grid (and so the screen count) changes
    var cur = screens[screenIndex];
    var keepPage = cur ? cur.pageIndex : 0, keepSub = cur ? cur.sub : 0;
    buildScreens();
    screenIndex = 0;
    for (var si0 = 0; si0 < screens.length; si0++) {
      if (screens[si0].pageIndex === keepPage && screens[si0].sub <= keepSub) screenIndex = si0;
    }

    var old = vp.querySelector('.deck-empty');
    if (old) old.remove();
    if (!screens.length) {
      track.innerHTML = '';
      vp.insertAdjacentHTML('beforeend', '<div class="x-empty deck-empty"><div>' + X.icon('app') +
        '<div>Your deck is empty</div><div class="x-sub">Add buttons to <b>launcher\\deck.json</b> - it reloads automatically</div></div></div>');
      renderTabs(); renderDots();
      return;
    }

    // icon and label size follow the cell size
    var s = X.size.scale || 1;
    var labels = X.bool('showLabels', true);
    var minSide = Math.min(grid.cellW, grid.cellH);
    var icoPx = Math.round(minSide * (labels ? 0.44 : 0.58));
    var small = grid.cellH < 112 * s;
    var root = document.documentElement.style;
    root.setProperty('--ico', icoPx + 'px');
    root.setProperty('--lbl', Math.max(11, Math.min(18 * s, minSide * 0.13)) + 'px');

    var per = grid.cols * grid.rows;
    var html = '';
    screens.forEach(function (scr, si) {
      html += '<div class="deck-screen" data-screen="' + si + '" style="grid-template-columns:repeat(' + grid.cols + ',minmax(0,1fr));grid-template-rows:repeat(' + grid.rows + ',minmax(0,1fr))">';
      scr.buttons.forEach(function (b, i) {
        html += tileHtml(b, small, Math.min(i * 22, 400));
      });
      for (var k = scr.buttons.length; k < per && scr.subCount > 1; k++) html += '<div class="tile blank"></div>';
      html += '</div>';
    });
    track.innerHTML = html;
    X.$$('.tile[data-id]', track).forEach(bindTile);
    if (screenIndex >= screens.length) screenIndex = screens.length - 1;
    goTo(screenIndex, false);
  }

  function findButton(id) {
    for (var i = 0; i < deck.pages.length; i++) {
      for (var j = 0; j < deck.pages[i].buttons.length; j++) if (deck.pages[i].buttons[j].id === id) return deck.pages[i].buttons[j];
    }
    return null;
  }

  // ---------------------------------------------------------------- tabs / dots / paging
  function renderTabs() {
    var tabs = $('#tabs');
    var cur = screens[screenIndex] ? screens[screenIndex].pageIndex : 0;
    if (deck.pages.length < 2) { tabs.style.display = 'none'; return; }
    tabs.style.display = '';
    tabs.innerHTML = deck.pages.map(function (p, i) {
      return '<button class="x-tab' + (i === cur ? ' active' : '') + '" data-page="' + i + '">' + X.icon(p.icon || 'app') + '<span class="n">' + X.esc(p.name) + '</span></button>';
    }).join('');
    X.$$('.x-tab', tabs).forEach(function (t) {
      X.tap(t, function () { jumpToPage(Number(t.getAttribute('data-page'))); }, { debounce: 150 });
    });
    // collapse names when the tab bar would not fit
    document.body.classList.remove('tabs-compact');
    var header = $('#header');
    if (!X.size.tall && tabs.scrollWidth > header.clientWidth * 0.7) document.body.classList.add('tabs-compact');
    if (X.size.tall && tabs.scrollWidth > tabs.clientWidth + 2) document.body.classList.add('tabs-compact');
  }

  function renderDots() {
    var dots = $('#dots');
    var scr = screens[screenIndex];
    if (!scr || scr.subCount < 2) { dots.innerHTML = ''; return; }
    var html = '';
    for (var i = 0; i < scr.subCount; i++) html += '<i class="' + (i === scr.sub ? 'on' : '') + '"></i>';
    dots.innerHTML = html;
  }

  function goTo(idx, animate) {
    idx = Math.max(0, Math.min(screens.length - 1, idx));
    var changedPage = !screens[screenIndex] || !screens[idx] || screens[screenIndex].pageIndex !== screens[idx].pageIndex;
    screenIndex = idx;
    var track = $('#track');
    track.classList.toggle('animate', animate !== false);
    track.style.transform = 'translate3d(' + (-idx * 100) + '%,0,0)';
    renderDots();
    if (changedPage || !$('#tabs').children.length) renderTabs();
    else X.$$('.x-tab', $('#tabs')).forEach(function (t) { t.classList.toggle('active', Number(t.getAttribute('data-page')) === screens[idx].pageIndex); });
    disarm();
  }

  function jumpToPage(pi, animate) {
    for (var i = 0; i < screens.length; i++) if (screens[i].pageIndex === pi) { goTo(i, animate !== false); return; }
  }

  function applyStartPage() {
    if (initialPageApplied || !deck.pages.length) return;
    initialPageApplied = true;
    var sp = String(X.get('startPage', '') || '').trim().toLowerCase();
    if (!sp) return;
    var n = parseInt(sp, 10);
    var pi = !isNaN(n) && String(n) === sp ? n - 1 : deck.pages.findIndex(function (p) { return p.name.toLowerCase() === sp || String(p.id).toLowerCase() === sp; });
    if (pi >= 0 && pi < deck.pages.length) jumpToPage(pi, false);
  }

  // swipe between screens
  (function bindSwipe() {
    var vp = $('#viewport'), track = $('#track');
    // Focusing a tile would scroll the overflow:hidden viewport and misalign the pager.
    vp.addEventListener('scroll', function () { vp.scrollLeft = 0; vp.scrollTop = 0; });
    vp.addEventListener('mousedown', function (e) { e.preventDefault(); });
    var start = null, dragging = false;
    vp.addEventListener('pointerdown', function (e) { start = { x: e.clientX, y: e.clientY, t: Date.now() }; dragging = false; });
    vp.addEventListener('pointermove', function (e) {
      if (!start) return;
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        dragging = true;
        try { vp.setPointerCapture(e.pointerId); } catch (err) {}
        X.$$('.tile.x-pressed').forEach(function (t) { t.classList.remove('x-pressed'); });
      }
      if (dragging) {
        var edge = (screenIndex === 0 && dx > 0) || (screenIndex === screens.length - 1 && dx < 0) ? 0.3 : 1;
        track.classList.remove('animate');
        track.style.transform = 'translate3d(calc(' + (-screenIndex * 100) + '% + ' + (dx * edge) + 'px),0,0)';
      }
    });
    function end(e) {
      if (!start) return;
      var dx = e.clientX - start.x, fast = Date.now() - start.t < 260;
      if (dragging) {
        var w = vp.clientWidth;
        if (dx < -w * 0.18 || (fast && dx < -40)) goTo(screenIndex + 1, true);
        else if (dx > w * 0.18 || (fast && dx > 40)) goTo(screenIndex - 1, true);
        else goTo(screenIndex, true);
      }
      start = null;
      setTimeout(function () { dragging = false; }, 0);
    }
    vp.addEventListener('pointerup', end);
    vp.addEventListener('pointercancel', end);
    vp.addEventListener('wheel', function (e) {
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 20) return;
      goTo(screenIndex + (d > 0 ? 1 : -1), true);
    }, { passive: true });
  })();

  // ---------------------------------------------------------------- tiles
  function ripple(el, e) {
    var r = el.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 2.2;
    var rp = X.el('span', 'ripple');
    rp.style.width = rp.style.height = size + 'px';
    rp.style.left = (e.clientX - r.left) + 'px';
    rp.style.top = (e.clientY - r.top) + 'px';
    el.appendChild(rp);
    setTimeout(function () { rp.remove(); }, 700);
  }

  function needsConfirm(b) {
    if (b.confirm === true) return true;
    if (b.confirm === false) return false;
    return X.bool('confirmScripts', true) && !!CONFIRM_TYPES[b.type];
  }

  function disarm() {
    clearTimeout(armTimer);
    if (armed) {
      var el = tileEl(armed);
      if (el) el.classList.remove('confirm');
    }
    armed = null;
  }

  function tileEl(id) {
    return document.querySelector('.tile[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  }

  function bindTile(el) {
    el.addEventListener('pointerdown', function (e) { ripple(el, e); });
    X.tap(el, function () {
      var id = el.getAttribute('data-id');
      var b = findButton(id);
      if (!b) return;
      if (busy[id]) { X.toast(b.label + ' is still running'); return; }
      if (needsConfirm(b) && armed !== id) {
        disarm();
        armed = id;
        el.classList.add('confirm');
        armTimer = setTimeout(disarm, 2600);
        return;
      }
      disarm();
      run(b);
    }, { debounce: 250 });
  }

  function setTileState(id, state) {
    var el = tileEl(id);
    if (!el) return;
    el.classList.remove('running', 'ok', 'fail');
    void el.offsetWidth; // restart animations
    if (state) el.classList.add(state);
    if (state === 'ok' || state === 'fail') setTimeout(function () { el.classList.remove(state); }, 1400);
  }

  function finish(b, r) {
    busy[b.id] = false;
    setTileState(b.id, r.ok ? 'ok' : 'fail');
    if (X.bool('showToasts', true) || !r.ok) {
      var msg = r.message || (r.ok ? b.label + ' done' : b.label + ' failed');
      if (!r.ok && r.exitCode != null) msg = msg + ' (exit ' + r.exitCode + ')';
      X.toast(msg, r.ok ? 'ok' : 'bad');
    }
  }

  function waitForRun(b, runId) {
    var tries = 0;
    (function check() {
      X.api('/api/launcher/runs/' + encodeURIComponent(runId)).then(function (r) {
        if (r.running && tries++ < 600) { setTimeout(check, 1000); return; }
        finish(b, r);
      }, function () {
        if (tries++ < 600) setTimeout(check, 2000); else finish(b, { ok: false, message: 'Lost track of ' + b.label });
      });
    })();
  }

  function run(b) {
    busy[b.id] = true;
    setTileState(b.id, 'running');
    X.api('/api/launcher/run', { body: { id: b.id }, timeout: 70000 }).then(function (r) {
      if (r.running) { waitForRun(b, r.runId); return; }
      finish(b, r);
    }, function (e) {
      finish(b, { ok: false, message: e && e.status === 404 ? b.label + ' is no longer in deck.json' : 'Could not reach the companion' });
    });
  }

  // ---------------------------------------------------------------- data
  function showIssues() {
    var chip = $('#issues');
    var n = (deck.errors || []).length;
    chip.style.display = n ? '' : 'none';
    chip.innerHTML = X.icon('alert') + ' ' + n + ' deck issue' + (n === 1 ? '' : 's');
  }

  X.tap($('#issues'), function () { if (deck.errors && deck.errors.length) X.toast(deck.errors[0], 'bad'); });

  function load() {
    X.api('/api/launcher/deck').then(function (d) {
      if (d.version === version) return;
      var firstLoad = !version;
      version = d.version;
      deck = { pages: (d.pages || []).filter(function (p) { return p.buttons && p.buttons.length; }), errors: d.errors || [] };
      showIssues();
      render();
      if (firstLoad) applyStartPage();
    }, function () {});
  }

  // ---------------------------------------------------------------- settings / resize
  var lastLayoutKey = '';
  function layoutKey() {
    return [X.get('tileSize'), X.bool('showLabels', true), X.bool('showHeader', true), X.get('tileStyle'), X.size.w, X.size.h].join('|');
  }
  function applySettings() {
    var body = document.body;
    body.classList.toggle('no-labels', !X.bool('showLabels', true));
    body.classList.toggle('no-header', !X.bool('showHeader', true));
    ['tinted', 'solid', 'minimal'].forEach(function (s) { body.classList.toggle('style-' + s, X.get('tileStyle', 'tinted') === s); });
    var key = layoutKey();
    if (key !== lastLayoutKey && version) { lastLayoutKey = key; render(); }
  }

  X.onSettings(applySettings);
  var resizeTimer = null;
  X.onResize(function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { applySettings(); if (version) render(); }, 80);
  });

  X.init({ companion: 'required', offlineHint: 'Macro Deck launches apps and runs your scripts through the companion service.' });
  applySettings();
  load();
  setInterval(load, 4000);
})();
