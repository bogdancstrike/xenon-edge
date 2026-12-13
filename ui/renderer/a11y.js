// Xenon-Edge: the Accessibility settings, applied to one window.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Settings › Accessibility holds four settings (ui/app-prefs.js): reduceMotion
// ('system', 'on', 'off'), largeTargets, minTextPx and highContrast. Every
// window that shows the interface calls EdgeA11y.apply(prefs) when it gets the
// settings and again when they change. All it does is put the state on the
// root element, where the style sheets (a11y.css) and the scripts read it:
//
//   <html class="reduce-motion a11y-large-targets a11y-high-contrast a11y-min-text">
//   <body class="reduce-motion">        the older name, kept for the CSS that uses it
//   --a11y-min-text: 14px               on <html>, while a minimum text size is set
//
// "reduce-motion" is there when motion should be reduced: the setting is On,
// or it follows the system and the desktop asks for less motion. Scripts ask
// EdgeA11y.reducedMotion().
//
// Nothing here runs between changes of a setting: no timers, no observers and
// no pass over the page. The minimum text size is enforced by the style
// sheets themselves (see setTextFloor below).
(function (root) {
  'use strict';

  const MIN_TEXT_SIZES = [0, 12, 14, 16, 18];
  const MOTION_MODES = ['system', 'on', 'off'];
  const FLOOR_VAR = '--a11y-min-text';

  /** 'system', 'on' or 'off' (older settings hold true or false). */
  function motionMode(v) {
    if (v === true) return 'on';
    if (v === false || v === undefined || v === null) return 'system';
    return MOTION_MODES.includes(v) ? v : 'system';
  }

  /** What a window does for these settings. systemReduce: the desktop asks for less motion. */
  function resolve(prefs, systemReduce) {
    const p = prefs || {};
    const mode = motionMode(p.reduceMotion);
    const min = Number(p.minTextPx);
    return {
      motion: mode,
      reduceMotion: mode === 'on' || (mode === 'system' && !!systemReduce),
      largeTargets: !!p.largeTargets,
      highContrast: !!p.highContrast,
      minTextPx: MIN_TEXT_SIZES.includes(min) ? min : 0,
    };
  }

  // ------------------------------------------------------ minimum text size
  // Tiles size their text with clamp() and container units, one rule at a
  // time, so there is no single number to raise. Instead every font-size in
  // the page's own style sheets is rewritten once, from  X  to
  // max(var(--a11y-min-text), X): the browser then holds the floor by itself,
  // at any tile size, with no script running per update. Turning the setting
  // off puts the original values back; changing the size only changes the
  // variable.
  const KEYWORD_PX = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32, 'xxx-large': 48 };
  /** The floored form of a font-size value, or null when it must stay as it is. */
  function flooredSize(value) {
    let v = String(value === undefined || value === null ? '' : value).trim();
    if (!v || v.includes(FLOOR_VAR)) return null;
    const low = v.toLowerCase();
    // Inherited sizes are floored where they were set; zero hides text on purpose.
    if (/^(inherit|initial|unset|revert|revert-layer|smaller|larger)$/.test(low)) return null;
    if (/^[+-]?0*\.?0+(px|em|rem|%|pt|vh|vw|cqh|cqw|cqi|cqb|cqmin|cqmax)?$/.test(low)) return null;
    if (KEYWORD_PX[low]) v = `${KEYWORD_PX[low]}px`;
    return `max(var(${FLOOR_VAR}), ${v})`;
  }
  // Text inside a drawing is sized in the drawing's own units, not in pixels.
  const SVG_TEXT = /(^|[\s>+~,(])(svg|text|tspan|textPath)(?![\w-])/;
  function eachStyleRule(rules, fn) {
    for (const r of rules) {
      if (r.style && typeof r.selectorText === 'string') fn(r);
      // @media, @container, @supports, @layer and nested rules; not @keyframes.
      if (r.cssRules && r.cssRules.length && !('keyText' in r) && r.type !== 7) eachStyleRule(r.cssRules, fn);
    }
  }
  let floored = null;   // [[style, value, priority]] while the floor is on
  function setTextFloor(doc, on) {
    if (!!on === !!floored) return floored ? floored.length : 0;
    if (!on) {
      for (const [style, value, priority] of floored) style.setProperty('font-size', value, priority);
      floored = null;
      return 0;
    }
    floored = [];
    for (const sheet of doc.styleSheets) {
      // Icon fonts size their glyphs relative to the text beside them.
      if (/fontawesome/.test(sheet.href || '')) continue;
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      eachStyleRule(rules, (r) => {
        if (SVG_TEXT.test(r.selectorText)) return;
        const value = r.style.getPropertyValue('font-size');
        const next = flooredSize(value);
        if (!next) return;
        const priority = r.style.getPropertyPriority('font-size');
        floored.push([r.style, value, priority]);
        r.style.setProperty('font-size', next, priority);
      });
    }
    return floored.length;
  }

  // ---------------------------------------------------- large touch targets
  // On the panel a tile is laid out to the pixel: making its buttons 48 px
  // would push others out of the tile. So they keep their size, and a tap
  // that misses, but lands inside the 48 px box around the middle of a
  // smaller one, counts as a tap on it. A tap that hits something to press
  // is never moved. This runs on a tap only, and only while the setting is on.
  const TARGET_PX = 48;
  const PRESSABLE = 'button, [role="button"], a[href], input, select, textarea, [role="switch"], [role="tab"], [role="checkbox"], [role="slider"], [data-slide]';
  /**
   * The thing to press for a tap at x, y that hit `hit`: the nearest thing to
   * press in the same tile whose 48 px box holds the point, `hit` itself when
   * it is already (in) one, else null.
   */
  function targetFor(doc, hit, x, y) {
    if (!hit || !hit.closest) return null;
    // A tap on something to press stays there, unless that is a whole row
    // with a small button of its own under the finger (a star, a delete).
    const direct = hit.closest(PRESSABLE);
    const scope = direct || hit.closest('.card') || hit.closest('[data-tile]');
    if (!scope) return null;
    // The board is drawn scaled in a preview: 48 px of the panel, not of the window.
    const board = doc.getElementById('board');
    const sx = board && board.offsetWidth ? board.getBoundingClientRect().width / board.offsetWidth : 1;
    const sy = board && board.offsetHeight ? board.getBoundingClientRect().height / board.offsetHeight : 1;
    let best = null, bestD = Infinity;
    for (const el of scope.querySelectorAll(PRESSABLE)) {
      if (el.disabled || el.closest('[disabled]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hw = Math.max(r.width, TARGET_PX * sx) / 2, hh = Math.max(r.height, TARGET_PX * sy) / 2;
      if (Math.abs(x - cx) > hw || Math.abs(y - cy) > hh) continue;
      // How far outside the drawn button the tap is: the closest one wins.
      const dx = Math.max(0, Math.abs(x - cx) - r.width / 2), dy = Math.max(0, Math.abs(y - cy) - r.height / 2);
      const d = dx * dx + dy * dy;
      if (d < bestD) { best = el; bestD = d; }
    }
    if (direct) return best && best !== direct ? best : hit;
    return best;
  }
  let assisting = false;
  function onTap(e) {
    if (assisting) return;
    const doc = root.document;
    const to = targetFor(doc, e.target, e.clientX, e.clientY);
    if (!to || to === e.target) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    assisting = true;
    try {
      if (root.xePress) root.xePress(to);
      to.dispatchEvent(new root.MouseEvent('click', { bubbles: true, cancelable: true, view: root, clientX: e.clientX, clientY: e.clientY }));
    } finally { assisting = false; }
  }
  let tapAssist = false;
  function setTapAssist(doc, on) {
    if (!!on === tapAssist || !doc.addEventListener) return;
    tapAssist = !!on;
    if (on) doc.addEventListener('click', onTap, true); else doc.removeEventListener('click', onTap, true);
  }

  // ------------------------------------------------------------------ apply
  const A = {
    MIN_TEXT_SIZES, MOTION_MODES, FLOOR_VAR, TARGET_PX, PRESSABLE,
    motionMode, resolve, flooredSize, targetFor,
    prefs: null,
    now: resolve(null, false),
    /** Should motion be reduced in this window right now? */
    reducedMotion() { return !!A.now.reduceMotion; },
    /** The minimum text size in px for sizes a script works out itself (0 = none). */
    minText() { return A.now.minTextPx || 0; },
  };

  const systemReduce = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let watching = false;
  let options = {};

  /**
   * Puts the settings on this window's root element. opts.textFloor: this
   * window shows tiles, so the minimum text size applies to it (the panel and
   * its previews; the control window has Interface size instead).
   */
  A.apply = function apply(prefs, opts) {
    if (opts) options = opts;
    A.prefs = prefs || A.prefs || {};
    const doc = root.document;
    const st = resolve(A.prefs, systemReduce());
    A.now = st;
    if (!doc || !doc.documentElement) return st;
    const html = doc.documentElement;
    const floor = options.textFloor ? st.minTextPx : 0;
    html.classList.toggle('reduce-motion', st.reduceMotion);
    if (doc.body) doc.body.classList.toggle('reduce-motion', st.reduceMotion);
    html.classList.toggle('a11y-large-targets', st.largeTargets);
    html.classList.toggle('a11y-high-contrast', st.highContrast);
    html.classList.toggle('a11y-min-text', floor > 0);
    if (floor > 0) {
      if (html.style.getPropertyValue(FLOOR_VAR) !== `${floor}px`) html.style.setProperty(FLOOR_VAR, `${floor}px`);
    } else if (html.style.getPropertyValue(FLOOR_VAR)) html.style.removeProperty(FLOOR_VAR);
    setTextFloor(doc, floor > 0);
    // Tiles (the panel and its previews) keep their layout: see targetFor().
    setTapAssist(doc, st.largeTargets && !!options.textFloor);
    // "Follow the system" follows it live.
    if (!watching && root.matchMedia) {
      watching = true;
      const mq = root.matchMedia('(prefers-reduced-motion: reduce)');
      const again = () => A.apply(A.prefs);
      if (mq.addEventListener) mq.addEventListener('change', again); else if (mq.addListener) mq.addListener(again);
    }
    // Previews of the panel inside this window (the page editor, thumbnails).
    if (doc.querySelectorAll) {
      for (const f of doc.querySelectorAll('iframe')) {
        try { if (f.contentWindow && f.contentWindow.EdgeA11y && f.contentWindow !== root) f.contentWindow.EdgeA11y.apply(A.prefs); } catch { /* a sandboxed plugin */ }
      }
    }
    if (typeof A.onChange === 'function') A.onChange(st);
    return st;
  };

  root.EdgeA11y = A;
  if (typeof module !== 'undefined' && module.exports) module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
