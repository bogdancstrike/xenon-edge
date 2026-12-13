// EdgeLine: the Dashboard page, a layout editor for the panel's pages.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Modelled on how iCUE arranges widgets on the Edge: a categorised widget
// palette, a live picture of the panel where tiles are dragged, resized and
// snapped to a grid (never overlapping), and a panel of settings and
// personalisation for the selected tile. Pages come from a template gallery
// or start blank, and every change is undoable.
//
// The page being edited is the page on the panel, so every change shows on
// the glass as it is made. The agent owns pages.json; this page edits it
// through pages.set and redraws from what the agent answers.
//
// The editor's DOM is built once and kept: the window re-renders every page
// once a second, and rebuilding would drop a drag in progress and reload the
// preview. Sections are rebuilt only when the editor's own state changes.
'use strict';

const EW = window.EdgeWidgets;


const ed = {
  root: null, frame: null, overlay: null, frameReady: false,
  doc: null, session: 0, rev: 0, loading: false,
  sel: '', undo: [], redo: [], tab: 'widgets', lastSel: '',
  q: '', cat: 'all',
  drag: null, ghost: null,
  open: false, error: '', note: '',
  gallery: false, confirmDelete: false,
  // A widget picked in the list that is not on the page yet: its settings can
  // be read and set before it is added. { id: ED_DRAFT, plugin, props }
  draft: null,
  v: 1, drawn: 0, sentSensors: null, apps: null,
  parts: {},
};

const edClone = (o) => JSON.parse(JSON.stringify(o));
const ED_DRAFT = '~draft';
const edBump = () => { ed.v += 1; };
// The page as stored (always landscape).
function edStored() {
  if (!ed.doc) return null;
  // The page being edited need not be the one on the panel: pages are edited
  // in place and deployed with "Show on panel".
  return ed.doc.pages.find((p) => p.id === ed.editId) || ed.doc.pages.find((p) => p.id === ed.doc.active) || ed.doc.pages[0] || null;
}
// The page as edited: in the Portrait view, its portrait layout.
function edPage() {
  const p = edStored();
  return p && ed.portrait ? EW.portraitView(p) : p;
}
const edTile = () => { const p = edPage(); return p && p.tiles.find((t) => t.id === ed.sel); };

function edFlash(msg, isError) {
  if (window.UI && UI.toast) UI.toast(msg, { kind: isError ? 'error' : 'ok' });
  if (isError) ed.error = msg; else { ed.note = ''; return; }
  edBump();
  render();
  clearTimeout(edFlash.t);
  edFlash.t = setTimeout(() => { ed.note = ''; if (!isError) { edBump(); render(); } }, 2600);
}

// ------------------------------------------------------------- persistence

async function edLoad() {
  if (ed.loading || !state.connected) return;
  const session = ed.session;
  ed.loading = true;
  try {
    const d = await api.call('pages.get');
    if (session !== ed.session) return;
    edAccept(d);
    render();
    edMigrateLegacy(0);
  } catch { /* agent not up yet: the next render tries again */ }
  if (session === ed.session) ed.loading = false;
}

// Saves tiles from older templates as the plugins that replaced them, once
// the plugins have registered (they load a moment after the editor).
function edMigrateLegacy(attempt) {
  if (!ed.doc) return;
  const probe = edClone(ed.doc);
  if (EW.migrateDoc(probe) > 0) { edCommit((doc) => (EW.migrateDoc(doc) > 0 ? undefined : false), { noUndo: true }); return; }
  const legacy = (ed.doc.pages || []).some((p) => (p.tiles || []).some((t) => EW.LEGACY[t.plugin]));
  if (legacy && attempt < 5) setTimeout(() => edMigrateLegacy(attempt + 1), 2000);
}

// Serialize submissions. Capture the user's change at click time, then apply
// it to the latest revision. No retry may silently overwrite another writer.
let edWrites = Promise.resolve();
function edCommit(mutate, opts = {}) {
  if (!ed.doc) return Promise.resolve(false);
  const next = edClone(ed.doc);
  if (mutate(next) === false) return Promise.resolve(false);
  const change = PageHistory.delta(ed.doc, next);
  if (!change) return Promise.resolve(true);
  return edSubmit(change, opts);
}

function edSubmit(change, opts) {
  const session = ed.session;
  const submit = async () => {
    if (session !== ed.session || !ed.doc) return false;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const before = ed.doc;
        const doc = PageHistory.apply(before, change, opts.undo);
        let saved;
        try {
          saved = await api.call('pages.set', { doc, baseRev: ed.rev });
        } catch (err) {
          if (attempt || !/conflict/.test(err.message)) throw err;
          const fresh = await api.call('pages.get');
          if (session !== ed.session) return false;
          edAccept(fresh);
          continue;
        }
        if (session !== ed.session) return false;
        const { rev, ...after } = saved;
        const actual = PageHistory.delta(before, after);
        edAccept(saved);
        if (opts.history) {
          opts.history.pop();
          opts.target.push(change);
        } else if (!opts.noUndo && actual) {
          ed.undo.push(actual);
          if (ed.undo.length > 60) ed.undo.shift();
          ed.redo = [];
        }
        ed.error = '';
        edBump();
        render();
        return true;
      }
    } catch (err) {
      edFlash(`Not saved. ${err.message}`, true);
    }
    return false;
  };
  edWrites = edWrites.then(submit, submit);
  return edWrites;
}

function edUndo() {
  if (ed.undo.length) return edSubmit(ed.undo.at(-1), { undo: true, history: ed.undo, target: ed.redo });
}
function edRedo() {
  if (ed.redo.length) return edSubmit(ed.redo.at(-1), { history: ed.redo, target: ed.undo });
}

function edAccept(snapshot) {
  if (snapshot.rev < ed.rev) return;
  const { rev, ...doc } = snapshot;
  ed.rev = rev;
  ed.doc = doc;
  if (ed.sel && !edTile()) ed.sel = '';
  edBump();
}

// Inside edCommit's mutate: replace the document's contents in place.
function edReplace(target, source) {
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, edClone(source));
}

function edMutPage(fn) {
  return edCommit((doc) => {
    const id = edStored() ? edStored().id : doc.active;
    const p = doc.pages.find((x) => x.id === id);
    if (!p) return false;
    if (!ed.portrait) return fn(p, doc);
    // Portrait view: the change is made to the turned layout, then written
    // back (places into page.portrait, settings into the tiles).
    const view = EW.portraitView(p);
    const r = fn(view, doc);
    if (r === false) return false;
    for (const k of Object.keys(view)) {
      if (!['grid', 'tiles', 'hidden', '_portrait', 'portrait'].includes(k)) p[k] = view[k];
    }
    if (!EW.writePortrait(p, view)) {
      ed.error = 'There is no room for that widget on the landscape layout of this page.';
      return false;
    }
    return r;
  });
}

function edMutTile(id, fn) {
  // The draft is not on any page: it changes here, and nothing is saved.
  if (id === ED_DRAFT) {
    if (ed.draft) { fn(ed.draft, edPage()); edRebuild('inspector'); }
    return Promise.resolve(true);
  }
  return edMutPage((p) => {
    const t = p.tiles.find((x) => x.id === id);
    if (!t) return false;
    return fn(t, p);
  });
}

// --------------------------------------------------------------- geometry

function edGeom(page, widthPx) {
  const AB = EW.artboardOf(page);
  const k = widthPx / AB.w;
  const { cols, rows } = page.grid;
  const canvas = EW.isCanvas(page);
  const pad = canvas ? { x: 0, y: 0, gap: 0 } : { x: AB.padX, y: AB.padY, gap: AB.gap };
  const cw = canvas ? EW.CANVAS.unit : (AB.w - 2 * pad.x - (cols - 1) * pad.gap) / cols;
  const ch = canvas ? EW.CANVAS.unit : (AB.h - 2 * pad.y - (rows - 1) * pad.gap) / rows;
  return {
    k, cols, rows, canvas,
    rect: (x, y, w, h) => {
      const r = EW.tileRect(page, { x, y, w, h });
      return { left: r.left * k, top: r.top * k, width: r.width * k, height: r.height * k };
    },
    // The cell (or lattice unit) under a point, unclamped so a drag can
    // reach past the edge and be clamped by the caller.
    cellAt: (px, py) => ({
      x: Math.floor((px / k - pad.x + pad.gap / 2) / (cw + pad.gap)),
      y: Math.floor((py / k - pad.y + pad.gap / 2) / (ch + pad.gap)),
    }),
  };
}

const edDef = (t) => EW.registry[t.plugin];
function edSizeLimits(plugin) {
  return EW.sizeLimits(edPage(), plugin);
}

// Editor preferences that are not part of the page.
const edPrefs = (() => {
  try { return { snap: 2, guides: true, ...JSON.parse(localStorage.getItem('edgeline.editor') || '{}') }; }
  catch { return { snap: 2, guides: true }; }
})();
function edSavePrefs() { localStorage.setItem('edgeline.editor', JSON.stringify(edPrefs)); }

// How big the preview stage is drawn: a share of the room it has (0.35 to 1),
// so the page leaves space for the tabs below. Three presets in the strip's
// header, or drag the stage's corner.
const ED_STAGE_SIZES = [[0.5, 'S', 'Small preview'], [0.75, 'M', 'Medium preview'], [1, 'L', 'Large preview']];
function edStageScale() { const v = Number(edPrefs.stageScale); return v >= 0.35 && v <= 1 ? v : 1; }
function edApplyStageSize() {
  if (ed.root) ed.root.style.setProperty('--ed-stage-scale', String(edStageScale()));
}
function edSetStageSize(v, save = true) {
  edPrefs.stageScale = Math.round(Math.min(1, Math.max(0.35, v)) * 100) / 100;
  edApplyStageSize();
  if (save) { edSavePrefs(); edRebuild('pages'); }
}
function edStageSizeSeg() {
  const cur = edStageScale();
  return el('div', { class: 'seg seg-sm', role: 'group', 'aria-label': 'Preview size' },
    ...ED_STAGE_SIZES.map(([v, label, title]) => el('button', {
      class: `seg-btn${Math.abs(cur - v) < 0.02 ? ' on' : ''}`, title, 'aria-label': title,
      onclick: () => edSetStageSize(v),
    }, label)));
}
// The corner grip: drag to size the stage freely (it stays centred, so the
// width changes twice as fast as the pointer moves).
function edStageGrip() {
  const grip = el('div', { class: 'ed-stage-grip', title: 'Drag to resize the preview', 'aria-hidden': 'true' }, icon('fa-solid fa-up-right-and-down-left-from-center'));
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const stage = grip.parentElement;
    const room = stage.parentElement.clientWidth;
    const startW = stage.getBoundingClientRect().width;
    const startX = e.clientX;
    const full = startW / edStageScale();
    grip.setPointerCapture(e.pointerId);
    stage.classList.add('sizing');
    const move = (ev) => edSetStageSize((startW + (ev.clientX - startX) * 2) / Math.min(full, room), false);
    const up = () => {
      grip.removeEventListener('pointermove', move);
      stage.classList.remove('sizing');
      edSavePrefs(); edRebuild('pages');
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  });
  return grip;
}

function edNewId(page, plugin) {
  let n = 1;
  while (page.tiles.some((t) => t.id === `${plugin}-${n}`)) n++;
  return `${plugin}-${n}`;
}

// Adds a widget: at (x, y) when given and free, else the first free spot at
// its default size, else its smallest.
function edAddWidget(plugin, at, props) {
  const page = edPage();
  if (!page) return;
  // Settings chosen in the list before adding go with the new tile.
  if (!props && ed.draft && ed.draft.plugin === plugin) props = ed.draft.props;
  const lim = edSizeLimits(plugin);
  const sizes = [lim.def, lim.min];
  let spot = null;
  let size = null;
  for (const [w, h] of sizes) {
    const cand = at ? { id: '', x: Math.max(0, Math.min(at.x, page.grid.cols - w)), y: Math.max(0, Math.min(at.y, page.grid.rows - h)), w, h } : null;
    if (cand && !EW.overlaps(page, cand)) { spot = cand; size = [w, h]; break; }
    const free = EW.findSpot(page, w, h);
    if (free && !at) { spot = free; size = [w, h]; break; }
  }
  if (!spot && at) {
    for (const [w, h] of sizes) { const free = EW.findSpot(page, w, h); if (free) { spot = free; size = [w, h]; break; } }
  }
  if (!spot) { edFlash('No room for that on this page: make space, shrink a tile, or use a finer grid.', true); return; }
  let newId = '';
  edMutPage((p) => {
    newId = edNewId(p, plugin);
    p.tiles.push({ id: newId, plugin, x: spot.x, y: spot.y, w: size[0], h: size[1], props: edClone(props || {}) });
  }).then((ok) => { if (ok) { ed.sel = newId; ed.draft = null; edBump(); render(); } });
}

// A click on a widget in the list opens its settings; it does not add it
// (that is a drag onto the panel, or Add widget from the panel's menu).
// One already on this page is selected, and another click moves to the next
// one; one that is not gets a draft whose settings can be set first.
function edOpenWidget(plugin) {
  const page = edPage();
  const mine = ((page && page.tiles) || []).filter((t) => t.plugin === plugin);
  if (mine.length) {
    const i = mine.findIndex((t) => t.id === ed.sel);
    ed.sel = mine[(i + 1) % mine.length].id;
    ed.draft = null;
  } else {
    ed.sel = '';
    if (!ed.draft || ed.draft.plugin !== plugin) ed.draft = { id: ED_DRAFT, plugin, props: {} };
  }
  ed.tab = 'inspect';
  edBump();
  render();
}

function edDeleteTile(id) {
  edMutPage((p) => { p.tiles = p.tiles.filter((t) => t.id !== id); });
  if (ed.sel === id) ed.sel = '';
}

function edDuplicateTile(id) {
  const page = edPage();
  const t = page && page.tiles.find((x) => x.id === id);
  if (!t) return;
  const spot = EW.isCanvas(page)
    ? { x: Math.min(page.grid.cols - t.w, t.x + 3), y: Math.min(page.grid.rows - t.h, t.y + 3) }
    : EW.findSpot(page, t.w, t.h);
  if (!spot) { edFlash('No free space the same size for a copy.', true); return; }
  let newId = '';
  edMutPage((p) => {
    newId = edNewId(p, t.plugin);
    p.tiles.push({ ...edClone(t), id: newId, x: spot.x, y: spot.y });
  }).then((ok) => { if (ok) { ed.sel = newId; edBump(); render(); } });
}

// On a canvas, a tile's place in the list is its layer: last is on top.
function edLayer(id, where) {
  const page = edPage();
  if (!page || !EW.isCanvas(page)) return;
  edMutPage((p) => {
    const i = p.tiles.findIndex((t) => t.id === id);
    if (i < 0) return false;
    const j = where === 'front' ? p.tiles.length - 1 : where === 'back' ? 0
      : where === 'up' ? Math.min(p.tiles.length - 1, i + 1) : Math.max(0, i - 1);
    if (i === j) return false;
    const [t] = p.tiles.splice(i, 1);
    p.tiles.splice(j, 0, t);
  });
}

// Switches the page between grid and canvas, keeping tiles where they were.
function edSetLayout(layout) {
  const page = edPage();
  if (!page || (layout === 'canvas') === EW.isCanvas(page)) return;
  const { page: conv, dropped } = EW.convertPage(page, layout);
  if (dropped.length && !ed.confirmLayout) {
    ed.confirmLayout = true;
    edFlash(`${dropped.length} overlapping tile${dropped.length === 1 ? '' : 's'} will not fit the grid and would be removed. Click Grid again to go ahead, or Undo after.`, true);
    setTimeout(() => { ed.confirmLayout = false; }, 5000);
    return;
  }
  ed.confirmLayout = false;
  edMutPage((p) => { edReplace(p, conv); });
  if (dropped.some((t) => t.id === ed.sel)) ed.sel = '';
}

// ------------------------------------------------------------ the preview

function edPost(msg) {
  if (ed.frame && ed.frame.contentWindow && ed.frameReady) ed.frame.contentWindow.postMessage(msg, '*');
}

// Desktop-control tiles (Wi-Fi, volume, services, ...) draw real readings in
// the preview too: the agent's snapshot of every domain, refreshed while the
// editor is open and the page being edited has such a tile. Taps in the
// preview never act (the preview's act() is a no-op).
let edSystemTimer = 0;
async function edPushSystem() {
  const page = edPage();
  const wants = page ? EW.pageSystem(page) : [];
  if (!wants.length || state.tab !== 'dashboard' || !ed.frameReady) return;
  try {
    const system = await api.call('system.status');
    const notes = wants.includes('notifications') ? await api.call('notifications.list').catch(() => null) : undefined;
    const activity = wants.includes('activity') ? await api.call('activity.get', { days: 7 }).catch(() => null) : undefined;
    edPost({ type: 'state', system, ...(notes ? { notes } : {}), ...(activity ? { activity } : {}) });
  } catch { /* no agent: the tiles say "Reading…" */ }
}
function edSystemTick() {
  clearTimeout(edSystemTimer);
  edPushSystem().finally(() => { edSystemTimer = setTimeout(edSystemTick, 4000); });
}
edSystemTick();
function edSyncPreview(force) {
  const page = edPage();
  const fresh = state.sensors !== ed.sentSensors;
  if (!force && !fresh) return;
  ed.sentSensors = state.sensors;
  edPost({ type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: fresh,
    ddc: state.ddcRaw || null, profiles: ed.profiles || null, plugins: EW.pluginFrames.list, providers: edProviders });
}

// Provider topics (Discord) for plugin tiles in the previews.
const edProviders = {};
api.onProviderTopic((m) => {
  if (!m || !m.topic) return;
  edProviders[m.topic] = m.data;
  edPost({ type: 'state', providers: { [m.topic]: m.data } });
});
for (const topic of window.EdgeWidgets.pluginFrames.providerTopics) api.providerState(topic).then((d) => { if (d) edProviders[topic] = d; }).catch(() => {});

window.addEventListener('message', (e) => {
  const m = e.data || {};
  // Any preview (the stage or a thumbnail) may ask for an icon.
  if (m.type === 'need-icon' && e.source && typeof m.key === 'string') {
    const src = e.source;
    api.launcherIcon(m.key).then((data) => { if (data) src.postMessage({ type: 'state', icons: { [m.key]: data } }, '*'); }).catch(() => {});
    return;
  }
  // Plugin tiles in a preview ask through the preview page. Only our own
  // previews (top-level frames here) may relay: a plugin's frame nested inside
  // one can post to this window too, and must not speak for other plugins.
  if (m.type === 'plugin-rpc' && e.source) {
    const ours = [...document.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source && /dashboard\.html\?preview/.test(f.src));
    if (!ours) return;
    const src = e.source;
    api.pluginRpc(String(m.id || ''), String(m.tile || ''), String(m.op || ''), m.args || {})
      .then((result) => src.postMessage({ type: 'plugin-reply', rid: m.rid, result }, '*'))
      .catch((err) => src.postMessage({ type: 'plugin-reply', rid: m.rid, result: { ok: false, error: err.message } }, '*'));
    return;
  }
  // Web data and weather: answered for any of our previews (the stage and the
  // gallery thumbnails), to the frame that asked.
  if ((m.type === 'need-feed' || m.type === 'need-weather') && e.source) {
    const ours = [...document.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source && /dashboard\.html\?preview/.test(f.src));
    if (!ours) return;
    const src = e.source;
    if (m.type === 'need-feed') {
      api.feed(String(m.name || ''), m.params || {}).then((value) => src.postMessage({ type: 'state', feeds: { [m.key]: value } }, '*')).catch(() => {});
    } else {
      const key = `${(m.city || '').trim().toLowerCase()}|${m.units}`;
      api.weather({ city: m.city, units: m.units }).then((value) => src.postMessage({ type: 'state', weather: { [key]: value } }, '*')).catch(() => {});
    }
    return;
  }
  if (!ed.frame || e.source !== ed.frame.contentWindow) return;
  if (m.type === 'preview-ready') { ed.frameReady = true; edSyncPreview(true); edPushSystem(); }
});

// ------------------------------------------------------------- the overlay

const ED_HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

function edSizeText(page, t) {
  return EW.isCanvas(page) ? `${t.w * EW.CANVAS.unit}×${t.h * EW.CANVAS.unit}` : `${t.w}×${t.h}`;
}

function edDrawOverlay() {
  const ov = ed.overlay;
  const page = edPage();
  if (!ov || !page || ed.drag) return;
  const g = edGeom(page, ov.clientWidth || 1);
  ov.classList.toggle('canvas', g.canvas);
  // The lattice on a canvas is drawn by CSS: its pitch is the snap step.
  ov.style.setProperty('--lattice', `${edPrefs.snap * EW.CANVAS.unit * g.k}px`);
  const kids = [];
  if (!g.canvas) {
    for (let y = 0; y < g.rows; y++)
      for (let x = 0; x < g.cols; x++) {
        const r = g.rect(x, y, 1, 1);
        kids.push(el('div', { class: 'ed-cell', style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px` }));
      }
  }
  for (const t of page.tiles) {
    const r = g.rect(t.x, t.y, t.w, t.h);
    const def = edDef(t);
    const sel = t.id === ed.sel;
    kids.push(el('div', {
      class: `ed-tile${sel ? ' sel' : ''}${def ? '' : ' missing'}`,
      'data-tile': t.id,
      style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`,
    },
      el('div', { class: 'ed-tag' }, def ? def.name : (EW.PLUGIN_NAMES[t.plugin] || t.plugin), el('span', {}, ` ${edSizeText(page, t)}`)),
      ...(sel ? ED_HANDLES.map((d) => el('div', { class: `ed-handle ${d}`, 'data-handle': d })) : []),
      sel ? el('button', { class: 'ed-x', title: 'Remove (Delete)', 'data-remove': t.id }, '✕') : null));
  }
  ov.replaceChildren(...kids);
}

// Alignment guides while dragging on a canvas: the lines a tile snapped to.
function edGuides(lines) {
  for (const n of ed.overlay.querySelectorAll('.ed-guide')) n.remove();
  const page = edPage();
  const g = edGeom(page, ed.overlay.clientWidth);
  const u = EW.CANVAS.unit * g.k;
  for (const ln of lines) {
    ed.overlay.append(el('div', {
      class: `ed-guide ${ln.axis}`,
      style: ln.axis === 'v' ? `left:${ln.at * u}px` : `top:${ln.at * u}px`,
    }));
  }
}

// Snaps a canvas rect: to the lattice, then (within a few units) to the
// panel's edges and centre and to other tiles' edges, centres and a neat
// gutter beside them. Returns the rect and the guide lines it used.
function edSnap(page, cand, mode, free) {
  const step = edPrefs.snap;
  const q = (v) => Math.round(v / step) * step;
  const out = { ...cand };
  const lines = [];
  if (free) return { rect: out, lines };
  const GUT = 2;   // 16 px, the gap a grid page leaves between tiles
  const xs = [0, page.grid.cols, page.grid.cols / 2];
  const ys = [0, page.grid.rows, page.grid.rows / 2];
  if (edPrefs.guides) {
    for (const t of page.tiles) {
      if (t.id === cand.id) continue;
      xs.push(t.x, t.x + t.w, t.x + t.w / 2, t.x - GUT, t.x + t.w + GUT);
      ys.push(t.y, t.y + t.h, t.y + t.h / 2, t.y - GUT, t.y + t.h + GUT);
    }
  }
  const TH = 3;
  const near = (vals, targets) => {
    let best = null;
    for (const [v, k] of vals)
      for (const tg of targets) {
        const d = tg - v;
        if (Math.abs(d) <= TH && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: tg, k };
      }
    return best;
  };
  if (mode === 'move') {
    out.x = q(out.x); out.y = q(out.y);
    const bx = near([[out.x, 'l'], [out.x + out.w, 'r'], [out.x + out.w / 2, 'c']], xs);
    if (bx) { out.x = Math.round(out.x + bx.d); lines.push({ axis: 'v', at: bx.at }); }
    const by = near([[out.y, 't'], [out.y + out.h, 'b'], [out.y + out.h / 2, 'c']], ys);
    if (by) { out.y = Math.round(out.y + by.d); lines.push({ axis: 'h', at: by.at }); }
  } else {
    if (mode.includes('e')) {
      let r = q(out.x + out.w);
      const b = near([[r, 'r']], xs); if (b) { r = Math.round(r + b.d); lines.push({ axis: 'v', at: b.at }); }
      out.w = r - out.x;
    }
    if (mode.includes('w')) {
      const r = out.x + out.w;
      let l = q(out.x);
      const b = near([[l, 'l']], xs); if (b) { l = Math.round(l + b.d); lines.push({ axis: 'v', at: b.at }); }
      out.x = l; out.w = r - l;
    }
    if (mode.includes('s')) {
      let bt = q(out.y + out.h);
      const b = near([[bt, 'b']], ys); if (b) { bt = Math.round(bt + b.d); lines.push({ axis: 'h', at: b.at }); }
      out.h = bt - out.y;
    }
    if (mode.includes('n')) {
      const bt = out.y + out.h;
      let tp = q(out.y);
      const b = near([[tp, 't']], ys); if (b) { tp = Math.round(tp + b.d); lines.push({ axis: 'h', at: b.at }); }
      out.y = tp; out.h = bt - tp;
    }
  }
  return { rect: out, lines };
}

function edGhost(cand, ok) {
  const page = edPage();
  if (!ed.ghost) { ed.ghost = el('div', { class: 'ed-ghost' }); ed.overlay.append(ed.ghost); }
  const g = edGeom(page, ed.overlay.clientWidth);
  const r = g.rect(cand.x, cand.y, cand.w, cand.h);
  Object.assign(ed.ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  ed.ghost.classList.toggle('bad', !ok);
}
function edClearGhost() { if (ed.ghost) ed.ghost.remove(); ed.ghost = null; }

function edLocal(e) {
  const b = ed.overlay.getBoundingClientRect();
  return { px: e.clientX - b.left, py: e.clientY - b.top };
}

function edPointerDown(e) {
  const page = edPage();
  if (!page || e.button !== 0) return;
  const rm = e.target.closest('[data-remove]');
  if (rm) { edDeleteTile(rm.dataset.remove); return; }
  const tileEl = e.target.closest('[data-tile]');
  if (!tileEl) {
    if (ed.sel) { ed.sel = ''; edBump(); render(); }
    return;
  }
  const t = page.tiles.find((x) => x.id === tileEl.dataset.tile);
  if (!t) return;
  if (ed.sel !== t.id) { ed.sel = t.id; edBump(); render(); }
  const g = edGeom(page, ed.overlay.clientWidth);
  const { px, py } = edLocal(e);
  const c = g.cellAt(px, py);
  const handle = e.target.closest('[data-handle]');
  ed.drag = { mode: handle ? handle.dataset.handle : 'move', tile: edClone(t), dx: c.x - t.x, dy: c.y - t.y, cand: { ...t }, moved: false };
  ed.overlay.setPointerCapture(e.pointerId);
  ed.overlay.classList.add('dragging');
  e.preventDefault();
}

function edPointerMove(e) {
  const d = ed.drag;
  if (!d) return;
  const page = edPage();
  const g = edGeom(page, ed.overlay.clientWidth);
  const { px, py } = edLocal(e);
  const c = g.cellAt(px, py);
  const t = d.tile;
  const lim = edSizeLimits(t.plugin);
  let cand;
  if (d.mode === 'move') {
    cand = { ...t, x: c.x - d.dx, y: c.y - d.dy };
  } else {
    let { x, y, w, h } = t;
    if (d.mode.includes('e')) w = c.x - t.x + 1;
    if (d.mode.includes('s')) h = c.y - t.y + 1;
    if (d.mode.includes('w')) { x = c.x; w = t.x + t.w - c.x; }
    if (d.mode.includes('n')) { y = c.y; h = t.y + t.h - c.y; }
    cand = { ...t, x, y, w, h };
  }
  let lines = [];
  if (g.canvas) {
    const snapped = edSnap(page, cand, d.mode, e.altKey);
    cand = snapped.rect;
    lines = snapped.lines;
  }
  // Size limits, then the page's bounds; a resize from the left or top
  // keeps the opposite edge where it was.
  const clampW = Math.max(lim.min[0], Math.min(lim.max[0], cand.w));
  const clampH = Math.max(lim.min[1], Math.min(lim.max[1], cand.h));
  if (d.mode.includes('w')) cand.x = cand.x + cand.w - clampW;
  if (d.mode.includes('n')) cand.y = cand.y + cand.h - clampH;
  cand.w = clampW; cand.h = clampH;
  if (d.mode === 'move') {
    cand.x = Math.max(0, Math.min(g.cols - cand.w, cand.x));
    cand.y = Math.max(0, Math.min(g.rows - cand.h, cand.y));
  } else {
    if (cand.x < 0) { cand.w += cand.x; cand.x = 0; }
    if (cand.y < 0) { cand.h += cand.y; cand.y = 0; }
    cand.w = Math.min(cand.w, g.cols - cand.x);
    cand.h = Math.min(cand.h, g.rows - cand.y);
  }
  d.moved = d.moved || cand.x !== t.x || cand.y !== t.y || cand.w !== t.w || cand.h !== t.h;
  d.cand = cand;
  d.ok = cand.w >= lim.min[0] && cand.h >= lim.min[1] && !EW.overlaps(page, cand);
  if (d.moved) {
    edGhost(cand, d.ok);
    if (g.canvas) edGuides(lines);
    if (ed.ghost) ed.ghost.dataset.size = edSizeText(page, cand);
  }
}

function edPointerUp() {
  const d = ed.drag;
  if (!d) return;
  ed.drag = null;
  ed.overlay.classList.remove('dragging');
  edClearGhost();
  edGuides([]);
  if (d.moved && d.ok) {
    const { x, y, w, h } = d.cand;
    edMutTile(d.tile.id, (t) => { Object.assign(t, { x, y, w, h }); });
  } else {
    if (d.moved) edFlash('That spot is taken: tiles cannot overlap.', true);
    edDrawOverlay();
  }
}

function edDragOver(e) {
  const plugin = ed.paletteDrag;
  if (!plugin) return;
  e.preventDefault();
  const page = edPage();
  const g = edGeom(page, ed.overlay.clientWidth);
  const { px, py } = edLocal(e);
  const c = g.cellAt(px, py);
  const lim = edSizeLimits(plugin);
  let cand = null;
  for (const [w, h] of [lim.def, lim.min]) {
    let x = Math.max(0, Math.min(g.cols - w, c.x - Math.floor(w / 2)));
    let y = Math.max(0, Math.min(g.rows - h, c.y - Math.floor(h / 2)));
    if (g.canvas) {
      const sn = edSnap(page, { id: '', x, y, w, h }, 'move', e.altKey).rect;
      x = Math.max(0, Math.min(g.cols - w, sn.x)); y = Math.max(0, Math.min(g.rows - h, sn.y));
    }
    cand = { id: '', x, y, w, h };
    if (!EW.overlaps(page, cand)) break;
  }
  ed.dropAt = cand;
  edGhost(cand, !EW.overlaps(page, cand));
}

function edDrop(e) {
  const plugin = ed.paletteDrag;
  ed.paletteDrag = '';
  edClearGhost();
  if (!plugin) return;
  e.preventDefault();
  edAddWidget(plugin, ed.dropAt);
}

document.addEventListener('keydown', (e) => {
  if (state.tab !== 'dashboard' || !ed.doc) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) return;
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'PageDown' || e.key === 'PageUp') {
    e.preventDefault();
    const i = ed.doc.pages.indexOf(edStored());
    const n = ed.doc.pages.length;
    edSelectPage(ed.doc.pages[(i + (e.key === 'PageDown' ? 1 : -1) + n) % n].id);
    return;
  }
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); edUndo(); return; }
  if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); edRedo(); return; }
  const t = edTile();
  if (!t) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edDeleteTile(t.id); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); edDuplicateTile(t.id); return; }
  if (e.key === 'Escape') { ed.sel = ''; edBump(); render(); return; }
  if (e.key === ']' || e.key === '[') { e.preventDefault(); edLayer(t.id, e.key === ']' ? 'front' : 'back'); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir) {
    e.preventDefault();
    const page = edPage();
    const k = EW.isCanvas(page) ? edPrefs.snap : 1;
    const step = [dir[0] * k, dir[1] * k];
    const cand = e.shiftKey
      ? { ...t, w: t.w + step[0], h: t.h + step[1] }
      : { ...t, x: t.x + step[0], y: t.y + step[1] };
    const lim = edSizeLimits(t.plugin);
    if (cand.w < lim.min[0] || cand.h < lim.min[1] || cand.w > lim.max[0] || cand.h > lim.max[1]) return;
    if (!EW.overlaps(page, cand)) edMutTile(t.id, (x) => { Object.assign(x, { x: cand.x, y: cand.y, w: cand.w, h: cand.h }); });
  }
});

// ----------------------------------------------------------------- sections

async function toggleDashboard() {
  ed.error = '';
  try {
    // Decide from the main process's view, not ours: the window can also be
    // opened from the tray, a gesture, Alt+` or --restore. And never flip
    // after the await: main sends dashboard-status before the reply arrives.
    const cur = await api.dashboardState().catch(() => ({ open: ed.open }));
    const want = !cur.open;
    const r = await api.dashboard(want);
    if (!r.ok) { ed.error = r.error || 'could not toggle the dashboard window'; render(); return; }
    ed.open = typeof r.open === 'boolean' ? r.open : want;
  } catch (err) {
    ed.error = err.message;
  }
  edBump();
  render();
}
// The old name, still called by app.js when the window reports its state.
const dashUi = { get open() { return ed.open; }, set open(v) { ed.open = v; edBump(); } };

function edHeader() {
  const panel = state.app.panel;
  const where = !panel ? '' : panel.isEdge && panel.area === 'full' ? 'on the panel · touch belongs to the dashboard'
    : panel.area === 'window' ? 'in a window' : `on ${panel.isEdge ? 'the Edge' : panel.label}`;
  return el('div', { class: 'ed-header' },
    el('div', { class: 'page-title' }, 'Dashboard'),
    el('button', {
      class: `toggle lg${ed.open ? ' on' : ''}`, disabled: !panel || !state.connected,
      role: 'switch', 'aria-checked': ed.open ? 'true' : 'false', 'aria-label': 'Dashboard on the panel',
      title: 'Show the dashboard (Alt+`)', onclick: toggleDashboard,
    }, el('div', { class: 'knob' })),
    el('div', { class: 'ed-sub' },
      !panel ? 'no screen to show it on' : ed.open ? where : 'off · Alt+` shows it',
      el('button', { class: 'ed-screen-link', title: 'Choose the screen for the dashboard', onclick: () => setTab('settings') },
        icon('fa-solid fa-display', 'margin-right:5px'), panel ? (panel.isEdge ? 'XENEON EDGE' : panel.label) + (panel.area === 'window' ? ' · window' : panel.area !== 'full' ? ` · ${panel.area} strip` : '') : 'choose screen')),
    el('div', { class: 'ed-spacer' }),
    el('button', { class: 'icon-btn ed-hist', disabled: !ed.undo.length, title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: edUndo },
      icon('fa-solid fa-rotate-left')),
    el('button', { class: 'icon-btn ed-hist', disabled: !ed.redo.length, title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', onclick: edRedo },
      icon('fa-solid fa-rotate-right')));
}

// Live thumbnails of every page, kept across rebuilds (one small preview
// each) and fed whenever the pages change.
const edThumbs = new Map();
function edThumb(page) {
  let t = edThumbs.get(page.id);
  if (!t) {
    const frame = el('iframe', { class: 'ed-thumb-frame', src: 'dashboard.html?preview', tabindex: '-1' });
    t = { frame, ready: false, sent: null };
    frame.addEventListener('load', () => { t.ready = true; t.sent = null; edFeedThumbs(); });
    edThumbs.set(page.id, t);
  }
  return t;
}
function edFeedThumbs() {
  if (!ed.doc) return;
  for (const page of ed.doc.pages) {
    const t = edThumbs.get(page.id);
    if (!t || !t.ready || !t.frame.contentWindow) continue;
    const key = JSON.stringify(page);
    if (t.sent === key) continue;
    t.sent = key;
    t.frame.contentWindow.postMessage({ type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: true, plugins: EW.pluginFrames.list }, '*');
  }
  for (const id of [...edThumbs.keys()]) if (!ed.doc.pages.some((p) => p.id === id)) edThumbs.delete(id);
}

// Bring an item of a sideways strip into view by scrolling the strip only:
// scrollIntoView would also move the window up and down.
function edRevealSideways(item) {
  let strip = item.parentElement;
  while (strip && strip.scrollWidth <= strip.clientWidth + 1) strip = strip.parentElement;
  if (!strip || strip.tagName === 'MAIN' || strip === document.body) return;
  const s = strip.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  const pad = 24;
  if (r.left < s.left) strip.scrollBy({ left: r.left - s.left - pad, behavior: 'smooth' });
  else if (r.right > s.right) strip.scrollBy({ left: r.right - s.right + pad, behavior: 'smooth' });
}

function edSelectPage(id) {
  if (!ed.doc.pages.some((p) => p.id === id)) return;
  ed.editId = id;
  ed.sel = '';
  ed.confirmDelete = false;
  edBump();
  render();
  requestAnimationFrame(() => {
    const card = ed.parts.pages && ed.parts.pages.querySelector(`[data-page="${id}"]`);
    if (card) edRevealSideways(card);
  });
}

async function edDeploy(id) {
  const ok = await edCommit((x) => { x.active = id; }, { noUndo: true });
  if (!ok) return;
  const name = (ed.doc.pages.find((p) => p.id === id) || {}).name || 'This page';
  edFlash(ed.open ? `${name} is on the panel.` : `${name} is now the panel's page. Turn the dashboard on (or press Alt+\`) to see it.`);
}

// What can be done to one page: the strip's right-click menu and the page
// ⋯ menu share this list. Actions work on the page given, not only the one
// being edited.
function edPageActions(id, opts = {}) {
  const doc = ed.doc;
  const idx = doc.pages.findIndex((p) => p.id === id);
  const page = doc.pages[idx];
  if (!page) return [];
  const live = doc.active === id;
  const editing = edStored() && edStored().id === id;
  const move = (d) => edCommit((x) => {
    const i = x.pages.findIndex((p) => p.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= x.pages.length) return false;
    [x.pages[i], x.pages[j]] = [x.pages[j], x.pages[i]];
  });
  const duplicate = () => {
    let newId = '';
    edCommit((x) => {
      const src = x.pages.find((p) => p.id === id);
      if (!src || x.pages.length >= EW.MAX_PAGES) return false;
      const ids = x.pages.map((p) => p.id);
      newId = `${src.id}-copy`.slice(0, 28);
      for (let n = 2; ids.includes(newId); n++) newId = `${src.id.slice(0, 24)}-${n}`;
      x.pages.splice(x.pages.indexOf(src) + 1, 0, { ...edClone(src), id: newId, name: `${src.name} copy`.slice(0, 32) });
      // the copy joins every profile the original is in, right after it
      for (const pr of x.profiles || []) { const k = pr.pages.indexOf(id); if (k >= 0) pr.pages.splice(k + 1, 0, newId); }
    }).then((ok) => { if (ok) edSelectPage(newId); });
  };
  const remove = () => {
    if (!confirm(`Delete the page "${page.name}" and its ${page.tiles.length} widget${page.tiles.length === 1 ? '' : 's'}? Undo brings it back.`)) return;
    const next = doc.pages[idx + 1] || doc.pages[idx - 1];
    edCommit((x) => {
      const i = x.pages.findIndex((p) => p.id === id);
      if (i < 0) return false;
      x.pages.splice(i, 1);
      if (x.active === id) x.active = next.id;
      for (const pr of x.profiles || []) pr.pages = pr.pages.filter((p) => p !== id);
    }).then(() => { if (editing) edSelectPage(next.id); });
  };
  const rename = () => {
    if (!editing) edSelectPage(id);
    ed.tab = 'page'; edBump(); render();
    setTimeout(() => { const i = document.querySelector('.ed-name-input'); if (i) { i.focus(); i.select(); } }, 80);
  };
  const profiles = doc.profiles || [];
  const inProfiles = profiles.filter((pr) => pr.pages.includes(id));
  return [
    opts.menu ? null : { label: editing ? 'Editing this page' : 'Edit', icon: 'fa-solid fa-pen-to-square', disabled: editing, onclick: () => edSelectPage(id) },
    opts.menu ? null : { label: live ? 'On the panel now' : 'Show on panel', icon: live ? 'fa-solid fa-circle-check' : 'fa-solid fa-upload', disabled: live, onclick: () => edDeploy(id) },
    opts.menu ? null : 'sep',
    { label: 'Rename…', icon: 'fa-solid fa-i-cursor', onclick: rename },
    { label: 'Duplicate', icon: 'fa-regular fa-copy', disabled: doc.pages.length >= EW.MAX_PAGES, onclick: duplicate },
    { label: 'Add to profile…', icon: 'fa-solid fa-layer-group', hint: inProfiles.length ? `in ${inProfiles.length}` : '',
      onclick: (e) => setTimeout(() => edProfilePicker(id, e), 0) },
    'sep',
    { label: 'Move left', icon: 'fa-solid fa-arrow-left', disabled: idx <= 0, onclick: () => move(-1) },
    { label: 'Move right', icon: 'fa-solid fa-arrow-right', disabled: idx >= doc.pages.length - 1, onclick: () => move(1) },
    'sep',
    { label: 'Export skin…', icon: 'fa-solid fa-file-export', onclick: () => edSkinExport(page) },
    opts.menu ? { label: 'Import skin…', icon: 'fa-solid fa-file-import', onclick: () => edSkinImport() } : null,
    opts.menu ? 'sep' : null,
    { label: doc.pages.length < 2 ? 'Delete (the last page stays)' : 'Delete page…', icon: 'fa-regular fa-trash-can', danger: true, disabled: doc.pages.length < 2, onclick: remove },
  ];
}

// The profiles a page belongs to, ticked; a click adds it or takes it out.
// The menu stays at the same spot as the one it came from.
function edProfilePicker(id, e) {
  const doc = ed.doc;
  const page = doc.pages.find((p) => p.id === id);
  if (!page) return;
  const last = (window.__edMenuAt || null);
  const at = e && e.clientX ? { x: e.clientX, y: e.clientY } : last || { x: innerWidth / 2, y: innerHeight / 3 };
  const toggle = (prId) => edCommit((x) => {
    const pr = (x.profiles || []).find((p) => p.id === prId);
    if (!pr) return false;
    const k = pr.pages.indexOf(id);
    if (k >= 0) { if (pr.pages.length < 2) return false; pr.pages.splice(k, 1); } else pr.pages.push(id);
  }, { noUndo: true }).then((ok) => {
    const pr = (ed.doc.profiles || []).find((p) => p.id === prId);
    if (ok && pr) edFlash(pr.pages.includes(id) ? `"${page.name}" added to ${pr.name}.` : `"${page.name}" taken out of ${pr.name}.`);
  });
  const newOne = () => {
    const taken = (doc.profiles || []).map((p) => p.id);
    const name = page.name.slice(0, 28);
    const pid = EW.profileId(name, taken);
    const i = taken.length;
    edCommit((x) => {
      if (!Array.isArray(x.profiles)) x.profiles = [];
      if (x.profiles.length >= EW.MAX_PROFILES) return false;
      x.profiles.push({ id: pid, name, icon: EW.PROFILE_ICONS[i % EW.PROFILE_ICONS.length], color: EW.PROFILE_COLORS[i % EW.PROFILE_COLORS.length], enabled: true, pages: [id], picture: '' });
    }, { noUndo: true }).then((ok) => { if (ok) edFlash(`New profile "${name}" with this page. Add more pages on the Profiles page.`); });
  };
  const items = (doc.profiles || []).map((pr) => {
    const has = pr.pages.includes(id);
    return { label: pr.name, checked: has, disabled: has && pr.pages.length < 2,
      hint: has && pr.pages.length < 2 ? 'only page' : `${pr.pages.length} page${pr.pages.length === 1 ? '' : 's'}${doc.profile === pr.id ? ' · running' : ''}`,
      onclick: () => toggle(pr.id) };
  });
  contextMenu(at.x, at.y, [...items, items.length ? 'sep' : null,
    { label: 'New profile with this page', icon: 'fa-solid fa-plus', disabled: (doc.profiles || []).length >= EW.MAX_PROFILES, onclick: newOne }],
  { heading: `Profiles with "${page.name}"`, label: `Profiles with page ${page.name}` });
}

function edPagesBar() {
  const doc = ed.doc;
  const page = edStored();
  const live = page.id === doc.active;
  const strip = el('div', { class: 'ed-strip', role: 'listbox', 'aria-label': 'Pages' },
    ...doc.pages.map((p, i) => {
      const t = edThumb(p);
      const skin = EW.SKINS.find((s) => s.id === p.skin) || EW.SKINS[0];
      return el('div', {
        class: `ed-pcard${p.id === page.id ? ' editing' : ''}${p.id === doc.active ? ' live' : ''}`,
        'data-page': p.id, 'data-key': `pc:${p.id}`, title: p.id === page.id ? 'Editing this page' : 'Edit this page',
        role: 'option', tabindex: '0', 'aria-selected': p.id === page.id ? 'true' : 'false',
        'aria-label': `${p.name}, page ${i + 1}${p.id === doc.active ? ', on the panel' : ''}`,
        onkeydown: (e) => {
          if (e.key === 'Enter') edSelectPage(p.id);
          else if (e.key === ' ') { e.preventDefault(); edDeploy(p.id); }
          else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            contextMenu(r.left + 12, r.top + 24, () => edPageActions(p.id), { focusBack: e.currentTarget, viaKeyboard: true, heading: p.name, label: `Actions for page ${p.name}` });
          }
        },
        oncontextmenu: (e) => {
          e.preventDefault();
          contextMenu(e.clientX, e.clientY, () => edPageActions(p.id), { focusBack: e.currentTarget, heading: p.name, label: `Actions for page ${p.name}` });
        },
        onclick: () => edSelectPage(p.id),
        ondblclick: () => edDeploy(p.id),
      },
        el('div', { class: 'ed-pthumb', style: `background:${skin.bg}` }, liveNode(t.frame, `thumb:${p.id}`),
          p.id === doc.active ? el('span', { class: 'ed-live' }, el('i'), 'LIVE') : null,
          el('span', { class: 'ed-pnum' }, String(i + 1))),
        el('div', { class: 'ed-pname' }, p.name),
        el('div', { class: 'ed-pmeta' }, `${p.tiles.length} widget${p.tiles.length === 1 ? '' : 's'} · ${p.layout === 'canvas' ? 'canvas' : 'grid'}`));
    }),
    el('div', { class: 'ed-pcard add', title: 'New page: from a template or blank', onclick: () => { ed.gallery = true; edBump(); render(); } },
      el('div', { class: 'ed-pthumb empty' }, icon('fa-solid fa-plus')),
      el('div', { class: 'ed-pname' }, 'New page'),
      el('div', { class: 'ed-pmeta' }, 'template or blank')));
  // The strip on screen (a redraw keeps the old one and drops this one).
  const scrollBy = (d, e) => {
    const s = (e && e.currentTarget.parentElement.querySelector('.ed-strip')) || strip;
    s.scrollBy({ left: d * s.clientWidth * 0.8, behavior: 'smooth' });
  };
  return el('div', { class: 'ed-pages-wrap' },
    el('div', { class: 'ed-pages-head' },
      el('div', { class: 'card-kicker' }, `PAGES · ${doc.pages.length}`),
      el('div', { class: 'ed-dim' }, 'Click to edit · double-click to show on the panel · PgUp / PgDn to flip'),
      el('div', { class: 'ed-spacer' }),
      edStageSizeSeg(),
      el('button', {
        class: `btn btn-small${live ? '' : ' btn-accent'}`, disabled: live || null,
        title: live ? 'This page is on the panel' : 'Make this the page the panel shows',
        onclick: () => edDeploy(page.id),
      }, icon(live ? 'fa-solid fa-circle-check' : 'fa-solid fa-upload', 'margin-right:6px'), live ? 'Live on panel' : 'Show on panel'),
      moreMenu(() => edPageActions(page.id, { menu: true }), { label: `More actions for page ${page.name}` })),
    el('div', { class: 'ed-strip-wrap' },
      el('button', { class: 'ed-strip-nav l', title: 'Scroll left', 'aria-label': 'Scroll pages left', onclick: (e) => scrollBy(-1, e) }, icon('fa-solid fa-chevron-left')),
      strip,
      el('button', { class: 'ed-strip-nav r', title: 'Scroll right', 'aria-label': 'Scroll pages right', onclick: (e) => scrollBy(1, e) }, icon('fa-solid fa-chevron-right'))));
}

function edPageSettings() {
  const page = edPage();
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const setGrid = (key, val) => {
    const next = { ...page.grid, [key]: val };
    const out = page.tiles.filter((t) => t.x + t.w > next.cols || t.y + t.h > next.rows);
    if (out.length) {
      edFlash(`${out.length} tile${out.length === 1 ? '' : 's'} would fall off a ${next.cols}×${next.rows} grid: move or shrink ${out.length === 1 ? 'it' : 'them'} first.`, true);
      return;
    }
    edMutPage((p) => { p.grid = next; });
  };
  const colors = page.colors || {};
  const turned = !!ed.portrait;
  if (ed.tab === 'look') {
    return el('div', { class: 'ed-settings' },
      edSkinField(page, colors),
      edLookFields(page));
  }
  if (ed.tab === 'background') return el('div', { class: 'ed-settings' }, edBackgroundField(page));

  const canvas = EW.isCanvas(page);
  const layoutSeg = el('div', { class: 'seg' },
    el('button', { class: `seg-btn${canvas ? '' : ' on'}`, title: 'Tiles snap to cells with even gutters', onclick: () => edSetLayout('grid') },
      icon('fa-solid fa-table-cells-large', 'margin-right:6px'), 'Grid'),
    el('button', { class: `seg-btn${canvas ? ' on' : ''}`, title: 'Place and size tiles freely; tiles may overlap', onclick: () => edSetLayout('canvas') },
      icon('fa-solid fa-object-group', 'margin-right:6px'), 'Canvas'));
  const gridCtl = el('div', { class: 'ed-inline' },
    el('select', { class: 'input', 'aria-label': 'Columns', onchange: (e) => setGrid('cols', Number(e.target.value)) },
      ...range(4, 16).map((n) => el('option', { value: n, selected: n === page.grid.cols || null }, `${n} columns`))),
    el('select', { class: 'input', 'aria-label': 'Rows', onchange: (e) => setGrid('rows', Number(e.target.value)) },
      ...range(4, 8).map((n) => el('option', { value: n, selected: n === page.grid.rows || null }, `${n} rows`))));
  const snapCtl = el('select', { class: 'input', 'aria-label': 'Snap', onchange: (e) => { edPrefs.snap = Number(e.target.value); edSavePrefs(); edBump(); render(); } },
    ...[[1, '8 px'], [2, '16 px'], [4, '32 px'], [8, '64 px']].map(([v, l]) => el('option', { value: v, selected: edPrefs.snap === v || null }, l)));
  return el('div', { class: 'ed-settings' },
    UI.Grid({ min: 380 },
      UI.Card({ kicker: 'PAGE' },
        UI.Row('Name', el('input', {
          class: 'input ed-name-input', value: page.name, maxlength: 32, 'aria-label': 'Page name',
          onchange: (e) => { const v = e.target.value.trim(); if (v) edMutPage((p) => { p.name = v; }); },
        }), { note: 'Shown in the page menu, the strip above and on Home.' }),
        edOrientField(page)),
      UI.Card({ kicker: 'LAYOUT' },
        turned
          ? UI.Row('Layout', el('span', { class: 'ed-dim' }, canvas ? 'Canvas' : 'Grid'), { note: 'The layout type and grid size are set in the Landscape view.' })
          : UI.Row('Type', layoutSeg, { note: canvas ? 'Free placement; tiles may overlap.' : 'Tiles snap to cells with even gutters.' }),
        turned && !canvas ? null : canvas
          ? [UI.Row('Snap', snapCtl, { note: 'Hold Alt while dragging to place freely.' }),
            UI.Row('Smart guides', toggle(!!edPrefs.guides, () => { edPrefs.guides = !edPrefs.guides; edSavePrefs(); edRebuild('settings'); }, { label: 'Smart guides' }),
              { note: 'Line tiles up with each other and the panel\'s edges and centre.' })]
          : UI.Row('Grid', gridCtl, { note: `${page.grid.cols} × ${page.grid.rows} cells.` })),
      UI.Card({ kicker: 'INPUT' }, edInputLockField(page))));
}

// Skin swatches, and the four colours for a custom skin (Look tab).
function edSkinField(page, colors) {
  const groups = [
    ['Dark', EW.SKINS.filter((s) => !s.light && s.id !== 'custom')],
    ['Light', EW.SKINS.filter((s) => s.light && s.id !== 'custom')],
    ['Your own', EW.SKINS.filter((s) => s.id === 'custom')],
  ].filter(([, list]) => list.length);
  const tile = (s) => {
    const c = s.id === 'custom' ? { bg: colors.bg || '#0B0D12', card: colors.card || '#151922', accent: colors.accent || '#FF5B1E' } : s;
    return el('button', {
      class: `bg-opt skin-opt${page.skin === s.id ? ' on' : ''}`, title: s.label, 'aria-label': `Skin: ${s.label}`, 'aria-pressed': page.skin === s.id ? 'true' : 'false',
      onclick: () => edMutPage((p) => { p.skin = s.id; if (s.id === 'custom' && !p.colors) p.colors = { bg: '#0B0D12', card: '#151922', text: '#E8EAED', accent: '#FF5B1E' }; }),
    }, el('span', { class: 'skin-thumb', style: `background:${c.bg}` },
      el('span', { style: `background:${c.card}` }, el('i', { style: `background:${c.accent}` })),
      el('span', { style: `background:${c.card}` }),
      el('span', { style: `background:${c.card}` })),
    el('span', { class: 'bg-name' }, s.label));
  };
  return UI.Card({ kicker: 'SKIN', note: 'The colours of the page and every tile on it.' },
    el('div', { class: 'bg-groups' }, ...groups.map(([name, list]) => el('div', { class: 'bg-group' },
      el('div', { class: 'bg-gname' }, name), el('div', { class: 'bg-row' }, ...list.map(tile))))),
    page.skin === 'custom'
      ? UI.Row('Colours', el('div', { class: 'ed-colors' }, ...[['bg', 'Ground'], ['card', 'Cards'], ['text', 'Text'], ['accent', 'Accent']].map(([k, label]) =>
          el('label', { class: 'ed-color' }, el('input', {
            type: 'color', value: colors[k] || '#000000',
            onchange: (e) => edMutPage((p) => { p.colors = { ...(p.colors || {}), [k]: e.target.value }; }),
          }), label))), { note: 'Your own skin: pick each colour.' })
      : null);
}

// Landscape or Portrait view of the page. Portrait is how the page looks with
// the Edge turned: laid out automatically until you move something, then the
// page keeps its own portrait layout (Reset goes back to automatic).
function edOrientField(page) {
  const stored = edStored();
  const own = !!(stored && stored.portrait);
  const hidden = ed.portrait && page.hidden ? page.hidden.length : 0;
  const pick = (v) => { ed.portrait = v; ed.orientManual = true; ed.sel = ''; edBump(); render(); };
  const note = !ed.portrait ? 'How the page looks with the Edge turned upright.'
    : own ? 'Your own portrait layout.' : 'Laid out automatically; move or resize a tile to make it yours.';
  return UI.Row('View',
    [el('div', { class: 'seg' },
      el('button', { class: `seg-btn${ed.portrait ? '' : ' on'}`, title: 'The Edge as it comes: wide', onclick: () => pick(false) },
        icon('fa-solid fa-mobile-screen fa-rotate-90', 'margin-right:6px'), 'Landscape'),
      el('button', { class: `seg-btn${ed.portrait ? ' on' : ''}`, title: 'The Edge turned upright (Settings › Displays › Orientation)', onclick: () => pick(true) },
        icon('fa-solid fa-mobile-screen', 'margin-right:6px'), 'Portrait')),
    ed.portrait && own ? UI.Btn('Automatic', {
      small: true, icon: 'fa-solid fa-rotate-left', title: 'Forget this page\'s portrait layout and lay it out automatically again',
      onclick: () => edCommit((doc) => { const p = doc.pages.find((x) => x.id === stored.id); if (!p || !p.portrait) return false; delete p.portrait; }),
    }) : null],
    { note: hidden ? `${note} ${hidden} widget${hidden === 1 ? '' : 's'} did not fit.` : note });
}

// The page's animated background: a gallery (thumbnails move on hover), then
// speed and dimming for the one chosen. Solid cards hide most of it, so a
// tap makes them glass.
function edBackgroundField(page) {
  const bg = EW.bgOf(page);
  const def = bg ? EW.BACKGROUNDS.find((b) => b.id === bg.id) : null;
  const set = (patch) => edMutPage((p) => {
    if (patch === null) { delete p.bg; return; }
    p.bg = { ...(EW.bgOf(p) || { speed: 1, dim: 0 }), ...patch };
  });
  const opt = (id, name, thumb) => el('button', {
    class: `bg-opt${(bg ? bg.id : '') === id ? ' on' : ''}`, title: name, 'aria-pressed': (bg ? bg.id : '') === id ? 'true' : 'false',
    onclick: () => (id ? set({ id }) : set(null)),
  }, thumb || el('span', { class: 'bg-none' }, icon('fa-solid fa-ban')), el('span', { class: 'bg-name' }, name));
  const look = EW.lookOf(page);
  const glass = toggle(look.card === 'glass', () => edMutPage((p) => {
    // A switch, not a one-way button: off gives back the card style the
    // page had before (Look › Cards shows and changes the same thing).
    const cur = EW.lookOf(p);
    const l = { ...(p.look || {}) };
    if (cur.card === 'glass') { l.card = l.cardBeforeGlass && l.cardBeforeGlass !== 'glass' ? l.cardBeforeGlass : 'solid'; delete l.cardBeforeGlass; }
    else { l.cardBeforeGlass = cur.card; l.card = 'glass'; }
    p.look = l;
  }), { label: 'Glass cards' });
  const category = (c) => UI.Card({ kicker: `${c.name.toUpperCase()} · ${EW.BACKGROUNDS.filter((b) => b.motion === c.id).length}`, note: c.note },
    el('div', { class: 'bg-groups' },
      c.id === 'static' ? el('div', { class: 'bg-group' }, el('div', { class: 'bg-gname' }, 'None'), el('div', { class: 'bg-row' }, opt('', 'Skin colour'))) : null,
      ...c.groups.map((g) => {
        const list = EW.BACKGROUNDS.filter((b) => b.motion === c.id && b.group === g);
        return list.length ? el('div', { class: 'bg-group' }, el('div', { class: 'bg-gname' }, g),
          el('div', { class: 'bg-row' }, ...list.map((b) => opt(b.id, b.name, EW.backgroundThumb(b.id))))) : null;
      })));
  return el('div', { class: 'ed-bg' },
    edWallpaperCard(page),
    UI.Card({ kicker: 'CHOSEN', cls: 'ed-bg-tune', actions: bg ? UI.Btn('None', { small: true, icon: 'fa-solid fa-ban', onclick: () => set(null) }) : null },
      UI.Grid({ min: 260 },
        UI.Row('Background', el('span', { class: 'ed-strong' }, def ? def.name : 'Skin colour'),
          { note: def ? (def.motion === 'static' ? 'Still' : 'Moving; stops when the panel is hidden') : 'The skin\'s own ground' }),
        bg && def.motion !== 'static'
          ? UI.Row('Speed', el('div', { class: 'seg' }, ...EW.BG_SPEEDS.map(([v, label]) => el('button', { class: `seg-btn${bg.speed === v ? ' on' : ''}`, onclick: () => set({ speed: v }) }, label))))
          : null,
        bg ? UI.Row('Dim', el('div', { class: 'set-slider' },
          el('input', { type: 'range', min: 0, max: 60, step: 5, value: bg.dim, 'data-default': 0, 'aria-label': 'Dim', onchange: (e) => set({ dim: Number(e.target.value) }) }),
          el('span', { class: 'v' }, `${bg.dim}%`))) : null,
        UI.Row('Glass cards', glass, { note: 'Let the background show through the tiles.' }))),
    ...EW.BG_CATEGORIES.map(category));
}

// Your own photo, GIF, video or slideshow behind the page (media library).
function edWallpaperCard(page) {
  const wall = EW.wallOf(page);
  const set = (patch) => edMutPage((p) => {
    if (patch === null) { delete p.wall; return; }
    const cur = EW.wallOf(p) || { items: [], interval: 30, fit: 'cover', dim: 20, blur: 0, drift: true };
    const next = { ...cur, ...patch };
    if (!next.items.length) delete p.wall; else p.wall = next;
    // Glass tiles are what makes a photo page: turn them on with the first picture.
    if (!cur.items.length && next.items.length && EW.lookOf(p).card === 'solid') p.look = { ...(p.look || {}), card: 'glass', cardBeforeGlass: 'solid' };
  });
  const slider = (label, key, min, max, step, unit, note) => UI.Row(label, el('div', { class: 'set-slider' },
    el('input', { type: 'range', min, max, step, value: wall[key], 'data-default': { dim: 20, blur: 0 }[key], 'aria-label': label,
      onchange: (e) => set({ [key]: Number(e.target.value) }) }),
    el('span', { class: 'v' }, `${wall[key]}${unit}`)), { note });
  return UI.Card({
    icon: 'fa-regular fa-image', title: 'Your own picture or video',
    note: 'A photo, GIF, video or a slideshow of several, behind the tiles. Pick one for a still, several for a slideshow.',
    actions: wall ? UI.Btn('Remove', { small: true, icon: 'fa-solid fa-ban', onclick: () => set(null) }) : null,
  },
  EW.mediaPicker({ selected: wall ? wall.items : [], multi: true, onChange: (items) => set({ items }) }),
  wall ? UI.Grid({ min: 260 },
    wall.items.length > 1 ? UI.Row('Change every', el('div', { class: 'seg' }, ...EW.WALL_INTERVALS.map(([v, l]) =>
      el('button', { class: `seg-btn${wall.interval === v ? ' on' : ''}`, onclick: () => set({ interval: v }) }, l)))) : null,
    UI.Row('Fit', el('div', { class: 'seg' },
      el('button', { class: `seg-btn${wall.fit === 'cover' ? ' on' : ''}`, onclick: () => set({ fit: 'cover' }) }, 'Fill'),
      el('button', { class: `seg-btn${wall.fit === 'contain' ? ' on' : ''}`, onclick: () => set({ fit: 'contain' }) }, 'Whole picture'))),
    slider('Dim', 'dim', 0, 80, 5, '%', 'Darker keeps the tiles easy to read.'),
    slider('Blur', 'blur', 0, 30, 1, ' px', 'A soft, out-of-focus photo.'),
    UI.Row('Slow drift', toggle(wall.drift, () => set({ drift: !wall.drift })), { note: 'A gentle pan and zoom, like a screen saver.' })) : null);
}

// The page's accent: the skin's own, or a hue and lightness of your own. While a
// slider moves, the preview gets a temporary copy of the page (nothing is saved
// until it is let go).
let edAccentRaf = 0;
function edAccentPreview(look) {
  cancelAnimationFrame(edAccentRaf);
  edAccentRaf = requestAnimationFrame(() => {
    const page = { ...edPage(), look };
    edPost({ type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: false,
      ddc: state.ddcRaw || null, profiles: ed.profiles || null, plugins: EW.pluginFrames.list, providers: edProviders });
  });
}
function edAccentField(page) {
  const look = EW.lookOf(page);
  const own = look.hue === null;
  const shown = { ...look, hue: own ? 210 : look.hue };
  const sw = el('span', { class: 'acc-swatch', style: own ? '' : `background:${EW.lookAccent(shown).accent}` });
  const val = el('span', { class: 'ed-dim acc-val' }, own ? 'skin' : EW.lookAccent(shown).accent);
  const live = () => {
    const a = EW.lookAccent(shown);
    sw.style.background = a.accent; val.textContent = a.accent;
    hueIn.style.setProperty('--l', `${shown.light}%`);
    edAccentPreview({ ...look, hue: shown.hue, light: shown.light });
  };
  const commit = () => edMutPage((p) => { p.look = { ...EW.lookOf(p), hue: shown.hue, light: shown.light }; });
  const hueIn = el('input', { type: 'range', class: 'acc-hue', min: 0, max: 359, step: 1, value: shown.hue, 'data-default': 210, 'aria-label': 'Hue',
    style: `--l:${shown.light}%`,
    oninput: (e) => { shown.hue = Number(e.target.value); live(); }, onchange: commit });
  const lightIn = el('input', { type: 'range', class: 'acc-light', min: 30, max: 75, step: 1, value: shown.light, 'data-default': 58, 'aria-label': 'Lightness',
    oninput: (e) => { shown.light = Number(e.target.value); live(); }, onchange: commit });
  return UI.Card({ kicker: 'ACCENT', note: 'Highlights, rings and charts on this page.' },
    UI.Row('Colour', el('div', { class: 'seg' },
      el('button', { class: `seg-btn${own ? ' on' : ''}`, title: 'Use the skin\'s accent', onclick: () => edMutPage((p) => { p.look = { ...EW.lookOf(p), hue: null }; }) }, 'Skin'),
      el('button', { class: `seg-btn${own ? '' : ' on'}`, title: 'Pick a hue', onclick: () => { if (own) commit(); } }, 'Custom'))),
    UI.Row('Hue', [sw, hueIn]),
    UI.Row('Lightness', [lightIn, val]));
}

// Page appearance: how every card on this page looks (M3).
function edLookFields(page) {
  const look = EW.lookOf(page);
  const set = (k, v) => edMutPage((p) => { p.look = { ...EW.lookOf(p), [k]: v }; });
  const seg = (k) => el('div', { class: 'seg' }, ...EW.LOOK[k].map(([v, label]) =>
    el('button', { class: `seg-btn${look[k] === v ? ' on' : ''}`, onclick: () => set(k, v) }, label)));
  return UI.Grid({ min: 380 },
    UI.Card({ kicker: 'TILES', note: 'How every card on this page is drawn.' },
      UI.Row('Cards', seg('card')),
      UI.Row('Corners', seg('corners')),
      UI.Row('Spacing', seg('spacing'))),
    UI.Card({ kicker: 'TEXT' },
      UI.Row('Font', el('select', { class: 'input', 'aria-label': 'Font', onchange: (e) => set('font', e.target.value) },
        ...EW.LOOK.font.map(([v, label]) => el('option', { value: v, selected: look.font === v || null }, label)))),
      UI.Row('Size', el('div', { class: 'set-slider' },
        el('input', { type: 'range', min: 85, max: 130, step: 5, value: look.text, 'data-default': 100, 'aria-label': 'Text size',
          onchange: (e) => set('text', Number(e.target.value)) }),
        el('span', { class: 'v' }, `${look.text}%`)))),
    edAccentField(page),
    edSkinFileField(page));
}

async function edSkinExport(page) {
  const r = await api.skinExport(window.EdgeSkinFile.exportSkin(page), page.name);
  if (r && r.ok) edFlash(`Skin saved to ${r.path}`);
}
async function edSkinImport() {
  const r = await api.skinImport();
  if (!r || !r.ok) { if (r && r.error) edFlash(`Skin not loaded: ${r.error}`, true); return; }
  ed.tab = 'look';
  edApplySkinDoc(r.doc);
}

// Loads a parsed .edgeskin onto the selected page and keeps the report.
function edApplySkinDoc(doc) {
  const got = window.EdgeSkinFile.importSkin(doc);
  if (!got.ok) { edFlash(`Skin not loaded: ${got.error}`, true); return got; }
  ed.skinReport = { name: got.name, report: got.report };
  edMutPage((p) => { window.EdgeSkinFile.applySkinPatch(p, got.patch); });
  return got;
}

// .edgeskin: save this page's look (colours, cards, font, accent, background)
// to a file, or load one onto it. Import says what it had to correct.
function edSkinFileField(page) {
  const rep = ed.skinReport;
  return UI.Card({ kicker: 'SKIN FILE', note: '.edgeskin files keep colours, cards, font, accent and background; share them. Undo takes an import back.',
    actions: [UI.Btn('Import', { small: true, icon: 'fa-solid fa-file-import', title: 'Load an .edgeskin file onto this page', onclick: () => edSkinImport() }),
      UI.Btn('Export', { small: true, icon: 'fa-solid fa-file-export', title: 'Save this page\'s look as an .edgeskin file', onclick: () => edSkinExport(page) })] },
    rep ? el('div', { class: `ed-skin-report${rep.report.length ? ' fixed' : ''}` },
      el('div', { class: 'ed-skin-report-head' },
        icon(rep.report.length ? 'fa-solid fa-wand-magic-sparkles' : 'fa-solid fa-circle-check', 'margin-right:7px'),
        rep.report.length ? `Loaded "${rep.name}" with ${rep.report.length} correction${rep.report.length === 1 ? '' : 's'}` : `Loaded "${rep.name}" as it was`,
        el('button', { class: 'ed-skin-report-x', title: 'Close', onclick: () => { ed.skinReport = null; edRebuild('settings'); } }, icon('fa-solid fa-xmark'))),
      rep.report.length ? el('ul', {}, ...rep.report.map((line) => el('li', {}, line))) : null) : null);
}

// Input lock for this page: follow the global setting, or force it on or off.
function edInputLockField(page) {
  const globalOn = !!(ed.doc && ed.doc.defaults && ed.doc.defaults.inputLock === true);
  const cur = typeof page.inputLock === 'boolean' ? (page.inputLock ? 'on' : 'off') : 'default';
  const set = (v) => edMutPage((p) => { p.inputLock = v === 'default' ? null : v === 'on'; });
  const btn = (v, label, title) => el('button', { class: `seg-btn${cur === v ? ' on' : ''}`, title, onclick: () => set(v) }, label);
  const effective = EW.inputLockFor(ed.doc, page);
  return UI.Row('Input lock', el('div', { class: 'seg' },
    btn('default', `Default (${globalOn ? 'on' : 'off'})`, 'Use the setting from Settings → Dashboard on the panel'),
    btn('on', 'On', 'The mouse cannot press anything on this page; touch still works'),
    btn('off', 'Off', 'The mouse works on this page')),
  { note: effective ? 'Mouse clicks are ignored on the panel; touch works.' : 'The mouse works on the panel.' });
}

// ------------------------------------------------------------------ palette

function edPalette() {
  const q = ed.q.trim().toLowerCase();
  const list = EW.order.map((id) => EW.registry[id])
    .filter((d) => (ed.cat === 'all' || d.category === ed.cat)
      && (!q || `${d.name} ${d.desc} ${d.category}`.toLowerCase().includes(q)));
  const cats = [{ id: 'all', label: 'All', icon: 'fa-solid fa-border-all' }, ...EW.CATEGORIES];
  const count = (id) => (id === 'all' ? EW.order.length : EW.order.filter((w) => EW.registry[w].category === id).length);
  return el('div', { class: 'card ed-palette' },
    el('div', { class: 'ed-pal-head' },
      el('div', { class: 'card-kicker' }, `WIDGETS · ${EW.order.length}`),
      el('button', { class: 'btn btn-small', title: 'Install a plugin or an iCUE widget', onclick: () => setTab('plugins') },
        icon('fa-solid fa-file-import', 'margin-right:6px'), 'Import plugin'),
      el('input', {
        class: 'input ed-search', type: 'search', placeholder: 'Search widgets', value: ed.q,
        oninput: (e) => { ed.q = e.target.value; edRebuild('palette'); },
      })),
    el('div', { class: 'ed-cats' }, ...cats.map((c) => el('button', {
      class: `chip${ed.cat === c.id ? ' on' : ''}`, onclick: () => { ed.cat = c.id; edRebuild('palette'); },
    }, icon(c.icon, 'margin-right:6px;font-size:11px'), `${c.label} (${count(c.id)})`))),
    el('div', { class: 'ed-pal-list' },
      ...(list.length ? list.map((d) => el('div', {
        class: 'ed-widget', draggable: 'true', title: 'Click for its settings. Drag onto the panel to add it.',
        ondragstart: (e) => { ed.paletteDrag = d.id; e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'copy'; },
        ondragend: () => { ed.paletteDrag = ''; edClearGhost(); },
        onclick: () => edOpenWidget(d.id),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edOpenWidget(d.id); } },
        tabindex: '0', role: 'button',
        oncontextmenu: (e) => {
          e.preventDefault();
          contextMenu(e.clientX, e.clientY, [
            { label: 'Widget settings', icon: 'fa-solid fa-sliders', onclick: () => edOpenWidget(d.id) },
            { label: 'Preview', icon: 'fa-regular fa-eye', onclick: () => edPreviewWidget(d.id) },
            { label: 'Add to page', icon: 'fa-solid fa-plus', onclick: () => edAddWidget(d.id) },
          ], { heading: d.name });
        },
      },
        edWidgetIcon(d),
        el('div', { class: 'ed-w-body' },
          el('div', { class: 'ed-w-name' }, d.name),
          el('div', { class: 'ed-w-desc' }, d.desc)),
        el('div', { class: 'ed-w-size', title: 'smallest size, in grid cells' }, `${d.size.min[0]}×${d.size.min[1]}+`)))
        : [el('div', { class: 'ed-empty' }, 'No widget matches.')])));
}

// ---------------------------------------------------------------- inspector

// A widget's icon in the palette and inspector: a plugin's own picture, or a
// Font Awesome symbol.
function edWidgetIcon(d) {
  if (d.iconUrl) return el('div', { class: 'ed-w-icon' }, el('img', { src: d.iconUrl, alt: '', class: 'ed-w-img' }));
  return el('div', { class: 'ed-w-icon' }, icon(d.icon));
}

// A login or key the plugin needs (Spotify, Slack, Discord, ...), set up right
// where the widget is configured.
function edAccount(t) {
  const card = window.ServiceSetup ? window.ServiceSetup.cardFor(t.plugin) : null;
  return card ? [el('div', { class: 'ed-sec' }, 'Account'), card] : [];
}

// Settings, with a sub-heading wherever a plugin groups them.
function edFields(def, t) {
  const out = [];
  let group = '';
  // A field with `when: { key, is }` shows only while that other setting has
  // that value (or one of them, when `is` is a list).
  const props = EW.propsOf(def, t.props);
  const shown = (p) => !p.when || [].concat(p.when.is).map(String).includes(String(props[p.when.key]));
  for (const p of def.props) {
    if (!shown(p)) continue;
    if (p.group && p.group !== group) { group = p.group; out.push(el('div', { class: 'ed-sub' }, group)); }
    out.push(edField(def, p, t));
  }
  return out;
}

function edField(def, p, tile) {
  const props = EW.propsOf(def, tile.props);
  const set = (v) => edMutTile(tile.id, (t) => { t.props = { ...(t.props || {}), [p.key]: v }; });
  const label = el('span', {}, p.label);
  switch (p.type) {
    case 'bool':
      return el('div', { class: 'ed-row' }, label,
        el('button', { class: `toggle${props[p.key] ? ' on' : ''}`, 'aria-label': p.label, role: 'switch', 'aria-checked': String(!!props[p.key]), onclick: () => set(!props[p.key]) }, el('div', { class: 'knob' })));
    case 'select':
      return el('label', { class: 'ed-row' }, label,
        el('select', { class: 'input', onchange: (e) => set(e.target.value) },
          ...p.options.map(([v, l]) => el('option', { value: v, selected: String(props[p.key]) === String(v) || null }, l))));
    case 'number':
      return el('label', { class: 'ed-row' }, label,
        el('input', { class: 'input num', type: 'number', min: p.min, max: p.max, step: p.step ?? 'any', value: props[p.key],
          onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set(Math.max(p.min ?? v, Math.min(p.max ?? v, v))); } }));
    case 'gpu': {
      const gpus = (state.sensors && state.sensors.gpus) || [];
      return el('label', { class: 'ed-row' }, label,
        el('select', { class: 'input', onchange: (e) => set(e.target.value) },
          el('option', { value: 'auto', selected: props[p.key] === 'auto' || null }, 'As chosen below (automatic)'),
          ...gpus.map((g) => el('option', { value: g.id, selected: props[p.key] === g.id || null }, g.name))));
    }
    case 'launcher-items':
      return edLauncherEditor(def, p, tile);
    case 'color': {
      const v = /^#[0-9a-f]{6}$/i.test(props[p.key] || '') ? props[p.key] : '#ff5b1e';
      return el('label', { class: 'ed-row' }, label,
        el('input', { class: 'ed-color', type: 'color', value: v, onchange: (e) => set(e.target.value) }));
    }
    case 'range': {
      const v = Number(props[p.key] ?? p.min ?? 0);
      const out = el('span', { class: 'ed-range-val' }, `${v}${p.unit ? ` ${p.unit}` : ''}`);
      return el('label', { class: 'ed-row' }, label,
        el('div', { class: 'ed-range' },
          el('input', { type: 'range', min: p.min ?? 0, max: p.max ?? 100, step: p.step ?? 1, value: v,
            oninput: (e) => { out.textContent = `${e.target.value}${p.unit ? ` ${p.unit}` : ''}`; },
            onchange: (e) => set(Number(e.target.value)) }),
          out));
    }
    case 'sensor': {
      const opts = EW.sensorOptions(state.sensors);
      return el('label', { class: 'ed-row' }, label,
        el('select', { class: 'input', onchange: (e) => set(e.target.value) },
          ...opts.map(([v, l]) => el('option', { value: v, selected: String(props[p.key] ?? 'auto') === v || null }, l))));
    }
    case 'textarea':
    case 'launcher':
      return el('label', { class: 'ed-col' }, label,
        el('textarea', { class: 'input', rows: 4, onchange: (e) => set(e.target.value) }, String(props[p.key] || '')),
        p.type === 'launcher' ? edAppPicker((line) => set(`${String(props[p.key] || '').trim()}\n${line}`.trim())) : null);
    case 'media':
    case 'media-list': {
      if (!EW.mediaPicker) return el('div', { class: 'ed-col' }, label, el('span', { class: 'ed-dim' }, 'Media library not available'));
      const cur = p.type === 'media' ? (props[p.key] ? [props[p.key]] : []) : (Array.isArray(props[p.key]) ? props[p.key] : []);
      return el('div', { class: 'ed-col' }, label, EW.mediaPicker({
        selected: cur, multi: p.type === 'media-list', kind: p.kind || '', note: p.note || '',
        onChange: (names) => set(p.type === 'media' ? (names[0] || '') : names),
      }));
    }
    case 'image':
      return el('div', { class: 'ed-col' }, label,
        el('div', { class: 'ed-inline' },
          el('label', { class: 'btn btn-small' }, icon('fa-regular fa-image', 'margin-right:6px'), props[p.key] ? 'Replace…' : 'Choose…',
            el('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: (e) => edPickImage(e.target.files[0], set) })),
          props[p.key] ? el('button', { class: 'btn btn-small', onclick: () => set('') }, 'Remove') : null));
    default:
      return el('label', { class: 'ed-row' }, label,
        el('input', { class: 'input', value: props[p.key] ?? '', placeholder: p.placeholder || '',
          onchange: (e) => set(e.target.value) }));
  }
}

function edAppPicker(onPick) {
  if (!ed.apps) {
    ed.apps = [];
    api.appsList().then((a) => { ed.apps = a; edBump(); render(); }).catch(() => {});
  }
  return el('select', {
    class: 'input', onchange: (e) => { const a = ed.apps.find((x) => x.id === e.target.value); if (a) onPick(`${a.name} | ${a.id}`); },
  }, el('option', { value: '' }, ed.apps.length ? '+ Add an installed app…' : 'Loading apps…'),
    ...ed.apps.map((a) => el('option', { value: a.id }, a.name)));
}

// Pictures are scaled down to the panel's size and kept inline in the page,
// so pages.json stays self-contained (and a page can be shared as one file).
function edPickImage(file, set) {
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    set(c.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => { URL.revokeObjectURL(url); edFlash('That file is not a picture this app can read.', true); };
  img.src = url;
}

function edLooks(tile) {
  const p = tile.props || {};
  const set = (k, v) => edMutTile(tile.id, (t) => {
    t.props = { ...(t.props || {}) };
    if (v === undefined) delete t.props[k]; else t.props[k] = v;
  });
  const color = (k, label) => el('div', { class: 'ed-row' }, el('span', {}, label),
    el('div', { class: 'ed-inline' },
      el('input', { type: 'color', value: p[k] || '#808080', onchange: (e) => set(k, e.target.value) }),
      p[k] ? el('button', { class: 'btn btn-small', onclick: () => set(k, undefined) }, 'Skin') : el('span', { class: 'ed-dim' }, 'from skin')));
  const slider = (k, label, min, max, dflt, unit) => el('label', { class: 'ed-row' }, el('span', {}, label),
    el('div', { class: 'ed-inline' },
      el('input', { type: 'range', min, max, value: p[k] ?? dflt, 'data-default': dflt,
        onchange: (e) => set(k, Number(e.target.value) === dflt ? undefined : Number(e.target.value)) }),
      el('span', { class: 'ed-dim mono' }, `${p[k] ?? dflt}${unit}`)));
  return [
    color('_bg', 'Background'), slider('_opacity', 'Opacity', 0, 100, 100, '%'),
    color('_accent', 'Accent'), color('_text', 'Text'),
    slider('_radius', 'Corners', 0, 40, 18, 'px'),
    el('div', { class: 'ed-row' }, el('span', {}, 'Border'),
      el('button', { class: `toggle${p._border === false ? '' : ' on'}`, role: 'switch', 'aria-checked': String(p._border !== false), 'aria-label': 'Border', onclick: () => set('_border', p._border === false ? undefined : false) }, el('div', { class: 'knob' }))),
    el('div', { class: 'ed-row' }, el('span', {}, 'Frosted glass'),
      el('button', { class: `toggle${p._glass === true ? ' on' : ''}`, role: 'switch', 'aria-checked': String(p._glass === true), 'aria-label': 'Frosted glass', onclick: () => set('_glass', p._glass === true ? undefined : true) }, el('div', { class: 'knob' }))),
    el('div', { class: 'ed-row' }, el('span', {}, 'Depth'),
      el('div', { class: 'seg' }, ...[[0, 'Flat'], [1, 'Soft'], [2, 'Raised'], [3, 'Floating']].map(([v, lab]) =>
        el('button', { class: `seg-btn${(p._depth || 0) === v ? ' on' : ''}`, 'aria-pressed': String((p._depth || 0) === v), onclick: () => set('_depth', v || undefined) }, lab)))),
    // A plugin paints its own page over the whole tile, so a picture would never show.
    String(tile.plugin || '').startsWith('plugin:') ? null : el('div', { class: 'ed-row ed-row-col' }, el('span', {}, 'Picture'),
      EW.mediaPicker ? EW.mediaPicker({ selected: p._img ? [p._img] : [], kind: '', note: 'A photo, GIF or short clip behind this tile; it is darkened so the text stays readable. Clips play muted and loop.',
        onChange: (names) => set('_img', names[0] || undefined) }) : el('span', { class: 'ed-dim' }, 'Media library not available')),
    p._img && !String(tile.plugin || '').startsWith('plugin:') ? slider('_imgDim', 'Picture darkness', 0, 85, 45, '%') : null,
    p._img && !String(tile.plugin || '').startsWith('plugin:') ? slider('_imgBlur', 'Picture blur', 0, 24, 0, 'px') : null,
    ...edAlert(tile, p, set),
  ].filter(Boolean);
}

// Alert: light this tile up when a reading crosses a line.
function edAlert(tile, p, set) {
  const K = EW.kit;
  const on = !!(p._alMetric && K.METRICS[p._alMetric]);
  const m = on ? K.METRICS[p._alMetric] : null;
  const seg = (k, opts, cur) => el('div', { class: 'seg' }, ...opts.map(([v, lab]) =>
    el('button', { class: `seg-btn${cur === v ? ' on' : ''}`, 'aria-pressed': String(cur === v), onclick: () => set(k, v) }, lab)));
  const pick = (id) => {
    if (!id) { for (const k of ['_alMetric', '_alOp', '_alAt', '_alFor', '_alStyle']) set(k, undefined); return; }
    const mm = K.METRICS[id];
    set('_alMetric', id);
    if (p._alAt === undefined) set('_alAt', mm.max ? Math.round(mm.max * (mm.hot || 0.9)) : 50);
  };
  const hist = on ? K.history(`m:${p._alMetric}`) : [];
  const now = hist.length ? hist[hist.length - 1] : -1;
  const unit = m ? (m.unit === '%' || m.unit === '°C' ? m.unit : m.unit ? ` ${m.unit}` : '') : '';
  return [
    el('div', { class: 'ed-sec' }, 'Alert'),
    el('label', { class: 'ed-row' }, el('span', {}, 'Watch'),
      el('select', { class: 'input', onchange: (e) => pick(e.target.value) },
        el('option', { value: '', selected: !on }, 'Off'),
        ...K.metricOptions().map(([id, lab]) => el('option', { value: id, selected: p._alMetric === id }, lab)))),
    on ? el('div', { class: 'ed-row' }, el('span', {}, 'When it is'), seg('_alOp', [['above', 'Above'], ['below', 'Below']], p._alOp === 'below' ? 'below' : 'above')) : null,
    on ? el('label', { class: 'ed-row' }, el('span', {}, 'Line'),
      el('div', { class: 'ed-inline' },
        el('input', { class: 'input num', type: 'number', step: 'any', value: p._alAt ?? '', onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set('_alAt', v); } }),
        el('span', { class: 'ed-dim mono' }, `${unit.trim() || ' '} · now ${now >= 0 ? K.metricValueText(m, now) + unit : '—'}`))) : null,
    on ? el('div', { class: 'ed-row' }, el('span', {}, 'For at least'), seg('_alFor', [[0, 'At once'], [5, '5 s'], [30, '30 s'], [120, '2 min']], Number(p._alFor) || 0)) : null,
    on ? el('div', { class: 'ed-row' }, el('span', {}, 'Show it as'), seg('_alStyle', [['glow', 'Red ring'], ['pulse', 'Pulsing'], ['red', 'Red alert']], p._alStyle || 'glow')) : null,
    on ? el('div', { class: 'ed-dim', style: 'font-size:12px;margin-top:2px' },
      (p._alStyle === 'red' ? 'Red alert frames the whole panel in red while the reading is over the line. ' : '')
      + 'It clears once the reading is a little back on the safe side, so it does not flicker.') : null,
  ].filter(Boolean);
}

function edSizePresets(tile, def) {
  const page = edPage();
  const lim = EW.sizeLimits(page, tile.plugin);
  const g = page.grid;
  const presets = [
    ['S', lim.min], ['M', lim.def],
    ['L', [Math.min(lim.max[0], Math.max(lim.def[0], Math.round(lim.def[0] * 1.5))), Math.min(lim.max[1], lim.def[1] + 1)]],
    ['XL', [Math.min(lim.max[0], g.cols, lim.def[0] * 2), Math.min(lim.max[1], g.rows, lim.def[1] * 2)]],
  ];
  if (EW.isCanvas(page)) {
    presets[2][1] = [Math.min(g.cols, Math.round(lim.def[0] * 1.5)), Math.min(g.rows, Math.round(lim.def[1] * 1.5))];
  }
  return el('div', { class: 'ed-inline' }, ...presets.map(([name, [w, h]]) => {
    const cand = { ...tile, w, h, x: Math.min(tile.x, g.cols - w), y: Math.min(tile.y, g.rows - h) };
    const fits = !EW.overlaps(page, cand);
    const on = tile.w === w && tile.h === h;
    return el('button', {
      class: `chip${on ? ' on' : ''}`, disabled: !fits && !on,
      title: fits ? `${edSizeText(page, cand)}` : `${edSizeText(page, cand)} does not fit here`,
      onclick: () => edMutTile(tile.id, (t) => { t.w = w; t.h = h; t.x = cand.x; t.y = cand.y; }),
    }, `${name} ${edSizeText(page, cand)}`);
  }));
}

// Exact numbers for a canvas tile, in panel pixels.
function edCanvasNumbers(t) {
  const page = edPage();
  const u = EW.CANVAS.unit;
  const lim = EW.sizeLimits(page, t.plugin);
  const field = (key, label) => el('label', { class: 'ed-num' }, el('span', {}, label),
    el('input', {
      class: 'input num', type: 'number', step: u, value: t[key] * u,
      onchange: (e) => {
        const v = Math.round(Number(e.target.value) / u);
        if (!Number.isFinite(v)) return;
        const c = { ...t, [key]: v };
        c.w = Math.max(lim.min[0], Math.min(page.grid.cols, c.w));
        c.h = Math.max(lim.min[1], Math.min(page.grid.rows, c.h));
        c.x = Math.max(0, Math.min(page.grid.cols - c.w, c.x));
        c.y = Math.max(0, Math.min(page.grid.rows - c.h, c.y));
        edMutTile(t.id, (x) => { Object.assign(x, { x: c.x, y: c.y, w: c.w, h: c.h }); });
      },
    }));
  return el('div', { class: 'ed-nums' }, field('x', 'X'), field('y', 'Y'), field('w', 'W'), field('h', 'H'),
    el('span', { class: 'ed-dim' }, 'px on the panel'));
}

// The settings of a widget that is not on the page yet.
function edDraftInspector() {
  const dr = ed.draft;
  const def = EW.registry[dr.plugin];
  if (!def) { ed.draft = null; return null; }
  const lim = edSizeLimits(dr.plugin);
  return el('div', { class: 'card ed-inspector ed-draft' },
    el('div', { class: 'ed-ins-head' },
      edWidgetIcon(def),
      el('div', {},
        el('div', { class: 'ed-w-name' }, def.name),
        el('div', { class: 'ed-w-desc' }, def.desc)),
      el('div', { class: 'ed-spacer' }),
      el('button', { class: 'btn btn-small', onclick: () => edPreviewWidget(dr.plugin, { props: dr.props }) }, icon('fa-regular fa-eye', 'margin-right:6px'), 'Preview'),
      el('button', { class: 'btn btn-small btn-accent', onclick: () => edAddWidget(dr.plugin) }, icon('fa-solid fa-plus', 'margin-right:6px'), 'Add to page'),
      el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: () => { ed.draft = null; edRebuild('inspector'); } }, icon('fa-solid fa-xmark'))),
    el('div', { class: 'ed-http' },
      icon('fa-solid fa-circle-info'),
      el('div', { class: 'ed-http-text' },
        el('b', {}, 'Not on this page yet'),
        el('span', {}, 'Set it up here, then drag it from the list onto the panel or press Add to page. It goes on with these settings.'))),
    el('div', { class: 'ed-ins-cols' },
      el('div', { class: 'ed-ins-col' },
        el('div', { class: 'ed-sec' }, 'Size'),
        el('div', { class: 'ed-row' }, el('span', {}, `${lim.def[0]} × ${lim.def[1]} cells to start with; from ${lim.min[0]} × ${lim.min[1]} to ${lim.max[0]} × ${lim.max[1]}`)),
        def.props.length ? el('div', { class: 'ed-sec' }, 'Widget settings') : null,
        ...(def.props.length ? edFields(def, dr) : [el('div', { class: 'ed-dim' }, 'This widget has no settings of its own. Its looks can be changed once it is on the page.')]))));
}

function edInspector() {
  const t = edTile();
  if (t) ed.draft = null;
  if (!t && ed.draft) {
    const draft = edDraftInspector();
    if (draft) return draft;
  }
  if (!t) {
    const page = edPage();
    const tiles = (page && page.tiles) || [];
    return el('div', { class: 'card ed-inspector' },
      el('div', { class: 'card-kicker' }, 'WIDGET SETTINGS'),
      tiles.length ? el('div', { class: 'ed-pick-tiles' },
        el('div', { class: 'ed-dim', style: 'margin-bottom:8px' }, 'Pick a widget on this page, or click one on the panel above:'),
        el('div', { class: 'ed-pick-row' }, ...tiles.map((x) => {
          const d = edDef(x);
          return el('button', { class: 'chip', onclick: () => { ed.sel = x.id; edBump(); render(); } },
            d ? edWidgetIcon(d) : icon('fa-solid fa-puzzle-piece', 'margin-right:6px'),
            el('span', {}, d ? d.name : (EW.PLUGIN_NAMES[x.plugin] || x.plugin)));
        }))) : null,
      el('div', { class: 'ed-hint' },
        el('p', {}, 'Click a tile on the panel above to change its settings and looks.'),
        el('ul', {},
          el('li', {}, 'Drag a widget from the list onto the panel to add it, or right-click the panel and choose Add widget here.'),
          el('li', {}, 'Click a widget in the list to see and set its settings, on the page or before adding it.'),
          el('li', {}, 'Drag a tile to move it; drag its edge or corner to resize. Tiles snap to the grid and never overlap.'),
          el('li', {}, 'Choose Canvas in the page settings to place and size tiles freely, layer them, and line them up with smart guides.'),
          el('li', {}, 'Keys: arrows move, Shift+arrows resize, Delete removes, Ctrl+D duplicates, [ and ] change layer, Ctrl+Z undoes.'))));
  }
  const def = edDef(t);
  return el('div', { class: 'card ed-inspector' },
    el('div', { class: 'ed-ins-head' },
      def ? edWidgetIcon(def) : el('div', { class: 'ed-w-icon' }, icon('fa-solid fa-puzzle-piece')),
      el('div', {},
        el('div', { class: 'ed-w-name' }, def ? def.name : (EW.PLUGIN_NAMES[t.plugin] || t.plugin)),
        el('div', { class: 'ed-w-desc' }, def ? def.desc : 'This plugin is not installed yet; the tile keeps its place.')),
      el('div', { class: 'ed-spacer' }),
      el('button', { class: 'icon-btn', title: 'Duplicate (Ctrl+D)', onclick: () => edDuplicateTile(t.id) }, icon('fa-regular fa-copy')),
      el('button', { class: 'icon-btn danger', title: 'Remove (Delete)', onclick: () => edDeleteTile(t.id) }, icon('fa-regular fa-trash-can'))),
    el('div', { class: 'ed-ins-cols' },
    el('div', { class: 'ed-ins-col' },
    el('div', { class: 'ed-sec' }, EW.isCanvas(edPage()) ? 'Position and size' : 'Size'),
    EW.isCanvas(edPage()) ? edCanvasNumbers(t) : el('div', { class: 'ed-row' }, el('span', {}, `${t.w} × ${t.h} cells at column ${t.x + 1}, row ${t.y + 1}`)),
    edSizePresets(t, def),
    EW.isCanvas(edPage()) ? el('div', { class: 'ed-inline' },
      el('button', { class: 'btn btn-small', title: 'Bring to front (])', onclick: () => edLayer(t.id, 'front') }, icon('fa-solid fa-angles-up', 'margin-right:6px'), 'Front'),
      el('button', { class: 'btn btn-small', title: 'Forward', onclick: () => edLayer(t.id, 'up') }, icon('fa-solid fa-angle-up')),
      el('button', { class: 'btn btn-small', title: 'Backward', onclick: () => edLayer(t.id, 'down') }, icon('fa-solid fa-angle-down')),
      el('button', { class: 'btn btn-small', title: 'Send to back ([)', onclick: () => edLayer(t.id, 'back') }, icon('fa-solid fa-angles-down', 'margin-right:6px'), 'Back')) : null,
    ...edAccount(t),
    ...edHiddenNote(t),
    ...edHttpApproval(t),
    def && def.props.length ? el('div', { class: 'ed-sec' }, 'Widget settings') : null,
    ...(def ? edFields(def, t) : [])),
    el('div', { class: 'ed-ins-col' },
    el('div', { class: 'ed-sec' }, 'Personalization'),
    ...edLooks(t))));
}

// An HTTP button sends nothing until its method and address are allowed
// here, in the Xenon-Edge window (a page imported from someone else cannot
// send requests on its own). Checked whenever the address changes.
const edHttpOk = new Map();
// A tile hidden on the panel (hold a tile there › −): said plainly, with the
// way back, since the preview only dims it.
function edHiddenNote(t) {
  if (!t || !EW.isHiddenTile(t)) return [];
  const showIt = () => edMutPage((p) => { const x = p.tiles.find((o) => o.id === t.id); if (!x) return false; x.props = { ...(x.props || {}) }; delete x.props._hidden; });
  return [el('div', { class: 'ed-http ask' },
    icon('fa-solid fa-eye-slash'),
    el('div', { class: 'ed-http-text' },
      el('b', {}, 'Hidden on the panel'),
      el('span', {}, 'It was hidden by holding it on the panel. It keeps its place and settings here; show it to put it back on the glass.')),
    el('button', { class: 'btn btn-small btn-accent', onclick: showIt }, icon('fa-solid fa-eye', 'margin-right:6px'), 'Show it'))];
}

function edHttpApproval(t) {
  if (!t || t.plugin !== 'http-button' || !api.httpApproved) return [];
  const p = EW.propsOf(EW.registry['http-button'], t.props);
  if (!p.url) return [];
  const spec = { method: p.method, url: p.url };
  const key = `${p.method} ${p.url}`;
  if (!edHttpOk.has(key)) {
    edHttpOk.set(key, null);
    api.httpApproved(spec).then((ok) => { edHttpOk.set(key, !!ok); edBump(); render(); }).catch(() => edHttpOk.set(key, false));
  }
  const ok = edHttpOk.get(key);
  if (ok === null) return [];
  const test = el('button', { class: 'btn btn-small', onclick: async () => {
    test.disabled = true;
    const r = await api.httpRequest({ method: p.method, url: p.url, headers: p.headers, body: p.body }).catch((err) => ({ ok: false, error: err.message }));
    test.disabled = false;
    const msg = r.error || `${r.status} ${r.statusText || ''} · ${r.ms} ms`;
    if (UI.toast) UI.toast(`${p.method} ${p.url}: ${msg}`, { kind: r.ok ? 'ok' : 'error' });
  } }, icon('fa-solid fa-paper-plane', 'margin-right:6px'), 'Send a test');
  return [el('div', { class: `ed-http ${ok ? 'ok' : 'ask'}` },
    icon(ok ? 'fa-solid fa-circle-check' : 'fa-solid fa-shield-halved'),
    el('div', { class: 'ed-http-text' },
      el('b', {}, ok ? 'Allowed' : 'Not allowed yet'),
      el('span', {}, ok ? `${p.method} ${p.url} can be sent from the panel.` : `Allow ${p.method} ${p.url} once and the button can send it. Headers and body can change without asking again.`)),
    ok ? test : el('button', { class: 'btn btn-small btn-accent', onclick: async () => {
      const r = await api.httpApprove(spec).catch((err) => ({ ok: false, error: err.message }));
      if (r && r.ok) { edHttpOk.set(key, true); if (UI.toast) UI.toast('Allowed. Tap the button on the panel to send it.'); } else if (UI.toast) UI.toast((r && r.error) || 'Could not allow it', { kind: 'error' });
      edBump(); render();
    } }, icon('fa-solid fa-check', 'margin-right:6px'), 'Allow'))];
}

// -------------------------------------------------------------- style strip

// The selected tile's family (other clocks for a clock, other reading cards
// for a gauge…) drawn live, at the tile's own shape, in one preview frame
// that is built once and kept across redraws. Tap one to swap it in place.
const edStyle = { box: null, frame: null, ready: false, sent: '', head: null, hits: null, view: 0, famId: '' };
function edStyleBox() {
  const frame = el('iframe', { class: 'ed-style-frame', src: 'dashboard.html?preview', tabindex: '-1', title: 'Style choices' });
  frame.addEventListener('load', () => { edStyle.ready = true; edStyle.sent = ''; edStyleUpdate(); });
  edStyle.frame = frame;
  edStyle.head = el('div', { class: 'ed-style-head' });
  edStyle.hits = el('div', { class: 'ed-style-hits' });
  edStyle.box = el('div', { class: 'card ed-style', hidden: true }, edStyle.head,
    el('div', { class: 'ed-style-stage' }, frame, edStyle.hits));
  return edStyle.box;
}
// Thumbnail size: the tile's own shape when at least four fit (or all of a
// small family), smaller otherwise; never under any member's smallest size.
function edStyleCell(t, members) {
  const minW = Math.max(...members.map((x) => edSizeLimits(x.plugin).min[0]));
  const minH = Math.max(...members.map((x) => edSizeLimits(x.plugin).min[1]));
  let w = Math.max(minW, Math.min(t.w, 16));
  let h = Math.max(minH, Math.min(t.h, 6));
  const want = Math.min(members.length, 4);
  while (Math.floor(16 / w) * Math.floor(6 / h) < want && (w > minW || h > minH)) {
    if ((w / 16 >= h / 6 && w > minW) || h <= minH) w--; else h--;
  }
  return { w, h, per: Math.max(1, Math.floor(16 / w) * Math.floor(6 / h)) };
}
function edStyleUpdate() {
  if (!edStyle.box) return;
  const t = edTile();
  const fam = t && EW.familyOf ? EW.familyOf(t) : null;
  edStyle.box.hidden = !fam;
  if (!fam) return;
  if (edStyle.famId !== `${fam.id}:${t.id}`) {
    edStyle.famId = `${fam.id}:${t.id}`;
    edStyle.view = Math.floor(fam.current / edStyleCell(t, fam.members).per);
  }
  const cell = edStyleCell(t, fam.members);
  const views = Math.ceil(fam.members.length / cell.per);
  edStyle.view = Math.max(0, Math.min(views - 1, edStyle.view));
  const shown = fam.members.slice(edStyle.view * cell.per, (edStyle.view + 1) * cell.per);
  const across = Math.floor(16 / cell.w);
  const host = edPage() || {};
  const tiles = shown.map((mb, i) => {
    const lim = edSizeLimits(mb.plugin);
    const w = Math.max(lim.min[0], Math.min(lim.max[0], cell.w));
    const h = Math.max(lim.min[1], Math.min(lim.max[1], cell.h));
    return { id: `st${i}`, plugin: mb.plugin, x: (i % across) * cell.w, y: Math.floor(i / across) * cell.h, w, h, props: { ...EW.swapProps(t, mb), demo: true } };
  });
  const page = { id: '_style', name: 'Style', layout: 'grid', grid: { cols: 16, rows: 6 }, skin: host.skin, look: host.look, bg: host.bg, tiles };
  const key = JSON.stringify(page);
  if (edStyle.ready && edStyle.frame.contentWindow && edStyle.sent !== key) {
    edStyle.sent = key;
    edStyle.frame.contentWindow.postMessage({ type: 'state', page, pages: ed.doc, sensors: state.sensors, sample: true, plugins: EW.pluginFrames.list }, '*');
  }
  const nav = (d) => { edStyle.view = (edStyle.view + d + views) % views; edStyleUpdate(); };
  edStyle.head.replaceChildren(...[
    el('div', { class: 'card-kicker' }, `STYLE · ${fam.label.toUpperCase()}`),
    el('span', { class: 'ed-dim' }, 'Tap one to swap: same place and size, your colours and the settings both share are kept.'),
    el('div', { class: 'ed-spacer' }),
    views > 1 ? el('div', { class: 'ed-style-nav' },
      el('button', { class: 'icon-btn', 'aria-label': 'Previous styles', onclick: () => nav(-1) }, icon('fa-solid fa-chevron-left')),
      el('span', { class: 'ed-dim' }, `${edStyle.view + 1} / ${views}`),
      el('button', { class: 'icon-btn', 'aria-label': 'More styles', onclick: () => nav(1) }, icon('fa-solid fa-chevron-right'))) : null].filter(Boolean));
  // Show only the rows in use: the stage is cut to their height.
  const A = EW.ARTBOARD;
  const usedH = Math.min(A.h, Math.max(...tiles.map((x) => { const r = EW.tileRect(page, x); return r.top + r.height; })) + A.padY);
  const stage = edStyle.frame.parentElement;
  stage.style.aspectRatio = `${A.w} / ${Math.round(usedH)}`;
  edStyle.frame.style.height = `${(A.h / usedH) * 100}%`;
  edStyle.hits.replaceChildren(...tiles.map((tile, i) => {
    const mb = shown[i];
    const r = EW.tileRect(page, tile);
    const now = edStyle.view * cell.per + i === fam.current;
    return el('button', {
      class: `ed-style-hit${now ? ' now' : ''}`, 'aria-pressed': now ? 'true' : 'false',
      'aria-label': `${EW.memberName(mb)}${now ? ' (this tile now)' : ''}`, title: EW.memberName(mb),
      style: `left:${(r.left / A.w) * 100}%;top:${(r.top / usedH) * 100}%;width:${(r.width / A.w) * 100}%;height:${(r.height / usedH) * 100}%`,
      onclick: () => { if (!now) edReplaceTile(t.id, mb.plugin, EW.swapProps(t, mb)); },
    }, el('span', { class: 'ed-style-name' }, now ? `${EW.memberName(mb)} · now` : EW.memberName(mb)));
  }));
}

// ------------------------------------------------------------------ gallery

// Templates matching the gallery's group chip and search box.
function edTemplatesShown() {
  const q = (ed.tplQuery || '').trim().toLowerCase();
  return EW.TEMPLATES.filter((t) => (!ed.tplGroup || ed.tplGroup === 'all' || t.group === ed.tplGroup)
    && (!q || `${t.name} ${t.desc} ${t.tiles.map((x) => x.plugin.replace('plugin:dev.edgeline.', '')).join(' ')}`.toLowerCase().includes(q)));
}

const PLUGIN_NAMES = { spotify: 'Spotify', ytmusic: 'YouTube Music', slack: 'Slack', discord: 'Discord', codenotch: 'Codenotch', notes: 'Notes & Tasks' };
// The plugins a template uses, as small badges under its description.
function edTplPlugins(tpl) {
  const names = [...new Set(tpl.tiles.map((t) => t.plugin).filter((p) => p.startsWith('plugin:dev.edgeline.'))
    .map((p) => p.slice(20).replace(/#.*$/, '')).map((p) => PLUGIN_NAMES[p] || p))];
  if (tpl.tiles.some((t) => t.plugin === 'launcher')) names.push('Launcher');
  return names.length ? el('div', { class: 'ed-tpl-plugins' }, ...names.map((n) => el('span', {}, n))) : null;
}

function edGalleryFilter() {
  const pick = (g) => { ed.tplGroup = g; edBump(); render(); const gal = document.querySelector('.ed-gallery'); if (gal) gal.scrollTop = 0; };
  const count = (g) => EW.TEMPLATES.filter((t) => t.group === g).length;
  const search = el('input', { class: 'input ed-tpl-search', type: 'search', placeholder: 'Search templates, widgets, plugins…', value: ed.tplQuery || '' });
  search.addEventListener('input', () => {
    ed.tplQuery = search.value; edBump(); render();
    const again = document.querySelector('.ed-tpl-search');
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });
  return el('div', { class: 'ed-tpl-filter' },
    el('button', { class: `chip${!ed.tplGroup || ed.tplGroup === 'all' ? ' on' : ''}`, onclick: () => pick('all') }, `All (${EW.TEMPLATES.length})`),
    ...EW.TEMPLATE_GROUPS.map(([g, label]) => el('button', { class: `chip${ed.tplGroup === g ? ' on' : ''}`, onclick: () => pick(g) }, `${label} (${count(g)})`)),
    el('div', { class: 'ed-spacer' }),
    search);
}

function edGallery() {
  if (!ed.gallery) return null;
  const close = () => { ed.gallery = false; edBump(); render(); };
  const add = (page) => {
    close();
    ed.sel = '';
    edCommit((x) => { x.pages.push(page); }).then((ok) => { if (ok) edSelectPage(page.id); });
  };
  const ids = ed.doc.pages.map((p) => p.id);
  const blankId = (() => { let id = 'page'; for (let n = 2; ids.includes(id); n++) id = `page-${n}`; return id; })();
  const thumb = (page) => {
    const f = el('iframe', { class: 'ed-thumb-frame', src: 'dashboard.html?preview', tabindex: '-1' });
    f.addEventListener('load', () => {
      const send = () => f.contentWindow && f.contentWindow.postMessage({ type: 'state', page, sensors: state.sensors, sample: true, pages: ed.doc, plugins: EW.pluginFrames.list }, '*');
      send();
      setTimeout(send, 300);
    });
    return el('div', { class: 'ed-thumb' }, f);
  };
  return el('div', { class: 'ed-modal', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
    el('div', { class: 'ed-modal-box' },
      el('div', { class: 'ed-modal-head' },
        el('div', { class: 'ed-w-name' }, 'Add a page'),
        el('div', { class: 'ed-dim' }, 'Templates are copied into your pages, where you can change anything.'),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'icon-btn', onclick: close }, '✕')),
      edGalleryFilter(),
      el('div', { class: 'ed-gallery' },
        ed.tplGroup && ed.tplGroup !== 'all' || ed.tplQuery ? null : el('div', { class: 'ed-tpl blank', onclick: () => add({ id: blankId, name: 'My page', skin: 'night', orientation: 'landscape', grid: { cols: 16, rows: 6 }, inputLock: null, tiles: [] }) },
          el('div', { class: 'ed-thumb empty' }, icon('fa-solid fa-plus')),
          el('div', { class: 'ed-tpl-name' }, 'Blank grid'),
          el('div', { class: 'ed-dim' }, 'Tiles snap to a 16 × 6 grid.')),
        ed.tplGroup && ed.tplGroup !== 'all' || ed.tplQuery ? null : el('div', { class: 'ed-tpl blank', onclick: () => add({ id: blankId, name: 'My canvas', skin: 'night', layout: 'canvas', orientation: 'landscape', grid: { cols: EW.CANVAS.cols, rows: EW.CANVAS.rows }, inputLock: null, tiles: [] }) },
          el('div', { class: 'ed-thumb empty lattice' }, icon('fa-solid fa-object-group')),
          el('div', { class: 'ed-tpl-name' }, 'Blank canvas'),
          el('div', { class: 'ed-dim' }, 'Place and size widgets freely.')),
        ...edTemplatesShown().map((tpl) => {
          const page = EW.pageFromTemplate(tpl, ids);
          return el('div', { class: 'ed-tpl', onclick: () => add(page) },
            thumb(page),
            el('div', { class: 'ed-tpl-name' }, tpl.name, tpl.layout === 'canvas' ? el('span', { class: 'ed-tpl-badge' }, 'Canvas') : null),
            el('div', { class: 'ed-dim' }, tpl.desc.replace(/^Canvas: (.)/, (_, ch) => ch.toUpperCase())),
            edTplPlugins(tpl));
        }))));
}

// Theme chips sit where the page chips used to, so choosing a theme costs the
// fixed-height page no extra room. Each carries a swatch of its own ground,
// card and accent, which says more than the name does.

// ---------------------------------------------------------------- assembly

function edBuild() {
  const frame = el('iframe', { class: 'ed-frame', src: 'dashboard.html?preview', tabindex: '-1', title: 'Panel preview' });
  const overlay = el('div', { class: 'ed-overlay' });
  overlay.addEventListener('pointerdown', edPointerDown);
  overlay.addEventListener('pointermove', edPointerMove);
  overlay.addEventListener('pointerup', edPointerUp);
  overlay.addEventListener('pointercancel', edPointerUp);
  overlay.addEventListener('dragover', edDragOver);
  overlay.addEventListener('dragleave', () => edClearGhost());
  overlay.addEventListener('drop', edDrop);
  overlay.addEventListener('contextmenu', (e) => edContextMenu(e));
  ed.frame = frame;
  ed.overlay = overlay;
  // A committed change is done with its control: let go of it so the next
  // redraw (which may add fields that depend on it) is not held back.
  const letGo = (e) => {
    const t = e.target;
    if (t && /^(SELECT|INPUT|TEXTAREA)$/.test(t.tagName) && t.type !== 'search') setTimeout(() => { if (document.activeElement === t) t.blur(); }, 0);
  };
  new ResizeObserver(() => edDrawOverlay()).observe(overlay);
  const part = (name) => (ed.parts[name] = el('div', { class: `ed-part-${name}` }));
  // Each tab gets the full width: Widgets (the palette) and Widget settings
  // (the selected tile) are separate panels.
  ed.cols = el('div', { class: 'ed-tabpanel', role: 'tabpanel', id: 'ed-panel-widgets', 'aria-labelledby': 'ed-tab-widgets' }, part('palette'));
  ed.inspectBox = el('div', { class: 'ed-tabpanel', role: 'tabpanel', id: 'ed-panel-inspect', 'aria-labelledby': 'ed-tab-inspect' }, edStyleBox(), part('inspector'));
  ed.root = el('div', { class: 'ed' },
    part('header'), part('banner'), part('pages'),
    el('div', { class: 'ed-stage' }, frame, overlay, edStageGrip()),
    part('tabs'),
    part('settings'),
    ed.cols,
    ed.inspectBox,
    part('gallery'));
  edApplyStageSize();
  ed.parts.settings.setAttribute('role', 'tabpanel');
  ed.root.addEventListener('change', letGo);
  edDragScroll(ed.root);
}

// The editor's sections, one at a time under the panel preview.
const ED_TABS = [
  ['widgets', 'Widgets', 'fa-solid fa-shapes'],
  ['page', 'Page', 'fa-regular fa-file'],
  ['look', 'Look', 'fa-solid fa-palette'],
  ['background', 'Background', 'fa-solid fa-mountain-sun'],
  ['inspect', 'Widget settings', 'fa-solid fa-sliders'],
];
function edSetTab(id) { ed.tab = id; edBump(); render(); }
function edTabs() {
  const go = (e, d) => {
    const i = ED_TABS.findIndex(([id]) => id === ed.tab);
    const next = ED_TABS[(i + d + ED_TABS.length) % ED_TABS.length][0];
    e.preventDefault(); edSetTab(next);
    setTimeout(() => { const b = document.getElementById(`ed-tab-${next}`); if (b) b.focus(); }, 30);
  };
  return el('div', { class: 'ed-tabs', role: 'tablist', 'aria-label': 'Editor sections' },
    ...ED_TABS.map(([id, label, ic]) => el('button', {
      class: `ed-tab${ed.tab === id ? ' on' : ''}`, role: 'tab', id: `ed-tab-${id}`,
      'aria-selected': ed.tab === id ? 'true' : 'false', 'aria-controls': ['widgets', 'inspect'].includes(id) ? `ed-panel-${id}` : 'ed-panel-settings',
      tabindex: ed.tab === id ? '0' : '-1',
      onclick: () => edSetTab(id),
      onkeydown: (e) => { if (e.key === 'ArrowRight') go(e, 1); else if (e.key === 'ArrowLeft') go(e, -1); },
    }, icon(ic, 'margin-right:8px'), label,
      id === 'inspect' && edTile() ? el('span', { class: 'ed-tab-badge' }, (edDef(edTile()) || {}).name || '') : null)));
}
function edShowTab() {
  const t = ed.tab;
  ed.parts.settings.hidden = !(t === 'page' || t === 'look' || t === 'background');
  ed.parts.settings.id = 'ed-panel-settings';
  if (ed.cols) ed.cols.hidden = t !== 'widgets';
  if (ed.inspectBox) ed.inspectBox.hidden = t !== 'inspect';
}

// Chromium does not scroll while something is dragged. Near the top or bottom
// of the window the page scrolls by itself, so a widget picked lower down can
// still reach the panel preview (which also stays pinned while there is room).
function edDragScroll(root) {
  let raf = 0, dy = 0;
  const scroller = () => root.closest('main') || document.scrollingElement;
  const tick = () => { if (!dy) { raf = 0; return; } scroller().scrollBy(0, dy); raf = requestAnimationFrame(tick); };
  root.addEventListener('dragover', (e) => {
    const box = scroller().getBoundingClientRect();
    const top = e.clientY - box.top, bottom = box.bottom - e.clientY, zone = 90;
    dy = top < zone ? -Math.ceil((zone - top) / 4) : bottom < zone ? Math.ceil((zone - bottom) / 4) : 0;
    if (dy && !raf) raf = requestAnimationFrame(tick);
  });
  const stop = () => { dy = 0; };
  root.addEventListener('dragend', stop);
  root.addEventListener('drop', stop);
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) stop(); });
}

// A text field or dropdown being used: rebuilding would take it away mid-edit.
// Buttons, toggles and checkboxes keep focus after a click and must not
// block a redraw.
function edHolding(container) {
  const a = document.activeElement;
  if (!a || !container.contains(a)) return false;
  if (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') return true;
  return a.tagName === 'INPUT' && !/^(checkbox|radio|file|color|range|button)$/.test(a.type);
}

function edRebuild(only) {
  const p = ed.parts;
  const page = edPage();
  const want = (n) => !only || only === n;
  // Picking a tile on the preview (or dropping a new one) shows its settings.
  if (ed.sel && ed.sel !== ed.lastSel) ed.tab = 'inspect';
  ed.lastSel = ed.sel;
  // A redraw must not move the window: hold the page's height while the new
  // content is shorter, so the scroll position stays where it was.
  const sc = ed.root.closest('main');
  const top = sc ? sc.scrollTop : 0;
  // Scrolling lists inside the editor keep their place across a redraw too.
  const inner = {};
  for (const cls of ['ed-strip', 'ed-pal-list']) {
    const n = ed.root.querySelector(`.${cls}`);
    if (n) inner[cls] = [n.scrollLeft, n.scrollTop];
  }
  if (p.tabs) { fill(p.tabs, edTabs()); edShowTab(); }
  if (want('header')) fill(p.header, edHeader());
  if (want('banner')) fill(p.banner,
    ed.error ? el('div', { class: 'banner warn' }, icon('fa-solid fa-triangle-exclamation'), el('span', {}, ed.error),
      el('button', { class: 'icon-btn', style: 'margin-left:auto', onclick: () => { ed.error = ''; edBump(); render(); } }, '✕')) : null,
    ed.note ? el('div', { class: 'banner' }, icon('fa-solid fa-circle-info'), el('span', {}, ed.note)) : null);
  if (!page) return;
  if (want('pages')) { patch(p.pages, edPagesBar()); edFeedThumbs(); }
  if (want('settings') && !edHolding(p.settings)) fill(p.settings, edPageSettings());
  if (want('palette') && !(only !== 'palette' && p.palette.contains(document.activeElement))) {
    const search = p.palette.querySelector('.ed-search');
    const caret = search && document.activeElement === search ? search.selectionStart : -1;
    fill(p.palette, edPalette());
    if (caret >= 0) { const s = p.palette.querySelector('.ed-search'); s.focus(); s.setSelectionRange(caret, caret); }
  }
  if (want('inspector') && !edHolding(p.inspector)) {
    const sc = p.inspector.querySelector('.li-bm-list');
    const keep = sc ? sc.scrollTop : 0;
    fill(p.inspector, edInspector());
    const sc2 = p.inspector.querySelector('.li-bm-list');
    if (sc2) sc2.scrollTop = keep;
  }
  if (want('gallery')) fill(p.gallery, edGallery());
  if (want('inspector')) edStyleUpdate();
  const stage = ed.root.querySelector('.ed-stage');
  if (stage) stage.classList.toggle('portrait', !!ed.portrait);
  for (const [cls, [l, t]] of Object.entries(inner)) {
    const n = ed.root.querySelector(`.${cls}`);
    if (n && (n.scrollLeft !== l || n.scrollTop !== t)) { n.scrollLeft = l; n.scrollTop = t; }
  }
  if (sc) edHoldScroll(sc, top);
  if (!only) { edDrawOverlay(); edSyncPreview(true); }
}

// The spare room added below the editor so a redraw does not pull the window
// up; it melts away as the user scrolls up past it.
function edHoldScroll(sc, top) {
  const pad = parseFloat(ed.root.style.paddingBottom) || 0;
  const content = sc.scrollHeight - pad;
  const need = Math.max(0, Math.ceil(top + sc.clientHeight - content));
  if (need !== pad) ed.root.style.paddingBottom = need ? `${need}px` : '';
  if (Math.abs(sc.scrollTop - top) > 1) sc.scrollTop = top;
  if (!ed.scrollHooked) {
    ed.scrollHooked = true;
    sc.addEventListener('scroll', () => {
      const p = parseFloat(ed.root.style.paddingBottom) || 0;
      if (!p) return;
      const c = sc.scrollHeight - p;
      const n = Math.max(0, Math.ceil(sc.scrollTop + sc.clientHeight - c));
      if (n < p) ed.root.style.paddingBottom = n ? `${n}px` : '';
    }, { passive: true });
  }
}

// The panel turned (or was turned back): follow it, unless a view was picked.
if (api.onPanelOrientation) api.onPanelOrientation((o) => {
  if (ed.orientManual) return;
  ed.portrait = o === 'portrait';
  ed.sel = '';
  edBump();
  if (state.tab === 'dashboard') render();
});

PAGES.dashboard = (host) => {
  if (!ed.root) edBuild();
  if (host.firstChild !== ed.root) fill(host, ed.root);
  if (!ed.doc) edLoad();
  if (!ed.orientLoaded) {
    // Start in the view the panel is in (portrait when the Edge is turned).
    ed.orientLoaded = true;
    api.dashboardState().then((s) => {
      if (!ed.orientManual && s.orientation) { ed.portrait = s.orientation === 'portrait'; edBump(); render(); }
    }).catch(() => { ed.orientLoaded = false; });
  }
  if (!ed.openLoaded) {
    ed.openLoaded = true;
    api.dashboardState().then((s) => { ed.open = s.open; edBump(); render(); }).catch(() => { ed.openLoaded = false; });
  }
  if (!ed.streaming && state.connected) {
    // The preview draws real readings, so the stream runs while this page is
    // in use (the panel window asks for the same stream; this only adds).
    ed.streaming = true;
    api.call('sensors.stream', { enabled: true, intervalMs: 1000, processes: true }).catch(() => { ed.streaming = false; });
    api.call('ddc.state').then((d) => { state.ddcRaw = d; }).catch(() => {});
    api.call('profiles.list').then((r) => { ed.profiles = r; }).catch(() => {});
  }
  if (ed.v !== ed.drawn) {
    ed.drawn = ed.v;
    edRebuild();
  } else {
    edSyncPreview(false);
  }
};

api.onDashboardStatus((v) => { ed.open = !!(v && v.open); edBump(); render(); });

// Edits made elsewhere (the panel ticking a to-do, a swipe to the next page,
// another window) arrive as pages events.
api.onEvent((msg) => {
  if (msg.event === 'pages' && msg.data) {
    edAccept(msg.data);
    if (state.tab === 'dashboard') render();
  } else if (msg.event === 'ddc') {
    state.ddcRaw = msg.data;
  }
});

// The editor guards its own fields (edHolding), so the window's blanket
// "a field has focus, skip this page" rule would only delay it.
PAGES.dashboard.selfGuarded = true;
