// SPDX-License-Identifier: GPL-3.0-or-later
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include "agent/AutoBrightness.h"
#include "agent/EnergyRecorder.h"
#include "core/TouchRotate.h"

#include <QSettings>

#include "input/EvdevTouch.h"
#include "core/Spawn.h"

#include "core/AppSettings.h"
#include "core/EdgeLocator.h"
#include "core/PointerFence.h"
#include "core/PerfProbe.h"
#include "core/ToolInfo.h"
#include "core/Profiles.h"
#include "core/WriteGate.h"
#include "x11/FocusWatcher.h"
#include "x11/TouchEventSource.h"

#include <QCoreApplication>
#include "core/Pages.h"
#include "core/PagesStore.h"



namespace xen {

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

bool Api::showPage(const QString& id, QString& error)
{
    if (m_pages.value(QStringLiteral("active")).toString() == id)
        return true;
    if (!pages::saveActive(id, &error))
        return false;
    m_pages.insert(QStringLiteral("active"), id);
    // The revision still counts it: a writer that read the pages before the
    // switch would otherwise switch them back.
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
    QString err;
    if (!showPage(list.at(next), err))
        qWarning("cannot switch page: %s", qPrintable(err));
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

    registerDisplayMethods();
    registerTouchMethods();
    registerProfileMethods();
    registerSensorMethods();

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
    // Earlier copies of the pages: the last three saves, one per day for two
    // weeks, and any file set aside as damaged. Listed newest first.
    m_rpc->addMethod(QStringLiteral("pages.revisions"), [](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray list;
        for (const pages::Revision& v : pages::revisions())
            list.append(QJsonObject{ { QStringLiteral("name"), v.name },
                                     { QStringLiteral("kind"), v.kind },
                                     { QStringLiteral("modified"), v.modified.toString(Qt::ISODate) },
                                     { QStringLiteral("bytes"), double(v.bytes) },
                                     { QStringLiteral("valid"), v.valid },
                                     { QStringLiteral("pages"), v.pages },
                                     { QStringLiteral("pageNames"), QJsonArray::fromStringList(v.pageNames) } });
        r.insert(QStringLiteral("revisions"), list);
        return true;
    });
    // Bring one back. It goes through the same door as any other change, so
    // the pages it replaces become pages.json.1 and the restore can be undone
    // the same way.
    m_rpc->addMethod(QStringLiteral("pages.restoreRevision"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        // The copies rotate with every save. A caller that says which one it
        // was shown (by its time) is refused if that name now holds another.
        const QString shown = p.value(QStringLiteral("ifModified")).toString();
        if (!shown.isEmpty()) {
            for (const pages::Revision& v : pages::revisions())
                if (v.name == name && v.modified.toString(Qt::ISODate) != shown) {
                    e = QStringLiteral("changed: %1 is no longer the version that was listed; list them again").arg(name);
                    return false;
                }
        }
        QJsonObject doc;
        if (!pages::readRevision(name, &doc, &e))
            return false;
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
        if (!showPage(id, e))
            return false;
        r = pagesSnapshot();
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
