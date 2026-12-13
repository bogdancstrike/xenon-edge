// edgeline: pages.json on disk.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/PagesStore.h"

#include "core/Pages.h"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QSaveFile>
#include <QSettings>
#include <unistd.h>

namespace xen::pages {

namespace {
QString recovery;
bool blocked = false;
QString configDir()
{
    return QFileInfo(QSettings().fileName()).absolutePath();
}

QJsonObject readJson(const QString& file)
{
    QFile f(file);
    if (!f.open(QIODevice::ReadOnly))
        return {};
    return QJsonDocument::fromJson(f.readAll()).object();
}
} // namespace

QString path() { return configDir() + QStringLiteral("/pages.json"); }

QString recoveryMessage() { return recovery; }

QJsonObject load()
{
    recovery.clear();
    blocked = false;
    QString err;
    if (QFileInfo::exists(path())) {
        const auto stored = normalise(readJson(path()));
        if (validate(stored, &err))
            return stored;
        QString bad = path() + ".bad";
        for (int i = 1; QFileInfo::exists(bad); ++i)
            bad = path() + ".bad." + QString::number(i);
        blocked = !QFile::rename(path(), bad);
        recovery = blocked
            ? QStringLiteral("Cannot preserve %1. Saving is disabled until you repair the file and restart the agent.").arg(path())
            : QStringLiteral("Your damaged page file was preserved at %1.").arg(bad);
    }
    QJsonObject next;
    for (int i = 1; i <= 3; ++i) {
        const auto previous = normalise(readJson(path() + "." + QString::number(i)));
        if (!validate(previous, &err)) continue;
        next = previous;
        recovery += QStringLiteral(" Recovered dashboard revision from pages.json.%1.").arg(i);
        break;
    }
    if (next.isEmpty()) {
        next = fromPanelPrefs(readJson(configDir() + "/panel.json"));
        if (!recovery.isEmpty()) recovery += QStringLiteral(" No valid previous revision was found.");
    }
    if (!blocked && !save(next, &err)) recovery += " " + err;
    if (!recovery.isEmpty()) qWarning("%s", qPrintable(recovery));
    return next;
}

bool save(const QJsonObject& doc, QString* errorOut)
{
    const auto fail = [&](const QString& msg) {
        if (errorOut) *errorOut = msg;
        return false;
    };
    if (blocked) return fail(recovery);
    QDir().mkpath(configDir());
    QSaveFile f(path());
    if (!f.open(QIODevice::WriteOnly)) return fail(f.errorString());
    const auto bytes = QJsonDocument(doc).toJson(QJsonDocument::Indented);
    if (!f.setPermissions(QFile::ReadOwner | QFile::WriteOwner) || f.write(bytes) != bytes.size())
        return fail(f.errorString());
    // Atomic replacements never modify the old inode. Link it cheaply on
    // local filesystems and fall back to a copy where links are unsupported.
    if (QFileInfo::exists(path())) {
        const QString tmp = path() + ".previous";
        QFile::remove(tmp);
        if (::link(QFile::encodeName(path()).constData(), QFile::encodeName(tmp).constData()) != 0
            && !QFile::copy(path(), tmp))
            return fail("Cannot preserve the last dashboard revision");
        for (int i = 3; i >= 1; --i) {
            const QString src = i == 1 ? tmp : path() + "." + QString::number(i - 1);
            const QString dst = path() + "." + QString::number(i);
            if (QFileInfo::exists(src) && ::rename(QFile::encodeName(src).constData(), QFile::encodeName(dst).constData()) != 0)
                return fail("Cannot rotate dashboard revisions");
        }
    }
    if (!f.commit()) return fail(f.errorString());
    return true;
}

} // namespace xen::pages
