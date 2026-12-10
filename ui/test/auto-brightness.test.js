// EdgeLine UI: the card's curve must match the agent's schedule rules
// (agent/tests/test_brightness_schedule.cpp uses the same cases).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const { abParse, abPercentAt, abDuration } = require('../renderer/auto-brightness');

const def = [{ time: '07:00', percent: 80 }, { time: '18:00', percent: 60 },
             { time: '21:00', percent: 35 }, { time: '23:00', percent: 15 }];
const cases = [[12 * 60, 80], [17 * 60 + 30, 80], [17 * 60 + 45, 70], [18 * 60, 60], [22 * 60, 35],
               [23 * 60 + 30, 15], [3 * 60, 15], [6 * 60 + 45, 48], [7 * 60, 80]];
for (const [m, want] of cases) assert.strictEqual(abPercentAt(def, 30, m), want, `minute ${m}`);
console.log('  ok  default schedule matches the agent');
assert.strictEqual(abPercentAt([], 30, 600), -1);
assert.strictEqual(abPercentAt([{ time: '10:00', percent: 0 }, { time: '10:20', percent: 100 }], 120, 610), 50);
assert.strictEqual(abPercentAt([{ time: '20:00', percent: 10 }, { time: '08:00', percent: 150 }, { time: '20:00', percent: 30 }], 0, 21 * 60), 30);
console.log('  ok  edge cases');
assert.strictEqual(abParse('24:00'), -1);
assert.strictEqual(abParse('07:30'), 450);
assert.strictEqual(abDuration(65), '1 h 5 min');
console.log('auto-brightness: all cases pass');
