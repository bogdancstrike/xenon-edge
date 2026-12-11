// SPDX-License-Identifier: GPL-3.0-or-later
// Touch rotation for a turned Edge: every transform keeps the unit square,
// quarter turns move the native corners where Mutter puts them, and the
// mirrored ones are their own inverse.
#include "check.h"
#include "core/TouchRotate.h"

#include <cmath>
#include <initializer_list>
#include <utility>

using namespace xen::touchrot;

namespace {
bool near(double a, double b) { return std::fabs(a - b) < 1e-9; }
std::pair<double, double> at(int t, double x, double y) { toScreen(t, x, y); return { x, y }; }
}

int main()
{
    // Normal and out-of-range transforms leave the point alone.
    for (int t : { 0, -1, 8 }) {
        const auto [x, y] = at(t, 0.25, 0.75);
        CHECK(near(x, 0.25) && near(y, 0.75));
    }
    // Native top-left (0,0) under Mutter's table.
    { const auto [x, y] = at(1, 0, 0); CHECK(near(x, 1) && near(y, 0)); }   // 90: to top-right
    { const auto [x, y] = at(2, 0, 0); CHECK(near(x, 1) && near(y, 1)); }   // 180: bottom-right
    { const auto [x, y] = at(3, 0, 0); CHECK(near(x, 0) && near(y, 1)); }   // 270: bottom-left
    // Moving along the native long edge moves down the screen at 90 degrees.
    { const auto [x, y] = at(1, 0.8, 0.1); CHECK(near(x, 0.9) && near(y, 0.8)); }
    // 90 then 270 is the identity; 180 twice too.
    for (const auto& [t1, t2] : { std::pair{ 1, 3 }, std::pair{ 3, 1 }, std::pair{ 2, 2 } }) {
        double x = 0.3, y = 0.6;
        toScreen(t1, x, y); toScreen(t2, x, y);
        CHECK(near(x, 0.3) && near(y, 0.6));
    }
    // Every transform maps the unit square onto itself (the centre stays).
    for (int t = 0; t < 8; ++t) {
        const auto [cx, cy] = at(t, 0.5, 0.5);
        CHECK(near(cx, 0.5) && near(cy, 0.5));
        for (const auto& [x0, y0] : { std::pair{ 0.0, 0.0 }, std::pair{ 1.0, 0.0 }, std::pair{ 0.0, 1.0 }, std::pair{ 1.0, 1.0 } }) {
            const auto [x, y] = at(t, x0, y0);
            CHECK(x > -1e-9 && x < 1 + 1e-9 && y > -1e-9 && y < 1 + 1e-9);
        }
    }
    // A mirrored transform applied twice gives the point back (it is a reflection).
    for (int t : { 4, 6 }) {
        double x = 0.2, y = 0.7;
        toScreen(t, x, y); toScreen(t, x, y);
        CHECK(near(x, 0.2) && near(y, 0.7));
    }
    CHECK(!isPortrait(0) && isPortrait(1) && !isPortrait(2) && isPortrait(3) && isPortrait(5));
    return xen::test::report("touchrotate");
}
