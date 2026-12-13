// EdgeLine: the Plugins page (import, review, permissions, logs).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Importing is two steps: the main process reads and checks the package
// (EdgeLine plugin, .edgeplugin, or an iCUE .icuewidget), then this page shows
// what it is and every permission it asks for, each with its own checkbox.
// Nothing is written until Install. Permissions can be revoked later, and take
// effect on the plugin's next request.
'use strict';

const pv = { list: [], loaded: false, v: 0, drawn: -1, sheet: null, grants: new Set(), busy: false,
  open: '', logs: {}, msg: '', msgBad: false, drag: false, q: '', filter: 'all', details: null };

function pvBump() { pv.v++; }
function pvSay(msg, bad) { if (msg && window.UI) UI.toast(msg, { kind: bad ? 'error' : 'ok' }); pv.msg = bad ? msg : ''; pv.msgBad = !!bad; pvBump(); render(); }

function pvSetList(list) {
  pv.list = Array.isArray(list) ? list : [];
  pv.loaded = true;
  EdgeWidgets.pluginFrames.setList(pv.list);
  if (typeof ed !== 'undefined') { edBump(); if (ed.frameReady) edSyncPreview(true); }
  pvBump();
}

api.pluginsList().then((l) => { pvSetList(l); render(); }).catch(() => {});
api.onPluginsChanged((l) => { pvSetList(l); render(); });

async function pvImport(src) {
  if (!src) return;
  pv.busy = true; pvSay('Reading the package…');
  const res = await api.pluginInspect(src).catch((err) => ({ errors: [err.message], warnings: [] }));
  pv.busy = false;
  pv.msg = '';
  pv.sheet = res;
  pv.grants = new Set(((res.manifest && res.manifest.permissions) || []).filter((p) => p.available).map((p) => p.key));
  pvBump(); render();
}

async function pvPick(kind) {
  const src = await api.pluginPick(kind);
  if (src) pvImport(src);
}

async function pvInstall() {
  const s = pv.sheet;
  if (!s || !s.token) return;
  pv.busy = true; pvBump(); render();
  const r = await api.pluginInstall(s.token, [...pv.grants]);
  pv.busy = false;
  if (r.ok) {
    pv.sheet = null;
    pv.open = r.value.id;
    pvSay(`${r.value.name} ${r.value.version} is installed. Add it to a page from the Dashboard's widget list (Plugins).`);
  } else pvSay(r.error, true);
}

async function pvDo(promise, okMsg) {
  const r = await promise;
  if (r && r.ok === false) pvSay(r.error, true);
  else if (okMsg) pvSay(okMsg);
}

function pvAddToPage(id) {
  setTab('dashboard');
  if (typeof edAddWidget === 'function') setTimeout(() => edAddWidget(`plugin:${id}`), 50);
}

// ---------------------------------------------------------------- pieces

function pvIcon(m, big) {
  const cls = `pv-icon${big ? ' big' : ''}`;
  if (m.iconUrl) return el('div', { class: cls }, el('img', { src: m.iconUrl, alt: '' }));
  return el('div', { class: cls }, icon('fa-solid fa-puzzle-piece'));
}

function pvBadges(m) {
  return el('div', { class: 'pv-badges' },
    m.kind === 'icue' ? el('span', { class: 'pv-badge icue' }, 'iCUE widget') : el('span', { class: 'pv-badge' }, 'Xenon-Edge plugin'),
    m.bundled ? el('span', { class: 'pv-badge' }, 'Built in') : null,
    m.enabled === false ? el('span', { class: 'pv-badge off' }, 'Off') : null);
}

function pvPermRow(m, p) {
  const on = !!(m.grants && m.grants[p.key]);
  return el('div', { class: 'pv-perm' },
    icon(on ? 'fa-solid fa-circle-check ok' : 'fa-regular fa-circle off'),
    el('span', { class: 'pv-perm-label' }, p.label, p.available ? null : el('em', {}, ' · not available yet')),
    p.available ? el('button', {
      class: 'btn btn-small', onclick: () => pvDo(api.pluginGrant(m.id, p.key, !on), on ? `Revoked: ${p.label}` : `Allowed: ${p.label}`),
    }, on ? 'Revoke' : 'Allow') : null);
}

function pvProviders(m) {
  const prov = (m.icue && m.icue.providers) || [];
  if (!prov.length) return null;
  return el('div', { class: 'pv-sub' },
    el('div', { class: 'pv-sub-title' }, 'iCUE data providers'),
    ...prov.map((p) => el('div', { class: 'pv-perm' },
      icon(p.ok ? 'fa-solid fa-plug-circle-check ok' : 'fa-solid fa-plug-circle-xmark bad'),
      el('span', { class: 'pv-perm-label' }, el('b', {}, p.label), ` · ${p.ok ? 'available' : 'not available on Linux'}: ${p.note}`))));
}

function pvLog(m) {
  const lines = pv.logs[m.id];
  if (!lines) return null;
  return el('div', { class: 'pv-sub' },
    el('div', { class: 'pv-sub-title' }, 'Log', el('button', {
      class: 'btn btn-small', style: 'margin-left:auto',
      onclick: () => api.pluginLogs(m.id).then((l) => { pv.logs[m.id] = l; pvBump(); render(); }),
    }, 'Refresh')),
    lines.length ? el('div', { class: 'pv-log' }, ...lines.slice(-80).reverse().map((l) => el('div', { class: `pv-log-line ${l.level}` },
      el('span', {}, new Date(l.t).toLocaleTimeString()), el('b', {}, l.level), el('span', {}, l.msg))))
      : el('div', { class: 'pv-muted' }, 'Nothing logged since Xenon-Edge started.'));
}

function pvRemove(m) {
  if (confirm(`Remove ${m.name}? Its tiles stay on your pages as placeholders, and its saved data and secrets are deleted.`)) pvDo(api.pluginUninstall(m.id), `${m.name} was removed.`);
}

function pvOpenDetails(m, tab) {
  pv.details = { id: m.id, tab };
  if (tab === 'log') api.pluginLogs(m.id).then((l) => { pv.logs[m.id] = l; pvBump(); render(); });
  pvBump(); render();
}

// Every card has the same parts in the same places, so the grid stays even:
// head, a two-line description, one status line, the actions at the bottom.
// Anything longer (accounts, permissions, log) opens in the details window.
function pvCard(m) {
  const on = m.enabled !== false;
  const nPerm = m.permissions.length;
  const svc = window.ServiceSetup && window.ServiceSetup.statusFor(m.id);
  const granted = m.permissions.filter((p) => m.grants && m.grants[p.key]).length;
  const status = svc || (nPerm
    ? { text: granted === nPerm ? `${nPerm} permission${nPerm === 1 ? '' : 's'} allowed` : `${granted} of ${nPerm} permissions allowed`, state: granted === nPerm ? 'ok' : 'warn', tab: 'perms' }
    : { text: 'No setup needed', state: 'ok', tab: 'about' });
  const statusTab = svc ? 'account' : status.tab;
  const ic = { ok: 'fa-solid fa-circle-check', warn: 'fa-solid fa-circle-exclamation', off: 'fa-regular fa-circle' }[status.state];
  return el('div', { class: `card pv-card${on ? '' : ' disabled'}`, 'data-key': `pv:${m.id}`, role: 'listitem', 'aria-label': m.name },
    el('div', { class: 'pv-head' },
      pvIcon(m),
      el('div', { class: 'pv-meta' },
        el('div', { class: 'pv-name' }, m.name, el('span', { class: 'pv-ver' }, ` ${m.version}`)),
        el('div', { class: 'pv-by' }, m.author ? `by ${m.author}` : m.id, m.kind === 'icue' ? el('span', { class: 'pv-badge icue' }, 'iCUE') : null)),
      el('div', { class: 'ed-spacer' }),
      el('button', {
        class: `toggle${on ? ' on' : ''}`, role: 'switch', 'aria-checked': on ? 'true' : 'false',
        'aria-label': `${m.name}: ${on ? 'on' : 'off'}`, title: on ? 'Turn off' : 'Turn on',
        onclick: () => pvDo(api.pluginEnable(m.id, !on)),
      }, el('div', { class: 'knob' }))),
    el('p', { class: 'pv-desc clamp', title: m.description || '' }, m.description || ''),
    el('button', { class: `pv-status ${status.state}`, title: 'Details', onclick: () => pvOpenDetails(m, statusTab) },
      icon(ic), el('span', {}, on ? status.text : 'Turned off'), icon('fa-solid fa-chevron-right', 'margin-left:auto;font-size:10px;opacity:.6')),
    el('div', { class: 'pv-actions' },
      el('button', { class: 'btn btn-small btn-accent', disabled: !on || null, onclick: () => pvAddToPage(m.id) },
        icon('fa-solid fa-plus', 'margin-right:6px'), 'Add to page'),
      svc ? el('button', { class: 'btn btn-small', onclick: () => pvOpenDetails(m, 'account') },
        icon(m.id === DISCORD_PLUGIN ? 'fa-solid fa-plug' : 'fa-solid fa-user', 'margin-right:6px'), m.id === DISCORD_PLUGIN ? 'Connection' : 'Account') : null,
      el('div', { class: 'ed-spacer' }),
      moreMenu(() => [
        svc ? { label: m.id === DISCORD_PLUGIN ? 'Discord connection…' : 'Account and sign-in…', icon: 'fa-solid fa-user', onclick: () => pvOpenDetails(m, 'account') } : null,
        { label: `Permissions (${nPerm})…`, icon: 'fa-solid fa-shield-halved', onclick: () => pvOpenDetails(m, 'perms') },
        { label: 'Log…', icon: 'fa-solid fa-list', onclick: () => pvOpenDetails(m, 'log') },
        { label: 'About…', icon: 'fa-solid fa-circle-info', onclick: () => pvOpenDetails(m, 'about') },
        m.homepage ? { label: 'Website', icon: 'fa-solid fa-arrow-up-right-from-square', onclick: () => api.openExternal(m.homepage) } : null,
        m.bundled ? null : 'sep',
        m.bundled ? null : { label: 'Remove…', icon: 'fa-regular fa-trash-can', danger: true, onclick: () => pvRemove(m) },
      ], { label: `More actions for ${m.name}`, small: true })));
}

// The details window: account, permissions, log and facts for one plugin.
function pvDetails() {
  const d = pv.details;
  const m = d && pv.list.find((x) => x.id === d.id);
  if (!m) return null;
  const close = () => { pv.details = null; pvBump(); render(); };
  const svcCard = window.ServiceSetup ? window.ServiceSetup.cardFor(m.id) : null;
  const tabs = [svcCard ? ['account', m.id === DISCORD_PLUGIN ? 'Connection' : 'Account'] : null, ['perms', `Permissions (${m.permissions.length})`], ['log', 'Log'], ['about', 'About']].filter(Boolean);
  const tab = tabs.some(([id]) => id === d.tab) ? d.tab : tabs[0][0];
  const pick = (id) => { pv.details = { id: m.id, tab: id }; if (id === 'log') api.pluginLogs(m.id).then((l) => { pv.logs[m.id] = l; pvBump(); render(); }); pvBump(); render(); };
  let body;
  if (tab === 'account') body = svcCard;
  else if (tab === 'perms') {
    body = el('div', {},
      el('div', { class: 'pv-sub' }, ...(m.permissions.length ? m.permissions.map((p) => pvPermRow(m, p)) : [el('div', { class: 'pv-muted' }, 'Asks for nothing: it only draws with its own settings.')])),
      pvProviders(m));
  } else if (tab === 'log') {
    if (!pv.logs[m.id]) pv.logs[m.id] = [];
    body = pvLog(m);
  } else {
    body = el('div', {},
      m.description ? el('p', { class: 'pv-desc' }, m.description) : null,
      pvBadges(m),
      el('div', { class: 'pv-facts' },
        el('span', {}, `Id ${m.id}`),
        el('span', {}, `Sizes ${m.size.min.join('×')} to ${m.size.max.join('×')} cells`),
        el('span', {}, `${m.props.length} setting${m.props.length === 1 ? '' : 's'}`),
        m.source ? el('span', {}, `From ${m.source}`) : null,
        m.installedAt ? el('span', {}, `Installed ${new Date(m.installedAt).toLocaleString()}`) : null));
  }
  return el('div', { class: 'ed-modal', 'data-key': `pv-details:${m.id}`, onclick: (e) => { if (e.target === e.currentTarget) close(); }, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
    el('div', { class: 'ed-modal-box pv-sheet pv-detail', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${m.name} details` },
      el('div', { class: 'pv-head' }, pvIcon(m),
        el('div', { class: 'pv-meta' },
          el('div', { class: 'pv-name' }, m.name, el('span', { class: 'pv-ver' }, ` ${m.version}`)),
          el('div', { class: 'pv-by' }, m.author ? `by ${m.author}` : m.id)),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: close }, icon('fa-solid fa-xmark'))),
      el('div', { class: 'ed-tabs pv-dtabs', role: 'tablist' }, ...tabs.map(([id, label]) => el('button', {
        class: `ed-tab${tab === id ? ' on' : ''}`, role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', onclick: () => pick(id),
      }, label))),
      el('div', { class: 'pv-dbody', 'data-key': `tab:${tab}`, role: 'tabpanel' }, body)));
}

function pvSheet() {
  const s = pv.sheet;
  if (!s) return null;
  const m = s.manifest;
  const close = () => { pv.sheet = null; pvBump(); render(); };
  const errors = s.errors || [];
  return el('div', { class: 'ed-modal', 'data-key': 'pv-sheet', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
    el('div', { class: 'ed-modal-box pv-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': m ? `Install ${m.name}` : 'Import a plugin' },
      el('div', { class: 'ed-modal-head' },
        el('div', { class: 'card-kicker' }, m ? (m.kind === 'icue' ? 'IMPORT AN iCUE WIDGET' : 'INSTALL A PLUGIN') : 'IMPORT'),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: close }, icon('fa-solid fa-xmark'))),
      m ? el('div', { class: 'pv-head' }, pvIcon({ ...m, iconUrl: '' }, true),
        el('div', { class: 'pv-meta' },
          el('div', { class: 'pv-name' }, m.name, el('span', { class: 'pv-ver' }, ` ${m.version}`)),
          el('div', { class: 'pv-by' }, `${m.author ? `by ${m.author} · ` : ''}${m.id}`),
          pvBadges(m))) : null,
      m && m.description ? el('p', { class: 'pv-desc' }, m.description) : null,
      s.existing ? el('div', { class: 'pv-note' }, icon('fa-solid fa-rotate'),
        ` Replaces the installed version ${s.existing.version}${s.existing.bundled ? ' (the built-in one stays as a fallback)' : ''}. Tiles and their settings are kept.`) : null,
      errors.length ? el('div', { class: 'pv-errors' }, el('b', {}, 'This package cannot be installed:'),
        el('ul', {}, ...errors.map((x) => el('li', {}, x)))) : null,
      (s.warnings || []).length ? el('div', { class: 'pv-warnings' },
        el('ul', {}, ...s.warnings.map((x) => el('li', {}, x)))) : null,
      m ? pvProviders(m) : null,
      m ? el('div', { class: 'pv-sub' },
        el('div', { class: 'pv-sub-title' }, m.permissions.length ? 'It asks to' : 'Permissions'),
        ...(m.permissions.length ? m.permissions.map((p) => el('label', { class: `pv-perm check${p.available ? '' : ' na'}` },
          el('input', {
            type: 'checkbox', checked: (p.available && pv.grants.has(p.key)) || null, disabled: !p.available || null,
            onchange: (e) => { if (e.target.checked) pv.grants.add(p.key); else pv.grants.delete(p.key); },
          }),
          el('span', { class: 'pv-perm-label' }, p.label, p.reason ? el('em', {}, ` · ${p.reason}`) : null,
            p.available ? null : el('em', {}, ' · not available yet, refused'))))
          : [el('div', { class: 'pv-muted' }, 'Nothing: it only draws with its own settings.')]),
        m.permissions.length ? el('div', { class: 'pv-muted' }, 'Untick anything you do not want to allow. You can change this later on this page.') : null) : null,
      el('div', { class: 'pv-facts' },
        s.source ? el('span', {}, s.source) : null,
        s.files ? el('span', {}, `${s.files} files, ${(s.bytes / 1024).toFixed(0)} KB`) : null,
        el('span', {}, 'Runs sandboxed: no network or files except what is allowed here')),
      el('div', { class: 'pv-sheet-actions' },
        el('button', { class: 'btn', onclick: close }, 'Cancel'),
        el('button', { class: 'btn btn-accent', disabled: (!s.token || pv.busy) || null, onclick: pvInstall },
          icon('fa-solid fa-download', 'margin-right:6px'), s.existing ? 'Update' : 'Install'))));
}

// Files dropped anywhere on the page are imported.
function pvDropHandlers() {
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const hasFiles = (e) => [...(e.dataTransfer && e.dataTransfer.types) || []].includes('Files');
  return {
    ondragover: (e) => { if (!hasFiles(e)) return; stop(e); e.dataTransfer.dropEffect = 'copy'; if (!pv.drag) { pv.drag = true; e.currentTarget.classList.add('pv-dragging'); } },
    ondragleave: (e) => { if (e.currentTarget.contains(e.relatedTarget)) return; pv.drag = false; e.currentTarget.classList.remove('pv-dragging'); },
    ondrop: (e) => {
      if (!hasFiles(e)) return;
      stop(e);
      pv.drag = false; e.currentTarget.classList.remove('pv-dragging');
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      const p = f ? api.pathForFile(f) : '';
      if (p) pvImport(p); else pvSay('Drop a plugin file or folder from the Files app.', true);
    },
  };
}

function pvFiltered() {
  const q = pv.q.trim().toLowerCase();
  return pv.list.filter((m) => {
    if (pv.filter === 'on' && m.enabled === false) return false;
    if (pv.filter === 'off' && m.enabled !== false) return false;
    if (pv.filter === 'icue' && m.kind !== 'icue') return false;
    return !q || `${m.name} ${m.author || ''} ${m.description || ''} ${m.id}`.toLowerCase().includes(q);
  });
}

function pvToolbar() {
  const n = (f) => pv.list.filter(f).length;
  const filters = [
    ['all', 'All', pv.list.length],
    ['on', 'On', n((m) => m.enabled !== false)],
    ['off', 'Off', n((m) => m.enabled === false)],
    ['icue', 'iCUE widgets', n((m) => m.kind === 'icue')],
  ].filter(([id, , c]) => id === 'all' || c > 0 || pv.filter === id);
  return el('div', { class: 'pv-toolbar' },
    el('div', { class: 'pv-search' }, icon('fa-solid fa-magnifying-glass'),
      el('input', {
        class: 'input', type: 'search', placeholder: 'Search plugins', value: pv.q, 'aria-label': 'Search plugins',
        oninput: (e) => { pv.q = e.target.value; pvBump(); render(); },
      })),
    el('div', { class: 'pv-filters', role: 'group', 'aria-label': 'Show' }, ...filters.map(([id, label, c]) => el('button', {
      class: `chip${pv.filter === id ? ' on' : ''}`, 'aria-pressed': pv.filter === id ? 'true' : 'false',
      onclick: () => { pv.filter = id; pvBump(); render(); },
    }, `${label} (${c})`))),
    el('div', { class: 'ed-spacer' }),
    el('button', { class: 'btn btn-accent', disabled: pv.busy || null, title: 'Install an .edgeplugin, an iCUE .icuewidget or a .zip (or drop it on this page)', onclick: () => pvPick('file') },
      icon('fa-solid fa-file-import', 'margin-right:8px'), 'Import plugin…'),
    moreMenu([
      { label: 'Import a plugin folder…', icon: 'fa-regular fa-folder-open', onclick: () => pvPick('folder') },
      { label: 'Open plugins folder', icon: 'fa-regular fa-folder', onclick: () => api.pluginOpenFolder() },
      { label: 'Reload plugins', icon: 'fa-solid fa-rotate', onclick: () => pvDo(api.pluginRescan(), 'Plugins folder read again.') },
      'sep',
      { label: 'How to write a plugin', icon: 'fa-solid fa-book', onclick: () => docsGo('plugin-dev') },
    ], { label: 'More plugin actions' }));
}

function pvMakeYourOwn() {
  return el('div', { class: 'pv-own-line' },
    icon('fa-solid fa-code'),
    el('span', {}, 'Make your own: a plugin is a folder with a manifest.json and an index.html, with live data from window.edgeline. No build step.'),
    el('button', { class: 'pv-link', onclick: () => docsGo('plugin-dev') }, 'How to write a plugin', icon('fa-solid fa-arrow-right', 'margin-left:6px')));
}

PAGES.plugins = (host) => {
  if (pv.drawn === pv.v && host.childElementCount) return;
  pv.drawn = pv.v;
  const on = pv.list.filter((m) => m.enabled !== false).length;
  const icue = pv.list.filter((m) => m.kind === 'icue').length;
  const shown = pvFiltered();
  // patch(), not fill(): the elements stay, so the search box keeps its caret,
  // the page its scroll position, and the switch or button that was just
  // pressed its keyboard focus when the plugin list comes back changed.
  patch(host,
    el('div', { class: 'pv-page', ...pvDropHandlers() },
      pageHead('Plugins', `${pv.list.length} INSTALLED · ${on} ON${icue ? ` · ${icue} iCUE` : ''}`),
      pvToolbar(),
      pv.msg ? el('div', { class: `pv-msg${pv.msgBad ? ' bad' : ''}`, 'data-key': 'pv-msg', role: 'status' },
        pv.msgBad ? icon('fa-solid fa-circle-exclamation pv-msg-ic') : null, pv.msg,
        el('button', { class: 'pv-msg-x', 'aria-label': 'Dismiss', onclick: () => { pv.msg = ''; pvBump(); render(); } }, icon('fa-solid fa-xmark'))) : null,
      el('div', { class: 'pv-list', role: 'list', 'aria-label': 'Installed plugins' },
        ...(shown.length ? shown.map(pvCard)
          : [el('div', { class: 'card pv-empty' }, !pv.loaded ? 'Loading…' : pv.list.length ? 'No plugin matches. Clear the search or pick All.' : 'No plugins yet. Import one with the button above, or drop it on this page.')])),
      pvMakeYourOwn(),
      el('div', { class: 'pv-drop-hint', 'aria-hidden': 'true' }, icon('fa-solid fa-file-import'), 'Drop to import the plugin')),
    pvSheet(),
    pvDetails());
};
PAGES.plugins.selfGuarded = true;
