// SPDX-License-Identifier: GPL-3.0-or-later
// Which MPRIS player the panel shows (pure part of the async watcher).
#include "check.h"
#include "core/MprisWatcher.h"

#include <QStringList>

using xen::MprisWatcher;

static QVariantMap player(const char* status, const char* title, qlonglong pos = 5000000)
{
    QVariantMap md{ { QStringLiteral("xesam:title"), QString::fromUtf8(title) },
                    { QStringLiteral("xesam:artist"), QStringList{ QStringLiteral("A"), QStringLiteral("B") } },
                    { QStringLiteral("mpris:length"), qlonglong(180000000) } };
    return QVariantMap{ { QStringLiteral("PlaybackStatus"), QString::fromUtf8(status) },
                        { QStringLiteral("Metadata"), md },
                        { QStringLiteral("Position"), pos } };
}

int main()
{
    QString svc;
    // Nothing on the bus.
    CHECK(!MprisWatcher::choose({}, &svc).valid);

    // A paused browser tab first, Spotify playing second: the playing one wins.
    const auto np = MprisWatcher::choose(
        { { QStringLiteral("org.mpris.MediaPlayer2.chromium.instance42"), player("Paused", "Old tab") },
          { QStringLiteral("org.mpris.MediaPlayer2.spotify"), player("Playing", "Song") } },
        &svc);
    CHECK(np.valid);
    CHECK(np.title == QLatin1String("Song"));
    CHECK(np.artist == QLatin1String("A, B"));
    CHECK(np.player == QLatin1String("spotify"));
    CHECK(np.status == QLatin1String("Playing"));
    CHECK(np.lengthUs == 180000000);
    CHECK(np.positionUs == 5000000);
    CHECK(svc == QLatin1String("org.mpris.MediaPlayer2.spotify"));

    // None playing: the first one, with its instance suffix trimmed.
    const auto first = MprisWatcher::choose(
        { { QStringLiteral("org.mpris.MediaPlayer2.chromium.instance42"), player("Paused", "Tab") },
          { QStringLiteral("org.mpris.MediaPlayer2.mpv"), player("Stopped", "Film") } },
        &svc);
    CHECK(first.player == QLatin1String("chromium"));
    CHECK(first.title == QLatin1String("Tab"));

    // A player with nothing loaded is not worth a tile.
    CHECK(!MprisWatcher::choose({ { QStringLiteral("org.mpris.MediaPlayer2.firefox"), player("Stopped", "") } }, &svc).valid);

    // Following one player: by short name, by bus name, or by a site in the
    // track URL (a YouTube Music tab among other browser media).
    auto withUrl = [](const char* status, const char* title, const char* url) {
        QVariantMap p = player(status, title);
        QVariantMap md = p.value(QStringLiteral("Metadata")).toMap();
        md.insert(QStringLiteral("xesam:url"), QString::fromUtf8(url));
        p.insert(QStringLiteral("Metadata"), md);
        p.insert(QStringLiteral("Volume"), 0.5);
        p.insert(QStringLiteral("Shuffle"), true);
        p.insert(QStringLiteral("LoopStatus"), QStringLiteral("Playlist"));
        p.insert(QStringLiteral("CanSeek"), true);
        return p;
    };
    QVector<xen::NowPlaying> all{
        MprisWatcher::fromProps(QStringLiteral("org.mpris.MediaPlayer2.chromium.instance1"), withUrl("Paused", "Video", "https://www.youtube.com/watch?v=x")),
        MprisWatcher::fromProps(QStringLiteral("org.mpris.MediaPlayer2.chromium.instance2"), withUrl("Playing", "Tune", "https://music.youtube.com/watch?v=y")),
        MprisWatcher::fromProps(QStringLiteral("org.mpris.MediaPlayer2.spotify"), player("Paused", "Song")),
    };
    CHECK(all[1].volume == 0.5 && all[1].shuffle == 1 && all[1].loop == QLatin1String("Playlist") && all[1].canSeek);
    CHECK(all[2].volume < 0 && all[2].shuffle == -1);
    CHECK(MprisWatcher::match(all, QStringLiteral("spotify")) == 2);
    CHECK(MprisWatcher::match(all, QStringLiteral("Spotify")) == 2);
    CHECK(MprisWatcher::match(all, QStringLiteral("org.mpris.MediaPlayer2.chromium.instance1")) == 0);
    CHECK(MprisWatcher::match(all, QStringLiteral("music.youtube.com")) == 1);
    CHECK(MprisWatcher::match(all, QStringLiteral("vlc")) == -1);
    CHECK(MprisWatcher::match(all, QString()) == -1);

    return xen::test::report("mpris");
}
