// Xenon-Edge Companion: the focused app, for Xenon-Edge on Wayland.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// GNOME does not let ordinary apps see which window has focus on Wayland
// (org.gnome.Shell.Introspect is restricted). This extension runs inside the
// shell and says only which *app* has focus: its desktop id, its name, the
// window's WM class and whether it runs under XWayland. Never window titles
// or contents. It changes nothing on the desktop.
//
// dev.edgeline.Shell1 at /dev/edgeline/Shell on the session bus:
//   GetFocus() -> a{sv}
//   signal FocusChanged(a{sv})
//   property Version (u)
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE = `<node>
  <interface name="dev.edgeline.Shell1">
    <method name="GetFocus"><arg type="a{sv}" direction="out" name="focus"/></method>
    <signal name="FocusChanged"><arg type="a{sv}" name="focus"/></signal>
    <property name="Version" type="u" access="read"/>
  </interface>
</node>`;

export default class EdgelineCompanion extends Extension {
    enable() {
        this._tracker = Shell.WindowTracker.get_default();
        this._dbus = Gio.DBusExportedObject.wrapJSObject(IFACE, this);
        this._dbus.export(Gio.DBus.session, '/dev/edgeline/Shell');
        this._nameId = Gio.bus_own_name_on_connection(Gio.DBus.session, 'dev.edgeline.Shell',
            Gio.BusNameOwnerFlags.NONE, null, null);
        this._focusId = global.display.connect('notify::focus-window', () => this._queue());
        // A window's app can be resolved a moment after it takes focus.
        this._appId = this._tracker.connect('notify::focus-app', () => this._queue());
        this._last = '';
        this._timer = 0;
    }

    disable() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        if (this._focusId)
            global.display.disconnect(this._focusId);
        if (this._appId)
            this._tracker.disconnect(this._appId);
        this._focusId = this._appId = 0;
        if (this._nameId)
            Gio.bus_unown_name(this._nameId);
        this._nameId = 0;
        this._dbus?.unexport();
        this._dbus = null;
        this._tracker = null;
    }

    get Version() {
        return 1;
    }

    GetFocus() {
        return this._pack(this._focus());
    }

    _focus() {
        const win = global.display.focus_window;
        if (!win)
            return {valid: false};
        const app = this._tracker.get_window_app(win);
        return {
            valid: true,
            appId: app?.get_id() ?? '',
            name: app?.get_name() ?? '',
            wmClass: win.get_wm_class() ?? '',
            xwayland: win.get_client_type() === Meta.WindowClientType.X11,
        };
    }

    _pack(f) {
        const out = {};
        for (const [k, v] of Object.entries(f))
            out[k] = typeof v === 'boolean' ? GLib.Variant.new_boolean(v) : GLib.Variant.new_string(String(v));
        return out;
    }

    // Focus flickers through several windows during a switch: report the
    // one it settles on.
    _queue() {
        if (this._timer)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._timer = 0;
            const f = this._focus();
            const key = JSON.stringify(f);
            if (key !== this._last && this._dbus) {
                this._last = key;
                this._dbus.emit_signal('FocusChanged', new GLib.Variant('(a{sv})', [this._pack(f)]));
            }
            return GLib.SOURCE_REMOVE;
        });
    }
}
