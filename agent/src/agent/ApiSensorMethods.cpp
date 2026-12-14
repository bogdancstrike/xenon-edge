// SPDX-License-Identifier: GPL-3.0-or-later
// edgeline: the methods for what the tiles show: sensors, players and
// notifications, and which network interface and graphics cards to read.
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include "core/AppSettings.h"

namespace xen {

void Api::registerSensorMethods()
{
    // Per-connection subscriptions (B8, AC-0.4). The sampler runs while anyone
    // is subscribed, at the fastest interval asked for, clamped to 250..10000.
    auto sensorSubscribe = [this](bool on, const QJsonObject& p, QJsonObject& r) {
        const quint64 client = m_rpc->currentClient();
        if (on)
            m_subs.subscribe(kSensorsTopic, client, p.value(QStringLiteral("intervalMs")).toInt(0));
        else
            m_subs.unsubscribe(kSensorsTopic, client);
        if (on && p.value(QStringLiteral("processes")).toBool())
            m_procClients.insert(client);
        else if (!on || p.contains(QStringLiteral("processes")))
            m_procClients.remove(client);
        m_sensors->setProcessesWanted(!m_procClients.isEmpty());
        syncSensorStreaming();
        r.insert(QStringLiteral("subscribed"), m_subs.isSubscribed(kSensorsTopic, client));
        r.insert(QStringLiteral("subscribers"), m_subs.subscribers(kSensorsTopic));
        r.insert(QStringLiteral("streaming"), m_sensorStreaming);
        r.insert(QStringLiteral("intervalMs"),
                 m_subs.interval(kSensorsTopic, kSensorMinMs, kSensorMaxMs, kSensorDefaultMs));
        return true;
    };
    m_rpc->addMethod(QStringLiteral("sensors.subscribe"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(true, p, r);
    });
    m_rpc->addMethod(QStringLiteral("sensors.unsubscribe"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(false, p, r);
    });
    // Deprecated alias: maps onto the caller's own subscription only.
    m_rpc->addMethod(QStringLiteral("sensors.stream"), [sensorSubscribe](const QJsonObject& p, QJsonObject& r, QString&) {
        return sensorSubscribe(p.value(QStringLiteral("enabled")).toBool(true), p, r);
    });

    // The now playing tile's transport buttons. Ordinary MPRIS method calls on
    // the player, over the normal session connection: the notification
    // monitor's connection is forbidden from sending and is not involved.

    m_rpc->addMethod(QStringLiteral("media.control"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_sensors->mediaControl(p.value(QStringLiteral("action")).toString(), &e,
                                     p.value(QStringLiteral("player")).toString(),
                                     p.value(QStringLiteral("value")).toDouble(),
                                     p.value(QStringLiteral("text")).toString()))
            return false;
        r.insert(QStringLiteral("ok"), true);
        return true;
    });

    // Every MPRIS player, for tiles that follow one (Spotify, YouTube Music).
    m_rpc->addMethod(QStringLiteral("media.players"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r.insert(QStringLiteral("players"), playersJson());
        return true;
    });

    m_rpc->addMethod(QStringLiteral("notifications.clear"),
                     [this](const QJsonObject&, QJsonObject& r, QString&) {
        m_sensors->clearNotifications();
        notificationsChanged();
        r.insert(QStringLiteral("cleared"), true);
        return true;
    });
    m_rpc->addMethod(QStringLiteral("notifications.list"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r.insert(QStringLiteral("notifications"), notificationsJson(m_sensors->notifications()));
        r.insert(QStringLiteral("active"), m_sensors->notificationsActive());
        r.insert(QStringLiteral("error"), m_sensors->notificationsError());
        return true;
    });
    // A notification for the panel only (scripts, dev.edgeline.Ctl1.Notify).
    m_rpc->addMethod(QStringLiteral("notifications.post"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        Notification n;
        n.app = p.value(QStringLiteral("app")).toString().left(80);
        n.summary = p.value(QStringLiteral("summary")).toString().left(200);
        n.body = p.value(QStringLiteral("body")).toString().left(1000);
        n.icon = p.value(QStringLiteral("icon")).toString().left(200);
        n.urgency = qBound(0, p.value(QStringLiteral("urgency")).toInt(1), 2);
        if (n.summary.trimmed().isEmpty() && n.body.trimmed().isEmpty()) {
            e = QStringLiteral("a notification needs a summary or a body");
            return false;
        }
        if (n.app.trimmed().isEmpty())
            n.app = QStringLiteral("Xenon-Edge");
        r.insert(QStringLiteral("id"), int(m_sensors->postNotification(n)));
        notificationsChanged();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("notifications.dismiss"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_sensors->dismissNotification(quint32(p.value(QStringLiteral("id")).toInt()))) {
            e = QStringLiteral("no notification with that id");
            return false;
        }
        notificationsChanged();
        r.insert(QStringLiteral("dismissed"), true);
        return true;
    });

    // Every network interface, for the picker, with the one in use now.
    m_rpc->addMethod(QStringLiteral("sensors.interfaces"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = interfacesJson();
        return true;
    });

    // An empty name means automatic. A name the machine does not have is
    // refused rather than saved, so a typo cannot blank the tile.
    m_rpc->addMethod(QStringLiteral("sensors.selectInterface"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!name.isEmpty()) {
            bool found = false;
            for (const NetInterface& n : SensorSource::enumerateInterfaces())
                found = found || n.name == name;
            if (!found) { e = QStringLiteral("no interface named %1").arg(name); return false; }
        }
        settings::saveNetInterface(name);
        m_sensors->setNetSelection(name);
        r = interfacesJson();
        return true;
    });

    // Every GPU in the machine, for the picker. This enumerates on demand
    // rather than reading the last snapshot, because the settings page is
    // usually opened before anything has asked for a sensor stream.
    m_rpc->addMethod(QStringLiteral("sensors.gpus"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray arr;
        for (const GpuInfo& g : m_sensors->enumerateGpus())
            arr.append(gpuJson(g));
        r = QJsonObject{ { QStringLiteral("gpus"), arr },
                         { QStringLiteral("selected"),
                           QJsonArray::fromStringList(m_sensors->gpuSelection()) } };
        return true;
    });

    // An empty list means automatic. Any number of ids can be given: a machine
    // with a discrete card and an integrated one can show either or both.
    m_rpc->addMethod(QStringLiteral("sensors.selectGpus"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QJsonValue v = p.value(QStringLiteral("ids"));
        if (!v.isArray()) { e = QStringLiteral("'ids' must be an array"); return false; }

        QStringList asked;
        for (const QJsonValue& id : v.toArray())
            if (id.isString() && !id.toString().isEmpty())
                asked << id.toString();

        // Store only ids this machine actually has, in detection order. That
        // drops duplicates, keeps the tiles in a stable order, and stops a
        // card that has since been removed living in the config forever.
        const QList<GpuInfo> all = m_sensors->enumerateGpus();
        QStringList keep;
        QJsonArray arr;
        for (const GpuInfo& g : all) {
            arr.append(gpuJson(g));
            if (asked.contains(g.id))
                keep << g.id;
        }
        if (!asked.isEmpty() && keep.isEmpty()) {
            e = QStringLiteral("none of those GPUs are in this machine");
            return false;
        }

        settings::saveGpuSelection(keep);
        m_sensors->setGpuSelection(keep);
        // Push the change straight out, so the panel redraws on the click
        // rather than on the next poll.
        if (m_sensorStreaming)
            m_rpc->broadcast(QStringLiteral("sensors"), sensorSnapshot());

        r = QJsonObject{ { QStringLiteral("gpus"), arr },
                         { QStringLiteral("selected"), QJsonArray::fromStringList(keep) } };
        return true;
    });
}

} // namespace xen
