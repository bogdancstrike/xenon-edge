// edgeline: event-loop lag, memory, CPU and spawn figures for agent.perf.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Lag is how late a precise timer fires compared with when it was due: if the
// loop was busy (a blocking call, a slow handler), the timer fires late by
// exactly that much. At rest the probe ticks once a second, which keeps idle
// wakeups inside the budget (PERFORMANCE-BUDGETS.md: <= 10/s for everything).
// While someone is measuring (any agent.perf call arms it for a while), it
// ticks every 10 ms, which is the resolution the spec asks for (task 1.2).
#pragma once

#include "core/LagHistogram.h"

#include <QElapsedTimer>
#include <QJsonObject>
#include <QObject>

class QTimer;

namespace xen {

class PerfProbe : public QObject {
    Q_OBJECT
public:
    static constexpr int kIdleIntervalMs = 1000;
    static constexpr int kArmedIntervalMs = 10;
    static constexpr int kArmedForMs = 5 * 60 * 1000;

    explicit PerfProbe(QObject* parent = nullptr);

    void start();
    // Fine-grained sampling for the next kArmedForMs.
    void arm();
    // Starts a fresh measurement window (histogram and CPU baseline).
    void reset();

    // {lagP50, lagP99, lagMax (ms), lagSamples, rssKb, cpuPct, spawns,
    //  intervalMs, windowSec}
    [[nodiscard]] QJsonObject snapshot() const;

    // Resident set size of this process, from /proc/self/statm.
    static qint64 rssKb();
    // User plus system CPU time of this process, in milliseconds.
    static qint64 cpuMs();

private:
    void tick();
    void schedule(int intervalMs);

    QTimer* m_timer = nullptr;
    QElapsedTimer m_clock;
    QElapsedTimer m_window;
    qint64 m_dueNs = 0;
    qint64 m_armedUntilMs = 0;
    qint64 m_cpuAtWindowMs = 0;
    int m_interval = kIdleIntervalMs;
    LagHistogram m_hist;
};

} // namespace xen
