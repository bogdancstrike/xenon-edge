// EdgeLine: telling a press of Alt+` from a hold.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// GNOME runs the shortcut's command once per press and again for every key
// repeat while the keys are held (after the keyboard's repeat delay, 500 ms by
// default). So:
//   - one press: switch between desktop and dashboard;
//   - held (repeats arrive), or pressed twice quickly: show the page menu on
//     the panel, opening the dashboard first if needed;
//   - a press while the menu is up: put the menu away.
// Opening happens at once. Closing waits until no repeat can still come, so a
// hold that starts on the dashboard never flashes the desktop.
'use strict';

function createPressTracker(opts) {
  const {
    isOpen, open, close, showMenu, hideMenu, isMenuOpen,
    now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout,
  } = opts;
  let repeatDelay = opts.repeatDelay == null ? 500 : opts.repeatDelay;
  let seq = null;

  // A second event this long after the previous one still belongs to the
  // same press: the first key repeat, or a quick second press.
  const window = () => Math.max(350, repeatDelay + 140);

  function endSoon() {
    if (seq.endTimer) clearTimer(seq.endTimer);
    const s = seq;
    seq.endTimer = setTimer(() => { if (seq === s) seq = null; }, window() + 40);
  }

  function press() {
    const t = now();
    if (!seq) {
      if (isMenuOpen && isMenuOpen()) {
        hideMenu();
        seq = { start: t, last: t, menu: true, closeTimer: null, endTimer: null };
        endSoon();
        return 'menu-hidden';
      }
      seq = { start: t, last: t, menu: false, closeTimer: null, endTimer: null };
      if (!isOpen()) open();
      else {
        const s = seq;
        seq.closeTimer = setTimer(() => { if (seq === s && !s.menu) close(); s.closeTimer = null; }, window());
      }
      endSoon();
      return 'press';
    }
    seq.last = t;
    endSoon();
    if (seq.menu) return 'held';
    seq.menu = true;
    if (seq.closeTimer) { clearTimer(seq.closeTimer); seq.closeTimer = null; }
    if (!isOpen()) open();
    showMenu();
    return 'menu';
  }

  return {
    press,
    setRepeatDelay(ms) { if (Number.isFinite(ms) && ms > 0) repeatDelay = Math.min(1500, ms); },
    get windowMs() { return window(); },
  };
}

module.exports = { createPressTracker };
