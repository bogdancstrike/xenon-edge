// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/Spawn.h"

#include <QProcess>

#include <atomic>

namespace xen::spawn {
namespace {
std::atomic<quint64> g_count{ 0 };
}

void start(QProcess& p, const QString& program, const QStringList& args, QIODevice::OpenMode mode)
{
    g_count.fetch_add(1, std::memory_order_relaxed);
    p.start(program, args, mode);
}

quint64 count() { return g_count.load(std::memory_order_relaxed); }

} // namespace xen::spawn
