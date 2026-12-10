// SPDX-License-Identifier: GPL-3.0-or-later
#include "agent/AutoBrightness.h"

#include <QJsonArray>
#include <QJsonDocument>
#include <QSettings>

namespace xen {

namespace {
QString hhmm(int minute)
{
    return QStringLiteral("%1:%2").arg(minute / 60, 2, 10, QLatin1Char('0')).arg(minute % 60, 2, 10, QLatin1Char('0'));
}
} // namespace

AutoBrightness::AutoBrightness(QObject* parent)
    : QObject(parent)
{
    m_timer.setInterval(30 * 1000);
    m_timer.setTimerType(Qt::VeryCoarseTimer);
    connect(&m_timer, &QTimer::timeout, this, [this] { tick(); });
}

void AutoBrightness::start()
{
    load();
    m_timer.start();
}

int AutoBrightness::minuteNow() const
{
    const QTime t = QTime::currentTime();
    return t.hour() * 60 + t.minute();
}

QJsonObject AutoBrightness::toJson() const
{
    QJsonArray pts;
    for (const auto& p : m_schedule.points)
        pts.append(QJsonObject{ { QStringLiteral("time"), hhmm(p.minute) }, { QStringLiteral("percent"), p.percent } });
    const int now = minuteNow();
    const bool paused = m_pausedUntil.isValid() && QDateTime::currentDateTime() < m_pausedUntil;
    return QJsonObject{
        { QStringLiteral("enabled"), m_enabled },
        { QStringLiteral("rampMin"), m_schedule.rampMin },
        { QStringLiteral("points"), pts },
        { QStringLiteral("targetPercent"), brightness::percentAt(m_schedule, now) },
        { QStringLiteral("paused"), paused },
        { QStringLiteral("pausedUntil"), paused ? m_pausedUntil.toString(Qt::ISODate) : QString() },
        { QStringLiteral("nextPointInMin"), brightness::minutesUntilNextPoint(m_schedule, now) },
    };
}

bool AutoBrightness::set(const QJsonObject& p, QString* error)
{
    brightness::Schedule s = m_schedule;
    if (p.contains(QStringLiteral("points"))) {
        const QJsonArray arr = p.value(QStringLiteral("points")).toArray();
        if (arr.isEmpty() || arr.size() > 24) {
            *error = QStringLiteral("'points' must hold 1..24 entries");
            return false;
        }
        s.points.clear();
        for (const QJsonValue& v : arr) {
            const QJsonObject o = v.toObject();
            const int m = brightness::parseHhMm(o.value(QStringLiteral("time")).toString().toUtf8().constData());
            const int pct = o.value(QStringLiteral("percent")).toInt(-1);
            if (m < 0 || pct < 0 || pct > 100) {
                *error = QStringLiteral("each point needs time \"HH:MM\" and percent 0..100");
                return false;
            }
            s.points.push_back({ m, pct });
        }
    }
    if (p.contains(QStringLiteral("rampMin"))) {
        const int r = p.value(QStringLiteral("rampMin")).toInt(-1);
        if (r < 0 || r > 240) {
            *error = QStringLiteral("'rampMin' must be 0..240");
            return false;
        }
        s.rampMin = r;
    }
    m_schedule = brightness::normalise(s);
    if (p.contains(QStringLiteral("enabled"))) {
        const bool en = p.value(QStringLiteral("enabled")).toBool();
        if (en && !m_enabled)
            m_pausedUntil = {};   // turning it on means "follow the schedule now"
        m_enabled = en;
    }
    save();
    tick(true);
    emit changed();
    return true;
}

void AutoBrightness::manualOverride()
{
    if (!m_enabled)
        return;
    const int mins = brightness::minutesUntilNextPoint(m_schedule, minuteNow());
    // Pause to the start of that minute, so the point itself applies on time.
    QDateTime until = QDateTime::currentDateTime().addSecs(qint64(mins) * 60);
    until.setTime(QTime(until.time().hour(), until.time().minute()));
    m_pausedUntil = until;
    emit changed();
}

void AutoBrightness::resume()
{
    m_pausedUntil = {};
    tick(true);
    emit changed();
}

void AutoBrightness::tick(bool force)
{
    if (!m_enabled)
        return;
    if (m_pausedUntil.isValid()) {
        if (QDateTime::currentDateTime() < m_pausedUntil)
            return;
        m_pausedUntil = {};
        force = true;
        emit changed();
    }
    const int pct = brightness::percentAt(m_schedule, minuteNow());
    if (pct < 0 || (pct == m_lastApplied && !force))
        return;
    m_lastApplied = pct;
    emit apply(pct);
}

void AutoBrightness::load()
{
    QSettings st;
    st.beginGroup(QStringLiteral("autoBrightness"));
    m_enabled = st.value(QStringLiteral("enabled"), false).toBool();
    brightness::Schedule s = brightness::defaultSchedule();
    s.rampMin = st.value(QStringLiteral("rampMin"), s.rampMin).toInt();
    const QJsonArray arr = QJsonDocument::fromJson(st.value(QStringLiteral("points")).toByteArray()).array();
    if (!arr.isEmpty()) {
        s.points.clear();
        for (const QJsonValue& v : arr) {
            const QJsonObject o = v.toObject();
            const int m = brightness::parseHhMm(o.value(QStringLiteral("time")).toString().toUtf8().constData());
            if (m >= 0)
                s.points.push_back({ m, o.value(QStringLiteral("percent")).toInt() });
        }
        if (s.points.empty())
            s = brightness::defaultSchedule();
    }
    m_schedule = brightness::normalise(s);
}

void AutoBrightness::save() const
{
    QSettings st;
    st.beginGroup(QStringLiteral("autoBrightness"));
    st.setValue(QStringLiteral("enabled"), m_enabled);
    st.setValue(QStringLiteral("rampMin"), m_schedule.rampMin);
    QJsonArray pts;
    for (const auto& p : m_schedule.points)
        pts.append(QJsonObject{ { QStringLiteral("time"), hhmm(p.minute) }, { QStringLiteral("percent"), p.percent } });
    st.setValue(QStringLiteral("points"), QJsonDocument(pts).toJson(QJsonDocument::Compact));
}

} // namespace xen
