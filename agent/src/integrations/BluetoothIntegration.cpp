// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QJsonArray>
#include <QRegularExpression>

namespace xen {
namespace {

const QString S = QStringLiteral("org.bluez");
const QString ADAPTER = QStringLiteral("org.bluez.Adapter1");
const QString DEVICE = QStringLiteral("org.bluez.Device1");

QDBusConnection bus() { return QDBusConnection::systemBus(); }

bool validAddress(const QString& a)
{
    static const QRegularExpression re(QStringLiteral("^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$"));
    return re.match(a).hasMatch();
}

} // namespace

BluetoothIntegration::BluetoothIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("bluetooth"), pool, parent) {}

QStringList BluetoothIntegration::actions() const
{
    return { QStringLiteral("setPowered"), QStringLiteral("connect"), QStringLiteral("disconnect") };
}

void BluetoothIntegration::listen()
{
    QDBusConnection b = bus();
    b.connect(S, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
    b.connect(S, QStringLiteral("/"), QStringLiteral("org.freedesktop.DBus.ObjectManager"), QStringLiteral("InterfacesAdded"),
              this, SLOT(busChanged()));
    b.connect(S, QStringLiteral("/"), QStringLiteral("org.freedesktop.DBus.ObjectManager"), QStringLiteral("InterfacesRemoved"),
              this, SLOT(busChanged()));
    // bluetoothd starting or stopping.
    b.connect(QStringLiteral("org.freedesktop.DBus"), QStringLiteral("/org/freedesktop/DBus"), QStringLiteral("org.freedesktop.DBus"),
              QStringLiteral("NameOwnerChanged"), QStringList{ S }, QString(), this, SLOT(busChanged()));
}

QJsonObject BluetoothIntegration::read()
{
    QJsonObject o;
    if (!dbx::running(bus(), S)) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("the Bluetooth service is not running"));
        return o;
    }
    const dbx::Objects objs = dbx::managedObjects(bus(), S, QStringLiteral("/"));
    QString adapterPath;
    for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
        if (it->contains(ADAPTER)) {
            const QVariantMap a = it->value(ADAPTER);
            adapterPath = it.key();
            o.insert(QStringLiteral("powered"), a.value(QStringLiteral("Powered")).toBool());
            o.insert(QStringLiteral("discovering"), a.value(QStringLiteral("Discovering")).toBool());
            o.insert(QStringLiteral("name"), a.value(QStringLiteral("Alias")).toString());
            break;
        }
    }
    o.insert(QStringLiteral("available"), !adapterPath.isEmpty());
    if (adapterPath.isEmpty()) {
        o.insert(QStringLiteral("reason"), QStringLiteral("no Bluetooth adapter"));
        return o;
    }
    QJsonArray devices;
    for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
        if (!it->contains(DEVICE))
            continue;
        const QVariantMap d = it->value(DEVICE);
        const bool paired = d.value(QStringLiteral("Paired")).toBool();
        const bool connected = d.value(QStringLiteral("Connected")).toBool();
        if (!paired && !connected)
            continue;
        QJsonObject j{ { QStringLiteral("address"), d.value(QStringLiteral("Address")).toString() },
                       { QStringLiteral("name"), d.value(QStringLiteral("Alias")).toString() },
                       { QStringLiteral("icon"), d.value(QStringLiteral("Icon")).toString() },
                       { QStringLiteral("paired"), paired },
                       { QStringLiteral("connected"), connected } };
        if (it->contains(QStringLiteral("org.bluez.Battery1")))
            j.insert(QStringLiteral("battery"), it->value(QStringLiteral("org.bluez.Battery1")).value(QStringLiteral("Percentage")).toInt());
        devices.append(j);
    }
    o.insert(QStringLiteral("devices"), devices);
    return o;
}

bool BluetoothIntegration::act(const QString& a, const QJsonObject& p, QJsonObject&, QString& e)
{
    if (!dbx::running(bus(), S)) {
        e = QStringLiteral("the Bluetooth service is not running");
        return false;
    }
    const dbx::Objects objs = dbx::managedObjects(bus(), S, QStringLiteral("/"));
    if (a == QLatin1String("setPowered")) {
        for (auto it = objs.constBegin(); it != objs.constEnd(); ++it)
            if (it->contains(ADAPTER))
                return dbx::set(bus(), S, it.key(), ADAPTER, QStringLiteral("Powered"), p.value(QStringLiteral("powered")).toBool(), &e);
        e = QStringLiteral("no Bluetooth adapter");
        return false;
    }
    const QString addr = p.value(QStringLiteral("address")).toString();
    if (!validAddress(addr)) {
        e = QStringLiteral("'address' must look like AA:BB:CC:DD:EE:FF");
        return false;
    }
    for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
        if (!it->contains(DEVICE) || it->value(DEVICE).value(QStringLiteral("Address")).toString().compare(addr, Qt::CaseInsensitive) != 0)
            continue;
        const QString method = a == QLatin1String("connect") ? QStringLiteral("Connect")
                             : a == QLatin1String("disconnect") ? QStringLiteral("Disconnect") : QString();
        if (method.isEmpty()) { e = QStringLiteral("unknown action"); return false; }
        e = dbx::errorOf(dbx::call(bus(), S, it.key(), DEVICE, method, {}, 30000, true));
        return e.isEmpty();
    }
    e = QStringLiteral("no paired device %1").arg(addr);
    return false;
}

} // namespace xen
