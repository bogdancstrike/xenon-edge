// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/MprisWatcher.h"

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusConnectionInterface>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusReply>
#include <QDBusVariant>
#include <QHash>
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
    const QVariantMap& props = players[chosen].second;
    const QVariantMap md = toMap(props.value(QStringLiteral("Metadata")));
    np.title = md.value(QStringLiteral("xesam:title")).toString();
    np.artist = joinStrings(md.value(QStringLiteral("xesam:artist")));
    np.album = md.value(QStringLiteral("xesam:album")).toString();
    np.artUrl = md.value(QStringLiteral("mpris:artUrl")).toString();
    np.lengthUs = md.value(QStringLiteral("mpris:length"), -1).toLongLong();
    bool ok = false;
    const qint64 pos = props.value(QStringLiteral("Position")).toLongLong(&ok);
    np.positionUs = ok && props.contains(QStringLiteral("Position")) ? pos : -1;
    np.player = shortPlayerName(players[chosen].first);
    np.status = props.value(QStringLiteral("PlaybackStatus")).toString();
    // A player with no title is one that has not loaded anything: a browser
    // sitting on a blank tab exports MPRIS with nothing in it, and "playing
    // nothing" is not worth a tile.
    np.valid = !np.title.isEmpty();
    if (service)
        *service = players[chosen].first;
    return np;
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
    m_inFlight = false;
}

bool MprisWatcher::control(const QString& action, QString* error)
{
    static const QHash<QString, QString> methods{
        { QStringLiteral("previous"), QStringLiteral("Previous") },
        { QStringLiteral("playpause"), QStringLiteral("PlayPause") },
        { QStringLiteral("next"), QStringLiteral("Next") },
    };
    const QString method = methods.value(action);
    if (method.isEmpty()) {
        if (error)
            *error = QStringLiteral("unknown media action '%1'").arg(action);
        return false;
    }
    if (m_lastService.isEmpty()) {
        if (error)
            *error = QStringLiteral("no media player on the session bus");
        return false;
    }

    const QDBusMessage call =
        QDBusMessage::createMethodCall(m_lastService, kPath, kPlayer, method);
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
