// SPDX-License-Identifier: GPL-3.0-or-later
// The pages as the agent holds them: revisions, switching, stepping, and what
// a refused change leaves behind. Runs in a temporary directory.
#include "check.h"
#include "core/PagesModel.h"
#include "core/PagesStore.h"

#include <QFile>
#include <QJsonArray>
#include <QTemporaryDir>

using namespace xen;

static QJsonObject page(const QString& id)
{
    return { { "id", id }, { "name", id }, { "skin", "night" }, { "orientation", "landscape" },
             { "grid", QJsonObject{ { "cols", 16 }, { "rows", 6 } } }, { "tiles", QJsonArray{} } };
}

int main()
{
    QTemporaryDir dir;
    pages::setDirectoryForTests(dir.path());
    int told = 0;
    QJsonObject last;
    PagesModel m([&](const QJsonObject& s) { ++told; last = s; });
    m.load();
    QString e;
    const auto active = [&] { return m.snapshot().value("active").toString(); };
    const auto rev = [&] { return qint64(m.snapshot().value("rev").toDouble()); };

    // p1..p4, of which the running profile holds p2 and p3.
    const QJsonObject doc{ { "version", 1 }, { "active", "p2" }, { "profile", "work" },
        { "pages", QJsonArray{ page("p1"), page("p2"), page("p3"), page("p4") } },
        { "profiles", QJsonArray{ QJsonObject{ { "id", "work" }, { "name", "Work" }, { "pages", QJsonArray{ "p2", "p3" } } } } } };
    CHECK(rev() == 1);
    CHECK(m.set(doc, 1, &e));
    CHECK(rev() == 2 && told == 1 && last == m.snapshot());

    // AC-8.8.1: past the profile's last page comes its first.
    CHECK(m.step(1, &e) && active() == "p3" && rev() == 3);
    CHECK(m.step(1, &e) && active() == "p2" && rev() == 4 && told == 3);
    CHECK(m.step(-1, &e) && active() == "p3");
    // From a page outside the profile, either way: its first page.
    CHECK(m.activate("p4", &e) && m.step(-1, &e) && active() == "p2");

    // Showing the page that is showing is not a change.
    const qint64 before = rev();
    CHECK(m.activate("p2", &e) && rev() == before);
    CHECK(!m.activate("nope", &e) && e.contains("nope"));

    // A switch counts: a writer from before it is refused.
    e.clear();
    m.activate("p3", &e);
    const int toldBefore = told;
    CHECK(!m.set(doc, before, &e) && e.startsWith("conflict:"));
    CHECK(!m.set({}, {}, &e));
    CHECK(!m.set(QJsonObject{ { "version", 1 }, { "pages", QJsonArray{} } }, {}, &e));
    CHECK(rev() == before + 1 && told == toldBefore && active() == "p3");

    // Restart: the page that was showing shows again.
    PagesModel again([](const QJsonObject&) {});
    again.load();
    CHECK(again.snapshot().value("active").toString() == "p3");

    // Restore: refused for a copy that has moved on, otherwise a change.
    CHECK(m.set(doc, {}, &e));
    CHECK(!m.restore("pages.json.1", "2001-01-01T00:00:00", &e) && e.startsWith("changed:"));
    const qint64 r = rev();
    CHECK(m.restore("pages.json.1", {}, &e) && rev() == r + 1);
    CHECK(!m.restore("../secret", {}, &e) && rev() == r + 1);

    // One page in the profile: stepping stays put.
    QJsonObject one = doc;
    one.insert("profiles", QJsonArray{ QJsonObject{ { "id", "work" }, { "name", "Work" }, { "pages", QJsonArray{ "p2" } } } });
    CHECK(m.set(one, {}, &e) && active() == "p2");
    const qint64 r2 = rev();
    CHECK(m.step(1, &e) && active() == "p2" && rev() == r2);
    return xen::test::report("pagesmodel");
}
