// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/EdgeDevice.h"

#include "linux/UdevMonitor.h"

#include "transport/HidEnumerator.h"

namespace xen {

EdgeDevice::EdgeDevice(QObject* parent)
    : QObject(parent)
{
    connect(&m_timer, &QTimer::timeout, this, &EdgeDevice::pollNow);
}

void EdgeDevice::startPolling(int intervalMs)
{
    pollNow();
    if (!m_udev) {
        m_udev = new UdevMonitor({ QStringLiteral("hidraw") }, this);
        // A hidraw node appearing or going away is the only thing that can
        // change the answer (the udev rule's ACL lands with "add"/"change").
        connect(m_udev, &UdevMonitor::deviceEvent, this, [this](const QString&, const QString&,
                                                                const QString&, const QString&) {
            // Let udev finish applying permissions before probing access.
            QTimer::singleShot(250, this, &EdgeDevice::pollNow);
        });
    }
    if (m_udev->ok())
        m_timer.stop();
    else
        m_timer.start(intervalMs);
}

void EdgeDevice::pollNow()
{
    State next;
    if (auto info = HidEnumerator::findEdge()) {
        next.present    = true;
        next.accessible = info->accessible;
        next.path       = QString::fromStdString(info->path);
        next.product    = QString::fromStdString(info->product);
        next.serial     = QString::fromStdString(info->serial);
    }
    if (next != m_state) {
        m_state = next;
        emit stateChanged(m_state);
    }
}

} // namespace xen
