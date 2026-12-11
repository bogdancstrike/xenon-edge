// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

namespace xen {
namespace {

const QString COLOR = QStringLiteral("org.gnome.SettingsDaemon.Color");
const QString COLORP = QStringLiteral("/org/gnome/SettingsDaemon/Color");

QString gget(const QString& schema, const QString& key, bool* ok)
{
    QByteArray out;
    *ok = runTool(QStringLiteral("gsettings"), { QStringLiteral("get"), schema, key }, &out, nullptr, 2000);
    return QString::fromUtf8(out).trimmed();
}

bool gset(const QString& schema, const QString& key, const QString& value, QString* e)
{
    return runTool(QStringLiteral("gsettings"), { QStringLiteral("set"), schema, key, value }, nullptr, e, 2000);
}

} // namespace

DesktopIntegration::DesktopIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("desktop"), pool, parent) {}

QStringList DesktopIntegration::actions() const
{
    return { QStringLiteral("setDnd"), QStringLiteral("setNightLight"), QStringLiteral("setNightLightTemperature"),
             QStringLiteral("pauseNightLight"), QStringLiteral("setDarkStyle") };
}

void DesktopIntegration::listen()
{
    QDBusConnection b = QDBusConnection::sessionBus();
    // dconf announces every settings write on the bus.
    b.connect(QString(), QStringLiteral("/ca/desrt/dconf/Writer/user"), QStringLiteral("ca.desrt.dconf.Writer"),
              QStringLiteral("Notify"), this, SLOT(busChanged()));
    b.connect(COLOR, COLORP, QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
}

QJsonObject DesktopIntegration::read()
{
    QJsonObject o;
    const QString de = qEnvironmentVariable("XDG_CURRENT_DESKTOP");
    bool ok = false;
    const QString banners = gget(QStringLiteral("org.gnome.desktop.notifications"), QStringLiteral("show-banners"), &ok);
    if (!de.contains(QLatin1String("GNOME"), Qt::CaseInsensitive) || !ok) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("Do Not Disturb, Night Light and dark style follow GNOME's settings; this desktop is %1")
                                               .arg(de.isEmpty() ? QStringLiteral("unknown") : de));
        return o;
    }
    o.insert(QStringLiteral("available"), true);
    o.insert(QStringLiteral("dnd"), banners == QLatin1String("false"));
    const QString cs = gget(QStringLiteral("org.gnome.desktop.interface"), QStringLiteral("color-scheme"), &ok);
    o.insert(QStringLiteral("darkStyle"), cs.contains(QLatin1String("dark")));
    const QString sch = QStringLiteral("org.gnome.settings-daemon.plugins.color");
    QJsonObject nl;
    nl.insert(QStringLiteral("enabled"), gget(sch, QStringLiteral("night-light-enabled"), &ok) == QLatin1String("true"));
    const QString t = gget(sch, QStringLiteral("night-light-temperature"), &ok);
    nl.insert(QStringLiteral("temperature"), t.section(QLatin1Char(' '), -1).toInt());
    const QString auto_ = gget(sch, QStringLiteral("night-light-schedule-automatic"), &ok);
    nl.insert(QStringLiteral("automatic"), auto_ == QLatin1String("true"));
    const QDBusConnection ses = QDBusConnection::sessionBus();
    if (dbx::running(ses, COLOR)) {
        const QVariantMap c = dbx::getAll(ses, COLOR, COLORP, COLOR);
        nl.insert(QStringLiteral("active"), c.value(QStringLiteral("NightLightActive")).toBool());
        nl.insert(QStringLiteral("pausedToday"), c.value(QStringLiteral("DisabledUntilTomorrow")).toBool());
        nl.insert(QStringLiteral("current"), int(c.value(QStringLiteral("Temperature")).toUInt()));
    }
    o.insert(QStringLiteral("nightLight"), nl);
    return o;
}

bool DesktopIntegration::act(const QString& a, const QJsonObject& p, QJsonObject&, QString& e)
{
    const QString sch = QStringLiteral("org.gnome.settings-daemon.plugins.color");
    if (a == QLatin1String("setDnd"))
        return gset(QStringLiteral("org.gnome.desktop.notifications"), QStringLiteral("show-banners"),
                    p.value(QStringLiteral("on")).toBool() ? QStringLiteral("false") : QStringLiteral("true"), &e);
    if (a == QLatin1String("setNightLight"))
        return gset(sch, QStringLiteral("night-light-enabled"), p.value(QStringLiteral("enabled")).toBool() ? QStringLiteral("true") : QStringLiteral("false"), &e);
    if (a == QLatin1String("setNightLightTemperature")) {
        const int k = p.value(QStringLiteral("kelvin")).toInt();
        if (k < 1700 || k > 4700) { e = QStringLiteral("'kelvin' 1700..4700"); return false; }
        return gset(sch, QStringLiteral("night-light-temperature"), QStringLiteral("uint32 %1").arg(k), &e);
    }
    if (a == QLatin1String("pauseNightLight")) {
        return dbx::set(QDBusConnection::sessionBus(), COLOR, COLORP, COLOR, QStringLiteral("DisabledUntilTomorrow"),
                        p.value(QStringLiteral("paused")).toBool(true), &e);
    }
    if (a == QLatin1String("setDarkStyle"))
        return gset(QStringLiteral("org.gnome.desktop.interface"), QStringLiteral("color-scheme"),
                    p.value(QStringLiteral("dark")).toBool() ? QStringLiteral("'prefer-dark'") : QStringLiteral("'default'"), &e);
    e = QStringLiteral("unknown action");
    return false;
}

} // namespace xen
