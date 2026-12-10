// EdgeLine UI: gsettings string arrays and the Alt+` conflict handling.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const s = require('../shortcut');

assert.deepStrictEqual(s.parseStrv('@as []'), []);
assert.deepStrictEqual(s.parseStrv("['<Super>Above_Tab', '<Alt>Above_Tab']"), ['<Super>Above_Tab', '<Alt>Above_Tab']);
assert.deepStrictEqual(s.parseStrv("['/a/custom0/']"), ['/a/custom0/']);
assert.deepStrictEqual(s.parseStrv("['it\\'s']"), ["it's"]);
assert.strictEqual(s.formatStrv([]), '[]');
assert.strictEqual(s.formatStrv(['a', "it's"]), "['a', 'it\\'s']");
assert.deepStrictEqual(s.parseStrv(s.formatStrv(['x', "y'z"])), ['x', "y'z"]);
console.log('  ok  strv round trip');

assert.deepStrictEqual(s.withPath(['/a/'], s.KB_PATH), ['/a/', s.KB_PATH]);
assert.deepStrictEqual(s.withPath([s.KB_PATH], s.KB_PATH), [s.KB_PATH]);
assert.deepStrictEqual(s.withoutPath(['/a/', s.KB_PATH], s.KB_PATH), ['/a/']);
// Only the Alt variant is freed; Super+` keeps switching windows of an app.
assert.deepStrictEqual(s.withoutConflicts(['<Super>Above_Tab', '<Alt>Above_Tab']), ['<Super>Above_Tab']);
assert.deepStrictEqual(s.withoutConflicts(['<Super>Above_Tab']), ['<Super>Above_Tab']);
console.log('shortcut: all cases pass');
