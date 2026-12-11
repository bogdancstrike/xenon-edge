// EdgeLine UI: what the dashboard treats as a tap on agent-delivered touch.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const { stageIsTap, stageTwoFingerSwipe, stageMultiSwipe, stageEdgeOf, stageEdgeSwipe } = require('../renderer/stage-touch');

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

// Three fingers swipe pages the same way two do; a fast flick counts too.
assert.strictEqual(stageMultiSwipe([tr(0.6, 0.3, 0.4, 0.3), tr(0.62, 0.5, 0.42, 0.5), tr(0.64, 0.7, 0.44, 0.7)], W, H), 1);
assert.strictEqual(stageMultiSwipe([tr(0.4, 0.3, 0.6, 0.3), tr(0.42, 0.5, 0.62, 0.5), tr(0.44, 0.7, 0.64, 0.7)], W, H), -1);
assert.strictEqual(stageMultiSwipe([tr(0.6, 0.3, 0.52, 0.3, 0, 120), tr(0.62, 0.5, 0.54, 0.5, 0, 120)], W, H), 1);   // 8% in 120 ms

// Edges: the top edge across the whole width (corners too), then the sides.
assert.strictEqual(stageEdgeOf(0.5, 0.02), 'top');
assert.strictEqual(stageEdgeOf(0.01, 0.02), 'top');
assert.strictEqual(stageEdgeOf(0.99, 0.05), 'top');
assert.strictEqual(stageEdgeOf(0.01, 0.5), 'left');
assert.strictEqual(stageEdgeOf(0.995, 0.5), 'right');
assert.strictEqual(stageEdgeOf(0.5, 0.5), '');
assert.strictEqual(stageEdgeOf(0.5, 0.08), '');
const one = (x0, y0, x1, y1, ms = 300) => ({ start: { nx: x0, ny: y0, t: 0 }, end: { nx: x1, ny: y1, t: ms } });
assert.ok(stageEdgeSwipe('top', one(0.5, 0.01, 0.5, 0.4), W, H, 0.14));
assert.ok(!stageEdgeSwipe('top', one(0.5, 0.01, 0.5, 0.05), W, H, 0.14));    // a nudge
assert.ok(stageEdgeSwipe('left', one(0.005, 0.5, 0.2, 0.5), W, H, 0.1));
assert.ok(!stageEdgeSwipe('left', one(0.005, 0.4, 0.08, 0.95), W, H, 0.1));   // mostly down
assert.ok(stageEdgeSwipe('right', one(0.995, 0.5, 0.8, 0.5), W, H, 0.1));
console.log('stage-touch: all cases pass');
