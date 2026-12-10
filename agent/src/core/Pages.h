// edgeline: the dashboard page model (pages.json, schema pages-v1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pure functions over the JSON document, so the rules (bounds, no overlap,
// unique ids, at least one page) are unit-tested without a socket. The agent
// is the only writer of pages.json (PagesStore); every window edits through
// the pages.* RPCs and re-renders from the broadcast.
#pragma once

#include <QJsonObject>
#include <QString>

namespace xen::pages {

constexpr int kMinGrid = 4;
constexpr int kMaxGrid = 16;
constexpr int kMaxPages = 32;
constexpr int kMaxTiles = 96;
constexpr qsizetype kMaxDocBytes = 6 * 1024 * 1024;   // room for a few photo tiles

// Checks a whole document. On failure returns false and names the first
// problem in plain words ("page \"Gaming\": tile clock-1 overlaps cpu-2").
bool validate(const QJsonObject& doc, QString* error);

// Fills what a client may omit (orientation, skin, slot, props, active) so a
// stored document always has every field. Does not repair invalid geometry:
// validate() refuses that instead.
QJsonObject normalise(const QJsonObject& doc);

// The document a fresh install starts with, or the migration of the old
// single-page panel prefs (theme, page, hidden tiles) into System and Media.
QJsonObject fromPanelPrefs(const QJsonObject& prefs);

// The slot name for a tile size, from its area in grid cells.
QString slotFor(int w, int h);

} // namespace xen::pages
