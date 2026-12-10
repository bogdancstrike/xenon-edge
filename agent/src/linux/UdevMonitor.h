// edgeline: kernel device hotplug, delivered to the event loop.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Polling for a device costs the same whether anything changed or not; on the
// reference machine one hidapi enumerate-and-open of the Edge takes ~55 ms, and
// upstream did it every 2 s on the agent's only thread. A udev monitor costs
// nothing until the kernel reports an add or remove for a subsystem we watch.
#pragma once

#include <QObject>
#include <QString>
#include <QStringList>

class QSocketNotifier;
struct udev;
struct udev_monitor;

namespace xen {

class UdevMonitor : public QObject {
    Q_OBJECT
public:
    explicit UdevMonitor(const QStringList& subsystems, QObject* parent = nullptr);
    ~UdevMonitor() override;

    // False when udev is unavailable (no /run/udev, some containers).
    [[nodiscard]] bool ok() const { return m_mon != nullptr; }

signals:
    // action: "add", "remove", "change", "bind", ...
    void deviceEvent(const QString& action, const QString& subsystem, const QString& devnode,
                     const QString& syspath);

private:
    void onReadable();

    udev* m_udev = nullptr;
    udev_monitor* m_mon = nullptr;
    QSocketNotifier* m_notifier = nullptr;
};

} // namespace xen
