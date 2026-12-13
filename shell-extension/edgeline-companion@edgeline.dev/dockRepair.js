// Xenon-Edge Companion: keeps the Ubuntu dock's picture right beside the Edge.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// With the Edge below the main screen at another scale (1.25 against 1), a
// dock that hides at the bottom of the main screen comes back drawn twice its
// size and cut off: half icons in a short strip. Xenon-Edge does not cause
// it, but the Edge's place and scale are what set it off, so it is put right
// here.
//
// Why it happens: the dock draws its icons into a cached picture (its dash
// asks for Clutter.OffscreenRedirect.ALWAYS) and slides that picture in and
// out. A hidden dock is parked just past the bottom of its screen, which is
// on the Edge, so the picture is made at the Edge's scale, rounded up to 2.
// Sliding back in moves the dock onto the main screen, at scale 1, without
// touching any icon, so the old picture is kept and painted as if it had been
// made at scale 1: everything twice as large, cut at the dock's own size. It
// stays that way until something in the dock redraws (a hover).
//
// The repair: when such an actor's scale changes, ask it to draw again. That
// throws the cached picture away. Nothing of the dock is changed, and on
// screens of one scale the signal never comes.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Dash to Dock and Ubuntu Dock name their container this.
const DOCK_NAME = 'dashtodockContainer';
const DEPTH = 5;

// The actors of a dock that keep a cached picture of themselves.
function cached(actor, depth = 0, out = []) {
    if (actor.offscreen_redirect === Clutter.OffscreenRedirect.ALWAYS)
        out.push(actor);
    if (depth < DEPTH) {
        for (const child of actor.get_children())
            cached(child, depth + 1, out);
    }
    return out;
}

export class DockRepair {
    constructor() {
        this._watched = new Map();
        this._groupIds = [];
        this._idle = 0;
        this.redraws = 0;
    }

    get watching() {
        return this._watched.size;
    }

    start() {
        if (this._groupIds.length)
            return;
        // Docks are rebuilt when screens or their settings change.
        for (const signal of ['child-added', 'child-removed'])
            this._groupIds.push(Main.uiGroup.connect(signal, () => this._later()));
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._later());
        this._scan();
        // A dock enabled after this extension builds its dash a moment later.
        this._later();
    }

    stop() {
        for (const id of this._groupIds)
            Main.uiGroup.disconnect(id);
        this._groupIds = [];
        if (this._monitorsId)
            Main.layoutManager.disconnect(this._monitorsId);
        this._monitorsId = 0;
        if (this._idle)
            GLib.source_remove(this._idle);
        this._idle = 0;
        for (const [actor, ids] of this._watched) {
            for (const id of ids)
                actor.disconnect(id);
        }
        this._watched.clear();
    }

    _later() {
        if (this._idle)
            return;
        this._idle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._idle = 0;
            this._scan();
            return GLib.SOURCE_REMOVE;
        });
    }

    _scan() {
        const found = new Set();
        for (const dock of Main.uiGroup.get_children()) {
            if (dock.name !== DOCK_NAME)
                continue;
            for (const actor of cached(dock))
                found.add(actor);
        }
        for (const actor of found) {
            if (this._watched.has(actor))
                continue;
            this._watched.set(actor, [
                actor.connect('resource-scale-changed', () => {
                    this.redraws++;
                    actor.queue_redraw();
                }),
                actor.connect('destroy', () => this._watched.delete(actor)),
            ]);
        }
        for (const [actor, ids] of this._watched) {
            if (found.has(actor))
                continue;
            for (const id of ids)
                actor.disconnect(id);
            this._watched.delete(actor);
        }
    }
}
