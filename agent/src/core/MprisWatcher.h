// edgeline: what is playing, from any MPRIS player on the session bus.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// MPRIS is the one piece of this that every Linux media player agrees on:
// browsers, Spotify, mpv, Rhythmbox and VLC all export
// org.mpris.MediaPlayer2.<something> with the same properties, so reading it
// needs no per-application knowledge.
//
// Polled rather than signal driven: a player that appears or disappears needs
// no subscription bookkeeping and cannot leave a stale subscription behind.
// The polling is asynchronous, though. Upstream made blocking D-Bus calls with
// 400 ms deadlines on every sensor tick, so one wedged player could freeze the
// agent's loop. Now read() returns the last answer at once and starts the next
// query (ListNames, then one Properties.GetAll per player); the answer lands a
// few milliseconds later and is what the next tick reports.
#pragma once

#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariantMap>
#include <QVector>

namespace xen {

struct NowPlaying {
    bool valid = false;
    QString player;      // "chromium", from the tail of the bus name
    QString status;      // "Playing", "Paused" or "Stopped"
    QString title;
    QString artist;
    QString album;
    QString artUrl;      // file:// or https://, whatever the player published
    qint64 positionUs = -1;
    qint64 lengthUs = -1;
};

class MprisWatcher : public QObject {
    Q_OBJECT
public:
    explicit MprisWatcher(QObject* parent = nullptr);

    // The player currently playing, or the first one found if none is, as of
    // the last completed query; starts a new query. Invalid when no player is
    // on the bus, which is the normal state on a machine with nothing open.
    [[nodiscard]] NowPlaying read();

    // False when there is no session bus at all, which is the difference
    // between "nothing is playing" and "this cannot work here". The panel
    // needs to tell those apart to stay honest.
    [[nodiscard]] bool busAvailable() const { return m_busOk; }

    // Transport control on the player read() last chose: "previous",
    // "playpause" or "next". These are ordinary method calls on the player's
    // own interface, sent on the normal session connection.
    bool control(const QString& action, QString* error);

    // Pure: picks the player to show from (service, GetAll properties) pairs
    // in bus order. Exposed for tests.
    static NowPlaying choose(const QVector<QPair<QString, QVariantMap>>& players, QString* service);

private:
    void refresh();
    void finishRound();

    bool m_busOk = false;
    QString m_lastService;   // the player last chosen, for control()
    NowPlaying m_cached;
    bool m_inFlight = false;
    int m_pending = 0;
    QStringList m_order;
    QVector<QPair<QString, QVariantMap>> m_round;
};

} // namespace xen
