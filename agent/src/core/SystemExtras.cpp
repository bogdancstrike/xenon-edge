// edgeline: the cheaper /proc and /sys figures behind the extra widgets.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/SystemExtras.h"

#include <QDir>
#include <QFile>
#include <QHostAddress>
#include <QJsonArray>
#include <QNetworkInterface>
#include <QSet>

#include <algorithm>
#include <sys/statvfs.h>
#include <unistd.h>

namespace xen {

namespace extras {

static QByteArray readAll(const QString& path, qint64 max = 1 << 20)
{
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly))
        return {};
    return f.read(max);
}

QVector<CpuTimes> parseCoreTimes(const QByteArray& procStat)
{
    QVector<CpuTimes> out;
    for (const QByteArray& line : procStat.split('\n')) {
        if (!line.startsWith("cpu") || line.size() < 4 || !(line[3] >= '0' && line[3] <= '9'))
            continue;
        const QList<QByteArray> p = line.simplified().split(' ');
        if (p.size() < 8)
            continue;
        CpuTimes t;
        for (int i = 1; i < 8; ++i)
            t.total += p[i].toULongLong();
        t.idle = p[4].toULongLong() + p[5].toULongLong();
        out.append(t);
    }
    return out;
}

QVector<double> corePercents(const QVector<CpuTimes>& prev, const QVector<CpuTimes>& now)
{
    QVector<double> out(now.size(), -1);
    if (prev.size() != now.size())
        return out;
    for (int i = 0; i < now.size(); ++i) {
        const auto dt = now[i].total - prev[i].total;
        const auto di = now[i].idle - prev[i].idle;
        if (now[i].total > prev[i].total && di <= dt)
            out[i] = 100.0 * double(dt - di) / double(dt);
    }
    return out;
}

LoadAvg parseLoadAvg(const QByteArray& text)
{
    LoadAvg l;
    const QList<QByteArray> p = text.simplified().split(' ');
    if (p.size() < 4)
        return l;
    l.one = p[0].toDouble();
    l.five = p[1].toDouble();
    l.fifteen = p[2].toDouble();
    const QList<QByteArray> rt = p[3].split('/');
    if (rt.size() == 2) {
        l.running = rt[0].toInt();
        l.total = rt[1].toInt();
    }
    return l;
}

Swap parseSwap(const QByteArray& meminfo)
{
    unsigned long long total = 0, free = 0;
    for (const QByteArray& line : meminfo.split('\n')) {
        if (line.startsWith("SwapTotal:"))
            total = line.simplified().split(' ').value(1).toULongLong();
        else if (line.startsWith("SwapFree:"))
            free = line.simplified().split(' ').value(1).toULongLong();
    }
    Swap s;
    s.totalGiB = double(total) / 1048576.0;
    s.usedGiB = double(total - std::min(free, total)) / 1048576.0;
    return s;
}

QVector<MountEntry> parseMounts(const QByteArray& procMounts)
{
    static const QSet<QByteArray> real = { "ext4", "ext3", "ext2", "btrfs", "xfs", "f2fs", "vfat",
                                           "exfat", "ntfs", "ntfs3", "fuseblk", "zfs", "bcachefs" };
    QVector<MountEntry> out;
    QSet<QByteArray> devices;
    for (const QByteArray& line : procMounts.split('\n')) {
        const QList<QByteArray> p = line.split(' ');
        if (p.size() < 3 || !real.contains(p[2]))
            continue;
        if (p[1].startsWith("/snap/") || p[1].startsWith("/var/snap") || p[1].startsWith("/boot/efi"))
            continue;
        // A btrfs subvolume or bind mount shows the same device again.
        if (devices.contains(p[0]))
            continue;
        devices.insert(p[0]);
        // /proc/mounts escapes spaces as \040.
        QByteArray mnt = p[1];
        mnt.replace("\\040", " ");
        out.append({ QString::fromUtf8(p[0]), QString::fromUtf8(mnt), QString::fromUtf8(p[2]) });
    }
    return out;
}

bool parseProcStat(const QByteArray& line, ProcSample* out)
{
    const int open = line.indexOf('(');
    const int close = line.lastIndexOf(')');
    if (open < 1 || close < open)
        return false;
    out->pid = line.left(open).trimmed().toInt();
    out->name = QString::fromUtf8(line.mid(open + 1, close - open - 1));
    const QList<QByteArray> rest = line.mid(close + 2).split(' ');
    // fields after comm: state(0) ... utime(11) stime(12) ... rss(21)
    if (rest.size() < 22)
        return false;
    out->ticks = rest[11].toULongLong() + rest[12].toULongLong();
    static const long page = sysconf(_SC_PAGESIZE);
    out->rssMiB = double(rest[21].toLongLong()) * double(page) / (1024.0 * 1024.0);
    return true;
}

} // namespace extras

using namespace extras;

void SystemExtras::poll(QJsonObject& out, const QString& netInterface, quint64 rxBytes, quint64 txBytes)
{
    ++m_tick;
    const QByteArray stat = readAll(QStringLiteral("/proc/stat"));
    const QVector<CpuTimes> cores = parseCoreTimes(stat);
    QJsonArray pct;
    for (double v : corePercents(m_prevCores, cores))
        pct.append(v < 0 ? -1 : std::round(v * 10) / 10);
    m_prevCores = cores;
    out.insert(QStringLiteral("cpuCoresPct"), pct);

    const LoadAvg l = parseLoadAvg(readAll(QStringLiteral("/proc/loadavg")));
    out.insert(QStringLiteral("load1"), l.one);
    out.insert(QStringLiteral("load5"), l.five);
    out.insert(QStringLiteral("load15"), l.fifteen);
    out.insert(QStringLiteral("procsRunning"), l.running);
    out.insert(QStringLiteral("procsTotal"), l.total);

    const Swap s = parseSwap(readAll(QStringLiteral("/proc/meminfo")));
    out.insert(QStringLiteral("swapUsedGiB"), s.usedGiB);
    out.insert(QStringLiteral("swapTotalGiB"), s.totalGiB);

    out.insert(QStringLiteral("netRxTotalGiB"), netInterface.isEmpty() ? -1 : double(rxBytes) / (1024.0 * 1024.0 * 1024.0));
    out.insert(QStringLiteral("netTxTotalGiB"), netInterface.isEmpty() ? -1 : double(txBytes) / (1024.0 * 1024.0 * 1024.0));
    if (m_tick % 10 == 1 || !out.contains(QStringLiteral("netAddresses"))) {
        QJsonArray addrs;
        const QNetworkInterface ni = QNetworkInterface::interfaceFromName(netInterface);
        for (const QNetworkAddressEntry& e : ni.addressEntries()) {
            const QHostAddress a = e.ip();
            if (a.isLinkLocal())
                continue;
            addrs.append(a.toString());
        }
        out.insert(QStringLiteral("netAddresses"), addrs);
        out.insert(QStringLiteral("netMac"), ni.hardwareAddress());
    }

    if (m_tick % 10 == 1)
        readMounts(out);
    else
        for (auto it = m_mountsCache.constBegin(); it != m_mountsCache.constEnd(); ++it)
            out.insert(it.key(), it.value());

    if (m_tick % 15 == 1)
        readBattery(out);

    if (m_procsWanted && m_tick % 2 == 0)
        readProcesses(out);
    else if (m_procsWanted)
        for (auto it = m_procsCache.constBegin(); it != m_procsCache.constEnd(); ++it)
            out.insert(it.key(), it.value());
    else
        out.remove(QStringLiteral("topProcs"));
}

void SystemExtras::readMounts(QJsonObject& out)
{
    QJsonArray arr;
    for (const MountEntry& m : parseMounts(readAll(QStringLiteral("/proc/self/mounts")))) {
        struct statvfs v{};
        if (statvfs(m.mount.toLocal8Bit().constData(), &v) != 0 || v.f_blocks == 0)
            continue;
        const double total = double(v.f_blocks) * double(v.f_frsize);
        const double avail = double(v.f_bavail) * double(v.f_frsize);
        const double used = total - double(v.f_bfree) * double(v.f_frsize);
        arr.append(QJsonObject{
            { QStringLiteral("mount"), m.mount },
            { QStringLiteral("device"), m.device.section(QLatin1Char('/'), -1) },
            { QStringLiteral("fs"), m.fs },
            { QStringLiteral("totalGiB"), total / 1073741824.0 },
            { QStringLiteral("usedGiB"), used / 1073741824.0 },
            { QStringLiteral("freeGiB"), avail / 1073741824.0 },
            { QStringLiteral("usedPct"), (used + avail) > 0 ? 100.0 * used / (used + avail) : 0 },
        });
        if (arr.size() >= 12)
            break;
    }
    m_mountsCache = QJsonObject{ { QStringLiteral("mounts"), arr } };
    out.insert(QStringLiteral("mounts"), arr);
}

void SystemExtras::readBattery(QJsonObject& out)
{
    const QDir dir(QStringLiteral("/sys/class/power_supply"));
    for (const QString& n : dir.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        const QString base = dir.filePath(n);
        if (readAll(base + QStringLiteral("/type")).trimmed() != "Battery")
            continue;
        // A wireless mouse reports as a battery too; scope "Device" is that.
        if (readAll(base + QStringLiteral("/scope")).trimmed() == "Device")
            continue;
        out.insert(QStringLiteral("batteryPct"), readAll(base + QStringLiteral("/capacity")).trimmed().toInt());
        out.insert(QStringLiteral("batteryStatus"), QString::fromUtf8(readAll(base + QStringLiteral("/status")).trimmed()));
        return;
    }
    out.insert(QStringLiteral("batteryPct"), -1);
    out.insert(QStringLiteral("batteryStatus"), QString());
}

void SystemExtras::readProcesses(QJsonObject& out)
{
    unsigned long long totalNow = 0;
    for (const CpuTimes& t : m_prevCores)
        totalNow += t.total;
    QHash<int, unsigned long long> ticks;
    struct Row { QString name; double cpu; double mem; int pid; };
    QVector<Row> rows;
    const unsigned long long dTotal = totalNow > m_prevProcTotal ? totalNow - m_prevProcTotal : 0;
    const int ncores = std::max<int>(1, int(m_prevCores.size()));
    const QDir proc(QStringLiteral("/proc"));
    for (const QString& e : proc.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        if (!e.at(0).isDigit())
            continue;
        ProcSample p;
        if (!parseProcStat(readAll(QStringLiteral("/proc/") + e + QStringLiteral("/stat"), 4096), &p))
            continue;
        ticks.insert(p.pid, p.ticks);
        double cpu = 0;
        const auto prev = m_prevProcTicks.constFind(p.pid);
        if (prev != m_prevProcTicks.constEnd() && dTotal > 0 && p.ticks >= *prev)
            cpu = 100.0 * double(p.ticks - *prev) * ncores / double(dTotal);   // % of one core
        rows.append({ p.name, cpu, p.rssMiB, p.pid });
    }
    m_prevProcTicks = ticks;
    m_prevProcTotal = totalNow;
    std::sort(rows.begin(), rows.end(), [](const Row& a, const Row& b) {
        return a.cpu != b.cpu ? a.cpu > b.cpu : a.mem > b.mem;
    });
    QJsonArray arr;
    for (int i = 0; i < std::min<int>(8, int(rows.size())); ++i)
        arr.append(QJsonObject{ { QStringLiteral("name"), rows[i].name },
                                { QStringLiteral("pid"), rows[i].pid },
                                { QStringLiteral("cpuPct"), std::round(rows[i].cpu * 10) / 10 },
                                { QStringLiteral("memMiB"), std::round(rows[i].mem) } });
    m_procsCache = QJsonObject{ { QStringLiteral("topProcs"), arr } };
    out.insert(QStringLiteral("topProcs"), arr);
}

} // namespace xen
