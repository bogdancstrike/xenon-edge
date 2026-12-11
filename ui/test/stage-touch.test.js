// EdgeLine UI: what the dashboard treats as a tap on agent-delivered touch.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const { stageIsTap, stageTwoFingerSwipe } = require('../renderer/stage-touch');

const W = 2048, H = 576;   // the Edge at 1.25 scale, CSS pixels
assert.ok(stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.5, ny: 0.5, t: 120 }, W, H));
assert.ok(stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.51, ny: 0.5, t: 120 }, W, H));    // 20 px
assert.ok(!stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.52, ny: 0.5, t: 120 }, W, H));   // 41 px: a drag
assert.ok(!stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.5, ny: 0.5, t: 700 }, W, H));    // a long press

// Two-finger swipe: fingers moving left show the next page.
const tr = (x0, y0, x1, y1, t0 = 0, t1 = 300) => ({ start: { nx: x0, ny: y0, t: t0 }, end: { nx: x1, ny: y1, t: t1 } });
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.4, 0.4), tr(0.62, 0.7, 0.42, 0.7, 40)], W, H), 1);
assert.strictEqual(stageTwoFingerSwipe([tr(0.4, 0.4, 0.6, 0.42), tr(0.42, 0.7, 0.62, 0.7)], W, H), -1);
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.4, 0.4)], W, H), 0);                              // one finger
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.4, 0.4), tr(0.4, 0.7, 0.6, 0.7)], W, H), 0);       // a pinch
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.55, 0.4), tr(0.62, 0.7, 0.57, 0.7)], W, H), 0);    // too short
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.2, 0.4, 0.9), tr(0.62, 0.2, 0.42, 0.9)], W, H), 0);     // mostly vertical
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.4, 0.4), tr(0.62, 0.7, 0.42, 0.7, 600, 900)], W, H), 0); // landed apart
assert.strictEqual(stageTwoFingerSwipe([tr(0.6, 0.4, 0.4, 0.4, 0, 2000), tr(0.62, 0.7, 0.42, 0.7, 0, 2000)], W, H), 0); // too slow
console.log('stage-touch: all cases pass');
