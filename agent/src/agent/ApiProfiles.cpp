// SPDX-License-Identifier: GPL-3.0-or-later
// edgeline: picture profiles, the rules that apply them by window, and colour.
#include "agent/Api.h"

#include "agent/ApiShared.h"
#include "core/AppSettings.h"
#include "core/Profiles.h"
#include "x11/FocusWatcher.h"

namespace xen {

// A profile is a snapshot of everything the panel is set to right now. Only
// values the panel actually reported are captured: writing back a placeholder
// would be worse than leaving the setting alone.
// The preset that makes RGB gain writable. On this panel it is "User 1"; the
// design called the same idea "Custom". Matched by label because the code
// differs between panels.
bool Api::isUserPreset(int presetCode) const
{
    if (presetCode < 0)
        return false;
    const VcpFeature* f = m_caps.find(0x14);
    if (!f)
        return false;
    for (const VcpValue& v : f->values) {
        if (v.code != presetCode)
            continue;
        std::string label = v.label;
        std::transform(label.begin(), label.end(), label.begin(),
                       [](unsigned char c) { return char(std::tolower(c)); });
        return label.rfind("user", 0) == 0;
    }
    return false;
}

QJsonObject Api::captureProfile() const
{
    QJsonObject vcp;
    for (auto it = m_vcp.constBegin(); it != m_vcp.constEnd(); ++it) {
        if (it->current < 0)
            continue;
        // Power and input source are deliberately not captured. Restoring a
        // profile should not blank the panel because it happened to be blanked
        // when you saved, and should not move the input to a socket you are no
        // longer plugged into, which would black the panel out with no obvious
        // way back. The design's own list of what a profile stores names
        // neither of them.
        if (it.key() == 0xD6 || it.key() == 0x60)
            continue;
        // Gain only means anything under the user preset. Storing it from any
        // other preset records the preset's own numbers and implies they can be
        // restored, which they cannot.
        if ((it.key() == 0x16 || it.key() == 0x18 || it.key() == 0x1A)
            && !isUserPreset(m_vcp.value(0x14).current))
            continue;
        vcp.insert(QStringLiteral("%1").arg(it.key(), 2, 16, QLatin1Char('0')), it->current);
    }
    QJsonArray matrix;
    for (double d : TouchControl::matrix())
        matrix.append(d);

    return QJsonObject{
        { QStringLiteral("vcp"), vcp },
        { QStringLiteral("touchMode"), touchSnapshot().value(QStringLiteral("mode")) },
        { QStringLiteral("matrix"), matrix },
        { QStringLiteral("savedAt"), QDateTime::currentDateTimeUtc().toString(Qt::ISODate) },
    };
}

// Picture values the panel supports but the agent has not read back yet.
// Saving a profile in that window would write a file that silently restores
// only part of your settings, which is worse than refusing.
QStringList Api::missingPictureValues() const
{
    QStringList missing;
    for (int code : kPictureCodes) {
        if (!m_caps.features.empty() && !m_caps.has(uint8_t(code)))
            continue;   // this panel does not have it, so it is not missing
        const auto it = m_vcp.constFind(code);
        if (it == m_vcp.constEnd() || it->current < 0)
            missing << QStringLiteral("0x%1").arg(code, 2, 16, QLatin1Char('0'));
    }
    return missing;
}

// The one-line summary the profile list shows: brightness, preset, touch mode.
QString Api::profileSummary(const QJsonObject& body) const
{
    const QJsonObject vcp = body.value(QStringLiteral("vcp")).toObject();
    QStringList bits;
    if (vcp.contains(QStringLiteral("10")))
        bits << QString::number(vcp.value(QStringLiteral("10")).toInt());
    if (vcp.contains(QStringLiteral("14"))) {
        const int code = vcp.value(QStringLiteral("14")).toInt();
        QString label = QStringLiteral("preset 0x%1").arg(code, 2, 16, QLatin1Char('0'));
        if (const VcpFeature* f = m_caps.find(0x14))
            for (const VcpValue& v : f->values)
                if (v.code == code)
                    label = QString::fromStdString(v.label);
        bits << label;
    }
    const QString mode = body.value(QStringLiteral("touchMode")).toString();
    if (!mode.isEmpty())
        bits << mode;
    return bits.join(QStringLiteral(" · "));
}

bool Api::applyProfile(const QString& name, QJsonObject& result, QString& error)
{
    if (!profiles::exists(name)) {
        error = QStringLiteral("no profile called '%1'").arg(name);
        return false;
    }
    const QJsonObject body = profiles::load(name);

    int written = 0;
    int skipped = 0;
    const QJsonObject vcp = body.value(QStringLiteral("vcp")).toObject();
    if (m_ddcReady) {
        auto cached = [this](int code) {
            const auto it = m_vcp.constFind(code);
            return it == m_vcp.constEnd() ? -1 : it->current;
        };
        auto wanted = [&vcp](int code) {
            const QString key = QStringLiteral("%1").arg(code, 2, 16, QLatin1Char('0'));
            return vcp.contains(key) ? vcp.value(key).toInt() : -1;
        };

        // Selecting a colour preset resets this panel's RGB gain, even when the
        // preset selected is the one already active. Rewriting it unconditionally
        // destroyed the user's gain values on the first profile apply. So the
        // preset is only written when it actually differs.
        const int wantPreset = wanted(0x14);
        if (wantPreset >= 0 && m_caps.has(0x14)) {
            if (wantPreset != cached(0x14)) {
                m_ddc->setVcp(0x14, quint16(wantPreset));
                ++written;
            } else {
                ++skipped;
            }
        }

        for (int code : { 0x10, 0x12, 0x87 }) {
            const int v = wanted(code);
            if (v < 0 || (!m_caps.features.empty() && !m_caps.has(uint8_t(code))))
                continue;
            m_ddc->setVcp(quint8(code), quint16(v));
            ++written;
        }

        // Gain is only writable while the user preset is selected; under any
        // other preset the panel silently ignores the write and keeps the
        // preset's own values. Attempting it anyway would log a success that
        // did not happen.
        const bool userPreset = isUserPreset(wantPreset >= 0 ? wantPreset : cached(0x14));
        for (int code : { 0x16, 0x18, 0x1A }) {
            const int v = wanted(code);
            if (v < 0 || (!m_caps.features.empty() && !m_caps.has(uint8_t(code))))
                continue;
            if (!userPreset) { ++skipped; continue; }
            m_ddc->setVcp(quint8(code), quint16(v));
            ++written;
        }

        // Read back rather than trusting the writes. --noverify is on for speed,
        // so without this the cache would show what we asked for instead of what
        // the panel did.
        for (int code : { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 })
            if (m_caps.features.empty() || m_caps.has(uint8_t(code)))
                m_ddc->getVcp(quint8(code));
    }

    const QString mode = body.value(QStringLiteral("touchMode")).toString();
    bool touchOk = true;
    if (!mode.isEmpty()) {
        static const QMap<QString, int> kModes{ { QStringLiteral("off"), 0 },
                                                { QStringLiteral("main-cursor"), 1 },
                                                { QStringLiteral("own-pointer"), 2 },
                                                { QStringLiteral("ripple"), 3 } };
        if (kModes.contains(mode)) {
            touchOk = m_touch->setMode(TouchControl::Mode(kModes.value(mode)));
            if (touchOk) {
                settings::saveTouchMode(kModes.value(mode));
                syncTouchStreaming();
            }
        }
    }

    const QJsonArray matrix = body.value(QStringLiteral("matrix")).toArray();
    bool matrixOk = true;
    if (matrix.size() == 9) {
        QList<double> m;
        for (const QJsonValue& v : matrix)
            m.append(v.toDouble());
        matrixOk = TouchControl::setMatrix(m);
    }

    profiles::setActive(name);
    result = QJsonObject{ { QStringLiteral("name"), name },
                          { QStringLiteral("vcpWritten"), written },
                          { QStringLiteral("vcpSkipped"), skipped },
                          { QStringLiteral("ddcReady"), m_ddcReady },
                          { QStringLiteral("touchApplied"), touchOk },
                          { QStringLiteral("matrixApplied"), matrixOk } };
    m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("active"), name } });
    return true;
}

void Api::registerProfileMethods()
{
    // ---------------------------------------------------------------- profiles

    m_rpc->addMethod(QStringLiteral("profiles.list"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        QJsonArray arr;
        for (const QString& name : profiles::list()) {
            const QJsonObject body = profiles::load(name);
            arr.append(QJsonObject{ { QStringLiteral("name"), name },
                                    { QStringLiteral("summary"), profileSummary(body) } });
        }
        r = QJsonObject{ { QStringLiteral("profiles"), arr },
                         { QStringLiteral("active"), profiles::active() },
                         { QStringLiteral("directory"), profiles::directory() } };
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.save"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!p.value(QStringLiteral("overwrite")).toBool(false) && profiles::exists(name)) {
            e = QStringLiteral("'%1' already exists").arg(name);
            return false;
        }
        // Refuse a partial snapshot. The reads are queued behind the capability
        // fetch, so for a second or two after the agent starts some values are
        // not known yet, and a profile saved then would restore only some of
        // your settings without ever saying so.
        if (!m_ddcReady) {
            e = QStringLiteral("no panel on DDC, so there are no picture values to save");
            return false;
        }
        if (const QStringList missing = missingPictureValues(); !missing.isEmpty()) {
            e = QStringLiteral("still reading the panel (%1), try again in a moment")
                    .arg(missing.join(QStringLiteral(", ")));
            return false;
        }
        const QJsonObject body = captureProfile();
        if (!profiles::save(name, body, &e))
            return false;
        profiles::setActive(name);
        r.insert(QStringLiteral("name"), name);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.get"), [](const QJsonObject& p, QJsonObject& r, QString& e) {
        const QString name = p.value(QStringLiteral("name")).toString();
        if (!profiles::exists(name)) { e = QStringLiteral("no profile called '%1'").arg(name); return false; }
        r = profiles::load(name);
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.delete"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!profiles::remove(p.value(QStringLiteral("name")).toString(), &e))
            return false;
        r.insert(QStringLiteral("deleted"), true);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.rename"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        if (!profiles::rename(p.value(QStringLiteral("from")).toString(),
                              p.value(QStringLiteral("to")).toString(), &e))
            return false;
        r.insert(QStringLiteral("renamed"), true);
        m_rpc->broadcast(QStringLiteral("profiles"), QJsonObject{ { QStringLiteral("changed"), true } });
        return true;
    });

    m_rpc->addMethod(QStringLiteral("profiles.apply"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        return applyProfile(p.value(QStringLiteral("name")).toString(), r, e);
    });

    // ---------------------------------------------------------------- rules

    m_rpc->addMethod(QStringLiteral("rules.get"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = rulesSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("rules.set"), [this](const QJsonObject& p, QJsonObject& r, QString& e) {
        // Validate against what was sent, not against what fromJson kept:
        // fromJson silently drops a rule with no pattern, so a rule the user
        // added and saved would disappear with the save reporting success.
        const QJsonArray sent = p.value(QStringLiteral("rules")).toArray();
        for (int i = 0; i < sent.size(); ++i) {
            const QJsonObject r = sent.at(i).toObject();
            if (r.value(QStringLiteral("pattern")).toString().trimmed().isEmpty()) {
                e = QStringLiteral("rule %1 has nothing to match on").arg(i + 1);
                return false;
            }
            if (r.value(QStringLiteral("profile")).toString().trimmed().isEmpty()) {
                e = QStringLiteral("rule %1 does not say which profile to apply").arg(i + 1);
                return false;
            }
        }

        rules::Config cfg = rules::fromJson(p);
        // Refuse to persist a rule pointing at a profile that is not there:
        // it would look configured and do nothing.
        for (const AppRule& rule : cfg.rules) {
            const QString prof = QString::fromStdString(rule.profile);
            if (!prof.isEmpty() && !profiles::exists(prof)) {
                e = QStringLiteral("no profile called '%1'").arg(prof);
                return false;
            }
        }
        if (!cfg.fallbackProfile.isEmpty() && !profiles::exists(cfg.fallbackProfile)) {
            e = QStringLiteral("no profile called '%1'").arg(cfg.fallbackProfile);
            return false;
        }
        if (!rules::save(cfg, &e))
            return false;
        m_rules.setConfig(cfg);
        setRulesActive(cfg.enabled);
        if (cfg.enabled && m_focus && m_focus->running())
            onFocusChanged(m_focus->current());
        r = rulesSnapshot();
        m_rpc->broadcast(QStringLiteral("rules"), r);
        return true;
    });

    // ---------------------------------------------------------------- colour

    m_rpc->addMethod(QStringLiteral("color.state"), [this](const QJsonObject&, QJsonObject& r, QString&) {
        r = colorSnapshot();
        return true;
    });

    m_rpc->addMethod(QStringLiteral("color.setProfile"), [this](const QJsonObject& p, QJsonObject&, QString& e) {
        const QString deviceId = p.value(QStringLiteral("deviceId")).toString();
        const QString profileId = p.value(QStringLiteral("profileId")).toString();
        if (deviceId.isEmpty() || profileId.isEmpty()) {
            e = QStringLiteral("both 'deviceId' and 'profileId' are required");
            return false;
        }
        // Answered when colormgr finishes; the loop keeps running meanwhile.
        const RpcServer::Deferred reply = m_rpc->defer();
        runColormgrAsync(this, { QStringLiteral("device-make-profile-default"), deviceId, profileId },
                         [this, reply](int code, const QString& out) {
            if (code != 0) {
                const QString msg = out.trimmed();
                m_rpc->fail(reply, code < 0 ? QStringLiteral("colormgr did not respond")
                                            : (msg.isEmpty() ? QStringLiteral("colormgr refused the profile") : msg));
                return;
            }
            readColorDevicesAsync(this, [this, reply](std::vector<ColorDevice> devices) {
                m_color = colorJson(devices);
                m_rpc->broadcast(QStringLiteral("color"), m_color);
                m_rpc->complete(reply, m_color);
            });
        });
        return true;
    });
}

} // namespace xen
