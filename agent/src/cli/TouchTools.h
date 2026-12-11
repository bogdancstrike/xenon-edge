// edgeline: `edgeline touch doctor` and `edgeline touch record`.
// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

namespace xen::cli {

// Reports the touch node, its permissions, the udev rule, who owns the
// panel, the GNOME mapping, calibration and the last frame. Exit 0 when
// nothing is wrong, 1 otherwise. `--json` prints the report as JSON.
int touchDoctor(int argc, char** argv);

// Records the digitizer to a touch-replay/v1 file:
//   edgeline touch record <file> [--seconds N]
// Then replays it through the gesture recognizer and prints what it saw.
int touchRecord(int argc, char** argv);

// Runs a touch-replay/v1 file through the gesture recognizer:
//   edgeline touch replay <file>
int touchReplay(int argc, char** argv);

} // namespace xen::cli
