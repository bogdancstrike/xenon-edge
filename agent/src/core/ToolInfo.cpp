// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/ToolInfo.h"

#include "core/Spawn.h"

#include <QProcess>
#include <QRegularExpression>
#include <QStandardPaths>

namespace xen {

ToolInfo& ToolInfo::instance()
{
    static ToolInfo* self = new ToolInfo();
    return *self;
}

QString ToolInfo::parseVersion(const QString& out)
{
    static const QRegularExpression re(QStringLiteral("(\\d+\\.\\d+(?:\\.\\d+)?)"));
    const auto m = re.match(out);
    return m.hasMatch() ? m.captured(1) : QString();
}

void ToolInfo::start()
{
    if (m_started)
        return;
    m_started = true;
    for (const QString& t : { QStringLiteral("ddcutil"), QStringLiteral("xinput"),
                              QStringLiteral("colormgr"), QStringLiteral("nvidia-smi") })
        m_paths.insert(t, QStandardPaths::findExecutable(t));

    // Only the tools whose versions the UI shows. Each answers in milliseconds;
    // a hung one is killed rather than left behind.
    for (const QString& t : { QStringLiteral("ddcutil"), QStringLiteral("xinput") }) {
        const QString exe = m_paths.value(t);
        if (exe.isEmpty())
            continue;
        auto* p = new QProcess(this);
        p->setProcessChannelMode(QProcess::MergedChannels);
        ++m_pending;
        auto finish = [this, p, t](bool ok) {
            if (p->property("done").toBool())
                return;
            p->setProperty("done", true);
            if (ok)
                m_versions.insert(t, parseVersion(QString::fromUtf8(p->readAll())));
            --m_pending;
            p->deleteLater();
            emit changed();
        };
        connect(p, &QProcess::finished, this, [finish](int, QProcess::ExitStatus) { finish(true); });
        connect(p, &QProcess::errorOccurred, this, [finish](QProcess::ProcessError e) {
            if (e == QProcess::FailedToStart)
                finish(false);
        });
        spawn::start(*p, exe, { QStringLiteral("--version") });
    }
}

} // namespace xen
