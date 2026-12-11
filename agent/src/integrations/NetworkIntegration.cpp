// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QDBusObjectPath>
#include <QHash>
#include <QSet>

#include <algorithm>
#include <QJsonArray>

namespace xen {
namespace {

const QString S = QStringLiteral("org.freedesktop.NetworkManager");
const QString P = QStringLiteral("/org/freedesktop/NetworkManager");
const QString DEV = QStringLiteral("org.freedesktop.NetworkManager.Device");
const QString WIFI = QStringLiteral("org.freedesktop.NetworkManager.Device.Wireless");
const QString AP = QStringLiteral("org.freedesktop.NetworkManager.AccessPoint");
const QString ACTIVE = QStringLiteral("org.freedesktop.NetworkManager.Connection.Active");
const QString SETTINGS = QStringLiteral("org.freedesktop.NetworkManager.Settings");
const QString CONN = QStringLiteral("org.freedesktop.NetworkManager.Settings.Connection");

QDBusConnection bus() { return QDBusConnection::systemBus(); }

QString deviceType(uint t)
{
    switch (t) {
    case 1: return QStringLiteral("ethernet");
    case 2: return QStringLiteral("wifi");
    case 5: return QStringLiteral("bluetooth");
    case 8: return QStringLiteral("modem");
    case 16: return QStringLiteral("tun");
    case 29: return QStringLiteral("wireguard");
    default: return QStringLiteral("other");
    }
}

QString connType(const QString& t)
{
    if (t == QLatin1String("802-11-wireless")) return QStringLiteral("wifi");
    if (t == QLatin1String("802-3-ethernet")) return QStringLiteral("ethernet");
    if (t == QLatin1String("vpn") || t == QLatin1String("wireguard")) return QStringLiteral("vpn");
    if (t == QLatin1String("bluetooth")) return QStringLiteral("bluetooth");
    if (t == QLatin1String("gsm") || t == QLatin1String("cdma")) return QStringLiteral("modem");
    return t;
}

QString deviceState(uint s)
{
    if (s == 100) return QStringLiteral("connected");
    if (s >= 40 && s < 100) return QStringLiteral("connecting");
    if (s == 30) return QStringLiteral("disconnected");
    if (s == 20) return QStringLiteral("unavailable");
    if (s >= 110) return QStringLiteral("disconnecting");
    return QStringLiteral("unmanaged");
}

QString ip4Of(const QString& configPath)
{
    if (configPath.isEmpty() || configPath == QLatin1String("/"))
        return {};
    const QVariant data = dbx::get(bus(), S, configPath, QStringLiteral("org.freedesktop.NetworkManager.IP4Config"),
                                   QStringLiteral("AddressData"));
    const QList<QVariantMap> list = dbx::toMapList(data);
    if (list.isEmpty())
        return {};
    return QStringLiteral("%1/%2").arg(list.first().value(QStringLiteral("address")).toString())
        .arg(list.first().value(QStringLiteral("prefix")).toUInt());
}

struct Saved {
    QString path;
    QString id;
    QString uuid;
    QString type;
    QByteArray ssid;
};

QList<Saved> savedConnections()
{
    QList<Saved> out;
    const QDBusMessage r = dbx::call(bus(), S, P + QStringLiteral("/Settings"), SETTINGS, QStringLiteral("ListConnections"));
    if (r.type() != QDBusMessage::ReplyMessage || r.arguments().isEmpty())
        return out;
    for (const QString& path : dbx::toPaths(r.arguments().first())) {
        const QDBusMessage g = dbx::call(bus(), S, path, CONN, QStringLiteral("GetSettings"));
        if (g.type() != QDBusMessage::ReplyMessage || g.arguments().isEmpty())
            continue;
        const auto set = dbx::toSettings(g.arguments().first());
        const QVariantMap c = set.value(QStringLiteral("connection"));
        Saved s;
        s.path = path;
        s.id = c.value(QStringLiteral("id")).toString();
        s.uuid = c.value(QStringLiteral("uuid")).toString();
        s.type = connType(c.value(QStringLiteral("type")).toString());
        s.ssid = dbx::toBytes(set.value(QStringLiteral("802-11-wireless")).value(QStringLiteral("ssid")));
        out.append(s);
    }
    return out;
}

bool secured(const QVariantMap& ap)
{
    return ap.value(QStringLiteral("WpaFlags")).toUInt() || ap.value(QStringLiteral("RsnFlags")).toUInt()
        || (ap.value(QStringLiteral("Flags")).toUInt() & 0x1);
}

} // namespace

NetworkIntegration::NetworkIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("network"), pool, parent) {}

QStringList NetworkIntegration::actions() const
{
    return { QStringLiteral("setWifiEnabled"), QStringLiteral("connect"), QStringLiteral("disconnect"),
             QStringLiteral("setVpn"), QStringLiteral("scan") };
}

void NetworkIntegration::listen()
{
    // Every NetworkManager object, any property: state, strength, new APs.
    QDBusConnection b = bus();
    b.connect(S, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
    b.connect(S, P, S, QStringLiteral("StateChanged"), this, SLOT(busChanged()));
}

QJsonObject NetworkIntegration::read()
{
    QJsonObject o;
    if (!dbx::running(bus(), S)) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("NetworkManager is not running"));
        return o;
    }
    o.insert(QStringLiteral("available"), true);
    const QVariantMap m = dbx::getAll(bus(), S, P, S);
    o.insert(QStringLiteral("networking"), m.value(QStringLiteral("NetworkingEnabled")).toBool());
    o.insert(QStringLiteral("wifiEnabled"), m.value(QStringLiteral("WirelessEnabled")).toBool());
    o.insert(QStringLiteral("wifiHardware"), m.value(QStringLiteral("WirelessHardwareEnabled")).toBool());
    const uint st = m.value(QStringLiteral("State")).toUInt();
    o.insert(QStringLiteral("state"), st >= 70 ? QStringLiteral("connected") : st >= 50 ? QStringLiteral("limited")
                                      : st >= 40 ? QStringLiteral("connecting") : QStringLiteral("disconnected"));
    const uint cy = m.value(QStringLiteral("Connectivity")).toUInt();
    o.insert(QStringLiteral("internet"), cy == 4 ? QStringLiteral("full") : cy == 3 ? QStringLiteral("limited")
                                         : cy == 2 ? QStringLiteral("portal") : cy == 1 ? QStringLiteral("none")
                                                                                         : QStringLiteral("unknown"));

    const QList<Saved> saved = savedConnections();
    QHash<QByteArray, Saved> savedBySsid;
    for (const Saved& s : saved)
        if (!s.ssid.isEmpty())
            savedBySsid.insert(s.ssid, s);

    // Active connections, by path.
    QHash<QString, QVariantMap> active;
    QSet<QString> activeUuids;
    for (const QString& ac : dbx::toPaths(m.value(QStringLiteral("ActiveConnections")))) {
        QVariantMap a = dbx::getAll(bus(), S, ac, ACTIVE);
        active.insert(ac, a);
        if (a.value(QStringLiteral("State")).toUInt() <= 2)
            activeUuids.insert(a.value(QStringLiteral("Uuid")).toString());
    }

    QJsonArray devices;
    QJsonArray aps;
    QJsonObject wifiNow;
    for (const QString& dp : dbx::toPaths(m.value(QStringLiteral("Devices")))) {
        const QVariantMap d = dbx::getAll(bus(), S, dp, DEV);
        const QString type = deviceType(d.value(QStringLiteral("DeviceType")).toUInt());
        const uint dst = d.value(QStringLiteral("State")).toUInt();
        if (type == QLatin1String("other") || !d.value(QStringLiteral("Managed")).toBool())
            continue;
        if ((type == QLatin1String("tun") || type == QLatin1String("wireguard") || type == QLatin1String("bluetooth")) && dst != 100)
            continue;
        QJsonObject dev{ { QStringLiteral("iface"), d.value(QStringLiteral("Interface")).toString() },
                         { QStringLiteral("type"), type },
                         { QStringLiteral("state"), deviceState(dst) },
                         { QStringLiteral("ip4"), ip4Of(dbx::toPath(d.value(QStringLiteral("Ip4Config")))) } };
        const QString acPath = dbx::toPath(d.value(QStringLiteral("ActiveConnection")));
        if (active.contains(acPath))
            dev.insert(QStringLiteral("connection"), active.value(acPath).value(QStringLiteral("Id")).toString());
        if (type == QLatin1String("ethernet")) {
            const uint speed = dbx::get(bus(), S, dp, QStringLiteral("org.freedesktop.NetworkManager.Device.Wired"),
                                        QStringLiteral("Speed")).toUInt();
            if (speed)
                dev.insert(QStringLiteral("speedMbps"), int(speed));
        }
        if (type == QLatin1String("wifi")) {
            const QVariantMap w = dbx::getAll(bus(), S, dp, WIFI);
            const QString activeAp = dbx::toPath(w.value(QStringLiteral("ActiveAccessPoint")));
            if (const uint br = w.value(QStringLiteral("Bitrate")).toUInt())
                dev.insert(QStringLiteral("speedMbps"), int(br / 1000));
            const QDBusMessage all = dbx::call(bus(), S, dp, WIFI, QStringLiteral("GetAllAccessPoints"));
            QHash<QByteArray, QJsonObject> best;
            if (all.type() == QDBusMessage::ReplyMessage && !all.arguments().isEmpty()) {
                for (const QString& ap : dbx::toPaths(all.arguments().first())) {
                    const QVariantMap a = dbx::getAll(bus(), S, ap, AP);
                    const QByteArray ssid = dbx::toBytes(a.value(QStringLiteral("Ssid")));
                    if (ssid.isEmpty())
                        continue;
                    const int strength = a.value(QStringLiteral("Strength")).toInt();
                    const bool isActive = ap == activeAp;
                    QJsonObject j{ { QStringLiteral("ssid"), QString::fromUtf8(ssid) },
                                   { QStringLiteral("strength"), strength },
                                   { QStringLiteral("secure"), secured(a) },
                                   { QStringLiteral("band"), a.value(QStringLiteral("Frequency")).toUInt() > 4000 ? QStringLiteral("5 GHz") : QStringLiteral("2.4 GHz") },
                                   { QStringLiteral("active"), isActive },
                                   { QStringLiteral("known"), savedBySsid.contains(ssid) } };
                    if (isActive) {
                        wifiNow = j;
                        wifiNow.insert(QStringLiteral("iface"), dev.value(QStringLiteral("iface")));
                    }
                    const auto it = best.constFind(ssid);
                    if (it == best.constEnd() || isActive || it->value(QStringLiteral("strength")).toInt() < strength)
                        if (it == best.constEnd() || !it->value(QStringLiteral("active")).toBool())
                            best.insert(ssid, j);
                }
            }
            QList<QJsonObject> list = best.values();
            std::sort(list.begin(), list.end(), [](const QJsonObject& a, const QJsonObject& b) {
                if (a.value(QStringLiteral("active")).toBool() != b.value(QStringLiteral("active")).toBool())
                    return a.value(QStringLiteral("active")).toBool();
                return a.value(QStringLiteral("strength")).toInt() > b.value(QStringLiteral("strength")).toInt();
            });
            for (int i = 0; i < list.size() && i < 24; ++i)
                aps.append(list.at(i));
        }
        devices.append(dev);
    }
    o.insert(QStringLiteral("devices"), devices);
    o.insert(QStringLiteral("wifi"), aps);

    QJsonArray vpns;
    for (const Saved& s : saved) {
        if (s.type != QLatin1String("vpn"))
            continue;
        vpns.append(QJsonObject{ { QStringLiteral("name"), s.id }, { QStringLiteral("uuid"), s.uuid },
                                 { QStringLiteral("active"), activeUuids.contains(s.uuid) } });
    }
    o.insert(QStringLiteral("vpns"), vpns);

    // The connection that carries the default route.
    const QString primary = dbx::toPath(m.value(QStringLiteral("PrimaryConnection")));
    if (active.contains(primary)) {
        const QVariantMap a = active.value(primary);
        QJsonObject pc{ { QStringLiteral("name"), a.value(QStringLiteral("Id")).toString() },
                        { QStringLiteral("type"), connType(a.value(QStringLiteral("Type")).toString()) } };
        if (pc.value(QStringLiteral("type")).toString() == QLatin1String("wifi") && !wifiNow.isEmpty()) {
            pc.insert(QStringLiteral("ssid"), wifiNow.value(QStringLiteral("ssid")));
            pc.insert(QStringLiteral("strength"), wifiNow.value(QStringLiteral("strength")));
        }
        for (const QJsonValue& v : devices) {
            if (v.toObject().value(QStringLiteral("connection")).toString() == pc.value(QStringLiteral("name")).toString()) {
                pc.insert(QStringLiteral("iface"), v.toObject().value(QStringLiteral("iface")));
                pc.insert(QStringLiteral("ip4"), v.toObject().value(QStringLiteral("ip4")));
                if (v.toObject().contains(QStringLiteral("speedMbps")))
                    pc.insert(QStringLiteral("speedMbps"), v.toObject().value(QStringLiteral("speedMbps")));
                break;
            }
        }
        o.insert(QStringLiteral("primary"), pc);
    }
    o.insert(QStringLiteral("vpnActive"), std::any_of(vpns.begin(), vpns.end(), [](const QJsonValue& v) {
                 return v.toObject().value(QStringLiteral("active")).toBool(); }));
    return o;
}

bool NetworkIntegration::act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e)
{
    if (!dbx::running(bus(), S)) {
        e = QStringLiteral("NetworkManager is not running");
        return false;
    }
    auto wifiDevice = [&]() -> QString {
        const QDBusMessage d = dbx::call(bus(), S, P, S, QStringLiteral("GetDevices"));
        if (d.arguments().isEmpty())
            return {};
        for (const QString& dp : dbx::toPaths(d.arguments().first()))
            if (dbx::get(bus(), S, dp, DEV, QStringLiteral("DeviceType")).toUInt() == 2)
                return dp;
        return {};
    };
    if (a == QLatin1String("setWifiEnabled")) {
        return dbx::set(bus(), S, P, S, QStringLiteral("WirelessEnabled"), p.value(QStringLiteral("enabled")).toBool(), &e);
    }
    if (a == QLatin1String("scan")) {
        const QString dev = wifiDevice();
        if (dev.isEmpty()) { e = QStringLiteral("no Wi-Fi adapter"); return false; }
        e = dbx::errorOf(dbx::call(bus(), S, dev, WIFI, QStringLiteral("RequestScan"), { QVariantMap() }, dbx::kActionTimeoutMs, true));
        return e.isEmpty();
    }
    if (a == QLatin1String("connect")) {
        const QByteArray ssid = p.value(QStringLiteral("ssid")).toString().toUtf8();
        if (ssid.isEmpty()) { e = QStringLiteral("which network? ('ssid')"); return false; }
        for (const Saved& s : savedConnections()) {
            if (s.ssid != ssid)
                continue;
            const QDBusObjectPath root(QStringLiteral("/"));
            const QDBusMessage m = dbx::call(bus(), S, P, S, QStringLiteral("ActivateConnection"),
                                             { QVariant::fromValue(QDBusObjectPath(s.path)), QVariant::fromValue(root), QVariant::fromValue(root) },
                                             dbx::kActionTimeoutMs, true);
            e = dbx::errorOf(m);
            r.insert(QStringLiteral("connecting"), s.id);
            return e.isEmpty();
        }
        // Not saved yet: only an open network can be joined without a password.
        const QString dev = wifiDevice();
        if (dev.isEmpty()) { e = QStringLiteral("no Wi-Fi adapter"); return false; }
        const QDBusMessage all = dbx::call(bus(), S, dev, WIFI, QStringLiteral("GetAllAccessPoints"));
        for (const QString& ap : all.arguments().isEmpty() ? QStringList() : dbx::toPaths(all.arguments().first())) {
            const QVariantMap info = dbx::getAll(bus(), S, ap, AP);
            if (dbx::toBytes(info.value(QStringLiteral("Ssid"))) != ssid)
                continue;
            if (secured(info)) {
                e = QStringLiteral("this network needs a password: join it once in the system's Wi-Fi settings, then it is one tap here");
                return false;
            }
            const QDBusMessage m = dbx::call(bus(), S, P, S, QStringLiteral("AddAndActivateConnection"),
                                             { QVariant::fromValue(QMap<QString, QVariantMap>()), QVariant::fromValue(QDBusObjectPath(dev)),
                                               QVariant::fromValue(QDBusObjectPath(ap)) },
                                             dbx::kActionTimeoutMs, true);
            e = dbx::errorOf(m);
            return e.isEmpty();
        }
        e = QStringLiteral("that network is not in range");
        return false;
    }
    if (a == QLatin1String("disconnect")) {
        const QString iface = p.value(QStringLiteral("iface")).toString();
        const QDBusMessage d = dbx::call(bus(), S, P, S, QStringLiteral("GetDeviceByIpIface"), { iface });
        if (!dbx::errorOf(d).isEmpty() || d.arguments().isEmpty()) { e = QStringLiteral("no device '%1'").arg(iface); return false; }
        e = dbx::errorOf(dbx::call(bus(), S, dbx::toPath(d.arguments().first()), DEV, QStringLiteral("Disconnect"), {},
                                   dbx::kActionTimeoutMs, true));
        return e.isEmpty();
    }
    if (a == QLatin1String("setVpn")) {
        const QString uuid = p.value(QStringLiteral("uuid")).toString();
        const bool on = p.value(QStringLiteral("active")).toBool();
        const QVariantMap m = dbx::getAll(bus(), S, P, S);
        if (!on) {
            for (const QString& ac : dbx::toPaths(m.value(QStringLiteral("ActiveConnections")))) {
                if (dbx::get(bus(), S, ac, ACTIVE, QStringLiteral("Uuid")).toString() != uuid)
                    continue;
                e = dbx::errorOf(dbx::call(bus(), S, P, S, QStringLiteral("DeactivateConnection"),
                                           { QVariant::fromValue(QDBusObjectPath(ac)) }, dbx::kActionTimeoutMs, true));
                return e.isEmpty();
            }
            return true;   // already off
        }
        for (const Saved& s : savedConnections()) {
            if (s.uuid != uuid || s.type != QLatin1String("vpn"))
                continue;
            const QDBusObjectPath root(QStringLiteral("/"));
            e = dbx::errorOf(dbx::call(bus(), S, P, S, QStringLiteral("ActivateConnection"),
                                       { QVariant::fromValue(QDBusObjectPath(s.path)), QVariant::fromValue(root), QVariant::fromValue(root) },
                                       dbx::kActionTimeoutMs, true));
            return e.isEmpty();
        }
        e = QStringLiteral("no VPN with that id");
        return false;
    }
    e = QStringLiteral("unknown action");
    return false;
}

} // namespace xen
