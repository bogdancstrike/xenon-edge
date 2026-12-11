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
  open: '', logs: {}, msg: '', msgBad: false, drag: false };

function pvBump() { pv.v++; }
function pvSay(msg, bad) { pv.msg = msg; pv.msgBad = !!bad; pvBump(); render(); }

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

function pvCard(m) {
  const open = pv.open === m.id;
  return el('div', { class: `card pv-card${m.enabled === false ? ' disabled' : ''}` },
    el('div', { class: 'pv-head' },
      pvIcon(m),
      el('div', { class: 'pv-meta' },
        el('div', { class: 'pv-name' }, m.name, el('span', { class: 'pv-ver' }, ` ${m.version}`)),
        el('div', { class: 'pv-by' }, m.author ? `by ${m.author}` : m.id),
        pvBadges(m)),
      el('div', { class: 'ed-spacer' }),
      el('button', {
        class: `toggle${m.enabled !== false ? ' on' : ''}`, title: m.enabled !== false ? 'Turn off' : 'Turn on',
        onclick: () => pvDo(api.pluginEnable(m.id, m.enabled === false)),
      }, el('div', { class: 'knob' }))),
    m.description ? el('p', { class: 'pv-desc' }, m.description) : null,
    m.id === DISCORD_PLUGIN && typeof pvDiscord === 'function' ? pvDiscord() : null,
    el('div', { class: 'pv-actions' },
      el('button', { class: 'btn btn-small btn-accent', disabled: m.enabled === false || null, onclick: () => pvAddToPage(m.id) },
        icon('fa-solid fa-plus', 'margin-right:6px'), 'Add to page'),
      el('button', { class: 'btn btn-small', onclick: () => { pv.open = open ? '' : m.id; pvBump(); render(); } },
        icon('fa-solid fa-shield-halved', 'margin-right:6px'), open ? 'Hide details' : `Permissions (${m.permissions.length})`),
      el('button', {
        class: 'btn btn-small',
        onclick: () => api.pluginLogs(m.id).then((l) => { pv.logs[m.id] = pv.logs[m.id] ? null : l; pv.open = m.id; pvBump(); render(); }),
      }, icon('fa-solid fa-list', 'margin-right:6px'), 'Log'),
      m.homepage ? el('button', { class: 'btn btn-small', onclick: () => api.openExternal(m.homepage) }, icon('fa-solid fa-arrow-up-right-from-square', 'margin-right:6px'), 'Website') : null,
      m.bundled ? null : el('button', {
        class: 'btn btn-small danger',
        onclick: () => { if (confirm(`Remove ${m.name}? Its tiles stay on your pages as placeholders, and its saved data and secrets are deleted.`)) pvDo(api.pluginUninstall(m.id), `${m.name} was removed.`); },
      }, icon('fa-regular fa-trash-can', 'margin-right:6px'), 'Remove')),
    open ? el('div', { class: 'pv-details' },
      el('div', { class: 'pv-sub' },
        el('div', { class: 'pv-sub-title' }, 'Permissions'),
        ...(m.permissions.length ? m.permissions.map((p) => pvPermRow(m, p)) : [el('div', { class: 'pv-muted' }, 'Asks for nothing: it only draws with its own settings.')])),
      pvProviders(m),
      el('div', { class: 'pv-facts' },
        el('span', {}, `Id ${m.id}`),
        el('span', {}, `Sizes ${m.size.min.join('×')} to ${m.size.max.join('×')} cells`),
        el('span', {}, `${m.props.length} setting${m.props.length === 1 ? '' : 's'}`),
        m.source ? el('span', {}, `From ${m.source}`) : null,
        m.installedAt ? el('span', {}, `Installed ${new Date(m.installedAt).toLocaleString()}`) : null),
      pvLog(m)) : null);
}

function pvSheet() {
  const s = pv.sheet;
  if (!s) return null;
  const m = s.manifest;
  const close = () => { pv.sheet = null; pvBump(); render(); };
  const errors = s.errors || [];
  return el('div', { class: 'ed-modal', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
    el('div', { class: 'ed-modal-box pv-sheet' },
      el('div', { class: 'ed-modal-head' },
        el('div', { class: 'card-kicker' }, m ? (m.kind === 'icue' ? 'IMPORT AN iCUE WIDGET' : 'INSTALL A PLUGIN') : 'IMPORT'),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'icon-btn', title: 'Close', onclick: close }, icon('fa-solid fa-xmark'))),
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

function pvDropZone() {
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  return el('div', {
    class: `pv-drop${pv.drag ? ' over' : ''}`,
    ondragover: (e) => { stop(e); e.dataTransfer.dropEffect = 'copy'; if (!pv.drag) { pv.drag = true; e.currentTarget.classList.add('over'); } },
    ondragleave: (e) => { stop(e); pv.drag = false; e.currentTarget.classList.remove('over'); },
    ondrop: (e) => {
      stop(e);
      pv.drag = false;
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      const p = f ? api.pathForFile(f) : '';
      if (p) pvImport(p); else pvSay('Drop a plugin file or folder from the Files app.', true);
    },
  },
  icon('fa-solid fa-file-import'),
  el('div', {},
    el('b', {}, 'Drop a plugin here'),
    el('div', { class: 'pv-muted' }, '.edgeplugin, iCUE .icuewidget, a .zip, or a plugin folder')),
  el('div', { class: 'pv-drop-btns' },
    el('button', { class: 'btn btn-accent', disabled: pv.busy || null, onclick: () => pvPick('file') }, icon('fa-regular fa-file', 'margin-right:6px'), 'Choose a file…'),
    el('button', { class: 'btn', disabled: pv.busy || null, onclick: () => pvPick('folder') }, icon('fa-regular fa-folder-open', 'margin-right:6px'), 'Choose a folder…')));
}

function pvWriteYourOwn() {
  return el('div', { class: 'card pv-own' },
    el('div', { class: 'card-kicker' }, 'MAKE YOUR OWN'),
    el('p', { class: 'pv-desc' }, 'A plugin is a folder with a manifest.json and an index.html. It draws whatever it likes in its tile and gets live data through window.edgeline. No build step, no SDK to install.'),
    el('pre', { class: 'pv-code' }, `{
  "id": "com.example.hello", "name": "Hello", "version": "1.0.0",
  "permissions": [{ "type": "topic", "name": "sensors" }]
}`),
    el('div', { class: 'pv-actions' },
      el('button', { class: 'btn btn-small btn-accent', onclick: () => docsGo('plugin-dev') }, icon('fa-solid fa-book', 'margin-right:6px'), 'How to write a plugin'),
      el('button', { class: 'btn btn-small', onclick: () => api.pluginOpenFolder() }, icon('fa-regular fa-folder', 'margin-right:6px'), 'Open plugins folder'),
      el('button', { class: 'btn btn-small', onclick: () => pvDo(api.pluginRescan(), 'Plugins folder read again.') }, icon('fa-solid fa-rotate', 'margin-right:6px'), 'Reload plugins')));
}

PAGES.plugins = (host) => {
  if (pv.drawn === pv.v && host.childElementCount) return;
  pv.drawn = pv.v;
  const on = pv.list.filter((m) => m.enabled !== false).length;
  const icue = pv.list.filter((m) => m.kind === 'icue').length;
  const scroll = host.scrollTop;
  fill(host,
    pageHead('Plugins', 'EXTEND THE PANEL'),
    el('div', { class: 'pv-top' },
      el('div', { class: 'card pv-intro' },
        el('div', { class: 'card-kicker' }, 'IMPORT'),
        pvDropZone(),
        el('div', { class: 'pv-stats' },
          el('span', {}, el('b', {}, String(pv.list.length)), ' installed'),
          el('span', {}, el('b', {}, String(on)), ' on'),
          el('span', {}, el('b', {}, String(icue)), ' iCUE widgets')),
        pv.msg ? el('div', { class: `pv-msg${pv.msgBad ? ' bad' : ''}` }, pv.msg) : null),
      pvWriteYourOwn()),
    el('div', { class: 'pv-list' },
      ...(pv.list.length ? pv.list.map(pvCard) : [el('div', { class: 'card pv-empty' }, pv.loaded ? 'No plugins yet. Import one above.' : 'Loading…')])),
    pvSheet());
  host.scrollTop = scroll;
};
PAGES.plugins.selfGuarded = true;
