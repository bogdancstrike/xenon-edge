// EdgeLine UI: what the dashboard treats as a tap on agent-delivered touch.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const { stageIsTap } = require('../renderer/stage-touch');

const W = 2048, H = 576;   // the Edge at 1.25 scale, CSS pixels
assert.ok(stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.5, ny: 0.5, t: 120 }, W, H));
assert.ok(stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.51, ny: 0.5, t: 120 }, W, H));    // 20 px
assert.ok(!stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.52, ny: 0.5, t: 120 }, W, H));   // 41 px: a drag
assert.ok(!stageIsTap({ nx: 0.5, ny: 0.5, t: 0 }, { nx: 0.5, ny: 0.5, t: 700 }, W, H));    // a long press
console.log('stage-touch: all cases pass');
