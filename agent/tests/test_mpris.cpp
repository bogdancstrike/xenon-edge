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

    return xen::test::report("mpris");
}
