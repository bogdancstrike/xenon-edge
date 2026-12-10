// SPDX-License-Identifier: GPL-3.0-or-later
// Per-connection stream subscriptions (B8, AC-0.4, task 3.3).
#include "check.h"
#include "core/Subscriptions.h"

using xen::Subscriptions;

int main()
{
    Subscriptions s;
    const std::string sensors = "sensors";
    CHECK(!s.active(sensors));
    CHECK(s.interval(sensors, 250, 10000, 1000) == 1000);

    // The stage subscribes at 1 s; a CLI at 500 ms. Fastest wins.
    s.subscribe(sensors, 1, 1000);
    s.subscribe(sensors, 2, 500);
    CHECK(s.subscribers(sensors) == 2);
    CHECK(s.interval(sensors, 250, 10000, 1000) == 500);

    // AC-0.4: the CLI turning its stream off leaves the stage's running.
    CHECK(s.unsubscribe(sensors, 2));
    CHECK(s.active(sensors));
    CHECK(s.isSubscribed(sensors, 1));
    CHECK(!s.isSubscribed(sensors, 2));
    CHECK(s.interval(sensors, 250, 10000, 1000) == 1000);
    // Unsubscribing twice is harmless.
    CHECK(!s.unsubscribe(sensors, 2));

    // Clamping both ways.
    s.subscribe(sensors, 3, 10);
    CHECK(s.interval(sensors, 250, 10000, 1000) == 250);
    s.unsubscribe(sensors, 3);
    s.subscribe(sensors, 1, 60000);
    CHECK(s.interval(sensors, 250, 10000, 1000) == 10000);
    // No preference falls back to the default.
    s.subscribe(sensors, 1, 0);
    CHECK(s.interval(sensors, 250, 10000, 1000) == 1000);

    // A disconnect releases everything that client held.
    s.subscribe("touch", 1);
    s.subscribe("touch", 4);
    const auto affected = s.dropClient(1);
    CHECK(affected.count("sensors") == 1);
    CHECK(affected.count("touch") == 1);
    CHECK(!s.active(sensors));
    CHECK(s.active("touch"));
    CHECK(s.dropClient(1).empty());

    return xen::test::report("subscriptions");
}
