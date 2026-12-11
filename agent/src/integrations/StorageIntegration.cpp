// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QJsonArray>

namespace xen {
namespace {

const QString S = QStringLiteral("org.freedesktop.UDisks2");
const QString P = QStringLiteral("/org/freedesktop/UDisks2");
const QString DRIVE = QStringLiteral("org.freedesktop.UDisks2.Drive");
const QString BLOCK = QStringLiteral("org.freedesktop.UDisks2.Block");
const QString FS = QStringLiteral("org.freedesktop.UDisks2.Filesystem");

QDBusConnection bus() { return QDBusConnection::systemBus(); }

struct Volume {
    QString path, device, label, fs, drive;
    qulonglong size = 0;
    QStringList mounts;
    bool system = false;
};

QList<Volume> volumes(const dbx::Objects& objs)
{
    QList<Volume> out;
    for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
        if (!it->contains(BLOCK) || !it->contains(FS) || it->contains(QStringLiteral("org.freedesktop.UDisks2.Loop")))
            continue;
        const QVariantMap b = it->value(BLOCK);
        if (b.value(QStringLiteral("HintIgnore")).toBool())
            continue;
        Volume v;
        v.path = it.key();
        v.device = QString::fromUtf8(dbx::toBytes(b.value(QStringLiteral("Device"))));
        v.label = b.value(QStringLiteral("IdLabel")).toString();
        v.fs = b.value(QStringLiteral("IdType")).toString();
        v.drive = dbx::toPath(b.value(QStringLiteral("Drive")));
        v.size = b.value(QStringLiteral("Size")).toULongLong();
        v.system = b.value(QStringLiteral("HintSystem")).toBool();
        for (const QByteArray& m : dbx::toByteList(it->value(FS).value(QStringLiteral("MountPoints"))))
            v.mounts.append(QString::fromUtf8(m));
        out.append(v);
    }
    return out;
}

} // namespace

StorageIntegration::StorageIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("storage"), pool, parent) {}

QStringList StorageIntegration::actions() const
{
    return { QStringLiteral("mount"), QStringLiteral("unmount"), QStringLiteral("eject") };
}

void StorageIntegration::listen()
{
    QDBusConnection b = bus();
    b.connect(S, QString(), QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("PropertiesChanged"),
              this, SLOT(busChanged()));
    b.connect(S, P, QStringLiteral("org.freedesktop.DBus.ObjectManager"), QStringLiteral("InterfacesAdded"), this, SLOT(busChanged()));
    b.connect(S, P, QStringLiteral("org.freedesktop.DBus.ObjectManager"), QStringLiteral("InterfacesRemoved"), this, SLOT(busChanged()));
}

QJsonObject StorageIntegration::read()
{
    QJsonObject o;
    if (!dbx::running(bus(), S)) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("UDisks2 is not running"));
        return o;
    }
    const dbx::Objects objs = dbx::managedObjects(bus(), S, P);
    const QList<Volume> vols = volumes(objs);
    QJsonArray drives;
    int removable = 0;
    for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
        if (!it->contains(DRIVE))
            continue;
        const QVariantMap d = it->value(DRIVE);
        const bool rem = d.value(QStringLiteral("Removable")).toBool() || d.value(QStringLiteral("ConnectionBus")).toString() == QLatin1String("usb");
        QJsonArray dv;
        for (const Volume& v : vols) {
            if (v.drive != it.key())
                continue;
            dv.append(QJsonObject{ { QStringLiteral("device"), v.device }, { QStringLiteral("label"), v.label },
                                   { QStringLiteral("fs"), v.fs }, { QStringLiteral("size"), double(v.size) },
                                   { QStringLiteral("mounts"), QJsonArray::fromStringList(v.mounts) },
                                   { QStringLiteral("system"), v.system } });
        }
        const qulonglong size = d.value(QStringLiteral("Size")).toULongLong();
        if (!size && dv.isEmpty())
            continue;   // an empty card reader slot
        if (rem) ++removable;
        drives.append(QJsonObject{
            { QStringLiteral("id"), d.value(QStringLiteral("Id")).toString() },
            { QStringLiteral("model"), d.value(QStringLiteral("Model")).toString() },
            { QStringLiteral("vendor"), d.value(QStringLiteral("Vendor")).toString() },
            { QStringLiteral("size"), double(size) },
            { QStringLiteral("bus"), d.value(QStringLiteral("ConnectionBus")).toString() },
            { QStringLiteral("removable"), rem },
            { QStringLiteral("ejectable"), d.value(QStringLiteral("Ejectable")).toBool() || d.value(QStringLiteral("CanPowerOff")).toBool() },
            { QStringLiteral("rotational"), d.value(QStringLiteral("RotationRate")).toInt() > 0 },
            { QStringLiteral("volumes"), dv } });
    }
    o.insert(QStringLiteral("available"), true);
    o.insert(QStringLiteral("drives"), drives);
    o.insert(QStringLiteral("removable"), removable);
    return o;
}

bool StorageIntegration::act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e)
{
    if (!dbx::running(bus(), S)) {
        e = QStringLiteral("UDisks2 is not running");
        return false;
    }
    const dbx::Objects objs = dbx::managedObjects(bus(), S, P);
    const QList<Volume> vols = volumes(objs);
    if (a == QLatin1String("mount") || a == QLatin1String("unmount")) {
        const QString dev = p.value(QStringLiteral("device")).toString();
        for (const Volume& v : vols) {
            if (v.device != dev)
                continue;
            // The system's own disks stay put: unmounting / from a panel is
            // not a feature.
            if (a == QLatin1String("unmount") && v.system) {
                e = QStringLiteral("%1 is a system volume").arg(dev);
                return false;
            }
            const QDBusMessage m = dbx::call(bus(), S, v.path, FS, a == QLatin1String("mount") ? QStringLiteral("Mount") : QStringLiteral("Unmount"),
                                             { QVariantMap() }, dbx::kActionTimeoutMs, true);
            e = dbx::errorOf(m);
            if (e.isEmpty() && a == QLatin1String("mount") && !m.arguments().isEmpty())
                r.insert(QStringLiteral("mountedAt"), m.arguments().first().toString());
            return e.isEmpty();
        }
        e = QStringLiteral("no volume %1").arg(dev);
        return false;
    }
    if (a == QLatin1String("eject")) {
        const QString id = p.value(QStringLiteral("drive")).toString();
        for (auto it = objs.constBegin(); it != objs.constEnd(); ++it) {
            if (!it->contains(DRIVE) || it->value(DRIVE).value(QStringLiteral("Id")).toString() != id)
                continue;
            const QVariantMap d = it->value(DRIVE);
            if (!d.value(QStringLiteral("Removable")).toBool() && d.value(QStringLiteral("ConnectionBus")).toString() != QLatin1String("usb")) {
                e = QStringLiteral("only removable drives can be ejected");
                return false;
            }
            // Unmount everything on it first, then eject (or power off a USB disk).
            for (const Volume& v : vols) {
                if (v.drive != it.key() || v.mounts.isEmpty())
                    continue;
                e = dbx::errorOf(dbx::call(bus(), S, v.path, FS, QStringLiteral("Unmount"), { QVariantMap() }, dbx::kActionTimeoutMs, true));
                if (!e.isEmpty())
                    return false;
            }
            const bool canEject = d.value(QStringLiteral("Ejectable")).toBool();
            e = dbx::errorOf(dbx::call(bus(), S, it.key(), DRIVE, canEject ? QStringLiteral("Eject") : QStringLiteral("PowerOff"),
                                       { QVariantMap() }, dbx::kActionTimeoutMs, true));
            return e.isEmpty();
        }
        e = QStringLiteral("no drive %1").arg(id);
        return false;
    }
    e = QStringLiteral("unknown action");
    return false;
}

} // namespace xen
