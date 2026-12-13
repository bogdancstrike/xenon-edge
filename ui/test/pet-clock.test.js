// Xenon-Edge: the one clock that steps a pet stage.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The pet window is transparent and as large as the panel, so every frame a
// pet produces has the whole window composed again. Nothing on a pet stage
// runs free: CSS animations and transitions are held and moved on from one
// timer, with the engine's own motion. These checks pin how many steps a
// second that timer takes in each state, and that it stops when there is
// nothing to do.
'use strict';

const assert = require('assert');
const path = require('path');

global.window = global;
global.performance = { now: () => 0 };
global.EdgePet = global.EdgePet || {};
require(path.join(__dirname, '..', 'renderer', 'pet-engine.js'));
const E = global.EdgePetEngine;

let n = 0;
const ok = (name, f) => { f(); n += 1; console.log(`ok ${n} - ${name}`); };

// A stand-in for a CSS animation (endMs: Infinity for an endless one). The
// stylesheet holds every animation on a pet stage (pet.css, .pet-clocked),
// so it is born paused.
const anim = (endMs = Infinity) => ({
  animationName: 'pet-something', currentTime: 0, playState: 'paused', pauses: 0, finished: 0, sets: 0,
  pause() { this.pauses += 1; this.playState = 'paused'; },
  finish() { this.finished += 1; this.playState = 'finished'; },
  cancel() { this.playState = 'idle'; },
  effect: { getComputedTiming: () => ({ endTime: endMs }) },
});
// A transition cannot be held by a stylesheet: it starts running.
const transition = (endMs) => { const a = anim(endMs); delete a.animationName; a.transitionProperty = 'transform'; a.playState = 'running'; return a; };
// Counts every write to currentTime: one write is one frame for the panel.
const counted = (a) => { let v = 0; Object.defineProperty(a, 'currentTime', { get: () => v, set: (x) => { v = x; a.sets += 1; } }); return a; };
const host = (list) => ({ list, looks: 0, getAnimations() { this.looks += 1; return this.list.filter((a) => a.playState !== 'finished' && a.playState !== 'idle'); } });
// Time and timers moved by hand. clear() really removes, as in a browser.
const fakeEnv = () => {
  const c = {
    t: 0, timers: new Map(), next: 1, fired: 0,
    now: () => c.t,
    set: (f, ms) => { c.timers.set(c.next, { f, at: c.t + Math.max(0, ms) }); return c.next++; },
    clear: (id) => { c.timers.delete(id); },
    run(ms) {
      const end = c.t + ms;
      for (;;) {
        let best = null;
        for (const [id, tm] of c.timers) if (tm.at <= end && (!best || tm.at < best.tm.at)) best = { id, tm };
        if (!best) break;
        c.timers.delete(best.id);
        c.t = Math.max(c.t, best.tm.at);
        c.fired += 1;
        best.tm.f();
      }
      c.t = end;
    },
  };
  return c;
};
// A pet as the clock sees it.
const pet = (state) => {
  const p = { state, frames: 0 };
  p.moving = () => p.state === 'walk' || p.state === 'air';
  p.frame = () => { p.frames += 1; };
  p.rate = () => (p.state === 'air' ? E.RATES.fast : p.state === 'walk' ? E.RATES.move : 0);
  p.pace = () => (p.state === 'paused' ? '' : p.state === 'air' || p.state === 'spin' ? 'fast' : p.state === 'idle' || p.state === 'sleep' ? 'breathe' : 'move');
  return p;
};
const stepsIn = (env, clock, ms) => { const s0 = clock.steps; env.run(ms); return clock.steps - s0; };
const near = (got, want, slack, what) => assert.ok(Math.abs(got - want) <= slack, `${what}: ${got}, expected about ${want}`);

ok('the step rates: 5 a second breathing, 15 moving, 24 in the air', () => {
  assert.deepStrictEqual(E.RATES, { breathe: 5, move: 15, fast: 24 });
  assert.ok(E.RATES.fast <= 30, 'never a full 60');
});

ok('a pet that only breathes or sleeps is stepped 5 times a second, and nothing runs free', () => {
  const env = fakeEnv();
  const breath = counted(anim()), tail = counted(anim());
  const el = host([breath, tail]);
  const clock = E.createClock(el, env);
  const p = pet('idle');
  clock.add(p);
  env.run(1000);   // settle
  assert.strictEqual(breath.pauses, 0, 'held by the stylesheet, not paused from script (the browser would then never cancel it)');
  assert.strictEqual(tail.playState, 'paused');
  const sets0 = breath.sets, time0 = breath.currentTime;
  const got = stepsIn(env, clock, 10000);
  near(got, 50, 2, 'steps in 10 s');
  near(breath.sets - sets0, 50, 2, 'frames in 10 s');
  near(breath.currentTime - time0, 10000, 250, 'and the animation keeps real time');
  assert.strictEqual(p.frames, 0, 'the engine itself is not stepped: it is not moving');
  p.state = 'sleep';
  near(stepsIn(env, clock, 10000), 50, 2, 'asleep, steps in 10 s');
});

ok('a pose, a move or a scene is stepped 15 times a second; a spin or a flight 24', () => {
  const env = fakeEnv();
  const a = counted(anim());
  const clock = E.createClock(host([a]), env);
  const p = pet('dance');
  clock.add(p);
  env.run(500);
  near(stepsIn(env, clock, 10000), 150, 4, 'performing, steps in 10 s');
  p.state = 'spin';
  env.run(300);
  near(stepsIn(env, clock, 10000), 240, 6, 'spinning, steps in 10 s');
  p.state = 'idle';
  env.run(300);
  near(stepsIn(env, clock, 10000), 50, 2, 'back to standing, steps in 10 s');
});

ok('walking steps the engine 15 times a second, in the air 24, and each step is one frame for both', () => {
  const env = fakeEnv();
  const legs = counted(anim());
  const clock = E.createClock(host([legs]), env);
  const p = pet('walk');
  clock.add(p);
  env.run(500);
  let f0 = p.frames, s0 = legs.sets;
  env.run(10000);
  near(p.frames - f0, 150, 4, 'engine steps in 10 s of walking');
  near(legs.sets - s0, 150, 4, 'the legs move in the same steps');
  p.state = 'air'; env.run(300);
  f0 = p.frames; env.run(5000);
  near(p.frames - f0, 120, 4, 'engine steps in 5 s in the air');
});

ok('two pets on one stage share the steps: the faster one sets the pace', () => {
  const env = fakeEnv();
  const clock = E.createClock(host([counted(anim())]), env);
  const a = pet('idle'), b = pet('walk');
  clock.add(a); clock.add(b);
  env.run(500);
  near(stepsIn(env, clock, 10000), 150, 4, 'one walks, one stands: steps in 10 s');
  assert.strictEqual(a.frames, 0, 'the one standing is not stepped');
  b.state = 'idle'; env.run(300);
  near(stepsIn(env, clock, 10000), 50, 2, 'both standing');
});

ok('nothing to animate and nobody moving: the timer stops', () => {
  const env = fakeEnv();
  const el = host([]);
  const clock = E.createClock(el, env);
  const p = pet('idle');
  clock.add(p);
  env.run(2000);
  assert.strictEqual(clock.rate, 0);
  assert.strictEqual(env.timers.size, 0, 'no timer is left');
  const s0 = clock.steps, fired0 = env.fired;
  env.run(60000);
  assert.strictEqual(clock.steps - s0, 0, 'not one step in a minute at rest');
  assert.strictEqual(env.fired - fired0, 0);
  // A breath starts: it is found at once and stepped, then the clock stops again.
  const breath = counted(anim(3400));
  el.list.push(breath);
  clock.poke();
  env.run(50);
  assert.ok(clock.held === 1 && clock.rate === 5, 'found within a twentieth of a second');
  env.run(4000);
  assert.strictEqual(breath.currentTime, 3400, 'it is taken to its end and left there');
  near(breath.sets, 17, 2, 'in about 17 steps (3.4 s at 5 a second)');
  env.run(2000);
  assert.strictEqual(clock.rate, 0, 'and the clock is stopped again');
  assert.strictEqual(env.timers.size, 0);
});

ok('a one-off effect is stepped with the rest and finished at its end, never past it', () => {
  const env = fakeEnv();
  const heart = counted(anim(2800)), loop = counted(anim()), ease = counted(transition(300));
  const el = host([loop]);
  const clock = E.createClock(el, env);
  const p = pet('love');
  clock.add(p);
  env.run(500);
  el.list.push(heart, ease); clock.poke();
  env.run(200);
  assert.strictEqual(ease.pauses, 1, 'a transition is paused here: no stylesheet can hold one');
  assert.ok(ease.sets >= 1 && ease.sets <= 4, `and stepped (${ease.sets})`);
  env.run(1800);
  assert.strictEqual(ease.finished, 1, 'then finished at its end, as it would have ended');
  assert.strictEqual(heart.pauses, 0);
  assert.ok(heart.currentTime > 1500 && heart.currentTime < 2100, `the effect keeps time (${heart.currentTime})`);
  env.run(1500);
  assert.strictEqual(heart.currentTime, 2800, 'and stops at its end, not past it');
  assert.strictEqual(heart.finished, 0);
  const sets1 = heart.sets;
  env.run(2000);
  assert.strictEqual(heart.sets, sets1, 'it is not written to again');
  assert.strictEqual(clock.held, 1, 'and it is let go');
  // Its class is taken away: the browser cancels it. It is never written to
  // again (a write would bring a cancelled animation back to life).
  loop.playState = 'idle';
  const sets = loop.sets;
  env.run(2000);
  assert.strictEqual(loop.sets, sets, 'a cancelled animation is let go, not revived');
  assert.strictEqual(clock.held, 0);
  // Without the stylesheet rule a CSS animation starts running. It is paused
  // from script then, and since the browser no longer cancels such a one
  // when its class goes, the clock does.
  const free = anim(); free.playState = 'running'; free.animationName = 'pet-walk';
  free.effect.target = { names: 'pet-walk, pet-breathe' };
  global.getComputedStyle = (t) => ({ animationName: t.names });
  el.list.push(free); clock.poke(); env.run(1000);
  assert.strictEqual(free.pauses, 1);
  assert.ok(free.currentTime > 500, 'stepped like the rest');
  free.effect.target.names = 'pet-breathe';   // the class is gone
  clock.poke(); env.run(700);
  assert.strictEqual(free.playState, 'idle', 'cancelled by the clock');
  delete global.getComputedStyle;
});

ok('a stall does not make the animations jump', () => {
  const env = fakeEnv();
  const a = counted(anim());
  const clock = E.createClock(host([a]), env);
  clock.add(pet('idle'));
  env.run(1000);
  const before = a.currentTime;
  env.t += 30000;   // the machine slept
  env.run(250);
  assert.ok(a.currentTime - before <= 400 + 250, `moved on by a step, not by half a minute (${a.currentTime - before})`);
});

ok('hidden window or panel off: not one step, and it picks up again', () => {
  const env = fakeEnv();
  const a = counted(anim());
  const clock = E.createClock(host([a]), env);
  const p = pet('walk');
  clock.add(p);
  env.run(1000);
  clock.stop();
  const s0 = clock.steps, f0 = p.frames, sets0 = a.sets;
  env.run(60000);
  assert.strictEqual(clock.steps - s0, 0);
  assert.strictEqual(p.frames - f0, 0);
  assert.strictEqual(a.sets - sets0, 0);
  assert.strictEqual(env.timers.size, 0, 'no timer while stopped');
  clock.poke(); env.run(1000);
  assert.strictEqual(clock.steps - s0, 0, 'a poke does not start a stopped clock');
  clock.start();
  near(stepsIn(env, clock, 2000), 30, 3, 'steps in 2 s after it is shown again');
  // One pet paused by itself (its pace is empty): it no longer keeps the clock going.
  p.state = 'paused';
  env.run(500);
  assert.strictEqual(clock.rate, 0);
  clock.dispose();
  assert.strictEqual(env.timers.size, 0);
});

ok('the previews in the control window may ask for their own rates', () => {
  const env = fakeEnv();
  const clock = E.createClock(host([counted(anim())]), env, { breathe: 10, move: 30, fast: 30 });
  clock.add(pet('idle'));
  env.run(500);
  near(stepsIn(env, clock, 10000), 100, 3, 'steps in 10 s');
  assert.deepStrictEqual(E.RATES, { breathe: 5, move: 15, fast: 24 }, 'the panel keeps its own');
});

ok('the stylesheet holds every animation on a clocked stage, and the clock marks its stage', () => {
  const css = require('fs').readFileSync(path.join(__dirname, '..', 'renderer', 'pet.css'), 'utf8');
  const rule = /:is\(\.pet-clocked, #[\w-]+\) \*[^{]*\{\s*animation-play-state:\s*paused\s*!important/.exec(css);
  assert.ok(rule, 'pet.css: animation-play-state: paused !important under .pet-clocked, with the weight of an id');
  const classes = new Set();
  const el = { ...host([]), classList: { add: (x) => classes.add(x), remove: (x) => classes.delete(x) } };
  const clock = E.createClock(el, fakeEnv());
  assert.ok(classes.has('pet-clocked'));
  clock.dispose();
  assert.strictEqual(classes.has('pet-clocked'), false);
});

console.log(`pet clock: ${n} tests passed`);
