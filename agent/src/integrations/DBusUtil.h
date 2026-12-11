// edgeline: small synchronous Qt D-Bus helpers for the integration layer.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Synchronous on purpose: they only ever run on the integration worker
// threads (Integration::read/act), never on the agent's event loop, and every
// call carries a short timeout so a hung service costs a worker a second and
// a half, not the agent its touch handling. Nothing here auto-starts a
// service: an activatable but stopped daemon (bluetoothd, say) reads as "not
// running" instead of blocking for D-Bus's 25-second activation timeout.
#pragma once

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QMap>
#include <QString>
#include <QStringList>
#include <QVariant>
#include <QVariantList>
#include <QVariantMap>

namespace xen::dbx {

constexpr int kReadTimeoutMs = 1500;
constexpr int kActionTimeoutMs = 120000;   // long enough for a polkit password prompt

// path -> interface -> properties, as org.freedesktop.DBus.ObjectManager gives them.
using Objects = QMap<QString, QMap<QString, QVariantMap>>;

// True when the name has an owner right now (NameHasOwner: never activates).
bool running(const QDBusConnection& bus, const QString& service);

QDBusMessage call(const QDBusConnection& bus, const QString& service, const QString& path,
                  const QString& iface, const QString& method, const QVariantList& args = {},
                  int timeoutMs = kReadTimeoutMs, bool interactive = false);
// The reply's error text, or empty when it is a reply.
QString errorOf(const QDBusMessage& reply);

QVariantMap getAll(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface);
QVariant get(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface,
             const QString& prop);
// Set a property, allowing an interactive polkit prompt. False with a reason.
bool set(const QDBusConnection& bus, const QString& service, const QString& path, const QString& iface,
         const QString& prop, const QVariant& value, QString* error);

Objects managedObjects(const QDBusConnection& bus, const QString& service, const QString& path);

// Unwrapping what QtDBus hands back inside variants.
QVariantMap toMap(const QVariant& v);              // a{sv}
QList<QVariantMap> toMapList(const QVariant& v);   // aa{sv}
QStringList toPaths(const QVariant& v);            // ao (or a single o)
QString toPath(const QVariant& v);                 // o
QByteArray toBytes(const QVariant& v);             // ay
QList<QByteArray> toByteList(const QVariant& v);   // aay
QMap<QString, QVariantMap> toSettings(const QVariant& v);  // a{sa{sv}}

} // namespace xen::dbx
