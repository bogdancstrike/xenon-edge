// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/SystemHub.h"

#include "integrations/Integrations.h"
#include "ipc/RpcServer.h"

#include <QDBusMetaType>
#include <QJsonArray>

namespace xen {

SystemHub::SystemHub(RpcServer* rpc, QObject* parent)
    : QObject(parent), m_rpc(rpc)
{
    // Enough that a slow service (a polkit prompt waiting on the user) never
    // holds up reads of the others.
    m_pool.setMaxThreadCount(6);
    // a{sa{sv}}, for NetworkManager's AddAndActivateConnection.
    qDBusRegisterMetaType<QMap<QString, QVariantMap>>();
    m_pool.setExpiryTimeout(30000);
    add(new NetworkIntegration(&m_pool, this));
    add(new PowerIntegration(&m_pool, this));
    add(new BluetoothIntegration(&m_pool, this));
    add(new AudioIntegration(&m_pool, this));
    add(new ServicesIntegration(&m_pool, this));
    add(new StorageIntegration(&m_pool, this));
    add(new SessionIntegration(&m_pool, this));
    add(new DesktopIntegration(&m_pool, this));
    add(new PrintersIntegration(&m_pool, this));
    add(new WindowsIntegration(&m_pool, this));
}

SystemHub::~SystemHub()
{
    // Reads hold raw pointers to their integration: let them finish first.
    m_pool.clear();
    m_pool.waitForDone(3000);
}

QStringList SystemHub::domains() const
{
    QStringList out;
    for (const Integration* i : m_list)
        out.append(i->domain());
    return out;
}

void SystemHub::add(Integration* i)
{
    m_list.append(i);
    connect(i, &Integration::changed, this, [this](const QString& domain, const QJsonObject& state) {
        m_rpc->broadcast(domain + QStringLiteral(".changed"), state);
    });

    const QString d = i->domain();
    m_rpc->addMethod(d + QStringLiteral(".getStatus"), [this, i](const QJsonObject&, QJsonObject& r, QString&) {
        const RpcServer::Deferred token = m_rpc->defer();
        if (!token.valid()) {
            // In-process (D-Bus): no waiting, the last state is the answer.
            r = i->state();
            return true;
        }
        i->whenReady([this, i, token] { m_rpc->complete(token, i->state()); });
        return true;
    });
    for (const QString& a : i->actions()) {
        m_rpc->addMethod(d + QLatin1Char('.') + a, [this, i, a](const QJsonObject& p, QJsonObject& r, QString& e) {
            const RpcServer::Deferred token = m_rpc->defer();
            if (!token.valid()) {
                // In-process: start it and say so; the result arrives as an event.
                i->runAction(a, p, [](bool, const QJsonObject&, const QString&) {});
                r.insert(QStringLiteral("started"), true);
                Q_UNUSED(e);
                return true;
            }
            i->runAction(a, p, [this, token](bool ok, const QJsonObject& res, const QString& err) {
                if (ok)
                    m_rpc->complete(token, res);
                else
                    m_rpc->fail(token, err.isEmpty() ? QStringLiteral("failed") : err);
            });
            return true;
        });
    }
}

void SystemHub::start()
{
    for (Integration* i : m_list)
        i->listen();

    m_rpc->addMethod(QStringLiteral("system.status"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        for (Integration* i : m_list) {
            if (!i->hasState())
                i->refresh();
            r.insert(i->domain(), i->state());
        }
        return true;
    });
    m_rpc->addMethod(QStringLiteral("system.watch"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const quint64 client = m_rpc->currentClient();
        if (!client) {
            e = QStringLiteral("system.watch needs a socket client");
            return false;
        }
        QSet<QString> want;
        const QStringList known = domains();
        for (const QJsonValue& v : p.value(QStringLiteral("domains")).toArray()) {
            const QString d = v.toString();
            if (known.contains(d))
                want.insert(d);
        }
        if (want.isEmpty())
            m_watch.remove(client);
        else
            m_watch.insert(client, want);
        rewatch();
        QJsonArray w;
        for (const QString& d : want)
            w.append(d);
        r.insert(QStringLiteral("watching"), w);
        return true;
    });
    connect(m_rpc, &RpcServer::clientGone, this, [this](quint64 client) {
        if (m_watch.remove(client))
            rewatch();
    });
}

void SystemHub::rewatch()
{
    QSet<QString> all;
    for (const QSet<QString>& s : std::as_const(m_watch))
        all.unite(s);
    for (Integration* i : m_list)
        i->setWatched(all.contains(i->domain()));
}

} // namespace xen
