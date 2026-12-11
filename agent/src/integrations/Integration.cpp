// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/Integration.h"

#include <QPointer>
#include <QThreadPool>

namespace xen {

namespace {
// Signal-driven domains still re-read now and then while watched, in case a
// change came without a signal (a property some daemons never announce).
constexpr int kSafetyMs = 30000;
constexpr int kDebounceMs = 250;
}

Integration::Integration(const QString& domain, QThreadPool* pool, QObject* parent)
    : QObject(parent), m_domain(domain), m_pool(pool)
{
    m_debounce.setSingleShot(true);
    m_debounce.setInterval(kDebounceMs);
    connect(&m_debounce, &QTimer::timeout, this, [this] {
        if (m_watched || m_has)
            refresh();
    });
    connect(&m_poll, &QTimer::timeout, this, &Integration::refresh);
}

void Integration::setWatched(bool on)
{
    if (on == m_watched)
        return;
    m_watched = on;
    if (on) {
        m_poll.start(pollMs() > 0 ? pollMs() : kSafetyMs);
        refresh();
    } else {
        m_poll.stop();
    }
}

void Integration::busChanged() { m_debounce.start(); }

void Integration::refresh()
{
    if (m_inFlight) {
        m_again = true;
        return;
    }
    m_inFlight = true;
    QPointer<Integration> self(this);
    m_pool->start([self, this] {
        // The hub waits for its pool before integrations are destroyed, so
        // `this` outlives the read; only the hand-back checks `self`.
        const QJsonObject s = read();
        QMetaObject::invokeMethod(this, [self, s] {
            if (self)
                self->landed(s);
        }, Qt::QueuedConnection);
    });
}

void Integration::landed(const QJsonObject& s)
{
    m_inFlight = false;
    const bool first = !m_has;
    m_age.restart();
    m_has = true;
    if (first || s != m_state) {
        m_state = s;
        emit changed(m_domain, m_state);
    }
    const auto waiting = std::exchange(m_waiting, {});
    for (const auto& w : waiting)
        w();
    if (m_again) {
        m_again = false;
        refresh();
    }
}

void Integration::whenReady(const std::function<void()>& done)
{
    // Fresh enough: answer now. Otherwise answer when the next read lands.
    if (m_has && (m_watched || ageMs() < 2000)) {
        done();
        return;
    }
    m_waiting.append(done);
    refresh();
}

void Integration::runAction(const QString& action, const QJsonObject& params, const Done& done)
{
    QPointer<Integration> self(this);
    m_pool->start([self, this, action, params, done] {
        QJsonObject result;
        QString error;
        const bool ok = act(action, params, result, error);
        QMetaObject::invokeMethod(this, [self, ok, result, error, done] {
            if (!self)
                return;
            done(ok, result, error);
            // Whatever it changed, show it now rather than at the next signal.
            self->refresh();
        }, Qt::QueuedConnection);
    });
}

} // namespace xen
