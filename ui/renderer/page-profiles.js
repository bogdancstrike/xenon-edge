// EdgeLine: the Profiles page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A profile is a named collection of pages: the running profile decides which
// pages the panel steps through (swipes, Page Up/Down, the Alt+` hold menu).
// Each one can also bring a picture snapshot along. Picture snapshots (the
// panel's picture values, preset, RGB gain, touch mode, calibration) are kept
// below, as before.
'use strict';

const EWP = window.EdgeWidgets;
const pf = { open: '', iconFor: '', confirmDelete: '', msg: '', bad: false, migrated: false };

// Picture snapshots, cached separately because the list is only fetched when
// it changes, not on every event.
const profileState = { list: [], active: '', directory: '', loaded: false, busy: false, error: '' };

async function loadProfiles() {
  try {
    const r = await api.call('profiles.list');
    profileState.list = r.profiles || [];
    profileState.active = r.active || '';
    profileState.directory = r.directory || '';
    profileState.error = '';
  } catch (err) {
    profileState.error = err.message;
  }
  profileState.loaded = true;
  render();
}

async function profileAction(fn) {
  if (profileState.busy) return;
  profileState.busy = true;
  profileState.error = '';
  render();
  try { await fn(); } catch (err) { profileState.error = err.message; }
  profileState.busy = false;
  await loadProfiles();
}

function pfSay(msg, bad) { pf.msg = msg; pf.bad = !!bad; render(); }

// The first time EdgeLine sees a document without profiles, it adds the five
// starter profiles; Everyday holds the pages the user already had. The other
// ready-made profiles are offered on the page, one by one.
async function pfMigrate() {
  if (pf.migrated || !ed.doc) return;
  pf.migrated = true;
  if (Array.isArray(ed.doc.profiles)) return;
  await edCommit((doc) => { EWP.addPresetProfiles(doc, EWP.STARTER_PROFILES); }, { noUndo: true });
}

const pfProfiles = () => (ed.doc && ed.doc.profiles) || [];

async function pfAddPresets(ids) {
  const before = pfProfiles().length;
  const ok = await edCommit((doc) => { EWP.addPresetProfiles(doc, ids); }, { noUndo: true });
  if (!ok) return;
  const added = pfProfiles().length - before;
  const skipped = EWP.presetsSkipped;
  pfSay(skipped.length
    ? `${added ? `Added ${added}. ` : ''}No room for ${skipped.join(', ')}: a profile's pages count towards the 32-page limit (16 profiles at most). Delete a few pages, then try again.`
    : added === 1 ? 'Added. Its pages are copies of the templates, so change anything you like.' : `Added ${added} profiles.`, !!skipped.length);
}

// Ready-made profiles the user does not have yet: what is in them, and an Add.
function pfReadyMade(missing) {
  if (!missing.length) return null;
  const tplName = (ref) => (ref === '*' ? 'your pages' : ref === 'discord' ? 'Discord' : (EWP.TEMPLATES.find((t) => t.id === ref) || {}).name || ref);
  return el('div', { class: 'pf-ready' },
    sectionHead('Ready-made profiles', { count: missing.length, note: 'Each adds its pages (copies of the templates, yours to change) and a profile that pages through them.' }),
    el('div', { class: 'pf-ready-grid' }, ...missing.map((pre) => el('div', { class: 'pf-ready-item', style: `--c:${pre.color}` },
      el('div', { class: 'pf-icon', style: `--c:${pre.color}` }, el('i', { class: pre.icon })),
      el('div', { class: 'pf-ready-body' },
        el('div', { class: 'pf-ready-name' }, pre.name),
        el('div', { class: 'card-sub' }, pre.desc),
        el('div', { class: 'pf-ready-pages' }, ...pre.pages.map((r) => el('span', {}, tplName(r))))),
      el('button', { class: 'btn btn-small btn-accent', onclick: () => pfAddPresets([pre.id]) }, icon('fa-solid fa-plus', 'margin-right:6px'), 'Add')))));
}
const pfPage = (id) => ed.doc.pages.find((p) => p.id === id);

function pfEdit(id, fn, opts) {
  return edCommit((doc) => {
    const pr = (doc.profiles || []).find((p) => p.id === id);
    if (!pr) return false;
    return fn(pr, doc);
  }, { noUndo: true, ...(opts || {}) });
}

async function pfRun(id) {
  const pr = pfProfiles().find((p) => p.id === id);
  if (!pr || pr.enabled === false) return;
  const ok = await edCommit((doc) => {
    const p = doc.profiles.find((x) => x.id === id);
    doc.profile = id;
    if (p.pages.length && !p.pages.includes(doc.active)) doc.active = p.pages[0];
  }, { noUndo: true });
  if (ok && pr.picture) {
    try { await api.call('profiles.apply', { name: pr.picture }); } catch (err) { pfSay(`Picture snapshot "${pr.picture}": ${err.message}`, true); return; }
  }
  if (ok) pfSay(`${pr.name} is running${pr.picture ? ` with the picture snapshot ${pr.picture}` : ''}.`);
}

async function pfNew() {
  const taken = pfProfiles().map((p) => p.id);
  let name = 'New profile';
  for (let n = 2; pfProfiles().some((p) => p.name === name); n++) name = `New profile ${n}`;
  const id = EWP.profileId(name, taken);
  const i = pfProfiles().length;
  await edCommit((doc) => {
    if (!Array.isArray(doc.profiles)) doc.profiles = [];
    if (doc.profiles.length >= 16) return false;
    doc.profiles.push({ id, name, icon: EWP.PROFILE_ICONS[i % EWP.PROFILE_ICONS.length], color: EWP.PROFILE_COLORS[i % EWP.PROFILE_COLORS.length],
      enabled: true, pages: doc.active ? [doc.active] : [], picture: '' });
  }, { noUndo: true });
  pf.open = id;
  render();
}

async function pfDuplicate(pr) {
  const id = EWP.profileId(`${pr.name} copy`, pfProfiles().map((p) => p.id));
  await edCommit((doc) => {
    if (doc.profiles.length >= 16) return false;
    const src = doc.profiles.find((p) => p.id === pr.id);
    doc.profiles.splice(doc.profiles.indexOf(src) + 1, 0, { ...JSON.parse(JSON.stringify(src)), id, name: `${src.name} copy`.slice(0, 32) });
  }, { noUndo: true });
}

async function pfAddPage(pr, value) {
  if (!value) return;
  if (value.startsWith('tpl:')) {
    const tpl = EWP.TEMPLATES.find((t) => t.id === value.slice(4));
    if (!tpl) return;
    await edCommit((doc) => {
      if (doc.pages.length >= 32) return false;
      const page = EWP.pageFromTemplate(tpl, doc.pages.map((p) => p.id));
      doc.pages.push(page);
      doc.profiles.find((p) => p.id === pr.id).pages.push(page.id);
    }, { noUndo: true });
    if (ed.error) pfSay(ed.error, true);
    return;
  }
  await pfEdit(pr.id, (p) => { if (p.pages.includes(value)) return false; p.pages.push(value); });
}

function pfMove(pr, i, d) {
  pfEdit(pr.id, (p) => {
    const j = i + d;
    if (j < 0 || j >= p.pages.length) return false;
    [p.pages[i], p.pages[j]] = [p.pages[j], p.pages[i]];
  });
}

function pfEditPage(id) {
  ed.editId = id;
  setTab('dashboard');
}

// ------------------------------------------------------------------ drawing

function pfIconTile(pr, big) {
  return el('button', {
    class: `pf-icon${big ? ' big' : ''}`, style: `--c:${pr.color || '#FF5B1E'}`, title: 'Icon and colour',
    onclick: (e) => { e.stopPropagation(); pf.iconFor = pf.iconFor === pr.id ? '' : pr.id; render(); },
  }, el('i', { class: pr.icon || 'fa-solid fa-layer-group' }));
}

function pfIconPicker(pr) {
  if (pf.iconFor !== pr.id) return null;
  return el('div', { class: 'pf-picker', onclick: (e) => e.stopPropagation() },
    el('div', { class: 'pf-picker-row' }, ...EWP.PROFILE_ICONS.map((ic) => el('button', {
      class: `pf-pick${pr.icon === ic ? ' on' : ''}`, onclick: () => pfEdit(pr.id, (p) => { p.icon = ic; }),
    }, el('i', { class: ic })))),
    el('div', { class: 'pf-picker-row' }, ...EWP.PROFILE_COLORS.map((c) => el('button', {
      class: `pf-swatch${(pr.color || '').toLowerCase() === c.toLowerCase() ? ' on' : ''}`, style: `background:${c}`,
      onclick: () => pfEdit(pr.id, (p) => { p.color = c; }),
    }))));
}

function pfPageRow(pr, id, i) {
  const page = pfPage(id);
  if (!page) return null;
  const skin = (EWP.SKINS || []).find((s) => s.id === page.skin);
  return el('div', { class: `pf-page${ed.doc.active === id && ed.doc.profile === pr.id ? ' live' : ''}` },
    el('span', { class: 'pf-num' }, String(i + 1)),
    el('span', { class: 'pf-skin', style: `background:${skin ? skin.accent : 'var(--accent)'}` }),
    el('span', { class: 'pf-pname' }, page.name),
    el('span', { class: 'pf-pmeta' }, `${page.tiles.length} widget${page.tiles.length === 1 ? '' : 's'}${page.layout === 'canvas' ? ' · canvas' : ''}`),
    el('div', { class: 'ed-spacer' }),
    el('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0 || null, onclick: () => pfMove(pr, i, -1) }, icon('fa-solid fa-arrow-up')),
    el('button', { class: 'icon-btn', title: 'Move down', disabled: i === pr.pages.length - 1 || null, onclick: () => pfMove(pr, i, 1) }, icon('fa-solid fa-arrow-down')),
    el('button', { class: 'icon-btn', title: 'Edit this page', onclick: () => pfEditPage(id) }, icon('fa-solid fa-pen')),
    el('button', { class: 'icon-btn', title: 'Remove from this profile (the page itself stays)', onclick: () => pfEdit(pr.id, (p) => { p.pages.splice(i, 1); }) }, icon('fa-solid fa-xmark')));
}

// A page drawn small from its own layout and skin colours: where each tile is,
// without rendering any widget (cheap enough for a dozen cards).
function pfMini(page, live) {
  const skin = (EWP.SKINS || []).find((s) => s.id === page.skin) || (EWP.SKINS || [])[0] || {};
  const canvas = page.layout === 'canvas';
  const cols = canvas ? 320 : (page.grid && page.grid.cols) || 16;
  const rows = canvas ? 90 : (page.grid && page.grid.rows) || 6;
  const box = el('div', { class: `pf-mini${live ? ' live' : ''}`, style: `background:${skin.bg || '#08090b'}` });
  for (const t of page.tiles || []) {
    box.appendChild(el('span', {
      style: `left:${(t.x / cols) * 100}%;top:${(t.y / rows) * 100}%;width:${(t.w / cols) * 100}%;height:${(t.h / rows) * 100}%;`
        + `--tc:${skin.card || '#16181c'};--ta:${skin.accent || '#FF5B1E'}`,
    }));
  }
  return box;
}

function pfCard(pr) {
  const running = ed.doc.profile === pr.id && pr.enabled !== false;
  const open = pf.open === pr.id || pfProfiles().length <= 2;
  const others = ed.doc.pages.filter((p) => !pr.pages.includes(p.id));
  const nameInput = el('input', {
    class: 'pf-name', value: pr.name, maxlength: 32, spellcheck: 'false', title: 'Rename',
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = pr.name; e.target.blur(); } },
    onchange: (e) => {
      const v = e.target.value.trim().slice(0, 32);
      if (v && v !== pr.name) pfEdit(pr.id, (p) => { p.name = v; });
      else e.target.value = pr.name;
    },
  });
  return el('div', { class: `card pf-card${running ? ' running' : ''}${pr.enabled === false ? ' off' : ''}`, 'data-id': pr.id, style: `--c:${pr.color || '#FF5B1E'}`,
    oncontextmenu: (e) => { if (e.target.closest('input, select')) return; e.preventDefault(); const b = e.currentTarget.querySelector('.pf-actions .more-btn'); if (b) b.click(); } },
    el('div', { class: 'pf-head' },
      pfIconTile(pr, true),
      el('div', { class: 'pf-title' }, nameInput,
        el('div', { class: 'pf-sub' },
          running ? el('span', { class: 'pf-badge' }, icon('fa-solid fa-circle-play', 'margin-right:5px'), 'Running') : null,
          `${pr.pages.length} page${pr.pages.length === 1 ? '' : 's'}`,
          pr.picture ? ` · picture: ${pr.picture}` : '')),
      el('button', {
        class: `toggle lg${pr.enabled !== false ? ' on' : ''}`, title: pr.enabled !== false ? 'Switch off' : 'Switch on',
        onclick: () => pfEdit(pr.id, (p) => { p.enabled = p.enabled === false; }),
      }, el('div', { class: 'knob' }))),
    pfIconPicker(pr),
    el('div', { class: 'pf-previews' }, ...pr.pages.slice(0, 6).map((id, i) => {
      const p = pfPage(id);
      if (!p) return null;
      const live = ed.doc.active === id && running;
      return el('button', {
        class: 'pf-prev', title: running ? `Show ${p.name} on the panel` : `Edit ${p.name}`,
        onclick: () => (running ? edCommit((doc) => { doc.active = id; }, { noUndo: true }) : pfEditPage(id)),
      }, pfMini(p, live), el('span', { class: 'pf-prev-name' }, el('b', {}, String(i + 1)), p.name));
    }), pr.pages.length > 6 ? el('span', { class: 'pf-chip more' }, `+${pr.pages.length - 6}`) : null,
    !pr.pages.length ? el('button', { class: 'pf-empty-add', onclick: () => { pf.open = pr.id; render(); } },
      icon('fa-solid fa-plus', 'margin-right:6px'), 'Add the first page') : null),
    el('div', { class: 'pf-actions' },
      el('button', {
        class: `btn${running ? '' : ' btn-accent'}`, disabled: running || pr.enabled === false || !pr.pages.length || null,
        onclick: () => pfRun(pr.id),
      }, icon(running ? 'fa-solid fa-check' : 'fa-solid fa-play', 'margin-right:8px'), running ? 'Running' : 'Run'),
      el('button', { class: `btn${pf.open === pr.id ? ' on' : ''}`, 'aria-expanded': pf.open === pr.id ? 'true' : 'false',
        onclick: () => { pf.open = pf.open === pr.id ? '' : pr.id; render(); } },
        icon(pf.open === pr.id ? 'fa-solid fa-chevron-up' : 'fa-solid fa-pen', 'margin-right:8px'), pf.open === pr.id ? 'Done' : 'Edit pages'),
      el('div', { class: 'ed-spacer' }),
      moreMenu(() => [
        { label: 'Rename', icon: 'fa-solid fa-i-cursor', onclick: () => { const i = document.querySelector(`.pf-card[data-id="${pr.id}"] .pf-name`); if (i) { i.focus(); i.select(); } } },
        { label: 'Icon and colour…', icon: 'fa-solid fa-palette', onclick: () => { pf.iconFor = pr.id; render(); } },
        { label: 'Duplicate', icon: 'fa-regular fa-copy', onclick: () => pfDuplicate(pr) },
        { label: pr.enabled === false ? 'Switch on' : 'Switch off', icon: 'fa-solid fa-power-off', onclick: () => pfEdit(pr.id, (p) => { p.enabled = p.enabled === false; }) },
        'sep',
        { label: 'Delete profile', icon: 'fa-regular fa-trash-can', danger: true, hint: 'its pages stay',
          onclick: () => { if (confirm(`Delete the profile "${pr.name}"? Its pages stay.`)) edCommit((doc) => { doc.profiles = doc.profiles.filter((p) => p.id !== pr.id); }, { noUndo: true }); } },
      ], { label: `More actions for ${pr.name}` })),
    pf.open === pr.id ? el('div', { class: 'pf-details' },
      el('div', { class: 'pv-sub-title' }, 'Pages, in the order the panel steps through them'),
      el('div', { class: 'pf-pages' }, ...pr.pages.map((id, i) => pfPageRow(pr, id, i))),
      el('div', { class: 'pf-add' },
        el('select', { class: 'input', onchange: (e) => { const v = e.target.value; e.target.value = ''; pfAddPage(pr, v); } },
          el('option', { value: '' }, 'Add a page…'),
          others.length ? el('optgroup', { label: 'Your pages' }, ...others.map((p) => el('option', { value: p.id }, p.name))) : null,
          el('optgroup', { label: 'New page from a template' }, ...EWP.TEMPLATES.map((t) => el('option', { value: `tpl:${t.id}` }, `${t.name}: ${t.desc}`))))),
      el('div', { class: 'pf-opt' },
        el('label', {}, 'Picture snapshot'),
        el('select', { class: 'input', onchange: (e) => pfEdit(pr.id, (p) => { p.picture = e.target.value; }) },
          el('option', { value: '', selected: !pr.picture || null }, 'Keep the picture as it is'),
          ...profileState.list.map((s) => el('option', { value: s.name, selected: pr.picture === s.name || null }, `Restore "${s.name}"`))),
        el('span', { class: 'pf-hint' }, 'Applied when this profile starts running.'))) : null);
}

function pfSnapshots() {
  const editing = profileState.editing;
  const rows = profileState.list.length
    ? profileState.list.map((p) => el('div', { class: `pf-snap${p.name === profileState.active ? ' on' : ''}` },
      el('div', { class: 'pf-snap-name' }, p.name),
      el('div', { class: 'mono pf-snap-sum' }, p.summary || '—'),
      el('button', { class: 'btn btn-small', disabled: profileState.busy || null, onclick: () => profileAction(() => api.call('profiles.apply', { name: p.name })) }, 'Apply'),
      el('button', { class: 'btn btn-small', disabled: profileState.busy || null, onclick: () => { profileState.editing = { mode: 'rename', name: p.name }; render(); } }, 'Rename'),
      el('button', { class: 'btn btn-small', disabled: profileState.busy || null, onclick: () => profileAction(() => api.call('profiles.delete', { name: p.name })) }, icon('fa-regular fa-trash-can'))))
    : [el('div', { class: 'pf-empty', style: 'padding:14px 4px' }, state.connected ? 'None yet. Save the panel’s current picture as one.' : 'The agent is not running.')];
  const input = editing ? el('input', {
    class: 'input', value: editing.mode === 'rename' ? editing.name : '', placeholder: editing.mode === 'new' ? 'Name for this snapshot' : 'New name', style: 'flex:1;min-width:0',
    onkeydown: (e) => {
      if (e.key === 'Escape') { profileState.editing = null; render(); }
      if (e.key !== 'Enter') return;
      const name = e.target.value.trim();
      if (!name) return;
      profileState.editing = null;
      profileAction(() => (editing.mode === 'new' ? api.call('profiles.save', { name }) : api.call('profiles.rename', { from: editing.name, to: name })));
    },
  }) : null;
  if (input) queueMicrotask(() => { input.focus(); input.select(); });
  return el('div', {},
    sectionHead('Picture snapshots', { count: profileState.list.length, note: 'The panel’s picture values, preset, RGB gain, touch mode and calibration, saved under a name. A profile can restore one when it starts. Input source and panel power are never stored, so restoring cannot switch your input or blank the display.' }),
    el('div', { class: 'card pf-snaps' },
    ...rows,
    el('div', { class: 'pv-actions', style: 'margin-top:10px' },
      input || el('button', { class: 'btn btn-small', disabled: !state.connected || profileState.busy || null, onclick: () => { profileState.editing = { mode: 'new' }; render(); } },
        icon('fa-solid fa-camera', 'margin-right:6px'), 'Save the current picture'),
      input ? el('button', { class: 'btn btn-small', onclick: () => { profileState.editing = null; render(); } }, 'Cancel') : null),
    profileState.directory ? el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text5);margin-top:8px' }, profileState.directory) : null));
}

PAGES.profiles = (host) => {
  if (!profileState.loaded && state.connected) loadProfiles();
  if (!ed.doc) { edLoad(); fill(host, pageHead('Profiles', 'COLLECTIONS OF PAGES'), el('div', { class: 'card pv-empty' }, state.connected ? 'Loading…' : 'The agent is not running.')); return; }
  if (!pf.migrated) pfMigrate();
  const list = pfProfiles();
  const running = EWP.runningProfile(ed.doc);
  const missing = EWP.PROFILE_PRESETS.filter((p) => !list.some((x) => x.id === p.id));
  const scroll = host.scrollTop;
  fill(host,
    pageHeadBar('Profiles', 'COLLECTIONS OF PAGES',
      missing.length ? el('button', { class: 'btn', onclick: () => pfAddPresets(missing.map((m) => m.id)) },
        icon('fa-solid fa-wand-magic-sparkles', 'margin-right:8px'), `Add all ready-made (${missing.length})`) : null,
      el('button', { class: 'btn btn-accent', disabled: list.length >= 16 || null, onclick: pfNew }, icon('fa-solid fa-plus', 'margin-right:8px'), 'New profile')),
    el('div', { class: 'card pf-intro' },
      el('div', { class: 'pf-intro-main' },
        running ? pfIconTile(running, true) : el('div', { class: 'pf-icon big', style: '--c:var(--text4)' }, el('i', { class: 'fa-solid fa-layer-group' })),
        el('div', {},
          el('div', { class: 'card-kicker' }, 'RUNNING NOW'),
          el('div', { class: 'pf-run-name' }, running ? running.name : 'All pages (no profile running)'),
          el('div', { class: 'card-sub' }, 'The panel steps through the running profile’s pages. Hold Alt+` to pick one of them on the panel; a short press switches between desktop and dashboard.')),
),
      pf.msg ? el('div', { class: `pv-msg${pf.bad ? ' bad' : ''}` }, pf.msg) : null,
      ed.error ? el('div', { class: 'pv-msg bad' }, ed.error) : null),
    sectionHead('Your profiles', { count: list.length, note: 'Run one to page through its pages on the panel. Right-click a profile, or use ⋯, for more.' }),
    el('div', { class: 'pf-grid' }, ...list.map(pfCard),
      !list.length ? el('div', { class: 'card pv-empty' }, 'No profiles. Every page is in rotation. Make one, or add a ready-made one below.') : null),
    pfReadyMade(missing),
    pfSnapshots());
  host.scrollTop = scroll;
};
