// EdgeLine music plugins: the focused widgets (props.view) next to the full
// kit player: "now" (now playing), "bar" (mini player), "queue" (up next) and
// "lists" (playlists). SPDX-License-Identifier: GPL-3.0-or-later
//
// The same file ships in the Spotify and YouTube Music plugins; main.js hands
// it the brand, the player picker and the account extras, exactly as it does
// for the kit player, and gets back the same small interface:
//   EdgeViews.mount({ el, brand, pick, emptyTitle, emptyHint, demo,
//     extras() -> { like, canDislike, queue, lists, listsTitle, listsOpen, hint: { queue, lists }, connect, note },
//     onExtra(kind, i),   // 'like' | 'dislike' | 'queue' | 'lists' | 'connect' | 'kicker'
//     kicker() -> text above the title in "now" (e.g. the device) })
//   -> { refresh(), current(), props(), players() }
(function () {
  'use strict';

  var ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4.2" height="14" rx="1.3"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.3"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M5 6.2v11.6a.9.9 0 0 0 1.4.75L15 12.75a.9.9 0 0 0 0-1.5L6.4 5.45A.9.9 0 0 0 5 6.2z"/><rect x="16.5" y="5" width="2.6" height="14" rx="1.1"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M19 6.2v11.6a.9.9 0 0 1-1.4.75L9 12.75a.9.9 0 0 1 0-1.5l8.6-5.8A.9.9 0 0 1 19 6.2z"/><rect x="4.9" y="5" width="2.6" height="14" rx="1.1"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h4v4M20 4l-6.5 6.5M4 20l6-6M16 20h4v-4M20 20 4 4"/></g></svg>',
    repeat: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></g></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 0 1 7 6.9z"/></svg>',
    heartO: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" d="M12 20.3 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 0 1 7 6.9z"/></svg>',
    down: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M10 15v4.2a2.3 2.3 0 0 0 2.3 2.3l3.2-7V4H7.2a2 2 0 0 0-2 1.7L4 13a2 2 0 0 0 2 2.3z"/><path d="M15.5 4H19a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-3.5"/></g></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 17.5V6.6a1 1 0 0 1 .8-1l9-1.9a1 1 0 0 1 1.2 1v10.8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/></svg>',
    open: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/></g></svg>',
    list: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h11M4 12h11M4 18h7"/><path d="M17 17V6.5l4 2"/></g><circle cx="15" cy="17" r="2.2" fill="currentColor"/></svg>',
  };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (us) {
    if (!(us >= 0)) return '–:––';
    var s = Math.floor(us / 1e6), m = Math.floor(s / 60), h = Math.floor(m / 60);
    s %= 60;
    return h ? h + ':' + String(m % 60).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0');
  };
  // The playing cover goes through the kit route; covers in lists that are
  // already kit or data images stay as they are, https ones (from hosts the
  // plugin's manifest allows) are loaded directly.
  var artSrc = function (u) { return window.EdgeMediaPlayer ? window.EdgeMediaPlayer.artSrc(u) : ''; };
  var rowArt = function (u) {
    if (!u || typeof u !== 'string') return '';
    return /^https:\/\//.test(u) ? u : artSrc(u);
  };

  // Sample covers for the preview: soft gradients, a different shape each.
  var SAMPLE = [['#ff7a59', '#6a1b9a'], ['#1dd1a1', '#0a3d62'], ['#feca57', '#c0392b'], ['#48dbfb', '#341f97'],
    ['#ff9ff3', '#5f27cd'], ['#00d2d3', '#1e272e'], ['#f368e0', '#b33939'], ['#54a0ff', '#0c7a5b'], ['#ffd32a', '#3c40c6'], ['#ef5777', '#1e3799']];
  function sampleArt(i) {
    var c = SAMPLE[Math.abs(i | 0) % SAMPLE.length];
    var deco = [
      '<circle cx="68" cy="34" r="18" fill="#fff" opacity=".25"/><path d="M0 78 Q25 58 50 72 T100 64 V100 H0z" fill="#000" opacity=".25"/>',
      '<circle cx="50" cy="50" r="30" fill="none" stroke="#fff" stroke-width="6" opacity=".28"/><circle cx="50" cy="50" r="8" fill="#fff" opacity=".35"/>',
      '<path d="M0 100 L50 30 L100 100z" fill="#000" opacity=".22"/><circle cx="76" cy="24" r="10" fill="#fff" opacity=".4"/>',
      '<rect x="18" y="18" width="64" height="64" rx="8" fill="none" stroke="#fff" stroke-width="5" opacity=".25" transform="rotate(12 50 50)"/>',
      '<path d="M0 40 Q25 20 50 40 T100 40 M0 60 Q25 40 50 60 T100 60 M0 80 Q25 60 50 80 T100 80" fill="none" stroke="#fff" stroke-width="4" opacity=".25"/>',
    ][Math.abs(i | 0) % 5];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs>' +
      '<rect width="100" height="100" fill="url(#g)"/>' + deco + '</svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  function mount(o) {
    var el = o.el;
    var brand = o.brand || {};
    var props = {};
    var players = [];
    var cur = null;
    var demo = null;
    var at = 0;
    var basePos = -1;
    var seekHold = 0;
    var lastKey = '';
    var busy = { kind: '', i: -1, until: 0 };   // the row just tapped, for a moment
    var drag = null;

    var view = function () { return props.view || 'now'; };
    var isDemo = function () { return !!props.demo || (edgeline.isPreview() && !cur); };
    var W = function () { return window.innerWidth; };
    var H = function () { return window.innerHeight; };

    function shown() {
      if (isDemo()) {
        if (!demo) {
          var d = o.demo || {};
          var g = brand.gradient || ['#1db954', '#0b3d22'];
          var a = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + (brand.color || g[0]) + '"/><stop offset="1" stop-color="' + g[1] + '"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>' +
            '<circle cx="70" cy="34" r="16" fill="#fff" opacity=".22"/><path d="M0 78 Q25 58 50 72 T100 64 V100 H0z" fill="#000" opacity=".25"/></svg>');
          demo = { player: 'demo', status: 'Playing', title: d.title || 'Midnight Drive', artist: d.artist || 'Neon Coast',
            album: d.album || 'Afterglow', art: a, lengthUs: 214e6, positionUs: 61e6, volume: 0.62,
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
    function extras() {
      try { return (o.extras && o.extras()) || {}; } catch (e) { console.error(e); return {}; }
    }

    function control(action, extra) {
      var p = shown();
      if (!p) return;
      if (p.demo) {
        if (action === 'playpause') { basePos = pos(); at = Date.now(); p.status = p.status === 'Playing' ? 'Paused' : 'Playing'; }
        if (action === 'next' || action === 'previous') { basePos = 0; at = Date.now(); }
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

    // ------------------------------------------------------------ pieces

    function artHtml(p, cls, shape) {
      var src = p ? artSrc(p.art) : '';
      shape = shape || props.artShape || 'rounded';
      var spin = shape === 'vinyl' && p && p.status === 'Playing' && !props.reduceMotion ? ' spinning' : '';
      return '<div class="mp-art ' + (cls || '') + ' shape-' + esc(shape) + spin + '">' +
        '<div class="mp-art-ph">' + (brand.logo || ICON.note) + '</div>' +
        (src ? '<img src="' + esc(src) + '" alt="" decoding="async" onerror="this.remove()">' : '') +
        (shape === 'vinyl' ? '<i class="mp-hole"></i>' : '') + '</div>';
    }
    var eqHtml = function (p) {
      return p.status === 'Playing' && props.eq !== false ? '<span class="mp-eq"><i></i><i></i><i></i><i></i></span>' : '';
    };
    function btn(a, icon, cls, title, extra) {
      return '<button class="mp-b ' + (cls || '') + '" data-a="' + a + '" title="' + esc(title) + '" aria-label="' + esc(title) + '">' + icon + (extra || '') + '</button>';
    }
    function playBtn(p, cls) {
      var on = p.status === 'Playing';
      return btn('playpause', on ? ICON.pause : ICON.play, 'mp-play ' + (cls || ''), on ? 'Pause' : 'Play');
    }
    function likeBtn(x) {
      if (props.showLike === false || x.like === undefined || x.like === null) return '';
      return btn('like', x.like === 'like' ? ICON.heart : ICON.heartO, 'mp-sm mp-like' + (x.like === 'like' ? ' on' : ''), 'Like');
    }
    function dislikeBtn(x) {
      if (props.showLike === false || !x.canDislike || x.like === undefined || x.like === null) return '';
      return btn('dislike', ICON.down, 'mp-sm' + (x.like === 'dislike' ? ' on' : ''), 'Dislike');
    }
    function shuffleBtn(p) {
      if (props.showShuffle === false || !(p.shuffle === 0 || p.shuffle === 1)) return '';
      return btn('shuffle', ICON.shuffle, 'mp-sm' + (p.shuffle === 1 ? ' on' : ''), 'Shuffle');
    }
    function repeatBtn(p) {
      if (props.showRepeat === false || !p.loop) return '';
      return btn('loop', ICON.repeat, 'mp-sm' + (p.loop !== 'None' ? ' on' : ''), 'Repeat: ' + p.loop, p.loop === 'Track' ? '<b class="mp-one">1</b>' : '');
    }
    function progHtml(p, times) {
      return '<div class="mp-prog' + (p.canSeek ? ' seekable' : '') + '"><div class="mp-bar"><i class="mp-fill"></i><i class="mp-knob"></i></div>' +
        (times ? '<div class="mp-times"><span class="xv-t0"></span><span class="xv-t1">' + fmt(p.lengthUs) + '</span></div>' : '') + '</div>';
    }
    function sub(p, album) {
      return [p.artist, album && props.showAlbum !== false ? p.album : ''].filter(Boolean).map(esc).join(' <span class="mp-dot">•</span> ');
    }
    function emptyHtml(small) {
      return '<div class="xv-empty' + (small ? ' small' : '') + (H() > W() * 0.8 ? ' col' : '') + '"><div class="xv-elogo">' + (brand.logo || ICON.note) + '</div>' +
        '<div class="xv-etx"><div class="xv-etitle">' + esc(o.emptyTitle || 'Nothing playing') + '</div>' +
        (small ? '' : '<div class="xv-ehint">' + esc(o.emptyHint || '') + '</div>') + '</div></div>';
    }
    function hintHtml(text, x) {
      var c = x.connect;
      return '<div class="xv-hint"><div class="xv-hicon">' + (brand.logo || ICON.note) + '</div><p>' + esc(text) + '</p>' +
        (c && c.label ? '<button class="xv-pill" data-c="connect"' + (c.busy ? ' disabled' : '') + '>' + esc(c.label) + '</button>' : '') + '</div>';
    }
    // The moving bars: an ambient equaliser that follows play and pause (no
    // audio data reaches a plugin, so it is a mood, not a meter).
    function vizHtml(p) {
      if (!props.viz) return '';
      var n = Math.max(12, Math.min(64, Math.round(W() / 26)));
      var out = '';
      for (var i = 0; i < n; i++) {
        var r = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        out += '<i style="--d:' + (0.55 + r * 0.9).toFixed(2) + 's;--o:' + (-r * 1.4).toFixed(2) + 's;--h:' + (0.35 + ((i * 7) % 10) / 15).toFixed(2) + '"></i>';
      }
      return '<div class="xv-viz' + (p && p.status === 'Playing' ? ' on' : '') + '" aria-hidden="true">' + out + '</div>';
    }

    // ------------------------------------------------------------ views

    function nowMode() {
      var m = props.npLayout || 'auto';
      if (m === 'side' || m === 'stack' || m === 'poster') return m;
      var w = W(), h = H();
      if (w < 300 || h < 200) return 'poster';
      if (w / h >= 1.45) return 'side';
      if (w / h <= 0.8) return 'stack';
      return 'poster';
    }

    function nowHtml(p, x) {
      if (!p) return emptyHtml(W() < 420 || H() < 220);
      var mode = nowMode();
      var kickText = (o.kicker && o.kicker()) || 'Now playing';
      var kick = props.showBrand !== false
        ? '<button class="xv-kick" data-c="kicker">' + (brand.logo || '') + '<span>' + esc(kickText) + '</span></button>' : '';
      var title = '<div class="xv-title"><span>' + esc(p.title || 'Untitled') + '</span>' + eqHtml(p) + '</div>';
      if (mode === 'poster') {
        var small = W() < 420 || H() < 260;
        return artHtml(p, 'fill', 'square') + '<div class="xv-shade"></div>' + vizHtml(p) +
          '<div class="xv-pbody">' + (small ? '' : kick) +
          '<div class="xv-pinfo">' + title + '<div class="xv-sub">' + sub(p, !small) + '</div></div>' +
          '<div class="xv-pctl">' + (small ? '' : likeBtn(x)) + btn('previous', ICON.prev, '', 'Previous') + playBtn(p) + btn('next', ICON.next, '', 'Next') + '</div>' +
          '</div>' + progHtml(p, false);
      }
      var wide = mode === 'side' ? W() - Math.min(H(), W() * 0.42) > 620 : W() > 460;
      var ctl = (wide ? shuffleBtn(p) : '') + dislikeBtn(x) + btn('previous', ICON.prev, '', 'Previous') + playBtn(p) +
        btn('next', ICON.next, '', 'Next') + likeBtn(x) + (wide ? repeatBtn(p) : '');
      return vizHtml(p) + artHtml(p, mode === 'side' ? 'side' : 'hero') +
        '<div class="xv-col">' + kick + '<div class="xv-info">' + title + '<div class="xv-sub">' + sub(p, true) + '</div></div>' +
        progHtml(p, true) + '<div class="xv-ctl">' + ctl + '</div></div>';
    }

    function barHtml(p, x) {
      if (!p) return emptyHtml(true);
      var w = W();
      var roomy = w >= 520;
      var ctl = (roomy ? likeBtn(x) : '') + (props.barPrev !== false && w >= 400 ? btn('previous', ICON.prev, '', 'Previous') : '') +
        playBtn(p) + btn('next', ICON.next, '', 'Next');
      return artHtml(p, 'thumb') +
        '<div class="xv-binfo"><div class="xv-title"><span>' + esc(p.title || 'Untitled') + '</span>' + eqHtml(p) + '</div>' +
        '<div class="xv-sub">' + sub(p, w >= 900) + '</div></div>' +
        (w >= 1100 && props.barProgress !== false ? '<div class="xv-btime"><span class="xv-t0"></span> / ' + fmt(p.lengthUs) + '</div>' : '') +
        '<div class="xv-ctl">' + ctl + '</div>' + (props.barProgress !== false ? progHtml(p, false) : '');
    }

    function rowHtml(kind, r, i) {
      var src = rowArt(r.art);
      var on = busy.kind === kind && busy.i === i && Date.now() < busy.until;
      return '<button class="xv-row' + (on ? ' busy' : '') + '" data-x="' + kind + '" data-i="' + i + '">' +
        (kind === 'queue' ? '<span class="xv-n">' + (i + 1) + '</span>' : '') +
        '<span class="xv-rart">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + ICON.note + '</span>' +
        '<span class="xv-rtx"><b>' + esc(r.title || 'Untitled') + '</b><small>' + esc(r.artist || r.sub || '') + '</small></span>' +
        '<span class="xv-go">' + (on ? '<i class="xv-spin"></i>' : ICON.play) + '</span></button>';
    }

    function queueHtml(p, x) {
      var q = (x.queue || []).slice(0, 20);
      var head = '';
      if (props.queueNow !== false && p && H() >= 220) {
        head = '<div class="xv-qnow">' + artHtml(p, 'qart') + '<div class="xv-qtx"><small>Now playing</small><div class="xv-title"><span>' + esc(p.title || 'Untitled') + '</span>' + eqHtml(p) + '</div>' +
          '<div class="xv-sub">' + sub(p, false) + '</div></div><div class="xv-ctl">' + playBtn(p) + btn('next', ICON.next, '', 'Next') + '</div>' +
          progHtml(p, false) + '</div>';
      }
      var hint = x.hint && x.hint.queue;
      var label = '<div class="xv-h">' + ICON.list + '<span>Up next</span>' + (q.length ? '<small>' + q.length + (q.length === 1 ? ' song' : ' songs') + '</small>' : '') + '</div>';
      var body = q.length
        ? '<div class="xv-rows' + (W() >= 900 ? ' two' : '') + '">' + q.map(function (r, i) { return rowHtml('queue', r, i); }).join('') + '</div>'
        : hintHtml(hint || 'Nothing is lined up after this song.', hint ? x : {});
      return head + label + body + (q.length && x.note ? '<div class="xv-note">' + esc(x.note) + '</div>' : '');
    }

    function listsHtml(p, x) {
      var lists = (x.lists || []).slice(0, 50);
      var hint = x.hint && x.hint.lists;
      var strip = H() < 300;
      var head = H() >= 200 || !lists.length
        ? '<div class="xv-h">' + (brand.logo || ICON.list) + '<span>' + esc(x.listsTitle || 'Playlists') + '</span>' +
          (x.listsOpen ? '<small>opens in YouTube Music</small>' : '') + '</div>' : '';
      if (!lists.length) return head + hintHtml(hint || 'No playlists yet.', hint ? x : {});
      var tiles = lists.map(function (r, i) {
        var src = rowArt(r.art);
        var on = busy.kind === 'lists' && busy.i === i && Date.now() < busy.until;
        return '<button class="xv-tile' + (on ? ' busy' : '') + '" data-x="lists" data-i="' + i + '" title="' + esc(r.title) + '">' +
          '<span class="xv-cover">' + ICON.note + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
          '<span class="xv-go">' + (on ? '<i class="xv-spin"></i>' : (x.listsOpen ? ICON.open : ICON.play)) + '</span></span>' +
          '<b>' + esc(r.title || 'Untitled') + '</b>' + (props.listSub !== false && r.sub ? '<small>' + esc(r.sub) + '</small>' : '') + '</button>';
      }).join('');
      // A short tile scrolls sideways: the covers take the height left over.
      var k = (Number(props.textSize) || 100) / 100;
      var cs = Math.max(56, Math.round(H() - Math.max(10, Math.min(20, H() * 0.03)) * 2 - (head ? 34 : 0) - 12 - 6 - (19 + (props.listSub !== false ? 17 : 0)) * k));
      return head + '<div class="xv-grid size-' + esc(props.tileSize || 'm') + (strip ? ' strip' : '') + (props.listSub === false ? ' nosub' : '') + '" style="--cs:' + cs + 'px">' + tiles + '</div>' +
        (x.note ? '<div class="xv-note">' + esc(x.note) + '</div>' : '');
    }

    // ------------------------------------------------------------ drawing

    function render(force) {
      var p = shown();
      var x = extras();
      var v = view();
      var key = [v, W(), H(), JSON.stringify(props), busy.kind + busy.i + (Date.now() < busy.until),
        p ? [p.title, p.artist, p.album, p.art, p.status, p.shuffle, p.loop, p.lengthUs, p.canSeek, p.demo].join('|') : '-', JSON.stringify(x),
        o.kicker ? o.kicker() : ''].join('#');
      if (!force && key === lastKey) { tick(); return; }
      lastKey = key;
      var theme = props.theme || 'panel';
      var mode = v === 'now' ? ' np-' + nowMode() : '';
      el.className = 'mp xv xv-' + v + mode + ' theme-' + theme + (p ? '' : ' idle') + (p && p.status === 'Playing' ? ' playing' : '') +
        (H() < 150 ? ' short' : '') + (props.rows === 'compact' ? ' compact' : '');
      el.style.setProperty('--mp-accent', props.accent || brand.color || '#1db954');
      var g = brand.gradient || ['#22262e', '#0d0f13'];
      el.style.setProperty('--mp-ga', g[0]);
      el.style.setProperty('--mp-gb', g[1]);
      el.style.setProperty('--mp-k', String((Number(props.textSize) || 100) / 100));
      var bg = theme === 'art' && p && artSrc(p.art) ? '<div class="mp-bg"><img src="' + esc(artSrc(p.art)) + '" alt="" onerror="this.remove()"></div>' : '<div class="mp-bg"></div>';
      var body = v === 'bar' ? barHtml(p, x) : v === 'queue' ? queueHtml(p, x) : v === 'lists' ? listsHtml(p, x) : nowHtml(p, x);
      // Keep the list where it was scrolled to across redraws.
      var sc = el.querySelector('.xv-rows, .xv-grid');
      var top = sc ? sc.scrollTop : 0, left = sc ? sc.scrollLeft : 0;
      el.innerHTML = bg + '<div class="xv-body">' + body + '</div>';
      var sc2 = el.querySelector('.xv-rows, .xv-grid');
      if (sc2) { sc2.scrollTop = top; sc2.scrollLeft = left; }
      tick();
    }

    function tick() {
      var p = shown();
      if (!p) return;
      var v = pos();
      var f = p.lengthUs > 0 && v >= 0 ? Math.max(0, Math.min(1, v / p.lengthUs)) : 0;
      el.querySelectorAll('.mp-fill').forEach(function (n) { n.style.width = (f * 100).toFixed(2) + '%'; });
      el.querySelectorAll('.mp-knob').forEach(function (n) { n.style.left = (f * 100).toFixed(2) + '%'; });
      el.querySelectorAll('.xv-t0').forEach(function (n) { n.textContent = fmt(v); });
      if (props.remaining && p.lengthUs > 0) el.querySelectorAll('.xv-t1').forEach(function (n) { n.textContent = '−' + fmt(p.lengthUs - v); });
    }

    // ------------------------------------------------------------ input

    el.addEventListener('click', function (e) {
      var c = e.target.closest('[data-c]');
      if (c) { if (o.onExtra) o.onExtra(c.getAttribute('data-c')); return; }
      var row = e.target.closest('[data-x]');
      if (row) {
        var kind = row.getAttribute('data-x'), i = Number(row.getAttribute('data-i'));
        busy = { kind: kind, i: i, until: Date.now() + 1800 };
        render(true);
        setTimeout(function () { render(true); }, 1850);
        if (o.onExtra) o.onExtra(kind, i);
        return;
      }
      var b = e.target.closest('[data-a]');
      if (!b) return;
      var a = b.getAttribute('data-a');
      var p = shown();
      if (!p) return;
      b.classList.add('pop');
      setTimeout(function () { b.classList.remove('pop'); }, 260);
      if (a === 'shuffle') { control('shuffle', { value: p.shuffle === 1 ? 0 : 1 }); return; }
      if (a === 'loop') { control('loop', { text: { None: 'Playlist', Playlist: 'Track', Track: 'None' }[p.loop] || 'None' }); return; }
      if (a === 'like' || a === 'dislike') { if (o.onExtra) o.onExtra(a); return; }
      if (a === 'playpause' && !p.demo) { basePos = pos(); at = Date.now(); p.status = p.status === 'Playing' ? 'Paused' : 'Playing'; render(true); }
      control(a);
    });

    // Seek: press or drag on the bar; sent once, on release.
    function fracAt(e, bar) { var r = bar.getBoundingClientRect(); return r.width > 0 ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0; }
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
      var next = o.pick ? o.pick(players, props) : (players.find(function (p) { return p.valid; }) || null);
      if (next && !next.valid) next = null;
      var changed = !cur || !next || cur.title !== next.title || cur.service !== next.service;
      cur = next;
      if (cur && Date.now() > seekHold) {
        var mine = pos();
        if (changed || !(mine >= 0) || Math.abs(mine - cur.positionUs) > 1.2e6 || cur.status !== 'Playing') { basePos = cur.positionUs; at = Date.now(); }
      }
      render(false);
    }

    edgeline.ready(function () {
      props = Object.assign({}, edgeline.props());
      edgeline.onProps(function (pp) { props = Object.assign({}, pp); demo = null; render(true); });
      edgeline.subscribe('media', onMedia);
      render(true);
    });
    window.addEventListener('resize', function () { render(true); });
    setInterval(tick, 250);

    return { refresh: function () { render(true); }, players: function () { return players; }, current: shown, props: function () { return props; } };
  }

  window.EdgeViews = { mount: mount, sampleArt: sampleArt, VIEWS: ['now', 'bar', 'queue', 'lists'] };
}());
