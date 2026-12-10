// edgeline: running colormgr, the thin layer over the ColorProfiles parser.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Kept out of the agent so the process side can be tested against a stand-in
// colormgr, the same way the parser is tested against captured output.
#pragma once

#include "core/ColorProfiles.h"

#include <QObject>
#include <QStringList>

#include <functional>
#include <vector>

namespace xen {

// Run `colormgr get-devices-by-kind display` and parse it. Empty when colord
// is not running, colormgr is not installed, or it fails.
// Blocking. For the CLI and tests only; the agent uses the async form.
std::vector<ColorDevice> readColorDevices();

// Non-blocking: runs colormgr and calls `done` on `ctx`'s thread when it
// exits (empty list on any failure). The process is owned by `ctx`.
void readColorDevicesAsync(QObject* ctx, std::function<void(std::vector<ColorDevice>)> done);

// Runs `colormgr <args>` without blocking; `done(exitCode, output)`, with
// exitCode -1 when it could not be started.
void runColormgrAsync(QObject* ctx, const QStringList& args,
                      std::function<void(int, const QString&)> done);

} // namespace xen
