// edgeline: pages.json on disk, written only by the agent.
// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

#include <QDateTime>
#include <QJsonObject>
#include <QList>
#include <QString>
#include <QStringList>

namespace xen::pages {

QString path();
QString recoveryMessage();

// Reads pages.json; on a first run migrates the old panel.json written by the
// UI (theme, page, hidden tiles) and saves the result, so later runs read the
// one file.
QJsonObject load();

// Atomic (QSaveFile): a crash mid-write leaves the previous file intact.
// Before it replaces the file it keeps the old one: the last three saves as
// pages.json.1 to .3, and, the first time the file is written on a new day,
// the file as it stood at the end of the day before (history/, 14 kept).
bool save(const QJsonObject& doc, QString* errorOut = nullptr);

// Which page is showing, in active-page.json. Swiping to another page is not
// an edit: it goes here and leaves pages.json and its earlier versions alone.
// load() puts it back into the document's "active"; save() writes both.
bool saveActive(const QString& id, QString* errorOut = nullptr);

// An earlier copy of the pages that can be looked at and brought back.
struct Revision {
    QString name;          // what readRevision() takes: "pages.json.1", "history/pages-2026-12-13.json", "pages.json.bad"
    QString kind;          // "save" (one of the last three), "day" (end of a day), "damaged" (set aside on load)
    QDateTime modified;
    qint64 bytes = 0;
    bool valid = false;    // it is a pages document and could be restored
    int pages = 0;
    QStringList pageNames; // the first few, to recognise it by
};

// Every copy on disk, newest first. Damaged files are listed so the owner
// knows they exist; they are not valid and cannot be restored from here.
QList<Revision> revisions();

// Reads one by the name revisions() gave. Refuses any other name, and a file
// that is not a valid pages document.
bool readRevision(const QString& name, QJsonObject* doc, QString* error);

// Tests only: keep the files in this directory instead of the settings one.
void setDirectoryForTests(const QString& dir);

} // namespace xen::pages
