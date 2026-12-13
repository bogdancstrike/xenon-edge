// edgeline: pages.json on disk, written only by the agent.
// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

#include <QJsonObject>
#include <QString>

namespace xen::pages {

QString path();
QString recoveryMessage();

// Reads pages.json; on a first run migrates the old panel.json written by the
// UI (theme, page, hidden tiles) and saves the result, so later runs read the
// one file.
QJsonObject load();

// Atomic (QSaveFile): a crash mid-write leaves the previous file intact.
bool save(const QJsonObject& doc, QString* errorOut = nullptr);

} // namespace xen::pages
