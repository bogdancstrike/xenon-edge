// Xenon-Edge Companion: the focused app, for Xenon-Edge on Wayland.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// GNOME does not let ordinary apps see which window has focus on Wayland
// (org.gnome.Shell.Introspect is restricted). This extension runs inside the
// shell and says only which *app* has focus: its desktop id, its name, the
// window's WM class and whether it runs under XWayland. Never window titles
// or contents.
//
// It also keeps the pointer off the Edge while the Xenon-Edge dashboard owns
// it: pointer barriers along every border the Edge shares with another
// screen let the pointer leave the Edge but never go in, so to the mouse the
// Edge is not there (no dock popping up where the screens meet, no stray
// clicks). Xenon-Edge asks for this and takes it back; nothing else changes.
//
// dev.edgeline.Shell1 at /dev/edgeline/Shell on the session bus:
//   GetFocus() -> a{sv}
//   signal FocusChanged(a{sv})
//   SetPointerFence(s connector) -> u   barriers put up (0: none needed or no such screen)
//   ClearPointerFence()
//   property Version (u)                2: has the pointer fence
//   property FenceConnector (s)         '' when there is no fence
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE = `<node>
  <interface name="dev.edgeline.Shell1">
    <method name="GetFocus"><arg type="a{sv}" direction="out" name="focus"/></method>
    <signal name="FocusChanged"><arg type="a{sv}" name="focus"/></signal>
    <method name="SetPointerFence"><arg type="s" direction="in" name="connector"/><arg type="u" direction="out" name="barriers"/></method>
    <method name="ClearPointerFence"/>
    <property name="Version" type="u" access="read"/>
    <property name="FenceConnector" type="s" access="read"/>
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
        this._fence = '';
        this._barriers = [];
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => {
            if (this._fence)
                this._buildFence();
        });
    }

    disable() {
        this._watchOwner(null);
        this._dropBarriers();
        this._fence = '';
        if (this._monitorsId)
            Main.layoutManager.disconnect(this._monitorsId);
        this._monitorsId = 0;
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
        return 2;
    }

    get FenceConnector() {
        return this._fence;
    }

    // The fence belongs to whoever asked for it: if that program leaves the
    // bus (quits or crashes) the barriers go with it, so the pointer is never
    // shut out of the Edge by something no longer running.
    SetPointerFenceAsync(params, invocation) {
        const [connector] = params;
        this._fence = String(connector || '');
        this._watchOwner(this._fence ? invocation.get_sender() : null);
        invocation.return_value(new GLib.Variant('(u)', [this._buildFence()]));
    }

    ClearPointerFence() {
        this._fence = '';
        this._watchOwner(null);
        this._dropBarriers();
    }

    _watchOwner(sender) {
        if (this._ownerWatch)
            Gio.bus_unwatch_name(this._ownerWatch);
        this._ownerWatch = 0;
        if (!sender)
            return;
        this._ownerWatch = Gio.bus_watch_name_on_connection(Gio.DBus.session, sender,
            Gio.BusNameWatcherFlags.NONE, null, () => this.ClearPointerFence());
    }

    _dropBarriers() {
        for (const b of this._barriers)
            b.destroy();
        this._barriers = [];
    }

    // One barrier per stretch of border the Edge shares with another screen,
    // letting the pointer through only on its way out of the Edge.
    _buildFence() {
        this._dropBarriers();
        if (!this._fence)
            return 0;
        const mm = global.backend.get_monitor_manager();
        const idx = mm.get_monitor_for_connector(this._fence);
        if (idx < 0)
            return 0;
        const e = global.display.get_monitor_geometry(idx);
        const D = Meta.BarrierDirection;
        const add = (x1, y1, x2, y2, directions) => {
            if (x1 === x2 && y1 === y2)
                return;
            this._barriers.push(new Meta.Barrier({backend: global.backend, x1, y1, x2, y2, directions}));
        };
        const n = global.display.get_n_monitors();
        for (let i = 0; i < n; i++) {
            if (i === idx)
                continue;
            const m = global.display.get_monitor_geometry(i);
            const ox1 = Math.max(e.x, m.x), ox2 = Math.min(e.x + e.width, m.x + m.width);
            const oy1 = Math.max(e.y, m.y), oy2 = Math.min(e.y + e.height, m.y + m.height);
            if (ox2 > ox1) {
                if (m.y + m.height === e.y)        // the other screen is above the Edge
                    add(ox1, e.y, ox2, e.y, D.NEGATIVE_Y);
                else if (e.y + e.height === m.y)   // below it
                    add(ox1, m.y, ox2, m.y, D.POSITIVE_Y);
            }
            if (oy2 > oy1) {
                if (m.x + m.width === e.x)         // to its left
                    add(e.x, oy1, e.x, oy2, D.NEGATIVE_X);
                else if (e.x + e.width === m.x)    // to its right
                    add(m.x, oy1, m.x, oy2, D.POSITIVE_X);
            }
        }
        return this._barriers.length;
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
