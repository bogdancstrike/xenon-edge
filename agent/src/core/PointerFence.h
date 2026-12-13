// edgeline: keeps the desktop pointer off the Edge while the dashboard owns it.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Wayland gives no app a say over the pointer, but GNOME Shell does: the
// Xenon-Edge Companion extension (dev.edgeline.Shell1) puts pointer barriers
// on every border the Edge shares with another screen, letting the pointer
// out of the Edge but never in. This asks for that fence in Theme mode and
// takes it back in Desktop mode. The extension drops the fence by itself if
// this connection leaves the bus, so a crash never shuts the pointer out.
// All calls are asynchronous: the agent's event loop never waits on the shell.
//
// A running shell keeps the extension it loaded at login, so after an upgrade
// the old one stays in charge until the next login. Extensions older than
// kMinShellVersion put their barrier on the border itself, which takes the
// hits away from a dock that shows on pressure and leaves the pointer on the
// Edge's first row. Those are not asked for a fence at all; the snapshot says
// "outdated" and the interface asks for one log out.
#pragma once

#include <QJsonObject>
#include <QObject>
#include <QString>

class QDBusServiceWatcher;

namespace xen {

class PointerFence : public QObject {
    Q_OBJECT
public:
    explicit PointerFence(QObject* parent = nullptr);

    // The owner's switch (kept in settings, on by default).
    void setEnabled(bool on);
    [[nodiscard]] bool enabled() const { return m_enabled; }
    // Theme mode on the Edge.
    void setActive(bool on);
    // The Edge's connector (Mutter's name, "DP-2"); empty while it is not found.
    void setConnector(const QString& connector);

    // {enabled, active, available, fenced, barriers, connector, error,
    //  shellVersion, outdated}
    [[nodiscard]] QJsonObject snapshot() const;

    // The first companion whose fence stays out of the dock's way.
    static constexpr int kMinShellVersion = 4;
    // Whether a companion of this interface version may be asked for a fence
    // (0: not answered yet).
    [[nodiscard]] static bool usable(int shellVersion) { return shellVersion >= kMinShellVersion; }

signals:
    void changed();

private:
    void apply();
    void askVersion();

    QDBusServiceWatcher* m_watch = nullptr;
    bool m_enabled = true;
    bool m_active = false;
    bool m_available = false;
    int m_shellVersion = 0;   // dev.edgeline.Shell1.Version; 0 until it answers
    QString m_connector;
    QString m_applied;      // the connector the shell is fencing now ('' = none)
    int m_barriers = 0;
    QString m_error;
    quint64 m_seq = 0;
};

} // namespace xen
