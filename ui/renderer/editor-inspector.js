// Xenon-Edge: the Dashboard editor's inspector, the settings of one widget.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// What the panel beside the preview shows for the selected tile: its size,
// its account, its own settings and its looks. A widget picked in the list
// that is not on the page yet gets the same panel as a draft. The Style
// strip (the tile's family, drawn live) is here too. Moved out of
// page-dashboard.js; it uses that file's state (ed) and helpers.
'use strict';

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
        el('div', { class: 'ed-dim', style: 'margin-bottom:8px' }, 'Pick a widget on this page, or click one on the preview:'),
        el('div', { class: 'ed-pick-row' }, ...tiles.map((x) => {
          const d = edDef(x);
          return el('button', { class: 'chip', onclick: () => { ed.sel = x.id; edBump(); render(); } },
            d ? edWidgetIcon(d) : icon('fa-solid fa-puzzle-piece', 'margin-right:6px'),
            el('span', {}, d ? d.name : (EW.PLUGIN_NAMES[x.plugin] || x.plugin)));
        }))) : null,
      el('div', { class: 'ed-hint' },
        el('p', {}, 'Click a tile on the preview to change its settings and looks. They stay here, beside it, while you edit.'),
        el('ul', {},
          el('li', {}, 'Drag a widget from the list onto the panel to add it, or right-click the panel and choose Add widget here.'),
          el('li', {}, 'Click a widget in the list to see and set its settings, on the page or before adding it.'),
          el('li', {}, 'Drag a tile to move it; drag its edge or corner to resize. Tiles snap to the grid and never overlap.'),
          el('li', {}, 'Choose Canvas in the page settings to place and size tiles freely, layer them, and line them up with smart guides.'),
          el('li', {}, 'Keys: arrows move, Shift+arrows resize, Ctrl+arrows select the next tile, Delete removes, Ctrl+D duplicates, [ and ] change layer, Ctrl+Z undoes.'))));
  }
  const def = edDef(t);
  return el('div', { class: 'card ed-inspector' },
    el('div', { class: 'ed-ins-head' },
      def ? edWidgetIcon(def) : el('div', { class: 'ed-w-icon' }, icon('fa-solid fa-puzzle-piece')),
      el('div', {},
        el('div', { class: 'ed-w-name' }, def ? def.name : (EW.PLUGIN_NAMES[t.plugin] || t.plugin)),
        el('div', { class: 'ed-w-desc' }, def ? def.desc : 'This plugin is not installed yet; the tile keeps its place.')),
      el('div', { class: 'ed-spacer' }),
      el('button', { class: 'icon-btn', title: 'Duplicate (Ctrl+D)', 'aria-label': 'Duplicate', onclick: () => edDuplicateTile(t.id) }, icon('fa-regular fa-copy')),
      el('button', { class: 'icon-btn danger', title: 'Remove (Delete)', 'aria-label': 'Remove', onclick: () => edDeleteTile(t.id) }, icon('fa-regular fa-trash-can'))),
    edStyleLink(t),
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
// How many styles the selected tile can be swapped between (0: none).
function edStyleCount() {
  const t = edTile();
  const fam = t && EW.familyOf ? EW.familyOf(t) : null;
  return fam ? fam.members.length : 0;
}
// In the settings panel: the tile's style by name, and the way to the others.
function edStyleLink(t) {
  const fam = EW.familyOf ? EW.familyOf(t) : null;
  if (!fam || fam.members.length < 2) return null;
  return el('button', { class: 'ed-style-link', title: 'Show this widget\'s other styles under the preview', onclick: () => edSetTab('style') },
    icon('fa-solid fa-swatchbook'),
    el('span', { class: 'ed-style-link-text' }, el('b', {}, 'Style'), el('span', {}, EW.memberName(fam.members[fam.current] || fam.members[0]))),
    el('span', { class: 'ed-tab-badge' }, String(fam.members.length)),
    icon('fa-solid fa-chevron-right'));
}
function edStyleUpdate() {
  if (!edStyle.box) return;
  const t = edTile();
  const fam = t && EW.familyOf ? EW.familyOf(t) : null;
  edStyle.box.hidden = !fam;
  if (ed.styleNone) {
    ed.styleNone.hidden = !!fam;
    if (!fam) fill(ed.styleNone, icon('fa-solid fa-swatchbook'), el('span', {}, t ? 'This widget comes in one style.' : 'Select a tile on the preview to see its other styles here.'));
  }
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

