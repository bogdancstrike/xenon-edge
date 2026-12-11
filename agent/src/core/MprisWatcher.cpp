// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/MprisWatcher.h"

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusConnectionInterface>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusReply>
#include <QDBusObjectPath>
#include <QDBusVariant>
#include <QHash>

#include <algorithm>
#include <QStringList>
#include <QVariantMap>

namespace xen {
namespace {

const QLatin1String kPrefix("org.mpris.MediaPlayer2.");
const QLatin1String kPath("/org/mpris/MediaPlayer2");
const QLatin1String kPlayer("org.mpris.MediaPlayer2.Player");

// a{sv} arrives as a QDBusArgument and has to be streamed out; it is not a
// QVariantMap until someone demarshals it.
QVariantMap toMap(const QVariant& v)
{
    QVariantMap out;
    if (v.canConvert<QDBusArgument>()) {
        const QDBusArgument arg = v.value<QDBusArgument>();
        if (arg.currentType() == QDBusArgument::MapType)
            arg >> out;
    } else if (v.canConvert<QVariantMap>()) {
        out = v.toMap();
    }
    return out;
}

// xesam:artist is a list of strings. Players are inconsistent about whether it
// arrives as one, so a bare string is accepted too rather than dropped.
QString joinStrings(const QVariant& v)
{
    if (v.canConvert<QDBusArgument>()) {
        const QDBusArgument arg = v.value<QDBusArgument>();
        QStringList list;
        if (arg.currentType() == QDBusArgument::ArrayType) {
            arg >> list;
            return list.join(QStringLiteral(", "));
        }
        return {};
    }
    if (v.typeId() == QMetaType::QStringList)
        return v.toStringList().join(QStringLiteral(", "));
    return v.toString();
}

QString shortPlayerName(const QString& service)
{
    QString name = service.mid(kPrefix.size());
    // Chromium and friends append ".instance1234", which is noise on a panel.
    const int dot = name.indexOf(QLatin1Char('.'));
    if (dot > 0)
        name.truncate(dot);
    return name;
}

} // namespace

MprisWatcher::MprisWatcher(QObject* parent)
    : QObject(parent)
{
}

NowPlaying MprisWatcher::choose(const QVector<QPair<QString, QVariantMap>>& players, QString* service)
{
    NowPlaying np;
    int chosen = -1;
    for (int i = 0; i < players.size(); ++i) {
        const QString status = players[i].second.value(QStringLiteral("PlaybackStatus")).toString();
        if (chosen < 0)
            chosen = i;
        // Something actually playing wins over something merely open, which is
        // the difference between a paused browser tab from this morning and
        // the album you are listening to now.
        if (status == QLatin1String("Playing")) {
            chosen = i;
            break;
        }
    }
    if (chosen < 0)
        return np;
    np = fromProps(players[chosen].first, players[chosen].second);
    if (service)
        *service = players[chosen].first;
    return np;
}

NowPlaying MprisWatcher::fromProps(const QString& service, const QVariantMap& props)
{
    NowPlaying np;
    const QVariantMap md = toMap(props.value(QStringLiteral("Metadata")));
    np.title = md.value(QStringLiteral("xesam:title")).toString();
    np.artist = joinStrings(md.value(QStringLiteral("xesam:artist")));
    np.album = md.value(QStringLiteral("xesam:album")).toString();
    np.artUrl = md.value(QStringLiteral("mpris:artUrl")).toString();
    np.url = md.value(QStringLiteral("xesam:url")).toString();
    const QVariant tid = md.value(QStringLiteral("mpris:trackid"));
    np.trackId = tid.canConvert<QDBusObjectPath>() ? tid.value<QDBusObjectPath>().path() : tid.toString();
    np.lengthUs = md.value(QStringLiteral("mpris:length"), -1).toLongLong();
    bool ok = false;
    const qint64 pos = props.value(QStringLiteral("Position")).toLongLong(&ok);
    np.positionUs = ok && props.contains(QStringLiteral("Position")) ? pos : -1;
    np.player = shortPlayerName(service);
    np.service = service;
    np.status = props.value(QStringLiteral("PlaybackStatus")).toString();
    if (props.contains(QStringLiteral("Volume")))
        np.volume = props.value(QStringLiteral("Volume")).toDouble();
    if (props.contains(QStringLiteral("Shuffle")))
        np.shuffle = props.value(QStringLiteral("Shuffle")).toBool() ? 1 : 0;
    np.loop = props.value(QStringLiteral("LoopStatus")).toString();
    np.canSeek = props.value(QStringLiteral("CanSeek")).toBool();
    // A player with no title is one that has not loaded anything: a browser
    // sitting on a blank tab exports MPRIS with nothing in it, and "playing
    // nothing" is not worth a tile.
    np.valid = !np.title.isEmpty();
    return np;
}

int MprisWatcher::match(const QVector<NowPlaying>& players, const QString& target)
{
    if (target.isEmpty())
        return -1;
    for (int i = 0; i < players.size(); ++i)
        if (players[i].service == target || players[i].player.compare(target, Qt::CaseInsensitive) == 0)
            return i;
    // A site, for browser tabs: the one playing wins over a paused one.
    int found = -1;
    for (int i = 0; i < players.size(); ++i) {
        if (!players[i].url.contains(target, Qt::CaseInsensitive))
            continue;
        if (found < 0 || players[i].status == QLatin1String("Playing"))
            found = i;
    }
    return found;
}

NowPlaying MprisWatcher::read()
{
    refresh();
    return m_cached;
}

void MprisWatcher::refresh()
{
    if (m_inFlight)
        return;
    QDBusConnection bus = QDBusConnection::sessionBus();
    m_busOk = bus.isConnected();
    if (!m_busOk) {
        m_cached = NowPlaying{};
        m_lastService.clear();
        return;
    }
    m_inFlight = true;
    const QDBusMessage list = QDBusMessage::createMethodCall(
        QStringLiteral("org.freedesktop.DBus"), QStringLiteral("/org/freedesktop/DBus"),
        QStringLiteral("org.freedesktop.DBus"), QStringLiteral("ListNames"));
    auto* w = new QDBusPendingCallWatcher(bus.asyncCall(list, 400), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher* w) {
        w->deleteLater();
        const QDBusMessage reply = w->reply();
        m_order.clear();
        m_round.clear();
        if (reply.type() == QDBusMessage::ReplyMessage && !reply.arguments().isEmpty())
            for (const QString& s : reply.arguments().constFirst().toStringList())
                if (s.startsWith(kPrefix))
                    m_order << s;
        m_pending = int(m_order.size());
        if (m_pending == 0) {
            finishRound();
            return;
        }
        QDBusConnection bus = QDBusConnection::sessionBus();
        for (const QString& service : std::as_const(m_order)) {
            QDBusMessage get = QDBusMessage::createMethodCall(
                service, kPath, QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("GetAll"));
            get << QString(kPlayer);
            // A wedged player times out on its own without holding anything up.
            auto* pw = new QDBusPendingCallWatcher(bus.asyncCall(get, 400), this);
            connect(pw, &QDBusPendingCallWatcher::finished, this, [this, service](QDBusPendingCallWatcher* pw) {
                pw->deleteLater();
                const QDBusMessage r = pw->reply();
                if (r.type() == QDBusMessage::ReplyMessage && !r.arguments().isEmpty())
                    m_round.append({ service, toMap(r.arguments().constFirst()) });
                if (--m_pending == 0)
                    finishRound();
            });
        }
    });
}

void MprisWatcher::finishRound()
{
    // Answers arrive in any order; choose in bus order, as the blocking version did.
    QVector<QPair<QString, QVariantMap>> ordered;
    for (const QString& s : std::as_const(m_order))
        for (const auto& p : std::as_const(m_round))
            if (p.first == s)
                ordered.append(p);
    QString service;
    m_cached = choose(ordered, &service);
    m_lastService = service;
    m_players.clear();
    for (const auto& p : std::as_const(ordered))
        m_players.append(fromProps(p.first, p.second));
    m_inFlight = false;
}

bool MprisWatcher::control(const QString& action, QString* error, const QString& target, double value, const QString& text)
{
    static const QHash<QString, QString> methods{
        { QStringLiteral("previous"), QStringLiteral("Previous") },
        { QStringLiteral("playpause"), QStringLiteral("PlayPause") },
        { QStringLiteral("play"), QStringLiteral("Play") },
        { QStringLiteral("pause"), QStringLiteral("Pause") },
        { QStringLiteral("next"), QStringLiteral("Next") },
        { QStringLiteral("stop"), QStringLiteral("Stop") },
    };
    const auto fail = [error](const QString& m) { if (error) *error = m; return false; };
    QString service = m_lastService;
    const NowPlaying* np = nullptr;
    if (!target.isEmpty()) {
        const int i = match(m_players, target);
        if (i < 0)
            return fail(QStringLiteral("no media player matches '%1'").arg(target));
        service = m_players[i].service;
        np = &m_players[i];
    } else {
        for (const NowPlaying& p : std::as_const(m_players))
            if (p.service == service)
                np = &p;
    }
    if (service.isEmpty())
        return fail(QStringLiteral("no media player on the session bus"));

    QDBusMessage call;
    const auto setProp = [&](const QString& prop, const QVariant& v) {
        call = QDBusMessage::createMethodCall(service, kPath, QStringLiteral("org.freedesktop.DBus.Properties"), QStringLiteral("Set"));
        call << QString(kPlayer) << prop << QVariant::fromValue(QDBusVariant(v));
    };
    if (methods.contains(action)) {
        call = QDBusMessage::createMethodCall(service, kPath, kPlayer, methods.value(action));
    } else if (action == QLatin1String("seek")) {
        call = QDBusMessage::createMethodCall(service, kPath, kPlayer, QStringLiteral("Seek"));
        call << qlonglong(value);
    } else if (action == QLatin1String("position")) {
        if (!np || np->trackId.isEmpty())
            return fail(QStringLiteral("the player does not say which track it is on"));
        call = QDBusMessage::createMethodCall(service, kPath, kPlayer, QStringLiteral("SetPosition"));
        call << QVariant::fromValue(QDBusObjectPath(np->trackId)) << qlonglong(value);
    } else if (action == QLatin1String("volume")) {
        setProp(QStringLiteral("Volume"), std::clamp(value, 0.0, 1.0));
    } else if (action == QLatin1String("shuffle")) {
        setProp(QStringLiteral("Shuffle"), value != 0);
    } else if (action == QLatin1String("loop")) {
        if (text != QLatin1String("None") && text != QLatin1String("Track") && text != QLatin1String("Playlist"))
            return fail(QStringLiteral("loop must be None, Track or Playlist"));
        setProp(QStringLiteral("LoopStatus"), text);
    } else {
        return fail(QStringLiteral("unknown media action '%1'").arg(action));
    }
    // Sent without waiting: a wedged player must not stall the agent, and the
    // next poll shows whether the player acted on it.
    if (!QDBusConnection::sessionBus().send(call)) {
        if (error)
            *error = QStringLiteral("the session bus refused the call");
        return false;
    }
    return true;
}

} // namespace xen
