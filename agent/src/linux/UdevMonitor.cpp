// SPDX-License-Identifier: GPL-3.0-or-later
#include "linux/UdevMonitor.h"

#include <QSocketNotifier>

#include <libudev.h>

namespace xen {

UdevMonitor::UdevMonitor(const QStringList& subsystems, QObject* parent)
    : QObject(parent)
{
    m_udev = udev_new();
    if (!m_udev)
        return;
    m_mon = udev_monitor_new_from_netlink(m_udev, "udev");
    if (!m_mon)
        return;
    for (const QString& s : subsystems)
        udev_monitor_filter_add_match_subsystem_devtype(m_mon, s.toUtf8().constData(), nullptr);
    if (udev_monitor_enable_receiving(m_mon) < 0) {
        udev_monitor_unref(m_mon);
        m_mon = nullptr;
        return;
    }
    m_notifier = new QSocketNotifier(udev_monitor_get_fd(m_mon), QSocketNotifier::Read, this);
    connect(m_notifier, &QSocketNotifier::activated, this, &UdevMonitor::onReadable);
}

UdevMonitor::~UdevMonitor()
{
    if (m_mon)
        udev_monitor_unref(m_mon);
    if (m_udev)
        udev_unref(m_udev);
}

void UdevMonitor::onReadable()
{
    // The fd is non-blocking; drain everything queued.
    while (udev_device* d = udev_monitor_receive_device(m_mon)) {
        auto str = [](const char* s) { return s ? QString::fromUtf8(s) : QString(); };
        emit deviceEvent(str(udev_device_get_action(d)), str(udev_device_get_subsystem(d)),
                         str(udev_device_get_devnode(d)), str(udev_device_get_syspath(d)));
        udev_device_unref(d);
    }
}

} // namespace xen
