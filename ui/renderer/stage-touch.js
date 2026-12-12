// EdgeLine dashboard: touch delivered by the agent while it owns the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// In Theme mode the agent holds the digitizer exclusively (M1), so the
// compositor, and therefore this window, sees no touch at all. Contacts come
// as `touch.point` events instead; a short, still contact becomes a click on
// whatever is under it, and every contact draws a ripple so the panel always
// answers a finger.
'use strict';

// Panel pixels: the same tap limits the agent's recogniser uses.
const STAGE_TAP_MAX_PX = 26;
const STAGE_TAP_MAX_MS = 500;

function stageIsTap(start, end, widthPx, heightPx) {
  const dx = (end.nx - start.nx) * widthPx;
  const dy = (end.ny - start.ny) * heightPx;
  return Math.hypot(dx, dy) <= STAGE_TAP_MAX_PX && end.t - start.t <= STAGE_TAP_MAX_MS;
}

// Two or three fingers that land together and travel sideways the same way
// change the page: fingers moving left show the next page, as on a phone.
// Each track is { start:{nx,ny,t}, end:{nx,ny,t} } in panel fractions and ms.
// A quick flick counts from half the distance. Returns +1 (next), -1
// (previous) or 0.
const SWIPE2_MIN_FRAC = 0.12;    // of the panel's width, each finger
const FLICK_MIN_FRAC = 0.06;     // a flick: this far ...
const FLICK_PX_PER_MS = 0.5;     // ... at this speed
const SWIPE2_LAND_MS = 300;      // every finger down within this
const SWIPE2_MAX_MS = 1500;

function stageMultiSwipe(tracks, widthPx, heightPx) {
  if (!Array.isArray(tracks) || tracks.length < 2 || tracks.length > 3) return 0;
  const t0 = Math.min(...tracks.map((t) => t.start.t));
  const dir = [];
  for (const t of tracks) {
    if (t.start.t - t0 > SWIPE2_LAND_MS) return 0;
    const dt = Math.max(1, t.end.t - t.start.t);
    if (dt > SWIPE2_MAX_MS) return 0;
    const dx = (t.end.nx - t.start.nx) * widthPx;
    const dy = (t.end.ny - t.start.ny) * heightPx;
    if (Math.abs(dx) < 1.6 * Math.abs(dy)) return 0;
    const far = Math.abs(dx) >= SWIPE2_MIN_FRAC * widthPx;
    const flick = Math.abs(dx) >= FLICK_MIN_FRAC * widthPx && Math.abs(dx) / dt >= FLICK_PX_PER_MS;
    if (!far && !flick) return 0;
    dir.push(Math.sign(dx));
  }
  return dir.every((d) => d === dir[0]) ? -dir[0] : 0;
}
// Kept for the tests and older callers: exactly two fingers.
function stageTwoFingerSwipe(tracks, widthPx, heightPx) {
  return Array.isArray(tracks) && tracks.length === 2 ? stageMultiSwipe(tracks, widthPx, heightPx) : 0;
}

// A contact that starts in the panel's margin, outside the tiles: 'left',
// 'right' (back, forward) or 'top' (the quick settings), else ''.
const EDGE_X_FRAC = 0.018;   // ~46 px of 2560: the board's own padding
const EDGE_TOP_FRAC = 0.06;  // ~43 px of 720
function stageEdgeOf(nx, ny) {
  // The whole width of the top edge pulls the quick settings down, corners
  // included (a corner is the top edge first, then a side).
  if (ny <= EDGE_TOP_FRAC) return 'top';
  if (nx <= EDGE_X_FRAC) return 'left';
  if (nx >= 1 - EDGE_X_FRAC) return 'right';
  return '';
}
// Did an edge contact swipe far (or fast) enough inwards? frac is the share
// of the width (left, right) or height (top) it must cover.
function stageEdgeSwipe(edge, track, widthPx, heightPx, frac) {
  const dt = Math.max(1, track.end.t - track.start.t);
  const dx = (track.end.nx - track.start.nx) * widthPx;
  const dy = (track.end.ny - track.start.ny) * heightPx;
  const along = edge === 'left' ? dx : edge === 'right' ? -dx : dy;
  const across = edge === 'top' ? Math.abs(dx) : Math.abs(dy);
  const span = edge === 'top' ? heightPx : widthPx;
  if (along <= 0 || along < across) return false;
  return along >= frac * span || (along >= frac * span * 0.5 && along / dt >= FLICK_PX_PER_MS);
}

if (typeof document !== 'undefined' && window.edgeline) {
  // Single-finger contacts that may still be taps.
  const contacts = new Map();
  // The pet's box on this screen (the pet window takes contacts that start there).
  let petRects = [];
  if (window.edgeline.onPetRect) window.edgeline.onPetRect((r) => { petRects = Array.isArray(r) ? r : []; });
  const onPet = (x, y) => petRects.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);

  const ripple = (x, y) => {
    const r = document.createElement('div');
    r.className = 'stage-ripple';
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    document.body.append(r);
    setTimeout(() => r.remove(), 650);
  };

  // Exactly what a finger on a touchscreen does: a click on the element under
  // it, which bubbles to whatever listens (the dashboard's controls are divs
  // with listeners, not buttons).
  // A plugin tile is a sandboxed frame: a synthetic click on the frame
  // element never reaches inside it. A contact that starts on one is replayed
  // as real pointer input by the main process instead, so buttons, drags and
  // long presses inside plugins work by touch. One such contact at a time
  // (it drives the window's single mouse pointer).
  let injecting = null;
  const inject = (type, x, y) => { if (window.edgeline.injectPointer) window.edgeline.injectPointer({ type, x, y }); };
  // With input lock on, frames take no pointer events (body.input-locked), so
  // hit-test as if it were off; injected input runs with body.injecting.
  const overFrame = (x, y) => {
    const locked = document.body.classList.contains('input-locked');
    if (locked) document.body.classList.add('injecting');
    const t = document.elementFromPoint(x, y);
    if (locked) document.body.classList.remove('injecting');
    return !!(t && t.tagName === 'IFRAME' && t.classList.contains('pf-frame'));
  };

  // With the finger's position, so a tap along a level bar sets that level.
  const clickAt = (x, y) => {
    const target = document.elementFromPoint(x, y);
    if (target && target !== document.documentElement && !target.closest('[disabled]')) {
      // The same press feedback a mouse or a plugin tile gets.
      if (window.xePress) window.xePress(target);
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
    }
  };

  // A contact that starts on a slider ([data-slide]) drags it: 'slide'
  // events with the finger's position instead of a tap or a swipe.
  let sliding = null;
  const slide = (el, x, y, phase) => el.dispatchEvent(new CustomEvent('slide', { detail: { x, y, phase } }));

  // The current touch, from the first finger down to the last one up. A
  // second or third finger that lands within SWIPE2_LAND_MS turns it into a
  // multi-finger swipe (whatever the first finger had started is let go); a
  // first finger in the panel's margin starts an edge swipe.
  let sess = null;   // { t0, mode: 'single'|'multi'|'edge', edge, tracks: Map, down: Set, dragging }
  const pager = () => window.EdgePager;
  const shade = () => window.EdgeShade;
  // A gesture the owner bound on the Touch page is the agent's to act on.
  const bound = (name) => { const b = window.edgeTouchBindings || {}; return !!b[name] && b[name] !== 'none'; };
  const fingersWord = (n) => (n === 3 ? 'three' : 'two');
  const avgMove = () => {
    let dx = 0, dy = 0;
    for (const t of sess.tracks.values()) { dx += (t.end.nx - t.start.nx) * innerWidth; dy += (t.end.ny - t.start.ny) * innerHeight; }
    const n = sess.tracks.size || 1;
    return { dx: dx / n, dy: dy / n };
  };

  window.edgeline.onEvent((msg) => {
    if (msg.event !== 'touch.point') return;
    const d = msg.data || {};
    if (d.locked) return;   // inside the lock zone: the agent has already dropped it
    const x = d.nx * innerWidth;
    const y = d.ny * innerHeight;
    const now = performance.now();
    const pt = { nx: d.nx, ny: d.ny, t: now };

    if (d.phase === 'begin') {
      if (onPet(x, y)) return;   // the pet's contact; it never becomes a click here
      if (!sess) sess = { t0: now, mode: 'single', edge: '', tracks: new Map(), down: new Set(), dragging: false };
      sess.tracks.set(d.id, { start: pt, end: pt });
      sess.down.add(d.id);
      ripple(x, y);
      if (sess.down.size >= 2 && sess.mode !== 'multi' && sess.mode !== 'edge' && now - sess.t0 <= SWIPE2_LAND_MS) {
        // More fingers: a page swipe. Let go of what the first one started.
        if (injecting !== null) {
          inject('cancel', x, y);
          injecting = null;
          setTimeout(() => { if (injecting === null) document.body.classList.remove('injecting'); }, 150);
        }
        if (sliding) { slide(sliding.el, x, y, 'end'); sliding = null; }
        if (sess.hold) {
          window.EdgeArrange.release(sess.hold.hd);
          if (sess.hold.hd.dragging) window.EdgeArrange.drop();
          sess.hold = null;
        }
        contacts.clear();
        sess.mode = 'multi';
      }
      if (sess.mode === 'multi') return;
      if (sess.down.size === 1) {
        const edge = stageEdgeOf(d.nx, d.ny);
        const hit = document.elementFromPoint(x, y);
        // The quick settings shade is open: its sliders drag, a swipe up
        // closes it, anything else is a tap on it.
        if (shade() && shade().isOpen && !(hit && hit.closest && hit.closest('[data-slide]'))) {
          sess.mode = 'shade';
          sess.edgeId = d.id;
          return;
        }
        if (edge && !(hit && hit.closest && hit.closest('[data-slide]'))) {
          sess.mode = 'edge';
          sess.edge = edge;
          sess.edgeId = d.id;
          return;
        }
        const slider = sliding === null && hit && hit.closest && hit.closest('[data-slide]');
        if (slider) {
          sliding = { id: d.id, el: slider };
          slide(slider, x, y, 'begin');
          return;
        }
        if (injecting === null && overFrame(x, y)) {
          injecting = d.id;
          document.body.classList.add('injecting');
          inject('down', x, y);
          return;
        }
      }
      if (sess.mode === 'edge') return;   // a late finger during an edge swipe
      // Hold a tile to arrange the page; while arranging, a finger on a tile
      // drags it (panel-arrange.js).
      const arr = window.EdgeArrange;
      if (arr && sess.down.size === 1 && !sess.hold) {
        const hd = arr.press(x, y);
        if (hd) sess.hold = { id: d.id, hd, start: pt };
        if (hd && hd.dragging) return;
      }
      contacts.set(d.id, pt);
      return;
    }

    if (!sess) return;
    const tr = sess.tracks.get(d.id);
    if (tr) tr.end = pt;
    const ended = d.phase === 'end';
    if (ended) sess.down.delete(d.id);

    if (sess.mode === 'multi') {
      const { dx, dy } = avgMove();
      const n = sess.tracks.size;
      const name = `${fingersWord(n)}-finger-swipe-${dx < 0 ? 'left' : 'right'}`;
      if (!ended && (sess.dragging || (Math.abs(dx) > 14 && Math.abs(dx) > 1.4 * Math.abs(dy)))) {
        if (!bound(name) && pager()) { sess.dragging = true; pager().drag(dx); }
      }
      if (sess.down.size) return;
      const step = stageMultiSwipe([...sess.tracks.values()], innerWidth, innerHeight);
      const s = sess;
      sess = null;
      if (step && !bound(name)) {
        if (pager()) pager().step(step);
        else window.edgeline.call('pages.activate', { step }).catch(() => {});
      } else if (s.dragging && pager()) pager().cancel();
      return;
    }

    if (sess.mode === 'shade') {
      if (d.id !== sess.edgeId || !ended) { if (ended && !sess.down.size) sess = null; return; }
      const t = sess.tracks.get(d.id);
      const dx = (t.end.nx - t.start.nx) * innerWidth;
      const dy = (t.end.ny - t.start.ny) * innerHeight;
      if (!sess.down.size) sess = null;
      if (dy < -60 && Math.abs(dy) > Math.abs(dx)) shade().close();
      else if (stageIsTap(t.start, t.end, innerWidth, innerHeight)) clickAt(x, y);
      return;
    }

    if (sess.mode === 'edge') {
      if (d.id !== sess.edgeId) { if (!sess.down.size) sess = null; return; }
      const t = sess.tracks.get(d.id);
      const dx = (t.end.nx - t.start.nx) * innerWidth;
      const dy = (t.end.ny - t.start.ny) * innerHeight;
      const edge = sess.edge;
      if (!ended) {
        if (edge === 'top') { if (dy > 6 && shade()) { sess.dragging = true; shade().pull(dy); } }
        else if ((edge === 'left' ? dx : -dx) > 8 && pager()) { sess.dragging = true; pager().drag(dx, edge); }
        return;
      }
      const s = sess;
      if (!sess.down.size) sess = null;
      if (edge === 'top') {
        if (s.dragging && shade()) shade().release(stageEdgeSwipe('top', t, innerWidth, innerHeight, 0.14));
        // A tap on the top edge (the quick settings button, a tile's top
        // row) is still a tap.
        else if (stageIsTap(t.start, t.end, innerWidth, innerHeight)) clickAt(x, y);
      } else if (stageEdgeSwipe(edge, t, innerWidth, innerHeight, pager() ? pager().EDGE_FRAC : 0.1)) {
        if (pager()) (edge === 'left' ? pager().back() : pager().forward());
      } else {
        if (s.dragging && pager()) pager().cancel();
        // A tap in the margin is still a tap.
        if (stageIsTap(t.start, t.end, innerWidth, innerHeight)) clickAt(x, y);
      }
      return;
    }

    // A hold on a tile: dragging once it has fired, given up if the finger
    // wanders off first; either way it is not a tap.
    const hold = sess.hold && sess.hold.id === d.id ? sess.hold : null;
    if (hold) {
      const arr = window.EdgeArrange;
      if (!hold.hd.fired && !stageIsTap(hold.start, pt, innerWidth, innerHeight)) {
        arr.release(hold.hd);
        sess.hold = null;
      } else if (hold.hd.fired) {
        contacts.delete(d.id);
        if (hold.hd.dragging) { if (ended) arr.drop(); else arr.move(x, y); }
        if (ended) { arr.release(hold.hd); sess.hold = null; }
        if (!sess.down.size) sess = null;
        return;
      }
      if (ended && sess.hold) { arr.release(hold.hd); sess.hold = null; }
    }

    // One finger (or a late extra one): sliders, plugin tiles, taps.
    if (sliding && d.id === sliding.id) {
      slide(sliding.el, x, y, ended ? 'end' : 'move');
      if (ended) sliding = null;
    } else if (d.id === injecting) {
      inject(ended ? 'up' : 'move', x, y);
      if (ended) {
        injecting = null;
        // Let the injected release land before the lock closes again.
        setTimeout(() => { if (injecting === null) document.body.classList.remove('injecting'); }, 150);
      }
    } else if (ended) {
      const start = contacts.get(d.id);
      contacts.delete(d.id);
      if (start && stageIsTap(start, pt, innerWidth, innerHeight)) clickAt(x, y);
    }
    if (!sess.down.size) sess = null;
  });
}

if (typeof module !== 'undefined') module.exports = { stageIsTap, stageTwoFingerSwipe, stageMultiSwipe, stageEdgeOf, stageEdgeSwipe, STAGE_TAP_MAX_PX, STAGE_TAP_MAX_MS };
