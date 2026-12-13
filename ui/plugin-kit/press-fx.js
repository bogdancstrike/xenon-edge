// Xenon-Edge: the same press feedback on every control, built in or plugin.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Loaded into the panel page and, after the bridge, into every plugin page.
// While a control is held it dims and gives a little; when it is let go a
// ring in the accent colour pulses round it, so a tap is seen to have landed
// whatever the widget does next. window.xePress(el) runs the same thing for
// clicks made in code (the panel's own touch taps). A page can opt out with
// data-no-press on any element (it and everything inside it).
(function () {
  'use strict';
  if (window.xePress) return;

  var ACTIONABLE = 'button, a[href], summary, label, select, input[type=checkbox], input[type=radio], input[type=button], input[type=submit],'
    + ' [role=button], [role=switch], [role=tab], [role=option], [role=menuitem], [role=checkbox], [role=radio], [role=link],'
    + ' [data-act], [data-action], [data-tap], [onclick]';
  var css = ''
    + '.xe-press { transition: scale .09s ease-out, filter .09s ease-out !important; scale: .96; filter: brightness(1.18) saturate(1.05); }'
    + '.xe-done { animation: xe-done .42s ease-out; }'
    + '@keyframes xe-done {'
    + ' 0% { box-shadow: 0 0 0 0 var(--xe-ring, color-mix(in srgb, var(--edgeline-accent, var(--acc, #ff5b1e)) 75%, transparent)); }'
    + ' 100% { box-shadow: 0 0 0 10px transparent; } }'
    + '@media (prefers-reduced-motion: reduce) { .xe-press { scale: 1; } .xe-done { animation-duration: .2s; } }'
    // The app's own Reduce motion setting (a class on the root element).
    + '.reduce-motion .xe-press { scale: 1; } .reduce-motion .xe-done { animation: none; }';

  function addStyle() {
    if (document.getElementById('xe-press-style')) return;
    var st = document.createElement('style');
    st.id = 'xe-press-style';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addStyle);
  else addStyle();

  // The control a press is about: the nearest actionable element, or the
  // nearest small element that shows a pointer. Whole boards and pages are
  // not pressed: that would wobble the screen.
  function target(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!el || !el.closest || el.closest('[data-no-press]')) return null;
    var hit = el.closest(ACTIONABLE);
    if (!hit) {
      for (var n = el, i = 0; n && n !== document.body && i < 5; n = n.parentElement, i++) {
        if (getComputedStyle(n).cursor === 'pointer') { hit = n; break; }
      }
    }
    if (!hit || hit.disabled || hit.getAttribute('aria-disabled') === 'true') return null;
    var r = hit.getBoundingClientRect();
    if (!r.width || r.width * r.height > 0.5 * innerWidth * innerHeight) return null;
    return hit;
  }

  var held = null;
  var heldAt = 0;
  function press(el) {
    if (!el) return;
    el.classList.remove('xe-done');
    el.classList.add('xe-press');
  }
  function release(el) {
    if (!el) return;
    var wait = Math.max(0, 110 - (performance.now() - heldAt));
    setTimeout(function () {
      el.classList.remove('xe-press');
      el.classList.remove('xe-done');
      void el.offsetWidth;
      el.classList.add('xe-done');
      setTimeout(function () { el.classList.remove('xe-done'); }, 450);
    }, wait);
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    held = target(e.target);
    heldAt = performance.now();
    press(held);
  }, true);
  function up() { if (held) { release(held); held = null; } }
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', function () { if (held) { held.classList.remove('xe-press'); held = null; } }, true);
  // A press that turned into a scroll is not a tap.
  document.addEventListener('scroll', function () { if (held) { held.classList.remove('xe-press'); held = null; } }, true);

  // For clicks made in code: press and release in one go.
  window.xePress = function (node) {
    var el = target(node);
    if (!el) return null;
    heldAt = performance.now();
    press(el);
    release(el);
    return el;
  };
}());
