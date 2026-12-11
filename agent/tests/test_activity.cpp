// SPDX-License-Identifier: GPL-3.0-or-later
// The Time Tracker's ledger: counting, idle take-back, lock, days, storage.
#include "check.h"
#include "core/ActivityTracker.h"

#include <QJsonArray>

using xen::ActivityLedger;

static qint64 secs(const ActivityLedger& l, const QString& day, const QString& key)
{
    const auto d = l.days().value(day);
    return d.value(key).seconds;
}

int main()
{
    const QString d1 = QStringLiteral("2026-12-10"), d2 = QStringLiteral("2026-12-11");
    ActivityLedger l;
    l.setIdleLimit(300);

    // Active work in two apps is counted.
    for (int i = 0; i < 12; ++i)
        l.tick(d2, "code", "VS Code", "Code", 5, 1, false);
    for (int i = 0; i < 6; ++i)
        l.tick(d2, "firefox", "Firefox", "firefox", 5, 2, false);
    CHECK(secs(l, d2, "code") == 60);
    CHECK(secs(l, d2, "firefox") == 30);
    CHECK(l.days().value(d2).value("code").name == "VS Code");

    // Nothing in focus: nothing counted.
    CHECK(!l.tick(d2, "", "", "", 5, 1, false));

    // Walk away: time keeps being credited until the idle limit, then the
    // whole stretch since the last input is taken back.
    l.tick(d2, "code", "VS Code", "Code", 5, 3, false);     // input in this step
    const qint64 before = secs(l, d2, "code");
    qint64 idle = 5;
    while (idle < 300) {
        l.tick(d2, "code", "VS Code", "Code", 5, idle, false);
        idle += 5;
    }
    CHECK(secs(l, d2, "code") > before);
    l.tick(d2, "code", "VS Code", "Code", 5, 300, false);
    CHECK(l.idle());
    // Only the work up to the last input stays (within one step).
    CHECK(secs(l, d2, "code") <= before + 5);
    CHECK(secs(l, d2, "code") >= before - 5);
    // While idle nothing more is counted.
    const qint64 parked = secs(l, d2, "code");
    l.tick(d2, "code", "VS Code", "Code", 5, 400, false);
    CHECK(secs(l, d2, "code") == parked);
    // Back: counting resumes.
    l.tick(d2, "code", "VS Code", "Code", 5, 1, false);
    CHECK(!l.idle());
    CHECK(secs(l, d2, "code") == parked + 5);

    // Screen locked: nothing counted.
    const qint64 ff = secs(l, d2, "firefox");
    l.tick(d2, "firefox", "Firefox", "firefox", 5, 0, true);
    CHECK(secs(l, d2, "firefox") == ff);

    // Days: oldest first, empty days present, apps sorted by time.
    l.tick(d1, "steam", "Steam", "steam", 5, 1, false);
    const QJsonArray days = l.daysJson(d2, 7);
    CHECK(days.size() == 7);
    CHECK(days.at(6).toObject().value("date").toString() == d2);
    CHECK(days.at(5).toObject().value("date").toString() == d1);
    CHECK(days.at(0).toObject().value("total").toDouble() == 0);
    const QJsonArray today = days.at(6).toObject().value("apps").toArray();
    CHECK(today.size() == 2);
    CHECK(today.at(0).toObject().value("key").toString() == "code");
    CHECK(days.at(6).toObject().value("total").toDouble() == double(secs(l, d2, "code") + secs(l, d2, "firefox")));

    // Round trip through the stored form, and pruning.
    ActivityLedger r;
    r.fromJson(l.toJson());
    CHECK(secs(r, d2, "code") == secs(l, d2, "code"));
    CHECK(secs(r, d1, "steam") == 5);
    CHECK(r.idleLimit() == 300);
    r.prune(QStringLiteral("2027-03-01"), 60);
    CHECK(r.days().isEmpty());

    // Junk in the file is ignored.
    ActivityLedger j;
    j.fromJson(QJsonObject{ { "days", QJsonObject{ { "not-a-date", QJsonObject{} },
                                                    { d2, QJsonObject{ { "x", QJsonObject{ { "s", -5 } } } } } } },
                            { "idleLimitSec", 5 } });
    CHECK(j.days().isEmpty());
    CHECK(j.idleLimit() == 60);

    return xen::test::report("activity");
}
