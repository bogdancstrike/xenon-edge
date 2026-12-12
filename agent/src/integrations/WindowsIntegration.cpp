// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QJsonArray>

namespace xen {
namespace {

const QString S = QStringLiteral("dev.edgeline.Shell");
const QString SP = QStringLiteral("/dev/edgeline/Shell");
const QString SI = QStringLiteral("dev.edgeline.Shell1");

QDBusConnection ses() { return QDBusConnection::sessionBus(); }

// The companion's action names, by ours.
QString shellAction(const QString& a)
{
    if (a == QLatin1String("snapLeft")) return QStringLiteral("snap-left");
    if (a == QLatin1String("snapRight")) return QStringLiteral("snap-right");
    if (a == QLatin1String("moveScreen")) return QStringLiteral("move-screen");
    return a;
}

} // namespace

WindowsIntegration::WindowsIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("windows"), pool, parent) {}

QStringList WindowsIntegration::actions() const
{
    return { QStringLiteral("focus"), QStringLiteral("minimize"), QStringLiteral("maximize"), QStringLiteral("restore"),
             QStringLiteral("snapLeft"), QStringLiteral("snapRight"), QStringLiteral("moveScreen"), QStringLiteral("close") };
}

void WindowsIntegration::listen()
{
    QDBusConnection b = ses();
    b.connect(S, SP, SI, QStringLiteral("WindowsChanged"), this, SLOT(busChanged()));
    b.connect(S, SP, SI, QStringLiteral("FocusChanged"), this, SLOT(busChanged()));
    // The companion coming or going (enabled, disabled, a new login).
    b.connect(QStringLiteral("org.freedesktop.DBus"), QStringLiteral("/org/freedesktop/DBus"), QStringLiteral("org.freedesktop.DBus"),
              QStringLiteral("NameOwnerChanged"), { S }, QString(), this, SLOT(busChanged()));
}

QJsonObject WindowsIntegration::shape(const QList<QVariantMap>& windows, const QList<QVariantMap>& screens)
{
    QJsonObject o;
    o.insert(QStringLiteral("available"), true);
    QJsonArray sc;
    for (const QVariantMap& s : screens) {
        sc.append(QJsonObject{ { QStringLiteral("index"), s.value(QStringLiteral("index")).toInt() },
                               { QStringLiteral("connector"), s.value(QStringLiteral("connector")).toString() },
                               { QStringLiteral("name"), s.value(QStringLiteral("name")).toString() },
                               { QStringLiteral("primary"), s.value(QStringLiteral("primary")).toBool() } });
    }
    QJsonArray ws;
    for (const QVariantMap& w : windows) {
        const qint64 id = w.value(QStringLiteral("id")).toLongLong();
        if (id <= 0 || id > 0xFFFFFFFFLL)
            continue;
        ws.append(QJsonObject{ { QStringLiteral("id"), double(id) },
                               { QStringLiteral("title"), w.value(QStringLiteral("title")).toString().left(300) },
                               { QStringLiteral("appId"), w.value(QStringLiteral("appId")).toString() },
                               { QStringLiteral("app"), w.value(QStringLiteral("app")).toString().left(120) },
                               { QStringLiteral("monitor"), w.value(QStringLiteral("monitor")).toInt() },
                               { QStringLiteral("screen"), w.value(QStringLiteral("screen")).toString() },
                               { QStringLiteral("minimized"), w.value(QStringLiteral("minimized")).toBool() },
                               { QStringLiteral("maximized"), w.value(QStringLiteral("maximized")).toBool() },
                               { QStringLiteral("focused"), w.value(QStringLiteral("focused")).toBool() } });
        if (ws.size() >= 60)
            break;
    }
    o.insert(QStringLiteral("screens"), sc);
    o.insert(QStringLiteral("windows"), ws);
    return o;
}

QJsonObject WindowsIntegration::read()
{
    QJsonObject o;
    if (!dbx::running(ses(), S)) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("The Xenon-Edge Companion extension is off: turn it on in Extensions."));
        return o;
    }
    const uint version = dbx::get(ses(), S, SP, SI, QStringLiteral("Version")).toUInt();
    if (version < 3) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("Log out and in once to load the new Companion (version 3)."));
        return o;
    }
    const QDBusMessage w = dbx::call(ses(), S, SP, SI, QStringLiteral("ListWindows"));
    const QDBusMessage s = dbx::call(ses(), S, SP, SI, QStringLiteral("ListScreens"));
    const QString err = dbx::errorOf(w);
    if (!err.isEmpty() || w.arguments().isEmpty()) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), err.isEmpty() ? QStringLiteral("no answer from the Companion") : err);
        return o;
    }
    return shape(dbx::toMapList(w.arguments().first()),
                 s.arguments().isEmpty() ? QList<QVariantMap>() : dbx::toMapList(s.arguments().first()));
}

bool WindowsIntegration::act(const QString& a, const QJsonObject& p, QJsonObject&, QString& e)
{
    const double id = p.value(QStringLiteral("id")).toDouble();
    if (!(id > 0 && id <= 4294967295.0)) {
        e = QStringLiteral("which window?");
        return false;
    }
    const QString arg = p.value(QStringLiteral("arg")).toString().left(64);
    const QDBusMessage r = dbx::call(ses(), S, SP, SI, QStringLiteral("WindowAction"),
                                     { uint(id), shellAction(a), arg });
    e = dbx::errorOf(r);
    if (!e.isEmpty())
        return false;
    if (r.arguments().isEmpty() || !r.arguments().first().toBool()) {
        e = QStringLiteral("that window is gone or cannot do that");
        return false;
    }
    return true;
}

} // namespace xen
