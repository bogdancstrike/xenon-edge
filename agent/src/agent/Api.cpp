// SPDX-License-Identifier: GPL-3.0-or-later
#include "agent/Api.h"

#include "agent/AutoBrightness.h"
#include "agent/EnergyRecorder.h"
#include "core/TouchRotate.h"

#include <QProcess>
#include <QSettings>

#include <array>
#include "input/EvdevTouch.h"
#include "core/Spawn.h"

#include "core/AppSettings.h"
#include "core/Calibration.h"
#include "core/Colormgr.h"
#include "core/EdgeLocator.h"
#include "core/PointerFence.h"
#include "core/PerfProbe.h"
#include "core/ToolInfo.h"
#include "core/Profiles.h"
#include "core/WriteGate.h"
#include "x11/FocusWatcher.h"
#include "x11/TouchEventSource.h"
#include "x11/TouchProbe.h"

#include <QCoreApplication>
#include <QJsonArray>
#include "core/Pages.h"
#include "core/PagesStore.h"

#include <QDateTime>
#include <QDir>
#include <QRegularExpression>

#include <algorithm>
#include <QSet>

namespace xen {
namespace {

constexpr int kDdcLogLines = 40;
// The first HID exchange after the device (re)appears has been seen to take
// over 500 ms; later ones answer within a few.
constexpr int kScreenReplyMs = 1000;

// The panel's own restore-defaults features. Writing 1 triggers them.
// The picture controls a profile stores. Power (0xD6) and input source (0x60)
// are excluded on purpose; see captureProfile().
constexpr int kPictureCodes[] = { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 };

// Stream topics and the sensor interval bounds (task 3.3).
const std::string kSensorsTopic = "sensors";
const std::string kTouchTopic = "touch";
constexpr int kSensorMinMs = 250;
constexpr int kSensorMaxMs = 10000;
constexpr int kSensorDefaultMs = 1000;

constexpr int kRestoreFactory = 0x04;
constexpr int kRestoreBrightness = 0x05;
constexpr int kRestoreColor = 0x08;

QJsonArray toArray(const QList<double>& v)
{
    QJsonArray a;
    for (double d : v)
        a.append(d);
    return a;
}

std::vector<CalPoint> pointsFrom(const QJsonArray& arr)
{
    std::vector<CalPoint> out;
    out.reserve(size_t(arr.size()));
    for (const QJsonValue& v : arr) {
        const QJsonObject o = v.toObject();
        out.push_back(CalPoint{ o.value(QStringLiteral("x")).toDouble(),
                                o.value(QStringLiteral("y")).toDouble() });
    }
    return out;
}

} // namespace

Api::Api(RpcServer* rpc, QObject* parent)
    : QObject(parent)
    , m_rpc(rpc)
    , m_ddc(new DdcClient(this))
    , m_touch(new TouchControl(this))
    , m_device(new EdgeDevice(this))
    , m_sensors(new SensorSource(this))
    , m_updates(new UpdateChecker(this))
    , m_perf(new PerfProbe(this))
    , m_edge(new EdgeLocator(this))
{
    m_color = QJsonObject{ { QStringLiteral("available"), false },
                           { QStringLiteral("reason"), QStringLiteral("checking colord") } };
    // Which GPUs the dashboard shows is a saved preference, so it has to be in
    // place before the first poll rather than pushed by whichever window
    // happens to open first.
    m_sensors->setGpuSelection(settings::loadGpuSelection());
    m_sensors->setNetSelection(settings::loadNetInterface());
    registerMethods();
    wireSignals();
}

void Api::start()
{
    m_perf->start();
    // Desktop notifications on their own quick clock: the sensor poll only
    // runs while a tile streams it, and a notification should not wait.
    auto* notifyTimer = new QTimer(this);
    notifyTimer->setInterval(500);
    connect(notifyTimer, &QTimer::timeout, this, [this] {
        if (m_sensors->pumpNotifications())
            notificationsChanged();
    });
    notifyTimer->start();
    ToolInfo::instance().start();
    m_edge->start();
    refreshColor();
    m_rules = rules::load();
    m_pages = pages::load();
    if (m_rules.enabled)
        setRulesActive(true);
    m_touchCfg = touchcfg::load();

    // M1: the agent reads the digitizer itself. Open whenever present; it
    // only grabs (owns) touch in Theme mode.
    m_evdev = new EvdevTouch(this);
    {
        QSettings st;
        const QVariantList m = st.value(QStringLiteral("touch/evdevMatrix")).toList();
        if (m.size() == 9) {
            std::array<double, 9> a{};
            for (int i = 0; i < 9; ++i)
                a[size_t(i)] = m[i].toDouble();
            m_evdev->setCalibration(a);
        }
    }
    connect(m_evdev, &EvdevTouch::contact, this, [this](int id, int phase, double nx, double ny, qint64 tUs) {
        onTouchPoint(id, phase, nx, ny, tUs / 1000);
    });
    connect(m_evdev, &EvdevTouch::stateChanged, this, [this] {
        m_touchStreaming = m_evdev->isOpen() || (m_touchStream && m_touchStreaming);
        m_rpc->broadcast(QStringLiteral("touch"), touchSnapshot());
    });
    m_evdev->start();
    connect(m_edge, &EdgeLocator::changed, this, [this] { ensureGnomeTouchMapping(); });
    // In Theme mode the desktop pointer cannot enter the Edge (GNOME, through
    // the companion extension); see PointerFence.
    m_fence = new PointerFence(this);
    const auto fenceConnector = [this](const QJsonObject& s) {
        m_fence->setConnector(s.value(QStringLiteral("found")).toBool() ? s.value(QStringLiteral("connector")).toString() : QString());
    };
    fenceConnector(m_edge->snapshot());
    connect(m_edge, &EdgeLocator::changed, this, fenceConnector);
    connect(m_fence, &PointerFence::changed, this, [this] {
        m_rpc->broadcast(QStringLiteral("pointer.fence"), m_fence->snapshot());
    });

    m_ddc->setTarget(QSettings().value(QStringLiteral("ddc/target")).toString());
    m_ddc->start();

    m_auto = new AutoBrightness(this);
    connect(m_auto, &AutoBrightness::apply, this, [this](int percent) {
        if (!m_ddcReady)
            return;
        const auto it = m_vcp.constFind(0x10);
        const int max = it != m_vcp.constEnd() && it->max > 0 ? it->max : 100;
        const int raw = (percent * max + 50) / 100;
        if (it != m_vcp.constEnd() && it->current == raw)
            return;
        m_ddc->setVcp(0x10, quint16(raw));
    });
    connect(m_auto, &AutoBrightness::changed, this, [this] {
        m_rpc->broadcast(QStringLiteral("autoBrightness"), m_auto->toJson());
    });
    m_auto->start();
    m_device->startPolling(2000);
    m_touch->refresh();

    // Restore the saved touch mode. The panel remembers its own picture
    // settings across a power cycle, but xinput state is per-session: without
    // this the digitizer is back to driving the main cursor at every login,
    // which is what the old app's --restore mode existed to prevent.
    const int saved = settings::loadTouchMode(-1);
    if (saved >= 0 && saved <= 3 && int(TouchControl::mode()) != saved) {
        m_touch->setMode(TouchControl::Mode(saved));
    }
    syncTouchStreaming();
}

void Api::wireSignals()
{
    connect(m_rpc, &RpcServer::clientGone, this, &Api::onClientGone);
    connect(m_edge, &EdgeLocator::changed, this, [this](const QJsonObject& s) {
        m_edgeTransform = s.value(QStringLiteral("transform")).toInt();
        m_rpc->broadcast(QStringLiteral("display.edge"), s);
    });

    connect(m_ddc, &DdcClient::readyChanged, this, [this](bool ready, const QString& msg) {
        m_ddcReady = ready;
        if (ready && m_auto)
            QTimer::singleShot(1500, m_auto, [this] { m_auto->tick(true); });
        m_ddcMessage = msg;
        if (ready && !m_capsFetched) {
            m_capsFetched = true;
            m_ddc->fetchCapabilities();
            // Seed the cache so a UI connecting later has real values, not
            // placeholders, without having to ask for each one.
            for (int code : { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87, 0x60, 0xD6 })
                m_ddc->getVcp(quint8(code));
        }
        m_rpc->broadcast(QStringLiteral("ddc"), ddcSnapshot());
    });

    // Another monitor (the user's choice, or a different one plugged in):
    // its capabilities and values are read afresh.
    connect(m_ddc, &DdcClient::targetChanged, this, [this] {
        m_caps = {};
        m_capsFetched = false;
        m_vcp.clear();
    });

    connect(m_ddc, &DdcClient::capabilitiesRead, this, [this](const QString& raw) {
        m_caps = parseCapabilities(raw.toStdString());
        m_rpc->broadcast(QStringLiteral("ddc"), ddcSnapshot());
    });

    connect(m_ddc, &DdcClient::vcpRead, this, [this](quint8 code, quint16 cur, quint16 max) {
        VcpState& st = m_vcp[code];
        st.current = cur;
        if (max > 0)
            st.max = max;
        appendDdcLog(QStringLiteral("getvcp %1 -> %2").arg(code, 2, 16, QLatin1Char('0')).arg(cur));
        m_rpc->broadcast(QStringLiteral("ddc"), ddcSnapshot());
    });

    connect(m_ddc, &DdcClient::vcpWritten, this, [this](quint8 code, quint16 value) {
        VcpState& st = m_vcp[code];
        st.current = value;
        settings::saveVcp(code, value);
        appendDdcLog(QStringLiteral("setvcp %1 %2 -> ok").arg(code, 2, 16, QLatin1Char('0')).arg(value));
        m_rpc->broadcast(QStringLiteral("ddc"), ddcSnapshot());
    });

    connect(m_ddc, &DdcClient::errorOccurred, this, [this](const QString& msg) {
        appendDdcLog(msg);
    });

    connect(m_device, &EdgeDevice::stateChanged, this, [this](const EdgeDevice::State& st) {
        m_rpc->broadcast(QStringLiteral("device"), deviceSnapshot());
        // The panel's HID parameters are read once per appearance; after that
        // every change goes through setScreenParam, which re-reads them.
        m_screen.reset();
        m_screenError.clear();
        if (st.present && st.accessible) {
            QString err;
            readScreenParams(err);
        }
        m_rpc->broadcast(QStringLiteral("screen"), screenSnapshot());
    });

    connect(m_touch, &TouchControl::stateChanged, this, [this](TouchControl::State, const QString&) {
        m_rpc->broadcast(QStringLiteral("touch"), touchSnapshot());
    });

    m_energy = new EnergyRecorder(m_rpc, this);
    m_energy->start();
    connect(m_sensors, &SensorSource::updated, this, [this](const SensorSnapshot& s) {
        m_snap = s;
        m_energy->sample(s, QDateTime::currentDateTime());
        if (m_sensorStreaming)
            m_rpc->broadcast(QStringLiteral("sensors"), sensorSnapshot());
    });

    connect(m_updates, &UpdateChecker::updateAvailable, this,
            [this](const QString& version, const QString& url) {
                m_rpc->broadcast(QStringLiteral("update"),
                                 QJsonObject{ { QStringLiteral("state"), QStringLiteral("available") },
                                              { QStringLiteral("version"), version },
                                              { QStringLiteral("url"), url } });
            });
    connect(m_updates, &UpdateChecker::upToDate, this, [this](const QString& version) {
        m_rpc->broadcast(QStringLiteral("update"),
                         QJsonObject{ { QStringLiteral("state"), QStringLiteral("current") },
                                      { QStringLiteral("version"), version } });
    });
    connect(m_updates, &UpdateChecker::checkFailed, this, [this](const QString& err) {
        m_rpc->broadcast(QStringLiteral("update"),
                         QJsonObject{ { QStringLiteral("state"), QStringLiteral("failed") },
                                      { QStringLiteral("error"), err } });
    });
}

void Api::appendDdcLog(const QString& line)
{
    m_ddcLog.append(line);
    while (m_ddcLog.size() > kDdcLogLines)
        m_ddcLog.removeFirst();
    m_rpc->broadcast(QStringLiteral("ddcLog"), QJsonObject{ { QStringLiteral("line"), line } });
}

// A read is a fixed, state-free query, and a set is one of the selectors in
// proto/Commands.h that were verified against the panel. The user moving the
// slider is the approval WriteGate asks for; every exchange is still logged.
bool Api::readScreenParams(QString& error)
{
    const QString path = m_device->state().path;
    const Exchange ex = WriteGate::exchange(path, buildScreenParamsQuery(),
                                            Confirmation::approve(QStringLiteral("get screen params")),
                                            kScreenReplyMs);
    const auto params = ex.ok ? parseScreenParams(ex.rx) : std::nullopt;
    if (!params) {
        error = ex.error.isEmpty() ? QStringLiteral("the panel did not answer the parameter query")
                                   : ex.error;
        m_screenError = error;
        return false;
    }
    m_screen = params;
    m_screenError.clear();
    return true;
}

bool Api::setScreenParam(const QString& field, int value, QString& error)
{
    const EdgeDevice::State st = m_device->state();
    if (!st.present || !st.accessible) {
        error = QStringLiteral("the panel's HID interface is not available");
        return false;
    }
    if (value < 0 || value > 100) {
        error = QStringLiteral("'value' must be 0..100");
        return false;
    }
    // Backlight and contrast mirror VCP 0x10/0x12 and stay on DDC, where the
    // rest of the app already caches and profiles them.
    if (field != QLatin1String("brightness")) {
        error = QStringLiteral("'field' must be brightness");
        return false;
    }
    const Exchange ex = WriteGate::exchange(
        st.path, buildSetScreenParam(screen::kBrightness, uint8_t(value)),
        Confirmation::approve(QStringLiteral("set screen %1 %2").arg(field).arg(value)),
        kScreenReplyMs);
    if (!ex.ok) {
        error = ex.error.isEmpty() ? QStringLiteral("the panel did not acknowledge the change")
                                   : ex.error;
        return false;
    }
    // Re-read so the cache holds what the panel settled on, not what was asked.
    QString readErr;
    if (!readScreenParams(readErr) && m_screen)
        m_screen->brightness = value;
    m_rpc->broadcast(QStringLiteral("screen"), screenSnapshot());
    return true;
}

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
        { QStringLiteral("displayMode"), m_displayMode },
        { QStringLiteral("evdev"), m_evdev ? m_evdev->state() : QJsonObject{} },
        { QStringLiteral("x11"), TouchControl::isX11() },
        { QStringLiteral("gnomeMapping"), m_gnomeMapped },
    };
}

bool Api::agentOwnsTouch() const
{
    // Theme mode with the digitizer grabbed, or (Tier 3 X11) Ripple mode with
    // the device floated.
    return (m_evdev && m_evdev->grabbed()) || int(TouchControl::mode()) == 3;
}

void Api::setDisplayMode(const QString& mode, quint64 owner)
{
    const QString m = mode == QLatin1String("theme") ? mode : QStringLiteral("desktop");
    m_stageOwner = m == QLatin1String("theme") ? owner : 0;
    if (m == m_displayMode)
        return;
    m_displayMode = m;
    if (m_evdev)
        m_evdev->setOwned(m == QLatin1String("theme"));
    if (m_fence)
        m_fence->setActive(m == QLatin1String("theme"));
    if (m != QLatin1String("theme")) {
        m_gestures.reset();
        m_lockedContacts.clear();
    }
    m_rpc->broadcast(QStringLiteral("mode"), QJsonObject{ { QStringLiteral("mode"), m_displayMode } });
    m_rpc->broadcast(QStringLiteral("touch"), touchSnapshot());
}

// GNOME maps a touchscreen to a monitor through a relocatable schema keyed by
// the controller's USB id; the value is the monitor's [vendor, product,
// serial] as Mutter reports them. Unset, desktop touch spans every monitor.
// Written once per identity, asynchronously (not a hot path).
void Api::ensureGnomeTouchMapping()
{
    if (!qEnvironmentVariable("XDG_CURRENT_DESKTOP").contains(QLatin1String("GNOME"), Qt::CaseInsensitive))
        return;
    const QJsonObject e = m_edge->snapshot();
    if (!e.value(QStringLiteral("found")).toBool())
        return;
    const auto q = [](const QString& s) { return QStringLiteral("'%1'").arg(QString(s).replace(QLatin1Char('\''), QStringLiteral("\\'"))); };
    const QString value = QStringLiteral("[%1, %2, %3]").arg(q(e.value(QStringLiteral("vendor")).toString()),
                                                            q(e.value(QStringLiteral("product")).toString()),
                                                            q(e.value(QStringLiteral("serial")).toString()));
    if (value == m_gnomeMapped)
        return;
    const QString schema = QStringLiteral("org.gnome.desktop.peripherals.touchscreen:/org/gnome/desktop/peripherals/touchscreens/27c0:0859/");
    auto* get = new QProcess(this);
    connect(get, &QProcess::finished, this, [this, get, schema, value](int code, QProcess::ExitStatus) {
        get->deleteLater();
        const QString cur = QString::fromUtf8(get->readAllStandardOutput()).trimmed();
        if (code == 0 && cur == value) {
            m_gnomeMapped = value;
            return;
        }
        auto* set = new QProcess(this);
        connect(set, &QProcess::finished, this, [this, set, value](int c, QProcess::ExitStatus) {
            set->deleteLater();
            if (c == 0) {
                m_gnomeMapped = value;
                m_rpc->broadcast(QStringLiteral("touch"), touchSnapshot());
            }
        });
        spawn::start(*set, QStringLiteral("gsettings"), { QStringLiteral("set"), schema, QStringLiteral("output"), value });
    });
    spawn::start(*get, QStringLiteral("gsettings"), { QStringLiteral("get"), schema, QStringLiteral("output") });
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

namespace {

QJsonObject gpuJson(const GpuInfo& g)
{
    return QJsonObject{ { QStringLiteral("id"), g.id },
                        { QStringLiteral("name"), g.name },
                        { QStringLiteral("source"), g.source },
                        { QStringLiteral("utilPct"), g.utilPct },
                        { QStringLiteral("tempC"), g.tempC },
                        { QStringLiteral("memUsedGiB"), g.memUsedGiB },
                        { QStringLiteral("memTotalGiB"), g.memTotalGiB },
                        { QStringLiteral("powerW"), g.powerW },
                        { QStringLiteral("clockMHz"), g.clockMHz },
                        { QStringLiteral("memClockMHz"), g.memClockMHz },
                        { QStringLiteral("fanPct"), g.fanPct } };
}

} // namespace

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

// The list changed: tell the tiles (and the D-Bus service) at once rather
// than at the next sensor poll.
void Api::notificationsChanged()
{
    m_snap.notifications = m_sensors->notifications();
    m_rpc->broadcast(QStringLiteral("notifications"),
                     QJsonObject{ { QStringLiteral("notifications"), notificationsJson(m_snap.notifications) },
                                  { QStringLiteral("active"), m_sensors->notificationsActive() } });
    if (m_sensorStreaming)
        m_rpc->broadcast(QStringLiteral("sensors"), sensorSnapshot());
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

void Api::setTouchStreaming(bool on)
{
    if (on == m_touchStreaming)
        return;
    if (on) {
        // Connected once, when the reader is made: Qt refuses UniqueConnection
        // for a lambda, so the old per-start connect never connected at all
        // and XI2 touches never reached onTouchPoint on X11.
        if (!m_touchStream) {
            m_touchStream = new TouchEventSource(this);
            connect(m_touchStream, &TouchEventSource::touch, this,
                    [this](int id, TouchEventSource::Phase phase, double nx, double ny) {
                        onTouchPoint(id, int(phase), nx, ny);
                    });
        }
        m_touchStreaming = m_touchStream->start();
    } else {
        if (m_touchStream)
            m_touchStream->stop();
        m_touchStreaming = false;
    }
}

// A profile is a snapshot of everything the panel is set to right now. Only
// values the panel actually reported are captured: writing back a placeholder
// would be worse than leaving the setting alone.
// The preset that makes RGB gain writable. On this panel it is "User 1"; the
// design called the same idea "Custom". Matched by label because the code
// differs between panels.
bool Api::isUserPreset(int presetCode) const
{
    if (presetCode < 0)
        return false;
    const VcpFeature* f = m_caps.find(0x14);
    if (!f)
        return false;
    for (const VcpValue& v : f->values) {
        if (v.code != presetCode)
            continue;
        std::string label = v.label;
        std::transform(label.begin(), label.end(), label.begin(),
                       [](unsigned char c) { return char(std::tolower(c)); });
        return label.rfind("user", 0) == 0;
    }
    return false;
}

QJsonObject Api::captureProfile() const
{
    QJsonObject vcp;
    for (auto it = m_vcp.constBegin(); it != m_vcp.constEnd(); ++it) {
        if (it->current < 0)
            continue;
        // Power and input source are deliberately not captured. Restoring a
        // profile should not blank the panel because it happened to be blanked
        // when you saved, and should not move the input to a socket you are no
        // longer plugged into, which would black the panel out with no obvious
        // way back. The design's own list of what a profile stores names
        // neither of them.
        if (it.key() == 0xD6 || it.key() == 0x60)
            continue;
        // Gain only means anything under the user preset. Storing it from any
        // other preset records the preset's own numbers and implies they can be
        // restored, which they cannot.
        if ((it.key() == 0x16 || it.key() == 0x18 || it.key() == 0x1A)
            && !isUserPreset(m_vcp.value(0x14).current))
            continue;
        vcp.insert(QStringLiteral("%1").arg(it.key(), 2, 16, QLatin1Char('0')), it->current);
    }
    QJsonArray matrix;
    for (double d : TouchControl::matrix())
        matrix.append(d);

    return QJsonObject{
        { QStringLiteral("vcp"), vcp },
        { QStringLiteral("touchMode"), touchSnapshot().value(QStringLiteral("mode")) },
        { QStringLiteral("matrix"), matrix },
        { QStringLiteral("savedAt"), QDateTime::currentDateTimeUtc().toString(Qt::ISODate) },
    };
}

// Picture values the panel supports but the agent has not read back yet.
// Saving a profile in that window would write a file that silently restores
// only part of your settings, which is worse than refusing.
QStringList Api::missingPictureValues() const
{
    QStringList missing;
    for (int code : kPictureCodes) {
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code)))
            continue;   // this panel does not have it, so it is not missing
        const auto it = m_vcp.constFind(code);
        if (it == m_vcp.constEnd() || it->current < 0)
            missing << QStringLiteral("0x%1").arg(code, 2, 16, QLatin1Char('0'));
    }
    return missing;
}

// The one-line summary the profile list shows: brightness, preset, touch mode.
QString Api::profileSummary(const QJsonObject& body) const
{
    const QJsonObject vcp = body.value(QStringLiteral("vcp")).toObject();
    QStringList bits;
    if (vcp.contains(QStringLiteral("10")))
        bits << QString::number(vcp.value(QStringLiteral("10")).toInt());
    if (vcp.contains(QStringLiteral("14"))) {
        const int code = vcp.value(QStringLiteral("14")).toInt();
        QString label = QStringLiteral("preset 0x%1").arg(code, 2, 16, QLatin1Char('0'));
        if (const VcpFeature* f = m_caps.find(0x14))
            for (const VcpValue& v : f->values)
                if (v.code == code)
                    label = QString::fromStdString(v.label);
        bits << label;
    }
    const QString mode = body.value(QStringLiteral("touchMode")).toString();
    if (!mode.isEmpty())
        bits << mode;
    return bits.join(QStringLiteral(" · "));
}

QJsonObject Api::rulesSnapshot() const
{
    QJsonObject o = rules::toJson(m_rules);
    o.insert(QStringLiteral("watching"), m_focus && m_focus->running());
    o.insert(QStringLiteral("path"), rules::path());
    o.insert(QStringLiteral("focused"), focusSnapshot());
    if (!m_ruleAppliedProfile.isEmpty())
        o.insert(QStringLiteral("appliedProfile"), m_ruleAppliedProfile);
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

namespace {

QJsonObject colorJson(const std::vector<ColorDevice>& devices)
{
    const ColorDevice* edge = findEdge(devices);
    if (!edge) {
        return QJsonObject{
            { QStringLiteral("available"), !devices.empty() },
            { QStringLiteral("reason"), devices.empty()
                  ? QStringLiteral("colord is not running, or colormgr is not installed")
                  : QStringLiteral("colord does not know this panel as a display device") },
        };
    }
    QJsonArray profiles;
    for (const IccProfile& pr : edge->profiles)
        profiles.append(QJsonObject{
            { QStringLiteral("id"), QString::fromStdString(pr.id) },
            { QStringLiteral("filename"), QString::fromStdString(pr.filename) },
            { QStringLiteral("autoEdid"), pr.isAutoEdid() },
        });
    const IccProfile* def = edge->defaultProfile();
    return QJsonObject{
        { QStringLiteral("available"), true },
        { QStringLiteral("deviceId"), QString::fromStdString(edge->deviceId) },
        { QStringLiteral("model"), QString::fromStdString(edge->model) },
        { QStringLiteral("output"), QString::fromStdString(edge->xrandrName) },
        { QStringLiteral("profiles"), profiles },
        { QStringLiteral("defaultProfile"),
          def ? QString::fromStdString(def->filename) : QString() },
        // The design locks gain "while a profile is bound". colord binds an
        // automatic EDID profile to every display, so only a real measured
        // profile counts, or gain would be locked on a panel nobody calibrated.
        { QStringLiteral("calibrated"), edge->hasCalibration() },
    };
}

} // namespace

void Api::refreshColor()
{
    if (m_colorPending)
        return;
    m_colorPending = true;
    readColorDevicesAsync(this, [this](std::vector<ColorDevice> devices) {
        m_colorPending = false;
        const QJsonObject next = colorJson(devices);
        if (next != m_color) {
            m_color = next;
            m_rpc->broadcast(QStringLiteral("color"), m_color);
        }
    });
}

void Api::setRulesActive(bool on)
{
    if (on) {
        if (!m_focus) {
            m_focus = new FocusWatcher(this);
            connect(m_focus, &FocusWatcher::focusChanged, this, &Api::onFocusChanged);
        }
        if (!m_focus->running() && !m_focus->start())
            return;
        m_focused = m_focus->current();
    } else if (m_focus) {
        m_focus->stop();
        m_ruleAppliedProfile.clear();
        m_profileBeforeRule.clear();
    }
}

void Api::onFocusChanged(const WindowInfo& win)
{
    m_focused = win;
    m_rpc->broadcast(QStringLiteral("focus"), focusSnapshot());
    if (!m_rules.enabled)
        return;

    const RuleMatch m = evaluateRules(win, m_rules.rules,
                                      m_rules.fallbackProfile.toStdString());

    QString target = QString::fromStdString(m.profile);
    if (target.isEmpty()) {
        // Nothing matched and no fallback. Put back whatever was active before
        // a rule last took over, if asked to, and otherwise leave it alone.
        if (m_rules.restoreOnUnfocus && !m_ruleAppliedProfile.isEmpty()
            && !m_profileBeforeRule.isEmpty()) {
            target = m_profileBeforeRule;
            m_ruleAppliedProfile.clear();
            m_profileBeforeRule.clear();
        } else {
            return;
        }
    } else if (m.matched && m_ruleAppliedProfile.isEmpty()) {
        m_profileBeforeRule = profiles::active();
    }

    if (target == profiles::active())
        return;   // already there; do not churn the panel
    if (!profiles::exists(target))
        return;

    QJsonObject result;
    QString error;
    // The same path a click takes, so a rule cannot apply a profile differently
    // from the UI.
    applyProfile(target, result, error);
    m_ruleAppliedProfile = m.matched ? target : QString();
    m_rpc->broadcast(QStringLiteral("rules"), rulesSnapshot());
}

bool Api::applyProfile(const QString& name, QJsonObject& result, QString& error)
{
    if (!profiles::exists(name)) {
        error = QStringLiteral("no profile called '%1'").arg(name);
        return false;
    }
    const QJsonObject body = profiles::load(name);

    int written = 0;
    int skipped = 0;
    const QJsonObject vcp = body.value(QStringLiteral("vcp")).toObject();
    if (m_ddcReady) {
        auto cached = [this](int code) {
            const auto it = m_vcp.constFind(code);
            return it == m_vcp.constEnd() ? -1 : it->current;
        };
        auto wanted = [&vcp](int code) {
            const QString key = QStringLiteral("%1").arg(code, 2, 16, QLatin1Char('0'));
            return vcp.contains(key) ? vcp.value(key).toInt() : -1;
        };

        // Selecting a colour preset resets this panel's RGB gain, even when the
        // preset selected is the one already active. Rewriting it unconditionally
        // destroyed the user's gain values on the first profile apply. So the
        // preset is only written when it actually differs.
        const int wantPreset = wanted(0x14);
        if (wantPreset >= 0 && m_caps.has(0x14)) {
            if (wantPreset != cached(0x14)) {
                m_ddc->setVcp(0x14, quint16(wantPreset));
                ++written;
            } else {
                ++skipped;
            }
        }

        for (int code : { 0x10, 0x12, 0x87 }) {
            const int v = wanted(code);
            if (v < 0 || (!m_caps.features.empty() && !m_caps.has(uint8_t(code))))
                continue;
            m_ddc->setVcp(quint8(code), quint16(v));
            ++written;
        }

        // Gain is only writable while the user preset is selected; under any
        // other preset the panel silently ignores the write and keeps the
        // preset's own values. Attempting it anyway would log a success that
        // did not happen.
        const bool userPreset = isUserPreset(wantPreset >= 0 ? wantPreset : cached(0x14));
        for (int code : { 0x16, 0x18, 0x1A }) {
            const int v = wanted(code);
            if (v < 0 || (!m_caps.features.empty() && !m_caps.has(uint8_t(code))))
                continue;
            if (!userPreset) { ++skipped; continue; }
            m_ddc->setVcp(quint8(code), quint16(v));
            ++written;
        }

        // Read back rather than trusting the writes. --noverify is on for speed,
        // so without this the cache would show what we asked for instead of what
        // the panel did.
        for (int code : { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 })
            if (m_caps.features.empty() || m_caps.has(uint8_t(code)))
                m_ddc->getVcp(quint8(code));
    }

    const QString mode = body.value(QStringLiteral("touchMode")).toString();
    bool touchOk = true;
    if (!mode.isEmpty()) {
        static const QMap<QString, int> kModes{ { QStringLiteral("off"), 0 },
                                                { QStringLiteral("main-cursor"), 1 },
                                                { QStringLiteral("own-pointer"), 2 },
                                                { QStringLiteral("ripple"), 3 } };
        if (kModes.contains(mode)) {
            touchOk = m_touch->setMode(TouchControl::Mode(kModes.value(mode)));
            if (touchOk) {
                settings::saveTouchMode(kModes.value(mode));
                syncTouchStreaming();
            }
        }
    }

    const QJsonArray matrix = body.value(QStringLiteral("matrix")).toArray();
    bool matrixOk = true;
    if (matrix.size() == 9) {
        QList<double> m;
        for (const QJsonValue& v : matrix)
            m.append(v.toDouble());
        matrixOk = TouchControl::setMatrix(m);
    }

    profiles::setActive(name);
    result = QJsonObject{ { QStringLiteral("name"), name },
                          { QStringLiteral("vcpWritten"), written },
                          { QStringLiteral("vcpSkipped"), skipped },
                          { QStringLiteral("ddcReady"), m_ddcReady },
                          { QStringLiteral("touchApplied"), touchOk },
                          { QStringLiteral("matrixApplied"), matrixOk } };
    m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("active"), name } });
    return true;
}

void Api::onTouchPoint(int id, int phase, double nx, double ny, qint64 tMs)
{
    static const char* kPhase[] = { "begin", "update", "end" };
    // Native panel coordinates to the screen as it is turned (portrait Edge).
    touchrot::toScreen(m_edgeTransform, nx, ny);
    const bool begin = phase == 0;
    const bool end = phase == 2;
    const bool owned = agentOwnsTouch();
    // Contacts are pushed to clients only when someone has a use for them: the
    // stage in Theme mode, the ripple overlay, or an explicit subscriber.
    const bool publish = owned || m_subs.active(kTouchTopic);
    const auto send = [&](bool locked) {
        if (!publish)
            return;
        QJsonObject o{ { QStringLiteral("id"), id },
                       { QStringLiteral("phase"), QLatin1String(kPhase[phase]) },
                       { QStringLiteral("nx"), nx },
                       { QStringLiteral("ny"), ny } };
        if (locked)
            o.insert(QStringLiteral("locked"), true);
        m_rpc->broadcast(QStringLiteral("touch.point"), o);
    };

    // Lock zone, judged on where the contact STARTED: a palm that lands in the
    // reserved band and then slides out is still the palm you asked to ignore.
    // It can only drop a touch while the agent owns the device.
    if (owned && begin && touchcfg::inLockZone(m_touchCfg.lockZone, nx, ny))
        m_lockedContacts.insert(id);
    if (m_lockedContacts.contains(id)) {
        if (end)
            m_lockedContacts.remove(id);
        send(true);
        return;
    }

    // Gestures only while the agent owns touch: in Desktop mode the same
    // contact is also a click on the desktop, and acting on both would be wrong.
    if (owned && m_touchCfg.gesturesEnabled) {
        // Kernel event time when we have it (B4): a stalled loop must not turn
        // a tap into a long press.
        const qint64 now = tMs >= 0 ? tMs : QDateTime::currentMSecsSinceEpoch();
        if (begin)
            m_gestures.begin(id, nx, ny, now);
        else if (end) {
            if (const Gesture g = m_gestures.end(id, now)) {
                const QString name = QString::fromStdString(g.name());
                const QString action = m_touchCfg.bindings.value(name);
                m_rpc->broadcast(QStringLiteral("gesture"),
                                 QJsonObject{ { QStringLiteral("gesture"), name },
                                              { QStringLiteral("contacts"), g.contacts },
                                              { QStringLiteral("action"), action } });
                if (!action.isEmpty() && action != QLatin1String("none"))
                    runGestureAction(action);
            }
        } else
            m_gestures.update(id, nx, ny, now);
    }
    send(false);
}

QJsonObject Api::pagesSnapshot() const
{
    QJsonObject o = m_pages;
    o.insert(QStringLiteral("rev"), m_pagesRev);
    return o;
}

bool Api::commitPages(const QJsonObject& doc, QString& error)
{
    QJsonObject n = pages::normalise(doc);
    n.remove(QStringLiteral("rev"));
    if (!pages::validate(n, &error))
        return false;
    if (!pages::save(n, &error))
        return false;
    m_pages = n;
    ++m_pagesRev;
    m_rpc->broadcast(QStringLiteral("pages"), pagesSnapshot());
    return true;
}

void Api::stepPage(int delta)
{
    // Paging stays inside the running profile.
    const QStringList list = pages::runningPages(m_pages);
    if (list.isEmpty())
        return;
    const int cur = int(list.indexOf(m_pages.value(QStringLiteral("active")).toString()));
    if (list.size() < 2 && cur >= 0)
        return;
    // From a page outside the profile, the first step lands on its first page.
    const int next = cur < 0 ? 0 : int(((cur + delta) % list.size() + list.size()) % list.size());
    QJsonObject doc = m_pages;
    doc.insert(QStringLiteral("active"), list.at(next));
    QString err;
    commitPages(doc, err);
}

void Api::runGestureAction(const QString& action)
{
    auto stepBrightness = [this](int delta) {
        const auto it = m_vcp.constFind(0x10);
        if (it == m_vcp.constEnd() || it->current < 0 || !m_ddcReady)
            return;
        const int max = it->max > 0 ? it->max : 100;
        const int next = std::clamp(it->current + delta, 0, max);
        if (next != it->current) {
            m_ddc->setVcp(0x10, quint16(next));
            if (m_auto)
                m_auto->manualOverride();
        }
    };

    if (action == QLatin1String("brightness-up")) { stepBrightness(+10); return; }
    if (action == QLatin1String("brightness-down")) { stepBrightness(-10); return; }

    if (action == QLatin1String("blank-toggle")) {
        const auto it = m_vcp.constFind(0xD6);
        const bool blanked = it != m_vcp.constEnd() && it->current != 1;
        if (m_ddcReady)
            m_ddc->setVcp(0xD6, blanked ? 0x01 : 0x05);
        return;
    }

    if (action == QLatin1String("profile-next") || action == QLatin1String("profile-previous")) {
        const QStringList names = profiles::list();
        if (names.isEmpty())
            return;
        const int cur = int(names.indexOf(profiles::active()));
        const int step = action == QLatin1String("profile-next") ? 1 : -1;
        // Wraps, and starts from the first profile when none is active.
        const int next = cur < 0 ? 0 : ((cur + step) % names.size() + names.size()) % names.size();
        QJsonObject result;
        QString error;
        applyProfile(names.at(next), result, error);
        return;
    }

    if (action == QLatin1String("dashboard-page-next")) { stepPage(+1); return; }
    if (action == QLatin1String("dashboard-page-previous")) { stepPage(-1); return; }
    if (action.startsWith(QLatin1String("media-"))) {
        QString err;
        m_sensors->mediaControl(action.mid(6), &err);
        return;
    }

    // The dashboard lives in the UI process, so these are relayed rather than
    // done here. The agent owns devices, not windows.
    if (action.startsWith(QLatin1String("dashboard")))
        m_rpc->broadcast(QStringLiteral("ui.action"),
                         QJsonObject{ { QStringLiteral("action"), action } });
}

// The raw stream feeds the ripple overlay, gestures and the lock zone. Any of
// them wanting it is reason enough to run it.
void Api::syncTouchStreaming()
{
    // The lock zone only matters while ripple runs, so it adds nothing here
    // (B12). Any connection subscribed to touch also keeps the reader up.
    const bool ripple = int(TouchControl::mode()) == 3;
    const bool wanted = ripple || m_touchCfg.gesturesEnabled || m_subs.active(kTouchTopic);
    // The evdev reader is the source whenever the digitizer is readable; XI2
    // remains only as the Tier 3 fallback on X11 without access to the node.
    const bool evdev = m_evdev && m_evdev->isOpen();
    setTouchStreaming(wanted && !evdev && TouchControl::isX11());
    if (evdev)
        m_touchStreaming = true;
    if (!wanted) {
        m_gestures.reset();
        m_lockedContacts.clear();
    }
}

void Api::syncSensorStreaming()
{
    const bool on = m_subs.active(kSensorsTopic);
    m_sensorStreaming = on;
    if (on)
        m_sensors->start(m_subs.interval(kSensorsTopic, kSensorMinMs, kSensorMaxMs, kSensorDefaultMs));
    else
        m_sensors->stop();
}

void Api::onClientGone(quint64 client)
{
    // The stage's UI went away: nothing on the panel can receive touch any
    // more, so hand it back to the desktop.
    if (client == m_stageOwner && m_displayMode == QLatin1String("theme"))
        setDisplayMode(QStringLiteral("desktop"), 0);
    m_procClients.remove(client);
    m_sensors->setProcessesWanted(!m_procClients.isEmpty());
    const auto affected = m_subs.dropClient(client);
    if (affected.count(kSensorsTopic))
        syncSensorStreaming();
    if (affected.count(kTouchTopic))
        syncTouchStreaming();
}

QJsonObject Api::touchConfigSnapshot() const
{
    QJsonObject o = touchcfg::toJson(m_touchCfg);
    QJsonObject acts;
    const auto all = touchcfg::actions();
    for (auto it = all.constBegin(); it != all.constEnd(); ++it)
        acts.insert(it.key(), it.value());
    o.insert(QStringLiteral("availableActions"), acts);
    o.insert(QStringLiteral("streaming"), m_touchStreaming);
    // The lock zone can only drop a touch while the agent owns the device.
    o.insert(QStringLiteral("lockZoneEffective"), agentOwnsTouch());
    o.insert(QStringLiteral("evdev"), m_evdev ? m_evdev->isOpen() : false);
    o.insert(QStringLiteral("path"), touchcfg::path());
    return o;
}

void Api::registerMethods()
{
    m_rpc->addMethod(QStringLiteral("system.info"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = systemSnapshot();
        return true;
    });

    // One call the UI makes on connect, so a reconnect repaints correctly
    // without a burst of round trips.
    m_rpc->addMethod(QStringLiteral("state.all"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = QJsonObject{ { QStringLiteral("system"), systemSnapshot() },
                         { QStringLiteral("device"), deviceSnapshot() },
                         { QStringLiteral("ddc"), ddcSnapshot() },
                         { QStringLiteral("screen"), screenSnapshot() },
                         { QStringLiteral("touch"), touchSnapshot() },
                         { QStringLiteral("sensors"), sensorSnapshot() },
                         { QStringLiteral("rules"), rulesSnapshot() },
                         { QStringLiteral("color"), colorSnapshot() },
                         { QStringLiteral("touchConfig"), touchConfigSnapshot() },
                         { QStringLiteral("display"), m_edge->snapshot() },
                         { QStringLiteral("autoBrightness"), m_auto->toJson() },
                         { QStringLiteral("pages"), pagesSnapshot() } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("device.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = deviceSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("screen.state"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        // `refresh` re-queries the panel, for a change made from its own menu.
        if (p.value(QStringLiteral("refresh")).toBool() && m_device->state().accessible) {
            QString err;
            readScreenParams(err);
        }
        r = screenSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("screen.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString field = p.value(QStringLiteral("field")).toString();
        if (!setScreenParam(field, p.value(QStringLiteral("value")).toInt(-1), e))
            return false;
        r = screenSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = ddcSnapshot();
        return true;
    });

    // Every monitor that answers DDC/CI, so setups without an Edge (or with
    // more than one monitor) can choose which one the Picture controls drive.
    m_rpc->addMethod(QStringLiteral("ddc.monitors"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray list;
        for (const DdcMonitor& m : m_ddc->monitors())
            list.append(ddcMonitorJson(m));
        r = QJsonObject{ { QStringLiteral("monitors"), list },
                         { QStringLiteral("target"), m_ddc->target() },
                         { QStringLiteral("current"), m_ddc->current().bus < 0 ? QString() : m_ddc->current().key() } };
        return true;
    });

    // {key: "mfg:model:serial"} or {key: ""} for automatic (the Edge, else
    // the first monitor). {redetect: true} scans again first.
    m_rpc->addMethod(QStringLiteral("ddc.target"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString key = p.value(QStringLiteral("key")).toString();
        if (key.size() > 200) { e = QStringLiteral("key too long"); return false; }
        QSettings().setValue(QStringLiteral("ddc/target"), key);
        m_ddc->setTarget(key);
        if (p.value(QStringLiteral("redetect")).toBool())
            m_ddc->redetect();
        r = ddcSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.get"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const int code = p.value(QStringLiteral("code")).toInt(-1);
        if (code < 0 || code > 255) { e = QStringLiteral("'code' must be 0..255"); return false; }
        m_ddc->getVcp(quint8(code));
        r.insert(QStringLiteral("queued"), true);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const int code = p.value(QStringLiteral("code")).toInt(-1);
        const int value = p.value(QStringLiteral("value")).toInt(-1);
        if (code < 0 || code > 255) { e = QStringLiteral("'code' must be 0..255"); return false; }
        if (value < 0 || value > 65535) { e = QStringLiteral("'value' out of range"); return false; }
        // Refuse a write the panel never advertised rather than letting ddcutil
        // fail slowly for every slider drag.
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code))) {
            e = QStringLiteral("this panel does not advertise VCP 0x%1")
                    .arg(code, 2, 16, QLatin1Char('0'));
            return false;
        }
        m_ddc->setVcp(quint8(code), quint16(value));
        if (code == 0x10 && m_auto)
            m_auto->manualOverride();
        r.insert(QStringLiteral("queued"), true);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("autoBrightness.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = m_auto->toJson();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("autoBrightness.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_auto->set(p, &e))
            return false;
        r = m_auto->toJson();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("autoBrightness.resume"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        m_auto->resume();
        r = m_auto->toJson();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.restoreDefaults"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const QString scope = p.value(QStringLiteral("scope")).toString(QStringLiteral("factory"));
        int code = kRestoreFactory;
        if (scope == QLatin1String("brightness")) code = kRestoreBrightness;
        else if (scope == QLatin1String("color")) code = kRestoreColor;
        else if (scope != QLatin1String("factory")) {
            e = QStringLiteral("scope must be factory, brightness or color");
            return false;
        }
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code))) {
            e = QStringLiteral("this panel cannot restore that group");
            return false;
        }
        m_ddc->setVcp(quint8(code), 1);
        // The panel moves several values at once, so re-read rather than
        // guessing what it landed on.
        for (int c : { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 })
            m_ddc->getVcp(quint8(c));
        r.insert(QStringLiteral("scope"), scope);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("mode.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = QJsonObject{ { QStringLiteral("mode"), m_displayMode } };
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pointer.fence"), [this](const QJsonObject&, QJsonObject& r, QString& e) {
        if (!m_fence) { e = QStringLiteral("not ready"); return false; }
        r = m_fence->snapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pointer.fence.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!p.value(QStringLiteral("enabled")).isBool()) {
            e = QStringLiteral("enabled (true or false) is required");
            return false;
        }
        if (!m_fence) { e = QStringLiteral("not ready"); return false; }
        m_fence->setEnabled(p.value(QStringLiteral("enabled")).toBool());
        r = m_fence->snapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("mode.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString m = p.value(QStringLiteral("mode")).toString();
        if (m != QLatin1String("theme") && m != QLatin1String("desktop")) {
            e = QStringLiteral("'mode' must be theme or desktop");
            return false;
        }
        setDisplayMode(m, m_rpc->currentClient());
        r = QJsonObject{ { QStringLiteral("mode"), m_displayMode } };
        return true;
    });
    // For a keyboard shortcut or a script: asks the UI to switch. The UI owns
    // the dashboard window and answers with mode.set, so the agent never
    // grabs touch with nothing on the panel to receive it.
    m_rpc->addMethod(QStringLiteral("mode.toggle"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Optional explicit target: {mode:"theme"|"desktop"}.
        QString want = p.value(QStringLiteral("mode")).toString();
        if (!want.isEmpty() && want != QLatin1String("theme") && want != QLatin1String("desktop")) {
            e = QStringLiteral("'mode' must be theme or desktop");
            return false;
        }
        // A plain toggle is what the Alt+` shortcut sends, once per press and
        // again for every key repeat while it is held; the UI tells a press
        // from a hold by that rhythm, so it gets told this was a toggle.
        const bool toggle = want.isEmpty();
        if (toggle)
            want = m_displayMode == QLatin1String("theme") ? QStringLiteral("desktop") : QStringLiteral("theme");
        m_rpc->broadcast(QStringLiteral("ui.action"),
                         QJsonObject{ { QStringLiteral("action"), QStringLiteral("mode-request") },
                                      { QStringLiteral("mode"), want },
                                      { QStringLiteral("toggle"), toggle } });
        r = QJsonObject{ { QStringLiteral("requested"), want } };
        return true;
    });
    // The page menu on the panel (what a held Alt+` shows), for the CLI and
    // for other shortcuts: {show: true|false}, default true.
    m_rpc->addMethod(QStringLiteral("pages.menu"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        const bool show = p.value(QStringLiteral("show")).toBool(true);
        m_rpc->broadcast(QStringLiteral("ui.action"),
                         QJsonObject{ { QStringLiteral("action"), QStringLiteral("page-menu") },
                                      { QStringLiteral("show"), show } });
        r = QJsonObject{ { QStringLiteral("show"), show } };
        return true;
    });
    m_rpc->addMethod(QStringLiteral("touch.calibration"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (p.contains(QStringLiteral("matrix"))) {
            const QJsonArray a = p.value(QStringLiteral("matrix")).toArray();
            if (a.size() != 9) { e = QStringLiteral("'matrix' must have 9 numbers"); return false; }
            std::array<double, 9> m{};
            QVariantList store;
            for (int i = 0; i < 9; ++i) {
                m[size_t(i)] = a[i].toDouble();
                store << m[size_t(i)];
            }
            m_evdev->setCalibration(m);
            QSettings().setValue(QStringLiteral("touch/evdevMatrix"), store);
        }
        QJsonArray out;
        for (double v : m_evdev->calibration())
            out.append(v);
        r = QJsonObject{ { QStringLiteral("matrix"), out } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = touchSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setMode"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("mode")).toString();
        int idx = -1;
        if (name == QLatin1String("off")) idx = 0;
        else if (name == QLatin1String("main-cursor")) idx = 1;
        else if (name == QLatin1String("own-pointer")) idx = 2;
        else if (name == QLatin1String("ripple")) idx = 3;
        else { e = QStringLiteral("mode must be off, main-cursor, own-pointer or ripple"); return false; }

        if (!m_touch->setMode(TouchControl::Mode(idx))) {
            e = QStringLiteral("could not apply the mode (xinput failed)");
            return false;
        }
        settings::saveTouchMode(idx);
        // Ripple mode floats the digitizer, which is the only mode where the
        // agent sees touches before any pointer does.
        syncTouchStreaming();
        r = touchSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.probe"), [](const QJsonObject&, QJsonObject& r, QString&) {
        const TouchReport rep = TouchProbe::run();
        QJsonArray ifaces;
        for (const auto& i : rep.interfaces)
            ifaces.append(QJsonObject{
                { QStringLiteral("hidId"), QString::fromStdString(i.hidId) },
                { QStringLiteral("driver"), QString::fromStdString(i.driver) },
                { QStringLiteral("inputName"), QString::fromStdString(i.inputName) },
                { QStringLiteral("eventNode"), QString::fromStdString(i.eventNode) },
                { QStringLiteral("descriptorBytes"), int(i.descriptorBytes) },
                { QStringLiteral("fingerCollections"), i.fingerCollections },
                { QStringLiteral("contactCountMax"), i.contactCountMax },
                { QStringLiteral("configReportId"), i.configReportId } });
        QJsonArray xdevs;
        for (const auto& x : rep.xdevices)
            xdevs.append(QJsonObject{
                { QStringLiteral("id"), x.id },
                { QStringLiteral("name"), QString::fromStdString(x.name) },
                { QStringLiteral("eventNode"), QString::fromStdString(x.eventNode) },
                { QStringLiteral("hasTouchClass"), x.hasTouchClass },
                { QStringLiteral("maxContacts"), x.maxContacts },
                { QStringLiteral("directMode"), x.directMode } });
        r = QJsonObject{ { QStringLiteral("haveDigitizer"), rep.haveDigitizer },
                         { QStringLiteral("usbId"), QString::fromStdString(rep.usbId) },
                         { QStringLiteral("interfaces"), ifaces },
                         { QStringLiteral("xdevices"), xdevs },
                         { QStringLiteral("verdict"), QString::fromStdString(rep.verdict) },
                         { QStringLiteral("note"), QString::fromStdString(rep.note) } };
        return true;
    });

    // Per-connection (B8): a client only ever changes its own subscription.
    auto touchSubscribe = [this](bool on, QJsonObject& r, QString& e) {
        const quint64 client = m_rpc->currentClient();
        if (on)
            m_subs.subscribe(kTouchTopic, client);
        else
            m_subs.unsubscribe(kTouchTopic, client);
        syncTouchStreaming();
        if (on && !m_touchStreaming) {
            m_subs.unsubscribe(kTouchTopic, client);
            e = m_evdev && !m_evdev->state().value(QStringLiteral("error")).toString().isEmpty()
                    ? m_evdev->state().value(QStringLiteral("error")).toString()
                    : m_touchStream ? m_touchStream->lastError() : QStringLiteral("could not start the touch reader");
            return false;
        }
        r.insert(QStringLiteral("subscribed"), m_subs.isSubscribed(kTouchTopic, client));
        r.insert(QStringLiteral("subscribers"), m_subs.subscribers(kTouchTopic));
        r.insert(QStringLiteral("streaming"), m_touchStreaming);
        return true;
    };
    m_rpc->addMethod(QStringLiteral("touch.subscribe"), [touchSubscribe](const QJsonObject&, QJsonObject& r, QString& e) {
        return touchSubscribe(true, r, e);
    });
    m_rpc->addMethod(QStringLiteral("touch.unsubscribe"), [touchSubscribe](const QJsonObject&, QJsonObject& r, QString& e) {
        return touchSubscribe(false, r, e);
    });
    // Deprecated alias, kept for scripts: acts on the caller's own subscription.
    m_rpc->addMethod(QStringLiteral("touch.stream"), [touchSubscribe](const QJsonObject& p, QJsonObject& r, QString& e) {
        return touchSubscribe(p.value(QStringLiteral("enabled")).toBool(true), r, e);
    });

    m_rpc->addMethod(QStringLiteral("touch.applyOutputMapping"),
                     [](const QJsonObject&, QJsonObject& r, QString& e) {
        if (!TouchControl::applyOutputMapping()) {
            e = QStringLiteral("could not map touch to the Edge output");
            return false;
        }
        r.insert(QStringLiteral("matrix"), toArray(TouchControl::matrix()));
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setMatrix"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QJsonArray a = p.value(QStringLiteral("matrix")).toArray();
        if (a.size() != 9) { e = QStringLiteral("'matrix' must have 9 numbers"); return false; }
        QList<double> m;
        for (const QJsonValue& v : a)
            m.append(v.toDouble());
        if (!TouchControl::setMatrix(m)) { e = QStringLiteral("xinput refused the matrix"); return false; }
        r.insert(QStringLiteral("matrix"), toArray(TouchControl::matrix()));
        return true;
    });

    // Solve, and only write when asked. The design shows the residual before
    // anything is applied, so a bad run can be redone rather than lived with.
    m_rpc->addMethod(QStringLiteral("touch.calibrate"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        CalibrationInput in;
        in.targets = pointsFrom(p.value(QStringLiteral("targets")).toArray());
        in.measured = pointsFrom(p.value(QStringLiteral("measured")).toArray());
        in.virtualWidth = p.value(QStringLiteral("virtualWidth")).toDouble();
        in.virtualHeight = p.value(QStringLiteral("virtualHeight")).toDouble();
        in.originX = p.value(QStringLiteral("originX")).toDouble();
        in.originY = p.value(QStringLiteral("originY")).toDouble();

        const QJsonArray base = p.value(QStringLiteral("base")).toArray();
        if (base.size() == 9)
            for (int i = 0; i < 9; ++i)
                in.base[size_t(i)] = base.at(i).toDouble();
        else {
            const QList<double> live = TouchControl::matrix();
            for (int i = 0; i < 9 && i < live.size(); ++i)
                in.base[size_t(i)] = live.at(i);
        }

        const CalibrationResult res = solveCalibration(in);
        if (!res.ok) { e = QString::fromStdString(res.error); return false; }

        QJsonArray mat;
        for (double d : res.matrix)
            mat.append(d);
        QJsonArray resid;
        for (double d : res.residualsPx)
            resid.append(d);

        bool applied = false;
        if (p.value(QStringLiteral("apply")).toBool(false)) {
            QList<double> m;
            for (double d : res.matrix)
                m.append(d);
            applied = TouchControl::setMatrix(m);
            if (!applied) { e = QStringLiteral("solved, but xinput refused the matrix"); return false; }
        }
        r = QJsonObject{ { QStringLiteral("matrix"), mat },
                         { QStringLiteral("residualsPx"), resid },
                         { QStringLiteral("rmsPx"), res.rmsPx },
                         { QStringLiteral("worstPx"), res.worstPx },
                         { QStringLiteral("applied"), applied } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("settings.set"), [this](const QJsonObject& p, QJsonObject& e_unused, QString& e) {
        Q_UNUSED(p);
        Q_UNUSED(e_unused);
        // Autostart used to be written here, pointing at the agent. That is
        // wrong: the agent is headless, so "start on login" produced no window
        // and no tray icon and read as the app not starting at all. The UI owns
        // the entry now, because only it knows how this build is launched
        // (a packaged executable, or electron plus an app directory).
        e = QStringLiteral("nothing here to set; autostart is owned by the interface");
        return false;
    });

    // ---------------------------------------------------------------- profiles

    m_rpc->addMethod(QStringLiteral("profiles.list"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray arr;
        for (const QString& name : profiles::list()) {
            const QJsonObject body = profiles::load(name);
            arr.append(QJsonObject{ { QStringLiteral("name"), name },
                                    { QStringLiteral("summary"), profileSummary(body) } });
        }
        r = QJsonObject{ { QStringLiteral("profiles"), arr },
                         { QStringLiteral("active"), profiles::active() },
                         { QStringLiteral("directory"), profiles::directory() } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.save"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!p.value(QStringLiteral("overwrite")).toBool(false) && profiles::exists(name)) {
            e = QStringLiteral("'%1' already exists").arg(name);
            return false;
        }
        // Refuse a partial snapshot. The reads are queued behind the capability
        // fetch, so for a second or two after the agent starts some values are
        // not known yet, and a profile saved then would restore only some of
        // your settings without ever saying so.
        if (!m_ddcReady) {
            e = QStringLiteral("no panel on DDC, so there are no picture values to save");
            return false;
        }
        if (const QStringList missing = missingPictureValues(); !missing.isEmpty()) {
            e = QStringLiteral("still reading the panel (%1), try again in a moment")
                    .arg(missing.join(QStringLiteral(", ")));
            return false;
        }
        const QJsonObject body = captureProfile();
        if (!profiles::save(name, body, &e))
            return false;
        profiles::setActive(name);
        r.insert(QStringLiteral("name"), name);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.get"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!profiles::exists(name)) { e = QStringLiteral("no profile called '%1'").arg(name); return false; }
        r = profiles::load(name);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.delete"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!profiles::remove(p.value(QStringLiteral("name")).toString(), &e))
            return false;
        r.insert(QStringLiteral("deleted"), true);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.rename"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!profiles::rename(p.value(QStringLiteral("from")).toString(),
                              p.value(QStringLiteral("to")).toString(), &e))
            return false;
        r.insert(QStringLiteral("renamed"), true);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.apply"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        return applyProfile(p.value(QStringLiteral("name")).toString(), r, e);
    });

    // ---------------------------------------------------------- gestures

    m_rpc->addMethod(QStringLiteral("touch.config"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = touchConfigSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setConfig"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Reject an unknown action rather than dropping it on load, which would
        // leave a binding that looks set and does nothing.
        const QJsonObject binds = p.value(QStringLiteral("gestures")).toObject()
                                      .value(QStringLiteral("bindings")).toObject();
        for (auto it = binds.constBegin(); it != binds.constEnd(); ++it) {
            const QString action = it.value().toString();
            if (!touchcfg::isKnownAction(action)) {
                e = QStringLiteral("'%1' is not an action").arg(action);
                return false;
            }
        }
        touchcfg::Config cfg = touchcfg::fromJson(p);
        if (!touchcfg::save(cfg, &e))
            return false;
        m_touchCfg = cfg;
        syncTouchStreaming();
        r = touchConfigSnapshot();
        m_rpc->broadcast(QStringLiteral("touchConfig"), r);
        return true;
    });

    // ---------------------------------------------------------------- rules

    m_rpc->addMethod(QStringLiteral("rules.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = rulesSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("rules.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Validate against what was sent, not against what fromJson kept:
        // fromJson silently drops a rule with no pattern, so a rule the user
        // added and saved would disappear with the save reporting success.
        const QJsonArray sent = p.value(QStringLiteral("rules")).toArray();
        for (int i = 0; i < sent.size(); ++i) {
            const QJsonObject r = sent.at(i).toObject();
            if (r.value(QStringLiteral("pattern")).toString().trimmed().isEmpty()) {
                e = QStringLiteral("rule %1 has nothing to match on").arg(i + 1);
                return false;
            }
            if (r.value(QStringLiteral("profile")).toString().trimmed().isEmpty()) {
                e = QStringLiteral("rule %1 does not say which profile to apply").arg(i + 1);
                return false;
            }
        }

        rules::Config cfg = rules::fromJson(p);
        // Refuse to persist a rule pointing at a profile that is not there:
        // it would look configured and do nothing.
        for (const AppRule& rule : cfg.rules) {
            const QString prof = QString::fromStdString(rule.profile);
            if (!prof.isEmpty() && !profiles::exists(prof)) {
                e = QStringLiteral("no profile called '%1'").arg(prof);
                return false;
            }
        }
        if (!cfg.fallbackProfile.isEmpty() && !profiles::exists(cfg.fallbackProfile)) {
            e = QStringLiteral("no profile called '%1'").arg(cfg.fallbackProfile);
            return false;
        }
        if (!rules::save(cfg, &e))
            return false;
        m_rules = cfg;
        setRulesActive(cfg.enabled);
        if (cfg.enabled && m_focus && m_focus->running())
            onFocusChanged(m_focus->current());
        r = rulesSnapshot();
        m_rpc->broadcast(QStringLiteral("rules"), r);
        return true;
    });

    // ---------------------------------------------------------------- colour

    m_rpc->addMethod(QStringLiteral("color.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = colorSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("color.setProfile"), [this](const QJsonObject& p, QJsonObject&, QString& e) {
        const QString deviceId = p.value(QStringLiteral("deviceId")).toString();
        const QString profileId = p.value(QStringLiteral("profileId")).toString();
        if (deviceId.isEmpty() || profileId.isEmpty()) {
            e = QStringLiteral("both 'deviceId' and 'profileId' are required");
            return false;
        }
        // Answered when colormgr finishes; the loop keeps running meanwhile.
        const RpcServer::Deferred reply = m_rpc->defer();
        runColormgrAsync(this, { QStringLiteral("device-make-profile-default"), deviceId, profileId },
                         [this, reply](int code, const QString& out) {
            if (code != 0) {
                const QString msg = out.trimmed();
                m_rpc->fail(reply, code < 0 ? QStringLiteral("colormgr did not respond")
                                            : (msg.isEmpty() ? QStringLiteral("colormgr refused the profile") : msg));
                return;
            }
            readColorDevicesAsync(this, [this, reply](std::vector<ColorDevice> devices) {
                m_color = colorJson(devices);
                m_rpc->broadcast(QStringLiteral("color"), m_color);
                m_rpc->complete(reply, m_color);
            });
        });
        return true;
    });

    // Per-connection subscriptions (B8, AC-0.4). The sampler runs while anyone
    // is subscribed, at the fastest interval asked for, clamped to 250..10000.
    auto sensorSubscribe = [this](bool on, const QJsonObject& p, QJsonObject& r) {
        const quint64 client = m_rpc->currentClient();
        if (on)
            m_subs.subscribe(kSensorsTopic, client, p.value(QStringLiteral("intervalMs")).toInt(0));
        else
            m_subs.unsubscribe(kSensorsTopic, client);
        if (on && p.value(QStringLiteral("processes")).toBool())
            m_procClients.insert(client);
        else if (!on || p.contains(QStringLiteral("processes")))
            m_procClients.remove(client);
        m_sensors->setProcessesWanted(!m_procClients.isEmpty());
        syncSensorStreaming();
        r.insert(QStringLiteral("subscribed"), m_subs.isSubscribed(kSensorsTopic, client));
        r.insert(QStringLiteral("subscribers"), m_subs.subscribers(kSensorsTopic));
        r.insert(QStringLiteral("streaming"), m_sensorStreaming);
        r.insert(QStringLiteral("intervalMs"),
                 m_subs.interval(kSensorsTopic, kSensorMinMs, kSensorMaxMs, kSensorDefaultMs));
        return true;
    };
    m_rpc->addMethod(QStringLiteral("sensors.subscribe"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(true, p, r);
    });
    m_rpc->addMethod(QStringLiteral("sensors.unsubscribe"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(false, p, r);
    });
    // Deprecated alias: maps onto the caller's own subscription only.
    m_rpc->addMethod(QStringLiteral("sensors.stream"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(p.value(QStringLiteral("enabled")).toBool(true), p, r);
    });

    m_rpc->addMethod(QStringLiteral("agent.perf"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        // Asking arms the fine-grained lag probe for the next few minutes.
        m_perf->arm();
        if (p.value(QStringLiteral("reset")).toBool())
            m_perf->reset();
        r = m_perf->snapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("display.edge"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        if (p.value(QStringLiteral("refresh")).toBool())
            m_edge->refresh();
        r = m_edge->snapshot();
        return true;
    });

    // The now playing tile's transport buttons. Ordinary MPRIS method calls on
    // the player, over the normal session connection: the notification
    // monitor's connection is forbidden from sending and is not involved.
    // ---- pages (M2): the agent is the single writer of pages.json
    m_rpc->addMethod(QStringLiteral("pages.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = pagesSnapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pages.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // A whole document. With baseRev, a writer that started from an older
        // version is refused instead of silently undoing someone else's edit;
        // it re-reads and re-applies its change.
        if (p.contains(QStringLiteral("baseRev"))
            && qint64(p.value(QStringLiteral("baseRev")).toDouble()) != m_pagesRev) {
            e = QStringLiteral("conflict: pages changed since rev %1 (now %2)")
                    .arg(qint64(p.value(QStringLiteral("baseRev")).toDouble())).arg(m_pagesRev);
            return false;
        }
        QJsonObject doc = p.value(QStringLiteral("doc")).toObject();
        if (doc.isEmpty()) {
            e = QStringLiteral("'doc' is required");
            return false;
        }
        if (!commitPages(doc, e))
            return false;
        r = pagesSnapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pages.activate"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (p.contains(QStringLiteral("step"))) {
            stepPage(p.value(QStringLiteral("step")).toInt() >= 0 ? 1 : -1);
            r = pagesSnapshot();
            return true;
        }
        const QString id = p.value(QStringLiteral("id")).toString();
        bool found = false;
        for (const QJsonValue& v : m_pages.value(QStringLiteral("pages")).toArray())
            found |= v.toObject().value(QStringLiteral("id")).toString() == id;
        if (!found) {
            e = QStringLiteral("no page with id '%1'").arg(id);
            return false;
        }
        QJsonObject doc = m_pages;
        doc.insert(QStringLiteral("active"), id);
        if (!commitPages(doc, e))
            return false;
        r = pagesSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("media.control"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_sensors->mediaControl(p.value(QStringLiteral("action")).toString(), &e,
                                     p.value(QStringLiteral("player")).toString(),
                                     p.value(QStringLiteral("value")).toDouble(),
                                     p.value(QStringLiteral("text")).toString()))
            return false;
        r.insert(QStringLiteral("ok"), true);
        return true;
    });

    // Every MPRIS player, for tiles that follow one (Spotify, YouTube Music).
    m_rpc->addMethod(QStringLiteral("media.players"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r.insert(QStringLiteral("players"), playersJson());
        return true;
    });

    m_rpc->addMethod(QStringLiteral("notifications.clear"),
                     [this](const QJsonObject&, QJsonObject& r, QString&) {
        m_sensors->clearNotifications();
        notificationsChanged();
        r.insert(QStringLiteral("cleared"), true);
        return true;
    });
    m_rpc->addMethod(QStringLiteral("notifications.list"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r.insert(QStringLiteral("notifications"), notificationsJson(m_sensors->notifications()));
        r.insert(QStringLiteral("active"), m_sensors->notificationsActive());
        r.insert(QStringLiteral("error"), m_sensors->notificationsError());
        return true;
    });
    // A notification for the panel only (scripts, dev.edgeline.Ctl1.Notify).
    m_rpc->addMethod(QStringLiteral("notifications.post"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        Notification n;
        n.app = p.value(QStringLiteral("app")).toString().left(80);
        n.summary = p.value(QStringLiteral("summary")).toString().left(200);
        n.body = p.value(QStringLiteral("body")).toString().left(1000);
        n.icon = p.value(QStringLiteral("icon")).toString().left(200);
        n.urgency = qBound(0, p.value(QStringLiteral("urgency")).toInt(1), 2);
        if (n.summary.trimmed().isEmpty() && n.body.trimmed().isEmpty()) {
            e = QStringLiteral("a notification needs a summary or a body");
            return false;
        }
        if (n.app.trimmed().isEmpty())
            n.app = QStringLiteral("Xenon-Edge");
        r.insert(QStringLiteral("id"), int(m_sensors->postNotification(n)));
        notificationsChanged();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("notifications.dismiss"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_sensors->dismissNotification(quint32(p.value(QStringLiteral("id")).toInt()))) {
            e = QStringLiteral("no notification with that id");
            return false;
        }
        notificationsChanged();
        r.insert(QStringLiteral("dismissed"), true);
        return true;
    });

    // Every network interface, for the picker, with the one in use now.
    m_rpc->addMethod(QStringLiteral("sensors.interfaces"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = interfacesJson();
        return true;
    });

    // An empty name means automatic. A name the machine does not have is
    // refused rather than saved, so a typo cannot blank the tile.
    m_rpc->addMethod(QStringLiteral("sensors.selectInterface"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!name.isEmpty()) {
            bool found = false;
            for (const NetInterface& n : SensorSource::enumerateInterfaces())
                found = found || n.name == name;
            if (!found) { e = QStringLiteral("no interface named %1").arg(name); return false; }
        }
        settings::saveNetInterface(name);
        m_sensors->setNetSelection(name);
        r = interfacesJson();
        return true;
    });

    // Every GPU in the machine, for the picker. This enumerates on demand
    // rather than reading the last snapshot, because the settings page is
    // usually opened before anything has asked for a sensor stream.
    m_rpc->addMethod(QStringLiteral("sensors.gpus"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray arr;
        for (const GpuInfo& g : m_sensors->enumerateGpus())
            arr.append(gpuJson(g));
        r = QJsonObject{ { QStringLiteral("gpus"), arr },
                         { QStringLiteral("selected"),
                           QJsonArray::fromStringList(m_sensors->gpuSelection()) } };
        return true;
    });

    // An empty list means automatic. Any number of ids can be given: a machine
    // with a discrete card and an integrated one can show either or both.
    m_rpc->addMethod(QStringLiteral("sensors.selectGpus"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QJsonValue v = p.value(QStringLiteral("ids"));
        if (!v.isArray()) { e = QStringLiteral("'ids' must be an array"); return false; }

        QStringList asked;
        for (const QJsonValue& id : v.toArray())
            if (id.isString() && !id.toString().isEmpty())
                asked << id.toString();

        // Store only ids this machine actually has, in detection order. That
        // drops duplicates, keeps the tiles in a stable order, and stops a
        // card that has since been removed living in the config forever.
        const QList<GpuInfo> all = m_sensors->enumerateGpus();
        QStringList keep;
        QJsonArray arr;
        for (const GpuInfo& g : all) {
            arr.append(gpuJson(g));
            if (asked.contains(g.id))
                keep << g.id;
        }
        if (!asked.isEmpty() && keep.isEmpty()) {
            e = QStringLiteral("none of those GPUs are in this machine");
            return false;
        }

        settings::saveGpuSelection(keep);
        m_sensors->setGpuSelection(keep);
        // Push the change straight out, so the panel redraws on the click
        // rather than on the next poll.
        if (m_sensorStreaming)
            m_rpc->broadcast(QStringLiteral("sensors"), sensorSnapshot());

        r = QJsonObject{ { QStringLiteral("gpus"), arr },
                         { QStringLiteral("selected"), QJsonArray::fromStringList(keep) } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("updates.check"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        m_updates->check(p.value(QStringLiteral("manual")).toBool(true));
        r.insert(QStringLiteral("started"), true);
        return true;
    });

    // Asked by an interface whose version differs from this agent's. The agent
    // outlives the interface on purpose (a closed window must not drop the
    // panel), which means an upgrade left the old agent serving the new
    // interface: a 0.4.2 agent under a 0.6.1 window showed no GPU at all,
    // because that agent predated the GPU list. Quitting removes the socket,
    // and the interface starts an agent of its own version.
    m_rpc->addMethod(QStringLiteral("agent.quit"), [](const QJsonObject&, QJsonObject& r, QString&) {
        r.insert(QStringLiteral("quitting"), true);
        QMetaObject::invokeMethod(QCoreApplication::instance(), &QCoreApplication::quit,
                                  Qt::QueuedConnection);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("updates.settings"), [](const QJsonObject& p, QJsonObject& r, QString&) {
        if (p.contains(QStringLiteral("enabled")))
            UpdateChecker::setEnabled(p.value(QStringLiteral("enabled")).toBool());
        if (p.contains(QStringLiteral("skipVersion")))
            UpdateChecker::setSkippedVersion(p.value(QStringLiteral("skipVersion")).toString());
        r = QJsonObject{ { QStringLiteral("enabled"), UpdateChecker::enabled() },
                         { QStringLiteral("skippedVersion"), UpdateChecker::skippedVersion() } };
        return true;
    });
}

} // namespace xen
