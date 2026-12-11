// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/NotificationWatcher.h"

#include <dbus/dbus.h>

namespace xen {
namespace {

// Only Notify calls, so the monitor is not handed every message on the bus.
const char* kRule =
    "type='method_call',interface='org.freedesktop.Notifications',member='Notify'";

// A tall tile shows about ten; twenty leaves room for dismissing a few.
constexpr int kKeep = 20;
// The daemon's unique name changes only when the shell restarts.
constexpr qint64 kOwnerRefreshMs = 5000;

QString takeString(DBusMessageIter* it)
{
    if (dbus_message_iter_get_arg_type(it) != DBUS_TYPE_STRING)
        return {};
    const char* s = nullptr;
    dbus_message_iter_get_basic(it, &s);
    dbus_message_iter_next(it);
    return QString::fromUtf8(s ? s : "");
}

DBusHandlerResult filter(DBusConnection*, DBusMessage* msg, void* user)
{
    // Take only calls addressed to the well-known name, which is how an
    // application submits a notification.
    //
    // GNOME Shell re-issues every notification to itself, so a monitor sees
    // each one twice. Measured on this desktop, one notification produced:
    //
    //   sender=:1.375 -> destination=org.freedesktop.Notifications  serial=3
    //   sender=:1.46  -> destination=:1.40                          serial=313
    //
    // The second is the shell's own copy, carrying an x-shell-sender hint that
    // names the original caller. Sender and serial both differ, so no amount of
    // message-identity checking separates them; the destination does. Anything
    // addressed to a unique name is the daemon's internal plumbing, not a
    // notification somebody sent.
    //
    // Newer libnotify (GNOME 50) resolves the name first and addresses the
    // daemon by its unique name, so that unique name counts as "the daemon"
    // too; the shell's re-issue goes to yet another unique name.
    auto* self = static_cast<NotificationWatcher*>(user);
    const char* dest = dbus_message_get_destination(msg);
    const bool toDaemon = dest && (qstrcmp(dest, "org.freedesktop.Notifications") == 0
                                   || (!self->daemonOwner().isEmpty() && self->daemonOwner() == dest));

    if (toDaemon && dbus_message_get_type(msg) == DBUS_MESSAGE_TYPE_METHOD_CALL
        && dbus_message_is_method_call(msg, "org.freedesktop.Notifications", "Notify")) {
        // Notify(s app_name, u replaces_id, s app_icon, s summary, s body, ...)
        DBusMessageIter it;
        if (dbus_message_iter_init(msg, &it)) {
            Notification n;
            n.app = takeString(&it);
            if (dbus_message_iter_get_arg_type(&it) == DBUS_TYPE_UINT32)
                dbus_message_iter_next(&it);          // replaces_id
            n.icon = takeString(&it);
            n.summary = takeString(&it);
            n.body = takeString(&it);
            // actions (as), then hints (a{sv}): urgency and desktop-entry.
            if (dbus_message_iter_get_arg_type(&it) == DBUS_TYPE_ARRAY)
                dbus_message_iter_next(&it);
            if (dbus_message_iter_get_arg_type(&it) == DBUS_TYPE_ARRAY) {
                DBusMessageIter dict;
                dbus_message_iter_recurse(&it, &dict);
                while (dbus_message_iter_get_arg_type(&dict) == DBUS_TYPE_DICT_ENTRY) {
                    DBusMessageIter kv;
                    DBusMessageIter var;
                    dbus_message_iter_recurse(&dict, &kv);
                    const QString key = takeString(&kv);
                    if (dbus_message_iter_get_arg_type(&kv) == DBUS_TYPE_VARIANT) {
                        dbus_message_iter_recurse(&kv, &var);
                        const int t = dbus_message_iter_get_arg_type(&var);
                        if (key == QLatin1String("urgency") && t == DBUS_TYPE_BYTE) {
                            unsigned char u = 1;
                            dbus_message_iter_get_basic(&var, &u);
                            n.urgency = qBound(0, int(u), 2);
                        } else if (key == QLatin1String("desktop-entry") && t == DBUS_TYPE_STRING && n.icon.isEmpty()) {
                            n.icon = takeString(&var);
                        }
                    }
                    dbus_message_iter_next(&dict);
                }
            }
            n.when = QDateTime::currentDateTime();
            if (!n.summary.isEmpty() || !n.body.isEmpty())
                self->record(n);
        }
    }
    // HANDLED, which took a bug to work out.
    //
    // The instinct is to return NOT_YET_HANDLED so as not to "claim" a message
    // that belongs to somebody else. That is wrong twice over. What a monitor
    // receives is a copy of a message the bus has already delivered, so this
    // return cannot keep the real recipient from seeing it. And what
    // NOT_YET_HANDLED actually means to libdbus is that nobody dealt with this
    // method call, whereupon libdbus helpfully sends an UnknownMethod error
    // back to the caller. A monitor connection is forbidden from sending
    // anything at all, so the bus drops it the instant that reply goes out.
    //
    // Symptom, before this was understood: the first notification arrived, the
    // monitor was killed, and every notification after it vanished with no
    // error anywhere.
    return DBUS_HANDLER_RESULT_HANDLED;
}

} // namespace

NotificationWatcher::~NotificationWatcher()
{
    if (m_query) {
        dbus_connection_close(m_query);
        dbus_connection_unref(m_query);
        m_query = nullptr;
    }
    if (m_conn) {
        dbus_connection_remove_filter(m_conn, filter, this);
        // A private connection has to be closed explicitly; unref alone leaks
        // the socket until the process exits.
        dbus_connection_close(m_conn);
        dbus_connection_unref(m_conn);
        m_conn = nullptr;
    }
}

bool NotificationWatcher::start()
{
    if (m_conn)
        return true;
    if (m_tried)
        return false;   // a refusal is policy, not a transient failure
    m_tried = true;

    DBusError err;
    dbus_error_init(&err);

    DBusConnection* conn = dbus_bus_get_private(DBUS_BUS_SESSION, &err);
    if (!conn) {
        m_error = QString::fromUtf8(dbus_error_is_set(&err) ? err.message : "no session bus");
        dbus_error_free(&err);
        return false;
    }
    // The agent outlives a bus restart; it must not be killed by one.
    dbus_connection_set_exit_on_disconnect(conn, FALSE);

    DBusMessage* call = dbus_message_new_method_call(
        "org.freedesktop.DBus", "/org/freedesktop/DBus",
        "org.freedesktop.DBus.Monitoring", "BecomeMonitor");
    if (!call) {
        m_error = QStringLiteral("could not build BecomeMonitor");
        dbus_connection_close(conn);
        dbus_connection_unref(conn);
        dbus_error_free(&err);
        return false;
    }

    // BecomeMonitor(as rules, u flags)
    DBusMessageIter args;
    DBusMessageIter rules;
    dbus_message_iter_init_append(call, &args);
    dbus_message_iter_open_container(&args, DBUS_TYPE_ARRAY, "s", &rules);
    const char* rule = kRule;
    dbus_message_iter_append_basic(&rules, DBUS_TYPE_STRING, &rule);
    dbus_message_iter_close_container(&args, &rules);
    const dbus_uint32_t flags = 0;
    dbus_message_iter_append_basic(&args, DBUS_TYPE_UINT32, &flags);

    DBusMessage* reply = dbus_connection_send_with_reply_and_block(conn, call, 2000, &err);
    dbus_message_unref(call);
    if (!reply) {
        m_error = QString::fromUtf8(dbus_error_is_set(&err) ? err.message : "BecomeMonitor refused");
        dbus_error_free(&err);
        dbus_connection_close(conn);
        dbus_connection_unref(conn);
        return false;
    }
    dbus_message_unref(reply);
    dbus_error_free(&err);

    if (!dbus_connection_add_filter(conn, filter, this, nullptr)) {
        m_error = QStringLiteral("out of memory adding the bus filter");
        dbus_connection_close(conn);
        dbus_connection_unref(conn);
        return false;
    }

    m_conn = conn;
    return true;
}

void NotificationWatcher::refreshOwner()
{
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    if (now - m_ownerAtMs < kOwnerRefreshMs)
        return;
    m_ownerAtMs = now;
    DBusError err;
    dbus_error_init(&err);
    if (!m_query) {
        m_query = dbus_bus_get_private(DBUS_BUS_SESSION, &err);
        if (!m_query) { dbus_error_free(&err); return; }
        dbus_connection_set_exit_on_disconnect(m_query, FALSE);
    }
    DBusMessage* call = dbus_message_new_method_call("org.freedesktop.DBus", "/org/freedesktop/DBus",
                                                     "org.freedesktop.DBus", "GetNameOwner");
    if (!call) return;
    const char* name = "org.freedesktop.Notifications";
    dbus_message_append_args(call, DBUS_TYPE_STRING, &name, DBUS_TYPE_INVALID);
    DBusMessage* reply = dbus_connection_send_with_reply_and_block(m_query, call, 300, &err);
    dbus_message_unref(call);
    if (reply) {
        const char* owner = nullptr;
        if (dbus_message_get_args(reply, &err, DBUS_TYPE_STRING, &owner, DBUS_TYPE_INVALID) && owner)
            m_owner = QByteArray(owner);
        dbus_message_unref(reply);
    } else {
        m_owner.clear();   // no daemon right now
    }
    dbus_error_free(&err);
}

void NotificationWatcher::pump()
{
    if (!m_conn)
        return;
    refreshOwner();
    // Zero timeout: take whatever has already arrived and return. The filter
    // runs inside dispatch, so this is where recorded notifications appear.
    dbus_connection_read_write(m_conn, 0);
    while (dbus_connection_dispatch(m_conn) == DBUS_DISPATCH_DATA_REMAINS) { }

    // A dropped monitor is completely silent: messages simply stop arriving,
    // and the last few notifications sit on the panel looking current. Notice
    // it and say so, rather than showing stale rows forever.
    if (!dbus_connection_get_is_connected(m_conn)) {
        dbus_connection_remove_filter(m_conn, filter, this);
        dbus_connection_close(m_conn);
        dbus_connection_unref(m_conn);
        m_conn = nullptr;
        m_error = QStringLiteral("the bus dropped the monitor connection");
    }
}

void NotificationWatcher::record(const Notification& n)
{
    // No duplicate check here on purpose. Deduplicating by message identity
    // (sender plus serial) was tried and was wrong: every short-lived client
    // gets a fresh connection whose Notify lands on the same serial, so two
    // unrelated notifications collide on one key and the second is lost. The
    // destination check in the filter is what removes the real duplicate, and
    // one mechanism that is correct beats two that overlap.
    Notification c = n;
    c.id = m_nextId++;
    m_recent.prepend(c);
    while (m_recent.size() > kKeep)
        m_recent.removeLast();
    ++m_rev;
}

quint32 NotificationWatcher::post(Notification n)
{
    n.source = QStringLiteral("dbus");
    if (!n.when.isValid())
        n.when = QDateTime::currentDateTime();
    record(n);
    return m_recent.first().id;
}

bool NotificationWatcher::dismiss(quint32 id)
{
    for (int i = 0; i < m_recent.size(); ++i) {
        if (m_recent.at(i).id == id) {
            m_recent.removeAt(i);
            ++m_rev;
            return true;
        }
    }
    return false;
}

} // namespace xen
