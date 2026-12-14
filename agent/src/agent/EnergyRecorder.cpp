// edgeline: keeps the energy ledger while the agent samples power.
// SPDX-License-Identifier: GPL-3.0-or-later
#include "agent/EnergyRecorder.h"

#include "core/SensorSource.h"
#include "ipc/RpcServer.h"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QSaveFile>
#include <QStandardPaths>

namespace xen {

namespace {
constexpr qint64 kSaveEveryMs = 5 * 60 * 1000;
constexpr int kMaxDaysAsked = EnergyLedger::kKeepDays;
}

QString EnergyRecorder::storePath()
{
    return QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
        + QStringLiteral("/edgeline/energy.json");
}

EnergyRecorder::EnergyRecorder(RpcServer* rpc, QObject* parent)
    : QObject(parent)
{
    rpc->addMethod(QStringLiteral("energy.history"), [this](const QJsonObject& p, QJsonObject& r, QString&) {
        r = history(p.value(QStringLiteral("days")).toInt(31), QDate::currentDate());
        return true;
    });
}

EnergyRecorder::~EnergyRecorder()
{
    if (m_dirty)
        save();
}

void EnergyRecorder::start()
{
    QFile f(storePath());
    if (f.open(QIODevice::ReadOnly))
        m_ledger.fromJson(QJsonDocument::fromJson(f.readAll()).object());
    m_lastSaveMs = QDateTime::currentMSecsSinceEpoch();
}

void EnergyRecorder::sample(const SensorSnapshot& s, const QDateTime& at)
{
    // Every card that reports power, not only the ones a tile shows: this is
    // the machine's energy, not a tile's.
    double gpuW = -1;
    int cards = 0;
    for (const GpuInfo& g : s.gpus) {
        if (g.powerW < 0)
            continue;
        gpuW = (gpuW < 0 ? 0 : gpuW) + g.powerW;
        ++cards;
    }
    m_cpuSeen = s.packageWatts >= 0;
    m_gpuSeen = cards > 0;
    m_gpuCount = cards;
    m_ledger.add(at, s.packageWatts, gpuW);
    m_dirty = true;
    if (at.toMSecsSinceEpoch() - m_lastSaveMs >= kSaveEveryMs)
        save();
}

QJsonObject EnergyRecorder::history(int days, const QDate& today) const
{
    const QDate first = m_ledger.firstDay();
    return QJsonObject{
        { QStringLiteral("days"), m_ledger.daysJson(today, qBound(1, days, kMaxDaysAsked)) },
        { QStringLiteral("since"), first.isValid() ? first.toString(Qt::ISODate) : QString() },
        { QStringLiteral("cpuNow"), m_cpuSeen },
        { QStringLiteral("gpuNow"), m_gpuSeen },
        { QStringLiteral("gpuCount"), m_gpuCount },
        { QStringLiteral("maxGapSec"), double(EnergyLedger::kMaxGapMs) / 1000.0 },
    };
}

void EnergyRecorder::save()
{
    m_ledger.prune(QDate::currentDate());
    const QString path = storePath();
    QDir().mkpath(QFileInfo(path).absolutePath());
    QSaveFile f(path);
    if (f.open(QIODevice::WriteOnly)) {
        f.write(QJsonDocument(m_ledger.toJson()).toJson(QJsonDocument::Compact));
        if (f.commit())
            m_dirty = false;
    }
    m_lastSaveMs = QDateTime::currentMSecsSinceEpoch();
}

} // namespace xen
