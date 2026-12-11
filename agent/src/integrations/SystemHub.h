// edgeline: the Linux integration layer, published through the agent's RPC.
// SPDX-License-Identifier: GPL-3.0-or-later
//
//   <domain>.getStatus            the domain's state (waits for a first read)
//   <domain>.<action>             an action; replies when it has finished
//   system.status                 every domain at once
//   system.watch {domains: [...]} keep these fresh for this client
//   event <domain>.changed        pushed whenever a domain's state changes
//
// Domains: network, power, bluetooth, audio, services, storage, session,
// desktop, printers. Widgets and plugins never see D-Bus names or paths.
#pragma once

#include <QHash>
#include <QObject>
#include <QSet>
#include <QThreadPool>

namespace xen {

class Integration;
class RpcServer;

class SystemHub : public QObject {
    Q_OBJECT
public:
    explicit SystemHub(RpcServer* rpc, QObject* parent = nullptr);
    ~SystemHub() override;

    void start();
    [[nodiscard]] QStringList domains() const;

private:
    void add(Integration* i);
    void rewatch();

    RpcServer* m_rpc;
    QThreadPool m_pool;
    QList<Integration*> m_list;
    QHash<quint64, QSet<QString>> m_watch;   // client -> domains
};

} // namespace xen
