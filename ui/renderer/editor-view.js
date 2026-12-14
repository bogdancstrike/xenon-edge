// Xenon-Edge: the Dashboard editor's view, the choices that are not part of a page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// How far the preview is zoomed, how wide the settings panel is and whether
// the page strip is folded away, remembered in localStorage under the key the
// editor has always used. Also the sums behind them: zoom steps, where to
// scroll so a zoom keeps a point still, and which cell is under a pointer.
// No DOM in here, so a Node test can load it; editor-chrome.js draws with it.
(function (root) {
  'use strict';

  const KEY = 'edgeline.editor';
  // Zoom is a multiple of "fit" (the preview as wide as its column).
  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const SNAPS = [1, 2, 4, 8];
  // The settings panel beside the preview, in CSS pixels. The preview keeps
  // at least `canvasMin` beside it, whatever width was asked for.
  // It never takes more than `share` of the row; `grip` is the divider beside it.
  const INSP = { min: 260, def: 320, max: 560, canvasMin: 340, share: 0.4, grip: 12 };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clampZoom = (z) => (Number.isFinite(Number(z)) ? clamp(Math.round(Number(z) * 100) / 100, ZOOMS[0], ZOOMS[ZOOMS.length - 1]) : 1);

  // Makes whatever was stored safe to use. `stageScale` is the older "preview
  // size" (0.35 to 1): it becomes a zoom below fit so nobody loses their choice.
  function readPrefs(raw) {
    let o = raw;
    if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = null; } }
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    const out = { ...o };
    out.snap = SNAPS.includes(Number(o.snap)) ? Number(o.snap) : 2;
    out.guides = o.guides !== false;
    const legacy = Number(o.stageScale);
    out.zoom = o.zoom !== undefined ? clampZoom(o.zoom) : (legacy >= 0.35 && legacy < 1 ? clampZoom(legacy) : 1);
    delete out.stageScale;
    const w = Number(o.inspW);
    out.inspW = Number.isFinite(w) && w > 0 ? clamp(Math.round(w), INSP.min, INSP.max) : INSP.def;
    if (typeof o.stripCollapsed === 'boolean') out.stripCollapsed = o.stripCollapsed; else delete out.stripCollapsed;
    return out;
  }

  const storage = () => { try { return root.localStorage || null; } catch { return null; } };
  const prefs = readPrefs((() => { const s = storage(); try { return s ? s.getItem(KEY) : null; } catch { return null; } })());
  function save() {
    const s = storage();
    if (!s) return false;
    try { s.setItem(KEY, JSON.stringify(prefs)); return true; } catch { return false; }
  }

  // The next zoom stop above (dir > 0) or below the current one.
  function zoomStep(z, dir) {
    const cur = clampZoom(z);
    if (dir > 0) return ZOOMS.find((s) => s > cur + 0.001) || ZOOMS[ZOOMS.length - 1];
    return [...ZOOMS].reverse().find((s) => s < cur - 0.001) || ZOOMS[0];
  }
  const zoomLabel = (z) => (Math.abs(clampZoom(z) - 1) < 0.005 ? 'Fit' : `${Math.round(clampZoom(z) * 100)} %`);

  // One axis of a zoom. The content was `size` wide, scrolled by `scroll`, and
  // is now `next` wide inside a window of `view`. Returns the scroll that
  // keeps the point `at` (measured from the window's edge) on the same spot of
  // the content. Content smaller than the window does not scroll.
  function zoomScroll({ scroll, size, next, view, at }) {
    if (!(size > 0) || !(next > 0)) return 0;
    const p = at === undefined ? view / 2 : at;
    const want = ((scroll + p) / size) * next - p;
    return clamp(Math.round(want), 0, Math.max(0, Math.round(next - view)));
  }

  // The settings panel's width: what was asked, within its limits and what
  // the row can spare.
  function inspectorWidth(want, rowWidth) {
    const row = Number(rowWidth);
    const room = row > 0 ? Math.min(row * INSP.share, row - INSP.canvasMin) - INSP.grip : INSP.max;
    const w = Number.isFinite(Number(want)) ? Number(want) : INSP.def;
    return Math.round(clamp(w, INSP.min, Math.max(INSP.min, Math.min(INSP.max, room))));
  }

  // Folded by choice; with no choice yet, folded only in a short window,
  // where the strip would push the preview off the first screen.
  function stripCollapsed(p, windowHeight) {
    if (p && typeof p.stripCollapsed === 'boolean') return p.stripCollapsed;
    return Number(windowHeight) > 0 && Number(windowHeight) < 720;
  }

  // A pointer's place inside the preview: client coordinates minus the
  // overlay's box, which already holds any scroll and zoom.
  const localPoint = (clientX, clientY, box) => ({ px: clientX - box.left, py: clientY - box.top });

  // The page drawn `widthPx` wide: where a tile goes, and which cell (or
  // lattice unit on a canvas) is under a point. W is EdgeWidgets.
  function geom(W, page, widthPx) {
    const AB = W.artboardOf(page);
    const k = widthPx / AB.w;
    const { cols, rows } = page.grid;
    const canvas = W.isCanvas(page);
    const pad = canvas ? { x: 0, y: 0, gap: 0 } : { x: AB.padX, y: AB.padY, gap: AB.gap };
    const cw = canvas ? W.CANVAS.unit : (AB.w - 2 * pad.x - (cols - 1) * pad.gap) / cols;
    const ch = canvas ? W.CANVAS.unit : (AB.h - 2 * pad.y - (rows - 1) * pad.gap) / rows;
    return {
      k, cols, rows, canvas,
      rect: (x, y, w, h) => {
        const r = W.tileRect(page, { x, y, w, h });
        return { left: r.left * k, top: r.top * k, width: r.width * k, height: r.height * k };
      },
      // Unclamped, so a drag can reach past the edge and be clamped by the caller.
      cellAt: (px, py) => ({
        x: Math.floor((px / k - pad.x + pad.gap / 2) / (cw + pad.gap)),
        y: Math.floor((py / k - pad.y + pad.gap / 2) / (ch + pad.gap)),
      }),
    };
  }

  root.EditorView = { KEY, ZOOMS, INSP, prefs, save, readPrefs, clampZoom, zoomStep, zoomLabel, zoomScroll, inspectorWidth, stripCollapsed, localPoint, geom };
})(typeof window !== 'undefined' ? window : globalThis);
