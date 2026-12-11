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

if (typeof document !== 'undefined' && window.edgeline) {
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
  const overFrame = (x, y) => {
    const t = document.elementFromPoint(x, y);
    return !!(t && t.tagName === 'IFRAME' && t.classList.contains('pf-frame'));
  };

  const clickAt = (x, y) => {
    const target = document.elementFromPoint(x, y);
    if (target && target !== document.documentElement && !target.closest('[disabled]')) target.click();
  };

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
      if (injecting === null && overFrame(x, y)) {
        injecting = d.id;
        ripple(x, y);
        inject('down', x, y);
        return;
      }
      contacts.set(d.id, { nx: d.nx, ny: d.ny, t: now });
      ripple(x, y);
    } else if (d.id === injecting) {
      inject(d.phase === 'end' ? 'up' : 'move', x, y);
      if (d.phase === 'end') injecting = null;
    } else if (d.phase === 'end') {
      const start = contacts.get(d.id);
      contacts.delete(d.id);
      if (start && contacts.size === 0 && stageIsTap(start, { nx: d.nx, ny: d.ny, t: now }, innerWidth, innerHeight))
        clickAt(x, y);
    }
  });
}

if (typeof module !== 'undefined') module.exports = { stageIsTap, STAGE_TAP_MAX_PX, STAGE_TAP_MAX_MS };
