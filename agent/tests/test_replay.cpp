// SPDX-License-Identifier: GPL-3.0-or-later
// touch-replay/v1 parsing and gesture replay with recorded timestamps (6.1, 6.3).
#include "check.h"
#include "core/TouchReplay.h"

#include <QFile>

using namespace xen::replay;

int main(int argc, char** argv)
{
    const QString dir = argc > 1 ? QString::fromLocal8Bit(argv[1]) : QStringLiteral("tests/fixtures/touch");

    QFile f(dir + QStringLiteral("/synthetic-basic.jsonl"));
    CHECK(f.open(QIODevice::ReadOnly));
    Recording rec;
    QString err;
    CHECK(parse(f.readAll(), rec, &err));
    CHECK(err.isEmpty());
    CHECK(rec.device.xMax == 4095);
    CHECK(rec.device.slotCount == 10);
    CHECK(!rec.frames.isEmpty());

    const QStringList g = replayGestures(rec);
    CHECK(g.size() == 4);
    CHECK(g.value(0) == QLatin1String("swipe-left"));
    CHECK(g.value(1) == QLatin1String("tap"));
    CHECK(g.value(2) == QLatin1String("long-press"));
    CHECK(g.value(3) == QLatin1String("two-finger-swipe-up"));

    // Round trip.
    Recording back;
    CHECK(parse(serialize(rec), back, &err));
    CHECK(back.frames.size() == rec.frames.size());
    CHECK(replayGestures(back) == g);

    // Errors name the line.
    Recording bad;
    CHECK(!parse("{\"format\":\"nope\"}\n", bad, &err));
    CHECK(err.startsWith(QLatin1String("line 1")));
    const QByteArray backwards =
        headerLine(rec.device) + "\n"
        + "{\"t_us\":100,\"slot\":0,\"id\":1,\"x\":1,\"y\":1,\"phase\":\"begin\"}\n"
        + "{\"t_us\":50,\"slot\":0,\"id\":1,\"x\":1,\"y\":1,\"phase\":\"end\"}\n";
    CHECK(!parse(backwards, bad, &err));
    CHECK(err.contains(QLatin1String("backwards")));
    CHECK(!parse("", bad, &err));

    return xen::test::report("replay");
}
