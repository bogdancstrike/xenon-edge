// SPDX-License-Identifier: GPL-3.0-or-later
// Time-of-day backlight schedule: holds, ramps, wrap-around, pause length.
#include "check.h"
#include "core/BrightnessSchedule.h"

using namespace xen::brightness;

int main()
{
    // Default: 07:00 80, 18:00 60, 21:00 35, 23:00 15, 30 min ramps.
    const Schedule d = defaultSchedule();
    CHECK(percentAt(d, 12 * 60) == 80);            // midday holds the 07:00 value
    CHECK(percentAt(d, 17 * 60 + 30) == 80);       // ramp into 18:00 starts at 17:30
    CHECK(percentAt(d, 17 * 60 + 45) == 70);       // halfway down the ramp
    CHECK(percentAt(d, 18 * 60) == 60);            // at the point itself
    CHECK(percentAt(d, 22 * 60) == 35);
    CHECK(percentAt(d, 23 * 60 + 30) == 15);
    CHECK(percentAt(d, 3 * 60) == 15);             // after midnight still the 23:00 value
    CHECK(percentAt(d, 6 * 60 + 45) == 48);        // wrap-around ramp 15 -> 80: 15 + 0.5*65 = 47.5 -> 48
    CHECK(percentAt(d, 7 * 60) == 80);

    // Empty and single-point schedules.
    CHECK(percentAt(Schedule{}, 600) == -1);
    CHECK(minutesUntilNextPoint(Schedule{}, 600) == 0);
    CHECK(percentAt(Schedule{ { { 600, 42 } }, 30 }, 0) == 42);

    // Unsorted input, duplicates (last wins), clamping.
    Schedule u{ { { 20 * 60, 10 }, { 8 * 60, 150 }, { 20 * 60, 30 } }, 0 };
    CHECK(percentAt(u, 9 * 60) == 100);
    CHECK(percentAt(u, 21 * 60) == 30);
    CHECK(normalise(u).points.size() == 2);

    // Ramp longer than the gap is clamped to the gap: 10:00 0 -> 10:20 100.
    Schedule g{ { { 600, 0 }, { 620, 100 } }, 120 };
    CHECK(percentAt(g, 600) == 0);
    CHECK(percentAt(g, 610) == 50);
    CHECK(percentAt(g, 620) == 100);

    // Pause length: until the next point, wrapping; exactly on a point means a full day.
    CHECK(minutesUntilNextPoint(d, 12 * 60) == 6 * 60);
    CHECK(minutesUntilNextPoint(d, 23 * 60 + 30) == 7 * 60 + 30);
    CHECK(minutesUntilNextPoint(Schedule{ { { 600, 1 } }, 0 }, 600) == 1440);

    CHECK(parseHhMm("07:30") == 450);
    CHECK(parseHhMm("23:59") == 1439);
    CHECK(parseHhMm("24:00") == -1);
    CHECK(parseHhMm("7:5x") == -1);
    CHECK(parseHhMm("") == -1);

    return xen::test::report("brightness-schedule");
}
