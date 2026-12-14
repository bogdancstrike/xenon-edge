// edgeline: energy used by the parts of the machine that report power, per day.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/EnergyLedger.h"

#include <QTime>

namespace xen {

namespace {
const double kMsPerHour = 3600.0 * 1000.0;
bool usable(double w) { return w >= 0 && w <= EnergyLedger::kMaxWatts; }
}

void EnergyLedger::add(const QDateTime& at, double cpuW, double gpuW)
{
    if (!at.isValid())
        return;
    const QDateTime prev = m_last;
    m_last = at;
    // The first sample, a clock that went back, or a gap: nothing to add,
    // the next sample counts from here.
    if (!prev.isValid())
        return;
    const qint64 gap = prev.msecsTo(at);
    if (gap <= 0 || gap > kMaxGapMs)
        return;
    // A span over midnight belongs to both days.
    const QDateTime midnight(prev.date().addDays(1), QTime(0, 0));
    if (midnight < at) {
        addSpan(prev, midnight, cpuW, gpuW);
        addSpan(midnight, at, cpuW, gpuW);
    } else {
        addSpan(prev, at, cpuW, gpuW);
    }
}

void EnergyLedger::addSpan(const QDateTime& from, const QDateTime& to, double cpuW, double gpuW)
{
    const qint64 ms = from.msecsTo(to);
    if (ms <= 0)
        return;
    EnergyDay& d = m_days[from.date()];
    d.coveredMs += ms;
    if (usable(cpuW)) {
        d.cpuWh += cpuW * double(ms) / kMsPerHour;
        d.cpuMs += ms;
    }
    if (usable(gpuW)) {
        d.gpuWh += gpuW * double(ms) / kMsPerHour;
        d.gpuMs += ms;
    }
}

QJsonObject EnergyLedger::dayJson(const QDate& d, const EnergyDay& e)
{
    return QJsonObject{
        { QStringLiteral("date"), d.toString(Qt::ISODate) },
        { QStringLiteral("cpuWh"), e.cpuWh },
        { QStringLiteral("gpuWh"), e.gpuWh },
        { QStringLiteral("coveredSec"), double(e.coveredMs) / 1000.0 },
        { QStringLiteral("cpuSec"), double(e.cpuMs) / 1000.0 },
        { QStringLiteral("gpuSec"), double(e.gpuMs) / 1000.0 },
    };
}

QJsonArray EnergyLedger::daysJson(const QDate& today, int days) const
{
    QJsonArray out;
    for (int i = qMax(1, days) - 1; i >= 0; --i) {
        const QDate d = today.addDays(-i);
        out.append(dayJson(d, m_days.value(d)));
    }
    return out;
}

void EnergyLedger::prune(const QDate& today, int keepDays)
{
    const QDate oldest = today.addDays(-(qMax(1, keepDays) - 1));
    for (auto it = m_days.begin(); it != m_days.end();)
        it = it.key() < oldest ? m_days.erase(it) : std::next(it);
}

QJsonObject EnergyLedger::toJson() const
{
    QJsonObject days;
    for (auto it = m_days.constBegin(); it != m_days.constEnd(); ++it) {
        const EnergyDay& e = it.value();
        days.insert(it.key().toString(Qt::ISODate),
                    QJsonObject{ { QStringLiteral("cpuWh"), e.cpuWh },
                                 { QStringLiteral("gpuWh"), e.gpuWh },
                                 { QStringLiteral("coveredMs"), double(e.coveredMs) },
                                 { QStringLiteral("cpuMs"), double(e.cpuMs) },
                                 { QStringLiteral("gpuMs"), double(e.gpuMs) } });
    }
    return QJsonObject{ { QStringLiteral("version"), 1 }, { QStringLiteral("days"), days } };
}

void EnergyLedger::fromJson(const QJsonObject& o)
{
    m_days.clear();
    m_last = QDateTime();
    const QJsonObject days = o.value(QStringLiteral("days")).toObject();
    for (auto it = days.constBegin(); it != days.constEnd(); ++it) {
        const QDate d = QDate::fromString(it.key(), Qt::ISODate);
        const QJsonObject v = it.value().toObject();
        if (!d.isValid() || v.isEmpty())
            continue;
        // A file someone edited, or one cut short: a figure that cannot be
        // true is dropped, the rest of the day stays.
        const auto num = [&v](const char* k) {
            const double x = v.value(QLatin1String(k)).toDouble();
            return x >= 0 && x == x ? x : 0.0;
        };
        EnergyDay e;
        e.cpuWh = num("cpuWh");
        e.gpuWh = num("gpuWh");
        e.coveredMs = qint64(qMin(num("coveredMs"), 86400000.0 + 3600000.0));
        e.cpuMs = qMin(qint64(num("cpuMs")), e.coveredMs);
        e.gpuMs = qMin(qint64(num("gpuMs")), e.coveredMs);
        m_days.insert(d, e);
    }
}

} // namespace xen
