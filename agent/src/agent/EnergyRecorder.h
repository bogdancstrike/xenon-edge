// edgeline: keeps the energy ledger while the agent samples power.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Runs in the agent, so energy is counted whichever page the panel shows and
// whether or not an energy tile is on it. It adds no sampling of its own: it
// is handed the sensor snapshots the agent already takes, so it costs one
// addition a sample. When nothing is subscribed to sensors there are no
// samples, and that time is recorded as not covered rather than guessed.
//
// Saved to ~/.local/share/edgeline/energy.json every few minutes and on exit.
#pragma once

#include "core/EnergyLedger.h"

#include <QObject>

namespace xen {

class RpcServer;
struct SensorSnapshot;

class EnergyRecorder : public QObject {
    Q_OBJECT
public:
    explicit EnergyRecorder(RpcServer* rpc, QObject* parent = nullptr);
    ~EnergyRecorder() override;

    void start();
    // One sensor snapshot, at the time it was taken.
    void sample(const SensorSnapshot& s, const QDateTime& at);
    // The answer to energy.history: the last `days` days and what they cover.
    [[nodiscard]] QJsonObject history(int days, const QDate& today) const;

    static QString storePath();

private:
    void save();

    EnergyLedger m_ledger;
    qint64 m_lastSaveMs = 0;
    bool m_dirty = false;
    bool m_cpuSeen = false;   // the latest sample had a CPU reading
    bool m_gpuSeen = false;
    int m_gpuCount = 0;       // graphics cards reporting power in the latest sample
};

} // namespace xen
