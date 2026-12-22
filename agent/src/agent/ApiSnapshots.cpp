// SPDX-License-Identifier: GPL-3.0-or-later
// edgeline: what the agent answers when asked for its state.
//
// One function per kind of state, each used twice: by the *.state method
// that answers a client, and by the event sent when that state changes. So
// the two can never disagree about what a field is called.
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include "input/EvdevTouch.h"
#include "core/AppSettings.h"
#include "core/ToolInfo.h"
#include "core/Profiles.h"
#include "x11/FocusWatcher.h"
#include "core/PagesStore.h"
#include <QDir>

namespace xen {

QJsonObject Api::screenSnapshot() const
{
    QJsonObject o{ { QStringLiteral("available"), m_screen.has_value() } };
    if (m_screen) {
        o.insert(QStringLiteral("brightness"), m_screen->brightness);
        o.insert(QStringLiteral("backlight"), m_screen->backlight);
        o.insert(QStringLiteral("contrast"), m_screen->contrast);
    }
    if (!m_screenError.isEmpty())
        o.insert(QStringLiteral("error"), m_screenError);
    return o;
}

QJsonObject Api::ddcMonitorJson(const DdcMonitor& m)
{
    return QJsonObject{ { QStringLiteral("key"), m.key() },
                        { QStringLiteral("bus"), m.bus },
                        { QStringLiteral("connector"), m.connector },
                        { QStringLiteral("mfg"), m.mfg },
                        { QStringLiteral("model"), m.model },
                        { QStringLiteral("serial"), m.serial },
                        { QStringLiteral("edge"), m.isEdge() } };
}

QJsonObject Api::ddcSnapshot() const
{
    QJsonObject values;
    for (auto it = m_vcp.constBegin(); it != m_vcp.constEnd(); ++it) {
        values.insert(QStringLiteral("%1").arg(it.key(), 2, 16, QLatin1Char('0')),
                      QJsonObject{ { QStringLiteral("value"), it->current },
                                   { QStringLiteral("max"), it->max } });
    }

    QJsonArray features;
    for (const VcpFeature& f : m_caps.features) {
        QJsonArray vals;
        for (const VcpValue& v : f.values)
            vals.append(QJsonObject{ { QStringLiteral("code"), int(v.code) },
                                     { QStringLiteral("label"), QString::fromStdString(v.label) } });
        features.append(QJsonObject{
            { QStringLiteral("code"), int(f.code) },
            { QStringLiteral("name"), QString::fromStdString(f.name) },
            { QStringLiteral("continuous"), f.continuous() },
            { QStringLiteral("values"), vals } });
    }

    QJsonArray log;
    for (const QString& l : m_ddcLog)
        log.append(l);

    const DdcMonitor cur = m_ddc->current();
    return QJsonObject{ { QStringLiteral("ready"), m_ddcReady },
                        { QStringLiteral("message"), m_ddcMessage },
                        { QStringLiteral("monitor"), cur.bus < 0 ? QJsonValue() : QJsonValue(ddcMonitorJson(cur)) },
                        { QStringLiteral("target"), m_ddc->target() },
                        { QStringLiteral("model"), QString::fromStdString(m_caps.model) },
                        { QStringLiteral("mccs"), QString::fromStdString(m_caps.mccs) },
                        { QStringLiteral("values"), values },
                        { QStringLiteral("features"), features },
                        { QStringLiteral("log"), log } };
}

QJsonObject Api::touchSnapshot() const
{
    QJsonArray ids;
    for (int id : TouchControl::touchDeviceIds())
        ids.append(id);
    static const char* kModeNames[] = { "off", "main-cursor", "own-pointer", "ripple" };
    const int mode = int(TouchControl::mode());
    return QJsonObject{
        { QStringLiteral("mode"), QLatin1String(kModeNames[mode < 0 || mode > 3 ? 0 : mode]) },
        { QStringLiteral("modeIndex"), mode },
        { QStringLiteral("state"), int(m_touch->state()) },
        { QStringLiteral("detail"), m_touch->detail() },
        { QStringLiteral("deviceIds"), ids },
        { QStringLiteral("matrix"), toArray(TouchControl::matrix()) },
        { QStringLiteral("streaming"), m_touchStreaming },
        { QStringLiteral("owner"), agentOwnsTouch() ? QStringLiteral("agent") : QStringLiteral("compositor") },
        { QStringLiteral("displayMode"), QLatin1String(m_owner.mode()) },
        { QStringLiteral("evdev"), m_evdev ? m_evdev->state() : QJsonObject{} },
        { QStringLiteral("x11"), TouchControl::isX11() },
        { QStringLiteral("gnomeMapping"), m_gnomeMapped },
    };
}

QJsonObject Api::deviceSnapshot() const
{
    const EdgeDevice::State s = m_device->state();
    return QJsonObject{ { QStringLiteral("present"), s.present },
                        { QStringLiteral("accessible"), s.accessible },
                        { QStringLiteral("path"), s.path },
                        { QStringLiteral("product"), s.product },
                        { QStringLiteral("serial"), s.serial } };
}

QJsonObject Api::interfacesJson() const
{
    QJsonArray arr;
    for (const NetInterface& n : SensorSource::enumerateInterfaces())
        arr.append(QJsonObject{
            { QStringLiteral("name"), n.name },
            { QStringLiteral("rxBytes"), double(n.rxBytes) },
            { QStringLiteral("txBytes"), double(n.txBytes) },
            { QStringLiteral("up"), n.up },
            { QStringLiteral("wireless"), n.wireless },
            { QStringLiteral("virtual"), n.isVirtual },
        });
    return QJsonObject{ { QStringLiteral("interfaces"), arr },
                        { QStringLiteral("selected"), m_sensors->netSelection() },
                        { QStringLiteral("active"), m_sensors->latest().netInterface } };
}

QJsonArray Api::playersJson() const
{
    QJsonArray out;
    for (const NowPlaying& p : m_sensors->mediaPlayers())
        out.append(QJsonObject{
            { QStringLiteral("player"), p.player }, { QStringLiteral("service"), p.service },
            { QStringLiteral("valid"), p.valid }, { QStringLiteral("status"), p.status },
            { QStringLiteral("title"), p.title }, { QStringLiteral("artist"), p.artist },
            { QStringLiteral("album"), p.album }, { QStringLiteral("art"), p.artUrl },
            { QStringLiteral("url"), p.url },
            { QStringLiteral("positionUs"), double(p.positionUs) }, { QStringLiteral("lengthUs"), double(p.lengthUs) },
            { QStringLiteral("volume"), p.volume }, { QStringLiteral("shuffle"), p.shuffle },
            { QStringLiteral("loop"), p.loop }, { QStringLiteral("canSeek"), p.canSeek } });
    return out;
}

QJsonArray Api::notificationsJson(const QList<Notification>& list)
{
    QJsonArray notes;
    for (const Notification& n : list)
        notes.append(QJsonObject{
            { QStringLiteral("id"), int(n.id) },
            { QStringLiteral("app"), n.app },
            { QStringLiteral("summary"), n.summary },
            { QStringLiteral("body"), n.body },
            { QStringLiteral("icon"), n.icon },
            { QStringLiteral("urgency"), n.urgency },
            { QStringLiteral("source"), n.source },
            { QStringLiteral("whenMs"), double(n.when.toMSecsSinceEpoch()) } });
    return notes;
}

QJsonObject Api::sensorSnapshot() const
{
    // Every GPU found, plus the subset the dashboard is drawing. The flat gpu*
    // fields below describe the first of those, and stay for the single-card
    // case and for anything already reading them.
    QJsonArray gpus;
    for (const GpuInfo& g : m_snap.gpus)
        gpus.append(gpuJson(g));

    const NowPlaying& np = m_snap.nowPlaying;
    const QJsonObject playing{
        { QStringLiteral("valid"), np.valid },
        { QStringLiteral("player"), np.player },
        { QStringLiteral("status"), np.status },
        { QStringLiteral("title"), np.title },
        { QStringLiteral("artist"), np.artist },
        { QStringLiteral("album"), np.album },
        // Microseconds exceed what a JSON number holds exactly past a few
        // hours of track, which no track is, so a double is honest here.
        { QStringLiteral("positionUs"), double(np.positionUs) },
        { QStringLiteral("lengthUs"), double(np.lengthUs) },
    };

    const QJsonArray notes = notificationsJson(m_snap.notifications);

    QJsonObject o = QJsonObject{ { QStringLiteral("notifications"), notes },
                        { QStringLiteral("notifyActive"), m_snap.notifyActive },
                        { QStringLiteral("notifyError"), m_snap.notifyError },
                        { QStringLiteral("nowPlaying"), playing },
                        { QStringLiteral("players"), playersJson() },
                        { QStringLiteral("sessionBusOk"), m_snap.sessionBusOk },
                        { QStringLiteral("gpus"), gpus },
                        { QStringLiteral("gpuIdsShown"),
                          QJsonArray::fromStringList(m_snap.gpuIdsShown) },
                        { QStringLiteral("cpuLoadPct"), m_snap.cpuLoadPct },
                        { QStringLiteral("cpuTempC"), m_snap.cpuTempC },
                        { QStringLiteral("ramUsedGiB"), m_snap.ramUsedGiB },
                        { QStringLiteral("ramTotalGiB"), m_snap.ramTotalGiB },
                        { QStringLiteral("ramPct"), m_snap.ramPct },
                        { QStringLiteral("gpuUtilPct"), m_snap.gpuUtilPct },
                        { QStringLiteral("gpuTempC"), m_snap.gpuTempC },
                        { QStringLiteral("gpuMemUsedGiB"), m_snap.gpuMemUsedGiB },
                        { QStringLiteral("gpuMemTotalGiB"), m_snap.gpuMemTotalGiB },
                        { QStringLiteral("gpuName"), m_snap.gpuName },
                        { QStringLiteral("gpuOk"), m_snap.gpuOk },
                        { QStringLiteral("gpuSource"), m_snap.gpuSource },
                        { QStringLiteral("gpuPowerW"), m_snap.gpuPowerW },
                        { QStringLiteral("netInterface"), m_snap.netInterface },
                        { QStringLiteral("netRxMBs"), m_snap.netRxMBs },
                        { QStringLiteral("netTxMBs"), m_snap.netTxMBs },
                        { QStringLiteral("diskDevice"), m_snap.diskDevice },
                        { QStringLiteral("diskReadMBs"), m_snap.diskReadMBs },
                        { QStringLiteral("diskWriteMBs"), m_snap.diskWriteMBs },
                        { QStringLiteral("hostName"), m_snap.hostName },
                        { QStringLiteral("uptimeSec"), double(m_snap.uptimeSec) },
                        { QStringLiteral("cpuCores"), m_snap.cpuCores },
                        { QStringLiteral("cpuThreads"), m_snap.cpuThreads },
                        { QStringLiteral("diskUsedPct"), m_snap.diskUsedPct },
                        { QStringLiteral("fanRpm"), m_snap.fanRpm },
                        { QStringLiteral("fanChip"), m_snap.fanChip },
                        { QStringLiteral("packageWatts"), m_snap.packageWatts },
                        { QStringLiteral("failedUnits"), m_snap.failedUnits },
                        { QStringLiteral("failedUnitNames"),
                          QJsonArray::fromStringList(m_snap.failedUnitNames) } };
    for (auto it = m_snap.extra.constBegin(); it != m_snap.extra.constEnd(); ++it)
        o.insert(it.key(), it.value());
    return o;
}

QJsonObject Api::systemSnapshot() const
{
    // The bus the panel was actually found on, so the Settings page can show
    // it rather than claiming a number nothing verified.
    int bus = -1;
    static const QRegularExpression busRe(QStringLiteral("bus (\\d+)"));
    if (const auto m = busRe.match(m_ddcMessage); m.hasMatch())
        bus = m.captured(1).toInt();

    return QJsonObject{
        { QStringLiteral("version"), QStringLiteral(EDGELINE_VERSION) },
        { QStringLiteral("codename"), QStringLiteral(EDGELINE_CODENAME) },
        { QStringLiteral("configPath"), settings::configPath() },
        { QStringLiteral("profilesPath"), profiles::directory() },
        { QStringLiteral("pageRecovery"), pages::recoveryMessage() },
        { QStringLiteral("ddcutilPath"), ToolInfo::instance().path(QStringLiteral("ddcutil")) },
        { QStringLiteral("xinputPath"), ToolInfo::instance().path(QStringLiteral("xinput")) },
        { QStringLiteral("i2cBus"), bus },
        { QStringLiteral("autostart"), settings::autostartEnabled() },
        { QStringLiteral("updatesEnabled"), UpdateChecker::enabled() },
        { QStringLiteral("hidLog"), QDir::homePath() + QStringLiteral("/.local/share/edgeline/hid.log") },
        { QStringLiteral("ddcutil"), ToolInfo::instance().version(QStringLiteral("ddcutil")) },
        { QStringLiteral("xinput"), ToolInfo::instance().version(QStringLiteral("xinput")) },
        { QStringLiteral("sessionType"), qEnvironmentVariable("XDG_SESSION_TYPE") },
        { QStringLiteral("socket"), m_rpc->socketPath() }
    };
}

QJsonObject Api::rulesSnapshot() const
{
    QJsonObject o = rules::toJson(m_rules.config());
    o.insert(QStringLiteral("watching"), m_focus && m_focus->running());
    o.insert(QStringLiteral("path"), rules::path());
    o.insert(QStringLiteral("focused"), focusSnapshot());
    if (!m_rules.applied().isEmpty())
        o.insert(QStringLiteral("appliedProfile"), m_rules.applied());
    return o;
}

QJsonObject Api::focusSnapshot() const
{
    QJsonArray states;
    for (const std::string& s : m_focused.states)
        states.append(QString::fromStdString(s));
    return QJsonObject{
        { QStringLiteral("valid"), m_focused.valid },
        { QStringLiteral("wmInstance"), QString::fromStdString(m_focused.wmInstance) },
        { QStringLiteral("wmClass"), QString::fromStdString(m_focused.wmClass) },
        { QStringLiteral("wmClassFull"),
          QStringLiteral("%1.%2").arg(QString::fromStdString(m_focused.wmInstance),
                                      QString::fromStdString(m_focused.wmClass)) },
        { QStringLiteral("states"), states },
    };
}

QJsonObject Api::colorSnapshot() const
{
    return m_color;
}

} // namespace xen
