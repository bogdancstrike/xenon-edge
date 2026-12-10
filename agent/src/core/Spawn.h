// edgeline: the one place the agent starts a child process.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Hot paths must not fork (project principle 3; AC-0.3). Routing every
// QProcess::start through here gives a counter that agent.perf reports, so a
// regression shows up as a number instead of as a stutter.
#pragma once

#include <QIODevice>
#include <QStringList>

class QProcess;

namespace xen::spawn {

void start(QProcess& p, const QString& program, const QStringList& args,
           QIODevice::OpenMode mode = QIODevice::ReadWrite);

// Processes started since the agent began.
quint64 count();

} // namespace xen::spawn
