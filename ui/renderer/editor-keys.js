// Xenon-Edge: the Dashboard editor's keyboard.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Moving and resizing the selected tile with the arrow keys, under the rules
// a mouse drag follows: the tile keeps to its size limits, stays on the page
// and (on a grid) never covers another tile. The rules are plain functions
// with no DOM, so a Node test can load them; the key listener at the bottom
// runs only in the window and holds every shortcut of the editor.
(function (root) {
  'use strict';

  const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // One press of an arrow key on `tile`.
  //   dir: [dx, dy], one of DIRS
  //   resize: Shift is held (the right or bottom edge moves, the top left stays)
  //   unit: cells per press (1 on a grid, the snap step on a canvas)
  //   limits: { min: [w, h], max: [w, h] } from EdgeWidgets.sizeLimits
  //   overlaps: EdgeWidgets.overlaps
  // Returns { ok, cand, why }: why is 'edge' (the page ends there), 'taken'
  // (another tile is in the way), 'min' or 'max' (the widget's size limits).
  function step(page, tile, dir, { resize = false, unit = 1, limits, overlaps }) {
    const { cols, rows } = page.grid;
    const lim = limits || { min: [1, 1], max: [cols, rows] };
    const cand = { ...tile };
    const [dx, dy] = dir;
    if (!resize) {
      cand.x = clamp(tile.x + dx * unit, 0, cols - tile.w);
      cand.y = clamp(tile.y + dy * unit, 0, rows - tile.h);
      if (cand.x === tile.x && cand.y === tile.y) return { ok: false, cand, why: 'edge' };
    } else {
      const maxW = Math.min(lim.max[0], cols - tile.x);
      const maxH = Math.min(lim.max[1], rows - tile.y);
      cand.w = clamp(tile.w + dx * unit, Math.min(lim.min[0], maxW), maxW);
      cand.h = clamp(tile.h + dy * unit, Math.min(lim.min[1], maxH), maxH);
      if (cand.w === tile.w && cand.h === tile.h) {
        if (dx < 0 || dy < 0) return { ok: false, cand, why: 'min' };
        const atEdge = dx ? tile.x + tile.w >= cols : tile.y + tile.h >= rows;
        return { ok: false, cand, why: atEdge ? 'edge' : 'max' };
      }
    }
    if (overlaps(page, cand)) return { ok: false, cand, why: 'taken' };
    return { ok: true, cand, why: '' };
  }

  // The tile to select next from `tile` in a direction. A tile straight ahead
  // (one that shares rows with this one for left and right, columns for up and
  // down) comes first, the one with the smallest gap; with none, the nearest
  // one whose middle lies that way. With no tile, the first in reading order.
  // Returns an id or ''.
  function neighbour(page, tile, dir) {
    const tiles = page.tiles || [];
    if (!tile) {
      const first = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x)[0];
      return first ? first.id : '';
    }
    const [dx, dy] = dir;
    // [start, end] along the direction of travel, and across it
    const along = (t) => (dx ? [t.x, t.x + t.w] : [t.y, t.y + t.h]);
    const across = (t) => (dx ? [t.y, t.y + t.h] : [t.x, t.x + t.w]);
    const mid = ([a, b]) => (a + b) / 2;
    const sign = dx || dy;
    const [a0, a1] = along(tile);
    const [c0, c1] = across(tile);
    let best = null;
    for (const t of tiles) {
      if (t.id === tile.id) continue;
      const [b0, b1] = along(t);
      const [d0, d1] = across(t);
      const ahead = (mid([b0, b1]) - mid([a0, a1])) * sign;
      if (ahead <= 0) continue;
      const side = Math.abs(mid([d0, d1]) - mid([c0, c1]));
      const straight = d0 < c1 && d1 > c0;
      const gap = Math.max(0, sign > 0 ? b0 - a1 : a0 - b1);
      const rank = [straight ? 0 : 1, straight ? gap : ahead + side * 2, side];
      if (!best || rank[0] < best.rank[0] || (rank[0] === best.rank[0] && (rank[1] < best.rank[1] || (rank[1] === best.rank[1] && rank[2] < best.rank[2])))) best = { id: t.id, rank };
    }
    return best ? best.id : '';
  }

  // Where a tile is, in words (read out after a move). unit: panel pixels per
  // lattice unit on a canvas, 0 on a grid.
  function place(name, t, unit) {
    return unit
      ? `${name}: X ${t.x * unit}, Y ${t.y * unit}, ${t.w * unit} × ${t.h * unit} px`
      : `${name}: column ${t.x + 1}, row ${t.y + 1}, ${t.w} × ${t.h} cells`;
  }

  const WHY = {
    edge: 'That is the edge of the page.',
    taken: 'Another tile is in the way.',
    min: 'This widget cannot be smaller.',
    max: 'This widget cannot be larger.',
  };

  root.EditorKeys = { DIRS, WHY, step, neighbour, place };

  // ---------------------------------------------------------- in the window
  if (typeof document === 'undefined' || typeof root.addEventListener !== 'function') return;

  let busy = false;   // a key's change is still on its way to the agent

  const typing = (a) => !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  // Arrow keys belong to the preview only while it has the keyboard (or
  // nothing has): on a tab, a slider or a menu they keep their own meaning.
  const onCanvas = (a) => !a || a === document.body || (ed.overlay && ed.overlay.contains(a));

  function select(id) {
    if (!id || id === ed.sel) return;
    ed.sel = id; edBump(); render();
    const t = edTile();
    if (t) edAnnounce(tilePlace(t));
    edRevealSel();
  }
  function tilePlace(t) {
    const page = edPage();
    const def = edDef(t);
    return place(def ? def.name : (EW.PLUGIN_NAMES[t.plugin] || t.plugin), t, EW.isCanvas(page) ? EW.CANVAS.unit : 0);
  }

  function arrow(e, dir) {
    const page = edPage();
    const t = edTile();
    if (!page) return;
    if (!t) {
      // Nothing selected: an arrow on the preview picks the first tile.
      if (ed.overlay && ed.overlay.contains(document.activeElement)) { e.preventDefault(); select(neighbour(page, null, dir)); }
      return;
    }
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { select(neighbour(page, t, dir)); return; }
    if (busy) return;
    const r = step(page, t, dir, {
      resize: e.shiftKey, unit: EW.isCanvas(page) ? edPrefs.snap : 1,
      limits: edSizeLimits(t.plugin), overlaps: EW.overlaps,
    });
    if (!r.ok) { UI.toast(WHY[r.why], { kind: 'info', ms: 2200 }); return; }
    const { x, y, w, h } = r.cand;
    busy = true;
    edMutTile(t.id, (o) => { Object.assign(o, { x, y, w, h }); })
      .then((ok) => { if (ok) { edAnnounce(tilePlace(r.cand)); edRevealSel(); } })
      .finally(() => { busy = false; });
  }

  document.addEventListener('keydown', (e) => {
    if (state.tab !== 'dashboard' || !ed.doc) return;
    const a = document.activeElement;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    // A window over the editor (the page gallery, a widget picker) has the keys.
    if (document.querySelector('.ed-modal')) {
      if (key === 'Escape' && ed.gallery) { e.preventDefault(); ed.gallery = false; edBump(); render(); }
      return;
    }
    if (mod && e.shiftKey && key === 'f') { e.preventDefault(); edSetFocus(!ed.focus); return; }
    if (mod && (key === '=' || key === '+')) { e.preventDefault(); edZoomBy(1); return; }
    if (mod && key === '-') { e.preventDefault(); edZoomBy(-1); return; }
    if (mod && key === '0') { e.preventDefault(); edSetZoom(1); return; }
    if (typing(a)) {
      // Escape in a field leaves the field; the next one reaches the editor.
      if (key === 'Escape') a.blur();
      return;
    }
    if (key === 'PageDown' || key === 'PageUp') {
      e.preventDefault();
      const i = ed.doc.pages.indexOf(edStored());
      const n = ed.doc.pages.length;
      edSelectPage(ed.doc.pages[(i + (key === 'PageDown' ? 1 : -1) + n) % n].id);
      return;
    }
    if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); edUndo(); return; }
    if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); edRedo(); return; }
    const dir = DIRS[key];
    if (dir) { if (onCanvas(a)) arrow(e, dir); return; }
    const t = edTile();
    if (key === 'Escape') {
      // Innermost first: the selection, then focus mode.
      if (t) { ed.sel = ''; edBump(); render(); } else if (ed.focus) edSetFocus(false);
      return;
    }
    if (!t) return;
    if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); edDeleteTile(t.id); return; }
    if (mod && key === 'd') { e.preventDefault(); edDuplicateTile(t.id); return; }
    if (key === ']' || key === '[') { e.preventDefault(); edLayer(t.id, key === ']' ? 'front' : 'back'); return; }
    // Enter on the preview goes to the tile's settings.
    if (key === 'Enter' && ed.overlay && a === ed.overlay) { e.preventDefault(); edFocusInspector(); }
  });
})(typeof window !== 'undefined' ? window : globalThis);
