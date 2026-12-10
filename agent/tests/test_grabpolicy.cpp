// SPDX-License-Identifier: GPL-3.0-or-later
// Grab transitions: immediate grab with foreign contacts, deferred ungrab,
// timeout, cancel of a pending ungrab, device reset and restore.
#include "check.h"
#include "input/GrabPolicy.h"

using namespace xen::input;
using A = GrabPolicy::Action;

int main()
{
    GrabPolicy g(2000);
    CHECK(!g.grabbed());
    CHECK(g.request(false, {}, 0) == A::None);

    // Grab while finger 5 is down: immediate, 5 is foreign.
    CHECK(g.request(true, { 5 }, 100) == A::Grab);
    CHECK(g.grabbed() && g.isForeign(5) && !g.isForeign(6));
    CHECK(g.request(true, {}, 110) == A::None);   // already grabbed
    CHECK(g.onContactEnd(5, 0, 200) == A::None);  // lifting does nothing while wanted
    CHECK(!g.isForeign(5));

    // Ungrab with nothing down: immediate.
    CHECK(g.request(false, {}, 300) == A::Ungrab);
    CHECK(!g.grabbed());

    // Ungrab while a finger is down: deferred until it lifts.
    CHECK(g.request(true, {}, 400) == A::Grab);
    CHECK(g.request(false, { 9 }, 500) == A::None);
    CHECK(g.grabbed() && g.ungrabPending());
    CHECK(g.onTick(1000) == A::None);
    CHECK(g.onContactEnd(9, 0, 1200) == A::Ungrab);
    CHECK(!g.grabbed() && !g.ungrabPending());

    // ...or until the 2 s timeout, for a palm that never lifts.
    CHECK(g.request(true, {}, 2000) == A::Grab);
    CHECK(g.request(false, { 11 }, 3000) == A::None);
    CHECK(g.onTick(4999) == A::None);
    CHECK(g.onTick(5000) == A::Ungrab);

    // Wanting the grab again cancels a pending ungrab.
    CHECK(g.request(true, {}, 6000) == A::Grab);
    CHECK(g.request(false, { 12 }, 6100) == A::None);
    CHECK(g.request(true, { 12 }, 6200) == A::None);
    CHECK(!g.ungrabPending() && g.grabbed());
    CHECK(g.onTick(9000) == A::None);

    // Replug: the new fd is not grabbed; restore grabs it again because it is wanted.
    g.deviceReset();
    CHECK(!g.grabbed());
    CHECK(g.restore({}, 10000) == A::Grab);
    CHECK(g.grabbed());
    g.request(false, {}, 11000);
    g.deviceReset();
    CHECK(g.restore({}, 12000) == A::None);

    return xen::test::report("grabpolicy");
}
