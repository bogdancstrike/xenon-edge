// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/Colormgr.h"

#include "core/Spawn.h"

#include <QProcess>
#include <QProcessEnvironment>

#include <memory>

namespace xen {

std::vector<ColorDevice> readColorDevices()
{
    QProcess p;
    p.setProcessChannelMode(QProcess::MergedChannels);
    // colormgr translates its labels and the parser reads the English ones.
    // LC_ALL outranks LANG and LC_MESSAGES, and under a C locale gettext
    // ignores LANGUAGE as well. C.UTF-8 rather than C keeps non-ASCII in
    // profile paths intact; where it does not exist, the locale falls back to
    // C, which is just as English.
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("LC_ALL"), QStringLiteral("C.UTF-8"));
    p.setProcessEnvironment(env);
    spawn::start(p, QStringLiteral("colormgr"), { QStringLiteral("get-devices-by-kind"),
                                                  QStringLiteral("display") });
    if (!p.waitForStarted(1500) || !p.waitForFinished(6000))
        return {};
    if (p.exitCode() != 0)
        return {};
    return parseColorDevices(QString::fromUtf8(p.readAll()).toStdString());
}

namespace {

QProcessEnvironment englishEnv()
{
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("LC_ALL"), QStringLiteral("C.UTF-8"));
    return env;
}

} // namespace

void runColormgrAsync(QObject* ctx, const QStringList& args,
                      std::function<void(int, const QString&)> done)
{
    auto* p = new QProcess(ctx);
    p->setProcessChannelMode(QProcess::MergedChannels);
    p->setProcessEnvironment(englishEnv());
    auto fired = std::make_shared<bool>(false);
    auto finish = [p, done, fired](int code) {
        if (*fired)
            return;
        *fired = true;
        done(code, code < 0 ? QString() : QString::fromUtf8(p->readAll()));
        p->deleteLater();
    };
    QObject::connect(p, &QProcess::finished, ctx, [finish](int code, QProcess::ExitStatus st) {
        finish(st == QProcess::NormalExit ? code : -1);
    });
    QObject::connect(p, &QProcess::errorOccurred, ctx, [finish](QProcess::ProcessError e) {
        if (e == QProcess::FailedToStart)
            finish(-1);
    });
    spawn::start(*p, QStringLiteral("colormgr"), args);
}

void readColorDevicesAsync(QObject* ctx, std::function<void(std::vector<ColorDevice>)> done)
{
    runColormgrAsync(ctx, { QStringLiteral("get-devices-by-kind"), QStringLiteral("display") },
                     [done](int code, const QString& out) {
                         done(code == 0 ? parseColorDevices(out.toStdString())
                                        : std::vector<ColorDevice>{});
                     });
}

} // namespace xen
