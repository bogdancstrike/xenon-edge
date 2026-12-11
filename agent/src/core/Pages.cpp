// edgeline: the dashboard page model.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/Pages.h"

#include <QJsonArray>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QSet>
#include <vector>

namespace xen::pages {

namespace {

const QRegularExpression& idRe()
{
    static const QRegularExpression re(QStringLiteral("^[a-z0-9-]{1,32}$"));
    return re;
}

QString pageLabel(const QJsonObject& p, int index)
{
    const QString name = p.value(QStringLiteral("name")).toString();
    return name.isEmpty() ? QStringLiteral("page %1").arg(index + 1)
                          : QStringLiteral("page \"%1\"").arg(name);
}

bool isInt(const QJsonValue& v)
{
    return v.isDouble() && v.toDouble() == double(qint64(v.toDouble()));
}

QJsonObject tile(const char* id, const char* plugin, int x, int y, int w, int h,
                 const QJsonObject& props = {})
{
    return QJsonObject{
        { QStringLiteral("id"), QString::fromLatin1(id) },
        { QStringLiteral("plugin"), QString::fromLatin1(plugin) },
        { QStringLiteral("slot"), slotFor(w, h) },
        { QStringLiteral("x"), x }, { QStringLiteral("y"), y },
        { QStringLiteral("w"), w }, { QStringLiteral("h"), h },
        { QStringLiteral("props"), props },
    };
}

QJsonObject page(const char* id, const char* name, const QString& skin, const QJsonArray& tiles)
{
    return QJsonObject{
        { QStringLiteral("id"), QString::fromLatin1(id) },
        { QStringLiteral("name"), QString::fromLatin1(name) },
        { QStringLiteral("skin"), skin },
        { QStringLiteral("orientation"), QStringLiteral("landscape") },
        { QStringLiteral("grid"), QJsonObject{ { QStringLiteral("cols"), 16 }, { QStringLiteral("rows"), 6 } } },
        { QStringLiteral("inputLock"), QJsonValue::Null },
        { QStringLiteral("tiles"), tiles },
    };
}

} // namespace

QString slotFor(int w, int h, bool canvas)
{
    // One cell of the default 16 x 6 grid is about 19 x 13 lattice units.
    const double area = canvas ? (w / 19.0) * (h / 13.0) : double(w * h);
    if (area <= 4) return QStringLiteral("S");
    if (area <= 12) return QStringLiteral("M");
    if (area <= 24) return QStringLiteral("L");
    return QStringLiteral("XL");
}

bool validate(const QJsonObject& doc, QString* error)
{
    auto fail = [error](const QString& why) {
        if (error) *error = why;
        return false;
    };
    if (doc.value(QStringLiteral("version")).toInt() != 1)
        return fail(QStringLiteral("unsupported pages version"));
    const QJsonArray pagesArr = doc.value(QStringLiteral("pages")).toArray();
    if (pagesArr.isEmpty())
        return fail(QStringLiteral("there must be at least one page"));
    if (pagesArr.size() > kMaxPages)
        return fail(QStringLiteral("at most %1 pages").arg(kMaxPages));
    if (QJsonDocument(doc).toJson(QJsonDocument::Compact).size() > kMaxDocBytes)
        return fail(QStringLiteral("the pages are too large (images over %1 MiB in total)")
                        .arg(kMaxDocBytes / (1024 * 1024)));

    QSet<QString> pageIds;
    for (int i = 0; i < pagesArr.size(); ++i) {
        const QJsonObject p = pagesArr.at(i).toObject();
        const QString label = pageLabel(p, i);
        const QString id = p.value(QStringLiteral("id")).toString();
        if (!idRe().match(id).hasMatch())
            return fail(QStringLiteral("%1: id must be 1 to 32 of a-z, 0-9 and -").arg(label));
        if (pageIds.contains(id))
            return fail(QStringLiteral("%1: id \"%2\" is used twice").arg(label, id));
        pageIds.insert(id);
        const QString name = p.value(QStringLiteral("name")).toString();
        if (name.trimmed().isEmpty())
            return fail(QStringLiteral("page %1 has no name").arg(i + 1));
        if (name.size() > 32)
            return fail(QStringLiteral("%1: name is longer than 32 characters").arg(label));

        const QString layout = p.value(QStringLiteral("layout")).toString(QStringLiteral("grid"));
        if (layout != QLatin1String("grid") && layout != QLatin1String("canvas"))
            return fail(QStringLiteral("%1: layout must be grid or canvas").arg(label));
        const bool canvas = layout == QLatin1String("canvas");
        const QJsonObject grid = p.value(QStringLiteral("grid")).toObject();
        const int cols = grid.value(QStringLiteral("cols")).toInt();
        const int rows = grid.value(QStringLiteral("rows")).toInt();
        if (canvas && (cols != kCanvasCols || rows != kCanvasRows))
            return fail(QStringLiteral("%1: a canvas page is %2 x %3 units")
                            .arg(label).arg(kCanvasCols).arg(kCanvasRows));
        if (!canvas && (cols < kMinGrid || cols > kMaxGrid || rows < kMinGrid || rows > kMaxGrid))
            return fail(QStringLiteral("%1: the grid must be %2 to %3 cells each way")
                            .arg(label).arg(kMinGrid).arg(kMaxGrid));

        const QJsonArray tiles = p.value(QStringLiteral("tiles")).toArray();
        if (tiles.size() > kMaxTiles)
            return fail(QStringLiteral("%1: at most %2 tiles").arg(label).arg(kMaxTiles));
        std::vector<int> owner(size_t(cols * rows), -1);
        QSet<QString> tileIds;
        for (int t = 0; t < tiles.size(); ++t) {
            const QJsonObject o = tiles.at(t).toObject();
            const QString tid = o.value(QStringLiteral("id")).toString();
            if (tid.isEmpty() || tid.size() > 48)
                return fail(QStringLiteral("%1: tile %2 has no id").arg(label).arg(t + 1));
            if (tileIds.contains(tid))
                return fail(QStringLiteral("%1: tile id \"%2\" is used twice").arg(label, tid));
            tileIds.insert(tid);
            if (o.value(QStringLiteral("plugin")).toString().isEmpty())
                return fail(QStringLiteral("%1: tile %2 does not say which widget it is").arg(label, tid));
            for (const char* k : { "x", "y", "w", "h" })
                if (!isInt(o.value(QLatin1String(k))))
                    return fail(QStringLiteral("%1: tile %2 has no whole-number %3").arg(label, tid, QLatin1String(k)));
            const int x = o.value(QStringLiteral("x")).toInt(), y = o.value(QStringLiteral("y")).toInt();
            const int w = o.value(QStringLiteral("w")).toInt(), h = o.value(QStringLiteral("h")).toInt();
            if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > cols || y + h > rows)
                return fail(QStringLiteral("%1: tile %2 does not fit the %3 x %4 grid")
                                .arg(label, tid).arg(cols).arg(rows));
            if (o.contains(QStringLiteral("props")) && !o.value(QStringLiteral("props")).isObject())
                return fail(QStringLiteral("%1: tile %2 settings must be an object").arg(label, tid));
            if (canvas)
                continue;   // layered, not tiled
            for (int yy = y; yy < y + h; ++yy)
                for (int xx = x; xx < x + w; ++xx) {
                    int& cell = owner[size_t(yy * cols + xx)];
                    if (cell >= 0)
                        return fail(QStringLiteral("%1: tile %2 overlaps %3").arg(label, tid,
                            tiles.at(cell).toObject().value(QStringLiteral("id")).toString()));
                    cell = t;
                }
        }
    }

    // A page's own portrait layout (the editor's Portrait view): where each
    // tile sits when the Edge is turned. Optional; tiles it leaves out are
    // placed automatically, so only its shape is checked here.
    for (int i = 0; i < pagesArr.size(); ++i) {
        const QJsonObject p = pagesArr.at(i).toObject();
        if (!p.contains(QStringLiteral("portrait")) || p.value(QStringLiteral("portrait")).isNull())
            continue;
        const QString label = QStringLiteral("page %1").arg(p.value(QStringLiteral("id")).toString());
        if (!p.value(QStringLiteral("portrait")).isObject())
            return fail(QStringLiteral("%1: portrait must be an object").arg(label));
        const QJsonObject po = p.value(QStringLiteral("portrait")).toObject();
        const QJsonObject g = po.value(QStringLiteral("grid")).toObject();
        const int pc = g.value(QStringLiteral("cols")).toInt(), pr = g.value(QStringLiteral("rows")).toInt();
        if (pc < 1 || pr < 1 || pc > kCanvasRows || pr > kCanvasCols)
            return fail(QStringLiteral("%1: the portrait grid is out of range").arg(label));
        if (!po.value(QStringLiteral("tiles")).isObject())
            return fail(QStringLiteral("%1: portrait tiles must be an object").arg(label));
        const QJsonObject pt = po.value(QStringLiteral("tiles")).toObject();
        for (auto it = pt.begin(); it != pt.end(); ++it) {
            const QJsonObject r = it.value().toObject();
            for (const char* k : { "x", "y", "w", "h" })
                if (!isInt(r.value(QLatin1String(k))))
                    return fail(QStringLiteral("%1: portrait place of %2 has no whole-number %3").arg(label, it.key(), QLatin1String(k)));
            const int x = r.value(QStringLiteral("x")).toInt(), y = r.value(QStringLiteral("y")).toInt();
            const int w = r.value(QStringLiteral("w")).toInt(), h = r.value(QStringLiteral("h")).toInt();
            if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > pc || y + h > pr)
                return fail(QStringLiteral("%1: portrait place of %2 does not fit").arg(label, it.key()));
        }
    }

    // Profiles: structure only. Page ids that no longer exist are dropped by
    // normalise(), so deleting a page never makes the document invalid.
    if (doc.contains(QStringLiteral("profiles"))) {
        if (!doc.value(QStringLiteral("profiles")).isArray())
            return fail(QStringLiteral("profiles must be a list"));
        const QJsonArray profs = doc.value(QStringLiteral("profiles")).toArray();
        if (profs.size() > kMaxProfiles)
            return fail(QStringLiteral("at most %1 profiles").arg(kMaxProfiles));
        static const QRegularExpression pid(QStringLiteral("^[a-z0-9-]{1,32}$"));
        QSet<QString> profIds;
        for (int i = 0; i < profs.size(); ++i) {
            const QJsonObject pr = profs.at(i).toObject();
            const QString id = pr.value(QStringLiteral("id")).toString();
            const QString name = pr.value(QStringLiteral("name")).toString().trimmed();
            if (!pid.match(id).hasMatch())
                return fail(QStringLiteral("profile %1: id must be 1 to 32 of a-z, 0-9 and -").arg(i + 1));
            if (profIds.contains(id))
                return fail(QStringLiteral("profile id \"%1\" is used twice").arg(id));
            profIds.insert(id);
            if (name.isEmpty() || name.size() > 32)
                return fail(QStringLiteral("profile %1 needs a name of 1 to 32 characters").arg(i + 1));
            if (pr.contains(QStringLiteral("pages")) && !pr.value(QStringLiteral("pages")).isArray())
                return fail(QStringLiteral("profile \"%1\": pages must be a list").arg(name));
            if (pr.value(QStringLiteral("pages")).toArray().size() > kMaxPages)
                return fail(QStringLiteral("profile \"%1\" has too many pages").arg(name));
        }
    }
    return true;
}

QStringList runningPages(const QJsonObject& doc)
{
    QStringList all;
    for (const QJsonValue& v : doc.value(QStringLiteral("pages")).toArray())
        all << v.toObject().value(QStringLiteral("id")).toString();
    const QString running = doc.value(QStringLiteral("profile")).toString();
    for (const QJsonValue& v : doc.value(QStringLiteral("profiles")).toArray()) {
        const QJsonObject pr = v.toObject();
        if (pr.value(QStringLiteral("id")).toString() != running || !pr.value(QStringLiteral("enabled")).toBool(true))
            continue;
        QStringList out;
        for (const QJsonValue& pv : pr.value(QStringLiteral("pages")).toArray())
            if (all.contains(pv.toString()) && !out.contains(pv.toString()))
                out << pv.toString();
        if (!out.isEmpty())
            return out;
    }
    return all;
}

QJsonObject normalise(const QJsonObject& doc)
{
    QJsonObject out = doc;
    QJsonArray pagesOut;
    QString firstId;
    QSet<QString> ids;
    for (const QJsonValue& pv : doc.value(QStringLiteral("pages")).toArray()) {
        QJsonObject p = pv.toObject();
        if (!p.contains(QStringLiteral("skin")) || p.value(QStringLiteral("skin")).toString().isEmpty())
            p.insert(QStringLiteral("skin"), QStringLiteral("night"));
        if (p.value(QStringLiteral("orientation")).toString() != QLatin1String("portrait"))
            p.insert(QStringLiteral("orientation"), QStringLiteral("landscape"));
        if (!p.contains(QStringLiteral("inputLock")))
            p.insert(QStringLiteral("inputLock"), QJsonValue::Null);
        if (p.value(QStringLiteral("layout")).toString() != QLatin1String("canvas"))
            p.insert(QStringLiteral("layout"), QStringLiteral("grid"));
        const bool canvas = p.value(QStringLiteral("layout")).toString() == QLatin1String("canvas");
        QJsonArray tilesOut;
        for (const QJsonValue& tv : p.value(QStringLiteral("tiles")).toArray()) {
            QJsonObject t = tv.toObject();
            t.insert(QStringLiteral("slot"), slotFor(t.value(QStringLiteral("w")).toInt(),
                                                     t.value(QStringLiteral("h")).toInt(), canvas));
            if (!t.value(QStringLiteral("props")).isObject())
                t.insert(QStringLiteral("props"), QJsonObject{});
            tilesOut.append(t);
        }
        p.insert(QStringLiteral("tiles"), tilesOut);
        const QString id = p.value(QStringLiteral("id")).toString();
        if (firstId.isEmpty()) firstId = id;
        ids.insert(id);
        pagesOut.append(p);
    }
    out.insert(QStringLiteral("pages"), pagesOut);
    out.insert(QStringLiteral("version"), 1);
    if (!ids.contains(out.value(QStringLiteral("active")).toString()))
        out.insert(QStringLiteral("active"), firstId);
    if (!out.value(QStringLiteral("defaults")).isObject())
        out.insert(QStringLiteral("defaults"), QJsonObject{});
    if (out.contains(QStringLiteral("profiles"))) {
        QJsonArray profsOut;
        QString firstEnabled;
        bool runningOk = false;
        const QString running = out.value(QStringLiteral("profile")).toString();
        for (const QJsonValue& v : out.value(QStringLiteral("profiles")).toArray()) {
            QJsonObject pr = v.toObject();
            QJsonArray keep;
            QSet<QString> seen;
            for (const QJsonValue& pv : pr.value(QStringLiteral("pages")).toArray()) {
                const QString id = pv.toString();
                if (ids.contains(id) && !seen.contains(id)) { keep.append(id); seen.insert(id); }
            }
            pr.insert(QStringLiteral("pages"), keep);
            pr.insert(QStringLiteral("name"), pr.value(QStringLiteral("name")).toString().trimmed());
            if (!pr.value(QStringLiteral("enabled")).isBool())
                pr.insert(QStringLiteral("enabled"), true);
            const bool on = pr.value(QStringLiteral("enabled")).toBool();
            const QString id = pr.value(QStringLiteral("id")).toString();
            if (on && firstEnabled.isEmpty()) firstEnabled = id;
            if (on && id == running) runningOk = true;
            profsOut.append(pr);
        }
        out.insert(QStringLiteral("profiles"), profsOut);
        if (!runningOk) {
            if (firstEnabled.isEmpty()) out.remove(QStringLiteral("profile"));
            else out.insert(QStringLiteral("profile"), firstEnabled);
        }
    }
    return out;
}

QJsonObject fromPanelPrefs(const QJsonObject& prefs)
{
    // The old panel had two fixed layouts and hid tiles by label. They become
    // two ordinary pages on the 16 x 6 grid; a hidden tile is simply absent.
    const QJsonObject hidden = prefs.value(QStringLiteral("tiles")).toObject();
    auto shown = [&hidden](const char* label) {
        return hidden.value(QLatin1String(label)).toBool(true);
    };
    QString skin = prefs.value(QStringLiteral("theme")).toString();
    if (skin.isEmpty()) skin = QStringLiteral("night");

    QJsonArray sys;
    if (shown("Clock")) sys.append(tile("clock", "clock", 0, 0, 4, 4));
    if (shown("CPU")) sys.append(tile("cpu", "cpu", 4, 0, 4, 2));
    if (shown("GPU")) sys.append(tile("gpu", "gpu", 8, 0, 4, 2));
    if (shown("Notifications")) sys.append(tile("notifications", "notifications", 12, 0, 4, 6));
    if (shown("Memory")) sys.append(tile("memory", "memory", 4, 2, 3, 2));
    if (shown("Disk I/O")) sys.append(tile("disk", "disk-io", 7, 2, 2, 2));
    if (shown("Network")) sys.append(tile("network", "network", 9, 2, 3, 2));
    if (shown("Now playing")) sys.append(tile("nowplaying", "now-playing", 0, 4, 7, 2));
    if (shown("Power")) sys.append(tile("power", "power", 7, 4, 5, 2));

    QJsonArray media;
    if (shown("Clock")) media.append(tile("clock", "clock", 0, 0, 4, 4));
    if (shown("Now playing")) media.append(tile("nowplaying", "now-playing", 4, 0, 8, 4));
    if (shown("Notifications")) media.append(tile("notifications", "notifications", 12, 0, 4, 6));
    if (shown("Memory")) media.append(tile("memory", "memory", 0, 4, 4, 2));
    if (shown("Network")) media.append(tile("network", "network", 4, 4, 4, 2));
    if (shown("Power")) media.append(tile("power", "power", 8, 4, 4, 2));

    QJsonObject doc{
        { QStringLiteral("version"), 1 },
        { QStringLiteral("active"), prefs.value(QStringLiteral("page")).toString() == QLatin1String("media")
                                        ? QStringLiteral("media") : QStringLiteral("system") },
        { QStringLiteral("defaults"), QJsonObject{} },
        { QStringLiteral("pages"), QJsonArray{ page("system", "System", skin, sys),
                                               page("media", "Media", skin, media) } },
    };
    return normalise(doc);
}

} // namespace xen::pages
