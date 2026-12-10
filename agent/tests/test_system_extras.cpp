// edgeline: parsers behind the extra widgets.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/SystemExtras.h"
#include "check.h"

using namespace xen::extras;

int main()
{
    const QByteArray stat1 = "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0 0 0 0 0 0\ncpu1 50 0 50 400 0 0 0\nintr 1\n";
    const QByteArray stat2 = "cpu  300 0 100 1000 0 0 0 0 0 0\ncpu0 150 0 50 500 0 0 0 0 0 0\ncpu1 150 0 50 500 0 0 0\n";
    const auto a = parseCoreTimes(stat1), b = parseCoreTimes(stat2);
    CHECK(a.size() == 2 && b.size() == 2);
    const auto pct = corePercents(a, b);
    CHECK(pct.size() == 2 && qAbs(pct[0] - 50.0) < 0.01);
    CHECK(corePercents({}, b)[0] == -1);

    const LoadAvg l = parseLoadAvg("0.52 0.61 0.70 3/1234 98765\n");
    CHECK(l.one == 0.52 && l.fifteen == 0.70 && l.running == 3 && l.total == 1234);

    const Swap s = parseSwap("MemTotal: 100 kB\nSwapTotal:      2097152 kB\nSwapFree:       1048576 kB\n");
    CHECK(qAbs(s.totalGiB - 2.0) < 1e-9 && qAbs(s.usedGiB - 1.0) < 1e-9);

    const auto m = parseMounts(
        "/dev/nvme0n1p2 / ext4 rw 0 0\nproc /proc proc rw 0 0\n/dev/loop3 /snap/core/1 squashfs ro 0 0\n"
        "/dev/nvme0n1p2 /var/lib/docker ext4 rw 0 0\n/dev/sda1 /mnt/My\\040Disk ntfs3 rw 0 0\n"
        "/dev/nvme0n1p1 /boot/efi vfat rw 0 0\ntmpfs /run tmpfs rw 0 0\n");
    CHECK(m.size() == 2);
    CHECK(m[0].mount == "/" && m[1].mount == "/mnt/My Disk");

    ProcSample p;
    const QByteArray line = "1234 (Web Content (x)) S 1 2 3 4 5 6 7 8 9 10 200 50 0 0 20 0 30 0 1000 2000 256 0\n";
    CHECK(parseProcStat(line, &p));
    CHECK(p.pid == 1234 && p.name == "Web Content (x)" && p.ticks == 250);
    CHECK(p.rssMiB > 0);
    CHECK(!parseProcStat("garbage", &p));

    return xen::test::report("system-extras");
}
