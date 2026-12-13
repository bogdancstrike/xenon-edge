// Xenon-Edge Companion: keeps the pointer, and its picture, off the Edge.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The barriers in extension.js stop the pointer one pixel inside the Edge
// (see fence.js for why they cannot stand on the border). Two things are
// left for this file:
//
//  - A pointer the fence caught is put back on the neighbouring screen, so
//    it never rests on the Edge and never hovers or clicks the dashboard.
//
//  - The cursor's picture hangs down and to the right of the pointer. With
//    the pointer on the last rows above the Edge, most of the arrow would be
//    drawn on the Edge: the compositor paints the cursor on every screen it
//    overlaps and offers no way to leave one out. So while the picture would
//    reach the Edge, the system cursor is hidden and the same picture is
//    drawn here, clipped to the pointer's own screen. This is what the
//    shell's own magnifier does to draw its cursor (ui/magnifier.js).
//
// The pointer is only watched while the fence is up and someone is using the
// computer: slowly while it is far from the Edge, every few milliseconds once
// it is near. It is read on a timer rather than through the shell's pointer
// watcher, which only reports a pointer that moved since the last look: a
// pointer pushed against the border is put back, pushed in again before the
// next look, and would then be left where it is.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import * as Fence from './fence.js';

const NEAR_MS = 8;        // polling once the pointer is close to the Edge
const FAR_MS = 48;        // and while it is not
const NEAR_PX = 640;      // "close": further than a pointer travels in FAR_MS
const ON_PX = 28;         // take the cursor over this far before it would spill
const OFF_PX = 44;        // and hand it back once it is this far away again
const IDLE_MS = 1000;     // nobody at the mouse or keyboard: stop looking

const SpriteContent = GObject.registerClass({
    Implements: [Clutter.Content],
}, class EdgelineSpriteContent extends GObject.Object {
    _init() {
        super._init();
        this._texture = null;
    }

    vfunc_get_preferred_size() {
        if (!this._texture)
            return [false, 0, 0];
        return [true, this._texture.get_width(), this._texture.get_height()];
    }

    vfunc_paint_content(actor, node, _paintContext) {
        if (!this._texture)
            return;
        const [minFilter, magFilter] = actor.get_content_scaling_filters();
        const textureNode = new Clutter.TextureNode(this._texture, null, minFilter, magFilter);
        textureNode.set_name('EdgelineSpriteContent');
        node.add_child(textureNode);
        textureNode.add_rectangle(actor.get_content_box());
    }

    set texture(texture) {
        if (this._texture === texture)
            return;
        this._texture = texture;
        this.invalidate();
    }

    get texture() {
        return this._texture;
    }
});

export class CursorGuard {
    constructor() {
        this._tracker = global.backend.get_cursor_tracker();
        this._seat = global.stage.get_context().get_backend().get_default_seat();
        this._edge = null;
        this._borders = [];
        this._others = [];
        this._timer = 0;
        this._interval = 0;
        this._idleMonitor = global.backend.get_core_idle_monitor();
        this._idleId = 0;
        this._activeId = 0;
        this._seen = null;
        this._hiding = false;
        this._cursorId = 0;
        this._actor = null;
        this.expelled = 0;      // for the tests and for dev.edgeline.Shell1.FenceState
    }

    get active() {
        return !!this._edge;
    }

    /** True while the system cursor is hidden and drawn here instead. */
    get drawing() {
        return this._hiding;
    }

    start(edge, borders, others) {
        this.stop();
        if (!borders.length)
            return;
        this._edge = edge;
        this._borders = borders;
        this._others = others;
        this._actor = new Clutter.Actor({reactive: false, visible: false});
        this._actor.content = new SpriteContent();
        global.stage.add_child(this._actor);
        this._cursorId = this._tracker.connect('cursor-changed', () => this._refresh());
        // The fence lets a pointer out of the Edge, not in: one already there
        // when the dashboard takes the screen goes to the nearest neighbour.
        const [x, y] = global.get_pointer();
        const out = Fence.evictTarget(edge, borders, x, y);
        if (out)
            this._warp(out);
        this._idleId = this._idleMonitor.add_idle_watch(IDLE_MS, () => this._rest());
        this._setInterval(NEAR_MS);
        this._refresh();
    }

    stop() {
        this._setInterval(0);
        if (this._idleId)
            this._idleMonitor.remove_watch(this._idleId);
        if (this._activeId)
            this._idleMonitor.remove_watch(this._activeId);
        this._idleId = this._activeId = 0;
        this._seen = null;
        if (this._cursorId)
            this._tracker.disconnect(this._cursorId);
        this._cursorId = 0;
        this._showSystemCursor();
        this._actor?.destroy();
        this._actor = null;
        this._edge = null;
        this._borders = [];
        this._others = [];
    }

    _setInterval(ms) {
        if (ms === this._interval)
            return;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._interval = ms;
        if (!ms)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            const [x, y] = global.get_pointer();
            if (!this._seen || this._seen.x !== x || this._seen.y !== y)
                this._moved(x, y);
            return GLib.SOURCE_CONTINUE;
        });
    }

    // Nobody is at the computer: nothing moves the pointer, so stop looking
    // until someone is.
    _rest() {
        if (!this._edge || this._activeId)
            return;
        this._setInterval(0);
        this._activeId = this._idleMonitor.add_user_active_watch(() => {
            this._activeId = 0;
            if (!this._edge)
                return;
            this._setInterval(NEAR_MS);
            this._refresh();
        });
    }

    _pace(ms) {
        if (!this._activeId)
            this._setInterval(ms);
    }

    _warp(p) {
        this.expelled++;
        this._seat.warp_pointer(Math.round(p.x), Math.round(p.y));
    }

    _refresh() {
        if (!this._edge)
            return;
        const [x, y] = global.get_pointer();
        this._moved(x, y);
    }

    _hideSystemCursor() {
        if (this._hiding)
            return;
        this._hiding = true;
        // The sprite is only readable while the seat keeps the pointer
        // "focused", so hold that first; the magnifier does the same.
        this._seat.inhibit_unfocus();
        this._tracker.inhibit_cursor_visibility();
    }

    _showSystemCursor() {
        if (!this._hiding)
            return;
        this._hiding = false;
        this._tracker.uninhibit_cursor_visibility();
        this._seat.uninhibit_unfocus();
        this._actor?.hide();
    }

    _moved(x, y) {
        if (!this._edge)
            return;
        this._seen = {x, y};
        const out = Fence.expelTarget(this._borders, x, y);
        if (out) {
            this._warp(out);
            // Look again at the next tick even if it is pushed straight back.
            this._seen = null;
            x = out.x;
            y = out.y;
        } else if (Fence.contains(this._edge, x, y)) {
            // Deeper on the Edge than the fence (it was there before the
            // fence went up and could not be moved): its own cursor is right.
            this._showSystemCursor();
            return;
        }

        // Hidden by something else (the magnifier, a recording): leave it be.
        const texture = this._hiding || this._tracker.get_pointer_visible()
            ? this._tracker.get_sprite() : null;
        if (!texture) {
            // An app hid the cursor: there is nothing to draw or to hide.
            this._showSystemCursor();
            this._pace(NEAR_MS);
            return;
        }
        const scale = this._tracker.get_scale();
        const [hotX, hotY] = this._tracker.get_hot();
        const width = texture.get_width() * scale;
        const height = texture.get_height() * scale;
        const sprite = Fence.spriteRect(x, y, Math.round(hotX * scale), Math.round(hotY * scale), width, height);
        const gap = Fence.overhangDistance(this._edge, sprite);
        this._pace(gap > NEAR_PX ? FAR_MS : NEAR_MS);

        if (gap > (this._hiding ? OFF_PX : ON_PX)) {
            this._showSystemCursor();
            return;
        }
        this._hideSystemCursor();
        const home = this._others.find((m) => Fence.contains(m, x, y));
        const clip = home ? Fence.spriteClip(sprite, home) : null;
        if (!clip) {
            this._actor.hide();
            return;
        }
        this._actor.content.texture = texture;
        this._actor.set_position(sprite.x, sprite.y);
        this._actor.set_size(width, height);
        this._actor.set_clip(clip.x, clip.y, clip.width, clip.height);
        global.stage.set_child_above_sibling(this._actor, null);
        this._actor.show();
    }
}
