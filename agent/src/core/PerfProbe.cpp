// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/PerfProbe.h"

#include "core/Spawn.h"

#include <QTimer>

#include <cstdio>
#include <sys/resource.h>
#include <unistd.h>

namespace xen {

PerfProbe::PerfProbe(QObject* parent)
    : QObject(parent)
    , m_timer(new QTimer(this))
{
    m_timer->setTimerType(Qt::PreciseTimer);
    m_timer->setSingleShot(true);
    connect(m_timer, &QTimer::timeout, this, &PerfProbe::tick);
}

void PerfProbe::start()
{
    m_clock.start();
    reset();
    schedule(kIdleIntervalMs);
}

void PerfProbe::arm()
{
    m_armedUntilMs = m_clock.elapsed() + kArmedForMs;
    if (m_interval != kArmedIntervalMs) {
        m_timer->stop();
        schedule(kArmedIntervalMs);
    }
}

void PerfProbe::reset()
{
    m_hist.reset();
    m_window.start();
    m_cpuAtWindowMs = cpuMs();
}

void PerfProbe::schedule(int intervalMs)
{
    m_interval = intervalMs;
    m_dueNs = m_clock.nsecsElapsed() + qint64(intervalMs) * 1000000;
    m_timer->start(intervalMs);
}

void PerfProbe::tick()
{
    const qint64 lateNs = m_clock.nsecsElapsed() - m_dueNs;
    m_hist.record(lateNs > 0 ? lateNs / 1000 : 0);
    const bool armed = m_clock.elapsed() < m_armedUntilMs;
    schedule(armed ? kArmedIntervalMs : kIdleIntervalMs);
}

qint64 PerfProbe::rssKb()
{
    std::FILE* f = std::fopen("/proc/self/statm", "re");
    if (!f)
        return -1;
    long size = 0, resident = 0;
    const int n = std::fscanf(f, "%ld %ld", &size, &resident);
    std::fclose(f);
    if (n != 2)
        return -1;
    return qint64(resident) * (sysconf(_SC_PAGESIZE) / 1024);
}

qint64 PerfProbe::cpuMs()
{
    rusage ru{};
    if (getrusage(RUSAGE_SELF, &ru) != 0)
        return 0;
    auto ms = [](const timeval& tv) { return qint64(tv.tv_sec) * 1000 + tv.tv_usec / 1000; };
    return ms(ru.ru_utime) + ms(ru.ru_stime);
}

QJsonObject PerfProbe::snapshot() const
{
    const double wallMs = double(m_window.elapsed());
    const double cpu = wallMs > 0 ? 100.0 * double(cpuMs() - m_cpuAtWindowMs) / wallMs : 0;
    auto ms = [](int64_t us) { return double(us) / 1000.0; };
    return QJsonObject{
        { QStringLiteral("lagP50"), ms(m_hist.percentile(50)) },
        { QStringLiteral("lagP99"), ms(m_hist.percentile(99)) },
        { QStringLiteral("lagMax"), ms(m_hist.max()) },
        { QStringLiteral("lagSamples"), double(m_hist.count()) },
        { QStringLiteral("rssKb"), double(rssKb()) },
        { QStringLiteral("cpuPct"), cpu },
        { QStringLiteral("spawns"), double(spawn::count()) },
        { QStringLiteral("intervalMs"), m_interval },
        { QStringLiteral("windowSec"), wallMs / 1000.0 },
    };
}

} // namespace xen
