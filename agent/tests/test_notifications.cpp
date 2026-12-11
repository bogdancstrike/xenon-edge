// SPDX-License-Identifier: GPL-3.0-or-later
// The notification list behind the panel's Notifications widget and
// dev.edgeline.Ctl1: ids, the cap, dismiss, clear and the change counter.
#include "check.h"
#include "core/NotificationWatcher.h"

using xen::Notification;
using xen::NotificationWatcher;

int main()
{
    NotificationWatcher w;
    CHECK(!w.active());
    const quint64 r0 = w.revision();

    Notification a;
    a.app = QStringLiteral("Script");
    a.summary = QStringLiteral("Build finished");
    const quint32 id1 = w.post(a);
    CHECK(id1 > 0);
    CHECK(w.revision() > r0);
    CHECK(w.recent().size() == 1);
    CHECK(w.recent().first().source == QLatin1String("dbus"));
    CHECK(w.recent().first().when.isValid());

    // Newest first, ids never reused.
    a.summary = QStringLiteral("Second");
    const quint32 id2 = w.post(a);
    CHECK(id2 != id1);
    CHECK(w.recent().first().id == id2);

    // A desktop notification keeps its source.
    Notification d;
    d.app = QStringLiteral("Files");
    d.summary = QStringLiteral("Copied");
    w.record(d);
    CHECK(w.recent().first().source == QLatin1String("desktop"));

    // Dismiss one; an unknown id changes nothing.
    const quint64 r1 = w.revision();
    CHECK(w.dismiss(id1));
    CHECK(w.revision() > r1);
    const quint64 r2 = w.revision();
    CHECK(!w.dismiss(id1));
    CHECK(w.revision() == r2);
    CHECK(w.recent().size() == 2);

    // At most twenty are kept.
    for (int i = 0; i < 30; ++i)
        w.post(a);
    CHECK(w.recent().size() == 20);

    w.clear();
    CHECK(w.recent().isEmpty());
    const quint64 r3 = w.revision();
    w.clear();   // already empty: not a change
    CHECK(w.revision() == r3);
    return xen::test::report("notifications");
}
