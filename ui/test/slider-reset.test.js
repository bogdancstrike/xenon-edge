// EdgeLine UI: knob hit-testing and default clamping for slider double-click reset.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const { sliderThumbCenter, sliderThumbHit, sliderDefaultValue } = require('../renderer/slider-reset');

// A 216 px wide slider at x=100, 0..100: the knob centre travels 108..308.
assert.strictEqual(sliderThumbCenter(100, 216, 0, 100, 0), 108);
assert.strictEqual(sliderThumbCenter(100, 216, 0, 100, 100), 308);
assert.strictEqual(sliderThumbCenter(100, 216, 0, 100, 50), 208);
// Out-of-range values are pinned to the ends; an empty range sits at min.
assert.strictEqual(sliderThumbCenter(100, 216, 0, 100, 140), 308);
assert.strictEqual(sliderThumbCenter(100, 216, 5, 5, 5), 108);
console.log('  ok  knob centre');

// On the knob (and within the 4 px slop) hits; elsewhere on the track does not.
assert.ok(sliderThumbHit(208, 100, 216, 0, 100, 50));
assert.ok(sliderThumbHit(208 + 12, 100, 216, 0, 100, 50));
assert.ok(!sliderThumbHit(208 + 13, 100, 216, 0, 100, 50));
assert.ok(!sliderThumbHit(120, 100, 216, 0, 100, 50));
console.log('  ok  knob hit test');

assert.strictEqual(sliderDefaultValue(40, 5, 90), 40);
assert.strictEqual(sliderDefaultValue(200, 0, 100), 100);
assert.strictEqual(sliderDefaultValue(-3, 0, 4), 0);
assert.strictEqual(sliderDefaultValue(127.6, 0, 255), 128);
assert.strictEqual(sliderDefaultValue(0.33, 0, 1, 0.1), 0.3);
console.log('  ok  default clamped and stepped');
console.log('slider-reset: all cases pass');
