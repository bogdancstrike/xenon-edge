// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/TouchReplay.h"

#include <QJsonDocument>
#include <QJsonObject>
#include <QStringList>

namespace xen::replay {
namespace {

const char* phaseName(Phase p)
{
    switch (p) {
    case Phase::Begin: return "begin";
    case Phase::End: return "end";
    case Phase::Update: break;
    }
    return "update";
}

double norm(int v, int lo, int hi)
{
    if (hi <= lo)
        return 0;
    const double n = double(v - lo) / double(hi - lo);
    return n < 0 ? 0 : (n > 1 ? 1 : n);
}

} // namespace

QByteArray headerLine(const Device& d)
{
    const QJsonObject dev{ { QStringLiteral("name"), d.name },
                           { QStringLiteral("xMin"), d.xMin }, { QStringLiteral("xMax"), d.xMax },
                           { QStringLiteral("yMin"), d.yMin }, { QStringLiteral("yMax"), d.yMax },
                           { QStringLiteral("slots"), d.slotCount } };
    return QJsonDocument(QJsonObject{ { QStringLiteral("format"), QLatin1String(kFormat) },
                                      { QStringLiteral("device"), dev } })
        .toJson(QJsonDocument::Compact);
}

QByteArray frameLine(const Frame& f)
{
    return QJsonDocument(QJsonObject{ { QStringLiteral("t_us"), double(f.tUs) },
                                      { QStringLiteral("slot"), f.slot },
                                      { QStringLiteral("id"), f.id },
                                      { QStringLiteral("x"), f.x },
                                      { QStringLiteral("y"), f.y },
                                      { QStringLiteral("phase"), QLatin1String(phaseName(f.phase)) } })
        .toJson(QJsonDocument::Compact);
}

QByteArray serialize(const Recording& rec)
{
    QByteArray out = headerLine(rec.device) + '\n';
    for (const Frame& f : rec.frames)
        out += frameLine(f) + '\n';
    return out;
}

bool parse(const QByteArray& text, Recording& out, QString* error)
{
    auto fail = [error](int line, const QString& why) {
        if (error)
            *error = QStringLiteral("line %1: %2").arg(line).arg(why);
        return false;
    };
    out = Recording{};
    bool haveHeader = false;
    int lineNo = 0;
    for (const QByteArray& raw : text.split('\n')) {
        ++lineNo;
        const QByteArray line = raw.trimmed();
        if (line.isEmpty())
            continue;
        QJsonParseError perr{};
        const QJsonDocument doc = QJsonDocument::fromJson(line, &perr);
        if (perr.error != QJsonParseError::NoError || !doc.isObject())
            return fail(lineNo, QStringLiteral("not a JSON object"));
        const QJsonObject o = doc.object();
        if (!haveHeader) {
            if (o.value(QStringLiteral("format")).toString() != QLatin1String(kFormat))
                return fail(lineNo, QStringLiteral("missing touch-replay/v1 header"));
            const QJsonObject d = o.value(QStringLiteral("device")).toObject();
            out.device.name = d.value(QStringLiteral("name")).toString();
            out.device.xMin = d.value(QStringLiteral("xMin")).toInt(0);
            out.device.xMax = d.value(QStringLiteral("xMax")).toInt(1);
            out.device.yMin = d.value(QStringLiteral("yMin")).toInt(0);
            out.device.yMax = d.value(QStringLiteral("yMax")).toInt(1);
            out.device.slotCount = d.value(QStringLiteral("slots")).toInt(10);
            if (out.device.xMax <= out.device.xMin || out.device.yMax <= out.device.yMin)
                return fail(lineNo, QStringLiteral("empty axis range"));
            haveHeader = true;
            continue;
        }
        Frame f;
        f.tUs = qint64(o.value(QStringLiteral("t_us")).toDouble(-1));
        f.slot = o.value(QStringLiteral("slot")).toInt(0);
        f.id = o.value(QStringLiteral("id")).toInt(-1);
        f.x = o.value(QStringLiteral("x")).toInt();
        f.y = o.value(QStringLiteral("y")).toInt();
        const QString ph = o.value(QStringLiteral("phase")).toString();
        if (ph == QLatin1String("begin")) f.phase = Phase::Begin;
        else if (ph == QLatin1String("update")) f.phase = Phase::Update;
        else if (ph == QLatin1String("end")) f.phase = Phase::End;
        else return fail(lineNo, QStringLiteral("phase must be begin, update or end"));
        if (f.tUs < 0 || f.id < 0)
            return fail(lineNo, QStringLiteral("t_us and id are required"));
        if (!out.frames.isEmpty() && f.tUs < out.frames.last().tUs)
            return fail(lineNo, QStringLiteral("timestamps go backwards"));
        out.frames.append(f);
    }
    if (!haveHeader)
        return fail(lineNo, QStringLiteral("empty file"));
    return true;
}

QStringList replayGestures(const Recording& rec, const GestureLimits& limits)
{
    GestureRecognizer g(limits);
    QStringList names;
    const Device& d = rec.device;
    for (const Frame& f : rec.frames) {
        const double nx = norm(f.x, d.xMin, d.xMax);
        const double ny = norm(f.y, d.yMin, d.yMax);
        const int64_t tMs = f.tUs / 1000;
        switch (f.phase) {
        case Phase::Begin: g.begin(f.id, nx, ny, tMs); break;
        case Phase::Update: g.update(f.id, nx, ny, tMs); break;
        case Phase::End:
            if (const Gesture r = g.end(f.id, tMs))
                names << QString::fromStdString(r.name());
            break;
        }
    }
    return names;
}

} // namespace xen::replay
