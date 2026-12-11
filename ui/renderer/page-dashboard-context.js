// Xenon-Edge: right-click on the Dashboard editor's preview.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// On a tile: settings, replace with another widget (keeps place, size where
// it fits, and the tile's own colours), duplicate, size, layer and align (on a
// canvas), delete. On an empty spot: add a widget there, tidy the page, page
// look and background. The widget picker is a small window with search and
// categories, shared by "Replace with…" and "Add widget here…".
'use strict';

// Keeps the tile's place; fits the new widget's sizes; keeps colour and
// look settings (props starting with "_") but not the old widget's options.
function edReplaceTile(id, plugin) {
  const page = edPage();
  const t = page && page.tiles.find((x) => x.id === id);
  if (!t || t.plugin === plugin) return;
  const lim = edSizeLimits(plugin);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let w = clamp(t.w, lim.min[0], lim.max[0]);
  let h = clamp(t.h, lim.min[1], lim.max[1]);
  let spot = { x: Math.min(t.x, page.grid.cols - w), y: Math.min(t.y, page.grid.rows - h) };
  if (EW.overlaps({ ...page, tiles: page.tiles.filter((x) => x.id !== id) }, { id, ...spot, w, h })) {
    const free = EW.findSpot(page, w, h, id) || EW.findSpot(page, lim.min[0], lim.min[1], id);
    if (!free) { edFlash('No room for that widget here: make space first.', true); return; }
    if (!EW.findSpot(page, w, h, id)) { w = lim.min[0]; h = lim.min[1]; }
    spot = free;
  }
  const keep = Object.fromEntries(Object.entries(t.props || {}).filter(([k]) => k.startsWith('_')));
  edMutTile(id, (x) => { x.plugin = plugin; x.props = keep; x.x = spot.x; x.y = spot.y; x.w = w; x.h = h; })
    .then((ok) => { if (ok) { ed.sel = id; ed.tab = 'widgets'; edBump(); render(); } });
}

// Lays every tile out again in reading order, packed from the top left at
// its current size (or its smallest when that no longer fits).
function edTidy() {
  const page = edPage();
  if (!page || !page.tiles.length) return;
  const order = [...page.tiles].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = [];
  for (const t of order) {
    const probe = { ...page, tiles: placed };
    let spot = EW.findSpot(probe, t.w, t.h);
    let size = [t.w, t.h];
    if (!spot || (EW.isCanvas(page) && EW.overlaps(probe, { id: t.id, ...spot, w: t.w, h: t.h }))) {
      const lim = edSizeLimits(t.plugin);
      spot = EW.findSpot(probe, lim.min[0], lim.min[1]);
      size = lim.min;
    }
    if (!spot) { edFlash('Not everything fits when packed: remove a widget or use a finer grid.', true); return; }
    placed.push({ ...t, x: spot.x, y: spot.y, w: size[0], h: size[1] });
  }
  edMutPage((p) => {
    const by = new Map(placed.map((t) => [t.id, t]));
    p.tiles = p.tiles.map((t) => ({ ...t, ...(by.get(t.id) ? { x: by.get(t.id).x, y: by.get(t.id).y, w: by.get(t.id).w, h: by.get(t.id).h } : {}) }));
  }).then((ok) => { if (ok) edFlash('Tidied: widgets packed in reading order. Undo puts them back.'); });
}

// Canvas only: line a tile up with the panel's edges or centre.
function edAlignTile(id, how) {
  const page = edPage();
  edMutTile(id, (t) => {
    const { cols, rows } = page.grid;
    if (how === 'left') t.x = 0;
    else if (how === 'right') t.x = cols - t.w;
    else if (how === 'top') t.y = 0;
    else if (how === 'bottom') t.y = rows - t.h;
    else if (how === 'hcenter') t.x = Math.round((cols - t.w) / 2);
    else if (how === 'vcenter') t.y = Math.round((rows - t.h) / 2);
  });
}

function edSizeTile(id, which) {
  const page = edPage();
  const t = page && page.tiles.find((x) => x.id === id);
  if (!t) return;
  const lim = edSizeLimits(t.plugin);
  const [w, h] = which === 'min' ? lim.min : which === 'max' ? lim.max : lim.def;
  const cand = { id, x: Math.min(t.x, page.grid.cols - w), y: Math.min(t.y, page.grid.rows - h), w, h };
  if (EW.overlaps(page, cand)) { edFlash('Not enough free space around it for that size.', true); return; }
  edMutTile(id, (x) => { x.x = cand.x; x.y = cand.y; x.w = w; x.h = h; });
}

// ------------------------------------------------------------ widget picker

function edPicker({ title, current, onPick }) {
  const box = el('div', { class: 'ed-modal ed-picker', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  let q = '';
  let cat = 'all';
  const list = el('div', { class: 'ed-picker-list', role: 'listbox', 'aria-label': 'Widgets' });
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const draw = () => {
    const needle = q.trim().toLowerCase();
    const items = EW.order.map((id) => EW.registry[id])
      .filter((d) => (cat === 'all' || d.category === cat) && (!needle || `${d.name} ${d.desc} ${d.category}`.toLowerCase().includes(needle)));
    list.replaceChildren(...(items.length ? items.map((d) => el('button', {
      class: `ed-picker-item${d.id === current ? ' current' : ''}`, role: 'option', 'aria-selected': d.id === current ? 'true' : 'false',
      title: d.desc, onclick: () => { close(); onPick(d.id); },
    },
      el('span', { class: 'ed-picker-ic', style: d.color ? `--c:${d.color}` : '' }, icon(d.icon || 'fa-solid fa-puzzle-piece')),
      el('span', { class: 'ed-picker-txt' }, el('b', {}, d.name), el('span', {}, d.desc || '')),
      d.id === current ? el('span', { class: 'ed-picker-now' }, 'current') : null))
      : [el('div', { class: 'ed-dim', style: 'padding:18px' }, 'No widget matches.')]));
  };
  const chips = el('div', { class: 'ed-cats' });
  const drawChips = () => chips.replaceChildren(...[{ id: 'all', label: 'All', icon: 'fa-solid fa-border-all' }, ...EW.CATEGORIES].map((c) => el('button', {
    class: `chip${cat === c.id ? ' on' : ''}`, 'aria-pressed': cat === c.id ? 'true' : 'false',
    onclick: () => { cat = c.id; drawChips(); draw(); },
  }, icon(c.icon, 'margin-right:6px;font-size:11px'), c.label)));
  const search = el('input', { class: 'input', type: 'search', placeholder: 'Search widgets', 'aria-label': 'Search widgets',
    oninput: (e) => { q = e.target.value; draw(); } });
  box.append(el('div', { class: 'ed-modal-box ed-picker-box' },
    el('div', { class: 'ed-modal-head' },
      el('div', { class: 'card-kicker' }, title),
      el('div', { class: 'ed-spacer' }),
      el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: close }, icon('fa-solid fa-xmark'))),
    search, chips, list));
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', onKey, true);
  drawChips(); draw();
  document.body.append(box);
  setTimeout(() => search.focus(), 30);
}

// -------------------------------------------------------------- the menus

function edContextMenu(e) {
  const page = edPage();
  if (!page) return;
  e.preventDefault();
  closeMoreMenu && closeMoreMenu(false);
  const tileEl = e.target.closest('[data-tile]');
  const canvas = EW.isCanvas(page);
  if (tileEl) {
    const t = page.tiles.find((x) => x.id === tileEl.dataset.tile);
    if (!t) return;
    if (ed.sel !== t.id) { ed.sel = t.id; edBump(); render(); }
    const def = edDef(t);
    const name = def ? def.name : (EW.PLUGIN_NAMES[t.plugin] || t.plugin);
    const i = page.tiles.indexOf(t);
    contextMenu(e.clientX, e.clientY, [
      { label: 'Settings', icon: 'fa-solid fa-sliders', onclick: () => { ed.sel = t.id; edSetTab('widgets'); } },
      { label: 'Replace with…', icon: 'fa-solid fa-right-left', onclick: () => edPicker({ title: `REPLACE ${name.toUpperCase()} WITH`, current: t.plugin, onPick: (p) => edReplaceTile(t.id, p) }) },
      { label: 'Duplicate', icon: 'fa-regular fa-copy', hint: 'Ctrl+D', onclick: () => edDuplicateTile(t.id) },
      'sep',
      { label: 'Default size', icon: 'fa-solid fa-expand', onclick: () => edSizeTile(t.id, 'def') },
      { label: 'Smallest size', icon: 'fa-solid fa-compress', onclick: () => edSizeTile(t.id, 'min') },
      canvas ? 'sep' : null,
      canvas ? { label: 'Bring to front', icon: 'fa-solid fa-angles-up', disabled: i === page.tiles.length - 1, hint: ']', onclick: () => edLayer(t.id, 'front') } : null,
      canvas ? { label: 'Send to back', icon: 'fa-solid fa-angles-down', disabled: i === 0, hint: '[', onclick: () => edLayer(t.id, 'back') } : null,
      canvas ? { label: 'Centre on the panel', icon: 'fa-solid fa-arrows-to-dot', onclick: () => { edAlignTile(t.id, 'hcenter'); setTimeout(() => edAlignTile(t.id, 'vcenter'), 80); } } : null,
      canvas ? { label: 'Centre across', icon: 'fa-solid fa-arrows-left-right-to-line', onclick: () => edAlignTile(t.id, 'hcenter') } : null,
      canvas ? { label: 'To the left edge', icon: 'fa-solid fa-align-left', onclick: () => edAlignTile(t.id, 'left') } : null,
      canvas ? { label: 'To the right edge', icon: 'fa-solid fa-align-right', onclick: () => edAlignTile(t.id, 'right') } : null,
      'sep',
      { label: 'Tidy the page', icon: 'fa-solid fa-wand-magic-sparkles', onclick: edTidy },
      'sep',
      { label: 'Delete', icon: 'fa-regular fa-trash-can', danger: true, hint: 'Del', onclick: () => edDeleteTile(t.id) },
    ], { heading: name, label: `${name} actions`, focusBack: tileEl });
    return;
  }
  const g = edGeom(page, ed.overlay.clientWidth);
  const { px, py } = edLocal(e);
  const cell = g.cellAt(px, py);
  contextMenu(e.clientX, e.clientY, [
    { label: 'Add widget here…', icon: 'fa-solid fa-plus', onclick: () => edPicker({ title: 'ADD A WIDGET', onPick: (p) => edAddWidget(p, cell) }) },
    { label: 'Tidy the page', icon: 'fa-solid fa-wand-magic-sparkles', disabled: !page.tiles.length, onclick: edTidy },
    'sep',
    { label: 'Page settings', icon: 'fa-regular fa-file', onclick: () => edSetTab('page') },
    { label: 'Look and skin', icon: 'fa-solid fa-palette', onclick: () => edSetTab('look') },
    { label: 'Background', icon: 'fa-solid fa-mountain-sun', onclick: () => edSetTab('background') },
    'sep',
    { label: page.id === ed.doc.active ? 'On the panel now' : 'Show on panel', icon: 'fa-solid fa-upload', disabled: page.id === ed.doc.active, onclick: () => edDeploy(page.id) },
  ], { heading: page.name, label: 'Page actions' });
}
