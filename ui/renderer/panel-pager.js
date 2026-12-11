// EdgeLine dashboard: animated page changes and page history on the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Swipes drive the board directly: it follows the fingers (with a little
// depth and fade), then either slides out while the next page slides in, or
// springs back. Every other page change (menu, hotkey, cycling) gets a short
// slide in its direction. A history of visited pages backs the edge swipes
// (from the left edge: back; from the right edge: forward).
// Uses the board's `translate`, `scale` and opacity, which compose with the
// fit transform and run on the compositor.
'use strict';

(function () {
  const board = document.getElementById('board');
  if (!board || new URLSearchParams(location.search).has('preview')) return;

  const reduce = () => document.body.classList.contains('reduce-motion')
    || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const W = () => innerWidth || 2560;
  let anim = null;
  let pending = 0;          // the direction of a change we asked for (+1 next, -1 previous)
  let pendingTimer = 0;
  let viaHistory = '';      // 'back' | 'forward' while such a change is on its way
  const back = [];
  const fwd = [];

  function stop() { if (anim) { anim.cancel(); anim = null; } }
  function pose(x, op, sc) {
    board.style.translate = `${Math.round(x)}px 0`;
    board.style.opacity = String(op);
    board.style.scale = String(sc);
  }
  function run(from, to, ms, easing) {
    stop();
    if (reduce()) { pose(to.x, to.o, to.s); return Promise.resolve(); }
    anim = board.animate([
      { translate: `${Math.round(from.x)}px 0`, opacity: from.o, scale: from.s },
      { translate: `${Math.round(to.x)}px 0`, opacity: to.o, scale: to.s },
    ], { duration: ms, easing, fill: 'forwards' });
    pose(to.x, to.o, to.s);
    const a = anim;
    return a.finished.then(() => { if (anim === a) { a.cancel(); anim = null; } }).catch(() => {});
  }
  const now = () => {
    const x = parseFloat((board.style.translate || '0').split(' ')[0]) || 0;
    return { x, o: Number(board.style.opacity || 1), s: Number(board.style.scale || 1) };
  };
  const rest = { x: 0, o: 1, s: 1 };
  // Where the board sits for a finger that has moved dx: it follows, a little
  // heavier the further it goes, fading and sinking slightly.
  const follow = (dx) => {
    const w = W();
    const x = dx * 0.9 / (1 + Math.abs(dx) / (w * 1.6));
    const f = Math.min(1, Math.abs(x) / w);
    return { x, o: 1 - f * 0.55, s: 1 - f * 0.05 };
  };

  // The back / forward hint: an arrow that grows out of the edge.
  let hint = null;
  function showHint(side, progress) {
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'edgeHint';
      hint.innerHTML = '<i class="fa-solid fa-chevron-left"></i>';
      document.body.append(hint);
    }
    hint.dataset.side = side;
    hint.classList.toggle('ready', progress >= 1);
    hint.style.setProperty('--p', String(Math.min(1.25, Math.max(0, progress))));
    hint.classList.add('show');
  }
  function hideHint() { if (hint) hint.classList.remove('show', 'ready'); }

  async function activate(params, dir) {
    pending = dir;
    clearTimeout(pendingTimer);
    // Nothing changed (one page, an error): come back in.
    pendingTimer = setTimeout(() => { if (pending) { pending = 0; viaHistory = ''; run(now(), rest, 260, 'cubic-bezier(.2,.9,.3,1)'); } }, 900);
    try { await window.edgeline.call('pages.activate', params); }
    catch { /* the timer above brings the page back */ }
  }

  const Pager = {
    // A sideways drag of dx panel pixels (two or three fingers, or an edge).
    drag(dx, edge) {
      stop();
      if (edge) {
        const w = W();
        showHint(edge, Math.abs(dx) / (w * Pager.EDGE_FRAC));
        const f = follow(dx * 0.35);
        pose(f.x, 1 - (1 - f.o) * 0.5, f.s);
        return;
      }
      const f = follow(dx);
      pose(f.x, f.o, f.s);
    },
    cancel() { hideHint(); return run(now(), rest, 340, 'cubic-bezier(.2,1.25,.35,1)'); },
    // step +1: the next page (the board leaves to the left).
    async step(step) {
      hideHint();
      const dir = step > 0 ? 1 : -1;
      await run(now(), { x: -dir * W() * 0.42, o: 0, s: 0.96 }, 170, 'cubic-bezier(.5,0,.75,.4)');
      activate({ step }, dir);
    },
    async back() {
      const cur = Pager.active;
      while (back.length && back[back.length - 1] === cur) back.pop();
      const id = back[back.length - 1];
      if (!id) { return Pager.cancel(); }
      hideHint();
      viaHistory = 'back';
      await run(now(), { x: W() * 0.42, o: 0, s: 0.96 }, 170, 'cubic-bezier(.5,0,.75,.4)');
      activate({ id }, -1);
    },
    async forward() {
      const id = fwd[fwd.length - 1];
      if (!id) { return Pager.cancel(); }
      hideHint();
      viaHistory = 'forward';
      await run(now(), { x: -W() * 0.42, o: 0, s: 0.96 }, 170, 'cubic-bezier(.5,0,.75,.4)');
      activate({ id }, 1);
    },
    // dashboard.js: the active page changed from `was` to `id`; order is the
    // running profile's pages.
    arrived(was, id, order) {
      Pager.active = id;
      if (was && was !== id) {
        if (viaHistory === 'back') { back.pop(); fwd.push(was); }
        else if (viaHistory === 'forward') { fwd.pop(); back.push(was); }
        else { back.push(was); fwd.length = 0; }
        if (back.length > 30) back.shift();
      }
      viaHistory = '';
      clearTimeout(pendingTimer);
      let dir = pending;
      pending = 0;
      const big = !!dir;
      if (!dir) {
        const a = order.indexOf(was), b = order.indexOf(id);
        dir = a >= 0 && b >= 0 ? (b > a ? 1 : -1) : 1;
        // Wrapping around the ends reads as going on, not back.
        if (a === order.length - 1 && b === 0) dir = 1;
        if (a === 0 && b === order.length - 1) dir = -1;
      }
      const from = big ? { x: dir * W() * 0.42, o: 0, s: 0.96 } : { x: dir * W() * 0.08, o: 0, s: 0.985 };
      return run(from, rest, big ? 380 : 300, 'cubic-bezier(.16,1,.3,1)');
    },
    canBack() { return back.some((id) => id !== Pager.active); },
    canForward() { return fwd.length > 0; },
    active: '',
    EDGE_FRAC: 0.1,   // an edge swipe counts past this share of the width
  };
  window.EdgePager = Pager;
})();
