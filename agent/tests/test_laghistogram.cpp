// SPDX-License-Identifier: GPL-3.0-or-later
// Lag histogram percentiles against exact inputs (task 1.2).
#include "check.h"
#include "core/LagHistogram.h"

#include <cmath>
#include <cstdlib>

using xen::LagHistogram;

static bool near(int64_t got, int64_t want, double relTol)
{
    return std::llabs(got - want) <= int64_t(std::ceil(double(want) * relTol)) + 1;
}

int main()
{
    LagHistogram h;
    CHECK(h.count() == 0);
    CHECK(h.percentile(99) == 0);

    // Small values are exact.
    for (int i = 1; i <= 10; ++i)
        h.record(i);
    CHECK(h.count() == 10);
    CHECK(h.max() == 10);
    CHECK(h.percentile(50) == 5);
    CHECK(h.percentile(100) == 10);

    // 1..100000 us uniformly: percentiles within the bucket resolution (~3%).
    h.reset();
    CHECK(h.count() == 0);
    for (int i = 1; i <= 100000; ++i)
        h.record(i);
    CHECK(near(h.percentile(50), 50000, 0.04));
    CHECK(near(h.percentile(99), 99000, 0.04));
    CHECK(h.percentile(100) == 100000);
    // Never reports above the true maximum.
    CHECK(h.percentile(99.99) <= h.max());

    // One stall among many quick ticks shows in max and high percentiles only.
    h.reset();
    for (int i = 0; i < 999; ++i)
        h.record(200);
    h.record(3'000'000);   // a 3 s waitForFinished, the B2 failure
    CHECK(near(h.percentile(50), 200, 0.04));
    CHECK(near(h.percentile(99), 200, 0.04));
    CHECK(h.max() == 3'000'000);
    CHECK(h.percentile(100) == 3'000'000);

    // Negative and enormous inputs are clamped, not UB.
    h.reset();
    h.record(-5);
    h.record(int64_t(1) << 50);
    CHECK(h.count() == 2);
    CHECK(h.percentile(50) == 0);

    return xen::test::report("laghistogram");
}
