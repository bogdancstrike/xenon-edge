// edgeline: pages.json on disk.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/PagesStore.h"

#include "core/Pages.h"

#include <QDate>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QSaveFile>
#include <QSettings>

#include <algorithm>
#include <unistd.h>

namespace xen::pages {

namespace {
QString recovery;
bool blocked = false;
QString directoryForTests;
constexpr int kKeepDays = 14;

QString configDir()
{
    if (!directoryForTests.isEmpty())
        return directoryForTests;
    return QFileInfo(QSettings().fileName()).absolutePath();
}

QString activePath() { return configDir() + QStringLiteral("/active-page.json"); }

QString historyDir() { return configDir() + QStringLiteral("/history"); }

QJsonObject readJson(const QString& file)
{
    QFile f(file);
    if (!f.open(QIODevice::ReadOnly))
        return {};
    return QJsonDocument::fromJson(f.readAll()).object();
}

// The first write of a day keeps the file as the day before left it. Named by
// the day it was last changed, so "pages-2026-12-13.json" is how the pages
// stood at the end of the 13th. Best effort: failing to keep a day's copy
// must not stop a save, the last three saves are still kept.
void keepDayCopy(const QString& current)
{
    const QDate changed = QFileInfo(current).lastModified().date();
    if (!changed.isValid() || changed >= QDate::currentDate())
        return;
    const QString dst = historyDir() + QStringLiteral("/pages-%1.json").arg(changed.toString(Qt::ISODate));
    if (QFileInfo::exists(dst))
        return;
    QDir().mkpath(historyDir());
    if (!QFile::copy(current, dst))
        return;
    QFile::setPermissions(dst, QFile::ReadOwner | QFile::WriteOwner);
    // ISO dates sort as text, so the oldest come first.
    QStringList days = QDir(historyDir()).entryList({ QStringLiteral("pages-*.json") }, QDir::Files, QDir::Name);
    while (days.size() > kKeepDays)
        QFile::remove(historyDir() + QLatin1Char('/') + days.takeFirst());
}

Revision describe(const QString& name, const QString& kind)
{
    const QString file = configDir() + QLatin1Char('/') + name;
    const QFileInfo info(file);
    Revision r;
    r.name = name;
    r.kind = kind;
    r.modified = info.lastModified();
    r.bytes = info.size();
    const QJsonObject doc = normalise(readJson(file));
    QString err;
    r.valid = validate(doc, &err);
    if (r.valid) {
        const QJsonArray list = doc.value(QStringLiteral("pages")).toArray();
        r.pages = int(list.size());
        for (int i = 0; i < list.size() && i < 6; ++i)
            r.pageNames << list.at(i).toObject().value(QStringLiteral("name")).toString();
    }
    return r;
}

} // namespace

QString path() { return configDir() + QStringLiteral("/pages.json"); }

void setDirectoryForTests(const QString& dir)
{
    directoryForTests = dir;
    recovery.clear();
    blocked = false;
}

QList<Revision> revisions()
{
    QList<Revision> out;
    const QDir dir(configDir());
    for (int i = 1; i <= 3; ++i) {
        const QString name = QStringLiteral("pages.json.%1").arg(i);
        if (dir.exists(name))
            out << describe(name, QStringLiteral("save"));
    }
    for (const QString& f : QDir(historyDir()).entryList({ QStringLiteral("pages-*.json") }, QDir::Files))
        out << describe(QStringLiteral("history/") + f, QStringLiteral("day"));
    for (const QString& f : dir.entryList({ QStringLiteral("pages.json.bad*") }, QDir::Files))
        out << describe(f, QStringLiteral("damaged"));
    std::stable_sort(out.begin(), out.end(), [](const Revision& a, const Revision& b) { return a.modified > b.modified; });
    return out;
}

bool readRevision(const QString& name, QJsonObject* doc, QString* error)
{
    const auto fail = [&](const QString& msg) {
        if (error) *error = msg;
        return false;
    };
    // Only the names revisions() gives: never a path someone made up.
    static const QRegularExpression ok(QStringLiteral(
        "^(pages\\.json\\.[1-3]|history/pages-\\d{4}-\\d{2}-\\d{2}\\.json)$"));
    if (!ok.match(name).hasMatch())
        return fail(QStringLiteral("not a saved version of the pages: %1").arg(name));
    const QString file = configDir() + QLatin1Char('/') + name;
    if (!QFileInfo::exists(file))
        return fail(QStringLiteral("that version is no longer on disk: %1").arg(name));
    const QJsonObject stored = normalise(readJson(file));
    QString err;
    if (!validate(stored, &err))
        return fail(QStringLiteral("%1 cannot be restored: %2").arg(name, err));
    if (doc) *doc = stored;
    return true;
}

QString recoveryMessage() { return recovery; }

QJsonObject load()
{
    recovery.clear();
    blocked = false;
    QString err;
    if (QFileInfo::exists(path())) {
        QJsonObject stored = normalise(readJson(path()));
        if (validate(stored, &err)) {
            // A page that is gone since then leaves the document's own choice.
            const QString shown = readJson(activePath()).value(QStringLiteral("active")).toString();
            for (const QJsonValue& p : stored.value(QStringLiteral("pages")).toArray())
                if (!shown.isEmpty() && p.toObject().value(QStringLiteral("id")).toString() == shown)
                    stored.insert(QStringLiteral("active"), shown);
            return stored;
        }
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

bool saveActive(const QString& id, QString* errorOut)
{
    const auto fail = [&](const QString& msg) {
        if (errorOut) *errorOut = msg;
        return false;
    };
    if (blocked) return fail(recovery);
    QDir().mkpath(configDir());
    QSaveFile f(activePath());
    if (!f.open(QIODevice::WriteOnly)) return fail(f.errorString());
    const auto bytes = QJsonDocument(QJsonObject{ { QStringLiteral("active"), id } }).toJson(QJsonDocument::Compact);
    if (!f.setPermissions(QFile::ReadOwner | QFile::WriteOwner) || f.write(bytes) != bytes.size() || !f.commit())
        return fail(f.errorString());
    return true;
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
        keepDayCopy(path());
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
    // The document is saved. If its page cannot be noted beside it, an older
    // note must not win over it at the next start.
    if (!saveActive(doc.value(QStringLiteral("active")).toString()))
        QFile::remove(activePath());
    return true;
}

} // namespace xen::pages
