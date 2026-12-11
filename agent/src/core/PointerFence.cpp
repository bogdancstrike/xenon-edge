// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/PointerFence.h"

#include <QDBusConnection>
#include <QDBusConnectionInterface>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDBusServiceWatcher>
#include <QSettings>

namespace xen {

namespace {
const QString kService = QStringLiteral("dev.edgeline.Shell");
const QString kPath = QStringLiteral("/dev/edgeline/Shell");
const QString kIface = QStringLiteral("dev.edgeline.Shell1");
const QString kSetting = QStringLiteral("touch/pointerFence");
}

PointerFence::PointerFence(QObject* parent)
    : QObject(parent)
{
    m_enabled = QSettings().value(kSetting, true).toBool();
    auto bus = QDBusConnection::sessionBus();
    m_available = bus.isConnected() && bus.interface() && bus.interface()->isServiceRegistered(kService);
    // The shell (re)starts, or the extension is turned on: fence again if due.
    m_watch = new QDBusServiceWatcher(kService, bus,
        QDBusServiceWatcher::WatchForRegistration | QDBusServiceWatcher::WatchForUnregistration, this);
    connect(m_watch, &QDBusServiceWatcher::serviceRegistered, this, [this] {
        m_available = true;
        m_applied.clear();
        apply();
        emit changed();
    });
    connect(m_watch, &QDBusServiceWatcher::serviceUnregistered, this, [this] {
        m_available = false;
        m_applied.clear();
        m_barriers = 0;
        emit changed();
    });
}

void PointerFence::setEnabled(bool on)
{
    if (on == m_enabled)
        return;
    m_enabled = on;
    QSettings().setValue(kSetting, on);
    apply();
    emit changed();
}

void PointerFence::setActive(bool on)
{
    if (on == m_active)
        return;
    m_active = on;
    apply();
    emit changed();
}

void PointerFence::setConnector(const QString& connector)
{
    if (connector == m_connector)
        return;
    m_connector = connector;
    apply();
    emit changed();
}

void PointerFence::apply()
{
    const QString want = (m_enabled && m_active) ? m_connector : QString();
    if (!m_available || want == m_applied)
        return;
    const quint64 seq = ++m_seq;
    QDBusMessage msg = want.isEmpty()
        ? QDBusMessage::createMethodCall(kService, kPath, kIface, QStringLiteral("ClearPointerFence"))
        : QDBusMessage::createMethodCall(kService, kPath, kIface, QStringLiteral("SetPointerFence"));
    if (!want.isEmpty())
        msg << want;
    // Never auto-start anything: the shell either has the extension or not.
    msg.setAutoStartService(false);
    m_applied = want;
    auto* w = new QDBusPendingCallWatcher(QDBusConnection::sessionBus().asyncCall(msg, 3000), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, [this, w, want, seq] {
        w->deleteLater();
        if (seq != m_seq)
            return;   // a newer request is on its way
        const QDBusMessage r = w->reply();
        if (r.type() == QDBusMessage::ErrorMessage) {
            m_error = r.errorMessage();
            m_applied.clear();
            m_barriers = 0;
        } else {
            m_error.clear();
            m_barriers = want.isEmpty() ? 0 : r.arguments().value(0).toInt();
        }
        emit changed();
    });
}

QJsonObject PointerFence::snapshot() const
{
    return QJsonObject{
        { QStringLiteral("enabled"), m_enabled },
        { QStringLiteral("active"), m_active },
        { QStringLiteral("available"), m_available },
        { QStringLiteral("fenced"), !m_applied.isEmpty() && m_barriers > 0 },
        { QStringLiteral("barriers"), m_barriers },
        { QStringLiteral("connector"), m_connector },
        { QStringLiteral("error"), m_error },
    };
}

} // namespace xen
