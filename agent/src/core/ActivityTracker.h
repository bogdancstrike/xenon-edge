// edgeline: time spent per app, for the Time Tracker.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Which app has focus comes from the Xenon-Edge Companion shell extension
// (dev.edgeline.Shell1, native Wayland and XWayland apps alike) or, without
// it, from the X11 focus watcher (XWayland apps only). Time is counted only
// while someone is at the machine: not while the screen is locked, and not
// past the idle limit (that stretch is taken back when the idle limit is
// reached). Days are kept for 60 days in ~/.local/share/edgeline/activity.json.
//
// RPC: activity.get {days}, activity.reset {}, companion.status,
// companion.enable; event "activity" on focus changes and every minute.
#pragma once

#include <QJsonArray>
#include <QJsonObject>
#include <QMap>
#include <QObject>
#include <QPair>
#include <QString>
#include <QTimer>
#include <QVariantMap>

namespace xen {

class RpcServer;
class FocusWatcher;

// The bookkeeping, apart from where focus and idle time come from (tested).
class ActivityLedger {
public:
    struct App {
        QString name, wmClass;
        qint64 seconds = 0;
    };
    using Day = QMap<QString, App>;   // app key -> time

    // One step of the clock: dtSec seconds passed while `key` had focus (empty
    // = nothing countable), with idleSec since the last input and the screen
    // locked or not. Returns true when the day's totals changed.
    bool tick(const QString& date, const QString& key, const QString& name, const QString& wmClass,
              qint64 dtSec, qint64 idleSec, bool locked);

    void setIdleLimit(qint64 sec) { m_idleLimit = sec; }
    [[nodiscard]] qint64 idleLimit() const { return m_idleLimit; }
    [[nodiscard]] bool idle() const { return m_idle; }

    [[nodiscard]] QJsonObject toJson() const;          // the stored form
    void fromJson(const QJsonObject& o);
    // The last `days` days ending at `today`, oldest first, apps by time.
    [[nodiscard]] QJsonArray daysJson(const QString& today, int days) const;
    void prune(const QString& today, int keepDays);
    void clear() { m_days.clear(); m_stretch.clear(); }
    [[nodiscard]] const QMap<QString, Day>& days() const { return m_days; }

private:
    QMap<QString, Day> m_days;                // "yyyy-MM-dd" -> apps
    // Seconds credited since the last input, per (date, app): taken back if
    // the idle limit is reached.
    QMap<QPair<QString, QString>, qint64> m_stretch;
    qint64 m_idleLimit = 300;
    bool m_idle = false;
};

class ActivityTracker : public QObject {
    Q_OBJECT
public:
    explicit ActivityTracker(RpcServer* rpc, QObject* parent = nullptr);
    ~ActivityTracker() override;

    void start();

private slots:
    void onCompanionFocus(const QVariantMap& focus);
    void onCompanionOwner(const QString& name, const QString& oldOwner, const QString& newOwner);

private:
    void tick();
    void setFocus(const QString& key, const QString& name, const QString& wmClass, const QString& source);
    void askCompanion();
    void useX11(bool on);
    void save();
    void load();
    [[nodiscard]] QJsonObject snapshot(int days) const;
    void broadcast();

    RpcServer* m_rpc;
    ActivityLedger m_ledger;
    QTimer m_tick;
    qint64 m_lastTickMs = 0;
    qint64 m_lastSaveMs = 0;
    qint64 m_lastBroadcastMs = 0;
    bool m_dirty = false;
    // What has focus now.
    QString m_key, m_name, m_wmClass, m_source;
    qint64 m_sinceMs = 0;
    bool m_companion = false;
    bool m_companionPending = false;   // turned on, waiting for the next login
    FocusWatcher* m_x11 = nullptr;
    // From the last tick.
    qint64 m_idleSec = 0;
    bool m_locked = false;
};

} // namespace xen
