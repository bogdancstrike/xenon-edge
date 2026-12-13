// Xenon-Edge: the slow clock that steps a page background's endless animations.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A running CSS animation has the whole panel composed again on every screen
// refresh. The clock holds those animations and moves them a few times a
// second; these checks pin how often, and that nothing runs free or leaks.
'use strict';

const assert = require('assert');
global.window = undefined;
globalThis.EdgeWidgets = globalThis.EdgeWidgets || {};
require('../renderer/backgrounds.js');
const W = globalThis.EdgeWidgets;

let n = 0;
const ok = (name, f) => { f(); n += 1; console.log(`ok ${n} - ${name}`); };

// A stand-in for a CSS animation and for the element that owns some.
const anim = (durationMs, iterations = Infinity) => ({
  currentTime: 0, pauses: 0,
  pause() { this.pauses += 1; },
  effect: { getComputedTiming: () => ({ duration: durationMs, iterations }) },
});
const host = (list) => ({ isConnected: true, list, getAnimations() { return this.list.slice(); } });
// Time and timers the test moves by hand.
const fakeClock = () => {
  const c = {
    t: 0, timers: new Map(), next: 1,
    now: () => c.t,
    set: (f, ms) => { c.timers.set(c.next, { f, ms }); return c.next++; },
    clear: (id) => { c.timers.delete(id); },
    // Moves time on by ms, firing each timer as often as its interval asks.
    run(ms) {
      const end = c.t + ms;
      const due = new Map();
      for (;;) {
        let best = null;
        for (const [id, tm] of c.timers) {
          const at = due.has(id) ? due.get(id) : c.t + tm.ms;
          if (!due.has(id)) due.set(id, at);
          if (at <= end && (!best || at < best.at)) best = { id, at, f: tm.f, ms: tm.ms };
        }
        if (!best) break;
        c.t = best.at; due.set(best.id, best.at + best.ms); best.f();
      }
      c.t = end;
    },
  };
  return c;
};

ok('a slow drift is stepped about six times a second, a fast pattern at most thirty', () => {
  assert.strictEqual(Math.round(1000 / W.bgStepMs(41000)), 6);
  assert.strictEqual(Math.round(1000 / W.bgStepMs(2400)), 30);
  assert.strictEqual(Math.round(1000 / W.bgStepMs(600000)), 4);   // never slower than four
  assert.strictEqual(Math.round(1000 / W.bgStepMs(0)), 30);       // nonsense does not divide by zero
});

ok('endless animations are held and moved on by exactly the time that passed', () => {
  const a = anim(41000), b = anim(53000);
  const c = fakeClock();
  const h = W.bgSlowClock(host([a, b]), c);
  assert.strictEqual(a.pauses, 1);
  assert.strictEqual(b.pauses, 1);
  assert.strictEqual(h.held, 2);
  c.run(10000);
  // Within one step of real time: nothing drifts ahead or falls behind.
  assert.ok(Math.abs(a.currentTime - 10000) <= W.bgStepMs(41000), `a at ${a.currentTime}`);
  assert.ok(Math.abs(b.currentTime - 10000) <= W.bgStepMs(53000) + W.bgStepMs(41000), `b at ${b.currentTime}`);
  h.dispose();
});

ok('it steps a few times a second, not on every frame', () => {
  const a = anim(41000);
  let sets = 0;
  let cur = 0;
  Object.defineProperty(a, 'currentTime', { get: () => cur, set: (v) => { cur = v; sets += 1; } });
  const c = fakeClock();
  const h = W.bgSlowClock(host([a]), c);
  c.run(10000);
  assert.ok(sets >= 50 && sets <= 62, `${sets} steps in 10 s`);   // 60 fps would be 600
  h.dispose();
});

ok('a one-off transition is left to run by itself', () => {
  const once = anim(300, 1);
  const c = fakeClock();
  const h = W.bgSlowClock(host([once]), c);
  c.run(3000);
  assert.strictEqual(once.pauses, 0);
  assert.strictEqual(once.currentTime, 0);
  assert.strictEqual(h.held, 0);
  h.dispose();
});

ok('animations made later (a page shown again) are held within two seconds', () => {
  const c = fakeClock();
  const el = host([]);
  const h = W.bgSlowClock(el, c);
  assert.strictEqual(h.held, 0);
  const late = anim(9000);
  el.list = [late];
  c.run(2600);
  assert.strictEqual(late.pauses, 1);
  assert.strictEqual(h.held, 1);
  assert.ok(Math.abs(1000 / h.every - 240 / 9) < 0.01, `steps every ${h.every} ms`);
  const was = late.currentTime;
  c.run(1000);
  assert.ok(late.currentTime - was > 900, 'and it moves');
  // One the browser dropped is forgotten.
  el.list = [];
  c.run(2600);
  assert.strictEqual(h.held, 0);
  h.dispose();
});

ok('pausing the backgrounds stops the clock, resuming does not jump', () => {
  const a = anim(41000);
  const c = fakeClock();
  const h = W.bgSlowClock(host([a]), c);
  c.run(2000);
  const at = a.currentTime;
  W.setBackgroundsPaused(true);
  assert.strictEqual(c.timers.size, 0, 'no timer left running while paused');
  c.run(60000);
  assert.strictEqual(a.currentTime, at);
  W.setBackgroundsPaused(false);
  c.run(1000);
  assert.ok(a.currentTime - at > 800 && a.currentTime - at < 1300, `moved ${a.currentTime - at} ms after a minute's pause`);
  h.dispose();
});

ok('a background the editor has redrawn away stops for good', () => {
  const a = anim(41000);
  const c = fakeClock();
  const el = host([a]);
  W.bgSlowClock(el, c);
  c.run(1000);
  el.isConnected = false;
  c.run(1000);
  assert.strictEqual(c.timers.size, 0);
  const at = a.currentTime;
  c.run(5000);
  assert.strictEqual(a.currentTime, at);
  // And it is no longer woken by the pause switch.
  W.setBackgroundsPaused(true); W.setBackgroundsPaused(false);
  assert.strictEqual(c.timers.size, 0);
});

ok('a long stall (suspend, a busy desk) does not make the background leap', () => {
  const a = anim(41000);
  const c = fakeClock();
  const h = W.bgSlowClock(host([a]), c);
  c.run(1000);
  const at = a.currentTime;
  c.t += 3600000;   // an hour with no timer firing
  c.run(200);
  assert.ok(a.currentTime - at <= 1400, `moved ${a.currentTime - at} ms`);
  h.dispose();
});

console.log(`backgrounds-clock: ${n} checks passed`);
