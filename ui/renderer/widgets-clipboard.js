// Xenon-Edge widgets (widgets-clipboard). SPDX-License-Identifier: GPL-3.0-or-later
//
// Clipboard shelf: what you copied, newest first (text, links, rich text,
// pictures), with favourites that never expire. Tap an item to copy it
// again; hold it (or right-click) for plain text, favourite and delete.
// History is kept by the main process (clipboard-shelf.js), off until the
// user turns it on, and never keeps passwords or keys.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add } = K;

  // ---------------------------------------------------- one source, many tiles
  const shelf = { v: null, asked: false, tiles: new Set() };
  const api = () => (root.edgeline && root.edgeline.clip ? root.edgeline : null);
  function ask() {
    if (shelf.asked || !api()) return;
    shelf.asked = true;
    root.edgeline.onClipboard((v) => { shelf.v = v; for (const t of shelf.tiles) t(); });
    root.edgeline.clip('get').then((v) => { shelf.v = v; for (const t of shelf.tiles) t(); }).catch(() => { shelf.asked = false; });
  }
  const op = (name, args) => (api() ? root.edgeline.clip(name, args) : Promise.resolve({ ok: false, error: 'Only on the panel' }));

  // A believable shelf for previews and the editor.
  const now = () => Date.now();
  function demo() {
    const t = now();
    return {
      ok: true, enabled: true, paused: false, skipped: 2, where: '~/.config/edgeline-ui/clipboard', groups: ['Replies'],
      items: [
        { id: 'd1', kind: 'link', text: 'https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API', at: t - 40e3, app: 'Firefox', fav: false },
        { id: 'd2', kind: 'text', text: 'docker compose up -d --build', at: t - 5 * 60e3, app: 'Tilix', fav: true, name: 'Rebuild' },
        { id: 'd3', kind: 'image', text: '', w: 1920, h: 1080, at: t - 12 * 60e3, app: 'Screenshot', fav: false, thumb: '' },
        { id: 'd4', kind: 'rich', text: 'Thanks, that works! I will merge it after lunch.', at: t - 50 * 60e3, app: 'Slack', fav: true, group: 'Replies' },
        { id: 'd5', kind: 'text', text: 'const total = items.reduce((a, b) => a + b.price, 0);', at: t - 3 * 3600e3, app: 'Code', fav: false },
        { id: 'd6', kind: 'text', text: 'Meeting room B, third floor, 10:30', at: t - 26 * 3600e3, app: 'Calendar', fav: true },
      ],
    };
  }

  const KINDS = { text: 'fa-solid fa-align-left', link: 'fa-solid fa-link', rich: 'fa-solid fa-paragraph', image: 'fa-solid fa-image' };
  const KIND_NAMES = { text: 'Text', link: 'Link', rich: 'Rich text', image: 'Picture' };
  const FILTERS = [['all', 'All'], ['text', 'Text'], ['link', 'Links'], ['image', 'Pictures']];
  const ICON = (cls) => { const i = h('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
  const btn = (cls, label, icon, fn) => {
    const b = K.button(cls, '', fn);
    if (icon) b.append(ICON(icon));
    if (label) b.append(h('span', 'cs-bl', label));
    return b;
  };
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

  function build(card, p, tile, ctx) {
    const still = !!(ctx && (ctx.still || ctx.preview));
    const st = K.state(`cs:${tile.id || 'x'}`, { tab: p.start === 'favs' ? 'favs' : 'all', filter: 'all', open: '', flash: '', flashAt: 0 });
    let timer = 0;

    function flash(id, text) {
      st.flash = id; st.flashText = text; st.flashAt = Date.now();
      draw();
      clearTimeout(timer);
      timer = setTimeout(() => { st.flash = ''; draw(); }, 1300);
    }
    function copy(it, plain) {
      if (still) return;
      st.open = '';
      op(plain ? 'copyPlain' : 'copy', { id: it.id }).then((r) => flash(it.id, r && r.ok ? 'Copied' : (r && r.error) || 'Could not copy'));
    }

    function itemEl(it) {
      const el = h('div', `cs-item k-${it.kind}${it.fav ? ' fav' : ''}${st.open === it.id ? ' open' : ''}${st.flash === it.id ? ' flash' : ''}`);
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      const meta = h('div', 'cs-meta');
      meta.append(ICON(KINDS[it.kind] || KINDS.text), h('span', 'cs-app', it.name || it.app || KIND_NAMES[it.kind] || 'Text'), h('span', 'cs-ago', K.agoText(it.at)));
      const star = btn(`cs-star${it.fav ? ' on' : ''}`, '', it.fav ? 'fa-solid fa-star' : 'fa-regular fa-star', (e) => {
        if (e) e.stopPropagation();
        if (!still) op('fav', { id: it.id });
      });
      star.setAttribute('aria-label', it.fav ? 'Remove from favourites' : 'Add to favourites');
      meta.append(star);
      el.append(meta);
      if (it.kind === 'image') {
        const box = h('div', 'cs-pic');
        if (it.thumb) { const im = h('img'); im.src = it.thumb; im.alt = ''; box.append(im); } else box.append(ICON('fa-regular fa-image'));
        box.append(h('span', 'cs-dim', `${it.w}×${it.h}`));
        el.append(box);
      } else if (it.kind === 'link') {
        el.append(h('div', 'cs-host', hostOf(it.text)), h('div', 'cs-text cs-url', it.text));
      } else {
        el.append(h('div', 'cs-text', it.text));
      }
      if (st.flash === it.id) {
        const done = h('div', 'cs-done', st.flashText || 'Copied');
        done.dataset.say = st.flashText || 'Copied';
        done.setAttribute('role', 'status');
        el.append(done);
      }
      if (st.open === it.id) {
        const acts = h('div', 'cs-acts');
        acts.append(btn('cs-act', 'Copy', 'fa-regular fa-copy', (e) => { e && e.stopPropagation(); copy(it, false); }));
        if (it.kind === 'rich') acts.append(btn('cs-act', 'Plain text', 'fa-solid fa-font', (e) => { e && e.stopPropagation(); copy(it, true); }));
        acts.append(btn('cs-act', it.fav ? 'Unstar' : 'Star', it.fav ? 'fa-solid fa-star' : 'fa-regular fa-star', (e) => { e && e.stopPropagation(); st.open = ''; draw(); op('fav', { id: it.id }); }));
        acts.append(btn('cs-act warn', 'Delete', 'fa-regular fa-trash-can', (e) => { e && e.stopPropagation(); st.open = ''; draw(); op('delete', { id: it.id }); }));
        acts.append(btn('cs-act', '', 'fa-solid fa-xmark', (e) => { e && e.stopPropagation(); st.open = ''; draw(); }));
        el.append(acts);
      }
      // Tap copies; hold (or right-click) opens the actions.
      let pressAt = 0, held = 0;
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.cs-star, .cs-acts')) return;
        pressAt = Date.now();
        held = setTimeout(() => { held = 0; pressAt = 0; st.open = it.id; draw(); }, 520);
      });
      const cancel = () => { clearTimeout(held); held = 0; };
      el.addEventListener('pointerleave', cancel);
      // A finger that starts scrolling the list is not a tap or a hold.
      el.addEventListener('pointercancel', () => { cancel(); pressAt = 0; });
      el.addEventListener('pointerup', (e) => {
        if (!pressAt || e.target.closest('.cs-star, .cs-acts')) return;
        cancel();
        const quick = Date.now() - pressAt < 520;
        pressAt = 0;
        if (quick && st.open !== it.id) copy(it, false);
      });
      // Right-click (or the long press Chromium reports too) only opens; the × closes.
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (st.open !== it.id) { st.open = it.id; draw(); } });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copy(it, false); } });
      return el;
    }

    function offScreen(v) {
      const box = h('div', 'cs-off');
      box.append(ICON('fa-solid fa-clipboard-list'));
      box.append(h('div', 'cs-off-t', 'Clipboard history is off'));
      box.append(h('div', 'cs-off-s', `Turn it on to keep what you copy, newest first, and tap to copy it again. It stays on this PC (${(v && v.where) || 'in your settings folder'}); passwords, keys and copies from password managers are never kept.`));
      if (!still) box.append(btn('cs-on', 'Turn on', 'fa-solid fa-power-off', () => op('enable', { on: true })));
      return box;
    }

    function draw() {
      if (!still) ask();
      const v = still ? demo() : shelf.v;
      card.replaceChildren();
      card.classList.toggle('cs-paused', !!(v && v.paused));
      if (!still && !api()) { card.append(K.head('Clipboard')); K.none(card, 'Clipboard history works on the panel', 'Place this tile on a page and open the dashboard.'); return; }
      if (!v) { card.append(K.head('Clipboard')); K.none(card, 'Loading…'); return; }
      if (v.ok === false) { card.append(K.head('Clipboard')); K.none(card, 'Clipboard history is not available', v.error || ''); return; }
      if (!v.enabled) { card.append(offScreen(v)); return; }

      const favs = v.items.filter((x) => x.fav);
      const pool = st.tab === 'favs' ? favs : v.items;
      const shown = pool.filter((x) => st.filter === 'all' || x.kind === st.filter || (st.filter === 'text' && x.kind === 'rich')).slice(0, 60);

      const bar = h('div', 'cs-bar');
      const tabs = h('div', 'cs-tabs');
      tabs.setAttribute('role', 'tablist');
      for (const [id, label, n] of [['all', 'History', v.items.length], ['favs', 'Favourites', favs.length]]) {
        const b = btn(`cs-tab${st.tab === id ? ' on' : ''}`, label, null, () => { st.tab = id; st.open = ''; draw(); });
        b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(st.tab === id));
        b.append(h('span', 'cs-n', String(n)));
        tabs.append(b);
      }
      bar.append(tabs);
      const chips = h('div', 'cs-chips');
      for (const [id, label] of FILTERS) chips.append(btn(`cs-chip${st.filter === id ? ' on' : ''}`, label, null, () => { st.filter = id; draw(); }));
      bar.append(chips);
      const tools = h('div', 'cs-tools');
      const pause = btn(`cs-tool${v.paused ? ' on' : ''}`, v.paused ? 'Resume' : '', v.paused ? 'fa-solid fa-play' : 'fa-solid fa-pause', () => { if (!still) op('pause', { on: !v.paused }); });
      pause.setAttribute('aria-label', v.paused ? 'Resume keeping copies' : 'Pause: keep nothing new');
      tools.append(pause);
      if (!still) {
        const clear = K.confirmButton('cs-tool cs-clear', 'Clear', 'Clear history?', st, 'armClear', () => op('clear'));
        tools.append(clear);
      }
      bar.append(tools);
      card.append(bar);

      if (v.paused) card.append(h('div', 'cs-note', 'Paused: nothing new is kept until you resume.'));
      const list = h('div', 'cs-list');
      list.dataset.auditScroll = '1';
      if (!shown.length) {
        list.append(h('div', 'cs-empty', st.tab === 'favs'
          ? 'No favourites yet. Hold an item and tap Star; favourites never expire.'
          : st.filter !== 'all' ? 'Nothing of this kind yet.' : 'Copy something and it shows up here.'));
      } else for (const it of shown) list.append(itemEl(it));
      card.append(list);
      layout(list, shown.length);
      if (v.skipped) card.append(h('div', 'cs-foot', `${v.skipped} ${v.skipped === 1 ? 'secret' : 'secrets'} not kept`));
    }

    // Columns that fill the tile evenly: as many as keep a card about 1.6:1
    // when everything fits, as many as fit 220 px cards when the list scrolls.
    function layout(list, n) {
      const r = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
      const wpx = r && r.width > 40 ? r.width : (tile.w || 5) * 160, hpx = r && r.height > 40 ? r.height - 70 : (tile.h || 4) * 120 - 70;
      if (hpx < 170 || !n) { list.style.gridTemplateColumns = ''; list.classList.remove('roomy'); return; }
      const most = Math.max(1, Math.floor(wpx / 220));
      let cols = Math.max(1, Math.min(most, Math.round(Math.sqrt((n * wpx) / Math.max(1, hpx) / 1.6))));
      const rows = Math.ceil(n / cols), minRow = Math.min(170, Math.max(92, hpx * 0.24));
      if (rows * minRow > hpx) cols = most;
      list.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      // Tall cards read better with bigger text.
      list.classList.toggle('roomy', hpx / Math.ceil(n / cols) > 190);
    }
    const redraw = () => { if (!K.sliding) draw(); };
    shelf.tiles.add(redraw);
    draw();
    // "5m ago" stays true.
    const tick = still ? 0 : setInterval(redraw, 30000);
    return { stop() { shelf.tiles.delete(redraw); clearInterval(tick); clearTimeout(timer); } };
  }

  W.define({
    id: 'clipboard-shelf', name: 'Clipboard shelf', category: 'desktop', icon: 'fa-solid fa-clipboard-list', persistent: true,
    desc: 'What you copied, newest first: text, links, rich text and pictures. Tap to copy again; hold for plain text, star or delete. Favourites never expire. Off until you turn it on, kept only on this PC, and passwords and keys are never kept.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'start', label: 'Opens on', type: 'select', default: 'all', options: [['all', 'History'], ['favs', 'Favourites']] },
    ],
    sync(el, raw, ctx) {
      const tile = W.resolveTile ? W.resolveTile(raw) : raw;
      const k = JSON.stringify([tile.props || {}, tile.w, tile.h]);
      if (!el._media || el._media.key !== k) {
        if (el._unmount) el._unmount();
        const card = h('div', 'card w-clipboard-shelf');
        card.dataset.icon = 'fa-solid fa-clipboard-list';
        el.replaceChildren(card);
        const m = build(card, W.propsOf(W.registry['clipboard-shelf'], tile.props), tile, ctx) || {};
        if (W.personalise) W.personalise(card, tile.props || {});
        el._plugin = 'clipboard-shelf';
        el._media = { key: k, m };
        el._unmount = () => { if (m.stop) m.stop(); el._media = null; el._unmount = null; };
      }
    },
    render(c, ctx) {
      c.classList.add('w-clipboard-shelf');
      const m = build(c, ctx.props, ctx.tile || {}, { ...ctx, still: true });
      if (m && m.stop) m.stop();
    },
  });

  W._clipboard = { shelf, demo, hostOf };
})(typeof window !== 'undefined' ? window : globalThis);
