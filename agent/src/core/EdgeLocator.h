// edgeline: find the Edge by identity and keep the answer current.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tier 1 (GNOME): org.gnome.Mutter.DisplayConfig.GetCurrentState, asked
// asynchronously, and again on MonitorsChanged. It gives the panel's EDID
// strings, its connector, its place in the logical layout and its scale.
// Elsewhere: the EDID blobs in /sys/class/drm. Never by resolution (B10).
#pragma once

#include "core/DisplayIdentity.h"

#include <QJsonObject>
#include <QObject>
#include <vector>

class QDBusPendingCallWatcher;

namespace xen {

class EdgeLocator : public QObject {
    Q_OBJECT
public:
    explicit EdgeLocator(QObject* parent = nullptr);

    void start();
    // {found, source: "mutter"|"drm"|"none", connector, vendor, product, serial,
    //  x, y, width, height (logical), widthPx, heightPx, scale, layout:[...]}
    [[nodiscard]] QJsonObject snapshot() const { return m_snapshot; }

    // Monitors from the DRM EDIDs under `drmRoot` (/sys/class/drm in real use).
    static std::vector<display::Monitor> readDrm(const QString& drmRoot = QStringLiteral("/sys/class/drm"));

signals:
    void changed(const QJsonObject& snapshot);

public slots:
    void refresh();

private:
    void onMutterReply(QDBusPendingCallWatcher* w);
    void publish(const std::vector<display::Monitor>& monitors, const QString& source,
                 int layoutMode);

    QJsonObject m_snapshot;
    bool m_subscribed = false;
};

} // namespace xen
