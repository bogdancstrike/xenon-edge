// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/Integrations.h"

#include <QJsonArray>
#include <QJsonDocument>
#include <QProcess>

#include <cmath>

namespace xen {
namespace {

// wpctl shows and takes volume on a cubic scale (what a person hears as
// "half"); PipeWire stores linear channel volumes.
int percentOf(const QJsonArray& channels)
{
    if (channels.isEmpty())
        return -1;
    double sum = 0;
    for (const QJsonValue& v : channels)
        sum += v.toDouble();
    return int(std::lround(std::cbrt(sum / channels.size()) * 100.0));
}

QJsonObject propsOf(const QJsonObject& node)
{
    const QJsonArray p = node.value(QStringLiteral("info")).toObject().value(QStringLiteral("params")).toObject()
                             .value(QStringLiteral("Props")).toArray();
    return p.isEmpty() ? QJsonObject() : p.first().toObject();
}

} // namespace

bool runTool(const QString& program, const QStringList& args, QByteArray* out, QString* error, int timeoutMs)
{
    QProcess p;
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("LANG"), QStringLiteral("C"));
    env.insert(QStringLiteral("LC_ALL"), QStringLiteral("C"));
    p.setProcessEnvironment(env);
    p.start(program, args);
    if (!p.waitForStarted(1500)) {
        if (error) *error = QStringLiteral("%1 is not installed").arg(program);
        return false;
    }
    if (!p.waitForFinished(timeoutMs)) {
        p.kill();
        p.waitForFinished(500);
        if (error) *error = QStringLiteral("%1 did not answer").arg(program);
        return false;
    }
    if (out) *out = p.readAllStandardOutput();
    if (p.exitStatus() != QProcess::NormalExit || p.exitCode() != 0) {
        if (error) {
            const QString err = QString::fromUtf8(p.readAllStandardError()).trimmed();
            *error = err.isEmpty() ? QStringLiteral("%1 failed").arg(program) : err.left(300);
        }
        return false;
    }
    return true;
}

AudioIntegration::AudioIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("audio"), pool, parent) {}

QStringList AudioIntegration::actions() const
{
    return { QStringLiteral("setVolume"), QStringLiteral("setMute"), QStringLiteral("setDefault") };
}

QJsonObject AudioIntegration::parsePwDump(const QByteArray& json)
{
    QJsonObject o;
    const QJsonArray all = QJsonDocument::fromJson(json).array();
    if (all.isEmpty()) {
        o.insert(QStringLiteral("available"), false);
        o.insert(QStringLiteral("reason"), QStringLiteral("PipeWire gave no objects"));
        return o;
    }
    QString defSink, defSource;
    for (const QJsonValue& v : all) {
        const QJsonObject obj = v.toObject();
        if (obj.value(QStringLiteral("type")).toString() != QLatin1String("PipeWire:Interface:Metadata"))
            continue;
        if (obj.value(QStringLiteral("props")).toObject().value(QStringLiteral("metadata.name")).toString() != QLatin1String("default"))
            continue;
        for (const QJsonValue& m : obj.value(QStringLiteral("metadata")).toArray()) {
            const QJsonObject e = m.toObject();
            const QString key = e.value(QStringLiteral("key")).toString();
            const QString name = e.value(QStringLiteral("value")).toObject().value(QStringLiteral("name")).toString();
            if (key == QLatin1String("default.audio.sink")) defSink = name;
            else if (key == QLatin1String("default.audio.source")) defSource = name;
        }
    }
    QJsonArray sinks, sources, streams;
    QJsonObject sink, source;
    for (const QJsonValue& v : all) {
        const QJsonObject obj = v.toObject();
        if (obj.value(QStringLiteral("type")).toString() != QLatin1String("PipeWire:Interface:Node"))
            continue;
        const QJsonObject props = obj.value(QStringLiteral("info")).toObject().value(QStringLiteral("props")).toObject();
        const QString cls = props.value(QStringLiteral("media.class")).toString();
        const QJsonObject vol = propsOf(obj);
        const int id = obj.value(QStringLiteral("id")).toInt();
        const QString name = props.value(QStringLiteral("node.name")).toString();
        QJsonObject j{ { QStringLiteral("id"), id },
                       { QStringLiteral("volume"), percentOf(vol.value(QStringLiteral("channelVolumes")).toArray()) },
                       { QStringLiteral("muted"), vol.value(QStringLiteral("mute")).toBool() } };
        if (cls == QLatin1String("Audio/Sink") || cls == QLatin1String("Audio/Source")) {
            const bool isSink = cls == QLatin1String("Audio/Sink");
            j.insert(QStringLiteral("name"), props.value(QStringLiteral("node.description")).toString(name));
            j.insert(QStringLiteral("default"), name == (isSink ? defSink : defSource));
            if (isSink) {
                sinks.append(j);
                if (j.value(QStringLiteral("default")).toBool()) sink = j;
            } else {
                sources.append(j);
                if (j.value(QStringLiteral("default")).toBool()) source = j;
            }
        } else if (cls == QLatin1String("Stream/Output/Audio") || cls == QLatin1String("Stream/Input/Audio")) {
            QString app = props.value(QStringLiteral("application.name")).toString();
            if (app.isEmpty())
                app = props.value(QStringLiteral("node.name")).toString();
            j.insert(QStringLiteral("app"), app);
            j.insert(QStringLiteral("title"), props.value(QStringLiteral("media.name")).toString());
            j.insert(QStringLiteral("icon"), props.value(QStringLiteral("application.icon-name")).toString(
                                                  props.value(QStringLiteral("application.process.binary")).toString()));
            j.insert(QStringLiteral("kind"), cls == QLatin1String("Stream/Output/Audio") ? QStringLiteral("playback") : QStringLiteral("record"));
            streams.append(j);
        }
    }
    o.insert(QStringLiteral("available"), true);
    o.insert(QStringLiteral("sinks"), sinks);
    o.insert(QStringLiteral("sources"), sources);
    o.insert(QStringLiteral("streams"), streams);
    o.insert(QStringLiteral("output"), sink);
    o.insert(QStringLiteral("input"), source);
    return o;
}

QJsonObject AudioIntegration::read()
{
    QByteArray out;
    QString err;
    if (!runTool(QStringLiteral("pw-dump"), {}, &out, &err, 3000)) {
        return QJsonObject{ { QStringLiteral("available"), false }, { QStringLiteral("reason"), err } };
    }
    return parsePwDump(out);
}

bool AudioIntegration::act(const QString& a, const QJsonObject& p, QJsonObject&, QString& e)
{
    // A node id from our own state, or the defaults by their wpctl names.
    QString target;
    const QString which = p.value(QStringLiteral("target")).toString();
    if (which == QLatin1String("output")) target = QStringLiteral("@DEFAULT_AUDIO_SINK@");
    else if (which == QLatin1String("input")) target = QStringLiteral("@DEFAULT_AUDIO_SOURCE@");
    else {
        const int id = p.value(QStringLiteral("id")).toInt(-1);
        if (id <= 0) {
            e = QStringLiteral("give 'id' (a device or app from audio.getStatus) or 'target' output|input");
            return false;
        }
        target = QString::number(id);
    }
    QStringList args;
    if (a == QLatin1String("setVolume")) {
        const int pct = qBound(0, p.value(QStringLiteral("percent")).toInt(-1), 150);
        if (p.value(QStringLiteral("percent")).toInt(-1) < 0) { e = QStringLiteral("'percent' 0..150"); return false; }
        args = { QStringLiteral("set-volume"), target, QStringLiteral("%1%").arg(pct) };
    } else if (a == QLatin1String("setMute")) {
        const QJsonValue m = p.value(QStringLiteral("muted"));
        args = { QStringLiteral("set-mute"), target, m.isBool() ? (m.toBool() ? QStringLiteral("1") : QStringLiteral("0")) : QStringLiteral("toggle") };
    } else if (a == QLatin1String("setDefault")) {
        if (target.startsWith(QLatin1Char('@'))) { e = QStringLiteral("setDefault needs a device 'id'"); return false; }
        args = { QStringLiteral("set-default"), target };
    } else {
        e = QStringLiteral("unknown action");
        return false;
    }
    return runTool(QStringLiteral("wpctl"), args, nullptr, &e, 3000);
}

} // namespace xen
