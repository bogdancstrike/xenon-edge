// edgeline: one Linux service (NetworkManager, UPower, ...) as the agent sees it.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// An integration owns a "domain" ("network", "power", ...). Its state is one
// JSON object; the hub publishes it as <domain>.getStatus and pushes
// <domain>.changed whenever it changes. Actions are <domain>.<action>.
//
// read() and act() run on the hub's worker threads with synchronous D-Bus
// calls that carry short timeouts, so the agent's event loop (touch, the
// socket) never waits on a desktop service. They must therefore not touch any
// member that the event loop changes: they see only what the constructor set.
//
// Refreshes are event driven where the service sends signals (listen()
// connects them) and polled only while a client watches the domain.
#pragma once

#include <QElapsedTimer>
#include <QJsonObject>
#include <QObject>
#include <QStringList>
#include <QTimer>

#include <functional>

class QThreadPool;

namespace xen {

class Integration : public QObject {
    Q_OBJECT
public:
    using Done = std::function<void(bool ok, const QJsonObject& result, const QString& error)>;

    Integration(const QString& domain, QThreadPool* pool, QObject* parent = nullptr);

    [[nodiscard]] QString domain() const { return m_domain; }
    // The action names this domain accepts, without the domain prefix.
    [[nodiscard]] virtual QStringList actions() const = 0;
    // While watched: re-read this often (0 = only when the bus says so, plus
    // a slow safety refresh).
    [[nodiscard]] virtual int pollMs() const { return 0; }

    // Connect the service's change signals; called once, on the event loop.
    virtual void listen() {}

    void setWatched(bool on);
    [[nodiscard]] bool watched() const { return m_watched; }
    [[nodiscard]] bool hasState() const { return m_has; }
    [[nodiscard]] QJsonObject state() const { return m_state; }
    [[nodiscard]] qint64 ageMs() const { return m_has ? m_age.elapsed() : -1; }

    // Schedule a read. Coalesced: one in flight, at most one queued behind it.
    void refresh();
    // Call `done` once the next read lands (now, if one is not needed).
    void whenReady(const std::function<void()>& done);
    void runAction(const QString& action, const QJsonObject& params, const Done& done);

signals:
    void changed(const QString& domain, const QJsonObject& state);

public slots:
    // For bus signals: a short debounce, then a refresh if anyone cares.
    void busChanged();

protected:
    virtual QJsonObject read() = 0;
    virtual bool act(const QString& action, const QJsonObject& params, QJsonObject& result, QString& error) = 0;

private:
    void landed(const QJsonObject& s);

    QString m_domain;
    QThreadPool* m_pool;
    QJsonObject m_state;
    bool m_has = false;
    bool m_watched = false;
    bool m_inFlight = false;
    bool m_again = false;
    QElapsedTimer m_age;
    QTimer m_debounce;
    QTimer m_poll;
    QList<std::function<void()>> m_waiting;
};

} // namespace xen
