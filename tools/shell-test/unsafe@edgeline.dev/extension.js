// Test rig only: see tools/shell-test/run.sh. Opens org.gnome.Shell.Eval in a
// throwaway headless shell so drive.py can move a virtual pointer and read
// the shell's state. Never packaged, never installed.
// SPDX-License-Identifier: GPL-3.0-or-later
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class UnsafeForTests extends Extension {
    enable() {
        this._was = global.context.unsafe_mode;
        global.context.unsafe_mode = true;
    }

    disable() {
        global.context.unsafe_mode = this._was;
    }
}
