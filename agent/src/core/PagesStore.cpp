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

namespace xen::pages {

namespace {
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

QJsonObject load()
{
    const QJsonObject stored = readJson(path());
    QString err;
    if (!stored.isEmpty()) {
        const QJsonObject n = normalise(stored);
        if (validate(n, &err))
            return n;
        qWarning("pages.json is not valid (%s); keeping it as pages.json.bad and starting over",
                 qPrintable(err));
        QFile::remove(path() + QStringLiteral(".bad"));
        QFile::rename(path(), path() + QStringLiteral(".bad"));
    }
    const QJsonObject migrated = fromPanelPrefs(readJson(configDir() + QStringLiteral("/panel.json")));
    save(migrated, &err);
    return migrated;
}

bool save(const QJsonObject& doc, QString* errorOut)
{
    QDir().mkpath(configDir());
    QSaveFile f(path());
    if (!f.open(QIODevice::WriteOnly)) {
        if (errorOut) *errorOut = QStringLiteral("could not write %1").arg(path());
        return false;
    }
    f.write(QJsonDocument(doc).toJson(QJsonDocument::Indented));
    if (!f.commit()) {
        if (errorOut) *errorOut = QStringLiteral("could not save %1").arg(path());
        return false;
    }
    return true;
}

} // namespace xen::pages
