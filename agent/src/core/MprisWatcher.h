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
    // Per-player detail, for tiles that follow one player (Spotify, YouTube Music).
    QString service;     // the full bus name, the target for control()
    QString url;         // xesam:url: tells a YouTube Music tab from other browser media
    QString trackId;     // mpris:trackid, needed by SetPosition
    double volume = -1;  // 0..1, -1 when the player does not say
    int shuffle = -1;    // 0 / 1, -1 when unsupported
    QString loop;        // "None", "Track", "Playlist" or empty
    bool canSeek = false;
};

class MprisWatcher : public QObject {
    Q_OBJECT
public:
    explicit MprisWatcher(QObject* parent = nullptr);

    // The player currently playing, or the first one found if none is, as of
    // the last completed query; starts a new query. Invalid when no player is
    // on the bus, which is the normal state on a machine with nothing open.
    [[nodiscard]] NowPlaying read();

    // Every player on the bus as of the last completed query, in bus order.
    [[nodiscard]] QVector<NowPlaying> players() const { return m_players; }

    // False when there is no session bus at all, which is the difference
    // between "nothing is playing" and "this cannot work here". The panel
    // needs to tell those apart to stay honest.
    [[nodiscard]] bool busAvailable() const { return m_busOk; }

    // Control a player: "previous", "playpause", "play", "pause", "next",
    // "stop", "seek" (value: offset in µs), "position" (value: µs from the
    // start), "volume" (0..1), "shuffle" (0/1) or "loop" (text: None, Track,
    // Playlist). `target` picks the player by bus name, short name ("spotify")
    // or a substring of its track URL ("music.youtube.com"); empty means the
    // player read() chose. Sent without waiting for an answer.
    bool control(const QString& action, QString* error, const QString& target = {},
                 double value = 0, const QString& text = {});

    // Pure: the player that `target` names among `players`, or -1. Exposed for tests.
    static int match(const QVector<NowPlaying>& players, const QString& target);

    // Pure: one player's state from its GetAll properties. Exposed for tests.
    static NowPlaying fromProps(const QString& service, const QVariantMap& props);

    // Pure: picks the player to show from (service, GetAll properties) pairs
    // in bus order. Exposed for tests.
    static NowPlaying choose(const QVector<QPair<QString, QVariantMap>>& players, QString* service);

private:
    void refresh();
    void finishRound();

    bool m_busOk = false;
    QString m_lastService;   // the player last chosen, for control()
    NowPlaying m_cached;
    QVector<NowPlaying> m_players;
    bool m_inFlight = false;
    int m_pending = 0;
    QStringList m_order;
    QVector<QPair<QString, QVariantMap>> m_round;
};

} // namespace xen
