// edgeline: desktop notifications, as they are delivered to whoever shows them.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A notification is a method call to org.freedesktop.Notifications, not a
// signal. You cannot subscribe to it: only a bus monitor sees method calls
// addressed to somebody else, which is what org.freedesktop.DBus.Monitoring
// exists for.
//
// That is also why this one class uses libdbus directly instead of QtDBus.
// QtDBus routes incoming messages to registered objects and subscribed
// signals, and offers no message filter to hang a monitor on, so a monitored
// method call would arrive and be dropped.
//
// The connection is private and monitor only. Once BecomeMonitor succeeds the
// bus refuses to let that connection send anything at all, so this cannot act
// on the user's behalf even by mistake: it can only watch.
#pragma once

#include <QDateTime>
#include <QList>
#include <QString>

struct DBusConnection;

namespace xen {

struct Notification {
    quint32 id = 0;    // ours, unique for the life of the agent
    QString app;       // app_name as the sender gave it
    QString summary;   // the bold line
    QString body;
    QString icon;      // app_icon, or the desktop-entry hint: a theme name or a path
    int urgency = 1;   // 0 low, 1 normal, 2 critical (the urgency hint)
    QString source = QStringLiteral("desktop"); // "desktop", or "dbus" for Ctl1.Notify
    QDateTime when;
};

class NotificationWatcher {
public:
    NotificationWatcher() = default;
    ~NotificationWatcher();
    NotificationWatcher(const NotificationWatcher&) = delete;
    NotificationWatcher& operator=(const NotificationWatcher&) = delete;

    // Idempotent. False when there is no session bus, or when the bus refuses
    // to make us a monitor, which is a policy decision on some systems and not
    // something to retry in a loop.
    bool start();

    // Non-blocking. Call it from the existing poll; notifications are rare
    // enough that a second of latency on a wall panel is not worth a thread.
    void pump();

    [[nodiscard]] bool active() const { return m_conn != nullptr; }
    [[nodiscard]] QString error() const { return m_error; }
    [[nodiscard]] QList<Notification> recent() const { return m_recent; }
    void clear() { if (!m_recent.isEmpty()) { m_recent.clear(); ++m_rev; } }
    // One notification gone (a tap on the panel); false when there was none.
    bool dismiss(quint32 id);
    // A notification for the panel only, from dev.edgeline.Ctl1.Notify: it
    // never reaches the desktop. Returns its id.
    quint32 post(Notification n);
    // Bumped on every change, so a caller can tell "something new" cheaply.
    [[nodiscard]] quint64 revision() const { return m_rev; }
    // Who owns org.freedesktop.Notifications right now (a unique name), so
    // the filter can tell a submitted notification from the daemon's own
    // re-issue. Not for general use.
    [[nodiscard]] const QByteArray& daemonOwner() const { return m_owner; }

    // Called by the bus filter, which is a free function in the .cpp because
    // libdbus takes a C callback. Not for general use.
    void record(const Notification& n);

private:
    void refreshOwner();

    DBusConnection* m_conn = nullptr;
    DBusConnection* m_query = nullptr;   // an ordinary connection, for GetNameOwner
    QByteArray m_owner;
    qint64 m_ownerAtMs = 0;
    QString m_error;
    QList<Notification> m_recent;   // newest first
    quint32 m_nextId = 1;
    quint64 m_rev = 0;
    bool m_tried = false;
};

} // namespace xen
