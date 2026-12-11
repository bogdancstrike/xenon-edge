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
#include <QStringList>

namespace xen::pages {

constexpr int kMinGrid = 4;
constexpr int kMaxGrid = 16;
// A canvas page places tiles freely on an 8 px lattice over the 2560 x 720
// panel instead of on cells; its tiles may overlap, later ones on top.
constexpr int kCanvasCols = 320;
constexpr int kCanvasRows = 90;
constexpr int kMaxPages = 32;
// Profiles: named, ordered collections of pages ("profiles" in the document,
// the running one in "profile"). Paging on the panel stays inside the running
// profile. A page may belong to several profiles.
constexpr int kMaxProfiles = 16;

// The ids of the pages of the running profile, in its order, or every page
// when there is no usable profile.
QStringList runningPages(const QJsonObject& doc);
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

// The slot name for a tile size, from its area in grid cells. On a canvas
// the size is in lattice units and is measured against a 16 x 6 cell.
QString slotFor(int w, int h, bool canvas = false);

} // namespace xen::pages
