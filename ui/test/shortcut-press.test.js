// Alt+`: press vs hold vs double press, on a fake clock.
'use strict';
const assert = require('assert');
const { createPressTracker } = require('../shortcut-press');

function rig(startOpen) {
  let t = 0;
  let timers = [];
  const log = [];
  const st = { open: startOpen, menu: false };
  const tr = createPressTracker({
    repeatDelay: 500,
    now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { timers = timers.filter((x) => x !== h); },
    isOpen: () => st.open, isMenuOpen: () => st.menu,
    open: () => { st.open = true; log.push(`open@${t}`); },
    close: () => { st.open = false; log.push(`close@${t}`); },
    showMenu: () => { st.menu = true; log.push(`menu@${t}`); },
    hideMenu: () => { st.menu = false; log.push(`hide@${t}`); },
  });
  const advance = (ms) => {
    const end = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift(); t = next.at; next.fn();
    }
    t = end;
  };
  return { tr, st, log, advance, at: () => t };
}

// desktop, short press: opens at once
let r = rig(false);
r.tr.press(); r.advance(2000);
assert.deepStrictEqual(r.log, ['open@0']);

// dashboard, short press: closes after the repeat window, not before
r = rig(true);
r.tr.press(); r.advance(100);
assert.ok(r.st.open, 'still open at 100 ms');
r.advance(2000);
assert.deepStrictEqual(r.log, ['close@640']);

// desktop, hold: open at once, menu at the first repeat, nothing else
r = rig(false);
r.tr.press(); r.advance(500);
for (let i = 0; i < 30; i++) { r.tr.press(); r.advance(30); }
r.advance(2000);
assert.deepStrictEqual(r.log, ['open@0', 'menu@500']);
assert.ok(r.st.open && r.st.menu);

// dashboard, hold: never closes, menu appears
r = rig(true);
r.tr.press(); r.advance(500);
for (let i = 0; i < 10; i++) { r.tr.press(); r.advance(30); }
r.advance(2000);
assert.deepStrictEqual(r.log, ['menu@500']);
assert.ok(r.st.open);

// double press opens the menu too (in case GNOME sends no repeats)
r = rig(true);
r.tr.press(); r.advance(220); r.tr.press(); r.advance(2000);
assert.deepStrictEqual(r.log, ['menu@220']);

// with the menu up, a press puts it away and keeps the dashboard
r.tr.press(); r.advance(2000);
assert.deepStrictEqual(r.log, ['menu@220', 'hide@2220']);
assert.ok(r.st.open && !r.st.menu);

// two separate presses far apart toggle twice
r = rig(false);
r.tr.press(); r.advance(1500); r.tr.press(); r.advance(2000);
assert.deepStrictEqual(r.log, ['open@0', 'close@2140']);

// a slower keyboard repeat delay widens the window
r = rig(true);
r.tr.setRepeatDelay(900);
r.tr.press(); r.advance(880); r.tr.press(); r.advance(30); r.tr.press(); r.advance(2000);
assert.deepStrictEqual(r.log, ['menu@880']);

console.log('shortcut-press: all cases pass');
