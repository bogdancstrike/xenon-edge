// Xenon-Edge Companion: the geometry of the pointer fence.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Nothing here touches GNOME, so the same file runs under Node in the tests
// (ui/test/shell-fence.test.js) and inside the shell.
//
// Rectangles are {x, y, width, height} in the shell's logical pixels.
//
// Two facts about Mutter's barriers shape all of this (meta-barrier-native.c):
//
//  1. A pointer stopped by a barrier is put exactly ON the barrier's line. A
//     barrier drawn on the border itself therefore leaves the pointer on the
//     first row of the screen behind it, not on the last row of the screen in
//     front of it.
//  2. For one movement only the CLOSEST barrier on each axis is hit. Two
//     barriers on the same line never both see the pointer: which one wins is
//     an accident of a hash table. A dock that reveals itself on pressure
//     keeps its own barrier on the screen's border, so a fence on that same
//     line silently takes its hits away.
//
// So the fence stands INSET pixels inside the Edge. Anything on the border
// itself is closer and is hit first; the fence only catches a pointer that
// nothing else stopped, and the shell then puts that pointer back on the
// neighbouring screen (expelTarget). To the mouse the Edge is not there.

/** How far inside the Edge the barriers stand. */
export const INSET = 1;

/** Movement a barrier lets through; the names match Meta.BarrierDirection. */
export const ALLOW = Object.freeze({
    POSITIVE_X: 'POSITIVE_X',
    POSITIVE_Y: 'POSITIVE_Y',
    NEGATIVE_X: 'NEGATIVE_X',
    NEGATIVE_Y: 'NEGATIVE_Y',
});

const right = (r) => r.x + r.width;
const bottom = (r) => r.y + r.height;

export function intersects(a, b) {
    return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

export function contains(r, x, y) {
    return x >= r.x && x < right(r) && y >= r.y && y < bottom(r);
}

/**
 * Every stretch of border the Edge shares with another screen.
 *
 * side: where the neighbour is, seen from the Edge.
 * from, to: the stretch, along the border (x for top/bottom, y for left/right).
 * at: the border's own coordinate (y for top/bottom, x for left/right).
 */
export function sharedBorders(edge, others) {
    const out = [];
    for (const m of others) {
        const ox1 = Math.max(edge.x, m.x), ox2 = Math.min(right(edge), right(m));
        const oy1 = Math.max(edge.y, m.y), oy2 = Math.min(bottom(edge), bottom(m));
        if (ox2 > ox1) {
            if (bottom(m) === edge.y)
                out.push({side: 'top', from: ox1, to: ox2, at: edge.y});
            else if (bottom(edge) === m.y)
                out.push({side: 'bottom', from: ox1, to: ox2, at: m.y});
        }
        if (oy2 > oy1) {
            if (right(m) === edge.x)
                out.push({side: 'left', from: oy1, to: oy2, at: edge.x});
            else if (right(edge) === m.x)
                out.push({side: 'right', from: oy1, to: oy2, at: m.x});
        }
    }
    return out;
}

/** The barrier for one shared border: a line INSET pixels inside the Edge. */
export function barrierFor(border) {
    const {side, from, to, at} = border;
    switch (side) {
    case 'top':
        return {x1: from, y1: at + INSET, x2: to, y2: at + INSET, allow: ALLOW.NEGATIVE_Y};
    case 'bottom':
        return {x1: from, y1: at - INSET, x2: to, y2: at - INSET, allow: ALLOW.POSITIVE_Y};
    case 'left':
        return {x1: at + INSET, y1: from, x2: at + INSET, y2: to, allow: ALLOW.NEGATIVE_X};
    default:
        return {x1: at - INSET, y1: from, x2: at - INSET, y2: to, allow: ALLOW.POSITIVE_X};
    }
}

/**
 * Where a pointer caught by the fence belongs: the nearest pixel of the
 * neighbouring screen. Null when the pointer is not in the strip between a
 * shared border and its barrier (two pixels deep, the barrier's line included).
 */
export function expelTarget(borders, x, y) {
    const deep = INSET + 1;
    for (const b of borders) {
        const along = b.side === 'top' || b.side === 'bottom' ? x : y;
        if (along < b.from || along >= b.to)
            continue;
        switch (b.side) {
        case 'top':
            if (y >= b.at && y < b.at + deep)
                return {x, y: b.at - 1};
            break;
        case 'bottom':
            if (y < b.at && y >= b.at - deep)
                return {x, y: b.at};
            break;
        case 'left':
            if (x >= b.at && x < b.at + deep)
                return {x: b.at - 1, y};
            break;
        default:
            if (x < b.at && x >= b.at - deep)
                return {x: b.at, y};
        }
    }
    return null;
}

/**
 * Where to put a pointer that is inside the Edge when the fence goes up: just
 * across the nearest shared border. Null when it is not on the Edge, or the
 * Edge shares no border.
 */
export function evictTarget(edge, borders, x, y) {
    if (!contains(edge, x, y) || !borders.length)
        return null;
    let best = null;
    for (const b of borders) {
        const horizontal = b.side === 'top' || b.side === 'bottom';
        const along = Math.min(Math.max(horizontal ? x : y, b.from), b.to - 1);
        let p;
        switch (b.side) {
        case 'top': p = {x: along, y: b.at - 1}; break;
        case 'bottom': p = {x: along, y: b.at}; break;
        case 'left': p = {x: b.at - 1, y: along}; break;
        default: p = {x: b.at, y: along};
        }
        const d = Math.hypot(p.x - x, p.y - y);
        if (!best || d < best.d)
            best = {d, p};
    }
    return best.p;
}

/** The rectangle a cursor image covers, from the pointer and its hotspot. */
export function spriteRect(x, y, hotX, hotY, width, height) {
    return {x: x - hotX, y: y - hotY, width, height};
}

/**
 * How far the pointer is from the place where its image would start to hang
 * over the Edge: 0 when it already would, growing with distance. The image is
 * anchored at its hotspot, so this is the gap between the two rectangles.
 */
export function overhangDistance(edge, sprite) {
    const dx = Math.max(edge.x - right(sprite), sprite.x - right(edge), 0);
    const dy = Math.max(edge.y - bottom(sprite), sprite.y - bottom(edge), 0);
    return Math.hypot(dx, dy);
}

/**
 * The part of the cursor image that stays on the pointer's own screen, as a
 * clip relative to the image's top left corner. Null when nothing of it does.
 */
export function spriteClip(sprite, monitor) {
    const x1 = Math.max(sprite.x, monitor.x), x2 = Math.min(right(sprite), right(monitor));
    const y1 = Math.max(sprite.y, monitor.y), y2 = Math.min(bottom(sprite), bottom(monitor));
    if (x2 <= x1 || y2 <= y1)
        return null;
    return {x: x1 - sprite.x, y: y1 - sprite.y, width: x2 - x1, height: y2 - y1};
}
