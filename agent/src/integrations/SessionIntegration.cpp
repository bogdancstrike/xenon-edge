// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QFile>
#include <QJsonArray>
#include <QSysInfo>

namespace xen {
namespace {

const QString L = QStringLiteral("org.freedesktop.login1");
const QString LP = QStringLiteral("/org/freedesktop/login1");
const QString LM = QStringLiteral("org.freedesktop.login1.Manager");
const QString LS = QStringLiteral("org.freedesktop.login1.Session");
// The session this agent runs in.
const QString SELF = QStringLiteral("/org/freedesktop/login1/session/auto");

QDBusConnection sys() { return QDBusConnection::systemBus(); }

QString can(const QString& method)
{
    const QDBusMessage r = dbx::call(sys(), L, LP, LM, method);
    return r.arguments().isEmpty() ? QStringLiteral("na") : r.arguments().first().toString();
}

} // namespace

SessionIntegration::SessionIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("session"), pool, parent) {}

QStringList SessionIntegration::actions() const
{
    return { QStringLiteral("lock"), QStringLiteral("suspend"), QStringLiteral("hibernate"), QStringLiteral("reboot"),
             QStringLiteral("powerOff"), QStringLiteral("logout") };
}

void SessionIntegration::listen()
{
    QDBusConnection b = sys();
    b.connect(L, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
}

QJsonObject SessionIntegration::read()
{
    QJsonObject o;
    if (!dbx::running(sys(), L)) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("logind is not running"));
        return o;
    }
    o.insert(QStringLiteral("available"), true);
    const QVariantMap s = dbx::getAll(sys(), L, SELF, LS);
    o.insert(QStringLiteral("user"), s.value(QStringLiteral("Name")).toString());
    o.insert(QStringLiteral("id"), s.value(QStringLiteral("Id")).toString());
    o.insert(QStringLiteral("type"), s.value(QStringLiteral("Type")).toString());
    o.insert(QStringLiteral("locked"), s.value(QStringLiteral("LockedHint")).toBool());
    o.insert(QStringLiteral("idle"), s.value(QStringLiteral("IdleHint")).toBool());
    o.insert(QStringLiteral("remote"), s.value(QStringLiteral("Remote")).toBool());
    o.insert(QStringLiteral("sinceMs"), double(s.value(QStringLiteral("Timestamp")).toULongLong() / 1000));
    const QJsonObject canDo{ { QStringLiteral("suspend"), can(QStringLiteral("CanSuspend")) },
                             { QStringLiteral("hibernate"), can(QStringLiteral("CanHibernate")) },
                             { QStringLiteral("reboot"), can(QStringLiteral("CanReboot")) },
                             { QStringLiteral("powerOff"), can(QStringLiteral("CanPowerOff")) } };
    o.insert(QStringLiteral("can"), canDo);
    const QString H = QStringLiteral("org.freedesktop.hostname1");
    const QVariantMap h = dbx::running(sys(), H)
        ? dbx::getAll(sys(), H, QStringLiteral("/org/freedesktop/hostname1"), H) : QVariantMap();
    o.insert(QStringLiteral("host"), h.value(QStringLiteral("Hostname")).toString());
    QString os = h.value(QStringLiteral("OperatingSystemPrettyName")).toString();
    if (os.isEmpty()) {
        // hostname1 is started on demand and this does not start services.
        QFile rel(QStringLiteral("/etc/os-release"));
        if (rel.open(QIODevice::ReadOnly))
            for (const QByteArray& line : rel.readAll().split('\n'))
                if (line.startsWith("PRETTY_NAME="))
                    os = QString::fromUtf8(line.mid(12)).remove(QLatin1Char('"'));
    }
    o.insert(QStringLiteral("os"), os);
    if (h.value(QStringLiteral("Hostname")).toString().isEmpty())
        o.insert(QStringLiteral("host"), QSysInfo::machineHostName());
    o.insert(QStringLiteral("kernel"), h.value(QStringLiteral("KernelRelease")).toString());
    o.insert(QStringLiteral("chassis"), h.value(QStringLiteral("Chassis")).toString());
    QFile up(QStringLiteral("/proc/uptime"));
    if (up.open(QIODevice::ReadOnly))
        o.insert(QStringLiteral("uptimeS"), qRound64(up.readAll().split(' ').value(0).toDouble()));
    o.insert(QStringLiteral("desktop"), qEnvironmentVariable("XDG_CURRENT_DESKTOP"));
    return o;
}

bool SessionIntegration::act(const QString& a, const QJsonObject&, QJsonObject&, QString& e)
{
    if (a == QLatin1String("lock")) {
        e = dbx::errorOf(dbx::call(sys(), L, SELF, LS, QStringLiteral("Lock")));
        return e.isEmpty();
    }
    if (a == QLatin1String("logout")) {
        // Through the desktop's session manager so apps get to save their
        // work; logind's Terminate as the fallback elsewhere.
        const QDBusConnection ses = QDBusConnection::sessionBus();
        const QString gsm = QStringLiteral("org.gnome.SessionManager");
        if (dbx::running(ses, gsm)) {
            e = dbx::errorOf(dbx::call(ses, gsm, QStringLiteral("/org/gnome/SessionManager"), gsm, QStringLiteral("Logout"),
                                       { uint(1) }, dbx::kActionTimeoutMs));
            return e.isEmpty();
        }
        e = dbx::errorOf(dbx::call(sys(), L, SELF, LS, QStringLiteral("Terminate"), {}, dbx::kActionTimeoutMs, true));
        return e.isEmpty();
    }
    QString method;
    if (a == QLatin1String("suspend")) method = QStringLiteral("Suspend");
    else if (a == QLatin1String("hibernate")) method = QStringLiteral("Hibernate");
    else if (a == QLatin1String("reboot")) method = QStringLiteral("Reboot");
    else if (a == QLatin1String("powerOff")) method = QStringLiteral("PowerOff");
    else { e = QStringLiteral("unknown action"); return false; }
    const QString c = can(QStringLiteral("Can") + method);
    if (c == QLatin1String("no") || c == QLatin1String("na")) {
        e = QStringLiteral("this system does not allow %1").arg(a);
        return false;
    }
    e = dbx::errorOf(dbx::call(sys(), L, LP, LM, method, { true }, dbx::kActionTimeoutMs, true));
    return e.isEmpty();
}

} // namespace xen
