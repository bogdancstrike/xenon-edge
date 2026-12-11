// SPDX-License-Identifier: GPL-3.0-or-later
#include "agent/DBusService.h"

#include "ipc/RpcServer.h"

#include <QDBusConnection>
#include <QDBusConnectionInterface>
#include <QDBusMessage>
#include <QJsonArray>

namespace xen {

DBusService::DBusService(RpcServer* rpc, QObject* parent)
    : QObject(parent), m_rpc(rpc)
{
    connect(m_rpc, &RpcServer::broadcasted, this, &DBusService::onBroadcast);
}

bool DBusService::start(QString* why)
{
    QDBusConnection bus = QDBusConnection::sessionBus();
    if (!bus.isConnected()) {
        if (why) *why = QStringLiteral("no session bus");
        return false;
    }
    if (!bus.registerObject(QString::fromLatin1(kPath), this,
                            QDBusConnection::ExportAllSlots | QDBusConnection::ExportAllSignals
                                | QDBusConnection::ExportAllProperties)) {
        if (why) *why = QStringLiteral("could not register %1").arg(QLatin1String(kPath));
        return false;
    }
    if (!bus.registerService(QString::fromLatin1(kService))) {
        if (why) *why = bus.lastError().message();
        bus.unregisterObject(QString::fromLatin1(kPath));
        return false;
    }
    m_lastMode = mode();
    m_lastPage = activePage();
    for (const QVariant& v : GetNotifications())
        m_seen.append(v.toMap().value(QStringLiteral("id")).toUInt());
    return true;
}

QJsonObject DBusService::call(const QString& method, const QJsonObject& params)
{
    QJsonObject r;
    QString e;
    if (!m_rpc->invoke(method, params, r, e)) {
        // Turn the agent's refusal into a D-Bus error for the caller.
        if (calledFromDBus())
            sendErrorReply(QStringLiteral("dev.edgeline.Ctl1.Error.Failed"), e);
        return {};
    }
    return r;
}

// ------------------------------------------------------------ properties

QString DBusService::version() const { return QStringLiteral(EDGELINE_VERSION); }

QString DBusService::mode()
{
    QJsonObject r; QString e;
    m_rpc->invoke(QStringLiteral("mode.get"), {}, r, e);
    // "theme" is the agent's word for the dashboard on the panel.
    return r.value(QStringLiteral("mode")).toString() == QLatin1String("theme") ? QStringLiteral("dashboard")
                                                                                 : QStringLiteral("desktop");
}

QString DBusService::activePage()
{
    QJsonObject r; QString e;
    m_rpc->invoke(QStringLiteral("pages.get"), {}, r, e);
    return r.value(QStringLiteral("active")).toString();
}

int DBusService::brightness()
{
    QJsonObject r; QString e;
    m_rpc->invoke(QStringLiteral("ddc.state"), {}, r, e);
    const QJsonObject v = r.value(QStringLiteral("values")).toObject().value(QStringLiteral("10")).toObject();
    const int max = v.value(QStringLiteral("max")).toInt(100);
    const int val = v.value(QStringLiteral("value")).toInt(-1);
    return val < 0 || max <= 0 ? -1 : qRound(100.0 * val / max);
}

uint DBusService::notificationCount() { return uint(GetNotifications().size()); }

// ------------------------------------------------------------ methods

void DBusService::ShowDashboard() { call(QStringLiteral("mode.toggle"), { { QStringLiteral("mode"), QStringLiteral("theme") } }); }
void DBusService::HideDashboard() { call(QStringLiteral("mode.toggle"), { { QStringLiteral("mode"), QStringLiteral("desktop") } }); }
void DBusService::ToggleDashboard()
{
    call(QStringLiteral("mode.toggle"),
         { { QStringLiteral("mode"), mode() == QLatin1String("dashboard") ? QStringLiteral("desktop") : QStringLiteral("theme") } });
}
void DBusService::ShowPageMenu() { call(QStringLiteral("pages.menu"), { { QStringLiteral("show"), true } }); }
void DBusService::NextPage() { call(QStringLiteral("pages.activate"), { { QStringLiteral("step"), 1 } }); }
void DBusService::PreviousPage() { call(QStringLiteral("pages.activate"), { { QStringLiteral("step"), -1 } }); }
void DBusService::ShowPage(const QString& id) { call(QStringLiteral("pages.activate"), { { QStringLiteral("id"), id } }); }

QVariantMap DBusService::ListPages()
{
    QVariantMap out;
    for (const QJsonValue& v : call(QStringLiteral("pages.get")).value(QStringLiteral("pages")).toArray()) {
        const QJsonObject p = v.toObject();
        out.insert(p.value(QStringLiteral("id")).toString(), p.value(QStringLiteral("name")).toString());
    }
    return out;
}

void DBusService::SetBrightness(int percent)
{
    QJsonObject r; QString e;
    m_rpc->invoke(QStringLiteral("ddc.state"), {}, r, e);
    const int max = r.value(QStringLiteral("values")).toObject().value(QStringLiteral("10")).toObject()
                        .value(QStringLiteral("max")).toInt(100);
    call(QStringLiteral("ddc.set"), { { QStringLiteral("code"), 0x10 },
                                      { QStringLiteral("value"), qRound(qBound(0, percent, 100) * (max > 0 ? max : 100) / 100.0) } });
}

uint DBusService::Notify(const QString& app, const QString& summary, const QString& body)
{
    return uint(call(QStringLiteral("notifications.post"),
                     { { QStringLiteral("app"), app }, { QStringLiteral("summary"), summary }, { QStringLiteral("body"), body } })
                    .value(QStringLiteral("id")).toInt());
}

QVariantList DBusService::GetNotifications()
{
    QJsonObject r; QString e;
    m_rpc->invoke(QStringLiteral("notifications.list"), {}, r, e);
    QVariantList out;
    for (const QJsonValue& v : r.value(QStringLiteral("notifications")).toArray()) {
        const QJsonObject n = v.toObject();
        QVariantMap m;
        m.insert(QStringLiteral("id"), uint(n.value(QStringLiteral("id")).toInt()));
        for (const char* k : { "app", "summary", "body", "icon", "source" })
            m.insert(QString::fromLatin1(k), n.value(QString::fromLatin1(k)).toString());
        m.insert(QStringLiteral("urgency"), n.value(QStringLiteral("urgency")).toInt());
        m.insert(QStringLiteral("when"), qint64(n.value(QStringLiteral("whenMs")).toDouble()));
        out.append(m);
    }
    return out;
}

void DBusService::DismissNotification(uint id) { call(QStringLiteral("notifications.dismiss"), { { QStringLiteral("id"), int(id) } }); }
void DBusService::ClearNotifications() { call(QStringLiteral("notifications.clear")); }

// ------------------------------------------------------------ events

void DBusService::propertiesChanged(const QVariantMap& changed)
{
    QDBusMessage sig = QDBusMessage::createSignal(QString::fromLatin1(kPath),
                                                  QStringLiteral("org.freedesktop.DBus.Properties"),
                                                  QStringLiteral("PropertiesChanged"));
    sig << QString::fromLatin1(kInterface) << changed << QStringList();
    QDBusConnection::sessionBus().send(sig);
}

void DBusService::onBroadcast(const QString& event, const QJsonObject& data)
{
    if (event == QLatin1String("mode")) {
        const QString m = data.value(QStringLiteral("mode")).toString() == QLatin1String("theme")
            ? QStringLiteral("dashboard") : QStringLiteral("desktop");
        if (m != m_lastMode) {
            m_lastMode = m;
            emit ModeChanged(m);
            propertiesChanged({ { QStringLiteral("Mode"), m } });
        }
    } else if (event == QLatin1String("pages")) {
        const QString id = data.value(QStringLiteral("active")).toString();
        if (!id.isEmpty() && id != m_lastPage) {
            m_lastPage = id;
            emit PageChanged(id);
            propertiesChanged({ { QStringLiteral("ActivePage"), id } });
        }
    } else if (event == QLatin1String("notifications")) {
        const QJsonArray list = data.value(QStringLiteral("notifications")).toArray();
        QList<uint> ids;
        // Oldest first, so listeners see them in the order they came.
        for (qsizetype i = list.size() - 1; i >= 0; --i) {
            const QJsonObject n = list.at(i).toObject();
            const uint id = uint(n.value(QStringLiteral("id")).toInt());
            ids.append(id);
            if (!m_seen.contains(id))
                emit NotificationAdded(id, n.value(QStringLiteral("app")).toString(),
                                       n.value(QStringLiteral("summary")).toString(),
                                       n.value(QStringLiteral("body")).toString());
        }
        m_seen = ids;
        emit NotificationsChanged(uint(list.size()));
        propertiesChanged({ { QStringLiteral("NotificationCount"), uint(list.size()) } });
    } else if (event == QLatin1String("ddc")) {
        const QJsonObject v = data.value(QStringLiteral("values")).toObject().value(QStringLiteral("10")).toObject();
        if (v.contains(QStringLiteral("value")) && v.value(QStringLiteral("max")).toInt() > 0)
            propertiesChanged({ { QStringLiteral("Brightness"),
                                  qRound(100.0 * v.value(QStringLiteral("value")).toInt() / v.value(QStringLiteral("max")).toInt()) } });
    }
}

} // namespace xen
