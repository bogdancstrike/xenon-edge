// EdgeLine plugin kit: a music player tile shared by the Spotify and YouTube
// Music plugins (and open to any plugin that wants one).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Data comes from the "media" topic (every MPRIS player the agent sees);
// buttons call media.control aimed at the chosen player. The layout follows
// the tile's own shape: a strip, a card, a portrait column or a big card
// with an extras pane (queue, playlists: whatever the plugin adds).
//
//   EdgeMediaPlayer.mount({
//     el, brand: { name, color, gradient: [a, b], logo: '<svg…>' },
//     pick(players, props) -> player | null,
//     emptyTitle, emptyHint, demo: { title, artist, album },
//     extras() -> { like, canDislike, queue:[{title,artist,art}], lists:[{title,sub,art}], listsTitle, note },
//     onExtra(kind, arg),           // 'like' | 'dislike' | 'queue' | 'lists'
//   })
(function () {
  'use strict';

  var ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4.2" height="14" rx="1.3"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.3"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M5 6.2v11.6a.9.9 0 0 0 1.4.75L15 12.75a.9.9 0 0 0 0-1.5L6.4 5.45A.9.9 0 0 0 5 6.2z"/><rect x="16.5" y="5" width="2.6" height="14" rx="1.1"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M19 6.2v11.6a.9.9 0 0 1-1.4.75L9 12.75a.9.9 0 0 1 0-1.5l8.6-5.8A.9.9 0 0 1 19 6.2z"/><rect x="4.9" y="5" width="2.6" height="14" rx="1.1"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h4v4M20 4l-6.5 6.5M4 20l6-6M16 20h4v-4M20 20 4 4"/></svg>',
    repeat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>',
    vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.7a.9.9 0 0 0 1.6-.7V5.5a.9.9 0 0 0-1.6-.7L8 8.5H5a1 1 0 0 0-1 1z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.7a.9.9 0 0 0 1.6-.7V5.5a.9.9 0 0 0-1.6-.7L8 8.5H5a1 1 0 0 0-1 1z"/><path d="M17 9.5l5 5m0-5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 0 1 7 6.9z"/></svg>',
    heartO: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 0 1 7 6.9z"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M10 15v4.2a2.3 2.3 0 0 0 2.3 2.3l3.2-7V4H7.2a2 2 0 0 0-2 1.7L4 13a2 2 0 0 0 2 2.3z"/><path d="M15.5 4H19a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-3.5"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 17.5V6.6a1 1 0 0 1 .8-1l9-1.9a1 1 0 0 1 1.2 1v10.8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/></svg>',
  };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (us) {
    if (!(us >= 0)) return '–:––';
    var s = Math.floor(us / 1e6), m = Math.floor(s / 60), h = Math.floor(m / 60);
    s %= 60;
    return h ? h + ':' + String(m % 60).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0');
  };
  // Covers go through the kit, which hands out only what a player publishes now.
  var artSrc = function (u) {
    if (!u || typeof u !== 'string') return '';
    if (/^data:image\//.test(u) || /^edgeline-plugin:\/\/kit\//.test(u)) return u;
    return 'edgeline-plugin://kit/media-art?u=' + encodeURIComponent(u);
  };

  function demoArt(a, b) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs>' +
      '<rect width="100" height="100" fill="url(#g)"/><circle cx="70" cy="34" r="16" fill="#fff" opacity=".22"/>' +
      '<path d="M0 78 Q25 58 50 72 T100 64 V100 H0z" fill="#000" opacity=".25"/></svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  function mount(opts) {
    var el = opts.el;
    var props = {};
    var tab = '';
    var players = [];
    var cur = null;          // the player shown
    var at = 0;              // when the position was last set (ms)
    var basePos = -1;        // the position then (µs)
    var lastKey = '';
    var demo = null;
    var volTimer = 0;
    var seekHold = 0;        // after a seek, trust the local position until this time

    var brand = opts.brand || {};
    var accent = function () { return props.accent || brand.color || 'var(--edgeline-accent, #1db954)'; };
    var isDemo = function () { return !!props.demo || (edgeline.isPreview() && !cur); };
    function shown() {
      if (isDemo()) {
        if (!demo) {
          var d = opts.demo || {};
          var g = brand.gradient || ['#1db954', '#0b3d22'];
          demo = { player: 'demo', status: 'Playing', title: d.title || 'Midnight Drive', artist: d.artist || 'Neon Coast',
            album: d.album || 'Afterglow', art: demoArt(g[0], g[1]), lengthUs: 214e6, positionUs: 61e6, volume: 0.62,
            shuffle: 0, loop: 'Playlist', canSeek: true, demo: true, valid: true };
          at = Date.now(); basePos = demo.positionUs;
        }
        return demo;
      }
      return cur;
    }
    function pos() {
      var p = shown();
      if (!p || !(basePos >= 0)) return -1;
      var v = basePos + (p.status === 'Playing' ? (Date.now() - at) * 1000 : 0);
      return p.lengthUs > 0 ? Math.min(v, p.lengthUs) : v;
    }

    function control(action, extra) {
      var p = shown();
      if (!p) return;
      if (p.demo) {
        if (action === 'playpause') { basePos = pos(); at = Date.now(); p.status = p.status === 'Playing' ? 'Paused' : 'Playing'; }
        if (action === 'next' || action === 'previous') { basePos = 0; at = Date.now(); }
        if (action === 'volume') p.volume = extra.value;
        if (action === 'shuffle') p.shuffle = extra.value;
        if (action === 'loop') p.loop = extra.text;
        if (action === 'position') { basePos = extra.value; at = Date.now(); }
        render(true);
        return;
      }
      var args = { action: action, player: p.service || p.player };
      if (extra) { if (extra.value !== undefined) args.value = extra.value; if (extra.text) args.text = extra.text; }
      edgeline.call('media.control', args).catch(function (e) { edgeline.toast(e.message || String(e)); });
    }

    // ------------------------------------------------------------ drawing

    function layout() {
      var w = window.innerWidth, h = window.innerHeight;
      if (w < 270 && h < 270) return 'mini';
      if (h > w * 1.15) return 'portrait';
      if (h < 170) return 'strip';
      return w >= 1000 && h >= 330 ? 'wide' : 'card';
    }

    function artHtml(p, cls) {
      var src = artSrc(p.art);
      var shape = props.artShape || 'rounded';
      var spin = shape === 'vinyl' && p.status === 'Playing' && !props.reduceMotion ? ' spinning' : '';
      return '<div class="mp-art ' + (cls || '') + ' shape-' + esc(shape) + spin + '">' +
        '<div class="mp-art-ph">' + (brand.logo || ICON.note) + '</div>' +
        (src ? '<img src="' + esc(src) + '" alt="" decoding="async" onerror="this.remove()">' : '') +
        (shape === 'vinyl' ? '<i class="mp-hole"></i>' : '') + '</div>';
    }

    function eq(p) {
      return p.status === 'Playing' && props.eq !== false ? '<span class="mp-eq"><i></i><i></i><i></i><i></i></span>' : '';
    }

    function controlsHtml(p, size) {
      var playing = p.status === 'Playing';
      var hasShuffle = p.shuffle === 0 || p.shuffle === 1;
      var x = opts.extras ? opts.extras() || {} : {};
      var out = '';
      if (size !== 'min' && props.showShuffle !== false && hasShuffle)
        out += '<button class="mp-b mp-sm' + (p.shuffle === 1 ? ' on' : '') + '" data-a="shuffle" title="Shuffle">' + ICON.shuffle + '</button>';
      if (size !== 'min' && x.canDislike)
        out += '<button class="mp-b mp-sm' + (x.like === 'dislike' ? ' on' : '') + '" data-a="dislike" title="Dislike">' + ICON.down + '</button>';
      out += '<button class="mp-b" data-a="previous" title="Previous">' + ICON.prev + '</button>';
      out += '<button class="mp-b mp-play" data-a="playpause" title="' + (playing ? 'Pause' : 'Play') + '">' + (playing ? ICON.pause : ICON.play) + '</button>';
      out += '<button class="mp-b" data-a="next" title="Next">' + ICON.next + '</button>';
      if (size !== 'min' && x.like !== undefined && x.like !== null)
        out += '<button class="mp-b mp-sm mp-like' + (x.like === 'like' ? ' on' : '') + '" data-a="like" title="Like">' + (x.like === 'like' ? ICON.heart : ICON.heartO) + '</button>';
      if (size !== 'min' && props.showRepeat !== false && p.loop)
        out += '<button class="mp-b mp-sm' + (p.loop !== 'None' ? ' on' : '') + '" data-a="loop" title="Repeat: ' + esc(p.loop) + '">' + ICON.repeat +
          (p.loop === 'Track' ? '<b class="mp-one">1</b>' : '') + '</button>';
      return '<div class="mp-ctl">' + out + '</div>';
    }

    function progressHtml(p, withTimes) {
      return '<div class="mp-prog' + (p.canSeek ? ' seekable' : '') + '"><div class="mp-bar"><i class="mp-fill"></i><i class="mp-knob"></i></div>' +
        (withTimes ? '<div class="mp-times"><span class="mp-t0"></span><span class="mp-t1">' + fmt(p.lengthUs) + '</span></div>' : '') + '</div>';
    }

    function volumeHtml(p) {
      if (props.showVolume === false || !(p.volume >= 0)) return '';
      var v = Math.round(p.volume * 100);
      return '<div class="mp-vol"><button class="mp-b mp-xs" data-a="mute" title="Mute">' + (v === 0 ? ICON.mute : ICON.vol) + '</button>' +
        '<input class="mp-range" type="range" min="0" max="100" value="' + v + '" style="--v:' + v + '%"></div>';
    }

    function infoHtml(p) {
      var sub = [p.artist, props.showAlbum !== false ? p.album : ''].filter(Boolean).map(esc).join(' <span class="mp-dot">•</span> ');
      return '<div class="mp-info"><div class="mp-title"><span class="mp-tt">' + esc(p.title || 'Untitled') + '</span>' + eq(p) + '</div>' +
        '<div class="mp-sub">' + sub + '</div></div>';
    }

    function extrasPane() {
      var x = opts.extras ? opts.extras() || {} : {};
      var q = (x.queue || []).slice(0, 8);
      var lists = (x.lists || []).slice(0, 12);
      if (!q.length && !lists.length) return x.note ? '<div class="mp-pane"><div class="mp-note">' + esc(x.note) + '</div></div>' : '';
      var t = tab && ((tab === 'queue' && q.length) || (tab === 'lists' && lists.length)) ? tab : (q.length ? 'queue' : 'lists');
      var head = '<div class="mp-tabs">' + (q.length ? '<button data-tab="queue" class="' + (t === 'queue' ? 'on' : '') + '">Up next</button>' : '') +
        (lists.length ? '<button data-tab="lists" class="' + (t === 'lists' ? 'on' : '') + '">' + esc(x.listsTitle || 'Playlists') + '</button>' : '') + '</div>';
      var rows = (t === 'queue' ? q : lists).map(function (r, i) {
        var src = artSrc(r.art);
        return '<button class="mp-row" data-x="' + t + '" data-i="' + i + '"><span class="mp-rart">' + (src ? '<img src="' + esc(src) + '" alt="" onerror="this.remove()">' : ICON.note) + '</span>' +
          '<span class="mp-rtx"><b>' + esc(r.title) + '</b><small>' + esc(r.artist || r.sub || '') + '</small></span></button>';
      }).join('');
      return '<div class="mp-pane">' + head + '<div class="mp-rows">' + rows + '</div>' + (x.note ? '<div class="mp-note">' + esc(x.note) + '</div>' : '') + '</div>';
    }

    function emptyHtml(kind) {
      return '<div class="mp-empty ' + kind + '"><div class="mp-elogo">' + (brand.logo || ICON.note) + '</div>' +
        '<div><div class="mp-etitle">' + esc(opts.emptyTitle || 'Nothing playing') + '</div>' +
        (kind !== 'mini' ? '<div class="mp-ehint">' + esc(opts.emptyHint || '') + '</div>' : '') + '</div></div>';
    }

    function render(force) {
      var p = shown();
      var lay = layout();
      var x = opts.extras ? JSON.stringify(opts.extras() || {}) : '';
      var key = [lay, window.innerWidth, window.innerHeight, JSON.stringify(props), tab,
        p ? [p.title, p.artist, p.album, p.art, p.status, p.volume, p.shuffle, p.loop, p.lengthUs, p.canSeek].join('|') : '-', x].join('#');
      if (!force && key === lastKey) { tick(); return; }
      lastKey = key;
      var theme = props.theme || 'art';
      el.className = 'mp lay-' + lay + ' theme-' + theme + (p ? '' : ' idle');
      el.style.setProperty('--mp-accent', accent());
      var g = brand.gradient || ['#22262e', '#0d0f13'];
      el.style.setProperty('--mp-ga', g[0]);
      el.style.setProperty('--mp-gb', g[1]);
      el.style.setProperty('--mp-k', String((Number(props.textSize) || 100) / 100));
      var bg = theme === 'art' && p && artSrc(p.art) ? '<div class="mp-bg"><img src="' + esc(artSrc(p.art)) + '" alt="" onerror="this.remove()"></div>' : '<div class="mp-bg"></div>';
      var brandTag = props.showBrand !== false && brand.name
        ? '<div class="mp-brand">' + (brand.logo || '') + '<span>' + esc(brand.name) + (p && !p.demo && opts.sourceLabel ? esc(opts.sourceLabel(p)) : '') + '</span></div>' : '';
      if (!p) { el.innerHTML = bg + emptyHtml(lay); return; }
      var body;
      if (lay === 'mini') {
        body = artHtml(p, 'fill') + '<div class="mp-miniov">' + controlsHtml(p, 'min') + '</div>' + progressHtml(p, false);
      } else if (lay === 'strip') {
        body = '<div class="mp-row1">' + artHtml(p, 'thumb') + infoHtml(p) + controlsHtml(p, window.innerWidth < 640 ? 'min' : 'full') + '</div>' + progressHtml(p, false);
      } else if (lay === 'portrait') {
        body = brandTag + artHtml(p, 'hero') + infoHtml(p) + progressHtml(p, true) + controlsHtml(p, 'full') + volumeHtml(p) +
          (window.innerHeight - window.innerWidth > 420 ? extrasPane() : '');
      } else {
        body = artHtml(p, 'side') + '<div class="mp-main">' + brandTag + infoHtml(p) + progressHtml(p, true) +
          '<div class="mp-ctlrow">' + controlsHtml(p, 'full') + (window.innerWidth >= 760 ? volumeHtml(p) : '') + '</div></div>' +
          (lay === 'wide' ? extrasPane() : '');
      }
      el.innerHTML = bg + '<div class="mp-body">' + body + '</div>';
      // Measured once laid out (and again when late fonts have settled).
      requestAnimationFrame(marquee);
      setTimeout(marquee, 700);
      tick();
    }

    function marquee() {
      var t = el.querySelector('.mp-tt');
      if (!t) return;
      var over = t.scrollWidth - t.parentElement.clientWidth + 28;
      var on = over > 30 && !props.reduceMotion;
      t.classList.toggle('scroll', on);
      if (on) t.style.setProperty('--mp-over', -over + 'px');
    }

    function tick() {
      var p = shown();
      if (!p) return;
      var v = pos();
      var f = p.lengthUs > 0 && v >= 0 ? Math.max(0, Math.min(1, v / p.lengthUs)) : 0;
      el.querySelectorAll('.mp-fill').forEach(function (n) { n.style.width = (f * 100).toFixed(2) + '%'; });
      el.querySelectorAll('.mp-knob').forEach(function (n) { n.style.left = (f * 100).toFixed(2) + '%'; });
      var t0 = el.querySelector('.mp-t0');
      if (t0) {
        t0.textContent = fmt(v);
        var t1 = el.querySelector('.mp-t1');
        if (t1 && props.remaining && p.lengthUs > 0) t1.textContent = '−' + fmt(p.lengthUs - v);
      }
    }

    // ------------------------------------------------------------ input

    el.addEventListener('click', function (e) {
      var tabB = e.target.closest('[data-tab]');
      if (tabB) { tab = tabB.getAttribute('data-tab'); render(true); return; }
      var row = e.target.closest('[data-x]');
      if (row) { if (opts.onExtra) opts.onExtra(row.getAttribute('data-x'), Number(row.getAttribute('data-i'))); return; }
      var b = e.target.closest('[data-a]');
      if (!b) return;
      var a = b.getAttribute('data-a');
      var p = shown();
      if (!p) return;
      b.classList.add('pop');
      setTimeout(function () { b.classList.remove('pop'); }, 260);
      if (a === 'shuffle') { control('shuffle', { value: p.shuffle === 1 ? 0 : 1 }); return; }
      if (a === 'loop') { control('loop', { text: { None: 'Playlist', Playlist: 'Track', Track: 'None' }[p.loop] || 'None' }); return; }
      if (a === 'mute') {
        var to = p.volume > 0 ? 0 : (p.unmuteTo || 0.6);
        if (p.volume > 0) p.unmuteTo = p.volume;
        control('volume', { value: to });
        return;
      }
      if (a === 'like' || a === 'dislike') { if (opts.onExtra) opts.onExtra(a); return; }
      if (a === 'playpause' && !p.demo) { basePos = pos(); at = Date.now(); p.status = p.status === 'Playing' ? 'Paused' : 'Playing'; render(true); }
      control(a);
    });

    el.addEventListener('input', function (e) {
      if (!e.target.classList.contains('mp-range')) return;
      var v = Number(e.target.value);
      e.target.style.setProperty('--v', v + '%');
      clearTimeout(volTimer);
      volTimer = setTimeout(function () { control('volume', { value: v / 100 }); }, 90);
    });

    // Seek: press or drag on the bar; sent once, on release.
    var drag = null;
    function fracAt(e, bar) { var r = bar.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); }
    el.addEventListener('pointerdown', function (e) {
      var prog = e.target.closest('.mp-prog.seekable');
      var p = shown();
      if (!prog || !p || !(p.lengthUs > 0)) return;
      drag = { bar: prog.querySelector('.mp-bar') };
      prog.classList.add('drag');
      try { prog.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
      basePos = fracAt(e, drag.bar) * p.lengthUs; at = Date.now(); seekHold = Date.now() + 1e9; tick();
    });
    el.addEventListener('pointermove', function (e) {
      var p = shown();
      if (!drag || !p) return;
      basePos = fracAt(e, drag.bar) * p.lengthUs; at = Date.now(); tick();
    });
    var endDrag = function () {
      if (!drag) return;
      el.querySelectorAll('.mp-prog').forEach(function (n) { n.classList.remove('drag'); });
      drag = null;
      seekHold = Date.now() + 2500;
      control('position', { value: Math.round(basePos) });
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    // ------------------------------------------------------------ data

    function onMedia(m) {
      players = (m && Array.isArray(m.players)) ? m.players : [];
      var next = opts.pick ? opts.pick(players, props) : (players.find(function (p) { return p.valid; }) || null);
      if (next && !next.valid) next = null;
      var changed = !cur || !next || cur.title !== next.title || cur.service !== next.service;
      cur = next;
      if (cur && Date.now() > seekHold) {
        // Keep interpolating unless the player disagrees by more than a
        // second (a seek elsewhere, a new track) or is not playing.
        var mine = pos();
        if (changed || !(mine >= 0) || Math.abs(mine - cur.positionUs) > 1.2e6 || cur.status !== 'Playing') { basePos = cur.positionUs; at = Date.now(); }
      }
      render(false);
    }

    edgeline.ready(function () {
      props = Object.assign({}, edgeline.props());
      edgeline.onProps(function (p) { props = Object.assign({}, p); demo = null; render(true); });
      edgeline.subscribe('media', onMedia);
      render(true);
    });
    window.addEventListener('resize', function () { render(true); });
    setInterval(tick, 250);

    return { refresh: function () { render(true); }, players: function () { return players; }, current: shown, props: function () { return props; } };
  }

  var BROWSERS = /^(chromium|chrome|google-chrome|brave|firefox|vivaldi|microsoft-edge|msedge|opera|epiphany|librewolf|zen)$/i;
  window.EdgeMediaPlayer = {
    mount: mount,
    BROWSERS: BROWSERS,
    artSrc: artSrc,
    // The first valid player for which test(p) holds, preferring one that plays.
    best: function (players, test) {
      var ok = (players || []).filter(function (p) { return p.valid && test(p); });
      return ok.find(function (p) { return p.status === 'Playing'; }) || ok[0] || null;
    },
  };
}());
