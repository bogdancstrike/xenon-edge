// SPDX-License-Identifier: GPL-3.0-or-later
// edgeline: the methods for the panel itself: the device, its picture
// controls over DDC, the backlight schedule, and Desktop or Theme mode.
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include "agent/AutoBrightness.h"
#include <QSettings>
#include "core/PointerFence.h"

namespace xen {

void Api::registerDisplayMethods()
{
    m_rpc->addMethod(QStringLiteral("device.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = deviceSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("screen.state"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        // `refresh` re-queries the panel, for a change made from its own menu.
        if (p.value(QStringLiteral("refresh")).toBool() && m_device->state().accessible) {
            QString err;
            readScreenParams(err);
        }
        r = screenSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("screen.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString field = p.value(QStringLiteral("field")).toString();
        if (!setScreenParam(field, p.value(QStringLiteral("value")).toInt(-1), e))
            return false;
        r = screenSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = ddcSnapshot();
        return true;
    });

    // Every monitor that answers DDC/CI, so setups without an Edge (or with
    // more than one monitor) can choose which one the Picture controls drive.
    m_rpc->addMethod(QStringLiteral("ddc.monitors"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray list;
        for (const DdcMonitor& m : m_ddc->monitors())
            list.append(ddcMonitorJson(m));
        r = QJsonObject{ { QStringLiteral("monitors"), list },
                         { QStringLiteral("target"), m_ddc->target() },
                         { QStringLiteral("current"), m_ddc->current().bus < 0 ? QString() : m_ddc->current().key() } };
        return true;
    });

    // {key: "mfg:model:serial"} or {key: ""} for automatic (the Edge, else
    // the first monitor). {redetect: true} scans again first.
    m_rpc->addMethod(QStringLiteral("ddc.target"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString key = p.value(QStringLiteral("key")).toString();
        if (key.size() > 200) { e = QStringLiteral("key too long"); return false; }
        QSettings().setValue(QStringLiteral("ddc/target"), key);
        m_ddc->setTarget(key);
        if (p.value(QStringLiteral("redetect")).toBool())
            m_ddc->redetect();
        r = ddcSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.get"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const int code = p.value(QStringLiteral("code")).toInt(-1);
        if (code < 0 || code > 255) { e = QStringLiteral("'code' must be 0..255"); return false; }
        m_ddc->getVcp(quint8(code));
        r.insert(QStringLiteral("queued"), true);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const int code = p.value(QStringLiteral("code")).toInt(-1);
        const int value = p.value(QStringLiteral("value")).toInt(-1);
        if (code < 0 || code > 255) { e = QStringLiteral("'code' must be 0..255"); return false; }
        if (value < 0 || value > 65535) { e = QStringLiteral("'value' out of range"); return false; }
        // Refuse a write the panel never advertised rather than letting ddcutil
        // fail slowly for every slider drag.
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code))) {
            e = QStringLiteral("this panel does not advertise VCP 0x%1")
                    .arg(code, 2, 16, QLatin1Char('0'));
            return false;
        }
        m_ddc->setVcp(quint8(code), quint16(value));
        if (code == 0x10 && m_auto)
            m_auto->manualOverride();
        r.insert(QStringLiteral("queued"), true);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("autoBrightness.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = m_auto->toJson();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("autoBrightness.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_auto->set(p, &e))
            return false;
        r = m_auto->toJson();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("autoBrightness.resume"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        m_auto->resume();
        r = m_auto->toJson();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("ddc.restoreDefaults"),
                     [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!m_ddcReady) { e = QStringLiteral("no panel on DDC yet"); return false; }
        const QString scope = p.value(QStringLiteral("scope")).toString(QStringLiteral("factory"));
        int code = kRestoreFactory;
        if (scope == QLatin1String("brightness")) code = kRestoreBrightness;
        else if (scope == QLatin1String("color")) code = kRestoreColor;
        else if (scope != QLatin1String("factory")) {
            e = QStringLiteral("scope must be factory, brightness or color");
            return false;
        }
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code))) {
            e = QStringLiteral("this panel cannot restore that group");
            return false;
        }
        m_ddc->setVcp(quint8(code), 1);
        // The panel moves several values at once, so re-read rather than
        // guessing what it landed on.
        for (int c : { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 })
            m_ddc->getVcp(quint8(c));
        r.insert(QStringLiteral("scope"), scope);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("mode.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = QJsonObject{ { QStringLiteral("mode"), QLatin1String(m_owner.mode()) } };
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pointer.fence"), [this](const QJsonObject&, QJsonObject& r, QString& e) {
        if (!m_fence) { e = QStringLiteral("not ready"); return false; }
        r = m_fence->snapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("pointer.fence.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!p.value(QStringLiteral("enabled")).isBool()) {
            e = QStringLiteral("enabled (true or false) is required");
            return false;
        }
        if (!m_fence) { e = QStringLiteral("not ready"); return false; }
        m_fence->setEnabled(p.value(QStringLiteral("enabled")).toBool());
        r = m_fence->snapshot();
        return true;
    });
    m_rpc->addMethod(QStringLiteral("mode.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString m = p.value(QStringLiteral("mode")).toString();
        if (m != QLatin1String("theme") && m != QLatin1String("desktop")) {
            e = QStringLiteral("'mode' must be theme or desktop");
            return false;
        }
        if (m_owner.request(m == QLatin1String("theme"), m_rpc->currentClient()))
            displayModeChanged();
        r = QJsonObject{ { QStringLiteral("mode"), QLatin1String(m_owner.mode()) } };
        return true;
    });
    // For a keyboard shortcut or a script: asks the UI to switch. The UI owns
    // the dashboard window and answers with mode.set, so the agent never
    // grabs touch with nothing on the panel to receive it.
    m_rpc->addMethod(QStringLiteral("mode.toggle"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Optional explicit target: {mode:"theme"|"desktop"}.
        QString want = p.value(QStringLiteral("mode")).toString();
        if (!want.isEmpty() && want != QLatin1String("theme") && want != QLatin1String("desktop")) {
            e = QStringLiteral("'mode' must be theme or desktop");
            return false;
        }
        // A plain toggle is what the Alt+` shortcut sends, once per press and
        // again for every key repeat while it is held; the UI tells a press
        // from a hold by that rhythm, so it gets told this was a toggle.
        const bool toggle = want.isEmpty();
        if (toggle)
            want = m_owner.theme() ? QStringLiteral("desktop") : QStringLiteral("theme");
        m_rpc->broadcast(QStringLiteral("ui.action"),
                         QJsonObject{ { QStringLiteral("action"), QStringLiteral("mode-request") },
                                      { QStringLiteral("mode"), want },
                                      { QStringLiteral("toggle"), toggle } });
        r = QJsonObject{ { QStringLiteral("requested"), want } };
        return true;
    });
    // The page menu on the panel (what a held Alt+` shows), for the CLI and
    // for other shortcuts: {show: true|false}, default true.
    m_rpc->addMethod(QStringLiteral("pages.menu"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        const bool show = p.value(QStringLiteral("show")).toBool(true);
        m_rpc->broadcast(QStringLiteral("ui.action"),
                         QJsonObject{ { QStringLiteral("action"), QStringLiteral("page-menu") },
                                      { QStringLiteral("show"), show } });
        r = QJsonObject{ { QStringLiteral("show"), show } };
        return true;
    });
}

} // namespace xen
