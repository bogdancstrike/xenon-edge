// edgeline: the touch-replay/v1 fixture format and a gesture replay driver.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Touch bugs are timing bugs (B4: gesture timestamps taken at processing time),
// so fixtures keep the kernel's own timestamps and the replay feeds them to the
// recognizer unchanged. JSON Lines:
//
//   {"format":"touch-replay/v1","device":{"name":"...","xMin":0,"xMax":4095,
//    "yMin":0,"yMax":4095,"slots":10}}
//   {"t_us":1200,"slot":0,"id":17,"x":2048,"y":1024,"phase":"begin"}
//   {"t_us":9200,"slot":0,"id":17,"x":2100,"y":1024,"phase":"update"}
//   {"t_us":20000,"slot":0,"id":17,"x":2100,"y":1024,"phase":"end"}
//
// t_us counts from the first event of the recording (or any epoch: only
// differences matter). x/y are raw axis units in the header's ranges.
#pragma once

#include "core/Gestures.h"

#include <QList>
#include <QString>

namespace xen::replay {

constexpr const char* kFormat = "touch-replay/v1";

enum class Phase { Begin, Update, End };

struct Device {
    QString name;
    int xMin = 0, xMax = 1, yMin = 0, yMax = 1;
    int slotCount = 10;
};

struct Frame {
    qint64 tUs = 0;
    int slot = 0;
    int id = 0;
    int x = 0, y = 0;
    Phase phase = Phase::Update;
};

struct Recording {
    Device device;
    QList<Frame> frames;
};

// Parses a whole file's text. On failure returns false and says which line.
bool parse(const QByteArray& text, Recording& out, QString* error = nullptr);
QByteArray serialize(const Recording& rec);
QByteArray headerLine(const Device& d);
QByteArray frameLine(const Frame& f);

// Feeds every frame to a recognizer with the recorded timestamps and returns
// the gesture names produced, in order ("swipe-left", "tap", ...).
QStringList replayGestures(const Recording& rec, const GestureLimits& limits = {});

} // namespace xen::replay
