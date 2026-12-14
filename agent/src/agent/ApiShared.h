// edgeline: what the parts of the agent API share and nothing else uses.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Api is one class written across several files (Api.cpp and the Api*.cpp
// beside it). These are the constants and the small conversions more than
// one of those files needs. Not for use outside them.
#pragma once

#include "core/Calibration.h"
#include "core/Colormgr.h"
#include "core/Gpus.h"

#include <QJsonArray>
#include <QJsonObject>
#include <QList>

#include <string>
#include <vector>

namespace xen {

inline constexpr int kDdcLogLines = 40;
// The first HID exchange after the device (re)appears has been seen to take
// over 500 ms; later ones answer within a few.
inline constexpr int kScreenReplyMs = 1000;

// The picture controls a profile stores. Power (0xD6) and input source (0x60)
// are excluded on purpose; see captureProfile().
inline constexpr int kPictureCodes[] = { 0x10, 0x12, 0x14, 0x16, 0x18, 0x1A, 0x87 };

// Stream topics and the sensor interval bounds (task 3.3).
inline const std::string kSensorsTopic = "sensors";
inline const std::string kTouchTopic = "touch";
inline constexpr int kSensorMinMs = 250;
inline constexpr int kSensorMaxMs = 10000;
inline constexpr int kSensorDefaultMs = 1000;

// The panel's own restore-defaults features. Writing 1 triggers them.
inline constexpr int kRestoreFactory = 0x04;
inline constexpr int kRestoreBrightness = 0x05;
inline constexpr int kRestoreColor = 0x08;

inline QJsonArray toArray(const QList<double>& v)
{
    QJsonArray a;
    for (double d : v)
        a.append(d);
    return a;
}

inline std::vector<CalPoint> pointsFrom(const QJsonArray& arr)
{
    std::vector<CalPoint> out;
    out.reserve(size_t(arr.size()));
    for (const QJsonValue& v : arr) {
        const QJsonObject o = v.toObject();
        out.push_back(CalPoint{ o.value(QStringLiteral("x")).toDouble(),
                                o.value(QStringLiteral("y")).toDouble() });
    }
    return out;
}

inline QJsonObject gpuJson(const GpuInfo& g)
{
    return QJsonObject{ { QStringLiteral("id"), g.id },
                        { QStringLiteral("name"), g.name },
                        { QStringLiteral("source"), g.source },
                        { QStringLiteral("utilPct"), g.utilPct },
                        { QStringLiteral("tempC"), g.tempC },
                        { QStringLiteral("memUsedGiB"), g.memUsedGiB },
                        { QStringLiteral("memTotalGiB"), g.memTotalGiB },
                        { QStringLiteral("powerW"), g.powerW },
                        { QStringLiteral("clockMHz"), g.clockMHz },
                        { QStringLiteral("memClockMHz"), g.memClockMHz },
                        { QStringLiteral("fanPct"), g.fanPct } };
}

inline QJsonObject colorJson(const std::vector<ColorDevice>& devices)
{
    const ColorDevice* edge = findEdge(devices);
    if (!edge) {
        return QJsonObject{
            { QStringLiteral("available"), !devices.empty() },
            { QStringLiteral("reason"), devices.empty()
                  ? QStringLiteral("colord is not running, or colormgr is not installed")
                  : QStringLiteral("colord does not know this panel as a display device") },
        };
    }
    QJsonArray profiles;
    for (const IccProfile& pr : edge->profiles)
        profiles.append(QJsonObject{
            { QStringLiteral("id"), QString::fromStdString(pr.id) },
            { QStringLiteral("filename"), QString::fromStdString(pr.filename) },
            { QStringLiteral("autoEdid"), pr.isAutoEdid() },
        });
    const IccProfile* def = edge->defaultProfile();
    return QJsonObject{
        { QStringLiteral("available"), true },
        { QStringLiteral("deviceId"), QString::fromStdString(edge->deviceId) },
        { QStringLiteral("model"), QString::fromStdString(edge->model) },
        { QStringLiteral("output"), QString::fromStdString(edge->xrandrName) },
        { QStringLiteral("profiles"), profiles },
        { QStringLiteral("defaultProfile"),
          def ? QString::fromStdString(def->filename) : QString() },
        // The design locks gain "while a profile is bound". colord binds an
        // automatic EDID profile to every display, so only a real measured
        // profile counts, or gain would be locked on a panel nobody calibrated.
        { QStringLiteral("calibrated"), edge->hasCalibration() },
    };
}

} // namespace xen
