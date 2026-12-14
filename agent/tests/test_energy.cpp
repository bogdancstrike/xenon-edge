// SPDX-License-Identifier: GPL-3.0-or-later
// The energy ledger: watt-hours per day from power samples, with what each
// figure covers. Every case uses exact times, so the sums are exact.
#include "check.h"
#include "core/EnergyLedger.h"

#include <QJsonDocument>
#include <cmath>

using xen::EnergyDay;
using xen::EnergyLedger;

static bool near(double got, double want) { return std::fabs(got - want) < 1e-9; }
static QDateTime at(int day, int h, int m, int s, int ms = 0)
{
    return QDateTime(QDate(2026, 1, day), QTime(h, m, s, ms));
}

int main()
{
    const QDate d14(2026, 1, 14), d15(2026, 1, 15);

    // One sample alone adds nothing: it only starts the clock.
    {
        EnergyLedger l;
        l.add(at(14, 10, 0, 0), 100, 200);
        CHECK(l.day(d14).coveredMs == 0);
        CHECK(!l.firstDay().isValid());
    }

    // An hour at 100 W and 200 W, a sample a second: 100 Wh and 200 Wh.
    {
        EnergyLedger l;
        for (int s = 0; s <= 3600; ++s)
            l.add(at(14, 10, 0, 0).addSecs(s), 100, 200);
        const EnergyDay e = l.day(d14);
        CHECK(near(e.cpuWh, 100));
        CHECK(near(e.gpuWh, 200));
        CHECK(e.coveredMs == 3600000);
        CHECK(e.cpuMs == 3600000 && e.gpuMs == 3600000);
        CHECK(l.firstDay() == d14);
    }

    // No CPU reading (this desk: the counter is root-only): the CPU adds
    // nothing and gets no covered time; the graphics card still counts.
    {
        EnergyLedger l;
        for (int s = 0; s <= 60; ++s)
            l.add(at(14, 10, 0, 0).addSecs(s), -1, 60);
        const EnergyDay e = l.day(d14);
        CHECK(near(e.cpuWh, 0) && e.cpuMs == 0);
        CHECK(near(e.gpuWh, 1));
        CHECK(e.gpuMs == 60000 && e.coveredMs == 60000);
    }

    // A gap is left out, not filled in: two minutes on, an hour away, two on.
    {
        EnergyLedger l;
        for (int s = 0; s <= 120; s += 5)
            l.add(at(14, 10, 0, 0).addSecs(s), 90, -1);
        for (int s = 0; s <= 120; s += 5)
            l.add(at(14, 11, 30, 0).addSecs(s), 90, -1);
        const EnergyDay e = l.day(d14);
        CHECK(e.coveredMs == 240000);
        CHECK(near(e.cpuWh, 90.0 * 240 / 3600));
        // Exactly the longest gap still counts; one millisecond more does not.
        EnergyLedger edge;
        edge.add(at(14, 12, 0, 0), 36, -1);
        edge.add(at(14, 12, 0, 15), 36, -1);
        CHECK(edge.day(d14).coveredMs == EnergyLedger::kMaxGapMs);
        edge.add(at(14, 12, 0, 30, 1), 36, -1);
        CHECK(edge.day(d14).coveredMs == EnergyLedger::kMaxGapMs);
    }

    // A span over midnight is shared between the two days.
    {
        EnergyLedger l;
        l.add(at(14, 23, 59, 56), 360, 720);
        l.add(at(15, 0, 0, 6), 360, 720);
        CHECK(l.day(d14).coveredMs == 4000);
        CHECK(l.day(d15).coveredMs == 6000);
        CHECK(near(l.day(d14).cpuWh, 360.0 * 4 / 3600));
        CHECK(near(l.day(d15).gpuWh, 720.0 * 6 / 3600));
    }

    // A clock that goes back adds nothing and does not go negative; a reading
    // that cannot be power (a wrapped counter) is treated as no reading.
    {
        EnergyLedger l;
        l.add(at(14, 10, 0, 10), 50, 50);
        l.add(at(14, 10, 0, 5), 50, 50);
        CHECK(l.day(d14).coveredMs == 0);
        l.add(at(14, 10, 0, 6), 1e9, 50);
        const EnergyDay e = l.day(d14);
        CHECK(e.coveredMs == 1000 && e.cpuMs == 0 && e.gpuMs == 1000);
        CHECK(near(e.cpuWh, 0));
        l.add(QDateTime(), 50, 50);
        CHECK(l.day(d14).coveredMs == 1000);
    }

    // What a client gets: every day asked for, oldest first, zeros where
    // nothing was recorded, seconds rather than milliseconds.
    {
        EnergyLedger l;
        l.add(at(14, 8, 0, 0), 10, 20);
        l.add(at(14, 8, 0, 10), 10, 20);
        const QJsonArray days = l.daysJson(d15, 3);
        CHECK(days.size() == 3);
        CHECK(days.at(0).toObject().value("date").toString() == "2026-01-13");
        CHECK(days.at(0).toObject().value("coveredSec").toDouble() == 0);
        CHECK(days.at(1).toObject().value("date").toString() == "2026-01-14");
        CHECK(days.at(1).toObject().value("coveredSec").toDouble() == 10);
        CHECK(near(days.at(1).toObject().value("gpuWh").toDouble(), 20.0 * 10 / 3600));
        CHECK(days.at(2).toObject().value("date").toString() == "2026-01-15");
        CHECK(l.daysJson(d15, 0).size() == 1);
    }

    // Saved and read back the same; old days are dropped; a damaged file
    // loses only what cannot be true.
    {
        EnergyLedger l;
        for (int s = 0; s <= 600; s += 10)
            l.add(at(14, 9, 0, 0).addSecs(s), 75, 125);
        const QByteArray text = QJsonDocument(l.toJson()).toJson(QJsonDocument::Compact);
        EnergyLedger back;
        back.fromJson(QJsonDocument::fromJson(text).object());
        CHECK(near(back.day(d14).cpuWh, l.day(d14).cpuWh));
        CHECK(near(back.day(d14).gpuWh, l.day(d14).gpuWh));
        CHECK(back.day(d14).coveredMs == 600000);
        // After a load the clock starts again: the first sample adds nothing.
        back.add(at(14, 9, 10, 5), 75, 125);
        CHECK(back.day(d14).coveredMs == 600000);

        back.prune(d14.addDays(400), 400);
        CHECK(!back.firstDay().isValid());
        l.prune(d14.addDays(399), 400);
        CHECK(l.firstDay() == d14);

        EnergyLedger bad;
        bad.fromJson(QJsonDocument::fromJson(
            R"({"version":1,"days":{"2026-01-14":{"cpuWh":-5,"gpuWh":12,"coveredMs":1000,"cpuMs":99999999,"gpuMs":500},
                "not-a-date":{"cpuWh":1},"2026-01-15":7}})").object());
        CHECK(near(bad.day(d14).cpuWh, 0));
        CHECK(near(bad.day(d14).gpuWh, 12));
        CHECK(bad.day(d14).cpuMs == 1000 && bad.day(d14).gpuMs == 500);
        CHECK(bad.day(d15).coveredMs == 0);
        CHECK(bad.toJson().value("days").toObject().size() == 1);
    }

    return xen::test::report("energy");
}
