// edgeline: energy used by the parts of the machine that report power, per day.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The agent already samples CPU package power and each graphics card's power
// for the sensor tiles. This adds those samples up into watt-hours per
// calendar day, and keeps beside them how long each reading existed. So a
// figure can always say what it covers: "1.2 kWh over 18 h of the day,
// graphics card only" is honest; a bare "1.2 kWh today" is not.
//
// Nothing here estimates. A part with no reading adds nothing and gets no
// covered time; a gap in the samples (the agent was not sampling, the machine
// slept) is left out rather than filled in.
//
// Pure: time comes in with each sample, so the sums can be tested exactly.
#pragma once

#include <QDate>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonObject>
#include <QMap>

namespace xen {

struct EnergyDay {
    double cpuWh = 0;       // CPU package, from the kernel's energy counter
    double gpuWh = 0;       // every graphics card that reports power, added up
    qint64 coveredMs = 0;   // time the agent was sampling at all
    qint64 cpuMs = 0;       // of that, time a CPU reading existed
    qint64 gpuMs = 0;       // of that, time a graphics card reading existed
};

class EnergyLedger {
public:
    // A sample stands for the time since the one before it. Past this gap the
    // time in between is not counted: nobody was looking.
    static constexpr qint64 kMaxGapMs = 15000;
    // A reading above this is a counter wrapping or a driver fault, not power.
    static constexpr double kMaxWatts = 5000;
    static constexpr int kKeepDays = 400;

    // One sample at local time `at`. A negative value means "no reading".
    void add(const QDateTime& at, double cpuW, double gpuW);

    [[nodiscard]] EnergyDay day(const QDate& d) const { return m_days.value(d); }
    // The last `days` days up to and including `today`, oldest first; a day
    // with nothing recorded is present with zeros.
    [[nodiscard]] QJsonArray daysJson(const QDate& today, int days) const;
    // The first day anything was recorded; invalid when empty.
    [[nodiscard]] QDate firstDay() const { return m_days.isEmpty() ? QDate() : m_days.firstKey(); }

    void prune(const QDate& today, int keepDays = kKeepDays);
    [[nodiscard]] QJsonObject toJson() const;
    void fromJson(const QJsonObject& o);

    static QJsonObject dayJson(const QDate& d, const EnergyDay& e);

private:
    void addSpan(const QDateTime& from, const QDateTime& to, double cpuW, double gpuW);

    QMap<QDate, EnergyDay> m_days;
    QDateTime m_last;
};

} // namespace xen
