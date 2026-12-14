// Xenon-Edge: the Dashboard editor's frame, the controls around the preview.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The bar above the preview (saved state, undo and redo, zoom, focus mode),
// the page strip folded to one row, the divider that sizes the settings
// panel, and zooming and panning the preview. The sums and the remembered
// choices are in editor-view.js and the saved-state rules in editor-save.js;
// this file only draws them. It uses page-dashboard.js's state (ed) and
// helpers. Nothing here runs on a timer while the editor is idle.
'use strict';

const edIcon = (cls) => el('i', { class: cls, 'aria-hidden': 'true' });

// ------------------------------------------------------------- saved state

// Words for a screen reader: moves made with the keyboard, a failed save.
function edAnnounce(text) {
  if (!ed.live) return;
  ed.live.textContent = '';
  ed.live.textContent = text;
}

// Called by edSubmit when a write starts and when it ends. A failed write
// redraws the editor, which shows the page as the agent still has it.
let edSaveTimer = 0;
function edSaveShown(error) {
  if (error) { edAnnounce(`Not saved: ${error}`); edBump(); render(); } else edDrawBar();
  clearTimeout(edSaveTimer);
  const wait = edSaves.settleIn(Date.now());
  if (wait > 0) edSaveTimer = setTimeout(edDrawBar, wait + 20);
}
function edSaveRetry() {
  const job = edSaves.takeFailed();
  if (job) edSubmit(job.change, job.opts); else edDrawBar();
}

function edSavePill() {
  const page = edStored();
  const d = EditorSave.describe({
    phase: edSaves.phase(Date.now()), error: edSaves.error, connected: !!state.connected,
    live: !!(page && ed.doc && page.id === ed.doc.active), panelOn: !!ed.open,
  });
  return el('div', { class: `ed-save ${d.kind}`, title: d.title },
    edIcon(d.icon),
    el('span', { class: 'ed-save-text', title: d.retry ? d.text : null }, d.text),
    d.retry ? el('button', { class: 'ed-save-btn', title: 'Send the change again', onclick: edSaveRetry }, 'Retry') : null,
    d.retry ? el('button', { class: 'ed-save-x', title: 'Dismiss', 'aria-label': 'Dismiss', onclick: () => { edSaves.dismiss(); edDrawBar(); } }, edIcon('fa-solid fa-xmark')) : null);
}

// ------------------------------------------------------------------ the bar

function edBar() {
  const z = EditorView.clampZoom(edPrefs.zoom);
  const zs = EditorView.ZOOMS;
  const pct = Math.round(z * 100);
  return el('div', { class: 'ed-bar', role: 'toolbar', 'aria-label': 'Editor' },
    edSavePill(),
    el('div', { class: 'ed-spacer' }),
    el('div', { class: 'ed-bar-group' },
      el('button', { class: 'ed-bar-btn', disabled: !ed.undo.length, title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: edUndo }, edIcon('fa-solid fa-rotate-left')),
      el('button', { class: 'ed-bar-btn', disabled: !ed.redo.length, title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', onclick: edRedo }, edIcon('fa-solid fa-rotate-right'))),
    el('div', { class: 'ed-bar-group', role: 'group', 'aria-label': 'Zoom' },
      el('button', { class: 'ed-bar-btn', disabled: z <= zs[0], title: 'Zoom out (Ctrl+Minus)', 'aria-label': 'Zoom out', onclick: () => edZoomBy(-1) }, edIcon('fa-solid fa-minus')),
      el('button', { class: 'ed-bar-btn ed-zoom-val', title: 'Fit the preview to its column (Ctrl+0)',
        'aria-label': pct === 100 ? 'Zoom: fit' : `Zoom ${pct} %. Press to fit.`, onclick: () => edSetZoom(1) }, EditorView.zoomLabel(z)),
      el('button', { class: 'ed-bar-btn', disabled: z >= zs[zs.length - 1], title: 'Zoom in (Ctrl+Plus)', 'aria-label': 'Zoom in', onclick: () => edZoomBy(1) }, edIcon('fa-solid fa-plus'))),
    el('div', { class: 'ed-bar-group' },
      el('button', {
        class: `ed-bar-btn ed-focus-btn${ed.focus ? ' on' : ''}`, 'aria-pressed': ed.focus ? 'true' : 'false',
        title: ed.focus ? 'Leave focus mode (Esc)' : 'Focus mode: only the editor (Ctrl+Shift+F)', 'aria-label': 'Focus mode',
        onclick: () => edSetFocus(!ed.focus),
      }, edIcon(ed.focus ? 'fa-solid fa-compress' : 'fa-solid fa-expand'),
      ed.focus ? el('span', {}, 'Exit focus') : null,
      ed.focus ? el('kbd', { class: 'ed-kbd' }, 'Esc') : null)));
}
function edDrawBar() { if (ed.parts.bar) patch(ed.parts.bar, edBar()); }

// Focus mode: the sidebar and the page header go, the editor gets the window.
// Not remembered: the app always opens with its sidebar.
function edSetFocus(on) {
  ed.focus = !!on;
  document.body.classList.toggle('ed-focus', ed.focus);
  edDrawBar();
  edFitSide();
  edAnnounce(ed.focus ? 'Focus mode on. Escape leaves it.' : 'Focus mode off.');
}

// -------------------------------------------------------------- page strip

function edStripFolded() { return EditorView.stripCollapsed(edPrefs, window.innerHeight); }
function edSetStripFolded(v) {
  edPrefs.stripCollapsed = !!v;
  edSavePrefs();
  edRebuild('pages');
  edFitSide();
  const b = ed.parts.pages.querySelector('.ed-fold');
  if (b) b.focus();
}

// Show on panel, the page's menu and the fold button: the end of the strip's
// header, and of the single row the strip folds to.
function edPageHeadActions(page, live) {
  const folded = edStripFolded();
  return [
    el('button', {
      class: `btn btn-small${live ? '' : ' btn-accent'}`, disabled: live || null,
      title: live ? 'This page is on the panel' : 'Make this the page the panel shows',
      onclick: () => edDeploy(page.id),
    }, icon(live ? 'fa-solid fa-circle-check' : 'fa-solid fa-upload', 'margin-right:6px'), live ? 'Live on panel' : 'Show on panel'),
    moreMenu(() => edPageActions(page.id, { menu: true }), { label: `More actions for page ${page.name}` }),
    el('button', {
      class: 'icon-btn ed-fold', 'aria-expanded': folded ? 'false' : 'true',
      title: folded ? 'Show the page strip' : 'Fold the page strip to one row',
      onclick: () => edSetStripFolded(!folded),
    }, edIcon(folded ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-up'), el('span', {}, folded ? 'Pages' : 'Fold')),
  ];
}

// The strip folded: the page's name, previous and next, and a menu of every
// page. No thumbnails, so no previews run while it is folded.
function edPagesSlim(doc, page, live) {
  const i = doc.pages.indexOf(page);
  const n = doc.pages.length;
  const go = (d) => edSelectPage(doc.pages[(i + d + n) % n].id);
  const menu = (e) => {
    const b = e.currentTarget;
    const r = b.getBoundingClientRect();
    contextMenu(r.left, r.bottom + 4, [
      ...doc.pages.map((p) => ({
        label: p.name, checked: p.id === page.id, hint: p.id === doc.active ? 'on the panel' : '',
        onclick: () => edSelectPage(p.id),
      })),
      'sep',
      { label: 'New page…', icon: 'fa-solid fa-plus', onclick: () => { ed.gallery = true; edBump(); render(); } },
    ], { focusBack: b, viaKeyboard: e.detail === 0, heading: 'Pages', label: 'Pages' });
  };
  return el('div', { class: 'ed-pages-wrap ed-pages-slim' },
    el('div', { class: 'ed-pages-head' },
      el('button', { class: 'icon-btn', disabled: n < 2 || null, title: 'Previous page (PgUp)', 'aria-label': 'Previous page', onclick: () => go(-1) }, edIcon('fa-solid fa-chevron-left')),
      el('button', { class: 'ed-slim-name', title: 'Choose a page', 'aria-haspopup': 'menu', onclick: menu },
        el('span', { class: 'ed-slim-title' }, page.name),
        el('span', { class: 'ed-dim' }, `${i + 1} / ${n}`),
        live ? el('span', { class: 'ed-live-chip' }, el('i'), 'LIVE') : null,
        edIcon('fa-solid fa-caret-down')),
      el('button', { class: 'icon-btn', disabled: n < 2 || null, title: 'Next page (PgDn)', 'aria-label': 'Next page', onclick: () => go(1) }, edIcon('fa-solid fa-chevron-right')),
      el('div', { class: 'ed-spacer' }),
      ...edPageHeadActions(page, live)));
}

// ----------------------------------------------------------- settings panel

function edApplyInspW() {
  const w = EditorView.inspectorWidth(edPrefs.inspW);
  ed.root.style.setProperty('--ed-insp-w', `${w}px`);
  if (ed.resizer) { ed.resizer.value = String(w); ed.resizer.setAttribute('aria-valuetext', `${w} px`); }
}

// The divider between the preview and the settings panel. A range input, so
// the keyboard works as on any slider (written right to left, so the left
// arrow moves the divider left); the pointer drags it like a window edge.
function edResizer() {
  const I = EditorView.INSP;
  const r = el('input', {
    type: 'range', class: 'ed-resizer', min: I.min, max: I.max, step: 10, value: EditorView.inspectorWidth(edPrefs.inspW),
    'aria-label': 'Width of the settings panel', title: 'Drag to resize the settings panel. Double-click for the usual width.',
  });
  // Within what the row can spare now, so the divider never moves without the panel.
  const set = (w, keep) => { edPrefs.inspW = EditorView.inspectorWidth(w, ed.side.closest('.ed-work').clientWidth); edApplyInspW(); if (keep) edSavePrefs(); };
  r.addEventListener('input', () => set(Number(r.value), false));
  r.addEventListener('change', () => set(Number(r.value), true));
  r.addEventListener('dblclick', () => set(I.def, true));
  r.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();   // the knob must not jump to the pointer
    const startX = e.clientX;
    const startW = ed.side.getBoundingClientRect().width;
    r.setPointerCapture(e.pointerId);
    ed.root.classList.add('ed-resizing');
    const move = (ev) => set(startW + (startX - ev.clientX), false);
    const up = () => {
      r.removeEventListener('pointermove', move);
      ed.root.classList.remove('ed-resizing');
      edSavePrefs();
    };
    r.addEventListener('pointermove', move);
    r.addEventListener('pointerup', up, { once: true });
    r.addEventListener('pointercancel', up, { once: true });
  });
  ed.resizer = r;
  return r;
}

// The settings panel ends at the bottom of the window, wherever the page is
// scrolled to. Asked for after a redraw, a scroll or a resize; one measure a frame.
let edFitQueued = false;
function edFitSide() {
  if (edFitQueued) return;
  edFitQueued = true;
  requestAnimationFrame(() => {
    edFitQueued = false;
    if (!ed.root.offsetParent) return;   // another page is showing
    const wrap = ed.side.parentElement;
    const room = Math.round(document.getElementById('main').getBoundingClientRect().bottom - wrap.getBoundingClientRect().top - 14);
    const h = Math.max(220, room);
    if (h !== ed.sideH) { ed.sideH = h; wrap.style.maxHeight = `${h}px`; }
  });
}

// Keyboard focus to the first control of the settings panel.
function edFocusInspector() {
  requestAnimationFrame(() => {
    ed.side.scrollTop = 0;
    const n = ed.side.querySelector('button:not(:disabled), input:not(:disabled), select, textarea');
    if (n) n.focus();
  });
}

// --------------------------------------------------------------------- zoom

function edApplyZoom() {
  const z = EditorView.clampZoom(edPrefs.zoom);
  ed.root.style.setProperty('--ed-zoom', String(z));
  ed.canvas.classList.toggle('zoomed', z > 1);
}

// at: a pointer event to keep the spot under it still; without one the
// middle of the view stays where it is.
function edSetZoom(z, at) {
  const next = EditorView.clampZoom(z);
  if (next === EditorView.clampZoom(edPrefs.zoom)) return;
  const c = ed.canvas;
  const stage = c.firstElementChild;
  const box = c.getBoundingClientRect();
  const was = { w: stage.offsetWidth, h: stage.offsetHeight, x: c.scrollLeft, y: c.scrollTop };
  edPrefs.zoom = next;
  edSavePrefs();
  edApplyZoom();
  c.scrollLeft = EditorView.zoomScroll({ scroll: was.x, size: was.w, next: stage.offsetWidth, view: c.clientWidth, at: at ? at.clientX - box.left : undefined });
  c.scrollTop = EditorView.zoomScroll({ scroll: was.y, size: was.h, next: stage.offsetHeight, view: c.clientHeight, at: at ? at.clientY - box.top : undefined });
  edDrawBar();
}
function edZoomBy(dir, at) { edSetZoom(EditorView.zoomStep(edPrefs.zoom, dir), at); }

// Scrolls a zoomed preview so the selected tile is in view.
function edRevealSel() {
  requestAnimationFrame(() => {
    const c = ed.canvas;
    const n = ed.overlay && ed.overlay.querySelector('.ed-tile.sel');
    if (!n || (c.scrollWidth <= c.clientWidth + 1 && c.scrollHeight <= c.clientHeight + 1)) return;
    const b = c.getBoundingClientRect();
    const r = n.getBoundingClientRect();
    const pad = 12;
    const right = b.left + c.clientWidth;
    const bottom = b.top + c.clientHeight;
    if (r.left < b.left + pad) c.scrollLeft -= b.left + pad - r.left; else if (r.right > right - pad) c.scrollLeft += r.right - right + pad;
    if (r.top < b.top + pad) c.scrollTop -= b.top + pad - r.top; else if (r.bottom > bottom - pad) c.scrollTop += r.bottom - bottom + pad;
  });
}

// ---------------------------------------------------------------- assembly

// Once, when the editor is built.
function edChromeInit() {
  const c = ed.canvas;
  ed.live = el('div', { class: 'ed-sr', 'aria-live': 'polite', role: 'status' });
  // What the keys do on the preview, for a screen reader (a text node, so it is translated).
  const help = el('div', { class: 'ed-sr', id: 'ed-keys-help' },
    'Arrow keys move the selected tile, Shift and the arrows resize it, Ctrl and the arrows select the next tile, Enter opens its settings.');
  ed.root.append(ed.live, help);
  edApplyInspW();
  edApplyZoom();

  document.getElementById('main').addEventListener('scroll', edFitSide, { passive: true });
  // A window made shorter or taller: the strip folds or opens when no choice
  // was made, and the settings panel is measured again.
  window.addEventListener('resize', () => {
    if (!ed.root.offsetParent) return;
    if (edStripFolded() !== !!ed.parts.pages.querySelector('.ed-pages-slim')) edRebuild('pages');
    edFitSide();
  });

  // A press on the preview gives it the keyboard, so the arrow keys act on
  // the tile just picked (and a field left behind commits what was typed).
  ed.overlay.addEventListener('pointerdown', () => ed.overlay.focus({ preventScroll: true }), true);

  // Ctrl + wheel zooms about the pointer. A touchpad sends many small steps:
  // they add up to one stop.
  let turned = 0;
  c.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    turned += e.deltaY;
    if (Math.abs(turned) < 50) return;
    const dir = turned < 0 ? 1 : -1;
    turned = 0;
    edZoomBy(dir, e);
  }, { passive: false });

  // A zoomed preview pans by its scroll bars, by the wheel, with the middle
  // button anywhere, or by dragging a spot where no tile is.
  c.addEventListener('pointerdown', (e) => {
    const canScroll = c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1;
    const onTile = !!e.target.closest('[data-tile], [data-remove], [data-handle]');
    const empty = e.button === 0 && !onTile && !!e.target.closest('.ed-overlay');
    if (!canScroll || !(e.button === 1 || empty)) return;
    if (e.button === 1) e.preventDefault();
    const from = { x: e.clientX, y: e.clientY, l: c.scrollLeft, t: c.scrollTop };
    c.setPointerCapture(e.pointerId);
    c.classList.add('panning');
    const move = (ev) => { c.scrollLeft = from.l - (ev.clientX - from.x); c.scrollTop = from.t - (ev.clientY - from.y); };
    const up = () => { c.removeEventListener('pointermove', move); c.classList.remove('panning'); };
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up, { once: true });
    c.addEventListener('pointercancel', up, { once: true });
  });
}

// On every redraw of the editor: what follows the page being edited.
function edChromeSync() {
  ed.canvas.classList.toggle('portrait', !!ed.portrait);
  ed.canvas.parentElement.classList.toggle('portrait', !!ed.portrait);
  edFitSide();
}
