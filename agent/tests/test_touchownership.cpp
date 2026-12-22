// SPDX-License-Identifier: GPL-3.0-or-later
// Who owns the panel's touch, and which contacts are ignored.
#include "check.h"
#include "core/TouchOwnership.h"

#include <cstring>

using namespace xen;
using P = TouchOwnership::Phase;

int main()
{
    TouchOwnership t;
    CHECK(!t.theme() && std::strcmp(t.mode(), "desktop") == 0);
    CHECK(!t.request(false, 7));   // already so

    // AC-8.8.2: the client that owns touch disconnects.
    CHECK(t.request(true, 7));
    CHECK(t.theme() && std::strcmp(t.mode(), "theme") == 0);
    CHECK(!t.clientGone(8) && t.theme());   // somebody else leaving changes nothing
    CHECK(t.clientGone(7) && !t.theme());
    CHECK(!t.clientGone(7));                // only once

    // The interface restarted: the new one asks before the old one is gone.
    CHECK(t.request(true, 1));
    CHECK(!t.request(true, 2));
    CHECK(!t.clientGone(1) && t.theme());
    CHECK(t.clientGone(2) && !t.theme());

    // Back to the desktop by hand: nobody owns it.
    t.request(true, 3);
    CHECK(t.request(false, 3));
    CHECK(!t.clientGone(3) && !t.clientGone(0));

    // A palm that starts in the lock zone is ignored until it lifts, wherever
    // it slides; a finger that slides in is not.
    CHECK(t.ignores(5, P::Begin, true, true));
    CHECK(t.ignores(5, P::Update, false, true));
    CHECK(!t.ignores(6, P::Begin, false, true) && !t.ignores(6, P::Update, true, true));
    CHECK(t.ignores(5, P::End, false, true));
    CHECK(!t.ignores(5, P::Begin, false, true));   // the number is used again
    // The desktop's touch is never dropped.
    CHECK(!t.ignores(9, P::Begin, true, false));
    // Going back to the desktop forgets a palm still down.
    t.request(true, 4);
    t.ignores(5, P::Begin, true, true);
    t.request(false, 0);
    CHECK(!t.ignores(5, P::Update, true, false));
    return xen::test::report("touchownership");
}
