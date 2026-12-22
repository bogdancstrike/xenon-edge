// SPDX-License-Identifier: GPL-3.0-or-later
// pages.json on disk: what is kept before a save replaces it, and bringing an
// earlier version back. Runs in a temporary directory.
#include "check.h"
#include "core/Pages.h"
#include "core/PagesStore.h"

#include <QDate>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QTemporaryDir>

#include <utime.h>

using namespace xen;

static QJsonObject docNamed(const QString& name)
{
    QJsonObject tile{ { "id", "a" }, { "plugin", "clock" }, { "x", 0 }, { "y", 0 }, { "w", 4 }, { "h", 2 } };
    QJsonObject page{ { "id", "p1" }, { "name", name }, { "skin", "night" }, { "orientation", "landscape" },
                      { "grid", QJsonObject{ { "cols", 16 }, { "rows", 6 } } }, { "tiles", QJsonArray{ tile } } };
    return QJsonObject{ { "version", 1 }, { "active", "p1" }, { "pages", QJsonArray{ page } } };
}

static QString firstPageName(const QJsonObject& doc)
{
    return doc.value("pages").toArray().at(0).toObject().value("name").toString();
}

// Make a file look as if it was last written `daysAgo` days ago.
static void age(const QString& file, int daysAgo)
{
    const time_t t = time(nullptr) - time_t(daysAgo) * 86400;
    const utimbuf times{ t, t };
    utime(QFile::encodeName(file).constData(), &times);
}

int main()
{
    QTemporaryDir tmp;
    CHECK(tmp.isValid());
    pages::setDirectoryForTests(tmp.path());
    QString err;

    // Nothing saved yet: nothing to bring back.
    CHECK(pages::revisions().isEmpty());

    // Four saves: the three before the last are kept, newest as .1.
    for (const char* n : { "one", "two", "three", "four" })
        CHECK(pages::save(docNamed(n), &err));
    {
        const QList<pages::Revision> all = pages::revisions();
        CHECK(all.size() == 3);
        QStringList names;
        for (const pages::Revision& r : all) {
            CHECK(r.kind == "save");
            CHECK(r.valid && r.pages == 1 && r.bytes > 0);
            names << r.name + "=" + r.pageNames.value(0);
        }
        names.sort();
        CHECK(names == QStringList({ "pages.json.1=three", "pages.json.2=two", "pages.json.3=one" }));
    }

    // Reading one gives that document; the current file is untouched by it.
    {
        QJsonObject got;
        CHECK(pages::readRevision("pages.json.2", &got, &err));
        CHECK(firstPageName(got) == "two");
        CHECK(firstPageName(pages::load()) == "four");
    }

    // AC-8.1.4: showing another page is kept over a restart and is not an
    // edit: the earlier versions stay as they are.
    {
        QJsonObject two = docNamed("four");
        QJsonArray list = two.value("pages").toArray();
        QJsonObject second = list.at(0).toObject();
        second.insert("id", "p2");
        list.append(second);
        two.insert("pages", list);
        CHECK(pages::save(two, &err));
        const auto kept = [] {
            QStringList out;
            for (const pages::Revision& r : pages::revisions())
                out << r.name + "=" + r.pageNames.value(0);
            out.sort();
            return out;
        };
        const QStringList before = kept();
        for (const char* id : { "p2", "p1", "p2", "p1", "p2" })
            CHECK(pages::saveActive(id, &err));
        CHECK(kept() == before);
        CHECK(pages::load().value("active") == QJsonValue("p2"));
        // A page that no longer exists is not shown.
        CHECK(pages::saveActive("gone", &err));
        CHECK(pages::load().value("active") == QJsonValue("p1"));
        // An edit says which page is showing, over an older note.
        CHECK(pages::saveActive("p2", &err));
        CHECK(pages::save(docNamed("four"), &err));
        CHECK(pages::load().value("active") == QJsonValue("p1"));
        CHECK(QFileInfo(tmp.path() + "/active-page.json").permissions() == (QFile::ReadOwner | QFile::WriteOwner | QFile::ReadUser | QFile::WriteUser));
        // Leave the three versions the next checks expect.
        for (const char* n : { "one", "two", "three", "four" })
            CHECK(pages::save(docNamed(n), &err));
    }

    // Only names the list gives are read: no path of someone's own making.
    {
        QFile secret(tmp.path() + "/secret.json");
        CHECK(secret.open(QIODevice::WriteOnly));
        secret.write(QJsonDocument(docNamed("secret")).toJson());
        secret.close();
        QJsonObject got;
        for (const char* bad : { "secret.json", "../secret.json", "pages.json", "pages.json.4", "pages.json.1/../secret.json",
                                 "history/../secret.json", "history/pages-2026-12-13.json.bak", "/etc/passwd", "" }) {
            err.clear();
            CHECK(!pages::readRevision(bad, &got, &err));
            CHECK(!err.isEmpty());
        }
        CHECK(got.isEmpty());
    }

    // A copy that is not a pages document is listed as it is and refused.
    {
        QFile f(tmp.path() + "/pages.json.3");
        CHECK(f.open(QIODevice::WriteOnly | QIODevice::Truncate));
        f.write("{\"pages\": [ {\"id\": 1");
        f.close();
        bool seen = false;
        for (const pages::Revision& r : pages::revisions())
            if (r.name == "pages.json.3") {
                seen = true;
                CHECK(!r.valid && r.pages == 0);
            }
        CHECK(seen);
        QJsonObject got;
        CHECK(!pages::readRevision("pages.json.3", &got, &err));
        CHECK(err.contains("cannot be restored"));
    }

    // The first save of a new day keeps the file as the day before left it,
    // once; later saves that day add nothing.
    {
        const QString day = QDate::currentDate().addDays(-2).toString(Qt::ISODate);
        const QString kept = tmp.path() + "/history/pages-" + day + ".json";
        age(pages::path(), 2);
        CHECK(pages::save(docNamed("five"), &err));
        CHECK(QFileInfo::exists(kept));
        QJsonObject got;
        CHECK(pages::readRevision("history/pages-" + day + ".json", &got, &err));
        CHECK(firstPageName(got) == "four");
        CHECK(pages::save(docNamed("six"), &err));
        CHECK(QDir(tmp.path() + "/history").entryList(QDir::Files).size() == 1);
        bool listed = false;
        for (const pages::Revision& r : pages::revisions())
            if (r.kind == "day") {
                listed = true;
                CHECK(r.valid && r.pageNames.value(0) == "four");
            }
        CHECK(listed);
        // Private, like the file it is a copy of.
        CHECK(QFileInfo(kept).permissions() == (QFile::ReadOwner | QFile::WriteOwner | QFile::ReadUser | QFile::WriteUser));
    }

    // Fourteen days are kept; the oldest go first.
    {
        QDir().mkpath(tmp.path() + "/history");
        for (int i = 40; i >= 20; --i) {
            QFile f(tmp.path() + "/history/pages-" + QDate::currentDate().addDays(-i).toString(Qt::ISODate) + ".json");
            CHECK(f.open(QIODevice::WriteOnly));
            f.write(QJsonDocument(docNamed("old")).toJson());
        }
        age(pages::path(), 1);
        CHECK(pages::save(docNamed("seven"), &err));
        const QStringList days = QDir(tmp.path() + "/history").entryList(QDir::Files, QDir::Name);
        CHECK(days.size() == 14);
        CHECK(days.last() == "pages-" + QDate::currentDate().addDays(-1).toString(Qt::ISODate) + ".json");
        // Yesterday, the day before, and the twelve newest of the old ones (20 to 31 days ago).
        CHECK(days.first() == "pages-" + QDate::currentDate().addDays(-31).toString(Qt::ISODate) + ".json");
    }

    // A damaged current file is set aside on load and shows in the list as
    // damaged; it is never offered as something to restore.
    {
        QFile f(pages::path());
        CHECK(f.open(QIODevice::WriteOnly | QIODevice::Truncate));
        f.write("{ not json");
        f.close();
        const QJsonObject recovered = pages::load();
        CHECK(firstPageName(recovered) == "six");   // pages.json.1, the save before "seven"
        CHECK(!pages::recoveryMessage().isEmpty());
        int damaged = 0;
        for (const pages::Revision& r : pages::revisions())
            if (r.kind == "damaged") {
                ++damaged;
                CHECK(!r.valid);
                QJsonObject got;
                CHECK(!pages::readRevision(r.name, &got, &err));
            }
        CHECK(damaged == 1);
    }

    pages::setDirectoryForTests(QString());
    return xen::test::report("pages-store");
}
