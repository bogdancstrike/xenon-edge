// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/SensorSource.h"

#include <QDir>
#include <QDateTime>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QRegularExpression>
#include <QSet>
#include <QSysInfo>
#include <QTextStream>
#include <QTimer>
#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusObjectPath>
#include <QDBusPendingCallWatcher>

#include "core/NvmlGpu.h"
#include "core/Spawn.h"

#include <iterator>
#include <numeric>

#include <sys/statvfs.h>

namespace xen {

namespace {

// Shared, compile-once whitespace splitter (avoids rebuilding the regex each call).
const QRegularExpression& whitespace()
{
    static const QRegularExpression re(QStringLiteral("\\s+"));
    return re;
}

// Find the k10temp (or any) "Tctl"/first CPU temp input under hwmon.
QString findCpuTempInput()
{
    QString fallback;
    const QDir base(QStringLiteral("/sys/class/hwmon"));
    for (const QString& d : base.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        const QString dir = base.filePath(d);
        QFile nf(dir + QStringLiteral("/name"));
        if (!nf.open(QIODevice::ReadOnly))
            continue;
        const QString name = QString::fromUtf8(nf.readAll()).trimmed();
        if (name != QStringLiteral("k10temp") && name != QStringLiteral("coretemp"))
            continue;
        // Prefer a label of Tctl/Tdie/Package; else temp1_input.
        for (int i = 1; i <= 8; ++i) {
            QFile lf(dir + QStringLiteral("/temp%1_label").arg(i));
            QString label;
            if (lf.open(QIODevice::ReadOnly))
                label = QString::fromUtf8(lf.readAll()).trimmed();
            const QString input = dir + QStringLiteral("/temp%1_input").arg(i);
            if (!QFile::exists(input))
                continue;
            if (label.contains(QStringLiteral("Tctl")) || label.contains(QStringLiteral("Tdie"))
                || label.contains(QStringLiteral("Package")))
                return input;
            if (i == 1 && fallback.isEmpty())
                fallback = input;
        }
    }
    return fallback;
}

} // namespace

SensorSource::SensorSource(QObject* parent)
    : QObject(parent)
    , m_cpuTempPath(findCpuTempInput())
{
    m_gpu.setProcessChannelMode(QProcess::MergedChannels);
    connect(&m_gpu, qOverload<int, QProcess::ExitStatus>(&QProcess::finished), this,
            &SensorSource::onGpuFinished);
    connect(&m_gpu, &QProcess::errorOccurred, this, &SensorSource::onGpuError);
}

void SensorSource::onGpuError(QProcess::ProcessError err)
{
    // Not installed is the normal state on an AMD machine, and the cue to use
    // amdgpu instead. Retrying every second would just log the same failure.
    if (err == QProcess::FailedToStart)
        m_nvidiaFailed = true;
}

// As in DdcClient: an nvidia-smi killed here must not report to members that
// are already gone.
SensorSource::~SensorSource()
{
    m_gpu.disconnect(this);
}

void SensorSource::start(int intervalMs)
{
    if (!m_timer) {
        m_timer = new QTimer(this);
        connect(m_timer, &QTimer::timeout, this, &SensorSource::poll);
    }
    poll();
    m_timer->start(intervalMs);
}

void SensorSource::stop()
{
    if (m_timer)
        m_timer->stop();
}

double SensorSource::readCpuLoad()
{
    QFile f(QStringLiteral("/proc/stat"));
    if (!f.open(QIODevice::ReadOnly))
        return -1;
    const QString line = QString::fromUtf8(f.readLine());
    const QStringList p = line.split(whitespace(), Qt::SkipEmptyParts);
    if (p.size() < 8 || p[0] != QStringLiteral("cpu"))
        return -1;
    unsigned long long vals[7];
    for (int i = 0; i < 7; ++i)
        vals[i] = p[i + 1].toULongLong();
    const unsigned long long idle = vals[3] + vals[4]; // idle + iowait
    const unsigned long long total = std::accumulate(std::begin(vals), std::end(vals), 0ULL);

    double load = -1;
    if (m_haveStat && total >= m_lastTotal && idle >= m_lastIdle) {
        const unsigned long long dt = total - m_lastTotal;
        const unsigned long long di = idle - m_lastIdle;
        if (dt > 0 && di <= dt)
            load = 100.0 * (double(dt - di) / double(dt));
    }
    m_lastIdle = idle;
    m_lastTotal = total;
    m_haveStat = true;
    return load;
}

double SensorSource::readCpuTemp()
{
    if (m_cpuTempPath.isEmpty())
        return -1;
    QFile f(m_cpuTempPath);
    if (!f.open(QIODevice::ReadOnly))
        return -1;
    bool ok = false;
    const double milli = QString::fromUtf8(f.readAll()).trimmed().toDouble(&ok);
    return ok ? milli / 1000.0 : -1;
}

void SensorSource::readMemory(SensorSnapshot& s)
{
    QFile f(QStringLiteral("/proc/meminfo"));
    if (!f.open(QIODevice::ReadOnly))
        return;
    unsigned long long total = 0;
    unsigned long long avail = 0;
    QTextStream ts(&f);
    QString line;
    while (ts.readLineInto(&line)) {
        if (line.startsWith(QStringLiteral("MemTotal:")))
            total = line.section(whitespace(), 1, 1).toULongLong();
        else if (line.startsWith(QStringLiteral("MemAvailable:")))
            avail = line.section(whitespace(), 1, 1).toULongLong();
    }
    if (total > 0) {
        s.ramTotalGiB = static_cast<double>(total) / 1048576.0; // kB -> GiB
        s.ramUsedGiB = static_cast<double>(total - avail) / 1048576.0;
        s.ramPct = 100.0 * (static_cast<double>(total - avail) / static_cast<double>(total));
    }
}

QStringList SensorSource::nvidiaQueryArgs()
{
    // The uuid comes first because it is the only stable name a card has: the
    // index renumbers when a card is added, and two identical cards share a
    // model name. power.draw is asked for now, which the old single-card query
    // did not, so an NVIDIA tile can show watts like an AMD one.
    return { QStringLiteral("--query-gpu=uuid,name,temperature.gpu,utilization.gpu,"
                            "memory.used,memory.total,power.draw"),
             QStringLiteral("--format=csv,noheader,nounits") };
}

void SensorSource::kickGpuQuery()
{
    // NVML answers in-process in well under a millisecond, so it is read here
    // directly; nvidia-smi is only the fallback for a driver without NVML.
    if (Nvml::instance().available()) {
        m_nvidiaGpus = Nvml::instance().read();
        return;
    }
    if (m_nvidiaFailed || m_gpu.state() != QProcess::NotRunning)
        return;
    spawn::start(m_gpu, QStringLiteral("nvidia-smi"), nvidiaQueryArgs());
}

void SensorSource::onGpuFinished(int exitCode, QProcess::ExitStatus)
{
    if (exitCode != 0) {
        // Installed but not working (no NVIDIA card, or the driver is not
        // loaded). Same answer as not installed: stop asking. It says nothing
        // about the AMD side, which is read either way.
        m_nvidiaFailed = true;
        m_nvidiaGpus.clear();
        return;
    }
    m_nvidiaGpus = parseNvidiaSmi(QString::fromUtf8(m_gpu.readAllStandardOutput()));
}

// lspci gives the marketing name when the distro's pci.ids knows the card.
// For a part newer than that list it says "Device 7590", which is no better
// than the id we already have, so that case falls back to a name built from
// the id. Asked once per card and remembered.
QString SensorSource::amdGpuName(const AmdGpuSample& g)
{
    const QString key = g.busAddress.isEmpty() ? g.card : g.busAddress;
    if (m_amdNames.contains(key))
        return m_amdNames.value(key);

    const QString fallback =
        QStringLiteral("AMD Radeon (%1)").arg(g.deviceId.isEmpty() ? g.card : g.deviceId);
    if (g.busAddress.isEmpty()) {
        m_amdNames.insert(key, fallback);
        return fallback;
    }
    // Asked once per card, without waiting: the fallback name is shown until
    // lspci answers, and the answer is remembered.
    if (!m_amdNamePending.contains(key)) {
        m_amdNamePending.insert(key);
        auto* p = new QProcess(this);
        connect(p, &QProcess::finished, this, [this, p, key, fallback](int, QProcess::ExitStatus) {
            static const QRegularExpression quoted(QStringLiteral("\"([^\"]*)\""));
            QStringList fields;
            auto it = quoted.globalMatch(QString::fromUtf8(p->readAllStandardOutput()));
            while (it.hasNext())
                fields << it.next().captured(1);
            m_amdNames.insert(key, fields.size() >= 3 && !fields.at(2).startsWith(QLatin1String("Device "))
                                       ? fields.at(2) : fallback);
            m_amdNamePending.remove(key);
            p->deleteLater();
        });
        connect(p, &QProcess::errorOccurred, this, [this, p, key, fallback](QProcess::ProcessError e) {
            if (e != QProcess::FailedToStart)
                return;
            m_amdNames.insert(key, fallback);
            m_amdNamePending.remove(key);
            p->deleteLater();
        });
        spawn::start(*p, QStringLiteral("lspci"), { QStringLiteral("-s"), g.busAddress, QStringLiteral("-mm") });
    }
    return fallback;
}

QList<GpuInfo> SensorSource::readAmdGpuList()
{
    QList<GpuInfo> out;
    for (const AmdGpuSample& s : readAmdGpus())
        out.append(fromAmdSample(s, amdGpuName(s)));
    return out;
}

void SensorSource::applyGpus(SensorSnapshot& s)
{
    // NVIDIA first, because on a machine that has both it is nearly always the
    // discrete card and the one the user means by "the GPU".
    QList<GpuInfo> all = m_nvidiaGpus;
    all.append(readAmdGpuList());
    s.gpus = all;

    const QList<GpuInfo> shown = selectGpus(all, m_gpuSelection);
    s.gpuIdsShown.clear();
    for (const GpuInfo& g : shown)
        s.gpuIdsShown << g.id;

    if (shown.isEmpty()) {
        s.gpuOk = false;
        s.gpuName.clear();
        s.gpuSource.clear();
        s.gpuUtilPct = -1;
        s.gpuTempC = -1;
        s.gpuPowerW = -1;
        s.gpuMemUsedGiB = 0;
        s.gpuMemTotalGiB = 0;
        return;
    }

    const GpuInfo& g = shown.first();
    s.gpuName = g.name;
    s.gpuSource = g.source;
    s.gpuUtilPct = g.utilPct;
    s.gpuTempC = g.tempC;
    // The flat pair has always meant "0 when unknown", and something reading
    // only these should not start seeing -1 GiB of video memory.
    s.gpuMemUsedGiB = g.memUsedGiB >= 0 ? g.memUsedGiB : 0;
    s.gpuMemTotalGiB = g.memTotalGiB >= 0 ? g.memTotalGiB : 0;
    s.gpuPowerW = g.powerW;
    s.gpuOk = true;
}

void SensorSource::setGpuSelection(const QStringList& ids)
{
    m_gpuSelection = ids;
    // Re-derive now, so a click on the settings page is reflected in the very
    // next snapshot rather than a second later.
    applyGpus(m_snap);
}

QList<GpuInfo> SensorSource::enumerateGpus()
{
    // The settings page asks before any sensor stream exists. NVML answers
    // immediately; without it the last nvidia-smi result is returned and a
    // fresh query started, never waited on.
    kickGpuQuery();
    QList<GpuInfo> all = m_nvidiaGpus;
    all.append(readAmdGpuList());
    return all;
}

namespace {

// Interfaces whose traffic is a copy of something else's: bridges, container
// veths, tunnels and loopback. Counting them would show a machine doing twice
// the network it is doing.
bool isVirtualInterface(const QString& name)
{
    static const QStringList prefixes{
        QStringLiteral("lo"),    QStringLiteral("docker"), QStringLiteral("br-"),
        QStringLiteral("virbr"), QStringLiteral("veth"),   QStringLiteral("tun"),
        QStringLiteral("tap"),   QStringLiteral("vmnet"),  QStringLiteral("wg"),
    };
    for (const QString& p : prefixes)
        if (name.startsWith(p))
            return true;
    return false;
}

// Whole devices only. Counting nvme0n1 and its partitions together would
// double every byte.
bool isWholeDisk(const QString& name)
{
    static const QRegularExpression re(
        QStringLiteral("^(nvme\\d+n\\d+|sd[a-z]+|vd[a-z]+|mmcblk\\d+)$"));
    return re.match(name).hasMatch();
}

} // namespace

QList<NetInterface> SensorSource::enumerateInterfaces()
{
    QList<NetInterface> out;
    QFile f(QStringLiteral("/proc/net/dev"));
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text))
        return out;
    const QStringList lines = QString::fromUtf8(f.readAll()).split(QLatin1Char('\n'));
    for (const QString& line : lines) {
        const int colon = line.indexOf(QLatin1Char(':'));
        if (colon < 0)
            continue;
        const QStringList cols = line.mid(colon + 1).split(QLatin1Char(' '), Qt::SkipEmptyParts);
        if (cols.size() < 9)
            continue;
        NetInterface n;
        n.name = line.left(colon).trimmed();
        n.rxBytes = cols.at(0).toULongLong();
        n.txBytes = cols.at(8).toULongLong();
        n.isVirtual = isVirtualInterface(n.name);

        const QString sys = QStringLiteral("/sys/class/net/") + n.name;
        n.wireless = QFileInfo::exists(sys + QStringLiteral("/wireless"));
        QFile op(sys + QStringLiteral("/operstate"));
        const QString state = op.open(QIODevice::ReadOnly)
            ? QString::fromLatin1(op.readAll()).trimmed() : QString();
        if (state == QLatin1String("up")) {
            n.up = true;
        } else if (state == QLatin1String("unknown")) {
            // Some drivers (ppp, some USB modems) never report a state; the
            // carrier file is the better answer for those.
            QFile carrier(sys + QStringLiteral("/carrier"));
            n.up = carrier.open(QIODevice::ReadOnly) && carrier.readAll().trimmed() == "1";
        }
        out.append(n);
    }
    return out;
}

void SensorSource::readNetwork(SensorSnapshot& s)
{
    s.netRxMBs = s.netTxMBs = -1;
    s.netInterface.clear();
    const QList<NetInterface> all = enumerateInterfaces();
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    const double dt = m_netLastMs > 0 ? double(now - m_netLastMs) / 1000.0 : 0;
    m_netLastMs = now;

    // The owner's choice wins whenever that interface exists, virtual or not:
    // someone who routes everything through a bridge or a WireGuard tunnel
    // knows what they asked for.
    const NetInterface* pick = nullptr;
    if (!m_netSelection.isEmpty()) {
        for (const NetInterface& n : all)
            if (n.name == m_netSelection)
                pick = &n;
    }
    // Otherwise the busiest physical interface whose link is up. Ranking by
    // lifetime bytes alone picked a wired port that had been busy earlier and
    // was since unplugged, and then read zero forever.
    if (!pick && m_netSelection.isEmpty()) {
        quint64 best = 0;
        bool bestUp = false;
        for (const NetInterface& n : all) {
            if (n.isVirtual)
                continue;
            const quint64 total = n.rxBytes + n.txBytes;
            if (!pick || (n.up && !bestUp) || (n.up == bestUp && total > best)) {
                pick = &n;
                best = total;
                bestUp = n.up;
            }
        }
    }
    if (!pick || pick->name != m_netName)
        s.extra.remove(QStringLiteral("netAddresses"));
    if (!pick) {
        m_netName.clear();
        m_netRx = m_netTx = 0;
        return;
    }

    // A different interface, or the first sample, has no delta to report.
    if (dt > 0 && pick->name == m_netName && pick->rxBytes >= m_netRx && pick->txBytes >= m_netTx) {
        s.netRxMBs = double(pick->rxBytes - m_netRx) / dt / (1024.0 * 1024.0);
        s.netTxMBs = double(pick->txBytes - m_netTx) / dt / (1024.0 * 1024.0);
    }
    s.netInterface = pick->name;
    m_netName = pick->name;
    m_netRx = pick->rxBytes;
    m_netTx = pick->txBytes;
}

void SensorSource::readDisk(SensorSnapshot& s)
{
    s.diskDevice.clear();
    s.diskReadMBs = s.diskWriteMBs = -1;
    s.extra.insert(QStringLiteral("disks"), QJsonArray{});
    QFile f(QStringLiteral("/proc/diskstats"));
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text))
        return;

    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    const double dt = m_diskLastMs > 0 ? double(now - m_diskLastMs) / 1000.0 : 0;
    m_diskLastMs = now;

    QJsonArray disks;
    decltype(m_diskCounters) next;
    double best = -1;
    for (const QString& line : QString::fromUtf8(f.readAll()).split(QLatin1Char('\n'))) {
        const QStringList f2 = line.split(QLatin1Char(' '), Qt::SkipEmptyParts);
        if (f2.size() < 10)
            continue;
        const QString name = f2.at(2);
        if (!isWholeDisk(name))
            continue;
        // Fields 6 and 10 are sectors read and written, 512 bytes each.
        const quint64 rd = f2.at(5).toULongLong();
        const quint64 wr = f2.at(9).toULongLong();
        next.insert(name, qMakePair(rd, wr));
        const auto prev = m_diskCounters.constFind(name);
        const bool valid = dt > 0 && prev != m_diskCounters.cend()
            && rd >= prev->first && wr >= prev->second;
        const double read = valid ? double(rd - prev->first) / dt / 2048.0 : -1;
        const double write = valid ? double(wr - prev->second) / dt / 2048.0 : -1;
        disks.append(QJsonObject{ { QStringLiteral("name"), name },
                                  { QStringLiteral("read"), read }, { QStringLiteral("write"), write } });
        if (s.diskDevice.isEmpty() || read + write > best) {
            best = read + write;
            s.diskDevice = name;
            s.diskReadMBs = read;
            s.diskWriteMBs = write;
        }
    }
    m_diskCounters.swap(next);
    s.extra.insert(QStringLiteral("disks"), disks);
}

void SensorSource::readUptime(SensorSnapshot& s)
{
    QFile f(QStringLiteral("/proc/uptime"));
    if (!f.open(QIODevice::ReadOnly))
        return;
    bool ok = false;
    const double secs =
        QString::fromUtf8(f.readLine()).section(QLatin1Char(' '), 0, 0).toDouble(&ok);
    if (ok)
        s.uptimeSec = qint64(secs);
}

void SensorSource::readDiskUsage(SensorSnapshot& s)
{
    // The root filesystem, not the busiest block device. "38% full" is about
    // where your files live, which is not necessarily the disk currently doing
    // the most I/O.
    struct statvfs vfs{};
    if (statvfs("/", &vfs) != 0 || vfs.f_blocks == 0)
        return;
    const double total = double(vfs.f_blocks);
    // f_bavail rather than f_bfree: the blocks reserved for root are not space
    // this user can fill, so counting them as free overstates what is left.
    const double avail = double(vfs.f_bavail);
    s.diskUsedPct = 100.0 * (total - avail) / total;
}

void SensorSource::readFan(SensorSnapshot& s)
{
    // The fastest fan any hwmon chip reports. Boards routinely list six or
    // eight headers with most of them empty, and the one that is spinning is
    // the one worth showing.
    const QDir base(QStringLiteral("/sys/class/hwmon"));
    s.fanRpm = -1;
    s.fanChip.clear();
    QJsonArray fans;
    double best = -1;
    QString chip;
    for (const QString& d : base.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        const QString dir = base.filePath(d);
        QString name;
        QFile nf(dir + QStringLiteral("/name"));
        if (nf.open(QIODevice::ReadOnly))
            name = QString::fromUtf8(nf.readAll()).trimmed();
        for (int i = 1; i <= 12; ++i) {
            QFile ff(dir + QStringLiteral("/fan%1_input").arg(i));
            if (!ff.open(QIODevice::ReadOnly))
                continue;
            bool ok = false;
            const double rpm = QString::fromUtf8(ff.readAll()).trimmed().toDouble(&ok);
            if (!ok || rpm < 0)
                continue;
            const QString id = name + QStringLiteral("/fan%1").arg(i);
            fans.append(QJsonObject{ { QStringLiteral("id"), id }, { QStringLiteral("rpm"), rpm } });
            if (rpm > best) {
                best = rpm;
                chip = id;
            }
        }
    }
    s.extra.insert(QStringLiteral("fans"), fans);
    if (best >= 0) {
        s.fanRpm = best;
        s.fanChip = chip;
    }
}

void SensorSource::readPackagePower(SensorSnapshot& s)
{
    s.packageWatts = -1;
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    // Other powercap zones include DRAM, cores and platform counters.
    // Publish only the first readable, explicitly named package.
    if (m_energyPath.isEmpty() && (!m_energyScanMs || now - m_energyScanMs >= 30000)) {
        m_energyScanMs = now;
        static const QRegularExpression package(QStringLiteral("^package-[0-9]+$"));
        const QDir base(QStringLiteral("/sys/class/powercap"));
        for (const QString& d : base.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            const QString dir = base.filePath(d);
            QFile name(dir + QStringLiteral("/name"));
            if (!name.open(QIODevice::ReadOnly))
                continue;
            const QString domain = QString::fromUtf8(name.readAll()).trimmed();
            QFile counter(dir + QStringLiteral("/energy_uj"));
            if (package.match(domain).hasMatch() && counter.open(QIODevice::ReadOnly)) {
                m_energyPath = counter.fileName();
                m_energyDomain = domain;
                break;
            }
        }
    }
    s.extra.insert(QStringLiteral("packageDomain"), m_energyDomain);
    if (m_energyPath.isEmpty())
        return;

    QFile f(m_energyPath);
    bool ok = false;
    const quint64 uj = f.open(QIODevice::ReadOnly)
        ? QString::fromUtf8(f.readAll()).trimmed().toULongLong(&ok) : 0;
    if (!ok) {
        m_energyPath.clear();
        m_energyDomain.clear();
        m_energyLastMs = 0;
        return;
    }
    // Skip resets, wraps and sleep gaps. No previous wattage survives a gap.
    const double dt = double(now - m_energyLastMs) / 1000.0;
    if (m_energyLastMs && dt > 0 && dt <= 15 && uj >= m_energyUj)
        s.packageWatts = double(uj - m_energyUj) / 1e6 / dt;
    m_energyUj = uj;
    m_energyLastMs = now;
}

void SensorSource::readCpuTopology(SensorSnapshot& s)
{
    if (m_cpuThreads < 0) {
        QFile f(QStringLiteral("/proc/cpuinfo"));
        if (f.open(QIODevice::ReadOnly | QIODevice::Text)) {
            int threads = 0;
            QSet<QString> cores;
            QString phys;
            QTextStream ts(&f);
            QString line;
            while (ts.readLineInto(&line)) {
                if (line.startsWith(QLatin1String("processor")))
                    ++threads;
                else if (line.startsWith(QLatin1String("physical id")))
                    phys = line.section(QLatin1Char(':'), 1).trimmed();
                else if (line.startsWith(QLatin1String("core id")))
                    cores.insert(phys + QLatin1Char(':') + line.section(QLatin1Char(':'), 1).trimmed());
            }
            m_cpuThreads = threads > 0 ? threads : -1;
            // Architectures whose cpuinfo has no core id (arm64, among others)
            // leave this at -1 rather than claiming one core per thread.
            m_cpuCores = cores.isEmpty() ? -1 : int(cores.size());
        }
    }
    s.cpuCores = m_cpuCores;
    s.cpuThreads = m_cpuThreads;
}

void SensorSource::kickUnitsQuery()
{
    // Failed units change rarely; asking systemd once every 30 s over D-Bus
    // replaces a `systemctl --failed` process per sensor tick.
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    if (m_unitsPending || (m_unitsLastMs != 0 && now - m_unitsLastMs < 30000))
        return;
    QDBusConnection bus = QDBusConnection::systemBus();
    if (!bus.isConnected())
        return;
    m_unitsPending = true;
    m_unitsLastMs = now;
    QDBusMessage call = QDBusMessage::createMethodCall(
        QStringLiteral("org.freedesktop.systemd1"), QStringLiteral("/org/freedesktop/systemd1"),
        QStringLiteral("org.freedesktop.systemd1.Manager"), QStringLiteral("ListUnitsFiltered"));
    call << QStringList{ QStringLiteral("failed") };
    auto* w = new QDBusPendingCallWatcher(bus.asyncCall(call, 3000), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher* w) {
        w->deleteLater();
        m_unitsPending = false;
        const QDBusMessage reply = w->reply();
        if (reply.type() != QDBusMessage::ReplyMessage || reply.arguments().isEmpty())
            return;   // keep the last known figure rather than claiming zero
        // a(ssssssouso): name, description, load, active, sub, following, path,
        // job id, job type, job path.
        QStringList names;
        const QDBusArgument a = reply.arguments().constFirst().value<QDBusArgument>();
        a.beginArray();
        while (!a.atEnd()) {
            QString name, desc, load, active, sub, following, jobType;
            QDBusObjectPath path, jobPath;
            uint jobId = 0;
            a.beginStructure();
            a >> name >> desc >> load >> active >> sub >> following >> path >> jobId >> jobType >> jobPath;
            a.endStructure();
            names << name;
        }
        a.endArray();
        m_snap.failedUnitNames = names;
        m_snap.failedUnits = int(names.size());
    });
}

void SensorSource::poll()
{
    m_snap.cpuLoadPct = readCpuLoad();
    m_snap.cpuTempC = readCpuTemp();
    m_snap.ramPct = m_snap.ramUsedGiB = m_snap.ramTotalGiB = -1;
    m_snap.diskUsedPct = -1;
    m_snap.uptimeSec = -1;
    readMemory(m_snap);
    readNetwork(m_snap);
    readDisk(m_snap);
    readUptime(m_snap);
    readDiskUsage(m_snap);
    readFan(m_snap);
    readPackagePower(m_snap);
    readCpuTopology(m_snap);
    if (m_snap.hostName.isEmpty())
        m_snap.hostName = QSysInfo::machineHostName();
    kickGpuQuery();   // async; its result folds into the next poll
    applyGpus(m_snap);   // amdgpu is sysfs, so that half is ready now
    m_snap.nowPlaying = m_mpris.read();
    m_snap.sessionBusOk = m_mpris.busAvailable();
    // start() is idempotent and remembers a refusal rather than asking the bus
    // to make us a monitor once a second for the life of the process.
    m_notify.start();
    m_notify.pump();
    m_snap.notifications = m_notify.recent();
    m_snap.notifyActive = m_notify.active();
    m_snap.notifyError = m_notify.error();
    kickUnitsQuery(); // likewise
    m_extras.poll(m_snap.extra, m_netName, m_netRx, m_netTx);
    m_snap.extra.insert(QStringLiteral("sampledAtMs"), double(QDateTime::currentMSecsSinceEpoch()));
    emit updated(m_snap);
}

bool SensorSource::pumpNotifications()
{
    m_notify.start();
    const quint64 before = m_notify.revision();
    m_notify.pump();
    m_snap.notifications = m_notify.recent();
    m_snap.notifyActive = m_notify.active();
    m_snap.notifyError = m_notify.error();
    return m_notify.revision() != before;
}

} // namespace xen
