// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/ActivityTracker.h"

#include "ipc/RpcServer.h"
#include "x11/FocusWatcher.h"

#include <QDate>
#include <QDateTime>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDBusServiceWatcher>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QProcess>
#include <QSaveFile>
#include <QStandardPaths>

#include <algorithm>

namespace xen {

namespace {

const QString kCompanion = QStringLiteral("dev.edgeline.Shell");
const QString kCompanionPath = QStringLiteral("/dev/edgeline/Shell");
const QString kCompanionIface = QStringLiteral("dev.edgeline.Shell1");
const QString kCompanionUuid = QStringLiteral("edgeline-companion@edgeline.dev");
constexpr int kTickMs = 5000;
constexpr qint64 kMaxStepSec = 15;    // longer gaps are a suspend, not work
constexpr int kKeepDays = 60;

QString today() { return QDate::currentDate().toString(Qt::ISODate); }

QString storePath()
{
    return QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + QStringLiteral("/edgeline/activity.json");
}

// "org.gnome.Calculator.desktop" -> "org.gnome.Calculator"; else the WM class.
QString keyFor(const QString& appId, const QString& wmClass)
{
    QString k = appId;
    if (k.endsWith(QLatin1String(".desktop")))
        k.chop(8);
    if (k.isEmpty())
        k = wmClass.toLower();
    return k.left(120);
}

} // namespace

// ------------------------------------------------------------------ ledger

bool ActivityLedger::tick(const QString& date, const QString& key, const QString& name, const QString& wmClass,
                          qint64 dtSec, qint64 idleSec, bool locked)
{
    if (dtSec <= 0)
        return false;
    bool changed = false;
    if (locked || idleSec >= m_idleLimit) {
        if (!m_idle) {
            // Nobody was there for the last idleSec seconds: take back what
            // was credited in that stretch.
            m_idle = true;
            qint64 budget = idleSec;
            for (auto it = m_stretch.begin(); it != m_stretch.end() && budget > 0; ++it) {
                const qint64 take = qMin(it.value(), budget);
                auto day = m_days.find(it.key().first);
                if (take <= 0 || day == m_days.end())
                    continue;
                auto app = day->find(it.key().second);
                if (app == day->end())
                    continue;
                app->seconds = qMax<qint64>(0, app->seconds - take);
                budget -= take;
                changed = true;
            }
            m_stretch.clear();
        }
        return changed;
    }
    m_idle = false;
    // Input during this step: what came before stands.
    if (idleSec < dtSec)
        m_stretch.clear();
    if (key.isEmpty())
        return false;
    App& a = m_days[date][key];
    if (!name.isEmpty())
        a.name = name;
    if (!wmClass.isEmpty())
        a.wmClass = wmClass;
    a.seconds += dtSec;
    m_stretch[{ date, key }] += dtSec;
    return true;
}

QJsonObject ActivityLedger::toJson() const
{
    QJsonObject days;
    for (auto d = m_days.constBegin(); d != m_days.constEnd(); ++d) {
        QJsonObject apps;
        for (auto a = d->constBegin(); a != d->constEnd(); ++a) {
            if (a->seconds <= 0)
                continue;
            apps.insert(a.key(), QJsonObject{ { QStringLiteral("name"), a->name },
                                              { QStringLiteral("wmClass"), a->wmClass },
                                              { QStringLiteral("s"), double(a->seconds) } });
        }
        if (!apps.isEmpty())
            days.insert(d.key(), apps);
    }
    return QJsonObject{ { QStringLiteral("version"), 1 }, { QStringLiteral("idleLimitSec"), double(m_idleLimit) },
                        { QStringLiteral("days"), days } };
}

void ActivityLedger::fromJson(const QJsonObject& o)
{
    m_days.clear();
    m_stretch.clear();
    const qint64 limit = qint64(o.value(QStringLiteral("idleLimitSec")).toDouble(300));
    m_idleLimit = qBound<qint64>(qint64(60), limit, qint64(3600));
    const QJsonObject days = o.value(QStringLiteral("days")).toObject();
    for (auto d = days.constBegin(); d != days.constEnd(); ++d) {
        if (!QDate::fromString(d.key(), Qt::ISODate).isValid())
            continue;
        const QJsonObject apps = d.value().toObject();
        for (auto a = apps.constBegin(); a != apps.constEnd(); ++a) {
            const QJsonObject j = a.value().toObject();
            App app;
            app.name = j.value(QStringLiteral("name")).toString().left(120);
            app.wmClass = j.value(QStringLiteral("wmClass")).toString().left(120);
            app.seconds = qMax<qint64>(0, qint64(j.value(QStringLiteral("s")).toDouble()));
            if (app.seconds > 0)
                m_days[d.key()].insert(a.key().left(120), app);
        }
    }
}

QJsonArray ActivityLedger::daysJson(const QString& todayIso, int days) const
{
    QJsonArray out;
    const QDate end = QDate::fromString(todayIso, Qt::ISODate);
    for (int i = days - 1; i >= 0; --i) {
        const QString date = end.addDays(-i).toString(Qt::ISODate);
        QList<QPair<QString, App>> apps;
        qint64 total = 0;
        const auto it = m_days.constFind(date);
        if (it != m_days.constEnd()) {
            for (auto a = it->constBegin(); a != it->constEnd(); ++a) {
                if (a->seconds <= 0)
                    continue;
                apps.append({ a.key(), *a });
                total += a->seconds;
            }
        }
        std::sort(apps.begin(), apps.end(), [](const auto& x, const auto& y) { return x.second.seconds > y.second.seconds; });
        QJsonArray list;
        for (const auto& [k, a] : apps)
            list.append(QJsonObject{ { QStringLiteral("key"), k }, { QStringLiteral("name"), a.name.isEmpty() ? k : a.name },
                                     { QStringLiteral("wmClass"), a.wmClass }, { QStringLiteral("seconds"), double(a.seconds) } });
        out.append(QJsonObject{ { QStringLiteral("date"), date }, { QStringLiteral("total"), double(total) },
                                { QStringLiteral("apps"), list } });
    }
    return out;
}

void ActivityLedger::prune(const QString& todayIso, int keepDays)
{
    const QString oldest = QDate::fromString(todayIso, Qt::ISODate).addDays(-(keepDays - 1)).toString(Qt::ISODate);
    for (auto it = m_days.begin(); it != m_days.end();) {
        if (it.key() < oldest)
            it = m_days.erase(it);
        else
            ++it;
    }
}

// ----------------------------------------------------------------- tracker

ActivityTracker::ActivityTracker(RpcServer* rpc, QObject* parent)
    : QObject(parent), m_rpc(rpc)
{
    m_tick.setInterval(kTickMs);
    connect(&m_tick, &QTimer::timeout, this, &ActivityTracker::tick);
}

ActivityTracker::~ActivityTracker()
{
    if (m_dirty)
        save();
}

void ActivityTracker::start()
{
    load();
    QDBusConnection bus = QDBusConnection::sessionBus();
    bus.connect(kCompanion, kCompanionPath, kCompanionIface, QStringLiteral("FocusChanged"),
                this, SLOT(onCompanionFocus(QVariantMap)));
    auto* watcher = new QDBusServiceWatcher(kCompanion, bus, QDBusServiceWatcher::WatchForOwnerChange, this);
    connect(watcher, &QDBusServiceWatcher::serviceOwnerChanged, this, &ActivityTracker::onCompanionOwner);
    askCompanion();

    m_rpc->addMethod(QStringLiteral("activity.get"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        r = snapshot(qBound(1, p.value(QStringLiteral("days")).toInt(7), kKeepDays));
        return true;
    });
    m_rpc->addMethod(QStringLiteral("activity.reset"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        m_ledger.clear();
        save();
        broadcast();
        r.insert(QStringLiteral("ok"), true);
        return true;
    });
    m_rpc->addMethod(QStringLiteral("activity.config"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const int minutes = p.value(QStringLiteral("idleMinutes")).toInt(-1);
        if (minutes < 1 || minutes > 60) {
            e = QStringLiteral("'idleMinutes' 1..60");
            return false;
        }
        m_ledger.setIdleLimit(minutes * 60);
        m_dirty = true;
        save();
        r.insert(QStringLiteral("idleMinutes"), minutes);
        return true;
    });
    m_rpc->addMethod(QStringLiteral("companion.status"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        const QString rel = QStringLiteral("/gnome-shell/extensions/") + kCompanionUuid + QStringLiteral("/metadata.json");
        bool installed = false;
        for (const QString& dir : QStandardPaths::standardLocations(QStandardPaths::GenericDataLocation))
            installed = installed || QFileInfo::exists(dir + rel);
        r.insert(QStringLiteral("uuid"), kCompanionUuid);
        r.insert(QStringLiteral("installed"), installed);
        r.insert(QStringLiteral("running"), m_companion);
        r.insert(QStringLiteral("pending"), m_companionPending && !m_companion);
        return true;
    });
    // Turns the extension on. A just-installed extension is only seen by the
    // shell after the next login: it is then added to the enabled list so it
    // starts by itself.
    m_rpc->addMethod(QStringLiteral("companion.enable"), [this](const QJsonObject&, QJsonObject& r, QString& e) {
        QProcess p;
        p.start(QStringLiteral("gnome-extensions"), { QStringLiteral("enable"), kCompanionUuid });
        if (!p.waitForFinished(5000)) {
            e = QStringLiteral("gnome-extensions did not answer");
            return false;
        }
        if (p.exitCode() == 0) {
            r.insert(QStringLiteral("ok"), true);
            r.insert(QStringLiteral("needsRelogin"), false);
            QTimer::singleShot(1500, this, &ActivityTracker::askCompanion);
            return true;
        }
        QProcess g;
        g.start(QStringLiteral("gsettings"), { QStringLiteral("get"), QStringLiteral("org.gnome.shell"), QStringLiteral("enabled-extensions") });
        g.waitForFinished(3000);
        QString list = QString::fromUtf8(g.readAllStandardOutput()).trimmed();
        if (list.startsWith(QLatin1String("@as")))
            list = QStringLiteral("[]");
        if (!list.contains(kCompanionUuid)) {
            list = list == QLatin1String("[]") ? QStringLiteral("['%1']").arg(kCompanionUuid)
                                                : list.left(list.size() - 1) + QStringLiteral(", '%1']").arg(kCompanionUuid);
            QProcess s;
            s.start(QStringLiteral("gsettings"), { QStringLiteral("set"), QStringLiteral("org.gnome.shell"), QStringLiteral("enabled-extensions"), list });
            s.waitForFinished(3000);
            if (s.exitCode() != 0) {
                e = QString::fromUtf8(s.readAllStandardError()).trimmed().left(200);
                return false;
            }
        }
        r.insert(QStringLiteral("ok"), true);
        r.insert(QStringLiteral("needsRelogin"), true);
        m_companionPending = true;
        broadcast();
        return true;
    });

    m_lastTickMs = QDateTime::currentMSecsSinceEpoch();
    m_tick.start();
}

void ActivityTracker::askCompanion()
{
    QDBusMessage m = QDBusMessage::createMethodCall(kCompanion, kCompanionPath, kCompanionIface, QStringLiteral("GetFocus"));
    m.setAutoStartService(false);
    auto* w = new QDBusPendingCallWatcher(QDBusConnection::sessionBus().asyncCall(m, 2000), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher* call) {
        call->deleteLater();
        QDBusPendingReply<QVariantMap> reply = *call;
        if (reply.isError()) {
            m_companion = false;
            useX11(true);
            return;
        }
        m_companion = true;
        useX11(false);
        onCompanionFocus(reply.value());
    });
}

void ActivityTracker::onCompanionOwner(const QString&, const QString&, const QString& newOwner)
{
    if (newOwner.isEmpty()) {
        m_companion = false;
        useX11(true);
    } else {
        askCompanion();
    }
}

void ActivityTracker::onCompanionFocus(const QVariantMap& f)
{
    m_companion = true;
    useX11(false);
    if (!f.value(QStringLiteral("valid")).toBool()) {
        setFocus({}, {}, {}, QStringLiteral("companion"));
        return;
    }
    const QString wm = f.value(QStringLiteral("wmClass")).toString();
    setFocus(keyFor(f.value(QStringLiteral("appId")).toString(), wm), f.value(QStringLiteral("name")).toString(), wm,
             QStringLiteral("companion"));
}

void ActivityTracker::useX11(bool on)
{
    if (!on) {
        if (m_x11) {
            m_x11->stop();
            m_x11->deleteLater();
            m_x11 = nullptr;
        }
        return;
    }
    if (m_x11)
        return;
    m_x11 = new FocusWatcher(this);
    connect(m_x11, &FocusWatcher::focusChanged, this, [this](const WindowInfo& w) {
        if (m_companion)
            return;
        const QString wm = QString::fromStdString(w.wmClass);
        setFocus(w.valid ? keyFor({}, wm) : QString(), wm, wm, QStringLiteral("x11"));
    });
    if (!m_x11->start()) {
        m_x11->deleteLater();
        m_x11 = nullptr;
        return;
    }
    const WindowInfo w = m_x11->current();
    const QString wm = QString::fromStdString(w.wmClass);
    setFocus(w.valid ? keyFor({}, wm) : QString(), wm, wm, QStringLiteral("x11"));
}

void ActivityTracker::setFocus(const QString& key, const QString& name, const QString& wmClass, const QString& source)
{
    // Count the time up to now for whatever had focus before.
    tick();
    const bool same = key == m_key;
    m_key = key;
    m_name = name;
    m_wmClass = wmClass;
    m_source = source;
    if (!same) {
        m_sinceMs = QDateTime::currentMSecsSinceEpoch();
        broadcast();
    }
}

void ActivityTracker::tick()
{
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    const qint64 dt = qMin<qint64>((now - m_lastTickMs) / 1000, kMaxStepSec);
    if (dt <= 0)
        return;
    m_lastTickMs += dt * 1000;
    if (now - m_lastTickMs > kMaxStepSec * 1000)
        m_lastTickMs = now;   // after a suspend: start again from now
    if (m_ledger.tick(today(), m_key, m_name, m_wmClass, dt, m_idleSec, m_locked))
        m_dirty = true;

    // Idle time and the lock for the next step, asked without blocking.
    QDBusConnection bus = QDBusConnection::sessionBus();
    QDBusMessage idle = QDBusMessage::createMethodCall(QStringLiteral("org.gnome.Mutter.IdleMonitor"),
                                                       QStringLiteral("/org/gnome/Mutter/IdleMonitor/Core"),
                                                       QStringLiteral("org.gnome.Mutter.IdleMonitor"), QStringLiteral("GetIdletime"));
    idle.setAutoStartService(false);
    auto* wi = new QDBusPendingCallWatcher(bus.asyncCall(idle, 1500), this);
    connect(wi, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher* c) {
        c->deleteLater();
        QDBusPendingReply<qulonglong> r = *c;
        m_idleSec = r.isError() ? 0 : qint64(r.value() / 1000);
    });
    QDBusMessage lock = QDBusMessage::createMethodCall(QStringLiteral("org.gnome.ScreenSaver"), QStringLiteral("/org/gnome/ScreenSaver"),
                                                       QStringLiteral("org.gnome.ScreenSaver"), QStringLiteral("GetActive"));
    lock.setAutoStartService(false);
    auto* wl = new QDBusPendingCallWatcher(bus.asyncCall(lock, 1500), this);
    connect(wl, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher* c) {
        c->deleteLater();
        QDBusPendingReply<bool> r = *c;
        m_locked = !r.isError() && r.value();
    });

    if (m_dirty && now - m_lastSaveMs > 60000)
        save();
    if (now - m_lastBroadcastMs > 60000)
        broadcast();
}

QJsonObject ActivityTracker::snapshot(int days) const
{
    const QString source = m_companion ? QStringLiteral("companion") : (m_x11 && m_x11->running()) ? QStringLiteral("x11") : QStringLiteral("none");
    QJsonObject cur{ { QStringLiteral("key"), m_key }, { QStringLiteral("name"), m_name }, { QStringLiteral("wmClass"), m_wmClass },
                     { QStringLiteral("sinceMs"), double(m_sinceMs) }, { QStringLiteral("idle"), m_ledger.idle() },
                     { QStringLiteral("locked"), m_locked } };
    return QJsonObject{ { QStringLiteral("source"), source },
                        { QStringLiteral("companion"), m_companion },
                        { QStringLiteral("companionPending"), m_companionPending && !m_companion },
                        { QStringLiteral("idleMinutes"), double(m_ledger.idleLimit() / 60) },
                        { QStringLiteral("today"), today() },
                        { QStringLiteral("current"), cur },
                        { QStringLiteral("days"), m_ledger.daysJson(today(), days) } };
}

void ActivityTracker::broadcast()
{
    m_lastBroadcastMs = QDateTime::currentMSecsSinceEpoch();
    m_rpc->broadcast(QStringLiteral("activity"), snapshot(7));
}

void ActivityTracker::save()
{
    m_ledger.prune(today(), kKeepDays);
    const QString path = storePath();
    QDir().mkpath(QFileInfo(path).absolutePath());
    QSaveFile f(path);
    if (f.open(QIODevice::WriteOnly)) {
        f.write(QJsonDocument(m_ledger.toJson()).toJson(QJsonDocument::Compact));
        if (f.commit())
            m_dirty = false;
    }
    m_lastSaveMs = QDateTime::currentMSecsSinceEpoch();
}

void ActivityTracker::load()
{
    QFile f(storePath());
    if (f.open(QIODevice::ReadOnly))
        m_ledger.fromJson(QJsonDocument::fromJson(f.readAll()).object());
    m_lastSaveMs = QDateTime::currentMSecsSinceEpoch();
}

} // namespace xen
