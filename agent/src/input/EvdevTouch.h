// edgeline: the Edge's digitizer, read and (in Theme mode) owned through evdev.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ADR-001. Selected by capability, never by name: a touchscreen input node on
// the 27c0:0859 controller that reports ABS_MT_SLOT and ABS_MT_TRACKING_ID
// (the panel's pointer-emulation sibling shares the name and has neither).
// Kernel timestamps on CLOCK_MONOTONIC, calibration applied here, exclusive
// EVIOCGRAB while owned. The kernel drops the grab when the fd closes, so a
// crashed agent hands touch straight back to the desktop.
#pragma once

#include "input/GrabPolicy.h"
#include "input/MtDecoder.h"

#include <QJsonObject>
#include <QObject>
#include <QSet>
#include <QString>
#include <QTimer>

#include <array>
#include <memory>

class QSocketNotifier;
struct libevdev;

namespace xen {

class UdevMonitor;

class EvdevTouch : public QObject {
    Q_OBJECT
public:
    explicit EvdevTouch(QObject* parent = nullptr);
    ~EvdevTouch() override;

    // Finds and opens the digitizer and watches for hotplug. Safe to call when
    // no panel is attached: it opens when one appears.
    void start();
    void stop();

    // Theme mode: exclusive ownership. Ungrab is deferred until fingers lift.
    void setOwned(bool owned);
    [[nodiscard]] bool owned() const { return m_policy.wanted(); }
    [[nodiscard]] bool grabbed() const { return m_policy.grabbed(); }
    [[nodiscard]] bool isOpen() const { return m_fd >= 0; }

    // Affine calibration [a b c; d e f; 0 0 1] on normalised coordinates.
    void setCalibration(const std::array<double, 9>& m);
    [[nodiscard]] std::array<double, 9> calibration() const { return m_cal; }

    [[nodiscard]] QJsonObject state() const;

    // Path override for tests (a uinput virtual panel): EDGELINE_TOUCH_DEVICE.
    static QString findDevice(QString* whyNot = nullptr);

signals:
    // phase: 0 begin, 1 update, 2 end. tUs is the kernel's CLOCK_MONOTONIC time.
    void contact(int id, int phase, double nx, double ny, qint64 tUs);
    void stateChanged();

private:
    bool openDevice(const QString& path);
    void closeDevice(bool emitEnds);
    void onReadable();
    void deliver(const std::vector<input::ContactEvent>& evs);
    void apply(input::GrabPolicy::Action a);
    void onHotplug(const QString& action, const QString& devnode);
    static qint64 monoMs();

    int m_fd = -1;
    libevdev* m_dev = nullptr;
    QSocketNotifier* m_notifier = nullptr;
    UdevMonitor* m_udev = nullptr;
    std::unique_ptr<input::MtDecoder> m_decoder;
    input::GrabPolicy m_policy;
    QTimer m_tick;   // ungrab timeout
    QString m_path, m_name, m_error;
    std::array<double, 9> m_cal{ 1, 0, 0, 0, 1, 0, 0, 0, 1 };
    qint64 m_frames = 0;
    QJsonObject m_last;   // last contact, for diagnostics
    bool m_started = false;
};

} // namespace xen
