// edgeline: drives the backlight from a time-of-day schedule.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Runs in the agent, so it works with the window closed. Checks twice a
// minute and asks for a write only when the scheduled value changes. A manual
// change (a slider, a gesture, the CLI) pauses it until the next schedule
// point, so the user's choice is never fought over; the next point resumes.
#pragma once

#include "core/BrightnessSchedule.h"

#include <QDateTime>
#include <QJsonObject>
#include <QObject>
#include <QTimer>

namespace xen {

class AutoBrightness : public QObject {
    Q_OBJECT
public:
    explicit AutoBrightness(QObject* parent = nullptr);

    void start();
    [[nodiscard]] bool enabled() const { return m_enabled; }
    [[nodiscard]] QJsonObject toJson() const;

    // Validates and applies {enabled?, rampMin?, points?:[{time:"HH:MM",percent}]}.
    bool set(const QJsonObject& p, QString* error);

    // A user changed the backlight by hand.
    void manualOverride();
    void resume();
    // Re-evaluate now (DDC became ready, a setting changed).
    void tick(bool force = false);

signals:
    void apply(int percent);
    void changed();

private:
    void load();
    void save() const;
    [[nodiscard]] int minuteNow() const;

    QTimer m_timer;
    brightness::Schedule m_schedule;
    bool m_enabled = false;
    int m_lastApplied = -1;
    QDateTime m_pausedUntil;
};

} // namespace xen
