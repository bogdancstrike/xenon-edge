// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/Integrations.h"

#include <QJsonArray>
#include <QRegularExpression>

namespace xen {

PrintersIntegration::PrintersIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("printers"), pool, parent) {}

QJsonObject PrintersIntegration::parseLpstat(const QString& printers, const QString& jobs)
{
    QJsonObject o;
    QJsonArray list;
    QString def;
    static const QRegularExpression head(QStringLiteral("^printer (\\S+) (?:is (idle)|now (printing) (\\S+?)\\.?(?:\\s|$)|(disabled))"));
    static const QRegularExpression defRe(QStringLiteral("^system default destination: (\\S+)"));
    QJsonObject cur;
    auto flush = [&] {
        if (!cur.isEmpty())
            list.append(cur);
        cur = {};
    };
    for (const QString& raw : printers.split(QLatin1Char('\n'))) {
        const QString line = raw.trimmed();
        if (const auto m = defRe.match(line); m.hasMatch()) {
            def = m.captured(1);
            continue;
        }
        if (const auto m = head.match(line); m.hasMatch()) {
            flush();
            const QString state = !m.captured(2).isEmpty() ? QStringLiteral("idle")
                                : !m.captured(3).isEmpty() ? QStringLiteral("printing") : QStringLiteral("disabled");
            cur = QJsonObject{ { QStringLiteral("name"), m.captured(1) }, { QStringLiteral("state"), state } };
            if (!m.captured(4).isEmpty())
                cur.insert(QStringLiteral("job"), m.captured(4));
            continue;
        }
        // An indented reason line under a printer ("Paused", "Unplugged or turned off").
        if (!cur.isEmpty() && raw.startsWith(QLatin1Char('\t')) && !line.isEmpty())
            cur.insert(QStringLiteral("message"), line.left(160));
    }
    flush();
    for (qsizetype i = 0; i < list.size(); ++i) {
        QJsonObject p = list.at(i).toObject();
        p.insert(QStringLiteral("default"), p.value(QStringLiteral("name")).toString() == def);
        list[i] = p;
    }
    int queued = 0;
    for (const QString& l : jobs.split(QLatin1Char('\n')))
        if (!l.trimmed().isEmpty())
            ++queued;
    o.insert(QStringLiteral("available"), true);
    o.insert(QStringLiteral("printers"), list);
    o.insert(QStringLiteral("jobs"), queued);
    o.insert(QStringLiteral("default"), def);
    return o;
}

QJsonObject PrintersIntegration::read()
{
    QByteArray p, j;
    QString err;
    if (!runTool(QStringLiteral("lpstat"), { QStringLiteral("-p"), QStringLiteral("-d") }, &p, &err, 4000)) {
        // "No destinations added" exits 1 with nothing on stdout: no printers is not an error.
        if (err.contains(QLatin1String("No destinations"), Qt::CaseInsensitive))
            return parseLpstat({}, {});
        return QJsonObject{ { QStringLiteral("available"), false },
                            { QStringLiteral("reason"), err.contains(QLatin1String("not installed")) ? QStringLiteral("CUPS is not installed")
                                                        : QStringLiteral("the print service is not running") } };
    }
    runTool(QStringLiteral("lpstat"), { QStringLiteral("-o") }, &j, nullptr, 4000);
    return parseLpstat(QString::fromUtf8(p), QString::fromUtf8(j));
}

bool PrintersIntegration::act(const QString&, const QJsonObject&, QJsonObject&, QString& e)
{
    e = QStringLiteral("no printer actions");
    return false;
}

} // namespace xen
