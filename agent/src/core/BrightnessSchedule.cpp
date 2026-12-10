// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/BrightnessSchedule.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace xen::brightness {

namespace {
constexpr int kDay = 24 * 60;
int wrap(int m) { return ((m % kDay) + kDay) % kDay; }
} // namespace

Schedule normalise(Schedule s)
{
    for (Point& p : s.points) {
        p.minute = wrap(p.minute);
        p.percent = std::clamp(p.percent, 0, 100);
    }
    // Stable sort keeps input order among equal minutes, so "last wins" holds.
    std::stable_sort(s.points.begin(), s.points.end(),
                     [](const Point& a, const Point& b) { return a.minute < b.minute; });
    std::vector<Point> out;
    for (const Point& p : s.points) {
        if (!out.empty() && out.back().minute == p.minute)
            out.back() = p;
        else
            out.push_back(p);
    }
    s.points = std::move(out);
    s.rampMin = std::clamp(s.rampMin, 0, 240);
    return s;
}

int percentAt(const Schedule& in, int minute)
{
    const Schedule s = normalise(in);
    const auto& pts = s.points;
    if (pts.empty())
        return -1;
    if (pts.size() == 1)
        return pts.front().percent;
    minute = wrap(minute);
    // The point in force: the last one at or before `minute`, wrapping to the
    // last point of the day before the first.
    std::size_t cur = pts.size() - 1;
    for (std::size_t i = 0; i < pts.size(); ++i)
        if (pts[i].minute <= minute)
            cur = i;
    const std::size_t nxt = (cur + 1) % pts.size();
    const int gap = wrap(pts[nxt].minute - pts[cur].minute);   // > 0, points are distinct
    const int ramp = std::min(s.rampMin, gap);
    const int sinceCur = wrap(minute - pts[cur].minute);
    const int rampStart = gap - ramp;
    if (ramp <= 0 || sinceCur < rampStart)
        return pts[cur].percent;
    const double f = double(sinceCur - rampStart) / double(ramp);
    return int(std::lround(pts[cur].percent + f * (pts[nxt].percent - pts[cur].percent)));
}

int minutesUntilNextPoint(const Schedule& in, int minute)
{
    const Schedule s = normalise(in);
    if (s.points.empty())
        return 0;
    minute = wrap(minute);
    int best = kDay;
    for (const Point& p : s.points) {
        int d = wrap(p.minute - minute);
        if (d == 0)
            d = kDay;
        best = std::min(best, d);
    }
    return best;
}

Schedule defaultSchedule()
{
    return normalise(Schedule{ { { 7 * 60, 80 }, { 18 * 60, 60 }, { 21 * 60, 35 }, { 23 * 60, 15 } }, 30 });
}

int parseHhMm(const char* text)
{
    if (!text)
        return -1;
    int h = -1, m = -1;
    char tail = 0;
    if (std::sscanf(text, "%d:%d%c", &h, &m, &tail) != 2)
        return -1;
    if (h < 0 || h > 23 || m < 0 || m > 59)
        return -1;
    return h * 60 + m;
}

} // namespace xen::brightness
