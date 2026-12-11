// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QJsonArray>

namespace xen {
namespace {

const QString UP = QStringLiteral("org.freedesktop.UPower");
const QString UPP = QStringLiteral("/org/freedesktop/UPower");
const QString UPD = QStringLiteral("org.freedesktop.UPower.Device");

QDBusConnection bus() { return QDBusConnection::systemBus(); }

// power-profiles-daemon moved to a new name; older systems only have the old one.
struct Ppd { QString service, path, iface; };
Ppd findPpd()
{
    const Ppd fresh{ QStringLiteral("org.freedesktop.UPower.PowerProfiles"), QStringLiteral("/org/freedesktop/UPower/PowerProfiles"),
                     QStringLiteral("org.freedesktop.UPower.PowerProfiles") };
    if (dbx::running(bus(), fresh.service))
        return fresh;
    const Ppd old{ QStringLiteral("net.hadess.PowerProfiles"), QStringLiteral("/net/hadess/PowerProfiles"),
                   QStringLiteral("net.hadess.PowerProfiles") };
    if (dbx::running(bus(), old.service))
        return old;
    return {};
}

QString kind(uint t)
{
    static const char* names[] = { "unknown", "line-power", "battery", "ups", "monitor", "mouse", "keyboard", "pda",
                                   "phone", "media-player", "tablet", "computer", "gaming-input", "pen", "touchpad",
                                   "modem", "network", "headset", "speakers", "headphones", "video", "audio", "remote",
                                   "printer", "scanner", "camera", "wearable", "toy", "bluetooth" };
    return QString::fromLatin1(t < sizeof(names) / sizeof(*names) ? names[t] : "unknown");
}

QString chargeState(uint s)
{
    switch (s) {
    case 1: return QStringLiteral("charging");
    case 2: return QStringLiteral("discharging");
    case 3: return QStringLiteral("empty");
    case 4: return QStringLiteral("full");
    case 5: return QStringLiteral("pending-charge");
    case 6: return QStringLiteral("pending-discharge");
    default: return QStringLiteral("unknown");
    }
}

} // namespace

PowerIntegration::PowerIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("power"), pool, parent) {}

QStringList PowerIntegration::actions() const { return { QStringLiteral("setProfile") }; }

void PowerIntegration::listen()
{
    QDBusConnection b = bus();
    b.connect(UP, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
    b.connect(UP, UPP, UP, QStringLiteral("DeviceAdded"), this, SLOT(busChanged()));
    b.connect(UP, UPP, UP, QStringLiteral("DeviceRemoved"), this, SLOT(busChanged()));
    for (const QString& svc : { QStringLiteral("org.freedesktop.UPower.PowerProfiles"), QStringLiteral("net.hadess.PowerProfiles") })
        b.connect(svc, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
                  this, SLOT(busChanged()));
}

QJsonObject PowerIntegration::read()
{
    QJsonObject o;
    const bool up = dbx::running(bus(), UP);
    o.insert(QStringLiteral("available"), up);
    if (up) {
        const QVariantMap m = dbx::getAll(bus(), UP, UPP, UP);
        o.insert(QStringLiteral("onBattery"), m.value(QStringLiteral("OnBattery")).toBool());
        const QDBusMessage en = dbx::call(bus(), UP, UPP, UP, QStringLiteral("EnumerateDevices"));
        QJsonArray devices;
        QJsonObject battery{ { QStringLiteral("present"), false } };
        for (const QString& dp : en.arguments().isEmpty() ? QStringList() : dbx::toPaths(en.arguments().first())) {
            const QVariantMap d = dbx::getAll(bus(), UP, dp, UPD);
            const uint type = d.value(QStringLiteral("Type")).toUInt();
            if (type == 1)
                continue;   // line power: OnBattery already says it
            const bool supply = d.value(QStringLiteral("PowerSupply")).toBool();
            const QJsonObject j{ { QStringLiteral("kind"), kind(type) },
                                 { QStringLiteral("model"), d.value(QStringLiteral("Model")).toString() },
                                 { QStringLiteral("percent"), qRound(d.value(QStringLiteral("Percentage")).toDouble()) },
                                 { QStringLiteral("state"), chargeState(d.value(QStringLiteral("State")).toUInt()) } };
            if (type == 2 && supply) {
                if (!d.value(QStringLiteral("IsPresent")).toBool())
                    continue;
                battery = j;
                battery.insert(QStringLiteral("present"), true);
                battery.insert(QStringLiteral("timeToEmpty"), qint64(d.value(QStringLiteral("TimeToEmpty")).toLongLong()));
                battery.insert(QStringLiteral("timeToFull"), qint64(d.value(QStringLiteral("TimeToFull")).toLongLong()));
                battery.insert(QStringLiteral("rateW"), d.value(QStringLiteral("EnergyRate")).toDouble());
                battery.insert(QStringLiteral("health"), qRound(d.value(QStringLiteral("Capacity")).toDouble()));
                continue;
            }
            if (j.value(QStringLiteral("percent")).toInt() <= 0 && j.value(QStringLiteral("model")).toString().isEmpty())
                continue;
            devices.append(j);
        }
        // Several batteries: the display device is UPower's combined view.
        const QVariantMap disp = dbx::getAll(bus(), UP, UPP + QStringLiteral("/devices/DisplayDevice"), UPD);
        if (battery.value(QStringLiteral("present")).toBool() && disp.value(QStringLiteral("IsPresent")).toBool()) {
            battery.insert(QStringLiteral("percent"), qRound(disp.value(QStringLiteral("Percentage")).toDouble()));
            battery.insert(QStringLiteral("state"), chargeState(disp.value(QStringLiteral("State")).toUInt()));
            battery.insert(QStringLiteral("timeToEmpty"), qint64(disp.value(QStringLiteral("TimeToEmpty")).toLongLong()));
            battery.insert(QStringLiteral("timeToFull"), qint64(disp.value(QStringLiteral("TimeToFull")).toLongLong()));
        }
        o.insert(QStringLiteral("battery"), battery);
        o.insert(QStringLiteral("devices"), devices);
    }

    const Ppd ppd = findPpd();
    QJsonObject prof{ { QStringLiteral("available"), !ppd.service.isEmpty() } };
    if (!ppd.service.isEmpty()) {
        const QVariantMap m = dbx::getAll(bus(), ppd.service, ppd.path, ppd.iface);
        prof.insert(QStringLiteral("active"), m.value(QStringLiteral("ActiveProfile")).toString());
        QJsonArray list;
        for (const QVariantMap& p : dbx::toMapList(m.value(QStringLiteral("Profiles"))))
            list.append(p.value(QStringLiteral("Profile")).toString());
        prof.insert(QStringLiteral("profiles"), list);
        prof.insert(QStringLiteral("degraded"), m.value(QStringLiteral("PerformanceDegraded")).toString());
    }
    o.insert(QStringLiteral("profile"), prof);
    if (!up && ppd.service.isEmpty())
        o.insert(QStringLiteral("reason"), QStringLiteral("neither UPower nor power-profiles-daemon is running"));
    o.insert(QStringLiteral("available"), up || !ppd.service.isEmpty());
    return o;
}

bool PowerIntegration::act(const QString& a, const QJsonObject& p, QJsonObject&, QString& e)
{
    if (a != QLatin1String("setProfile")) {
        e = QStringLiteral("unknown action");
        return false;
    }
    const Ppd ppd = findPpd();
    if (ppd.service.isEmpty()) {
        e = QStringLiteral("power-profiles-daemon is not running");
        return false;
    }
    const QString want = p.value(QStringLiteral("profile")).toString();
    if (want != QLatin1String("power-saver") && want != QLatin1String("balanced") && want != QLatin1String("performance")) {
        e = QStringLiteral("'profile' must be power-saver, balanced or performance");
        return false;
    }
    return dbx::set(bus(), ppd.service, ppd.path, ppd.iface, QStringLiteral("ActiveProfile"), want, &e);
}

} // namespace xen
