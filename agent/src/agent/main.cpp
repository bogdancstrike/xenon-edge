// edgeline-agent: the headless process that owns the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// There is no window here. The agent talks DDC, xinput, XI2 and hidraw, and
// exposes all of it on a UNIX socket. The Electron UI is one client; the CLI
// is another; a shell with socat is a third, which is how this gets debugged.
#include "agent/DBusService.h"
#include "core/ActivityTracker.h"
#include "integrations/SystemHub.h"
#include "agent/Api.h"
#include "core/AppSettings.h"
#include "core/UnixSignals.h"
#include "ipc/RpcServer.h"

#include <QCoreApplication>
#include <QDBusConnection>
#include <QDir>
#include <QLockFile>
#include <QTimer>

#include <cstdio>
#include <cstring>
#include <vector>

#include <dirent.h>
#include <unistd.h>

namespace {

void printUsage(std::FILE* out, const char* argv0)
{
    std::fprintf(out,
        "usage: %s [--socket PATH] [--version] [--help]\n"
        "\n"
        "Runs headless and owns the Corsair Xeneon Edge: DDC picture control,\n"
        "xinput touch modes, raw touch, telemetry and HID.\n"
        "\n"
        "  --socket PATH   listen here instead of $XDG_RUNTIME_DIR/edgeline.sock\n"
        "  --version       print the version and exit\n"
        "  --help          print this message and exit\n",
        argv0);
}

// Handled before QCoreApplication so they work with no session at all.
int handleEarlyArgs(int argc, char** argv, QString& socketPath)
{
    for (int i = 1; i < argc; ++i) {
        const char* a = argv[i];
        if (std::strcmp(a, "--version") == 0 || std::strcmp(a, "-V") == 0) {
            std::printf("edgeline-agent %s\n", EDGELINE_VERSION);
            return 0;
        }
        if (std::strcmp(a, "--help") == 0 || std::strcmp(a, "-h") == 0) {
            printUsage(stdout, argv[0]);
            return 0;
        }
        if (std::strcmp(a, "--socket") == 0) {
            if (i + 1 >= argc) {
                std::fprintf(stderr, "%s: --socket needs a path\n", argv[0]);
                return 2;
            }
            socketPath = QString::fromLocal8Bit(argv[++i]);
            continue;
        }
        std::fprintf(stderr, "%s: unknown option '%s'\n\n", argv[0], a);
        printUsage(stderr, argv[0]);
        return 2;
    }
    return -1;
}

} // namespace

// The UI spawns the agent, and whatever descriptors the parent forgot to mark
// close-on-exec arrive here: Electron's --remote-debugging-port listener did,
// so the agent kept port 9333 open after the UI that owned it had quit. The
// agent opens everything it needs itself, so drop all inherited descriptors
// above stderr before anything else runs.
static void closeInheritedFds()
{
    std::vector<int> fds;
    if (DIR* d = ::opendir("/proc/self/fd")) {
        const int self = ::dirfd(d);
        while (const dirent* e = ::readdir(d)) {
            char* end = nullptr;
            const long fd = std::strtol(e->d_name, &end, 10);
            if (end != e->d_name && *end == '\0' && fd > 2 && fd != self)
                fds.push_back(int(fd));
        }
        ::closedir(d);
    }
    for (int fd : fds)
        ::close(fd);
}

// Electron rewrites its own XDG_CURRENT_DESKTOP to "Unity" (for its tray) and
// keeps the real one in ORIGINAL_XDG_CURRENT_DESKTOP. Started by the UI, the
// agent would inherit "Unity" and turn its GNOME integrations off.
static void restoreDesktopName()
{
    const QByteArray orig = qgetenv("ORIGINAL_XDG_CURRENT_DESKTOP");
    if (!orig.isEmpty() && qgetenv("XDG_CURRENT_DESKTOP") == "Unity")
        qputenv("XDG_CURRENT_DESKTOP", orig);
}

int main(int argc, char** argv)
{
    closeInheritedFds();
    restoreDesktopName();
    QString socketPath;
    const int early = handleEarlyArgs(argc, argv, socketPath);
    if (early >= 0)
        return early;

    QCoreApplication app(argc, argv);
    xen::settings::init();

    // One agent per runtime dir. RpcServer::listen() probes the socket before
    // taking it, but that leaves a window: two agents started together both
    // find no socket, both bind, and the second takes the path over from the
    // first, which carries on polling the panel over DDC as an orphan. The
    // interface did exactly that when a refused connection made it spawn twice.
    // A lock file closes the window. QLockFile recognises a lock whose owner has
    // died, so a SIGKILLed agent cannot block the next one; the stale time is
    // zero so a long-running agent's lock never ages out.
    const QString runtimeDir = qEnvironmentVariableIsEmpty("XDG_RUNTIME_DIR")
        ? QDir::tempPath() : qEnvironmentVariable("XDG_RUNTIME_DIR");
    QLockFile lock((socketPath.isEmpty() ? runtimeDir + QStringLiteral("/edgeline.sock") : socketPath)
                   + QStringLiteral(".lock"));
    lock.setStaleLockTime(0);
    if (!lock.tryLock(0)) {
        std::fprintf(stderr, "edgeline-agent: another agent is already running for this session\n");
        return 1;
    }

    xen::RpcServer rpc;
    if (!rpc.listen(socketPath)) {
        std::fprintf(stderr, "edgeline-agent: %s\n", rpc.lastError().toUtf8().constData());
        return 1;
    }

    xen::Api api(&rpc);
    api.start();

    // The same API on the session bus as dev.edgeline.Ctl, for scripts,
    // shortcuts and other apps (gdbus call --session --dest dev.edgeline.Ctl ...).
    // Linux desktop integrations (NetworkManager, UPower, BlueZ, systemd,
    // UDisks2, logind, PipeWire, GNOME, CUPS) as network.*, power.*, ... RPCs.
    xen::SystemHub systemHub(&rpc);
    systemHub.start();
    xen::ActivityTracker activity(&rpc);
    activity.start();

    xen::DBusService dbusService(&rpc);
    QString dbusWhy;
    if (!dbusService.start(&dbusWhy))
        std::fprintf(stderr, "edgeline-agent: D-Bus service off: %s\n", dbusWhy.toUtf8().constData());

    // Leave the socket tidy on a normal shutdown. A SIGKILL still leaves a
    // stale node behind, which is why listen() also probes and clears one.
    // The handler itself only writes to a pipe (B1); the work happens here, on
    // the loop. Child processes (ddcutil, providers) are QProcess objects owned
    // by `api`, whose destructors kill them when main() returns.
    xen::UnixSignals unixSignals;
    QObject::connect(&unixSignals, &xen::UnixSignals::received, &app, [&rpc](int) {
        rpc.stop();
        QCoreApplication::quit();
    });
    if (!unixSignals.install())
        std::fprintf(stderr, "edgeline-agent: could not install signal handlers\n");

    // The agent outlives the interface on purpose, and so it can outlive a
    // logout too: GNOME starts a new session bus at the next login, while this
    // process stays on the old, dead one. Qt never reconnects a bus, so the
    // agent would go on without the companion extension (no pointer fence, no
    // focused app, no window list) however often the user logged out again.
    // Quit instead: the interface finds the socket gone and starts an agent
    // on the bus of the session it runs in. A bus that was never there is not
    // a reason to quit; checking a flag every few seconds costs nothing.
    QTimer busWatch;
    if (QDBusConnection::sessionBus().isConnected()) {
        QObject::connect(&busWatch, &QTimer::timeout, &app, [&rpc] {
            if (QDBusConnection::sessionBus().isConnected())
                return;
            std::fprintf(stderr, "edgeline-agent: the session bus went away (logged out?); quitting\n");
            rpc.stop();
            QCoreApplication::quit();
        });
        busWatch.start(5000);
    }

    std::printf("edgeline-agent %s listening on %s\n",
                EDGELINE_VERSION, rpc.socketPath().toUtf8().constData());
    std::fflush(stdout);

    return QCoreApplication::exec();
}
