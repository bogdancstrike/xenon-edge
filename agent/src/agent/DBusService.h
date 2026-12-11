// edgeline: the agent on the session bus, as dev.edgeline.Ctl (dev.edgeline.Ctl1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Everything here goes through the same RPC methods the socket serves
// (RpcServer::invoke), so the bus adds no second set of rules: a D-Bus call
// is checked exactly like a CLI call. Events come from RpcServer::broadcasted.
//
//   gdbus introspect --session --dest dev.edgeline.Ctl --object-path /dev/edgeline/Ctl
#pragma once

#include <QDBusContext>
#include <QJsonObject>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <QVariantMap>

namespace xen {

class RpcServer;

class DBusService : public QObject, protected QDBusContext {
    Q_OBJECT
    Q_CLASSINFO("D-Bus Interface", "dev.edgeline.Ctl1")
    Q_PROPERTY(QString Version READ version)
    Q_PROPERTY(QString Mode READ mode)
    Q_PROPERTY(QString ActivePage READ activePage)
    Q_PROPERTY(int Brightness READ brightness)
    Q_PROPERTY(uint NotificationCount READ notificationCount)

public:
    static constexpr const char* kService = "dev.edgeline.Ctl";
    static constexpr const char* kPath = "/dev/edgeline/Ctl";
    static constexpr const char* kInterface = "dev.edgeline.Ctl1";

    explicit DBusService(RpcServer* rpc, QObject* parent = nullptr);

    // Registers the object and asks for the name. False (with a reason) when
    // there is no session bus or another agent already has the name; the
    // agent works on without it.
    bool start(QString* why = nullptr);

    [[nodiscard]] QString version() const;
    [[nodiscard]] QString mode();
    [[nodiscard]] QString activePage();
    [[nodiscard]] int brightness();
    [[nodiscard]] uint notificationCount();

public slots:
    // Dashboard on the panel.
    void ShowDashboard();
    void HideDashboard();
    void ToggleDashboard();
    void ShowPageMenu();
    // Pages of the dashboard.
    void NextPage();
    void PreviousPage();
    void ShowPage(const QString& id);
    QVariantMap ListPages();          // id -> name
    // The Edge's backlight, 0..100.
    void SetBrightness(int percent);
    // Notifications on the panel. Notify() shows one on the panel only (it
    // never reaches the desktop) and returns its id.
    uint Notify(const QString& app, const QString& summary, const QString& body);
    QVariantList GetNotifications(); // a{sv}: id, app, summary, body, icon, urgency, source, when (ms)
    void DismissNotification(uint id);
    void ClearNotifications();

signals:
    void ModeChanged(const QString& mode);
    void PageChanged(const QString& id);
    void NotificationAdded(uint id, const QString& app, const QString& summary, const QString& body);
    void NotificationsChanged(uint count);

private:
    QJsonObject call(const QString& method, const QJsonObject& params = {});
    void onBroadcast(const QString& event, const QJsonObject& data);
    void propertiesChanged(const QVariantMap& changed);

    RpcServer* m_rpc;
    QString m_lastMode;
    QString m_lastPage;
    QList<uint> m_seen;   // notification ids already announced
};

} // namespace xen
