// edgeline: time-of-day backlight schedule (no light sensor).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A day is a ring of points "at HH:MM, backlight N %". Each value holds until
// the next point comes near, then ramps linearly into it over `rampMin`
// minutes, so the panel dims gradually through the evening instead of
// stepping. The ramp is clamped to the gap between two points. Pure logic,
// no Qt event loop: the agent's AutoBrightness ticks it.
#pragma once

#include <vector>

namespace xen::brightness {

struct Point {
    int minute = 0;   // 0..1439, minutes after local midnight
    int percent = 0;  // 0..100
};

struct Schedule {
    std::vector<Point> points;  // any order; normalised by normalise()
    int rampMin = 30;
};

// Sorted, de-duplicated by minute (last one wins), values clamped, ramp
// clamped to 0..240. Empty stays empty.
Schedule normalise(Schedule s);

// The backlight percentage at `minute` (0..1439). -1 when there are no points.
int percentAt(const Schedule& s, int minute);

// Minutes from `minute` until the next point is reached (1..1440); 0 when
// there are no points. A manual change pauses the schedule this long.
int minutesUntilNextPoint(const Schedule& s, int minute);

// The bundled default: bright day, dimmer evening, dim night.
Schedule defaultSchedule();

// "HH:MM" <-> minute. parse returns -1 on malformed input.
int parseHhMm(const char* text);

} // namespace xen::brightness
