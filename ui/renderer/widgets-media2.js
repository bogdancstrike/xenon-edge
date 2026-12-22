// Xenon-Edge widgets (widgets-media2). SPDX-License-Identifier: GPL-3.0-or-later
//
// More for the Media & alerts category: synced lyrics for the playing song
// (LRCLIB), internet radio (radio-browser.info) and podcast episodes played
// on the panel itself, a big album poster, the songs played lately, sleep
// sounds made here with WebAudio, every media player at once, and a seekable
// waveform. Web data comes through the mw_* feeds (feeds-mediaweb.js).
//
// Sound: one <audio> element for the whole panel (radio and podcasts take
// turns; starting one stops the other) and one WebAudio graph per sleep
// sounds tile. Both live outside the DOM in shared state, so the panel's
// redraw every second never interrupts them, and both stop by themselves
// when their tile is taken off every page. The editor's preview never plays.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, svg, none, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'media')) W.CATEGORIES.push({ id: 'media', label: 'Media & alerts', icon: 'fa-solid fa-music' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 50);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  const headPx = (d) => clamp(0.62 * d.fs, 12, 18) * 1.35 + d.gap;
  // m:ss or h:mm:ss from seconds.
  function mmss(sec) {
    const t = Math.max(0, Math.round(sec || 0));
    const hh = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = t % 60;
    return hh ? `${hh}:${pad2(mm)}:${pad2(ss)}` : `${mm}:${pad2(ss)}`;
  }
  function hue(str) { let x = 7; for (const ch of String(str || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; }
  const initial = (s) => (String(s || '').replace(/^(the|a|an)\s+/i, '').trim().charAt(0) || '♪').toUpperCase();
  function ago(t) {
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 90) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    const d = Math.round(s / 86400);
    return d === 1 ? 'yesterday' : `${d} days ago`;
  }
  const shortAgo = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`; };
  function dateText(t) {
    if (!(t > 0)) return '';
    const d = new Date(t), now = new Date();
    const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return K.dateText(d, { weekday: 'long' });
    return K.dateText(d, { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  }
  // Appends a child and returns it (the kit's add returns the parent).
  const put = (parent, el) => { parent.append(el); return el; };
  const lines = (text, max = 60) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
  function ibtn(cls, fa, text, onPress) {
    const b = button(cls, null, onPress);
    if (fa) add(b, icon(fa));
    if (text) add(b, h('span', null, text));
    return b;
  }
  // A head row: kicker, then an optional SAMPLE badge and a meta on the right.
  function top(c, kicker, meta, sample, extraEl) {
    const e = head(kicker, null);
    const right = add(h('span', 'm2-hr'), sample ? h('span', 'm2-sample', 'SAMPLE') : null, meta ? h('span', 'meta', meta) : null, extraEl || null);
    e.append(right);
    c.append(e);
    return right;
  }
  // Feed data, with a sample in the editor's preview until the answer comes.
  function withData(c, ctx, name, params, sample, draw, rows = 3, failText = 'Not available') {
    const extra = ctx.extra || {};
    const f = typeof extra.feed === 'function' ? extra.feed(name, params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    return K.withFeed(c, extra, name, params, (x) => draw(x, false), { rows, failText });
  }
  // Saved settings with a fresh tap laid over them for a few seconds.
  function persisted(ctx, key) {
    const st = state(`m2-over:${key}:${ctx.tile ? ctx.tile.id : ''}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
    };
    return { p, save };
  }
  // A CSS animation that carries on across the panel's redraws: its clock is
  // the wall clock, not the moment the element was made.
  function syncAnim(el, periodMs) { el.style.animationDelay = `${-(Date.now() % periodMs)}ms`; }
  // Whether a tile is still on any page of the document the panel shows.
  function tileOnPages(doc, id) {
    if (!doc || !Array.isArray(doc.pages)) return true;
    return doc.pages.some((pg) => Array.isArray(pg.tiles) ? pg.tiles.some((t) => t.id === id) : true);
  }

  // ----------------------------------------------------------- now playing
  // A fictional track for the editor's preview when nothing is playing.
  const SAMPLE_TRACK = {
    valid: true, player: 'sample', status: 'Playing', title: 'Glass Harbour', artist: 'The Quiet Lights', album: 'Low Tide Radio',
    positionUs: 74e6, lengthUs: 226e6,
  };
  // The playing track, the player behind it, and whether it is the sample.
  function nowOf(ctx) {
    const s = ctx.s || {};
    const np = s.nowPlaying || {};
    const players = Array.isArray(s.players) ? s.players : [];
    if (np.valid && np.title) {
      const pl = players.find((x) => x.valid && x.player === np.player) || null;
      return { np, pl, sample: false };
    }
    if (ctx.preview) return { np: SAMPLE_TRACK, pl: null, sample: true };
    return { np: null, pl: null, sample: false };
  }
  // The track position in ms, moved on between the agent's samples.
  function positionMs(st, np) {
    const raw = Number(np.positionUs) || 0;
    const key = `${np.player}|${np.title}|${np.artist}`;
    const now = Date.now();
    if (st.key !== key || st.raw !== raw) { st.key = key; st.raw = raw; st.at = now; }
    const len = (Number(np.lengthUs) || 0) / 1000;
    let ms = raw / 1000 + (np.status === 'Playing' ? now - st.at : 0);
    if (len > 0) ms = Math.min(ms, len);
    return Math.max(0, ms);
  }
  // A cover picture through the panel's media-art route, when the player
  // publishes one and it has not failed before.
  const badArt = new Set();
  function artUrl(pl) {
    const a = pl && typeof pl.art === 'string' ? pl.art : '';
    if (!/^(https:\/\/|file:\/\/\/)/.test(a)) return '';
    const u = `edgeline-plugin://kit/media-art?u=${encodeURIComponent(a)}`;
    return badArt.has(u) ? '' : u;
  }
  function artImg(url, cls, rerender) {
    const im = h('img', cls);
    im.alt = '';
    im.draggable = false;
    im.src = url;
    im.addEventListener('error', () => { if (!badArt.has(url)) { badArt.add(url); if (rerender) rerender(); } });
    return im;
  }
  // A cover made from the album's name when there is no picture.
  function fauxCover(cls, seed, letter) {
    const e = add(h('div', `${cls} m2-faux`), h('span', 'm2-faux-l', letter || initial(seed)));
    const hh = hue(seed);
    e.style.setProperty('--h1', `hsl(${hh} 62% 46%)`);
    e.style.setProperty('--h2', `hsl(${(hh + 48) % 360} 70% 24%)`);
    return e;
  }

  // ============================================================== the audio
  // One <audio> for radio and podcasts. state: idle | loading | playing |
  // paused | error. The owner is the tile that started it.
  const AU = root.__m2Audio || (root.__m2Audio = { el: null, owner: '', src: '', kind: '', title: '', sub: '', state: 'idle', err: '', redraw: null, doc: null, seen: 0, away: false, pos: {}, dur: 0, cur: 0, timer: 0 });
  function audioEl() {
    if (AU.el) return AU.el;
    let el = null;
    try { el = typeof root.Audio === 'function' ? new root.Audio() : null; } catch { el = null; }
    if (!el || typeof el.play !== 'function') return null;
    el.preload = 'none';
    const set = (st, err) => { AU.state = st; AU.err = err || ''; if (AU.redraw) { try { AU.redraw(); } catch { /* tile gone */ } } };
    el.addEventListener('playing', () => set('playing'));
    el.addEventListener('waiting', () => { if (AU.state !== 'idle') set('loading'); });
    el.addEventListener('pause', () => { if (AU.state === 'playing' || AU.state === 'loading') set('paused'); });
    el.addEventListener('ended', () => { if (AU.kind === 'podcast') delete AU.pos[AU.src]; set('idle'); });
    el.addEventListener('error', () => { if (AU.state !== 'idle') set('error', 'The stream did not play: it may be offline, or this panel may not allow it.'); });
    el.addEventListener('timeupdate', () => {
      AU.cur = el.currentTime || 0;
      AU.dur = Number.isFinite(el.duration) ? el.duration : 0;
      if (AU.kind === 'podcast' && AU.cur > 5) AU.pos[AU.src] = AU.cur;
    });
    AU.el = el;
    return el;
  }
  function audioStop() {
    if (AU.el) { try { AU.el.pause(); AU.el.removeAttribute('src'); AU.el.load(); } catch { /* fine */ } }
    AU.state = 'idle'; AU.owner = ''; AU.src = ''; AU.err = '';
    clearInterval(AU.timer); AU.timer = 0;
    try { if (root.navigator && root.navigator.mediaSession) root.navigator.mediaSession.metadata = null; } catch { /* fine */ }
  }
  // Starts src for a tile. Returns false when this window has no audio.
  function audioPlay(o) {
    const el = audioEl();
    if (!el) return false;
    AU.owner = o.owner; AU.src = o.src; AU.kind = o.kind; AU.title = o.title; AU.sub = o.sub || ''; AU.err = ''; AU.state = 'loading';
    AU.cur = 0; AU.dur = 0;
    el.src = o.src;
    el.volume = clamp(o.volume, 0, 1);
    try { if (o.at > 0) el.currentTime = o.at; } catch { /* not seekable yet */ }
    const pr = el.play();
    if (pr && typeof pr.catch === 'function') pr.catch(() => { if (AU.src === o.src) { AU.state = 'error'; AU.err = 'The stream did not play: it may be offline, or this panel may not allow it.'; if (AU.redraw) AU.redraw(); } });
    try {
      if (root.navigator && root.navigator.mediaSession && typeof root.MediaMetadata === 'function')
        root.navigator.mediaSession.metadata = new root.MediaMetadata({ title: o.title, artist: o.sub || '', album: o.kind === 'radio' ? 'Internet radio' : 'Podcast' });
    } catch { /* fine */ }
    // Stops by itself when the tile is removed (or, if asked, left).
    clearInterval(AU.timer);
    AU.timer = setInterval(() => {
      if (!AU.owner) { clearInterval(AU.timer); AU.timer = 0; return; }
      if (!tileOnPages(AU.doc, AU.owner) || (AU.away && Date.now() - AU.seen > 5000)) { audioStop(); }
    }, 2500);
    return true;
  }
  function audioToggle() {
    const el = AU.el;
    if (!el) return;
    if (AU.state === 'playing' || AU.state === 'loading') el.pause();
    else { AU.state = 'loading'; const pr = el.play(); if (pr && pr.catch) pr.catch(() => {}); }
  }
  // Called by an audio tile on every render: keeps its redraw and the doc.
  function audioSeen(ctx, away) {
    if (ctx.preview || AU.owner !== ctx.tile.id) return;
    AU.seen = Date.now();
    AU.doc = (ctx.extra && ctx.extra.pages) || AU.doc;
    AU.away = !!away;
    AU.redraw = ctx.rerender || null;
  }
  // Other players (Spotify, a browser) pause when the panel starts a stream,
  // unless what is playing is the panel itself.
  function pauseOthers(ctx) {
    const np = (ctx.s || {}).nowPlaying || {};
    if (np.valid && np.status === 'Playing' && !/chrom|electron|edgeline|xenon/i.test(np.player || '')) ctx.act('media', { action: 'pause', player: np.player });
  }
  W.m2Audio = { state: () => ({ ...AU, el: undefined }), stop: audioStop };

  // ======================================================== synced lyrics

  const SAMPLE_LYRICS = {
    found: true, instrumental: false, plain: [], track: 'Glass Harbour', artist: 'The Quiet Lights',
    synced: [[52000, 'Lanterns on the water, slow and gold'], [57500, 'Every boat a promise that the harbour told'], [63000, 'I kept your letters folded in my coat'],
      [68000, 'Reading out the weather like a note'], [73000, 'Hold on, the tide is turning'], [77500, 'Hold on, the lights are burning low'],
      [82000, 'Glass harbour, carry me home'], [87500, 'Through the quiet, through the foam'], [93000, 'Glass harbour, I can see the shore'],
      [98500, 'Nothing is as far as it was before'], [104000, '(Instrumental)'], [112000, 'Morning on the jetty, salt and rain'], [117500, 'Every gull is calling out your name']],
  };
  W.define({
    id: 'synced-lyrics', family: ['now-playing', 7], name: 'Synced lyrics', category: 'media', icon: 'fa-solid fa-microphone-lines',
    desc: 'The words of the playing song, line by line in time with the music, from LRCLIB. Bigger tiles show more lines.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    live: 400,
    props: [
      { key: 'offset', label: 'Shift the timing (ms, + is later)', type: 'number', default: 0, min: -5000, max: 5000 },
      { key: 'side', label: 'Track beside the words on wide tiles', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile, rerender } = ctx;
      c.classList.add('w-synced-lyrics');
      const d = dims(tile);
      const { np, pl, sample } = nowOf(ctx);
      if (!np) { top(c, 'LYRICS'); return none(c, 'Nothing playing', 'The words appear here with the song.'); }
      const st = state(`m2-lyr:${tile.id}`, {});
      const posMs = positionMs(st, np) + (Number(p.offset) || 0);
      const lenMs = (Number(np.lengthUs) || 0) / 1000;
      const params = { artist: np.artist || '', title: np.title || '', album: np.album || '', dur: Math.round(lenMs / 1000) };
      const draw = (f, isSample) => {
        const side = p.side && d.ratio > 2.6 && tile.w >= 7;
        if (!side) top(c, 'LYRICS', [np.title, np.artist].filter(Boolean).join(' · '), isSample || sample);
        const body = put(c, h('div', `m2-lyr-body${side ? ' side' : ''}`));
        if (side) {
          const url = artUrl(pl);
          const card = put(body, h('div', 'm2-lyr-track'));
          const panelW = d.IW * 0.34;
          card.style.width = `${panelW.toFixed(0)}px`;
          const art = put(card, url ? artImg(url, 'm2-lyr-art', rerender) : fauxCover('m2-lyr-art', np.album || np.title));
          const artSide = Math.min(d.IH * 0.9, panelW * 0.5);
          art.style.width = art.style.height = `${artSide.toFixed(0)}px`;
          add(card, add(h('div', 'm2-lyr-meta'), isSample || sample ? h('span', 'm2-sample', 'SAMPLE') : null,
            h('div', 'm2-lyr-title', np.title), h('div', 'm2-lyr-artist', [np.artist, np.album].filter(Boolean).join(' — ')),
            lenMs > 0 ? h('div', 'm2-lyr-time', `${mmss(posMs / 1000)} / ${mmss(lenMs / 1000)}`) : null));
        }
        const box = put(body, h('div', 'm2-lyr-lines'));
        if (!f.found) {
          box.classList.add('m2-lyr-msg');
          box.dataset.icon = 'fa-solid fa-microphone-lines';
          return none(box, 'No lyrics found', `LRCLIB has no words for “${np.title}” yet.`);
        }
        if (f.instrumental || (!f.synced.length && !f.plain.some(Boolean))) {
          box.classList.add('m2-lyr-msg');
          box.dataset.icon = 'fa-solid fa-guitar';
          return none(box, 'Instrumental', 'No words to this one: just listen.');
        }
        const synced = f.synced.length > 0;
        const all = synced ? f.synced.map(([t, x]) => [t, x || '♪']) : f.plain.filter(Boolean).map((x) => [0, x]);
        // The current line: the last one whose time has come (before the
        // first, a counting-in dot row); unsynced text scrolls with the song.
        let cur = -1;
        if (synced) { for (let i = 0; i < all.length; i++) if (all[i][0] <= posMs) cur = i; else break; }
        else cur = lenMs > 0 ? Math.floor((posMs / lenMs) * all.length) : 0;
        // Rows that fit: the current line is 1.5 times a normal one.
        const avail = (side ? d.IH : d.IH - headPx(d)) - (lenMs > 0 && !side ? 6 : 0);
        const boxW = side ? d.IW * 0.66 : d.IW;
        let n = clamp(Math.floor(avail / clamp(d.fs * 1.8, 34, 100)), 1, 11);
        if (n % 2 === 0) n -= 1;
        n = Math.max(1, n);
        const rowH = avail / (n + 0.5);
        const fsRow = clamp(rowH * 0.5, 12, side ? 56 : 48);
        box.style.setProperty('--n', String(n));
        const half = Math.floor(n / 2);
        const startAt = cur - half;
        for (let k = 0; k < n; k++) {
          const i = startAt + k;
          const isCur = i === cur;
          const dist = Math.abs(i - cur);
          let text = i >= 0 && i < all.length ? all[i][1] : '';
          if (i === -1 && cur === -1 && synced && all.length) text = '● ● ●';
          const row = put(box, h('div', `m2-lyr-row${isCur ? ' cur' : ''}${i < cur ? ' past' : ''}`, text));
          let fsz = isCur ? Math.min(fsRow * 1.5, rowH * 1.5 * 0.62) : fsRow;
          // A long line shrinks to fit its row rather than lose its end; the
          // current one may take two lines first.
          const need = text.length * 0.5 * fsz;
          if (isCur && need > boxW) {
            row.classList.add('wrap');
            fsz = Math.max(Math.min(fsRow, fsz), Math.min(fsz, fsz * ((boxW * 2) / need), (rowH * 1.5) / 2.6));
          } else if (need > boxW) fsz = Math.max(12, fsz * (boxW / need));
          row.style.fontSize = `${fsz.toFixed(1)}px`;
          row.style.opacity = isCur ? '1' : String(clamp(0.62 - dist * 0.12, 0.18, 0.62));
          if (isCur) row.style.flexGrow = '1.5';
          if (isCur && synced && i >= 0 && i + 1 < all.length && !row.classList.contains('wrap')) {
            // How far through the line we are, as an underline sweep.
            const span = Math.max(1, all[i + 1][0] - all[i][0]);
            row.style.setProperty('--lp', `${clamp(((posMs - all[i][0]) / span) * 100, 0, 100).toFixed(1)}%`);
          }
        }
        if (!synced) add(c, h('div', 'm2-lyr-note', 'Not synced: following the song roughly'));
        if (lenMs > 0) {
          const prog = put(c, h('div', 'm2-lyr-prog'));
          put(prog, h('div', 'm2-lyr-fill')).style.width = `${clamp((posMs / lenMs) * 100, 0, 100).toFixed(2)}%`;
        }
        return c;
      };
      if (sample) return draw(SAMPLE_LYRICS, true);
      return withData(c, ctx, 'mw_lyrics', params, () => SAMPLE_LYRICS, draw, 4, 'Lyrics not available');
    },
  });

  // ========================================================= internet radio

  const SAMPLE_RADIO = {
    tag: 'jazz', cc: '', stations: [
      { id: 's1', name: 'Harbour Jazz FM', url: 'https://example.invalid/a', codec: 'MP3', bitrate: 192, country: 'Netherlands', cc: 'NL', tags: ['jazz', 'smooth'], logo: '' },
      { id: 's2', name: 'Blue Note Lounge', url: 'https://example.invalid/b', codec: 'AAC', bitrate: 128, country: 'France', cc: 'FR', tags: ['jazz', 'lounge'], logo: '' },
      { id: 's3', name: 'Night Owl Radio', url: 'https://example.invalid/c', codec: 'MP3', bitrate: 320, country: 'United States', cc: 'US', tags: ['bebop'], logo: '' },
      { id: 's4', name: 'Café Saxophone', url: 'https://example.invalid/d', codec: 'OGG', bitrate: 160, country: 'Germany', cc: 'DE', tags: ['saxophone'], logo: '' },
      { id: 's5', name: 'Late Swing', url: 'https://example.invalid/e', codec: 'MP3', bitrate: 128, country: 'Italy', cc: 'IT', tags: ['swing'], logo: '' },
      { id: 's6', name: 'Rainy Day Jazz', url: 'https://example.invalid/f', codec: 'AAC', bitrate: 96, country: 'Japan', cc: 'JP', tags: ['chill'], logo: '' },
      { id: 's7', name: 'Piano Bar 24/7', url: 'https://example.invalid/g', codec: 'MP3', bitrate: 128, country: 'Canada', cc: 'CA', tags: ['piano'], logo: '' },
      { id: 's8', name: 'Cool Train', url: 'https://example.invalid/h', codec: 'MP3', bitrate: 256, country: 'Sweden', cc: 'SE', tags: ['cool jazz'], logo: '' },
    ],
  };
  // "Name | https://stream" lines from the settings.
  function myStations(text) {
    return lines(text, 24).map((l) => {
      const i = l.lastIndexOf('|');
      const name = (i > 0 ? l.slice(0, i) : '').trim();
      const url = (i > 0 ? l.slice(i + 1) : l).trim();
      if (!/^https:\/\/[^\s"<>]+$/i.test(url)) return null;
      return { id: `my:${url}`, name: name || url.replace(/^https:\/\//, '').split('/')[0], url, codec: '', bitrate: 0, country: '', cc: '', tags: [], logo: '', mine: true };
    }).filter(Boolean);
  }
  // Three little bars that dance while a station plays.
  function eqBars(go) {
    const eq = h('span', `m2-eq${go ? ' go' : ''}`);
    for (let i = 0; i < 3; i++) { const b = h('i'); syncAnim(b, 700 + i * 160); add(eq, b); }
    return eq;
  }
  function stationLogo(stn, cls) {
    if (stn.logo && /^data:image\//.test(stn.logo)) { const im = h('img', `${cls} m2-logo-img`); im.alt = ''; im.src = stn.logo; return add(h('span', `${cls} m2-logo-plate`), im); }
    return fauxCover(cls, stn.name, initial(stn.name));
  }
  W.define({
    id: 'internet-radio', name: 'Internet radio', category: 'media', icon: 'fa-solid fa-radio',
    desc: 'Live radio on the panel: the most played stations for a genre from radio-browser.info, plus your own. Tap one to listen.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'tag', label: 'Genre (a radio-browser tag)', type: 'text', default: 'jazz', placeholder: 'jazz, lofi, classical, news, rock' },
      { key: 'country', label: 'Country (two letters, empty: any)', type: 'text', default: '' },
      { key: 'count', label: 'Stations from the directory', type: 'number', default: 12, min: 1, max: 24 },
      { key: 'stations', label: 'Your stations (Name | https://stream, one per line)', type: 'textarea', default: '' },
      { key: 'volume', label: 'Volume', type: 'range', default: 70, min: 5, max: 100 },
      { key: 'pause', label: 'Pause other players when the radio starts', type: 'bool', default: true },
      { key: 'away', label: 'Stop when I leave this page', type: 'bool', default: false },
    ],
    render(c, ctx) {
      const { props: p0, tile, preview, rerender } = ctx;
      c.classList.add('w-internet-radio');
      const { p, save } = persisted(ctx, 'radio');
      const d = dims(tile);
      audioSeen(ctx, p.away);
      const mine = myStations(p.stations);
      const tagWord = String(p.tag || '').trim().toLowerCase();
      const cc = String(p.country || '').trim().toUpperCase();
      const draw = (f, isSample) => {
        const all = [...mine, ...((f && f.stations) || [])];
        const ours = AU.owner === tile.id && AU.state !== 'idle';
        const on = ours ? all.find((x) => x.url === AU.src) || { name: AU.title, url: AU.src, codec: '', bitrate: 0, country: AU.sub, tags: [], logo: '' } : null;
        const vol = clamp(Number(p.volume) || 70, 5, 100);
        const tap = (stn) => {
          if (preview || isSample) return;
          if (AU.owner === tile.id && AU.src === stn.url && AU.state !== 'idle' && AU.state !== 'error') { audioStop(); rerender && rerender(); return; }
          if (p0.pause) pauseOthers(ctx);
          if (!audioPlay({ owner: tile.id, src: stn.url, kind: 'radio', title: stn.name, sub: [stn.country, stn.codec].filter(Boolean).join(' · '), volume: vol / 100 })) return;
          audioSeen(ctx, p.away);
          rerender && rerender();
        };
        const setVol = (v) => { const nv = clamp(Math.round(v / 5) * 5, 5, 100); if (AU.el && AU.owner === tile.id) AU.el.volume = nv / 100; save({ volume: nv }); if (rerender) rerender(); };
        const meta = on ? (AU.state === 'error' ? 'NO SIGNAL' : AU.state === 'loading' ? 'TUNING…' : AU.state === 'paused' ? 'PAUSED' : 'ON AIR')
          : `${(tagWord || 'all').toUpperCase()}${cc ? ` · ${cc}` : ''}`;
        top(c, 'RADIO', meta, isSample);
        if (!all.length) return none(c, 'No stations', 'Pick a genre or add your own in the settings.');
        const wide = d.ratio > 1.9;
        const body = put(c, h('div', `m2-rad-body${wide ? ' wide' : ''}`));
        const availH = d.IH - headPx(d);
        // The station on air: logo, name, a live light, volume and stop.
        const nowPanel = (compact) => {
          const stn = on || all[0];
          const panel = add(h('div', `m2-rad-now${on ? ' on' : ''}${compact ? ' compact' : ''}${on && AU.state === 'error' ? ' err' : ''}`));
          // Off air: the genre and how many stations, and a play button for the top one.
          add(panel, on ? stationLogo(stn, 'm2-rad-logo') : add(h('span', 'm2-rad-logo m2-rad-genre'), icon('fa-solid fa-tower-broadcast')));
          const txt = put(panel, h('div', 'm2-rad-txt'));
          add(txt, h('div', 'm2-rad-name', on ? stn.name : `${tagWord ? tagWord.charAt(0).toUpperCase() + tagWord.slice(1) : 'Your'} radio`));
          const live = on && AU.state === 'playing';
          add(txt, add(h('div', 'm2-rad-sub'), on ? h('span', `m2-live${live ? ' pulse' : ''}`) : null,
            h('span', null, on && AU.state === 'error' ? AU.err : on ? [AU.state === 'loading' ? 'Tuning in' : AU.state === 'paused' ? 'Paused' : 'Live', stn.codec && `${stn.codec}${stn.bitrate ? ` ${stn.bitrate}k` : ''}`, stn.country].filter(Boolean).join(' · ')
              : `${all.length} station${all.length === 1 ? '' : 's'}${cc ? ` in ${cc}` : ''} · tap one, or play for ${stn.name}`)));
          const ctl = put(panel, h('div', 'm2-rad-ctl'));
          if (!compact) add(ctl, ibtn('m2-rbtn', 'fa-solid fa-volume-low', null, () => setVol(vol - 10)), h('span', 'm2-rad-vol', `${vol}`), ibtn('m2-rbtn', 'fa-solid fa-volume-high', null, () => setVol(vol + 10)));
          add(ctl, ibtn(`m2-rbtn m2-rplay${on ? ' on' : ''}`, on ? (AU.state === 'paused' ? 'fa-solid fa-play' : 'fa-solid fa-stop') : 'fa-solid fa-play', null, () => {
            if (on) { if (AU.state === 'paused') audioToggle(); else audioStop(); if (rerender) rerender(); } else tap(stn);
          }));
          return panel;
        };
        const grid = (box, w, hgt) => {
          const minW = clamp(d.fs * 7.2, 150, 300);
          const cellH = clamp(d.fs * 2.4, 44, 96);
          const cols = clamp(Math.min(Math.floor(w / minW), all.length), 1, 6);
          const rows = clamp(Math.min(Math.floor(hgt / cellH), Math.ceil(all.length / cols)), 1, 8);
          box.style.setProperty('--c', String(cols));
          box.style.setProperty('--r', String(rows));
          for (const stn of all.slice(0, cols * rows)) {
            const playing = AU.owner === tile.id && AU.src === stn.url && AU.state !== 'idle';
            add(box, add(button(`m2-rad-cell${playing ? ' on' : ''}`, null, () => tap(stn)), stationLogo(stn, 'm2-rad-clogo'),
              add(h('span', 'm2-rad-ctext'), h('span', 'm2-rad-cname', stn.name),
                h('span', 'm2-rad-cinfo', stn.mine ? 'Your station' : [stn.cc, stn.tags[0], stn.bitrate ? `${stn.bitrate}k` : ''].filter(Boolean).join(' · '))),
              playing ? eqBars(AU.state === 'playing') : null));
          }
        };
        if (wide && availH >= 200) {
          const np0 = put(body, nowPanel(false));
          const lg = np0.querySelector ? np0.querySelector('.m2-rad-logo') : null;
          if (lg) { const side = clamp(Math.min(availH * 0.34, d.IW * 0.38 * 0.4), 36, 200); lg.style.width = lg.style.height = `${side.toFixed(0)}px`; }
          grid(put(body, h('div', 'm2-rad-grid')), d.IW * 0.6, availH);
        } else if (availH > 180 || (on && availH > 120)) {
          body.classList.remove('wide');
          add(body, nowPanel(d.IW < 520));
          grid(put(body, h('div', 'm2-rad-grid')), d.IW, availH - clamp(d.fs * 2.6, 52, 110) - d.gap);
        } else if (on) {
          body.classList.remove('wide');
          add(body, nowPanel(true));
        } else grid(put(body, h('div', 'm2-rad-grid')), d.IW, availH);
        return c;
      };
      if (!tagWord && !cc) return draw({ stations: [] }, false);
      return withData(c, ctx, 'mw_radio', { tag: tagWord, country: cc, count: p.count }, () => SAMPLE_RADIO, draw, 3, 'Station list not available');
    },
  });

  // ============================================================== podcasts

  const SAMPLE_PODS = {
    shows: [{ name: 'Tiny Machines', author: 'Signal Studio', art: '' }, { name: 'The Long Walk', author: 'Field Notes', art: '' }, { name: 'Money, Simply', author: 'Ledger Audio', art: '' }],
    items: [
      { show: 0, title: 'Why your phone gets warm', at: Date.now() - 5 * 3600e3, dur: 1980, audio: 'https://example.invalid/1.mp3', url: '' },
      { show: 2, title: 'The hidden cost of free shipping', at: Date.now() - 26 * 3600e3, dur: 1420, audio: 'https://example.invalid/2.mp3', url: '' },
      { show: 1, title: 'Fifty miles of coastline in winter', at: Date.now() - 3 * 864e5, dur: 3120, audio: 'https://example.invalid/3.mp3', url: '' },
      { show: 0, title: 'A battery that charges in a minute', at: Date.now() - 6 * 864e5, dur: 2210, audio: 'https://example.invalid/4.mp3', url: '' },
      { show: 2, title: 'Rent or buy? The honest maths', at: Date.now() - 8 * 864e5, dur: 1660, audio: 'https://example.invalid/5.mp3', url: '' },
      { show: 1, title: 'The cartographer of small islands', at: Date.now() - 11 * 864e5, dur: 2840, audio: 'https://example.invalid/6.mp3', url: '' },
    ],
  };
  W.define({
    id: 'podcast-episodes', rows: '.m2-pod-list', name: 'Podcasts', category: 'media', icon: 'fa-solid fa-podcast',
    desc: 'The newest episodes of the shows you list, by name or feed address. Tap one to play it on the panel; it remembers where you stopped.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'shows', label: 'Shows (a name or an https feed address, one per line)', type: 'textarea', default: 'Planet Money\nSyntax\nRadiolab' },
      { key: 'count', label: 'Episodes', type: 'number', default: 12, min: 1, max: 30 },
      { key: 'play', label: 'Play on the panel (off: open in the browser)', type: 'bool', default: true },
      { key: 'volume', label: 'Volume', type: 'range', default: 80, min: 5, max: 100 },
      { key: 'pause', label: 'Pause other players when an episode starts', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile, preview, rerender, act } = ctx;
      c.classList.add('w-podcast-episodes');
      const d = dims(tile);
      audioSeen(ctx, false);
      const shows = String(p.shows || '').trim();
      if (!shows) { top(c, 'PODCASTS'); return none(c, 'No shows yet', 'List the shows you follow in the settings.'); }
      const draw = (f, isSample) => {
        const items = (f.items || []).filter((it) => f.shows[it.show]);
        const fails = (f.shows || []).filter((s) => s.error).length;
        const ours = AU.owner === tile.id && AU.state !== 'idle' && AU.kind === 'podcast';
        top(c, 'PODCASTS', ours ? (AU.state === 'loading' ? 'LOADING' : AU.state === 'error' ? 'COULD NOT PLAY' : AU.state === 'paused' ? 'PAUSED' : 'PLAYING')
          : `${items.length} EPISODES${fails ? ` · ${fails} SHOW${fails > 1 ? 'S' : ''} FAILED` : ''}`, isSample);
        if (!items.length) return none(c, 'No episodes', fails ? 'The shows could not be read: check the names.' : 'These shows have no episodes yet.');
        const showOf = (it) => f.shows[it.show] || { name: '', art: '' };
        const art = (it, cls) => {
          const s = showOf(it);
          if (s.art && /^data:image\//.test(s.art)) { const im = h('img', cls); im.alt = ''; im.src = s.art; return im; }
          return fauxCover(cls, s.name, initial(s.name));
        };
        const isOn = (it) => ours && AU.src === it.audio;
        const play = (it) => {
          if (preview || isSample) return;
          if (!p.play || !it.audio) { if (/^https:\/\//.test(it.url || '')) act('launch', { kind: 'url', target: it.url, browser: '' }); return; }
          if (isOn(it)) { audioToggle(); if (rerender) rerender(); return; }
          if (p.pause) pauseOthers(ctx);
          audioPlay({ owner: tile.id, src: it.audio, kind: 'podcast', title: it.title, sub: showOf(it).name, volume: clamp(Number(p.volume) || 80, 5, 100) / 100, at: AU.pos[it.audio] || 0 });
          audioSeen(ctx, false);
          if (rerender) rerender();
        };
        const skip = (sec) => { if (AU.el && ours) { try { AU.el.currentTime = clamp((AU.el.currentTime || 0) + sec, 0, AU.dur || 1e9); } catch { /* not seekable */ } } };
        const featured = (ours && items.find((it) => it.audio === AU.src)) || items[0];
        const wide = d.ratio > 2.4 && tile.w >= 6;
        const body = put(c, h('div', `m2-pod-body${wide ? ' wide' : ''}`));
        if (wide) {
          // The episode on (or the newest) large, beside the list.
          const on = isOn(featured);
          const card = put(body, h('div', `m2-pod-feat${on ? ' on' : ''}`));
          const fart = put(card, art(featured, 'm2-pod-fart'));
          const featPad = clamp(0.018 * Math.min(d.TW, d.TH) * 5, 8, 18);
          const fside = Math.min(d.IH - headPx(d) - 2 * featPad, d.IW * 0.4 * 0.45);
          fart.style.width = fart.style.height = `${Math.max(40, fside).toFixed(0)}px`;
          const txt = put(card, h('div', 'm2-pod-ftxt'));
          add(txt, h('div', 'm2-pod-fshow', showOf(featured).name), h('div', 'm2-pod-ftitle', featured.title),
            h('div', 'm2-pod-fsub', [dateText(featured.at), featured.dur ? mmss(featured.dur) : ''].filter(Boolean).join(' · ')));
          const dur = on && AU.dur > 0 ? AU.dur : featured.dur;
          const cur = on ? AU.cur : AU.pos[featured.audio] || 0;
          if (dur > 0) {
            const pr = put(txt, h('div', 'm2-pod-prog'));
            put(put(pr, h('div', 'm2-pod-bar')), h('div', 'm2-pod-fill')).style.width = `${clamp((cur / dur) * 100, 0, 100).toFixed(1)}%`;
            add(pr, h('span', 'm2-pod-t', cur > 0 ? `${mmss(cur)} / ${mmss(dur)}` : mmss(dur)));
          }
          if (on && AU.state === 'error') add(txt, h('div', 'm2-pod-err', AU.err));
          const ctl = put(txt, h('div', 'm2-pod-ctl'));
          add(ctl, ibtn('m2-rbtn', 'fa-solid fa-rotate-left', '15', () => skip(-15)),
            ibtn('m2-rbtn m2-rplay on', on && AU.state !== 'paused' && AU.state !== 'error' ? 'fa-solid fa-pause' : 'fa-solid fa-play', null, () => play(featured)),
            ibtn('m2-rbtn', 'fa-solid fa-rotate-right', '30', () => skip(30)));
        }
        const listBox = put(body, h('div', 'm2-pod-list'));
        const listW = wide ? d.IW * 0.58 : d.IW;
        const listH = d.IH - headPx(d);
        const two = listH >= 124;
        const rowMin = two ? 62 : 40;
        const n = clamp(Math.floor(listH / rowMin), 1, Math.min(items.length, 12));
        const cols = !wide && listW > 1100 && items.length > n ? 2 : 1;
        listBox.style.setProperty('--n', String(n));
        listBox.style.setProperty('--cols', String(cols));
        if (two) listBox.classList.add('two');
        for (const it of items.slice(0, n * cols)) {
          const on = isOn(it);
          const row = put(listBox, button(`m2-pod-row${on ? ' on' : ''}`, null, () => play(it)));
          add(row, art(it, 'm2-pod-art'));
          add(row, add(h('span', 'm2-pod-txt'), h('span', 'm2-pod-title', it.title),
            h('span', 'm2-pod-sub', [showOf(it).name, dateText(it.at), it.dur ? mmss(it.dur) : ''].filter(Boolean).join(' · '))));
          const resume = AU.pos[it.audio] > 0 && it.dur > 0 ? AU.pos[it.audio] / it.dur : 0;
          add(row, add(h('span', `m2-pod-play${on ? ' on' : ''}`), icon(on && AU.state !== 'paused' ? (AU.state === 'loading' ? 'fa-solid fa-circle-notch' : 'fa-solid fa-pause') : (p.play && it.audio ? 'fa-solid fa-play' : 'fa-solid fa-arrow-up-right-from-square'))));
          if (resume > 0.01 || on) put(row, h('span', 'm2-pod-rbar')).style.width = `${clamp((on && AU.dur ? AU.cur / AU.dur : resume) * 100, 1, 100).toFixed(1)}%`;
        }
        return c;
      };
      return withData(c, ctx, 'mw_podcasts', { shows, count: p.count }, () => SAMPLE_PODS, draw, 4, 'Podcasts not available');
    },
  });

  // ========================================================== album poster

  W.define({
    id: 'album-poster', family: ['now-playing', 4], name: 'Album poster', category: 'media', icon: 'fa-solid fa-image',
    desc: 'The playing album’s cover, big, on a glow of its own colours, with the track, time and buttons beside it. Tap the cover to pause.',
    size: { min: [2, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'controls', label: 'Buttons', type: 'bool', default: true },
      { key: 'progress', label: 'Time and progress', type: 'bool', default: true },
    ],
    live: 1000,
    render(c, ctx) {
      const { props: p, tile, act, preview, rerender } = ctx;
      c.classList.add('w-album-poster');
      const d = dims(tile);
      const { np, pl, sample } = nowOf(ctx);
      const url = np ? artUrl(pl) : '';
      const seed = np ? np.album || np.title : 'idle';
      // The glow: the cover itself, blurred, or colours from the album name.
      const glow = put(c, h('div', 'm2-ap-glow'));
      if (url) add(glow, artImg(url, 'm2-ap-blur', rerender));
      else { const hh = hue(seed); glow.style.setProperty('--h1', `hsl(${hh} 70% 42%)`); glow.style.setProperty('--h2', `hsl(${(hh + 60) % 360} 70% 30%)`); glow.classList.add('faux'); }
      add(c, h('div', 'm2-ap-shade'));
      if (!np) { c.classList.add('idle'); const idle = put(c, h('div', 'm2-ap-idle')); idle.dataset.icon = 'fa-solid fa-compact-disc'; return none(idle, 'Nothing playing', 'Start some music and its cover appears here.'); }
      const send = (action, extra) => { if (!preview && !sample) act('media', { action, ...(np.player ? { player: np.player } : {}), ...(extra || {}) }); };
      const tall = d.ratio < 1.25;
      const tiny = d.TW < 330 || d.TH < 200;
      const box = put(c, h('div', `m2-ap-box${tall ? ' tall' : ''}${tiny ? ' tiny' : ''}`));
      const coverSide = tiny ? Math.min(d.IW, d.IH) : tall ? Math.min(d.IW, d.IH * 0.62) : Math.min(d.IH, d.IW * 0.48);
      const cover = put(box, button('m2-ap-cover', null, () => send('playpause')));
      cover.style.width = `${coverSide.toFixed(0)}px`;
      cover.style.height = `${coverSide.toFixed(0)}px`;
      add(cover, url ? artImg(url, 'm2-ap-img', rerender) : fauxCover('m2-ap-img', seed));
      if (np.status !== 'Playing') add(cover, add(h('span', 'm2-ap-paused'), icon('fa-solid fa-play')));
      if (tiny && !tall) return c;
      const txt = put(box, h('div', 'm2-ap-txt'));
      const txtW = tall ? d.IW : d.IW - coverSide - d.gap * 2;
      const tH = tall ? d.IH - coverSide - d.gap : d.IH;
      if (sample) add(txt, h('span', 'm2-sample', 'SAMPLE'));
      const title = put(txt, h('div', 'm2-ap-title', np.title || 'Untitled'));
      const tfs = clamp(Math.min(tH * 0.2, (txtW / Math.max(6, (np.title || '').length * 0.52))), 15, 64);
      title.style.fontSize = `${tfs.toFixed(1)}px`;
      add(txt, h('div', 'm2-ap-artist', np.artist || ''));
      if (np.album && tH > 140) add(txt, h('div', 'm2-ap-album', np.album));
      const lenS = (Number(np.lengthUs) || 0) / 1e6;
      if (p.progress && lenS > 0 && tH > 110) {
        const st = state(`m2-ap:${tile.id}`, {});
        const pos = positionMs(st, np) / 1000;
        const pr = put(txt, h('div', 'm2-ap-prog'));
        put(put(pr, h('div', 'm2-ap-bar')), h('div', 'm2-ap-fill')).style.width = `${clamp((pos / lenS) * 100, 0, 100).toFixed(2)}%`;
        add(pr, add(h('div', 'm2-ap-times'), h('span', null, mmss(pos)), h('span', null, `−${mmss(lenS - pos)}`)));
      }
      if (p.controls && tH > 150 && txtW > 200) {
        add(txt, add(h('div', 'm2-ap-ctl'),
          ibtn('m2-ap-btn', 'fa-solid fa-backward-step', null, () => send('previous')),
          ibtn('m2-ap-btn main', np.status === 'Playing' ? 'fa-solid fa-pause' : 'fa-solid fa-play', null, () => send('playpause')),
          ibtn('m2-ap-btn', 'fa-solid fa-forward-step', null, () => send('next'))));
      }
      return c;
    },
  });

  // ======================================================= recently played

  // "epoch | artist | title | album" lines, newest first.
  function parseHistory(text) {
    return lines(text, 200).map((l) => {
      const [t, artist, title, album] = l.split('|').map((x) => x.trim());
      const at = Number(t) * 1000;
      return at > 0 && title ? { at, artist: artist || '', title, album: album || '' } : null;
    }).filter(Boolean);
  }
  const clean = (s) => String(s || '').replace(/[|\n\r]/g, ' ').trim().slice(0, 120);
  const SAMPLE_HISTORY = [
    ['The Quiet Lights', 'Glass Harbour', 'Low Tide Radio', 4], ['Maren Holt', 'Paper Comets', 'Small Hours', 9], ['Ostra', 'Northbound', 'Ostra', 14],
    ['The Quiet Lights', 'Salt and Rain', 'Low Tide Radio', 26], ['Juniper Sound', 'Old Television', 'Static Bloom', 37], ['Maren Holt', 'Kites', 'Small Hours', 52],
    ['Felix Arno', 'Rooftop in March', 'City Weather', 80], ['Ostra', 'Pale Fire', 'Ostra', 115], ['Juniper Sound', 'Signal', 'Static Bloom', 190], ['Felix Arno', 'Night Bus', 'City Weather', 260],
  ].map(([artist, title, album, min]) => ({ at: Date.now() - min * 60000, artist, title, album }));
  W.define({
    id: 'recently-played', rows: '.m2-rp-list', name: 'Recently played', category: 'media', icon: 'fa-solid fa-clock-rotate-left',
    desc: 'The songs you played lately, from any player, newest first, with how long ago. Kept in the tile, so it survives a restart.',
    size: { min: [3, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'keep', label: 'Songs to keep', type: 'number', default: 40, min: 5, max: 150 },
      { key: 'after', label: 'Count a song after (seconds)', type: 'number', default: 30, min: 5, max: 300 },
      { key: 'history', label: 'History (kept automatically; empty it to start over)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      c.classList.add('w-recently-played');
      const d = dims(tile);
      const { p, save } = persisted(ctx, 'hist');
      let list = parseHistory(p.history);
      const real = (ctx.s || {}).nowPlaying || {};
      // Record what is playing once it has played long enough.
      if (!preview && real.valid && real.title) {
        const st = state(`m2-rp:${tile.id}`, { key: '', since: 0 });
        const key = `${clean(real.artist)}|${clean(real.title)}`;
        if (real.status !== 'Playing') st.since = 0;
        else if (st.key !== key || !st.since) { st.key = key; st.since = Date.now(); }
        const last = list[0];
        const fresh = !last || `${clean(last.artist)}|${clean(last.title)}` !== key || Date.now() - last.at > 20 * 60000;
        if (st.since && Date.now() - st.since >= (Number(p.after) || 30) * 1000 && fresh && st.saved !== `${key}|${st.since}`) {
          st.saved = `${key}|${st.since}`;
          const entry = { at: Date.now(), artist: clean(real.artist), title: clean(real.title), album: clean(real.album) };
          list = [entry, ...list].slice(0, clamp(Number(p.keep) || 40, 5, 150));
          save({ history: list.map((e) => `${Math.round(e.at / 1000)} | ${e.artist} | ${e.title} | ${e.album}`).join('\n') });
        }
      }
      const sample = preview && !list.length;
      if (sample) list = SAMPLE_HISTORY;
      const today = list.filter((e) => new Date(e.at).toDateString() === new Date().toDateString()).length;
      top(c, 'RECENTLY PLAYED', list.length ? `${today} TODAY` : '', sample);
      if (!list.length) return none(c, 'Nothing yet', 'Songs you play for a while are listed here.');
      const availH = d.IH - headPx(d);
      const current = real.valid && real.status === 'Playing' ? `${clean(real.artist)}|${clean(real.title)}` : '';
      // A strip of cards on a short wide tile, a list otherwise.
      if (availH < 230 && d.IW / availH > 3.2) {
        const strip = put(c, h('div', 'm2-rp-strip'));
        const cardW = clamp(availH * 1.9, 150, 330);
        const n = clamp(Math.floor((d.IW + d.gap) / (cardW + d.gap)), 1, list.length);
        strip.style.setProperty('--n', String(n));
        for (const e of list.slice(0, n)) {
          const on = current === `${e.artist}|${e.title}`;
          add(strip, add(h('div', `m2-rp-card${on ? ' on' : ''}`), fauxCover('m2-rp-cover', e.album || e.title, initial(e.album || e.title)),
            add(h('div', 'm2-rp-ct'), h('div', 'm2-rp-title', e.title), h('div', 'm2-rp-artist', e.artist), h('div', 'm2-rp-when', on ? 'Playing now' : ago(e.at)))));
        }
        return c;
      }
      const cols = d.IW > 1000 ? 2 : 1;
      const n = clamp(Math.floor(availH / 44), 1, Math.ceil(list.length / cols));
      const box = put(c, h('div', 'm2-rp-list'));
      box.style.setProperty('--n', String(n));
      box.style.setProperty('--cols', String(cols));
      for (const e of list.slice(0, n * cols)) {
        const on = current === `${e.artist}|${e.title}`;
        add(box, add(h('div', `m2-rp-row${on ? ' on' : ''}`), fauxCover('m2-rp-dot', e.album || e.title, initial(e.album || e.title)),
          add(h('span', 'm2-rp-rt'), h('span', 'm2-rp-title', e.title), h('span', 'm2-rp-artist', [e.artist, e.album].filter(Boolean).join(' — '))),
          h('span', 'm2-rp-ago', on ? 'now' : shortAgo(e.at))));
      }
      return c;
    },
  });

  // ========================================================== sleep sounds

  const SOUNDS = {
    rain: { desc: 'Soft rain on a window', name: 'Rain', icon: 'fa-solid fa-cloud-rain', noise: 'pink', hp: 500, lp: 9000, lfo: 0.23, depth: 0.12, gain: 0.55 },
    ocean: { desc: 'Slow waves on a beach', name: 'Ocean', icon: 'fa-solid fa-water', noise: 'brown', hp: 40, lp: 1400, lfo: 0.085, depth: 0.75, gain: 0.9 },
    stream: { desc: 'Water over stones', name: 'Stream', icon: 'fa-solid fa-droplet', noise: 'pink', hp: 900, lp: 5000, lfo: 0.6, depth: 0.2, gain: 0.5 },
    fan: { desc: 'A low, steady hum', name: 'Fan', icon: 'fa-solid fa-fan', noise: 'brown', hp: 30, lp: 380, lfo: 0, depth: 0, gain: 1 },
    white: { desc: 'Even across every pitch', name: 'White noise', icon: 'fa-solid fa-wave-square', noise: 'white', hp: 20, lp: 16000, lfo: 0, depth: 0, gain: 0.18 },
    pink: { desc: 'Softer, like steady rain', name: 'Pink noise', icon: 'fa-solid fa-signal', noise: 'pink', hp: 20, lp: 16000, lfo: 0, depth: 0, gain: 0.32 },
    brown: { desc: 'Deep and rumbling', name: 'Brown noise', icon: 'fa-solid fa-mountain', noise: 'brown', hp: 20, lp: 4000, lfo: 0, depth: 0, gain: 0.85 },
  };
  const SND = root.__m2Sleep || (root.__m2Sleep = new Map());   // tile id → { ac, src, master, until, sound, doc, timer }
  function noiseBuffer(ac, kind) {
    const len = ac.sampleRate * 6;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') data[i] = w;
        else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; data[i] = last * 3.5; }
        else {   // pink (Paul Kellet's refined filter)
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
        }
      }
      // Cross-fade the ends so the loop has no click.
      const fade = Math.floor(ac.sampleRate * 0.05);
      for (let i = 0; i < fade; i++) { const a = i / fade; data[len - fade + i] = data[len - fade + i] * (1 - a) + data[i] * a; }
    }
    return buf;
  }
  function sleepStop(id, fadeS = 1.2) {
    const s = SND.get(id);
    if (!s) return;
    SND.delete(id);
    clearInterval(s.timer);
    try {
      const t = s.ac.currentTime;
      s.master.gain.cancelScheduledValues(t);
      s.master.gain.setValueAtTime(s.master.gain.value, t);
      s.master.gain.linearRampToValueAtTime(0, t + fadeS);
      setTimeout(() => { try { s.ac.close(); } catch { /* closed */ } }, fadeS * 1000 + 200);
    } catch { /* closed */ }
  }
  function sleepStart(id, soundKey, vol, minutes, doc) {
    sleepStop(id, 0.4);
    const AC = root.AudioContext || root.webkitAudioContext;
    if (typeof AC !== 'function') return false;
    const sd = SOUNDS[soundKey] || SOUNDS.rain;
    let ac;
    try { ac = new AC(); } catch { return false; }
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac, sd.noise);
    src.loop = true;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = sd.hp;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = sd.lp;
    const wave = ac.createGain(); wave.gain.value = 1 - sd.depth / 2;
    if (sd.lfo > 0) {
      const lfo = ac.createOscillator(); lfo.frequency.value = sd.lfo;
      const amt = ac.createGain(); amt.gain.value = sd.depth / 2;
      lfo.connect(amt); amt.connect(wave.gain); lfo.start();
    }
    const master = ac.createGain();
    master.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(wave); wave.connect(master); master.connect(ac.destination);
    src.start();
    const level = sd.gain * clamp(vol, 0, 1);
    master.gain.linearRampToValueAtTime(level, ac.currentTime + 2.5);
    const s = { ac, master, sound: soundKey, level, started: Date.now(), until: minutes > 0 ? Date.now() + minutes * 60000 : 0, doc, timer: 0 };
    s.timer = setInterval(() => {
      if (!tileOnPages(s.doc, id)) { sleepStop(id); return; }
      if (s.until && Date.now() >= s.until - 30000 && !s.fading) {
        // The last half minute fades out, then it stops.
        s.fading = true;
        const t = ac.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + 30);
      }
      if (s.until && Date.now() >= s.until) sleepStop(id, 0.2);
    }, 1000);
    SND.set(id, s);
    return true;
  }
  W.define({
    id: 'sleep-sounds', name: 'Sleep sounds', category: 'media', icon: 'fa-solid fa-moon',
    desc: 'Rain, ocean, a stream, a fan or soft noise, made right here with no download, with a timer that fades it out.',
    size: { min: [2, 2], def: [5, 3], max: [12, 6] },
    props: [
      { key: 'sound', label: 'Sound', type: 'select', default: 'rain', options: Object.entries(SOUNDS).map(([k, v]) => [k, v.name]) },
      { key: 'minutes', label: 'Fade out after', type: 'select', default: '30', options: [['0', 'Never'], ['15', '15 min'], ['30', '30 min'], ['45', '45 min'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours']] },
      { key: 'volume', label: 'Volume', type: 'range', default: 50, min: 5, max: 100 },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      c.classList.add('w-sleep-sounds');
      const d = dims(tile);
      const { p, save } = persisted(ctx, 'sleep');
      const run = SND.get(tile.id);
      if (run) run.doc = (ctx.extra && ctx.extra.pages) || run.doc;
      const key = SOUNDS[p.sound] ? p.sound : 'rain';
      const sd = SOUNDS[run ? run.sound : key] || SOUNDS.rain;
      const vol = clamp(Number(p.volume) || 50, 5, 100);
      const minutes = Number(p.minutes) || 0;
      const canPlay = typeof (root.AudioContext || root.webkitAudioContext) === 'function';
      const toggle = () => {
        if (preview) return;
        if (run) sleepStop(tile.id);
        else if (!sleepStart(tile.id, key, vol / 100, minutes, ctx.extra && ctx.extra.pages)) return;
        if (rerender) rerender();
      };
      const pick = (k) => {
        save({ sound: k });
        if (!preview && SND.get(tile.id)) sleepStart(tile.id, k, vol / 100, minutes, ctx.extra && ctx.extra.pages);
        if (rerender) rerender();
      };
      const setVol = (v) => {
        const nv = clamp(Math.round(v / 5) * 5, 5, 100);
        save({ volume: nv });
        const s = SND.get(tile.id);
        if (s && !s.fading) { const sdd = SOUNDS[s.sound] || SOUNDS.rain; s.level = sdd.gain * nv / 100; try { s.master.gain.setTargetAtTime(s.level, s.ac.currentTime, 0.2); } catch { /* closed */ } }
        if (rerender) rerender();
      };
      const setTimer = (m) => {
        save({ minutes: String(m) });
        const s = SND.get(tile.id);
        if (s) { s.until = m > 0 ? Date.now() + m * 60000 : 0; s.fading = false; try { s.master.gain.cancelScheduledValues(s.ac.currentTime); s.master.gain.setTargetAtTime(s.level, s.ac.currentTime, 0.3); } catch { /* closed */ } }
        if (rerender) rerender();
      };
      const left = run && run.until ? Math.max(0, run.until - Date.now()) : 0;
      const small = d.TW < 400;
      top(c, small ? 'SLEEP' : 'SLEEP SOUNDS', run ? (left ? `${small ? '' : 'FADES IN '}${mmss(left / 1000)}` : 'PLAYING') : minutes ? `${small ? '' : 'TIMER '}${minutes} MIN` : small ? '∞' : 'NO TIMER');
      if (!canPlay && !preview) return none(c, 'No sound here', 'This window cannot make sound.');
      const availH = d.IH - headPx(d);
      const wide = d.ratio > 1.7;
      const body = put(c, h('div', `m2-sl-body${wide ? ' wide' : ''}`));
      const orbSize = wide ? Math.min(availH, d.IW * 0.34) : Math.min(d.IW * 0.9, availH * (d.TH > 300 ? (d.ratio < 0.7 ? 0.4 : 0.55) : 0.78));
      const orb = put(body, button(`m2-sl-orb${run ? ' on' : ''}`, null, toggle));
      orb.style.width = orb.style.height = `${orbSize.toFixed(0)}px`;
      const ring = put(orb, h('span', 'm2-sl-ring'));
      syncAnim(ring, 8000);
      add(orb, add(h('span', 'm2-sl-ic'), icon(sd.icon)));
      add(orb, h('span', 'm2-sl-state', run ? 'Tap to stop' : 'Tap to play'));
      if (!wide && availH < 250) return c;
      const side = put(body, h('div', 'm2-sl-side'));
      add(side, add(h('div', 'm2-sl-title'), h('div', 'm2-sl-name', sd.name), h('div', 'm2-sl-desc', sd.desc)));
      if (run && left) {
        const pr = put(side, h('div', 'm2-sl-timer'));
        put(put(pr, h('div', 'm2-sl-bar')), h('div', 'm2-sl-fill')).style.width = `${clamp((left / (run.until - run.started)) * 100, 0, 100).toFixed(1)}%`;
      }
      const chips = put(side, h('div', 'm2-sl-chips'));
      const sideW = wide ? d.IW - orbSize - d.gap * 2 : d.IW;
      const order = Object.keys(SOUNDS);
      const labels = sideW > order.length * 125;
      const showN = labels ? order.length : clamp(Math.floor(sideW / 58), 3, order.length);
      for (const k of order.slice(0, showN).concat(order.indexOf(key) >= showN ? [key] : [])) {
        add(chips, ibtn(`m2-sl-chip${k === (run ? run.sound : key) ? ' on' : ''}`, SOUNDS[k].icon, labels ? SOUNDS[k].name.replace(' noise', '') : null, () => pick(k)));
      }
      const row = put(side, h('div', 'm2-sl-row'));
      add(row, ibtn('m2-rbtn', 'fa-solid fa-volume-low', null, () => setVol(vol - 10)), h('span', 'm2-sl-vol', `${vol}%`), ibtn('m2-rbtn', 'fa-solid fa-volume-high', null, () => setVol(vol + 10)));
      if (sideW > 300) {
        const tm = put(row, h('span', 'm2-sl-tm'));
        for (const m of [0, 15, 30, 60]) add(tm, button(`m2-sl-tchip${minutes === m ? ' on' : ''}`, m ? `${m}′` : '∞', () => setTimer(m)));
      }
      return c;
    },
  });

  // ========================================================= media players

  const PLAYER_ICON = [[/spotify/i, 'fa-brands fa-spotify'], [/firefox/i, 'fa-brands fa-firefox-browser'], [/chrom/i, 'fa-brands fa-chrome'],
    [/youtube/i, 'fa-brands fa-youtube'], [/vlc/i, 'fa-solid fa-film'], [/mpv|totem|celluloid/i, 'fa-solid fa-film'], [/edge/i, 'fa-brands fa-edge'],
    [/brave/i, 'fa-brands fa-brave'], [/soundcloud/i, 'fa-brands fa-soundcloud'], [/rhythmbox|lollypop|amberol|elisa|strawberry|clementine|audacious/i, 'fa-solid fa-compact-disc']];
  const playerIcon = (name) => (PLAYER_ICON.find(([re]) => re.test(name || '')) || [0, 'fa-solid fa-music'])[1];
  const playerName = (name) => { const s = String(name || 'player').replace(/\.instance\d+$/, '').replace(/^org\.mpris\.MediaPlayer2\./, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const SAMPLE_PLAYERS = [
    { valid: true, player: 'spotify', status: 'Playing', title: 'Glass Harbour', artist: 'The Quiet Lights', album: 'Low Tide Radio', positionUs: 74e6, lengthUs: 226e6, canSeek: true },
    { valid: true, player: 'firefox', status: 'Paused', title: 'How bridges are built · a short film', artist: 'Field Notes', album: '', positionUs: 312e6, lengthUs: 1024e6, canSeek: true },
    { valid: true, player: 'vlc', status: 'Stopped', title: 'Lecture 4: Waves', artist: '', album: '', positionUs: 0, lengthUs: 0, canSeek: false },
  ];
  W.define({
    id: 'media-players', rows: '.m2-pl-list', name: 'Players', category: 'media', icon: 'fa-solid fa-layer-group',
    desc: 'Every app playing or paused at once (music, browser, video), each with its own track, progress and buttons.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'stopped', label: 'Show stopped players', type: 'bool', default: false }],
    render(c, ctx) {
      const { props: p, tile, act, preview } = ctx;
      c.classList.add('w-media-players');
      const d = dims(tile);
      let list = ((ctx.s || {}).players || []).filter((x) => x && x.valid && (p.stopped || x.status !== 'Stopped'));
      const sample = preview && !list.length;
      if (sample) list = SAMPLE_PLAYERS.filter((x) => p.stopped || x.status !== 'Stopped');
      const rank = { Playing: 0, Paused: 1, Stopped: 2 };
      list = list.slice().sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
      const playing = list.filter((x) => x.status === 'Playing').length;
      top(c, 'PLAYERS', list.length ? `${list.length} OPEN${playing ? ` · ${playing} PLAYING` : ''}` : '', sample);
      if (!list.length) return none(c, 'No players', (ctx.s || {}).sessionBusOk === false ? 'No session bus to listen on.' : 'Open a music or video app and it appears here.');
      const availH = d.IH - headPx(d);
      const asCols = d.ratio > 2.6 && list.length <= Math.floor(d.IW / 300);
      const n = asCols ? list.length : clamp(Math.floor(availH / 56), 1, list.length);
      const box = put(c, h('div', `m2-pl-list${asCols ? ' cols' : ''}`));
      box.style.setProperty('--n', String(n));
      const roomy = asCols ? availH > 150 : availH / n > 84;
      if (roomy) box.classList.add('roomy');
      for (const pl of list.slice(0, n)) {
        const send = (action) => { if (!preview && !sample) act('media', { action, player: pl.player }); };
        const row = put(box, h('div', `m2-pl-row ${String(pl.status || '').toLowerCase()}`));
        if (!asCols) add(row, add(h('span', 'm2-pl-ic'), icon(playerIcon(pl.player))));
        const mid = put(row, h('div', 'm2-pl-mid'));
        add(mid, add(h('div', 'm2-pl-top'), asCols ? add(h('span', 'm2-pl-ic'), icon(playerIcon(pl.player))) : null,
          h('span', 'm2-pl-name', playerName(pl.player)), h('span', `m2-pl-st ${String(pl.status || '').toLowerCase()}`, pl.status || '')));
        add(mid, h('div', 'm2-pl-title', [pl.title || 'Untitled', pl.artist].filter(Boolean).join(' — ')));
        if (pl.lengthUs > 0 && roomy) {
          const f = clamp((pl.positionUs || 0) / pl.lengthUs, 0, 1);
          add(mid, add(h('div', 'm2-pl-prog'), add(h('div', 'm2-pl-bar'), h('div', 'm2-pl-fill')), h('span', 'm2-pl-time', `${mmss(pl.positionUs / 1e6)} / ${mmss(pl.lengthUs / 1e6)}`)));
          mid.querySelector('.m2-pl-fill').style.width = `${(f * 100).toFixed(1)}%`;
        }
        add(row, add(h('div', 'm2-pl-ctl'),
          d.IW / (asCols ? list.length : 1) > 420 ? ibtn('m2-pl-btn', 'fa-solid fa-backward-step', null, () => send('previous')) : null,
          ibtn('m2-pl-btn main', pl.status === 'Playing' ? 'fa-solid fa-pause' : 'fa-solid fa-play', null, () => send('playpause')),
          ibtn('m2-pl-btn', 'fa-solid fa-forward-step', null, () => send('next'))));
      }
      return c;
    },
  });

  // ============================================================== waveform

  // A waveform made from the track's name: the same song always draws the
  // same shape (an impression, not its real audio, which the panel cannot hear).
  function waveOf(seed, n) {
    let x = hue(seed) * 7919 + 17;
    const rnd = () => { x = (x * 1103515245 + 12345) >>> 0; return x / 4294967296; };
    const env = [];
    for (let i = 0; i < 9; i++) env.push(0.35 + rnd() * 0.65);
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const k = t * (env.length - 1), a = Math.floor(k), f = k - a;
      const e = env[a] * (1 - f) + env[Math.min(env.length - 1, a + 1)] * f;
      const edge = Math.min(1, t * 14, (1 - t) * 10);
      out.push(clamp((0.25 + rnd() * 0.75) * e * (0.35 + 0.65 * edge), 0.06, 1));
    }
    return out;
  }
  W.define({
    id: 'track-waveform', family: ['now-playing', 6], name: 'Stylized waveform', category: 'media', icon: 'fa-solid fa-wave-square',
    desc: 'A seek bar drawn as a waveform. The pattern is decoration made from the track\'s name, not from its sound. Tap anywhere on it to jump there.',
    size: { min: [3, 1], def: [8, 2], max: [16, 4] },
    live: 500,
    props: [{ key: 'title', label: 'Show the track', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile, act, preview } = ctx;
      c.classList.add('w-track-waveform');
      const d = dims(tile);
      const { np, pl, sample } = nowOf(ctx);
      if (!np) { if (d.TH > 120) top(c, 'DECORATIVE WAVEFORM'); return none(c, 'Nothing playing', d.TH > 120 ? 'The pattern is drawn from the track\'s name, not from its sound.' : ''); }
      const st = state(`m2-wf:${tile.id}`, {});
      const pos = positionMs(st, np);
      const len = (Number(np.lengthUs) || 0) / 1000;
      const frac = len > 0 ? clamp(pos / len, 0, 1) : 0;
      const showHead = p.title && d.TH > 130;
      if (showHead) top(c, np.status === 'Playing' ? 'NOW PLAYING' : String(np.status || '').toUpperCase(), [np.title, np.artist].filter(Boolean).join(' · '), sample);
      const row = put(c, h('div', 'm2-wf-row'));
      const tTxt = (ms) => mmss(ms / 1000);
      add(row, h('span', 'm2-wf-t', tTxt(pos)));
      const wrap = put(row, button(`m2-wf-wave${np.status === 'Playing' ? ' go' : ''}`, null, (e) => {
        if (preview || sample || !(len > 0) || (pl && pl.canSeek === false)) return;
        const r = wrap.getBoundingClientRect();
        if (!(r.width > 0)) return;
        const f = clamp((e.clientX - r.left) / r.width, 0, 1);
        act('media', { action: 'seek', value: Math.round((f * len - pos) * 1000), ...(np.player ? { player: np.player } : {}) });
        st.raw = -1;
      }));
      add(row, h('span', 'm2-wf-t dim', len > 0 ? `−${tTxt(len - pos)}` : '--:--'));
      const waveW = d.IW - 2 * 70;
      const nBars = clamp(Math.floor(waveW / 7), 24, 220);
      const bars = waveOf(`${np.artist}|${np.title}`, nBars);
      const s = svg('svg', { class: 'm2-wf-svg', viewBox: `0 0 ${nBars * 10} 100`, preserveAspectRatio: 'none' });
      const cut = frac * nBars;
      bars.forEach((v, i) => {
        const hgt = v * 92;
        s.append(svg('rect', { x: i * 10 + 2, y: (100 - hgt) / 2, width: 6, height: hgt, rx: 3, class: i < cut ? 'done' : 'todo' }));
      });
      s.append(svg('rect', { x: (cut * 10 - 1.5).toFixed(1), y: 0, width: 3, height: 100, class: 'head' }));
      add(wrap, s);
      return c;
    },
  });

  W.media2 = { parseHistory, myStations, waveOf, mmss, SOUNDS };
})(typeof window !== 'undefined' ? window : globalThis);
