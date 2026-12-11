// EdgeLine UI: where the dashboard goes. The XENEON EDGE when there is one;
// on any other setup, a monitor of the user's choice (the whole screen, a
// 32:9 strip at its top or bottom) or a normal window.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pure, like edge-display.js: main.js passes Electron's displays, and the
// tests pass tables.
'use strict';

const { findEdgeDisplay, locateEdge, EDGE_ASPECT } = require('./edge-display');

const AREAS = ['full', 'bottom', 'top', 'window'];
const DEFAULT_WINDOW = { width: 1600, height: 450 };

// prefs: { screen: 'auto' | '<display id>', screenLabel, area, onTop, windowBounds }
function choosePanel(displays, primaryId, prefs = {}, identity = null) {
  const list = Array.isArray(displays) ? displays : [];
  const found = locateEdge(list, primaryId, identity);
  const edge = found.display;
  const primary = list.find((d) => d.id === primaryId) || list[0] || null;
  const area = AREAS.includes(prefs.area) ? prefs.area : 'full';

  let display = null;
  if (prefs.screen && prefs.screen !== 'auto') {
    // By id, else by the label it had (ids change when monitors are replugged).
    display = list.find((d) => String(d.id) === String(prefs.screen))
      || (prefs.screenLabel ? list.find((d) => d.label && d.label === prefs.screenLabel) : null)
      || null;
  }
  if (display) {
    const isEdge = !!edge && display.id === edge.id;
    return { display, isEdge, area, rect: areaRect(display, area, prefs), chosen: true, how: isEdge ? found.how : '' };
  }
  if (edge) return { display: edge, isEdge: true, area: 'full', rect: { ...edge.bounds }, chosen: false, how: found.how };
  // No Edge, nothing chosen: a window on the main screen.
  if (!primary) return null;
  return { display: primary, isEdge: false, area: 'window', rect: areaRect(primary, 'window', prefs), chosen: false };
}

function areaRect(display, area, prefs = {}) {
  const b = display.bounds;
  const wa = display.workArea || b;
  if (area === 'bottom' || area === 'top') {
    // The panel's 32:9 at the screen's full width; never taller than the screen.
    const h = Math.min(b.height, Math.round(b.width / EDGE_ASPECT));
    const src = area === 'bottom' ? wa : b;
    return { x: b.x, y: area === 'bottom' ? src.y + src.height - h : b.y, width: b.width, height: h };
  }
  if (area === 'window') {
    const saved = prefs.windowBounds;
    if (saved && inside(saved, wa)) return { ...saved };
    const width = Math.min(DEFAULT_WINDOW.width, Math.round(wa.width * 0.9));
    const height = Math.max(200, Math.round(width / EDGE_ASPECT));
    return { x: wa.x + Math.round((wa.width - width) / 2), y: wa.y + Math.round((wa.height - height) / 2), width, height };
  }
  return { ...b };
}

// At least a good part of it on the screen, so a window is never lost off-screen.
function inside(r, wa) {
  if (!r || !(r.width > 100) || !(r.height > 60)) return false;
  return r.x < wa.x + wa.width - 40 && r.x + r.width > wa.x + 40 && r.y >= wa.y - 10 && r.y < wa.y + wa.height - 40;
}

// For the UI: every screen, named.
function describeDisplays(displays, primaryId, identity = null) {
  const found = locateEdge(displays || [], primaryId, identity);
  const edge = found.display;
  return (displays || []).map((d, i) => ({
    id: String(d.id),
    label: d.label || `Screen ${i + 1}`,
    width: d.size ? d.size.width : d.bounds.width,
    height: d.size ? d.size.height : d.bounds.height,
    primary: d.id === primaryId,
    edge: !!edge && d.id === edge.id,
    // how the Edge was recognised: identity | label | exact | guessed
    edgeHow: !!edge && d.id === edge.id ? found.how : '',
  }));
}

module.exports = { choosePanel, areaRect, describeDisplays, AREAS };
