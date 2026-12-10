// edgeline: the XInput device hierarchy, queried in-process (Tier 3 only).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream parsed `xinput list` and `xinput list-props` output, spawning
// xinput 2+2N times for a single mode query (B3), and matched ids with a
// substring test that took id=2 for id=22 (B11). This asks the X server with
// XIQueryDevice/XIGetProperty, caches the answer, and drops the cache when the
// server reports XI_HierarchyChanged. Never used on Wayland: on Tier 1 the
// real digitizer is invisible to X, so TouchControl does not ask at all.
#pragma once

#include <QList>
#include <QObject>
#include <QString>

class QSocketNotifier;

namespace xen {

struct XiDevice {
    int id = 0;
    QString name;
    enum class Use { MasterPointer, MasterKeyboard, SlavePointer, SlaveKeyboard, Floating } use{};
    int attachment = -1;   // master id for slaves, -1 for floating
    bool enabled = false;
};

class XiTopology : public QObject {
    Q_OBJECT
public:
    static XiTopology& instance();

    // False when there is no X display or no XInput 2.
    bool available();
    QList<XiDevice> devices();
    // Coordinate Transformation Matrix of a device; empty if absent.
    QList<double> matrix(int deviceId);

private:
    XiTopology() = default;
    bool open();
    void onEvents();
    void reload();

    void* m_dpy = nullptr;  // Display*, kept opaque so Xlib macros stay out of headers
    int m_opcode = 0;
    bool m_tried = false;
    bool m_valid = false;
    QList<XiDevice> m_cache;
    QSocketNotifier* m_notifier = nullptr;
};

} // namespace xen
