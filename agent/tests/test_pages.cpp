// edgeline: page model validation and migration.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/Pages.h"
#include "check.h"

#include <QJsonArray>
#include <QJsonObject>

using namespace xen;

static QJsonObject t(const char* id, int x, int y, int w, int h)
{
    return QJsonObject{ { "id", id }, { "plugin", "clock" }, { "x", x }, { "y", y }, { "w", w }, { "h", h } };
}

static QJsonObject doc(QJsonArray tiles, int cols = 16, int rows = 6)
{
    QJsonObject p{ { "id", "p1" }, { "name", "One" }, { "skin", "night" }, { "orientation", "landscape" },
                   { "grid", QJsonObject{ { "cols", cols }, { "rows", rows } } }, { "tiles", tiles } };
    return QJsonObject{ { "version", 1 }, { "active", "p1" }, { "pages", QJsonArray{ p } } };
}

int main()
{
    QString err;
    CHECK(pages::validate(doc({ t("a", 0, 0, 4, 2), t("b", 4, 0, 4, 2) }), &err));
    // edge to edge is fine, one cell of overlap is not
    CHECK(!pages::validate(doc({ t("a", 0, 0, 4, 2), t("b", 3, 1, 2, 2) }), &err));
    CHECK(err.contains("overlaps a"));
    // out of the grid
    CHECK(!pages::validate(doc({ t("a", 14, 0, 3, 1) }), &err));
    CHECK(err.contains("does not fit"));
    CHECK(!pages::validate(doc({ t("a", -1, 0, 1, 1) }), &err));
    CHECK(!pages::validate(doc({ t("a", 0, 0, 0, 1) }), &err));
    // duplicate tile ids, grid limits
    CHECK(!pages::validate(doc({ t("a", 0, 0, 1, 1), t("a", 2, 0, 1, 1) }), &err));
    CHECK(!pages::validate(doc({}, 3, 6), &err));
    CHECK(!pages::validate(doc({}, 17, 6), &err));
    CHECK(pages::validate(doc({}, 4, 4), &err));
    // canvas pages: fixed 320 x 90 lattice, tiles may overlap, still bounded
    {
        auto canvasDoc = [](QJsonArray tiles, int cols = pages::kCanvasCols, int rows = pages::kCanvasRows) {
            QJsonObject d = doc(tiles, cols, rows);
            QJsonArray ps = d.value("pages").toArray();
            QJsonObject p = ps.at(0).toObject();
            p.insert("layout", "canvas");
            ps[0] = p;
            d.insert("pages", ps);
            return d;
        };
        CHECK(pages::validate(canvasDoc({ t("a", 0, 0, 100, 40), t("b", 50, 20, 100, 40) }), &err));
        CHECK(!pages::validate(canvasDoc({ t("a", 300, 0, 40, 10) }), &err));
        CHECK(err.contains("does not fit"));
        CHECK(!pages::validate(canvasDoc({}, 16, 6), &err));
        CHECK(err.contains("canvas"));
        QJsonObject bad = doc({});
        QJsonArray ps = bad.value("pages").toArray();
        QJsonObject p0 = ps.at(0).toObject();
        p0.insert("layout", "free");
        ps[0] = p0;
        bad.insert("pages", ps);
        CHECK(!pages::validate(bad, &err));
        const QJsonObject n = pages::normalise(canvasDoc({ t("a", 0, 0, 19, 13) }));
        const QJsonObject np = n.value("pages").toArray().at(0).toObject();
        CHECK(np.value("layout").toString() == "canvas");
        CHECK(np.value("tiles").toArray().at(0).toObject().value("slot").toString() == "S");
        const QJsonObject g = pages::normalise(doc({ t("a", 0, 0, 1, 1) }));
        CHECK(g.value("pages").toArray().at(0).toObject().value("layout").toString() == "grid");
    }
    // non-integer geometry
    QJsonObject half = t("a", 0, 0, 1, 1);
    half.insert("x", 0.5);
    CHECK(!pages::validate(doc({ half }), &err));
    // at least one page, unique ids, id pattern
    QJsonObject empty{ { "version", 1 }, { "active", "" }, { "pages", QJsonArray{} } };
    CHECK(!pages::validate(empty, &err));
    QJsonObject two = doc({});
    QJsonArray ps = two.value("pages").toArray();
    ps.append(ps.at(0));
    two.insert("pages", ps);
    CHECK(!pages::validate(two, &err));
    CHECK(err.contains("used twice"));
    QJsonObject badId = doc({});
    QJsonArray ps2 = badId.value("pages").toArray();
    QJsonObject p0 = ps2.at(0).toObject();
    p0.insert("id", "Has Spaces");
    ps2[0] = p0;
    badId.insert("pages", ps2);
    CHECK(!pages::validate(badId, &err));

    // normalise fills slot/props/active
    QJsonObject n = pages::normalise(QJsonObject{ { "version", 1 }, { "active", "gone" },
        { "pages", doc({ t("a", 0, 0, 4, 4) }).value("pages") } });
    CHECK(n.value("active").toString() == "p1");
    const QJsonObject nt = n.value("pages").toArray().at(0).toObject().value("tiles").toArray().at(0).toObject();
    CHECK(nt.value("slot").toString() == "L");
    CHECK(nt.value("props").isObject());
    CHECK(pages::slotFor(2, 2) == "S" && pages::slotFor(4, 2) == "M" && pages::slotFor(16, 6) == "XL");

    // migration: theme, active page and hidden tiles carry over (AC-2.8)
    QJsonObject prefs{ { "theme", "sage" }, { "page", "media" },
                       { "tiles", QJsonObject{ { "Clock", false }, { "Power", false } } } };
    QJsonObject m = pages::fromPanelPrefs(prefs);
    CHECK(pages::validate(m, &err));
    CHECK(m.value("active").toString() == "media");
    const QJsonArray mp = m.value("pages").toArray();
    CHECK(mp.size() == 2);
    CHECK(mp.at(0).toObject().value("skin").toString() == "sage");
    bool sawClock = false, sawCpu = false;
    for (const QJsonValue& v : mp.at(0).toObject().value("tiles").toArray()) {
        sawClock |= v.toObject().value("plugin").toString() == "clock";
        sawCpu |= v.toObject().value("plugin").toString() == "cpu";
    }
    CHECK(!sawClock && sawCpu);
    CHECK(pages::validate(pages::fromPanelPrefs({}), &err));

    // profiles: collections of pages; paging stays inside the running one
    {
        auto pg = [](const char* id) {
            return QJsonObject{ { "id", id }, { "name", id }, { "grid", QJsonObject{ { "cols", 16 }, { "rows", 6 } } }, { "tiles", QJsonArray{} } };
        };
        QJsonObject d{ { "version", 1 }, { "active", "a" }, { "pages", QJsonArray{ pg("a"), pg("b"), pg("c") } },
                       { "profile", "work" },
                       { "profiles", QJsonArray{
                           QJsonObject{ { "id", "work" }, { "name", "Work" }, { "pages", QJsonArray{ "c", "gone", "a", "c" } } },
                           QJsonObject{ { "id", "off" }, { "name", "Off" }, { "enabled", false }, { "pages", QJsonArray{ "b" } } } } } };
        QJsonObject n = pages::normalise(d);
        CHECK(pages::validate(n, &err));
        const QJsonArray work = n.value("profiles").toArray().at(0).toObject().value("pages").toArray();
        CHECK(work.size() == 2 && work.at(0).toString() == "c" && work.at(1).toString() == "a");   // unknown + duplicate dropped
        CHECK(n.value("profiles").toArray().at(0).toObject().value("enabled").toBool());          // default on
        CHECK(pages::runningPages(n) == QStringList({ "c", "a" }));
        // a switched-off running profile falls back to the first one that is on
        QJsonObject d2 = d; d2.insert("profile", "off");
        CHECK(pages::normalise(d2).value("profile").toString() == "work");
        // no profile that is on: every page
        QJsonObject d3 = d;
        d3.insert("profiles", QJsonArray{ QJsonObject{ { "id", "off" }, { "name", "Off" }, { "enabled", false }, { "pages", QJsonArray{ "b" } } } });
        QJsonObject n3 = pages::normalise(d3);
        CHECK(!n3.contains("profile"));
        CHECK(pages::runningPages(n3).size() == 3);
        // structure errors
        QJsonObject bad = n; bad.insert("profiles", QJsonArray{ QJsonObject{ { "id", "Bad Id" }, { "name", "x" } } });
        CHECK(!pages::validate(bad, &err) && err.contains("id"));
        bad.insert("profiles", QJsonArray{ QJsonObject{ { "id", "x" }, { "name", "" } } });
        CHECK(!pages::validate(bad, &err) && err.contains("name"));
        bad.insert("profiles", QJsonArray{ QJsonObject{ { "id", "x" }, { "name", "X" } }, QJsonObject{ { "id", "x" }, { "name", "Y" } } });
        CHECK(!pages::validate(bad, &err) && err.contains("twice"));
        bad.insert("profiles", "nope");
        CHECK(!pages::validate(bad, &err));
    }

    // portrait layout: optional, its places must fit its own grid
    {
        auto withPortrait = [](const QJsonValue& portrait) {
            QJsonObject page{ { "id", "p1" }, { "name", "One" }, { "grid", QJsonObject{ { "cols", 16 }, { "rows", 6 } } },
                              { "tiles", QJsonArray{ QJsonObject{ { "id", "a" }, { "plugin", "clock" }, { "x", 0 }, { "y", 0 }, { "w", 4 }, { "h", 2 } } } } };
            page.insert("portrait", portrait);
            return QJsonObject{ { "version", 1 }, { "active", "p1" }, { "pages", QJsonArray{ page } } };
        };
        QString err;
        const QJsonObject good{ { "grid", QJsonObject{ { "cols", 6 }, { "rows", 16 } } },
                                { "tiles", QJsonObject{ { "a", QJsonObject{ { "x", 0 }, { "y", 0 }, { "w", 6 }, { "h", 3 } } } } } };
        CHECK(xen::pages::validate(withPortrait(good), &err));
        CHECK(xen::pages::validate(withPortrait(QJsonValue::Null), &err));
        QJsonObject bad = good;
        bad.insert("tiles", QJsonObject{ { "a", QJsonObject{ { "x", 2 }, { "y", 0 }, { "w", 6 }, { "h", 3 } } } });
        CHECK(!xen::pages::validate(withPortrait(bad), &err) && err.contains("does not fit"));
        CHECK(!xen::pages::validate(withPortrait(QJsonValue(5)), &err));
    }

    return xen::test::report("pages");
}
