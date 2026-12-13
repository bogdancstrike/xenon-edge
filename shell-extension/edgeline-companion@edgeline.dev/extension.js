// Xenon-Edge Companion: the focused app and the window list, for Xenon-Edge on Wayland.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// GNOME does not let ordinary apps see which window has focus on Wayland
// (org.gnome.Shell.Introspect is restricted). This extension runs inside the
// shell and says only which *app* has focus: its desktop id, its name, the
// window's WM class and whether it runs under XWayland. Never window titles
// or contents.
//
// For the Window switcher tile it also lists the open windows (title, app,
// screen, minimised/maximised) and runs a small set of actions on one:
// focus, minimise, maximise, restore, snap left/right, move to a screen,
// close. Titles are sent only in that list, which Xenon-Edge shows on the
// panel and never stores.
//
// It also keeps the pointer off the Edge while the Xenon-Edge dashboard owns
// it: pointer barriers along every border the Edge shares with another
// screen let the pointer leave the Edge but never go in, so to the mouse the
// Edge is not there (no stray clicks, and nothing of the cursor drawn on it).
// The barriers stand one pixel inside the Edge, so a dock or a hot edge that
// lives on the border itself still feels the pointer first (fence.js); the
// cursor guard puts a caught pointer back and keeps the cursor's picture on
// its own screen (cursorGuard.js). Xenon-Edge asks for this and takes it
// back; nothing else changes.
//
// dev.edgeline.Shell1 at /dev/edgeline/Shell on the session bus:
//   GetFocus() -> a{sv}
//   signal FocusChanged(a{sv})
//   SetPointerFence(s connector) -> u   barriers put up (0: none needed or no such screen)
//   ClearPointerFence()
//   GetFenceState() -> a{sv}            connector, barriers, guard, drawing, expelled, dockParts, dockRedraws
//   ListWindows() -> aa{sv}             id, title, appId, app, icon, monitor, screen, minimized, maximized, focused
//   WindowAction(u id, s action, s arg) -> b
//   ListScreens() -> aa{sv}             index, connector, name, primary
//   signal WindowsChanged()
//   property Version (u)                2: has the pointer fence; 3: the window list;
//                                       4: the fence leaves the dock alone and keeps the cursor off the Edge
//                                       5: a dock that hides beside an Edge at another scale is drawn right
//   property FenceConnector (s)         '' when there is no fence
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import * as Fence from './fence.js';
import {CursorGuard} from './cursorGuard.js';
import {DockRepair} from './dockRepair.js';

// Mutter 18 (GNOME 50) dropped the flag arguments: is_maximized(),
// maximize(), unmaximize(). Older shells take Meta.MaximizeFlags.BOTH.
const isMax = (w) => (typeof w.is_maximized === 'function' ? w.is_maximized() : w.get_maximized() === Meta.MaximizeFlags.BOTH);
const NEW_MAX = (w) => typeof w.is_maximized === 'function';
const doMax = (w) => (NEW_MAX(w) ? w.maximize() : w.maximize(Meta.MaximizeFlags.BOTH));
const unMax = (w) => (NEW_MAX(w) ? w.unmaximize() : w.unmaximize(Meta.MaximizeFlags.BOTH));

const IFACE = `<node>
  <interface name="dev.edgeline.Shell1">
    <method name="GetFocus"><arg type="a{sv}" direction="out" name="focus"/></method>
    <signal name="FocusChanged"><arg type="a{sv}" name="focus"/></signal>
    <method name="SetPointerFence"><arg type="s" direction="in" name="connector"/><arg type="u" direction="out" name="barriers"/></method>
    <method name="ClearPointerFence"/>
    <method name="GetFenceState"><arg type="a{sv}" direction="out" name="state"/></method>
    <method name="ListWindows"><arg type="aa{sv}" direction="out" name="windows"/></method>
    <method name="ListScreens"><arg type="aa{sv}" direction="out" name="screens"/></method>
    <method name="WindowAction"><arg type="u" direction="in" name="id"/><arg type="s" direction="in" name="action"/><arg type="s" direction="in" name="arg"/><arg type="b" direction="out" name="ok"/></method>
    <signal name="WindowsChanged"/>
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
        this._guard = new CursorGuard();
        // Not tied to the fence: the dock's picture goes wrong beside an Edge
        // at another scale whether or not the pointer is kept off it.
        this._dockRepair = new DockRepair();
        this._dockRepair.start();
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => {
            if (this._fence)
                this._buildFence();
            this._windowsChanged();
        });
        // The window list: told when windows come, go, or change state.
        this._winTimer = 0;
        this._watched = new Map();
        this._createdId = global.display.connect('window-created', (_d, w) => { this._watchWindow(w); this._windowsChanged(); });
        for (const a of global.get_window_actors())
            this._watchWindow(a.meta_window);
    }

    _watchWindow(w) {
        if (!w || this._watched.has(w))
            return;
        const ids = ['notify::title', 'notify::minimized', 'notify::maximized-horizontally', 'notify::maximized-vertically', 'workspace-changed']
            .map((sig) => w.connect(sig, () => this._windowsChanged()));
        ids.push(w.connect('unmanaged', () => { this._unwatchWindow(w); this._windowsChanged(); }));
        this._watched.set(w, ids);
    }

    _unwatchWindow(w) {
        const ids = this._watched.get(w);
        if (!ids)
            return;
        for (const id of ids) {
            try {
                w.disconnect(id);
            } catch {
                // Already gone.
            }
        }
        this._watched.delete(w);
    }

    _windowsChanged() {
        if (this._winTimer || !this._dbus)
            return;
        this._winTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this._winTimer = 0;
            this._dbus?.emit_signal('WindowsChanged', null);
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (this._createdId)
            global.display.disconnect(this._createdId);
        this._createdId = 0;
        for (const w of [...(this._watched?.keys() ?? [])])
            this._unwatchWindow(w);
        if (this._winTimer)
            GLib.source_remove(this._winTimer);
        this._winTimer = 0;
        this._watchOwner(null);
        this._dropBarriers();
        this._guard = null;
        this._dockRepair?.stop();
        this._dockRepair = null;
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
        return 5;
    }

    // Normal windows the user would see in a taskbar (not Xenon-Edge's own
    // panel, which skips the taskbar), most recently used first.
    _windows() {
        const ws = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
        return ws.filter((w) => !w.skip_taskbar && !w.is_override_redirect());
    }

    _screens() {
        const out = [];
        const n = global.display.get_n_monitors();
        const mm = global.backend.get_monitor_manager();
        const named = new Map();
        try {
            for (const m of mm.get_monitors?.() ?? []) {
                const c = m.get_connector();
                named.set(mm.get_monitor_for_connector(c), {connector: c, name: m.get_display_name?.() ?? c});
            }
        } catch {
            // Older shells: connector names only where we can get them.
        }
        const primary = global.display.get_primary_monitor();
        for (let i = 0; i < n; i++) {
            const k = named.get(i) ?? {connector: '', name: `Screen ${i + 1}`};
            out.push({index: i, connector: k.connector, name: k.name, primary: i === primary});
        }
        return out;
    }

    ListScreens() {
        return this._screens().map((s) => this._pack(s));
    }

    ListWindows() {
        const screens = this._screens();
        const focus = global.display.focus_window;
        return this._windows().map((w) => {
            const app = this._tracker.get_window_app(w);
            const mon = w.get_monitor();
            let icon = '';
            try {
                icon = app?.get_icon()?.to_string() ?? '';
            } catch {
                icon = '';
            }
            return this._pack({
                id: w.get_stable_sequence(),
                title: w.get_title() ?? '',
                appId: app?.get_id() ?? '',
                app: app?.get_name() ?? w.get_wm_class() ?? '',
                icon,
                monitor: mon,
                screen: screens[mon]?.connector ?? '',
                minimized: w.minimized,
                maximized: isMax(w),
                focused: w === focus,
            });
        });
    }

    WindowAction(id, action, arg) {
        const w = this._windows().find((x) => x.get_stable_sequence() === id);
        if (!w)
            return false;
        const t = global.get_current_time();
        const area = (mon) => Main.layoutManager.getWorkAreaForMonitor(mon);
        switch (action) {
        case 'focus':
            w.activate(t);
            return true;
        case 'minimize':
            if (w.can_minimize())
                w.minimize();
            return true;
        case 'maximize':
            if (w.minimized)
                w.unminimize();
            if (w.can_maximize())
                doMax(w);
            w.activate(t);
            return true;
        case 'restore':
            if (w.minimized)
                w.unminimize();
            if (isMax(w))
                unMax(w);
            w.activate(t);
            return true;
        case 'snap-left':
        case 'snap-right': {
            if (w.minimized)
                w.unminimize();
            if (isMax(w))
                unMax(w);
            const a = area(w.get_monitor());
            const half = Math.floor(a.width / 2);
            w.move_resize_frame(true, action === 'snap-left' ? a.x : a.x + half, a.y, half, a.height);
            w.activate(t);
            return true;
        }
        case 'move-screen': {
            const n = global.display.get_n_monitors();
            const target = arg === 'next' ? (w.get_monitor() + 1) % n : this._screens().find((s) => s.connector === arg)?.index ?? -1;
            if (target < 0 || target >= n)
                return false;
            w.move_to_monitor(target);
            w.activate(t);
            return true;
        }
        case 'close':
            if (w.can_close())
                w.delete(t);
            return true;
        default:
            return false;
        }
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
        this._guard?.stop();
        for (const b of this._barriers)
            b.destroy();
        this._barriers = [];
    }

    // One barrier per stretch of border the Edge shares with another screen,
    // letting the pointer through only on its way out of the Edge. Where they
    // stand, and why, is in fence.js.
    _buildFence() {
        this._dropBarriers();
        if (!this._fence)
            return 0;
        const mm = global.backend.get_monitor_manager();
        const idx = mm.get_monitor_for_connector(this._fence);
        if (idx < 0)
            return 0;
        const rect = (i) => {
            const g = global.display.get_monitor_geometry(i);
            return {x: g.x, y: g.y, width: g.width, height: g.height};
        };
        const edge = rect(idx);
        const others = [];
        const n = global.display.get_n_monitors();
        for (let i = 0; i < n; i++) {
            if (i !== idx)
                others.push(rect(i));
        }
        const borders = Fence.sharedBorders(edge, others);
        for (const border of borders) {
            const {x1, y1, x2, y2, allow} = Fence.barrierFor(border);
            this._barriers.push(new Meta.Barrier({
                backend: global.backend, x1, y1, x2, y2,
                directions: Meta.BarrierDirection[allow],
            }));
        }
        this._guard?.start(edge, borders, others);
        return this._barriers.length;
    }

    GetFenceState() {
        return this._pack({
            connector: this._fence,
            barriers: this._barriers.length,
            guard: !!this._guard?.active,
            drawing: !!this._guard?.drawing,
            expelled: this._guard?.expelled ?? 0,
            dockParts: this._dockRepair?.watching ?? 0,
            dockRedraws: this._dockRepair?.redraws ?? 0,
        });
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
            out[k] = typeof v === 'boolean' ? GLib.Variant.new_boolean(v)
                : typeof v === 'number' ? GLib.Variant.new_int64(Math.trunc(v)) : GLib.Variant.new_string(String(v));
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
