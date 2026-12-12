// Xenon-Edge widgets (widgets-media). SPDX-License-Identifier: GPL-3.0-or-later
//
// Your own media and the web on the panel (iCUE parity, M7):
//   Video       a clip from the media library, looping, muted unless asked
//   Slideshow   pictures, GIFs and clips from the library, with transitions
//   Web page    any site, zoomed to fit the tile, refreshed on a timer
//   YouTube     a video, playlist or live stream
//   HTTP button one request you wrote (a webhook, a smart plug, a CI job)
// Video, Slideshow, Web page and YouTube keep their element across the
// panel's once-a-second redraws (persistent), so nothing restarts or
// reloads; they pause with the panel (desktop mode, screen off).
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, none, state } = K;

  const paused = () => !!(W.backgroundsPaused && W.backgroundsPaused());
  const safeName = (n) => typeof n === 'string' && n && n.length <= 140 && !/[\\/]/.test(n);
  const isVideo = (n) => (W.isVideoName ? W.isVideoName(n) : /\.(mp4|webm|mov|m4v)$/i.test(String(n || '')));
  const mediaUrl = (n) => (W.mediaUrl ? W.mediaUrl(n) : '');
  const prettyName = (n) => String(n || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s*\(\d+\)$/, '');

  // A persistent widget: the card is built once per settings and given an
  // update hook; `build(card, props, tile)` returns { update?, stop? }.
  function persistent(def, build) {
    const keyOf = (t) => JSON.stringify([t.props || {}, t.w, t.h]);
    W.define({
      ...def, persistent: true,
      sync(el, raw, ctx) {
        const tile = W.resolveTile ? W.resolveTile(raw) : raw;
        const key = keyOf(tile);
        if (!el._media || el._media.key !== key) {
          if (el._unmount) el._unmount();
          const card = h('div', `card w-${def.id}`);
          if (def.icon) card.dataset.icon = def.icon;
          el.replaceChildren(card);
          const props = W.propsOf(W.registry[def.id], tile.props);
          const m = build(card, props, tile, ctx) || {};
          if (W.personalise) W.personalise(card, tile.props || {});
          const off = W.onBackgroundsPaused ? W.onBackgroundsPaused((v) => m.pause && m.pause(v)) : () => {};
          el._plugin = def.id;
          el._media = { key, m };
          el._unmount = () => { off(); if (m.stop) m.stop(); el._media = null; el._unmount = null; };
        }
        if (el._media.m.update) el._media.m.update(ctx);
      },
      // Previews and tests draw once, without timers.
      render(c, ctx) {
        c.classList.add(`w-${def.id}`);
        const m = build(c, ctx.props, ctx.tile || {}, { ...ctx, still: true }) || {};
        if (m.stop) setTimeout(() => m.stop(), 0);
      },
    });
  }

  function videoEl(name, p) {
    const v = h('video', 'md-video');
    v.muted = !p.sound;
    if (!p.sound) v.setAttribute('muted', '');
    v.loop = p.loop !== false;
    v.playsInline = true;
    v.preload = 'auto';
    v.autoplay = !paused();
    v.src = mediaUrl(name);
    v.style.objectFit = p.fit === 'contain' ? 'contain' : 'cover';
    const rate = Number(p.speed) || 1;
    v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; });
    return v;
  }

  // ------------------------------------------------------------------ video
  persistent({
    id: 'video', name: 'Video', category: 'media', icon: 'fa-solid fa-film',
    desc: 'A clip from your media library, looping on the panel. Tap to pause or play.',
    size: { min: [1, 1], def: [4, 3], max: [16, 6] },
    props: [
      { key: 'src', label: 'Video', type: 'media', kind: 'video', default: '' },
      { key: 'fit', label: 'Fit', type: 'select', default: 'cover', options: [['cover', 'Fill the tile'], ['contain', 'Show all']] },
      { key: 'speed', label: 'Speed', type: 'select', default: '1', options: [['0.5', 'Half'], ['1', 'Normal'], ['1.5', '1.5×'], ['2', 'Double']] },
      { key: 'loop', label: 'Loop', type: 'bool', default: true },
      { key: 'sound', label: 'Sound', type: 'bool', default: false },
      { key: 'caption', label: 'Caption', type: 'text', default: '' },
    ],
  }, (c, p, tile, ctx) => {
    if (!safeName(p.src) || !isVideo(p.src)) { none(c, 'no video', 'add one from your computer in the tile’s settings'); return {}; }
    const v = videoEl(p.src, p);
    const badge = h('div', 'md-state');
    let held = false;
    add(c, v, badge, p.caption ? h('div', 'md-caption', p.caption) : null);
    const sync = () => { if (ctx.still) return; if (paused() || held) v.pause(); else v.play().catch(() => {}); badge.classList.toggle('on', held); };
    v.addEventListener('error', () => { c.replaceChildren(); none(c, 'cannot play', `${p.src} is missing or not a video this panel can play`); });
    c.addEventListener('click', (e) => { e.stopPropagation(); held = !held; sync(); });
    badge.append(h('i', 'fa-solid fa-pause'));
    sync();
    return { pause: sync, stop: () => { v.pause(); v.removeAttribute('src'); v.load(); } };
  });

  // -------------------------------------------------------------- slideshow
  const TRANSITIONS = [['fade', 'Cross-fade'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['kenburns', 'Slow pan and zoom'], ['none', 'Cut']];
  persistent({
    id: 'slideshow', name: 'Slideshow', category: 'media', icon: 'fa-regular fa-images',
    desc: 'Photos, GIFs and clips from your media library in turn. Swipe or tap the sides to step.',
    size: { min: [1, 1], def: [6, 4], max: [16, 6] },
    props: [
      { key: 'items', label: 'Pictures and clips', type: 'media-list', default: [] },
      { key: 'interval', label: 'Each for', type: 'select', default: '10', options: [['5', '5 s'], ['10', '10 s'], ['30', '30 s'], ['60', '1 min'], ['300', '5 min'], ['900', '15 min']] },
      { key: 'transition', label: 'Transition', type: 'select', default: 'fade', options: TRANSITIONS },
      { key: 'fit', label: 'Fit', type: 'select', default: 'cover', options: [['cover', 'Fill the tile'], ['contain', 'Show all']] },
      { key: 'order', label: 'Order', type: 'select', default: 'list', options: [['list', 'As listed'], ['shuffle', 'Shuffled']] },
      { key: 'caption', label: 'Caption', type: 'select', default: 'none', options: [['none', 'None'], ['name', 'File name']] },
      { key: 'dots', label: 'Position dots', type: 'bool', default: true },
    ],
  }, (c, p, tile, ctx) => {
    const items = (Array.isArray(p.items) ? p.items : []).filter(safeName).slice(0, 200);
    if (!items.length) { none(c, 'no pictures', 'pick some in the tile’s settings'); return {}; }
    const order = items.map((_, i) => i);
    if (p.order === 'shuffle') for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const st = state(`ss:${tile.id || ''}:${items.join('|')}`);
    let i = Number.isInteger(st.i) && st.i < order.length ? st.i : 0;
    const stage = h('div', `ss-stage t-${TRANSITIONS.some(([v]) => v === p.transition) ? p.transition : 'fade'}`);
    const cap = p.caption === 'name' ? h('div', 'md-caption') : null;
    const dots = p.dots && items.length > 1 && items.length <= 24 ? h('div', 'ss-dots') : null;
    if (dots) for (let k = 0; k < items.length; k++) add(dots, h('span'));
    add(c, stage, cap, dots);
    let cur = null, timer = 0, dir = 1;
    const ms = Math.max(5, Number(p.interval) || 10) * 1000;
    function layer(name) {
      const el = isVideo(name) ? videoEl(name, { fit: p.fit, loop: false }) : h('img', 'md-img');
      if (el.tagName === 'IMG') { el.alt = prettyName(name); el.decoding = 'async'; el.src = mediaUrl(name); el.style.objectFit = p.fit === 'contain' ? 'contain' : 'cover'; }
      el.classList.add('ss-item');
      el.style.setProperty('--ss-ms', `${ms + 1500}ms`);
      el.addEventListener('error', () => el.classList.add('broken'));
      return el;
    }
    function show(n, d = 1) {
      i = ((n % order.length) + order.length) % order.length;
      st.i = i;
      const name = items[order[i]];
      const el = layer(name);
      el.classList.add(d < 0 ? 'from-left' : 'from-right');
      const old = cur;
      cur = el;
      const reveal = () => {
        stage.append(el);
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
        if (old) { old.classList.add(d < 0 ? 'out-right' : 'out-left'); old.classList.remove('on'); setTimeout(() => { if (old.tagName === 'VIDEO') { old.pause(); old.removeAttribute('src'); old.load(); } old.remove(); }, 1400); }
        if (el.tagName === 'VIDEO' && !paused() && !ctx.still) el.play().catch(() => {});
      };
      if (el.tagName === 'IMG' && el.decode) el.decode().then(reveal, reveal); else reveal();
      if (cap) cap.textContent = prettyName(name);
      if (dots) [...dots.children].forEach((s, k) => s.classList.toggle('on', k === order[i]));
      arm();
    }
    function arm() {
      clearTimeout(timer);
      if (ctx.still || paused() || order.length < 2) return;
      timer = setTimeout(() => show(i + dir), ms);
    }
    // Tap the left or right third to step; a sideways swipe steps too.
    let x0 = null;
    c.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
    c.addEventListener('pointerup', (e) => {
      if (x0 === null || order.length < 2) return;
      const dx = e.clientX - x0; x0 = null;
      const r = c.getBoundingClientRect();
      const step = Math.abs(dx) > 40 ? (dx < 0 ? 1 : -1) : e.clientX < r.left + r.width / 3 ? -1 : e.clientX > r.right - r.width / 3 ? 1 : 0;
      if (step) { e.stopPropagation(); show(i + step, step); }
    });
    show(i);
    return {
      pause: (v) => { if (v) { clearTimeout(timer); if (cur && cur.tagName === 'VIDEO') cur.pause(); } else { if (cur && cur.tagName === 'VIDEO') cur.play().catch(() => {}); arm(); } },
      stop: () => { clearTimeout(timer); stage.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); },
    };
  });

  // --------------------------------------------------------------- web page
  function webUrl(s) {
    let t = String(s || '').trim();
    if (!t) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
    try { const u = new URL(t); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
  }
  W.webTileUrl = webUrl;
  function frameIn(c, src, zoom) {
    const box = h('div', 'wf-box');
    const f = h('iframe', 'wf-frame');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups-to-escape-sandbox');
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.setAttribute('loading', 'eager');
    const k = Math.max(0.3, Math.min(2, zoom || 1));
    f.style.width = `${100 / k}%`;
    f.style.height = `${100 / k}%`;
    f.style.transform = `scale(${k})`;
    f.src = src;
    add(c, add(box, f));
    return f;
  }
  persistent({
    id: 'web-page', name: 'Web page', category: 'web', icon: 'fa-solid fa-globe',
    desc: 'Any site on the panel: a status page, a dashboard, a stream. Zoom it to fit and refresh it on a timer.',
    size: { min: [2, 1], def: [6, 4], max: [16, 6] },
    props: [
      { key: 'url', label: 'Address', type: 'text', default: '', placeholder: 'https://status.example.com' },
      { key: 'zoom', label: 'Zoom', type: 'select', default: '100', options: [['50', '50 %'], ['67', '67 %'], ['75', '75 %'], ['90', '90 %'], ['100', '100 %'], ['125', '125 %'], ['150', '150 %']] },
      { key: 'refresh', label: 'Refresh every', type: 'select', default: '0', options: [['0', 'Never'], ['1', '1 min'], ['5', '5 min'], ['15', '15 min'], ['60', '1 hour']] },
      { key: 'touch', label: 'Let taps reach the page', type: 'bool', default: true },
      { key: 'bar', label: 'Show the address', type: 'bool', default: false },
    ],
  }, (c, p, tile, ctx) => {
    const src = webUrl(p.url);
    if (!src) { none(c, 'no address', 'type one in the tile’s settings'); return {}; }
    if (ctx.still || ctx.preview) {
      // Previews and tests: the address, not the live site (the editor has
      // several previews; each loading the site would be slow and noisy).
      add(c, add(h('div', 'wf-still'), h('i', 'fa-solid fa-globe'), h('div', 'wf-host', new URL(src).host), h('div', 'wf-path', new URL(src).pathname)));
      return {};
    }
    if (p.bar) add(c, add(h('div', 'wf-bar'), h('i', 'fa-solid fa-lock'), h('span', null, new URL(src).host)));
    const f = frameIn(c, src, (Number(p.zoom) || 100) / 100);
    if (!p.touch) add(c, h('div', 'wf-cover'));
    const mins = Number(p.refresh) || 0;
    const timer = mins ? setInterval(() => { if (!paused()) f.src = src; }, mins * 60000) : 0;
    return { stop: () => { clearInterval(timer); f.src = 'about:blank'; } };
  });

  // ---------------------------------------------------------------- youtube
  // A video id, a playlist, a live stream or a Shorts link, as an embed URL.
  function youtubeEmbed(input, p = {}) {
    const s = String(input || '').trim();
    if (!s) return '';
    let id = '', list = '';
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) id = s;
    else {
      let u;
      try { u = new URL(/^https?:/i.test(s) ? s : `https://${s}`); } catch { return ''; }
      const host = u.hostname.replace(/^(www|m|music)\./, '');
      if (host === 'youtu.be') id = u.pathname.slice(1, 12);
      else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/) || [])[1] || '';
        list = u.searchParams.get('list') || '';
      } else return '';
    }
    if (id && !/^[A-Za-z0-9_-]{11}$/.test(id)) id = '';
    if (list && !/^[A-Za-z0-9_-]{10,64}$/.test(list)) list = '';
    if (!id && !list) return '';
    const q = new URLSearchParams({
      autoplay: '1', mute: p.sound ? '0' : '1', controls: p.controls ? '1' : '0', playsinline: '1', rel: '0',
      modestbranding: '1', iv_load_policy: '3', enablejsapi: '1', cc_load_policy: p.captions ? '1' : '0',
    });
    if (p.loop !== false) { q.set('loop', '1'); if (id && !list) q.set('playlist', id); }
    if (list) q.set('list', list);
    return `https://www.youtube-nocookie.com/embed/${id || 'videoseries'}?${q}`;
  }
  W.youtubeEmbed = youtubeEmbed;
  persistent({
    id: 'youtube', name: 'YouTube', category: 'media', icon: 'fa-brands fa-youtube',
    desc: 'A video, playlist or live stream: lo-fi radio, a webcam, a talk. Muted unless you turn the sound on.',
    size: { min: [2, 1], def: [6, 4], max: [16, 6] },
    props: [
      { key: 'url', label: 'Video, playlist or live link', type: 'text', default: '', placeholder: 'https://www.youtube.com/watch?v=…' },
      { key: 'sound', label: 'Sound', type: 'bool', default: false },
      { key: 'controls', label: 'Player controls', type: 'bool', default: false },
      { key: 'loop', label: 'Loop', type: 'bool', default: true },
      { key: 'captions', label: 'Captions', type: 'bool', default: false },
    ],
  }, (c, p, tile, ctx) => {
    const src = youtubeEmbed(p.url, p);
    if (!src) { none(c, 'no video', p.url ? 'that is not a YouTube video, playlist or live link' : 'paste a YouTube link in the tile’s settings'); return {}; }
    if (ctx.still || ctx.preview) { add(c, add(h('div', 'wf-still yt'), h('i', 'fa-brands fa-youtube'), h('div', 'wf-host', 'YouTube'), h('div', 'wf-path', p.url))); return {}; }
    const f = frameIn(c, src, 1);
    const cmd = (func) => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube-nocookie.com'); } catch { /* not loaded yet */ } };
    return { pause: (v) => cmd(v ? 'pauseVideo' : 'playVideo'), stop: () => { f.src = 'about:blank'; } };
  });

  // ------------------------------------------------------------ http button
  const HTTP_ICONS = [['bolt', 'Bolt'], ['lightbulb', 'Light'], ['power-off', 'Power'], ['play', 'Play'], ['paper-plane', 'Send'], ['house', 'Home'],
    ['plug', 'Plug'], ['bell', 'Bell'], ['rocket', 'Rocket'], ['rotate', 'Restart'], ['door-open', 'Door'], ['fan', 'Fan'], ['globe', 'Web']];
  W.define({
    id: 'http-button', name: 'HTTP button', category: 'controls', icon: 'fa-solid fa-paper-plane',
    desc: 'Sends one web request you wrote: a webhook, a smart plug, a home server, a build. Shows the answer.',
    size: { min: [1, 1], def: [3, 2], max: [8, 4] },
    props: [
      { key: 'label', label: 'Label', type: 'text', default: 'Send' },
      { key: 'icon', label: 'Icon', type: 'select', default: 'bolt', options: HTTP_ICONS },
      { key: 'method', label: 'Method', type: 'select', default: 'POST', options: [['GET', 'GET'], ['POST', 'POST'], ['PUT', 'PUT'], ['PATCH', 'PATCH'], ['DELETE', 'DELETE'], ['HEAD', 'HEAD']] },
      { key: 'url', label: 'Address', type: 'text', default: '', placeholder: 'https://hooks.example.com/…' },
      { key: 'headers', label: 'Headers (Name: value, one per line)', type: 'textarea', default: '' },
      { key: 'body', label: 'Body', type: 'textarea', default: '', when: { key: 'method', is: ['POST', 'PUT', 'PATCH', 'DELETE'] } },
      { key: 'confirm', label: 'Tap twice to send', type: 'bool', default: false },
      { key: 'answer', label: 'Show', type: 'select', default: 'status', options: [['status', 'Status and time'], ['text', 'The answer’s text'], ['none', 'Only a tick or a cross']] },
    ],
    render(c, { tile, props: p, act, rerender }) {
      c.classList.add('w-http');
      const st = state(`http:${tile && tile.id}`);
      const r = st.result;
      const fresh = r && Date.now() - r.at < 60000;
      const ic = HTTP_ICONS.some(([v]) => v === p.icon) ? p.icon : 'bolt';
      const armed = st.armed && Date.now() < st.armedUntil;
      const cls = st.busy ? 'busy' : armed ? 'armed' : fresh ? (r.ok ? 'ok' : 'bad') : '';
      const btn = add(h('button', `hb-btn ${cls}`), h('i', `fa-solid fa-${st.busy ? 'circle-notch fa-spin' : ic}`),
        h('span', 'hb-label', armed ? 'Tap again to send' : (p.label || 'Send')));
      btn.type = 'button';
      btn.setAttribute('aria-label', `${p.label || 'Send'}: ${p.method} ${p.url || 'no address'}`);
      let line = `${p.method} ${String(p.url || '').replace(/^https?:\/\//, '') || 'no address yet'}`;
      if (st.busy) line = 'Sending…';
      else if (fresh && r.preview) line = 'Preview: the panel sends it, the editor does not';
      else if (fresh && r.needsApproval) line = 'Allow it in Xenon-Edge: Dashboard › Widget settings';
      else if (fresh && r.error) line = r.error;
      else if (fresh && p.answer === 'text' && String(r.text || '').trim()) line = String(r.text).replace(/\s+/g, ' ').trim().slice(0, 240);
      else if (fresh && p.answer !== 'none') line = `${r.status} ${r.statusText || ''} · ${r.ms} ms`.replace(/\s+·/, ' ·');
      else if (fresh) line = r.ok ? 'Done' : 'Failed';
      add(c, btn, h('div', `hb-line${fresh && !r.ok ? ' bad' : ''}`, line));
      btn.onclick = async (e) => {
        e.stopPropagation();
        if (st.busy) return;
        if (!p.url) { st.result = { ok: false, error: 'Add an address in the tile’s settings', at: Date.now() }; rerender(); return; }
        if (p.confirm && !(st.armed && Date.now() < st.armedUntil)) { st.armed = true; st.armedUntil = Date.now() + 4000; rerender(); setTimeout(rerender, 4100); return; }
        st.armed = false; st.busy = true; rerender();
        const res = await Promise.resolve(act('http', { method: p.method, url: p.url, headers: p.headers, body: p.body })).catch((err) => ({ ok: false, error: err.message }));
        st.busy = false;
        st.result = { ...(res || { ok: false, error: 'No answer' }), at: Date.now() };
        rerender();
        setTimeout(rerender, 60100);
      };
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
