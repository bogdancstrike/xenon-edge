// edgeline: the cheaper /proc and /sys figures behind the extra widgets.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Per-core load, load average, swap, mounted filesystems, battery, interface
// totals and addresses, and (only while a page shows them) the busiest
// processes. Everything is a file read on the agent's thread; the process
// scan is the one walk over /proc, so it runs only when asked for and at most
// every other second.
#pragma once

#include <QHash>
#include <QJsonObject>
#include <QString>
#include <QVector>

namespace xen {

namespace extras {

struct CpuTimes { unsigned long long idle = 0, total = 0; };

// "cpuN ..." lines of /proc/stat, in order (the aggregate "cpu" line skipped).
QVector<CpuTimes> parseCoreTimes(const QByteArray& procStat);
// Busy percent per core between two readings; -1 where there is no delta.
QVector<double> corePercents(const QVector<CpuTimes>& prev, const QVector<CpuTimes>& now);

struct LoadAvg { double one = -1, five = -1, fifteen = -1; int running = -1, total = -1; };
LoadAvg parseLoadAvg(const QByteArray& text);

struct Swap { double usedGiB = 0, totalGiB = 0; };
Swap parseSwap(const QByteArray& meminfo);

struct MountEntry { QString device, mount, fs; };
// Real filesystems only: no pseudo, snap squashfs, overlay or bind duplicates.
QVector<MountEntry> parseMounts(const QByteArray& procMounts);

struct ProcSample { int pid = 0; QString name; unsigned long long ticks = 0; double rssMiB = 0; };
// One /proc/<pid>/stat line: comm may hold spaces and parentheses.
bool parseProcStat(const QByteArray& line, ProcSample* out);

} // namespace extras

class SystemExtras {
public:
    // Fills out with the extra fields. netInterface/netRx/netTx come from the
    // network reader so both agree on which interface is meant.
    void poll(QJsonObject& out, const QString& netInterface, quint64 rxBytes, quint64 txBytes);
    void setProcessesWanted(bool on) { m_procsWanted = on; }
    bool processesWanted() const { return m_procsWanted; }

private:
    void readMounts(QJsonObject& out);
    void readBattery(QJsonObject& out);
    void readProcesses(QJsonObject& out);

    QVector<extras::CpuTimes> m_prevCores;
    int m_tick = 0;
    QJsonObject m_mountsCache;
    QJsonObject m_procsCache;
    bool m_procsWanted = false;
    QHash<int, unsigned long long> m_prevProcTicks;
    unsigned long long m_prevProcTotal = 0;
};

} // namespace xen
