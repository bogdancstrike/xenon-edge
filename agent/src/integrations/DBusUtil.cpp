// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"

#include <QDBusMetaType>
#include <QDBusObjectPath>
#include <QDBusVariant>

namespace xen::dbx {

bool running(const QDBusConnection& bus, const QString& service)
{
    const QDBusMessage r = call(bus, QStringLiteral("org.freedesktop.DBus"), QStringLiteral("/org/freedesktop/DBus"),
                                QStringLiteral("org.freedesktop.DBus"), QStringLiteral("NameHasOwner"), { service });
    return r.type() == QDBusMessage::ReplyMessage && !r.arguments().isEmpty() && r.arguments().first().toBool();
}

QDBusMessage call(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface,
                  const QString& method, const QVariantList& args, int timeoutMs, bool interactive)
{
    QDBusMessage m = QDBusMessage::createMethodCall(service, path, iface, method);
    m.setArguments(args);
    // Never start a service just to ask it something.
    m.setAutoStartService(false);
    if (interactive)
        m.setInteractiveAuthorizationAllowed(true);
    return QDBusConnection(bus).call(m, QDBus::Block, timeoutMs);
}

QString errorOf(const QDBusMessage& reply)
{
    if (reply.type() == QDBusMessage::ErrorMessage) {
        const QString msg = reply.errorMessage();
        return msg.isEmpty() ? reply.errorName() : msg;
    }
    if (reply.type() != QDBusMessage::ReplyMessage)
        return QStringLiteral("no answer");
    return {};
}

QVariantMap getAll(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface)
{
    const QDBusMessage r = call(bus, service, path, QStringLiteral("org.freedesktop.DBus.Properties"),
                                QStringLiteral("GetAll"), { iface });
    if (r.type() != QDBusMessage::ReplyMessage || r.arguments().isEmpty())
        return {};
    return toMap(r.arguments().first());
}

QVariant get(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface,
             const QString& prop)
{
    const QDBusMessage r = call(bus, service, path, QStringLiteral("org.freedesktop.DBus.Properties"),
                                QStringLiteral("Get"), { iface, prop });
    if (r.type() != QDBusMessage::ReplyMessage || r.arguments().isEmpty())
        return {};
    return r.arguments().first().value<QDBusVariant>().variant();
}

bool set(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface,
         const QString& prop, const QVariant& value, QString* error)
{
    const QDBusMessage r = call(bus, service, path, QStringLiteral("org.freedesktop.DBus.Properties"),
                                QStringLiteral("Set"), { iface, prop, QVariant::fromValue(QDBusVariant(value)) },
                                kActionTimeoutMs, true);
    const QString e = errorOf(r);
    if (!e.isEmpty() && error)
        *error = e;
    return e.isEmpty();
}

Objects managedObjects(const QDBusConnection& bus, const QString& service, const QString& path)
{
    Objects out;
    const QDBusMessage r = call(bus, service, path, QStringLiteral("org.freedesktop.DBus.ObjectManager"),
                                QStringLiteral("GetManagedObjects"));
    if (r.type() != QDBusMessage::ReplyMessage || r.arguments().isEmpty())
        return out;
    const QDBusArgument arg = r.arguments().first().value<QDBusArgument>();
    arg.beginMap();
    while (!arg.atEnd()) {
        arg.beginMapEntry();
        QDBusObjectPath p;
        arg >> p;
        QMap<QString, QVariantMap> ifaces;
        arg.beginMap();
        while (!arg.atEnd()) {
            arg.beginMapEntry();
            QString name;
            QVariantMap props;
            arg >> name >> props;
            arg.endMapEntry();
            ifaces.insert(name, props);
        }
        arg.endMap();
        arg.endMapEntry();
        out.insert(p.path(), ifaces);
    }
    arg.endMap();
    return out;
}

QVariantMap toMap(const QVariant& v)
{
    if (v.canConvert<QDBusArgument>() && v.userType() == qMetaTypeId<QDBusArgument>()) {
        QVariantMap m;
        v.value<QDBusArgument>() >> m;
        return m;
    }
    return v.toMap();
}

QList<QVariantMap> toMapList(const QVariant& v)
{
    QList<QVariantMap> out;
    if (v.userType() == qMetaTypeId<QDBusArgument>()) {
        const QDBusArgument arg = v.value<QDBusArgument>();
        arg.beginArray();
        while (!arg.atEnd()) {
            QVariantMap m;
            arg >> m;
            out.append(m);
        }
        arg.endArray();
        return out;
    }
    for (const QVariant& x : v.toList())
        out.append(toMap(x));
    return out;
}

QString toPath(const QVariant& v)
{
    if (v.userType() == qMetaTypeId<QDBusObjectPath>())
        return v.value<QDBusObjectPath>().path();
    return v.toString();
}

QStringList toPaths(const QVariant& v)
{
    QStringList out;
    if (v.userType() == qMetaTypeId<QDBusArgument>()) {
        const QDBusArgument arg = v.value<QDBusArgument>();
        arg.beginArray();
        while (!arg.atEnd()) {
            QDBusObjectPath p;
            arg >> p;
            out.append(p.path());
        }
        arg.endArray();
        return out;
    }
    if (v.userType() == qMetaTypeId<QList<QDBusObjectPath>>()) {
        for (const QDBusObjectPath& p : v.value<QList<QDBusObjectPath>>())
            out.append(p.path());
        return out;
    }
    if (v.userType() == qMetaTypeId<QDBusObjectPath>())
        out.append(v.value<QDBusObjectPath>().path());
    return out;
}

QByteArray toBytes(const QVariant& v)
{
    QByteArray b;
    if (v.userType() == qMetaTypeId<QDBusArgument>())
        v.value<QDBusArgument>() >> b;
    else
        b = v.toByteArray();
    // Device paths (Block.Device, MountPoints) end in a NUL byte.
    while (b.endsWith('\0'))
        b.chop(1);
    return b;
}

QList<QByteArray> toByteList(const QVariant& v)
{
    QList<QByteArray> out;
    if (v.userType() != qMetaTypeId<QDBusArgument>())
        return out;
    const QDBusArgument arg = v.value<QDBusArgument>();
    arg.beginArray();
    while (!arg.atEnd()) {
        QByteArray b;
        arg >> b;
        while (b.endsWith('\0'))
            b.chop(1);
        out.append(b);
    }
    arg.endArray();
    return out;
}

QMap<QString, QVariantMap> toSettings(const QVariant& v)
{
    QMap<QString, QVariantMap> out;
    if (v.userType() != qMetaTypeId<QDBusArgument>())
        return out;
    const QDBusArgument arg = v.value<QDBusArgument>();
    arg.beginMap();
    while (!arg.atEnd()) {
        arg.beginMapEntry();
        QString group;
        QVariantMap props;
        arg >> group >> props;
        arg.endMapEntry();
        out.insert(group, props);
    }
    arg.endMap();
    return out;
}

} // namespace xen::dbx
