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

// Two fingers that land together and travel sideways the same way change the
// page: fingers moving left show the next page, as on a phone. Each track is
// { start:{nx,ny,t}, end:{nx,ny,t} } in panel fractions and ms. Returns +1
// (next), -1 (previous) or 0.
const SWIPE2_MIN_FRAC = 0.12;    // of the panel's width, each finger
const SWIPE2_LAND_MS = 250;      // both fingers down within this
const SWIPE2_MAX_MS = 1200;

function stageTwoFingerSwipe(tracks, widthPx, heightPx) {
  if (!Array.isArray(tracks) || tracks.length !== 2) return 0;
  const [a, b] = tracks;
  if (Math.abs(a.start.t - b.start.t) > SWIPE2_LAND_MS) return 0;
  const dir = [];
  for (const t of tracks) {
    if (t.end.t - t.start.t > SWIPE2_MAX_MS) return 0;
    const dx = (t.end.nx - t.start.nx) * widthPx;
    const dy = (t.end.ny - t.start.ny) * heightPx;
    if (Math.abs(dx) < SWIPE2_MIN_FRAC * widthPx || Math.abs(dx) < 2 * Math.abs(dy)) return 0;
    dir.push(Math.sign(dx));
  }
  return dir[0] === dir[1] ? -dir[0] : 0;
}

if (typeof document !== 'undefined' && window.edgeline) {
  // Every contact of the current touch, kept until the last finger lifts, so
  // a two-finger swipe can be judged as a whole.
  let gesture = new Map();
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

  // window.edgeline, not `api`: dashboard.js declares that binding with const
  // and loads after this file, so touching it here would throw at load.
  window.edgeline.onEvent((msg) => {
    if (msg.event !== 'touch.point') return;
    const d = msg.data || {};
    if (d.locked) return;   // inside the lock zone: the agent has already dropped it
    const x = d.nx * innerWidth;
    const y = d.ny * innerHeight;
    const now = performance.now();
    if (d.phase === 'begin') {
      if (onPet(x, y)) return;   // the pet's contact; it never becomes a click here
      const hit = document.elementFromPoint(x, y);
      const slider = sliding === null && hit && hit.closest && hit.closest('[data-slide]');
      if (slider) {
        sliding = { id: d.id, el: slider };
        ripple(x, y);
        slide(slider, x, y, 'begin');
        return;
      }
      if (injecting === null && overFrame(x, y)) {
        injecting = d.id;
        document.body.classList.add('injecting');
        ripple(x, y);
        inject('down', x, y);
        return;
      }
      contacts.set(d.id, { nx: d.nx, ny: d.ny, t: now });
      gesture.set(d.id, { start: { nx: d.nx, ny: d.ny, t: now }, end: { nx: d.nx, ny: d.ny, t: now } });
      ripple(x, y);
    } else if (sliding && d.id === sliding.id) {
      slide(sliding.el, x, y, d.phase === 'end' ? 'end' : 'move');
      if (d.phase === 'end') sliding = null;
    } else if (d.id === injecting) {
      inject(d.phase === 'end' ? 'up' : 'move', x, y);
      if (d.phase === 'end') {
        injecting = null;
        // Let the injected release land before the lock closes again.
        setTimeout(() => { if (injecting === null) document.body.classList.remove('injecting'); }, 150);
      }
    } else {
      const g = gesture.get(d.id);
      if (g) g.end = { nx: d.nx, ny: d.ny, t: now };
      if (d.phase !== 'end') return;
      const start = contacts.get(d.id);
      contacts.delete(d.id);
      if (contacts.size) return;
      const tracks = [...gesture.values()];
      gesture = new Map();
      const step = stageTwoFingerSwipe(tracks, innerWidth, innerHeight);
      if (step) {
        window.edgeline.call('pages.activate', { step }).catch(() => {});
        return;
      }
      if (start && tracks.length === 1 && stageIsTap(start, { nx: d.nx, ny: d.ny, t: now }, innerWidth, innerHeight))
        clickAt(x, y);
    }
  });
}

if (typeof module !== 'undefined') module.exports = { stageIsTap, stageTwoFingerSwipe, STAGE_TAP_MAX_PX, STAGE_TAP_MAX_MS };
