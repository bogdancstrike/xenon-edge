// edgeline: `edgeline touch doctor` and `edgeline touch record`.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "cli/TouchTools.h"

#include "core/TouchReplay.h"
#include "input/EvdevTouch.h"
#include "input/MtDecoder.h"
#include "ipc/RpcClient.h"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>

#include <libevdev/libevdev.h>

#include <algorithm>
#include <cerrno>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fcntl.h>
#include <poll.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace xen::cli {

namespace {

const char* const kRulePaths[] = {
    "/usr/lib/udev/rules.d/61-edgeline-touch.rules",
    "/lib/udev/rules.d/61-edgeline-touch.rules",
    "/etc/udev/rules.d/61-edgeline-touch.rules",
};

// Is the Edge's touch controller (27c0:0859) on the USB bus at all?
bool controllerOnUsb()
{
    const QDir dir(QStringLiteral("/sys/bus/usb/devices"));
    for (const QString& e : dir.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        QFile v(dir.filePath(e + QStringLiteral("/idVendor")));
        QFile p(dir.filePath(e + QStringLiteral("/idProduct")));
        if (!v.open(QIODevice::ReadOnly) || !p.open(QIODevice::ReadOnly))
            continue;
        if (v.readAll().trimmed() == "27c0" && p.readAll().trimmed() == "0859")
            return true;
    }
    return false;
}

struct Check {
    QString name;
    int level = 0;   // 0 ok, 1 warning, 2 problem, 3 not checked
    QString detail;
    QString fix;
};

const char* mark(int level)
{
    switch (level) {
    case 0: return "\xE2\x9C\x93";   // check mark
    case 1: return "!";
    case 2: return "\xE2\x9C\x97";   // cross
    default: return "-";
    }
}

int64_t monoUs(const input_event& ev)
{
    return int64_t(ev.input_event_sec) * 1000000 + ev.input_event_usec;
}

} // namespace

int touchDoctor(int argc, char** argv)
{
    QCoreApplication app(argc, argv);
    bool json = false;
    for (int i = 3; i < argc; ++i)
        json = json || std::strcmp(argv[i], "--json") == 0;

    QList<Check> checks;
    QJsonObject report;

    // 1. the controller on USB (a test panel stands in when one is forced)
    const bool onUsb = controllerOnUsb() || !qEnvironmentVariableIsEmpty("EDGELINE_TOUCH_DEVICE");
    checks << Check{ QStringLiteral("Touch controller"), onUsb ? 0 : 2,
                     onUsb ? QStringLiteral("27c0:0859 is on the USB bus") : QStringLiteral("27c0:0859 is not on the USB bus"),
                     onUsb ? QString() : QStringLiteral("check the Edge's USB cable: the touch controller has its own USB link") };
    report[QStringLiteral("controller")] = onUsb;

    // 2. the event node and permission to read it
    QString why;
    const QString node = EvdevTouch::findDevice(&why);
    report[QStringLiteral("node")] = node;
    if (node.isEmpty()) {
        checks << Check{ QStringLiteral("Event node"), onUsb ? 2 : 3,
                         why.isEmpty() ? QStringLiteral("no multitouch node found") : why,
                         onUsb ? QStringLiteral("reinstall the package (it installs the udev rule), then replug the Edge") : QString() };
    } else {
        struct stat st {};
        const QByteArray n = node.toLocal8Bit();
        const bool readable = ::access(n.constData(), R_OK) == 0;
        ::stat(n.constData(), &st);
        checks << Check{ QStringLiteral("Event node"), 0, node, {} };
        checks << Check{ QStringLiteral("Permission"), readable ? 0 : 2,
                         readable ? QStringLiteral("you may read it (mode %1 plus the seat user's ACL)").arg(st.st_mode & 0777, 3, 8, QLatin1Char('0'))
                                  : QStringLiteral("you may not read it"),
                         readable ? QString() : QStringLiteral("sudo udevadm trigger --subsystem-match=input, or log out and back in") };
        report[QStringLiteral("readable")] = readable;
    }

    // 3. the udev rule
    QString rule;
    for (const char* p : kRulePaths)
        if (QFileInfo::exists(QString::fromLatin1(p))) { rule = QString::fromLatin1(p); break; }
    checks << Check{ QStringLiteral("udev rule"), rule.isEmpty() ? 2 : 0,
                     rule.isEmpty() ? QStringLiteral("61-edgeline-touch.rules is not installed") : rule,
                     rule.isEmpty() ? QStringLiteral("reinstall the package (./install.sh)") : QString() };
    report[QStringLiteral("udevRule")] = rule;

    // 4. the agent's view: owner, grab, mapping, calibration, last frame
    const auto rep = RpcClient::call(QStringLiteral("touch.state"));
    if (!rep.ok) {
        checks << Check{ QStringLiteral("Agent"), 2, rep.error, QStringLiteral("open Xenon-Edge (it starts the agent), or run: edgeline-agent &") };
    } else {
        const QJsonObject s = rep.result;
        const QJsonObject ev = s.value(QStringLiteral("evdev")).toObject();
        report[QStringLiteral("agent")] = s;
        const bool available = ev.value(QStringLiteral("available")).toBool();
        checks << Check{ QStringLiteral("Agent reads the panel"), available ? 0 : (onUsb ? 2 : 3),
                         available ? QStringLiteral("%1 (%2)").arg(ev.value(QStringLiteral("node")).toString(), ev.value(QStringLiteral("name")).toString())
                                   : ev.value(QStringLiteral("error")).toString(),
                         available || !onUsb ? QString() : QStringLiteral("quit and reopen Xenon-Edge (it restarts the agent)") };
        const QString mode = s.value(QStringLiteral("displayMode")).toString();
        const bool grabbed = ev.value(QStringLiteral("grabbed")).toBool();
        // The agent calls dashboard mode "theme".
        const bool expectGrab = mode == QLatin1String("theme");
        QString own = grabbed ? QStringLiteral("Xenon-Edge holds the panel (dashboard mode): touches go to widgets")
                              : QStringLiteral("GNOME has the panel (desktop mode): touches act on windows");
        if (ev.value(QStringLiteral("ungrabPending")).toBool())
            own += QStringLiteral(", handing back when the last finger lifts");
        checks << Check{ QStringLiteral("Owner"), !available ? 3 : (grabbed == expectGrab ? 0 : 1), own,
                         !available || grabbed == expectGrab ? QString()
                             : QStringLiteral("the grab does not match the display mode; run: edgeline mode %1")
                                   .arg(expectGrab ? QStringLiteral("dashboard") : QStringLiteral("desktop")) };
        const QString mapping = s.value(QStringLiteral("gnomeMapping")).toString();
        checks << Check{ QStringLiteral("GNOME mapping"), mapping.isEmpty() ? (available ? 1 : 3) : 0,
                         mapping.isEmpty() ? QStringLiteral("not set: in desktop mode a touch may land on another screen") : mapping,
                         mapping.isEmpty() && available ? QStringLiteral("restart the agent with the Edge connected; it writes the mapping") : QString() };
        const QJsonArray m = s.value(QStringLiteral("matrix")).toArray();
        const bool identity = m.size() == 9 && m[0].toDouble() == 1 && m[4].toDouble() == 1 && m[1].toDouble() == 0
                              && m[2].toDouble() == 0 && m[3].toDouble() == 0 && m[5].toDouble() == 0;
        QStringList mv;
        for (const auto& v : m)
            mv << QString::number(v.toDouble(), 'g', 4);
        checks << Check{ QStringLiteral("Calibration"), 0,
                         identity ? QStringLiteral("none (identity)") : QStringLiteral("matrix %1").arg(mv.join(QLatin1Char(' '))), {} };
        const QJsonObject last = ev.value(QStringLiteral("lastContact")).toObject();
        const int frames = ev.value(QStringLiteral("frames")).toInt();
        checks << Check{ QStringLiteral("Last frame"), frames > 0 ? 0 : 3,
                         frames > 0 ? QStringLiteral("%1 frames so far; last contact #%4 at %2, %3")
                                          .arg(frames)
                                          .arg(last.value(QStringLiteral("nx")).toDouble(), 0, 'f', 3)
                                          .arg(last.value(QStringLiteral("ny")).toDouble(), 0, 'f', 3)
                                          .arg(last.value(QStringLiteral("id")).toInt())
                                    : QStringLiteral("no touch seen since the agent started"),
                     {} };
        report[QStringLiteral("contacts")] = ev.value(QStringLiteral("contacts")).toInt();
    }

    int worst = 0;
    QJsonArray out;
    const QStringList names{ QStringLiteral("ok"), QStringLiteral("warning"), QStringLiteral("problem"), QStringLiteral("skipped") };
    for (const Check& c : checks) {
        if (c.level == 2) worst = 2;
        else if (c.level == 1 && worst < 1) worst = 1;
        out.append(QJsonObject{ { QStringLiteral("check"), c.name }, { QStringLiteral("status"), names[c.level] },
                                { QStringLiteral("detail"), c.detail }, { QStringLiteral("fix"), c.fix } });
    }
    report[QStringLiteral("checks")] = out;
    report[QStringLiteral("verdict")] = worst == 0 ? QStringLiteral("ok") : worst == 1 ? QStringLiteral("warnings") : QStringLiteral("problems");

    if (json) {
        std::printf("%s", QJsonDocument(report).toJson(QJsonDocument::Indented).constData());
        return worst == 2 ? 1 : 0;
    }
    std::printf("XENEON EDGE TOUCH DOCTOR\n\n");
    for (const Check& c : checks) {
        std::printf("  %s %-22s %s\n", mark(c.level), c.name.toUtf8().constData(), c.detail.toUtf8().constData());
        if (!c.fix.isEmpty())
            std::printf("    %-22s fix: %s\n", "", c.fix.toUtf8().constData());
    }
    std::printf("\n%s\n", worst == 0   ? "Touch looks healthy."
                          : worst == 1 ? "Touch works, with the warnings above."
                                       : "Touch has a problem: see the fix lines above.");
    return worst == 2 ? 1 : 0;
}

int touchRecord(int argc, char** argv)
{
    QCoreApplication app(argc, argv);
    QString file;
    double seconds = 10;
    for (int i = 3; i < argc; ++i) {
        if (std::strcmp(argv[i], "--seconds") == 0 && i + 1 < argc)
            seconds = std::atof(argv[++i]);
        else if (file.isEmpty() && argv[i][0] != '-')
            file = QString::fromLocal8Bit(argv[i]);
    }
    if (file.isEmpty() || seconds <= 0 || seconds > 3600) {
        std::fprintf(stderr, "usage: edgeline touch record <file> [--seconds N]   (N up to 3600, default 10)\n");
        return 64;
    }

    // In dashboard mode the agent holds an exclusive grab and we would read
    // nothing: say so instead of writing an empty recording.
    const auto st = RpcClient::call(QStringLiteral("touch.state"));
    if (st.ok && st.result.value(QStringLiteral("evdev")).toObject().value(QStringLiteral("grabbed")).toBool()) {
        std::fprintf(stderr, "The dashboard holds the panel (exclusive grab), so a recording would be empty.\n"
                             "Switch to desktop mode first:  edgeline mode desktop\n");
        return 2;
    }

    QString why;
    const QString node = EvdevTouch::findDevice(&why);
    if (node.isEmpty()) {
        std::fprintf(stderr, "No touch panel: %s\n", why.isEmpty() ? "not found" : why.toUtf8().constData());
        return 1;
    }
    const int fd = ::open(node.toLocal8Bit().constData(), O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) {
        std::fprintf(stderr, "Cannot open %s: %s\n", node.toUtf8().constData(), std::strerror(errno));
        return 1;
    }
    libevdev* dev = nullptr;
    if (libevdev_new_from_fd(fd, &dev) < 0) {
        std::fprintf(stderr, "%s is not an evdev device\n", node.toUtf8().constData());
        ::close(fd);
        return 1;
    }
    int clk = CLOCK_MONOTONIC;
    ::ioctl(fd, EVIOCSCLOCKID, &clk);

    const input_absinfo* ax = libevdev_get_abs_info(dev, ABS_MT_POSITION_X);
    const input_absinfo* ay = libevdev_get_abs_info(dev, ABS_MT_POSITION_Y);
    if (!ax || !ay) {
        std::fprintf(stderr, "%s has no multitouch axes\n", node.toUtf8().constData());
        libevdev_free(dev);
        ::close(fd);
        return 1;
    }
    replay::Recording rec;
    rec.device.name = QString::fromUtf8(libevdev_get_name(dev));
    rec.device.xMin = ax->minimum;
    rec.device.xMax = ax->maximum;
    rec.device.yMin = ay->minimum;
    rec.device.yMax = ay->maximum;
    rec.device.slotCount = std::max(1, std::min(libevdev_get_num_slots(dev), input::MtDecoder::kMaxSlots));
    input::MtDecoder dec({ ax->minimum, ax->maximum }, { ay->minimum, ay->maximum }, rec.device.slotCount);

    QFile out(file);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        std::fprintf(stderr, "Cannot write %s: %s\n", file.toUtf8().constData(), out.errorString().toUtf8().constData());
        libevdev_free(dev);
        ::close(fd);
        return 1;
    }
    out.write(replay::headerLine(rec.device) + '\n');

    std::fprintf(stderr, "Recording %s (%s) for %g s to %s. Touch the panel now.\n", node.toUtf8().constData(),
                 rec.device.name.toUtf8().constData(), seconds, file.toUtf8().constData());
    const auto until = std::chrono::steady_clock::now() + std::chrono::milliseconds(int64_t(seconds * 1000));
    int64_t t0 = -1;
    int64_t lastUs = 0;
    int contacts = 0;
    auto emitEvents = [&](const std::vector<input::ContactEvent>& evs) {
        for (const auto& e : evs) {
            if (t0 < 0)
                t0 = e.tUs;
            replay::Frame f;
            f.tUs = e.tUs - t0;
            f.slot = e.slot;
            f.id = e.id;
            f.x = rec.device.xMin + int(std::lround(e.nx * (rec.device.xMax - rec.device.xMin)));
            f.y = rec.device.yMin + int(std::lround(e.ny * (rec.device.yMax - rec.device.yMin)));
            f.phase = e.phase == input::Phase::Begin ? replay::Phase::Begin
                    : e.phase == input::Phase::End   ? replay::Phase::End
                                                     : replay::Phase::Update;
            if (f.phase == replay::Phase::Begin)
                ++contacts;
            lastUs = e.tUs;
            rec.frames.append(f);
            out.write(replay::frameLine(f) + '\n');
        }
    };
    bool gone = false;
    while (!gone && std::chrono::steady_clock::now() < until) {
        const auto left = std::chrono::duration_cast<std::chrono::milliseconds>(until - std::chrono::steady_clock::now()).count();
        pollfd p{ fd, POLLIN, 0 };
        const int r = ::poll(&p, 1, int(std::clamp<int64_t>(left, 1, 200)));
        if (r < 0 && errno != EINTR)
            break;
        if (r <= 0)
            continue;
        if (p.revents & (POLLERR | POLLHUP)) {
            std::fprintf(stderr, "The panel went away.\n");
            break;
        }
        input_event ev{};
        int rc = 0;
        while ((rc = libevdev_next_event(dev, LIBEVDEV_READ_FLAG_NORMAL, &ev)) >= 0) {
            if (rc == LIBEVDEV_READ_STATUS_SYNC) {
                // SYN_DROPPED: drain the resync and carry on from the device's state.
                while (libevdev_next_event(dev, LIBEVDEV_READ_FLAG_SYNC, &ev) == LIBEVDEV_READ_STATUS_SYNC) {}
                continue;
            }
            emitEvents(dec.feed(ev.type, ev.code, ev.value, monoUs(ev)));
        }
        gone = rc != -EAGAIN;
    }
    // Fingers still down at the end are closed so the file replays cleanly.
    if (dec.activeCount() > 0)
        emitEvents(dec.cancelAll(lastUs));
    out.close();
    libevdev_free(dev);
    ::close(fd);

    const QStringList gestures = replay::replayGestures(rec);
    std::printf("Recorded %lld frames, %d contacts to %s\n", static_cast<long long>(rec.frames.size()), contacts,
                file.toUtf8().constData());
    std::printf("Gestures recognised on replay: %s\n",
                gestures.isEmpty() ? "none" : gestures.join(QStringLiteral(", ")).toUtf8().constData());
    return 0;
}

int touchReplay(int argc, char** argv)
{
    QCoreApplication app(argc, argv);
    if (argc < 4) {
        std::fprintf(stderr, "usage: edgeline touch replay <file>\n");
        return 64;
    }
    QFile in(QString::fromLocal8Bit(argv[3]));
    if (!in.open(QIODevice::ReadOnly)) {
        std::fprintf(stderr, "Cannot read %s: %s\n", argv[3], in.errorString().toUtf8().constData());
        return 1;
    }
    replay::Recording rec;
    QString err;
    if (!replay::parse(in.readAll(), rec, &err)) {
        std::fprintf(stderr, "%s: %s\n", argv[3], err.toUtf8().constData());
        return 1;
    }
    const QStringList gestures = replay::replayGestures(rec);
    std::printf("%s: %lld frames from \"%s\"\n", argv[3], static_cast<long long>(rec.frames.size()), rec.device.name.toUtf8().constData());
    std::printf("Gestures: %s\n", gestures.isEmpty() ? "none" : gestures.join(QStringLiteral(", ")).toUtf8().constData());
    return 0;
}

} // namespace xen::cli
