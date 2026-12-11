// edgeline: newline-delimited JSON RPC over a UNIX socket.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The agent owns every device; the UI owns none of them and talks to the agent
// through this. Framing is one JSON object per line, which is trivial to drive
// from a shell with socat while no UI exists yet, and that property is worth
// keeping: agent bugs and UI bugs stay separable.
//
// Wire format
//   request   {"id":1,"method":"ddc.set","params":{...}}
//   response  {"id":1,"result":{...}}  |  {"id":1,"error":"..."}
//   event     {"event":"touch","data":{...}}          (server to client, unsolicited)
//
// Every server also answers the built-in `rpc.methods`, which returns
// {"methods":[...]}: all registered names, sorted. `edgeline methods` prints it.
//
// The socket lives at $XDG_RUNTIME_DIR/edgeline.sock, which is already
// per-user and mode 0700, so no other user can reach it. There is no
// authentication beyond that and there should not be: this speaks for the
// logged-in user to their own hardware.
#pragma once

#include <QJsonObject>
#include <QLocalServer>
#include <QObject>
#include <functional>

class QLocalSocket;

namespace xen {

class RpcServer : public QObject {
    Q_OBJECT
public:
    // A handler either fills `result` and returns true, or fills `error` and
    // returns false. Long operations should instead return immediately and
    // emit an event later.
    using Handler = std::function<bool(const QJsonObject& params, QJsonObject& result, QString& error)>;

    // Every connection gets an id that is never reused for the life of the
    // server, so a subscription keyed by it cannot be inherited by whoever
    // connects next on a recycled socket pointer.
    using ClientId = quint64;

    // A reply that a handler finishes later. Call defer() inside a handler,
    // return true, and hand the token to complete() or fail() once the work is
    // done. A token for a client that has gone away is silently dropped.
    struct Deferred {
        ClientId client = 0;
        QJsonValue id;
        [[nodiscard]] bool valid() const { return client != 0; }
    };

    explicit RpcServer(QObject* parent = nullptr);
    ~RpcServer() override;

    // Default path is $XDG_RUNTIME_DIR/edgeline.sock, falling back to
    // /run/user/<uid>/ when the variable is unset (cron, some display managers).
    static QString defaultSocketPath();

    bool listen(const QString& path = QString());
    void stop();
    [[nodiscard]] QString socketPath() const { return m_path; }
    [[nodiscard]] QString lastError() const { return m_error; }
    [[nodiscard]] int clientCount() const;

    void addMethod(const QString& name, Handler fn);

    // Run a method in-process, as no client (D-Bus calls come in this way).
    // A handler that defers gets an invalid token: its reply is dropped, so
    // only methods that answer at once are worth calling here.
    bool invoke(const QString& name, const QJsonObject& params, QJsonObject& result, QString& error);

    // Push to every connected client. Used for touch, sensors, device
    // hotplug and DDC log lines.
    void broadcast(const QString& event, const QJsonObject& data);
    // Push to one client only. A no-op if it has disconnected.
    void sendTo(ClientId client, const QString& event, const QJsonObject& data);

    // The connection whose request is being handled right now; 0 outside a
    // handler. This is how per-connection state (subscriptions) finds its owner.
    [[nodiscard]] ClientId currentClient() const { return m_current; }

    // Only valid inside a handler. Suppresses the automatic reply.
    Deferred defer();
    void complete(const Deferred& d, const QJsonObject& result);
    void fail(const Deferred& d, const QString& error);

signals:
    // Every broadcast, for in-process listeners (the D-Bus service).
    void broadcasted(const QString& event, const QJsonObject& data);
    void clientConnected();
    void clientDisconnected();
    // Emitted for every connection that closes, before clientDisconnected().
    void clientGone(quint64 client);

private:
    void onNewConnection();
    void onReadyRead(QLocalSocket* sock);
    void dispatch(QLocalSocket* sock, const QJsonObject& msg);
    static void sendLine(QLocalSocket* sock, const QJsonObject& obj);
    void sendReply(const Deferred& d, const QJsonObject& body);

    struct Client {
        ClientId id = 0;
        QByteArray buffer;
    };

    QLocalServer* m_server = nullptr;
    QString m_path;
    QString m_error;
    QHash<QLocalSocket*, Client> m_clients;
    QHash<ClientId, QLocalSocket*> m_byId;
    QHash<QString, Handler> m_methods;
    ClientId m_nextId = 1;
    ClientId m_current = 0;
    QJsonValue m_currentRequestId;
    bool m_deferred = false;
};

} // namespace xen
