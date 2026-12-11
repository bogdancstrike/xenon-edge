// edgeline: panel-native touch coordinates to the rotated screen's coordinates.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The digitizer always reports in the panel's native landscape frame. When the
// Edge is rotated in Settings › Displays, Mutter turns the picture by its
// monitor transform; contacts the agent owns must turn with it, or a tap at
// the top of a portrait panel lands at its side. The table is the one Mutter
// uses for a touchscreen mapped to a rotated output, so Desktop mode (Mutter)
// and Theme mode (the agent) agree.
#pragma once

namespace xen::touchrot {

// transform: Mutter's (and wl_output's) 0..7; 1..3 are quarter turns, 4..7
// the same mirrored. nx, ny in [0,1] of the native panel; rewritten in place.
inline void toScreen(int transform, double& nx, double& ny)
{
    static const double kM[8][6] = {
        { 1, 0, 0, 0, 1, 0 },    // normal
        { 0, -1, 1, 1, 0, 0 },   // 90
        { -1, 0, 1, 0, -1, 1 },  // 180
        { 0, 1, 0, -1, 0, 1 },   // 270
        { -1, 0, 1, 0, 1, 0 },   // flipped
        { 0, 1, 0, 1, 0, 0 },    // flipped 90
        { 1, 0, 0, 0, -1, 1 },   // flipped 180
        { 0, -1, 1, -1, 0, 1 },  // flipped 270
    };
    if (transform < 1 || transform > 7)
        return;
    const double* m = kM[transform];
    const double x = m[0] * nx + m[1] * ny + m[2];
    const double y = m[3] * nx + m[4] * ny + m[5];
    nx = x;
    ny = y;
}

// A quarter turn (either way, mirrored or not) makes the panel portrait.
inline bool isPortrait(int transform) { return transform % 2 == 1; }

} // namespace xen::touchrot
