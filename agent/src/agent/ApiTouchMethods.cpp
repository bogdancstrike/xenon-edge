// SPDX-License-Identifier: GPL-3.0-or-later
// edgeline: the methods for touch: calibration, the event stream and gestures.
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include <QSettings>
#include "input/EvdevTouch.h"
#include "core/AppSettings.h"
#include "x11/TouchEventSource.h"
#include "x11/TouchProbe.h"

namespace xen {

void Api::registerTouchMethods()
{
    m_rpc->addMethod(QStringLiteral("touch.calibration"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (p.contains(QStringLiteral("matrix"))) {
            const QJsonArray a = p.value(QStringLiteral("matrix")).toArray();
            if (a.size() != 9) { e = QStringLiteral("'matrix' must have 9 numbers"); return false; }
            std::array<double, 9> m{};
            QVariantList store;
            for (int i = 0; i < 9; ++i) {
                m[size_t(i)] = a[i].toDouble();
                store << m[size_t(i)];
            }
            m_evdev->setCalibration(m);
            QSettings().setValue(QStringLiteral("touch/evdevMatrix"), store);
        }
        QJsonArray out;
        for (double v : m_evdev->calibration())
            out.append(v);
        r = QJsonObject{ { QStringLiteral("matrix"), out } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = touchSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setMode"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("mode")).toString();
        int idx = -1;
        if (name == QLatin1String("off")) idx = 0;
        else if (name == QLatin1String("main-cursor")) idx = 1;
        else if (name == QLatin1String("own-pointer")) idx = 2;
        else if (name == QLatin1String("ripple")) idx = 3;
        else { e = QStringLiteral("mode must be off, main-cursor, own-pointer or ripple"); return false; }

        if (!m_touch->setMode(TouchControl::Mode(idx))) {
            e = QStringLiteral("could not apply the mode (xinput failed)");
            return false;
        }
        settings::saveTouchMode(idx);
        // Ripple mode floats the digitizer, which is the only mode where the
        // agent sees touches before any pointer does.
        syncTouchStreaming();
        r = touchSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.probe"), [](const QJsonObject&, QJsonObject& r, QString&) {
        const TouchReport rep = TouchProbe::run();
        QJsonArray ifaces;
        for (const auto& i : rep.interfaces)
            ifaces.append(QJsonObject{
                { QStringLiteral("hidId"), QString::fromStdString(i.hidId) },
                { QStringLiteral("driver"), QString::fromStdString(i.driver) },
                { QStringLiteral("inputName"), QString::fromStdString(i.inputName) },
                { QStringLiteral("eventNode"), QString::fromStdString(i.eventNode) },
                { QStringLiteral("descriptorBytes"), int(i.descriptorBytes) },
                { QStringLiteral("fingerCollections"), i.fingerCollections },
                { QStringLiteral("contactCountMax"), i.contactCountMax },
                { QStringLiteral("configReportId"), i.configReportId } });
        QJsonArray xdevs;
        for (const auto& x : rep.xdevices)
            xdevs.append(QJsonObject{
                { QStringLiteral("id"), x.id },
                { QStringLiteral("name"), QString::fromStdString(x.name) },
                { QStringLiteral("eventNode"), QString::fromStdString(x.eventNode) },
                { QStringLiteral("hasTouchClass"), x.hasTouchClass },
                { QStringLiteral("maxContacts"), x.maxContacts },
                { QStringLiteral("directMode"), x.directMode } });
        r = QJsonObject{ { QStringLiteral("haveDigitizer"), rep.haveDigitizer },
                         { QStringLiteral("usbId"), QString::fromStdString(rep.usbId) },
                         { QStringLiteral("interfaces"), ifaces },
                         { QStringLiteral("xdevices"), xdevs },
                         { QStringLiteral("verdict"), QString::fromStdString(rep.verdict) },
                         { QStringLiteral("note"), QString::fromStdString(rep.note) } };
        return true;
    });

    // Per-connection (B8): a client only ever changes its own subscription.
    auto touchSubscribe = [this](bool on, QJsonObject& r, QString& e) {
        const quint64 client = m_rpc->currentClient();
        if (on)
            m_subs.subscribe(kTouchTopic, client);
        else
            m_subs.unsubscribe(kTouchTopic, client);
        syncTouchStreaming();
        if (on && !m_touchStreaming) {
            m_subs.unsubscribe(kTouchTopic, client);
            e = m_evdev && !m_evdev->state().value(QStringLiteral("error")).toString().isEmpty()
                    ? m_evdev->state().value(QStringLiteral("error")).toString()
                    : m_touchStream ? m_touchStream->lastError() : QStringLiteral("could not start the touch reader");
            return false;
        }
        r.insert(QStringLiteral("subscribed"), m_subs.isSubscribed(kTouchTopic, client));
        r.insert(QStringLiteral("subscribers"), m_subs.subscribers(kTouchTopic));
        r.insert(QStringLiteral("streaming"), m_touchStreaming);
        return true;
    };
    m_rpc->addMethod(QStringLiteral("touch.subscribe"), [touchSubscribe](const QJsonObject&, QJsonObject& r, QString& e) {
        return touchSubscribe(true, r, e);
    });
    m_rpc->addMethod(QStringLiteral("touch.unsubscribe"), [touchSubscribe](const QJsonObject&, QJsonObject& r, QString& e) {
        return touchSubscribe(false, r, e);
    });
    // Deprecated alias, kept for scripts: acts on the caller's own subscription.
    m_rpc->addMethod(QStringLiteral("touch.stream"), [touchSubscribe](const QJsonObject& p, QJsonObject& r, QString& e) {
        return touchSubscribe(p.value(QStringLiteral("enabled")).toBool(true), r, e);
    });

    m_rpc->addMethod(QStringLiteral("touch.applyOutputMapping"),
                     [](const QJsonObject&, QJsonObject& r, QString& e) {
        if (!TouchControl::applyOutputMapping()) {
            e = QStringLiteral("could not map touch to the Edge output");
            return false;
        }
        r.insert(QStringLiteral("matrix"), toArray(TouchControl::matrix()));
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setMatrix"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QJsonArray a = p.value(QStringLiteral("matrix")).toArray();
        if (a.size() != 9) { e = QStringLiteral("'matrix' must have 9 numbers"); return false; }
        QList<double> m;
        for (const QJsonValue& v : a)
            m.append(v.toDouble());
        if (!TouchControl::setMatrix(m)) { e = QStringLiteral("xinput refused the matrix"); return false; }
        r.insert(QStringLiteral("matrix"), toArray(TouchControl::matrix()));
        return true;
    });

    // Solve, and only write when asked. The design shows the residual before
    // anything is applied, so a bad run can be redone rather than lived with.
    m_rpc->addMethod(QStringLiteral("touch.calibrate"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        CalibrationInput in;
        in.targets = pointsFrom(p.value(QStringLiteral("targets")).toArray());
        in.measured = pointsFrom(p.value(QStringLiteral("measured")).toArray());
        in.virtualWidth = p.value(QStringLiteral("virtualWidth")).toDouble();
        in.virtualHeight = p.value(QStringLiteral("virtualHeight")).toDouble();
        in.originX = p.value(QStringLiteral("originX")).toDouble();
        in.originY = p.value(QStringLiteral("originY")).toDouble();

        const QJsonArray base = p.value(QStringLiteral("base")).toArray();
        if (base.size() == 9)
            for (int i = 0; i < 9; ++i)
                in.base[size_t(i)] = base.at(i).toDouble();
        else {
            const QList<double> live = TouchControl::matrix();
            for (int i = 0; i < 9 && i < live.size(); ++i)
                in.base[size_t(i)] = live.at(i);
        }

        const CalibrationResult res = solveCalibration(in);
        if (!res.ok) { e = QString::fromStdString(res.error); return false; }

        QJsonArray mat;
        for (double d : res.matrix)
            mat.append(d);
        QJsonArray resid;
        for (double d : res.residualsPx)
            resid.append(d);

        bool applied = false;
        if (p.value(QStringLiteral("apply")).toBool(false)) {
            QList<double> m;
            for (double d : res.matrix)
                m.append(d);
            applied = TouchControl::setMatrix(m);
            if (!applied) { e = QStringLiteral("solved, but xinput refused the matrix"); return false; }
        }
        r = QJsonObject{ { QStringLiteral("matrix"), mat },
                         { QStringLiteral("residualsPx"), resid },
                         { QStringLiteral("rmsPx"), res.rmsPx },
                         { QStringLiteral("worstPx"), res.worstPx },
                         { QStringLiteral("applied"), applied } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("settings.set"), [this](const QJsonObject& p, QJsonObject& e_unused, QString& e) {
        Q_UNUSED(p);
        Q_UNUSED(e_unused);
        // Autostart used to be written here, pointing at the agent. That is
        // wrong: the agent is headless, so "start on login" produced no window
        // and no tray icon and read as the app not starting at all. The UI owns
        // the entry now, because only it knows how this build is launched
        // (a packaged executable, or electron plus an app directory).
        e = QStringLiteral("nothing here to set; autostart is owned by the interface");
        return false;
    });

    // ---------------------------------------------------------- gestures

    m_rpc->addMethod(QStringLiteral("touch.config"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = touchConfigSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("touch.setConfig"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Reject an unknown action rather than dropping it on load, which would
        // leave a binding that looks set and does nothing.
        const QJsonObject binds = p.value(QStringLiteral("gestures")).toObject()
                                      .value(QStringLiteral("bindings")).toObject();
        for (auto it = binds.constBegin(); it != binds.constEnd(); ++it) {
            const QString action = it.value().toString();
            if (!touchcfg::isKnownAction(action)) {
                e = QStringLiteral("'%1' is not an action").arg(action);
                return false;
            }
        }
        touchcfg::Config cfg = touchcfg::fromJson(p);
        if (!touchcfg::save(cfg, &e))
            return false;
        m_touchCfg = cfg;
        syncTouchStreaming();
        r = touchConfigSnapshot();
        m_rpc->broadcast(QStringLiteral("touchConfig"), r);
        return true;
    });
}

} // namespace xen
