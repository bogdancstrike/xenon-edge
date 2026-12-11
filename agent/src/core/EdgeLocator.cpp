// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/EdgeLocator.h"

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDir>
#include <QFile>
#include <QJsonArray>

#include <cmath>

namespace xen {
namespace {

const QString kService = QStringLiteral("org.gnome.Mutter.DisplayConfig");
const QString kPath = QStringLiteral("/org/gnome/Mutter/DisplayConfig");
const QString kIface = QStringLiteral("org.gnome.Mutter.DisplayConfig");

struct MonitorKey {
    QString connector, vendor, product, serial;
};

MonitorKey readKey(const QDBusArgument& a)
{
    MonitorKey k;
    a.beginStructure();
    a >> k.connector >> k.vendor >> k.product >> k.serial;
    a.endStructure();
    return k;
}

} // namespace

EdgeLocator::EdgeLocator(QObject* parent)
    : QObject(parent)
{
    m_snapshot = QJsonObject{ { QStringLiteral("found"), false },
                              { QStringLiteral("source"), QStringLiteral("none") } };
}

void EdgeLocator::start()
{
    QDBusConnection bus = QDBusConnection::sessionBus();
    if (bus.isConnected() && !m_subscribed) {
        m_subscribed = bus.connect(kService, kPath, kIface, QStringLiteral("MonitorsChanged"),
                                   this, SLOT(refresh()));
    }
    refresh();
}

void EdgeLocator::refresh()
{
    QDBusConnection bus = QDBusConnection::sessionBus();
    if (!bus.isConnected()) {
        publish(readDrm(), QStringLiteral("drm"), 0);
        return;
    }
    const QDBusMessage msg = QDBusMessage::createMethodCall(kService, kPath, kIface,
                                                            QStringLiteral("GetCurrentState"));
    auto* w = new QDBusPendingCallWatcher(bus.asyncCall(msg, 3000), this);
    connect(w, &QDBusPendingCallWatcher::finished, this, &EdgeLocator::onMutterReply);
}

void EdgeLocator::onMutterReply(QDBusPendingCallWatcher* w)
{
    w->deleteLater();
    const QDBusMessage reply = w->reply();
    if (reply.type() != QDBusMessage::ReplyMessage || reply.arguments().size() < 4) {
        // Not GNOME (or Mutter refused): the kernel's EDIDs still identify it.
        publish(readDrm(), QStringLiteral("drm"), 0);
        return;
    }

    std::vector<display::Monitor> monitors;
    // a((ssss)a(siiddada{sv})a{sv})
    {
        const QDBusArgument a = reply.arguments().at(1).value<QDBusArgument>();
        a.beginArray();
        while (!a.atEnd()) {
            display::Monitor m;
            a.beginStructure();
            const MonitorKey k = readKey(a);
            m.connector = k.connector.toStdString();
            m.vendor = k.vendor.toStdString();
            m.product = k.product.toStdString();
            m.serial = k.serial.toStdString();
            a.beginArray();
            while (!a.atEnd()) {
                QString id;
                int width = 0, height = 0;
                double refresh = 0, preferredScale = 1;
                QList<double> scales;
                QVariantMap props;
                a.beginStructure();
                a >> id >> width >> height >> refresh >> preferredScale >> scales >> props;
                a.endStructure();
                if (props.value(QStringLiteral("is-current")).toBool()) {
                    m.widthPx = width;
                    m.heightPx = height;
                }
            }
            a.endArray();
            QVariantMap mprops;
            a >> mprops;
            a.endStructure();
            monitors.push_back(m);
        }
        a.endArray();
    }

    // a(iiduba(ssss)a{sv})
    {
        const QDBusArgument a = reply.arguments().at(2).value<QDBusArgument>();
        a.beginArray();
        while (!a.atEnd()) {
            int x = 0, y = 0;
            double scale = 1;
            uint transform = 0;
            bool primary = false;
            QList<MonitorKey> keys;
            QVariantMap props;
            a.beginStructure();
            a >> x >> y >> scale >> transform >> primary;
            a.beginArray();
            while (!a.atEnd())
                keys << readKey(a);
            a.endArray();
            a >> props;
            a.endStructure();
            for (const MonitorKey& k : keys)
                for (display::Monitor& m : monitors)
                    if (m.connector == k.connector.toStdString()) {
                        m.active = true;
                        m.hasGeometry = true;
                        m.x = x;
                        m.y = y;
                        m.scale = scale;
                        m.primary = primary;
                        m.transform = int(transform);
                        // Rotated a quarter turn: the panel is used portrait.
                        if (transform % 2 == 1)
                            std::swap(m.widthPx, m.heightPx);
                    }
        }
        a.endArray();
    }

    int layoutMode = 1;
    const QVariant propsVar = reply.arguments().at(3);
    QVariantMap props;
    if (propsVar.canConvert<QDBusArgument>())
        propsVar.value<QDBusArgument>() >> props;
    else
        props = propsVar.toMap();
    if (props.contains(QStringLiteral("layout-mode")))
        layoutMode = props.value(QStringLiteral("layout-mode")).toInt();

    publish(monitors, QStringLiteral("mutter"), layoutMode);
}

std::vector<display::Monitor> EdgeLocator::readDrm(const QString& drmRoot)
{
    std::vector<display::Monitor> out;
    const QDir dir(drmRoot);
    for (const QString& entry : dir.entryList({ QStringLiteral("card*-*") }, QDir::Dirs | QDir::System, QDir::Name)) {
        QFile status(dir.filePath(entry + QStringLiteral("/status")));
        if (!status.open(QIODevice::ReadOnly) || status.readAll().trimmed() != "connected")
            continue;
        QFile edidFile(dir.filePath(entry + QStringLiteral("/edid")));
        if (!edidFile.open(QIODevice::ReadOnly))
            continue;
        const QByteArray raw = edidFile.readAll();
        const display::Edid e = display::parseEdid(std::vector<uint8_t>(raw.begin(), raw.end()));
        if (!e.valid)
            continue;
        display::Monitor m;
        m.connector = display::connectorFromDrmName(entry.toStdString());
        m.vendor = e.vendor;
        m.product = e.name;
        m.serial = e.serial;
        m.productCode = e.productCode;
        m.widthPx = e.widthPx;
        m.heightPx = e.heightPx;
        m.active = true;
        out.push_back(m);
    }
    return out;
}

void EdgeLocator::publish(const std::vector<display::Monitor>& monitors, const QString& source,
                          int layoutMode)
{
    auto logical = [layoutMode](int px, double scale) {
        // Mutter layout mode 1 is "logical": positions and sizes in logical
        // pixels, so a monitor's extent is its mode divided by its scale.
        return layoutMode == 1 && scale > 0 ? int(std::lround(px / scale)) : px;
    };

    QJsonArray layout;
    for (const display::Monitor& m : monitors) {
        if (!m.hasGeometry)
            continue;
        layout.append(QJsonObject{
            { QStringLiteral("connector"), QString::fromStdString(m.connector) },
            { QStringLiteral("x"), m.x }, { QStringLiteral("y"), m.y },
            { QStringLiteral("width"), logical(m.widthPx, m.scale) },
            { QStringLiteral("height"), logical(m.heightPx, m.scale) },
            { QStringLiteral("scale"), m.scale },
            { QStringLiteral("primary"), m.primary },
            { QStringLiteral("transform"), m.transform },
            { QStringLiteral("edge"), display::isEdge(m) } });
    }

    QJsonObject o{ { QStringLiteral("source"), source }, { QStringLiteral("layout"), layout } };
    const int idx = display::findEdge(monitors);
    if (idx < 0) {
        o.insert(QStringLiteral("found"), false);
        o.insert(QStringLiteral("reason"),
                 monitors.empty() ? QStringLiteral("no monitor identities available")
                                  : QStringLiteral("no connected monitor identifies itself as a Xeneon Edge"));
    } else {
        const display::Monitor& m = monitors[size_t(idx)];
        o.insert(QStringLiteral("found"), true);
        o.insert(QStringLiteral("connector"), QString::fromStdString(m.connector));
        o.insert(QStringLiteral("vendor"), QString::fromStdString(m.vendor));
        o.insert(QStringLiteral("product"), QString::fromStdString(m.product));
        o.insert(QStringLiteral("serial"), QString::fromStdString(m.serial));
        o.insert(QStringLiteral("active"), m.active);
        o.insert(QStringLiteral("widthPx"), m.widthPx);
        o.insert(QStringLiteral("heightPx"), m.heightPx);
        if (m.hasGeometry) {
            o.insert(QStringLiteral("x"), m.x);
            o.insert(QStringLiteral("y"), m.y);
            o.insert(QStringLiteral("width"), logical(m.widthPx, m.scale));
            o.insert(QStringLiteral("height"), logical(m.heightPx, m.scale));
            o.insert(QStringLiteral("scale"), m.scale);
        }
        o.insert(QStringLiteral("transform"), m.transform);
        o.insert(QStringLiteral("orientation"),
                 m.transform % 2 == 1 ? QStringLiteral("portrait") : QStringLiteral("landscape"));
    }
    if (o == m_snapshot)
        return;
    m_snapshot = o;
    emit changed(m_snapshot);
}

} // namespace xen
