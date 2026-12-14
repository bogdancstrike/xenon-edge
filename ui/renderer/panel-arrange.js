// Xenon-Edge: arrange the page on the panel itself.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Hold a tile for a moment (finger or mouse) and the page goes into arrange
// mode: tiles stand still, each gets a − to hide it and a button that opens
// it full screen (the way in for tiles that use every tap themselves: a
// die, a launcher, a plugin), and any tile can be
// dragged to a free spot (on a grid page, onto a tile of the same size to
// swap the two). A bar at the bottom lists the hidden tiles, one tap each to
// bring them back, and Done. Changes are saved as they happen, so the editor
// in the Xenon-Edge window sees them at once. Leaves by itself after
// 30 seconds untouched. Settings › Dashboard on the panel › Hold a tile to
// arrange.
'use strict';

(function () {
  const W = window.EdgeWidgets;
  const board = document.getElementById('board');
  const HOLD_MS = 600;
  const IDLE_MS = 30000;
  let enabled = true;
  let on = false;
  let bar = null;
  let drag = null;   // { id, el, x0, y0, t0: {x,y,w,h}, cand }
  let idle = 0;
  let pageId = '';

  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const page = () => activePage();
  const nameOf = (t) => { const d = W.registry[t.plugin]; return (t.props && t.props._title) || (d && d.name) || t.plugin; };
  const tileAt = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const el = hit && hit.closest && hit.closest('#board > .tile');
    return el && !el.classList.contains('is-hidden') ? el : null;
  };

  // A read-modify-write on the newest document, like a tile's own settings,
  // so an edit made in the Xenon-Edge window a moment ago is kept.
  async function editPage(fn) {
    const owner = pageId;
    const orientation = panelOrientation();
    const apply = async () => {
      const doc = await window.edgeline.call('pages.get');
      const p = doc.pages.find((x) => x.id === owner);
      if (!p || doc.active !== owner || orientation !== panelOrientation())
        throw new Error('The active page or orientation changed. Try again.');
      const view = W.viewFor(p, orientation);
      if (fn(view) === false || (view !== p && !W.writePortrait(p, view)))
        throw new Error('The layout changed. Try arranging again.');
      const rev = doc.rev;
      delete doc.rev;
      return window.edgeline.call('pages.set', { doc, baseRev: rev });
    };
    let doc;
    try {
      try { doc = await apply(); } catch (err) {
        if (!/conflict/i.test(err.message)) throw err;
        doc = await apply();
      }
      if (doc?.pages && pagesDoc.active === owner && doc.rev >= pagesDoc.rev) pagesDoc = doc;
    } catch (err) { panelError(err); }
    redraw();
    return !!doc;
  }

  // Draw the page once (rendering is held while arranging) and decorate it.
  function redraw() {
    if (!on) return;
    W.panelArranging = false;
    render();
    W.panelArranging = true;
    decorate();
  }

  function decorate() {
    board.classList.add('arranging');
    for (const el of board.querySelectorAll(':scope > .tile')) {
      if (el.querySelector(':scope > .arr-cover')) continue;
      const cover = h('div', 'arr-cover');
      const minus = h('button', 'arr-hide');
      minus.setAttribute('aria-label', 'Hide this tile on the panel');
      minus.innerHTML = '<i class="fa-solid fa-minus"></i>';
      minus.addEventListener('click', (e) => { e.stopPropagation(); hide(el.dataset.tile); });
      cover.append(minus);
      // Full screen (panel-focus.js): a plain tap does this on most tiles;
      // here it is offered for every tile, whatever it does with taps.
      if (window.EdgeFocus && window.EdgeFocus.enabled()) {
        const full = h('button', 'arr-full');
        full.setAttribute('aria-label', 'Show this tile full screen');
        full.innerHTML = '<i class="fa-solid fa-expand"></i>';
        full.addEventListener('click', (e) => { e.stopPropagation(); const id = el.dataset.tile; leave(); window.EdgeFocus.open(id); });
        cover.append(full);
      }
      el.append(cover);
    }
    // Hidden tiles keep their place: shown as faint slots, tap to bring back.
    const p = page();
    for (const t of ((p && p.tiles) || []).filter(W.isHiddenTile)) {
      if (board.querySelector(`:scope > .arr-slot[data-id="${CSS.escape(t.id)}"]`)) continue;
      const slot = h('button', 'arr-slot');
      slot.dataset.id = t.id;
      slot.style.gridColumn = `${t.x + 1} / span ${t.w}`;
      slot.style.gridRow = `${t.y + 1} / span ${t.h}`;
      slot.setAttribute('aria-label', `Show ${nameOf(t)}`);
      slot.innerHTML = '<i class="fa-solid fa-eye-slash"></i>';
      slot.append(h('span', '', nameOf(t)));
      slot.addEventListener('click', (e) => { e.stopPropagation(); show(t.id); });
      board.append(slot);
    }
    drawBar();
  }

  function drawBar() {
    const p = page();
    const hidden = ((p && p.tiles) || []).filter(W.isHiddenTile);
    if (!bar) { bar = h('div', 'arr-bar'); document.body.append(bar); }
    const done = h('button', 'arr-done');
    done.innerHTML = '<i class="fa-solid fa-check"></i> Done';
    done.addEventListener('click', () => leave());
    const chips = hidden.map((t) => {
      const b = h('button', 'arr-chip');
      b.innerHTML = '<i class="fa-solid fa-eye"></i> ';
      b.append(nameOf(t));
      b.addEventListener('click', () => show(t.id));
      return b;
    });
    bar.replaceChildren(
      h('span', 'arr-title', 'Arranging'),
      h('span', 'arr-hint', hidden.length ? 'Hidden, tap to show:' : 'Drag a tile to move it · − hides it · the other button opens it full screen'),
      ...chips,
      done,
    );
    // Arranging can be over before the frame comes (Done, or the full-screen button).
    requestAnimationFrame(() => { if (bar) bar.classList.add('show'); });
  }

  function enter() {
    if (on || !enabled || !page()) return false;
    if (window.EdgeDetail && window.EdgeDetail.isOpen()) window.EdgeDetail.close();
    if (window.EdgeFocus && window.EdgeFocus.isOpen()) window.EdgeFocus.close();
    on = true;
    pageId = pagesDoc.active;
    W.panelArranging = true;
    poke();
    decorate();
    if (navigator.vibrate) navigator.vibrate(12);
    return true;
  }

  function leave() {
    if (!on) return;
    on = false;
    drag = null;
    clearTimeout(idle);
    W.panelArranging = false;
    board.classList.remove('arranging');
    for (const c of board.querySelectorAll('.arr-cover, .arr-ghost, .arr-slot')) c.remove();
    if (bar) { const b = bar; bar = null; b.classList.remove('show'); setTimeout(() => b.remove(), 250); }
    renderHeld = false;
    render();
  }

  function poke() { clearTimeout(idle); idle = setTimeout(leave, IDLE_MS); }

  const hide = (id) => { poke(); editPage((p) => { const t = p.tiles.find((x) => x.id === id); if (!t) return false; t.props = { ...(t.props || {}), _hidden: true }; }); };
  const show = (id) => { poke(); editPage((p) => { const t = p.tiles.find((x) => x.id === id); if (!t) return false; t.props = { ...(t.props || {}) }; delete t.props._hidden; }); };

  // Board geometry: one cell, in screen pixels, of this page's lattice.
  function lattice(p) {
    const r = board.getBoundingClientRect();
    const cs = getComputedStyle(board);
    const k = board.offsetWidth ? r.width / board.offsetWidth : 1;
    const pl = parseFloat(cs.paddingLeft) * k, pr = parseFloat(cs.paddingRight) * k;
    const pt = parseFloat(cs.paddingTop) * k, pb = parseFloat(cs.paddingBottom) * k;
    const cols = p.grid.cols, rows = p.grid.rows;
    return { left: r.left + pl, top: r.top + pt, cw: (r.width - pl - pr) / cols, ch: (r.height - pt - pb) / rows, cols, rows };
  }

  // Where a drag would put the tile, and whether that is allowed: a free
  // spot, or (on a grid) a tile of the same size to swap with.
  function candidate(p, t, dx, dy) {
    const L = lattice(p);
    return W.arrangeSpot(p, t, t.x + dx / L.cw, t.y + dy / L.ch);
  }

  function ghost(p, c) {
    let g = board.querySelector(':scope > .arr-ghost');
    if (!c || c.same) { if (g) g.remove(); return; }
    if (!g) { g = h('div', 'arr-ghost'); board.append(g); }
    g.classList.toggle('bad', !c.ok);
    g.style.gridColumn = `${c.cand.x + 1} / span ${c.cand.w}`;
    g.style.gridRow = `${c.cand.y + 1} / span ${c.cand.h}`;
  }

  // The gesture, from stage-touch.js (finger) or the mouse below.
  function grab(x, y) {
    if (!on) return false;
    poke();
    const el = tileAt(x, y);
    const p = page();
    const t = el && p && p.tiles.find((o) => o.id === el.dataset.tile);
    if (!t) return false;
    drag = { id: t.id, el, x0: x, y0: y, t0: { x: t.x, y: t.y, w: t.w, h: t.h }, c: null };
    el.classList.add('arr-drag');
    return true;
  }
  function move(x, y) {
    if (!drag) return;
    const p = page();
    const dx = x - drag.x0, dy = y - drag.y0;
    drag.el.style.transform = `translate(${dx / (board.getBoundingClientRect().width / board.offsetWidth)}px, ${dy / (board.getBoundingClientRect().height / board.offsetHeight)}px)`;
    drag.c = candidate(p, { id: drag.id, ...drag.t0 }, dx, dy);
    ghost(p, drag.c);
  }
  function drop() {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.el.classList.remove('arr-drag');
    d.el.style.transform = '';
    ghost(null, null);
    poke();
    if (!d.c || !d.c.ok) return;
    const { cand, swap } = d.c;
    editPage((p) => {
      const t = p.tiles.find((o) => o.id === d.id);
      if (!t || t.x !== d.t0.x || t.y !== d.t0.y) return false;   // changed meanwhile
      const fresh = W.arrangeSpot(p, t, cand.x, cand.y);
      if (!fresh.ok || fresh.swap !== swap || fresh.cand.x !== cand.x || fresh.cand.y !== cand.y) return false;
      if (swap) {
        const o = p.tiles.find((x) => x.id === swap);
        if (!o) return false;
        o.x = t.x; o.y = t.y;
      }
      t.x = cand.x; t.y = cand.y;
    });
  }

  // A press that may become a hold. Returns a handle for the caller.
  function press(x, y) {
    if (!enabled) return null;
    if (on) {
      const hit = document.elementFromPoint(x, y);
      if (hit && hit.closest && hit.closest('.arr-hide, .arr-full, .arr-bar, .arr-slot')) return null;   // a tap on −, full screen, a slot or the bar
      return grab(x, y) ? { dragging: true, fired: true } : null;
    }
    if (!tileAt(x, y)) return null;
    const hd = { dragging: false, fired: false, timer: 0 };
    hd.timer = setTimeout(() => { if (enter()) { hd.fired = true; hd.dragging = grab(x, y); } }, HOLD_MS);
    return hd;
  }
  const release = (hd) => { if (hd) clearTimeout(hd.timer); };

  // The mouse, when it may enter the panel.
  let mouse = null;
  board.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !e.isTrusted) return;
    if (on && e.target.closest('.arr-hide, .arr-full, .arr-slot')) return;
    // Sliders and drawing surfaces keep the press (as with a finger).
    if (!on && e.target.closest('[data-slide]')) return;
    const hd = press(e.clientX, e.clientY);
    if (!hd) return;
    mouse = { hd, x: e.clientX, y: e.clientY };
    if (hd.dragging) e.preventDefault();
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!mouse) return;
    if (!mouse.hd.fired && !mouse.hd.dragging && Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) > 10) { release(mouse.hd); mouse = null; return; }
    if (mouse.hd.dragging) move(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', () => {
    if (!mouse) return;
    const m = mouse;
    mouse = null;
    release(m.hd);
    if (m.hd.dragging) drop();
  });
  // The click that ends a hold or a drag must not also press the tile.
  board.addEventListener('click', (e) => {
    if (!on) return;
    if (e.target.closest('.arr-hide, .arr-full, .arr-slot')) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
  window.addEventListener('keydown', (e) => { if (on && e.key === 'Escape') leave(); });

  const apply = (p) => { enabled = !p || p.holdArrange !== false; if (!enabled) leave(); };
  if (window.edgeline && window.edgeline.appPrefsGet) {
    window.edgeline.appPrefsGet().then(apply).catch(() => {});
    if (window.edgeline.onAppPrefs) window.edgeline.onAppPrefs(apply);
  }
  window.EdgeArrange = { press, release, move, drop, leave, enter, get active() { return on; }, get pageId() { return pageId; }, get dragging() { return !!drag; }, HOLD_MS };
})();
