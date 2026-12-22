// edgeline: async DDC/CI access to the Edge via ddcutil.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One ddcutil process at a time (DDC is slow and stateful); set-jobs for the
// same VCP code coalesce while queued so slider drags don't build a backlog.
#pragma once

#include <QHash>
#include <QList>
#include <QObject>
#include <QProcess>

namespace xen {

namespace vcp {
constexpr quint8 kBrightness = 0x10;
constexpr quint8 kContrast   = 0x12;
constexpr quint8 kPreset     = 0x14; // non-continuous: sRGB/native/5000K/…
constexpr quint8 kGainRed    = 0x16;
constexpr quint8 kGainGreen  = 0x18;
constexpr quint8 kGainBlue   = 0x1A;
constexpr quint8 kSharpness  = 0x87;
constexpr quint8 kPower      = 0xD6; // 0x01 on, 0x05 off (write-only off)
} // namespace vcp

// One monitor as `ddcutil detect --brief` lists it.
struct DdcMonitor {
    int bus = -1;
    QString connector; // card2-DP-2
    QString mfg;       // CRX
    QString model;     // XENEON EDGE
    QString serial;
    [[nodiscard]] bool isEdge() const { return model.contains(QStringLiteral("XENEON EDGE"), Qt::CaseInsensitive); }
    // Stable across reboots and recabling, unlike the bus number.
    [[nodiscard]] QString key() const { return mfg + QLatin1Char(':') + model + QLatin1Char(':') + serial; }
};

// The displays in ddcutil's brief detect output, in its order.
QList<DdcMonitor> parseDdcDetect(const QString& out);

// Which monitor to drive: the one with `wanted` as its key, else the Edge,
// else the first one (a setup with ordinary monitors only). -1 for none.
int pickDdcMonitor(const QList<DdcMonitor>& monitors, const QString& wanted);

class DdcClient : public QObject {
    Q_OBJECT
public:
    explicit DdcClient(QObject* parent = nullptr);
    ~DdcClient() override;

    void start(); // async: detect the monitors (and pick the Edge's bus) once
    [[nodiscard]] bool ready() const { return m_bus >= 0; }

    // Every DDC monitor found, and the one being driven.
    [[nodiscard]] const QList<DdcMonitor>& monitors() const { return m_monitors; }
    [[nodiscard]] DdcMonitor current() const { return m_index >= 0 ? m_monitors.value(m_index) : DdcMonitor{}; }
    [[nodiscard]] QString target() const { return m_target; }
    // Drive the monitor with this key ("" = automatic: the Edge, else the
    // first). Takes effect at once when it is in the list; it is remembered
    // either way, so a monitor plugged in later is picked up by redetect().
    void setTarget(const QString& key);
    void redetect();

    void getVcp(quint8 code);
    void setVcp(quint8 code, quint16 value);

    // Read the panel's capability string once. This is what tells us the real
    // preset list and the real input-source list, rather than assuming a set.
    // It is slow (seconds), so it is fetched once and cached by the caller.
    void fetchCapabilities();

signals:
    void readyChanged(bool ready, const QString& message);
    // The driven monitor changed: cached values and capabilities are stale.
    void targetChanged();
    void vcpRead(quint8 code, quint16 current, quint16 max);
    void capabilitiesRead(const QString& raw);
    void vcpWritten(quint8 code, quint16 value);
    void errorOccurred(const QString& message);

private:
    struct Job {
        enum Kind { Detect, Get, Set, Capabilities } kind = Detect;
        quint8 code = 0;
        quint16 value = 0;
    };

    void enqueue(Job job);
    void startNext();
    void finishJob(int exitCode);

    QProcess m_proc;
    QList<Job> m_queue;
    Job m_current;
    bool m_running = false;
    void choose();

    int m_bus = -1;
    QList<DdcMonitor> m_monitors;
    int m_index = -1;
    QString m_target;
    QString m_lastKey;
    // The maximum the panel last reported per code, which gain writes are
    // scaled against.
    QHash<quint8, quint16> m_max;
};

} // namespace xen
