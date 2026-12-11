// EdgeLine: the Launcher plugin's editor (in the Dashboard page's inspector).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Edits a launcher tile's buttons as a list: add apps, websites, scripts,
// commands, EdgeLine actions, multi-launches and folders; reorder; open a
// folder or multi-launch to edit what is inside; pick icons and colours; and
// import saved sites from a browser. Scripts are approved when picked here,
// commands when typed here, and anything that arrived some other way shows an
// Approve button first.
'use strict';

const li = {
  tile: '', path: [], open: '', apps: null, appsLoading: false,
  icons: new Map(), approved: new Map(),
  bm: null,   // { sources, source, list, chosen: Set, q, folder, loading, error }
};

const liId = () => Math.random().toString(36).slice(2, 9);
const LK = () => EW.LAUNCHER;

function liApps() {
  if (!li.apps && !li.appsLoading) {
    li.appsLoading = true;
    api.appsList().then((a) => { li.apps = a; li.appsLoading = false; edBump(); render(); }).catch(() => { li.appsLoading = false; });
  }
  return li.apps || [];
}

function liIcon(it) {
  const ic = it.icon || {};
  if (ic.type === 'emoji' && ic.value) return el('span', { class: 'li-mini emoji' }, ic.value);
  if (ic.type === 'fa' && ic.value) return el('span', { class: 'li-mini fa', style: it.color ? `background:${it.color}` : '' }, icon(ic.value));
  if (ic.type === 'image' && ic.value) return el('img', { class: 'li-mini img', src: ic.value, alt: '' });
  const key = it.kind === 'app' && it.target ? `app:${it.target}` : it.kind === 'url' && /^https?:/.test(it.target || '') ? `url:${it.target}` : null;
  if (key) {
    if (!li.icons.has(key)) {
      li.icons.set(key, null);
      api.launcherIcon(key).then((d) => { if (d) { li.icons.set(key, d); edBump(); render(); } }).catch(() => {});
    }
    const d = li.icons.get(key);
    if (d) return el('img', { class: 'li-mini img', src: d, alt: '' });
  }
  const fa = it.kind === 'action' ? (LK().ACTIONS[it.target] || {}).icon : (LK().KINDS[it.kind] || {}).icon;
  return el('span', { class: 'li-mini fa', style: it.color ? `background:${it.color}` : '' }, icon(fa || 'fa-solid fa-circle'));
}

function liApproved(it) {
  if (it.kind !== 'script' && it.kind !== 'command') return true;
  const key = `${it.kind}:${it.target}`;
  if (!li.approved.has(key)) {
    li.approved.set(key, null);
    api.launcherApproved({ kind: it.kind, target: it.target }).then((v) => { li.approved.set(key, v); edBump(); render(); }).catch(() => {});
  }
  return li.approved.get(key);
}
async function liApprove(it) {
  const r = await api.launcherApprove({ kind: it.kind, target: it.target });
  li.approved.set(`${it.kind}:${it.target}`, !!(r && r.ok));
  edBump();
  render();
}

// Walks the path of folder / multi-launch ids from the top-level list.
function liLevel(items, pathIds) {
  let list = items;
  const crumbs = [];
  for (const id of pathIds) {
    const f = list.find((x) => x.id === id && (x.kind === 'folder' || x.kind === 'group'));
    if (!f) return { list: items, crumbs: [], broken: true };
    crumbs.push(f);
    list = f.items || (f.items = []);
  }
  return { list, crumbs };
}

function edLauncherEditor(def, p, tile) {
  if (li.tile !== tile.id) { li.tile = tile.id; li.path = []; li.open = ''; li.bm = null; }
  const props = EW.propsOf(def, tile.props);
  const items = edClone(LK().itemsOf(props));
  const { list, crumbs, broken } = liLevel(items, li.path);
  if (broken) li.path = [];
  const save = (mutate) => {
    const next = edClone(LK().itemsOf(EW.propsOf(def, (edTile() || tile).props)));
    const lvl = liLevel(next, li.path);
    if (mutate(lvl.list, next) === false) return;
    edMutTile(tile.id, (t) => { t.props = { ...(t.props || {}), [p.key]: next }; });
  };
  const inGroup = crumbs.length && crumbs[crumbs.length - 1].kind === 'group';
  const addItem = (kind) => {
    const base = { id: liId(), kind, label: LK().KINDS[kind].label };
    if (kind === 'url') Object.assign(base, { label: 'Website', target: 'https://' });
    if (kind === 'action') Object.assign(base, { label: 'Back to desktop', target: 'desktop' });
    if (kind === 'folder') Object.assign(base, { label: 'Folder', items: [] });
    if (kind === 'group') Object.assign(base, { label: 'Start my apps', items: [], delay: 400 });
    if (kind === 'command') Object.assign(base, { label: 'Command', target: '' });
    if (kind === 'dir') {
      api.launcherPickDir().then((dir) => {
        if (!dir) return;
        const label = dir.split('/').filter(Boolean).pop() || 'Home';
        save((l) => { l.push({ ...base, label, target: dir }); });
        li.open = base.id;
      });
      return;
    }
    if (kind === 'script') {
      api.launcherPickScript().then((file) => {
        if (!file) return;
        li.approved.set(`script:${file}`, true);
        const label = file.split('/').pop().replace(/\.[^.]+$/, '');
        save((l) => { l.push({ ...base, label, target: file }); });
        li.open = base.id;
      });
      return;
    }
    save((l) => { l.push(base); });
    li.open = base.id;
  };
  const kindsHere = inGroup ? ['app', 'url', 'dir', 'script', 'command', 'action'] : ['app', 'url', 'dir', 'script', 'command', 'action', 'group', 'folder'];

  return el('div', { class: 'li-ed' },
    crumbs.length ? el('div', { class: 'li-crumbs' },
      el('button', { class: 'btn btn-small', onclick: () => { li.path.pop(); li.open = ''; edBump(); render(); } }, icon('fa-solid fa-chevron-left', 'margin-right:6px'), 'Back'),
      el('span', {}, ['Buttons', ...crumbs.map((c) => c.label)].join(' / ')),
      inGroup ? el('label', { class: 'ed-num' }, el('span', {}, 'Pause between'),
        el('input', { class: 'input num', type: 'number', min: 0, max: 10000, step: 100, value: crumbs[crumbs.length - 1].delay ?? 400,
          onchange: (e) => save((_l, all) => { const g = liLevel(all, li.path.slice(0, -1)).list.find((x) => x.id === li.path[li.path.length - 1]); if (g) g.delay = Math.max(0, Math.min(10000, Number(e.target.value) || 0)); }) }),
        el('span', {}, 'ms')) : null)
      : null,
    el('div', { class: 'li-list' },
      ...(list.length ? list.map((it, i) => liRow(it, i, list.length, save)) : [el('div', { class: 'ed-dim' }, inGroup ? 'Add what this button should start, in order.' : 'No buttons yet.')])),
    el('div', { class: 'li-add' },
      ...kindsHere.map((k) => el('button', { class: 'chip', onclick: () => addItem(k) }, icon(LK().KINDS[k].icon, 'margin-right:6px;font-size:11px'), LK().KINDS[k].label)),
      inGroup ? null : el('button', { class: 'chip', onclick: () => liOpenBookmarks() }, icon('fa-solid fa-bookmark', 'margin-right:6px;font-size:11px'), 'Import saved sites')),
    li.bm ? liBookmarks(save) : null);
}

function liRow(it, i, n, save) {
  const open = li.open === it.id;
  const upd = (patch) => save((l) => { const x = l.find((y) => y.id === it.id); if (x) Object.assign(x, patch); });
  const move = (d) => save((l) => { const j = i + d; if (j < 0 || j >= l.length) return false; [l[i], l[j]] = [l[j], l[i]]; });
  const ok = liApproved(it);
  const kindLabel = it.kind === 'action' ? 'Action' : (LK().KINDS[it.kind] || {}).label || it.kind;
  const summary = it.kind === 'folder' || it.kind === 'group' ? `${(it.items || []).length} inside`
    : it.kind === 'app' ? ((li.apps || []).find((a) => a.id === it.target) || {}).name || it.target || 'choose an app'
      : it.kind === 'action' ? (LK().ACTIONS[it.target] || {}).label || it.target
        : it.kind === 'dir' ? (it.target || 'choose a directory').replace(/^\/home\/[^/]+/, '~')
        : it.target || '';
  return el('div', { class: `li-row${open ? ' open' : ''}` },
    el('div', { class: 'li-row-head', onclick: () => { li.open = open ? '' : it.id; edBump(); render(); } },
      liIcon(it),
      el('div', { class: 'li-row-main' },
        el('div', { class: 'li-row-label' }, it.label || '(no label)'),
        el('div', { class: 'li-row-sub' }, el('span', { class: 'li-kind' }, kindLabel), ' ', summary)),
      ok === false ? el('span', { class: 'li-warn', title: 'Not approved on this computer' }, icon('fa-solid fa-shield-halved')) : null,
      el('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0, onclick: (e) => { e.stopPropagation(); move(-1); } }, icon('fa-solid fa-arrow-up')),
      el('button', { class: 'icon-btn', title: 'Move down', disabled: i === n - 1, onclick: (e) => { e.stopPropagation(); move(1); } }, icon('fa-solid fa-arrow-down')),
      el('button', { class: 'icon-btn danger', title: 'Remove', onclick: (e) => { e.stopPropagation(); save((l) => { l.splice(l.findIndex((y) => y.id === it.id), 1); }); } }, icon('fa-solid fa-xmark'))),
    open ? liItemForm(it, upd, ok) : null);
}

function liItemForm(it, upd, ok) {
  const row = (label, control) => el('label', { class: 'ed-row' }, el('span', {}, label), control);
  const apps = liApps();
  const browsers = apps.filter((a) => a.browser);
  const parts = [row('Label', el('input', { class: 'input', value: it.label || '', maxlength: 40, onchange: (e) => upd({ label: e.target.value }) }))];
  switch (it.kind) {
    case 'app':
      parts.push(row('App', el('select', { class: 'input', onchange: (e) => {
        const a = apps.find((x) => x.id === e.target.value);
        upd({ target: e.target.value, ...(a && (!it.label || it.label === 'App' || apps.some((x) => x.name === it.label)) ? { label: a.name } : {}) });
      } },
      el('option', { value: '' }, apps.length ? 'Choose an app…' : 'Loading apps…'),
      el('option', { value: '@files', selected: it.target === '@files' || null }, 'File manager (Settings › Default apps)'),
      el('option', { value: '@terminal', selected: it.target === '@terminal' || null }, 'Terminal (Settings › Default apps)'),
      ...apps.map((a) => el('option', { value: a.id, selected: a.id === it.target || null }, a.name)))));
      break;
    case 'url':
      parts.push(row('Address', el('input', { class: 'input', value: it.target || '', placeholder: 'https://…',
        onchange: (e) => { let v = e.target.value.trim(); if (v && !/^https?:\/\//i.test(v)) v = `https://${v}`; upd({ target: v }); } })));
      parts.push(row('Open with', el('select', { class: 'input', onchange: (e) => upd({ browser: e.target.value }) },
        el('option', { value: '' }, 'Default browser'),
        ...browsers.map((b) => el('option', { value: b.id, selected: b.id === it.browser || null }, b.name)))));
      break;
    case 'dir':
      parts.push(row('Directory', el('div', { class: 'ed-inline' },
        el('input', { class: 'input mono', value: it.target || '', placeholder: '~/Documents',
          onchange: (e) => upd({ target: e.target.value.trim() }) }),
        el('button', { class: 'btn btn-small', onclick: () => api.launcherPickDir(it.target).then((d) => { if (d) upd({ target: d, ...(!it.label || it.label === 'Directory' ? { label: d.split('/').filter(Boolean).pop() || 'Home' } : {}) }); }) },
          icon('fa-regular fa-folder-open', 'margin-right:6px'), 'Choose…'))));
      parts.push(el('div', { class: 'ed-dim' }, 'Tapping it on the panel opens this directory in your file manager.'));
      break;
    case 'script':
      parts.push(row('File', el('div', { class: 'ed-inline' },
        el('span', { class: 'mono li-path', title: it.target }, it.target ? it.target.replace(/^\/home\/[^/]+/, '~') : 'none'),
        el('button', { class: 'btn btn-small', onclick: () => api.launcherPickScript().then((f) => { if (f) { li.approved.set(`script:${f}`, true); upd({ target: f }); } }) }, 'Choose…'))));
      parts.push(row('Arguments', el('input', { class: 'input mono', value: it.args || '', placeholder: 'optional, "quoted words" kept together', onchange: (e) => upd({ args: e.target.value }) })));
      break;
    case 'command':
      parts.push(el('label', { class: 'ed-col' }, el('span', {}, 'Command line (runs with sh -c)'),
        el('textarea', { class: 'input mono', rows: 2, placeholder: 'e.g. code ~/projects/site', onchange: (e) => {
          const v = e.target.value.trim();
          upd({ target: v });
          if (v) api.launcherApprove({ kind: 'command', target: v }).then(() => { li.approved.set(`command:${v}`, true); edBump(); render(); });
        } }, it.target || '')));
      break;
    case 'action':
      parts.push(row('Action', el('select', { class: 'input', onchange: (e) => upd({ target: e.target.value, ...(Object.values(LK().ACTIONS).some((a) => a.label === it.label) ? { label: LK().ACTIONS[e.target.value].label } : {}) }) },
        ...Object.entries(LK().ACTIONS).map(([k, a]) => el('option', { value: k, selected: k === it.target || null }, a.label)))));
      break;
    case 'folder':
    case 'group':
      parts.push(el('div', { class: 'ed-inline' },
        el('button', { class: 'btn btn-small btn-accent', onclick: () => { li.path.push(it.id); li.open = ''; edBump(); render(); } },
          icon(it.kind === 'folder' ? 'fa-regular fa-folder-open' : 'fa-solid fa-list-ol', 'margin-right:6px'),
          it.kind === 'folder' ? 'Open folder' : 'Edit what it starts'),
        el('span', { class: 'ed-dim' }, it.kind === 'folder' ? 'Tapping it on the panel shows these buttons, with a back arrow.' : 'One tap starts every item, in order.')));
      break;
    default: break;
  }
  if (it.kind === 'script' || it.kind === 'command') {
    parts.push(el('div', { class: 'ed-row' }, el('span', {}, 'Show in a terminal'),
      el('button', { class: `toggle${it.terminal ? ' on' : ''}`, onclick: () => upd({ terminal: !it.terminal }) }, el('div', { class: 'knob' }))));
    if (ok === false && it.target) {
      parts.push(el('div', { class: 'banner warn' }, icon('fa-solid fa-shield-halved'),
        el('span', {}, 'Not approved on this computer, so the panel will not run it. Check it, then approve.'),
        el('button', { class: 'btn btn-small', style: 'margin-left:auto', onclick: () => liApprove(it) }, 'Approve')));
    }
  }
  const ic = it.icon || { type: 'auto' };
  parts.push(row('Icon', el('div', { class: 'ed-inline' },
    el('select', { class: 'input', onchange: (e) => upd({ icon: { type: e.target.value, value: '' } }) },
      ...[['auto', 'Automatic'], ['fa', 'Symbol'], ['emoji', 'Emoji'], ['image', 'Picture']].map(([v, l]) => el('option', { value: v, selected: ic.type === v || null }, l))),
    ic.type === 'fa' ? el('select', { class: 'input', onchange: (e) => upd({ icon: { type: 'fa', value: e.target.value } }) },
      el('option', { value: '' }, 'Choose…'),
      ...LI_SYMBOLS.map(([v, l]) => el('option', { value: v, selected: ic.value === v || null }, l))) : null,
    ic.type === 'emoji' ? el('input', { class: 'input num', value: ic.value || '', maxlength: 4, placeholder: '🚀', onchange: (e) => upd({ icon: { type: 'emoji', value: e.target.value.trim() } }) }) : null,
    ic.type === 'image' ? el('label', { class: 'btn btn-small' }, ic.value ? 'Replace…' : 'Choose…',
      el('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: (e) => liPickIcon(e.target.files[0], (d) => upd({ icon: { type: 'image', value: d } })) })) : null)));
  parts.push(row('Colour', el('div', { class: 'ed-inline' },
    el('input', { type: 'color', value: it.color || '#ff5b1e', onchange: (e) => upd({ color: e.target.value }) }),
    it.color ? el('button', { class: 'btn btn-small', onclick: () => upd({ color: '' }) }, 'Accent') : el('span', { class: 'ed-dim' }, 'page accent'))));
  return el('div', { class: 'li-form' }, ...parts);
}

const LI_SYMBOLS = [
  ['fa-solid fa-rocket', 'Rocket'], ['fa-solid fa-terminal', 'Terminal'], ['fa-solid fa-code', 'Code'], ['fa-solid fa-gamepad', 'Game'],
  ['fa-solid fa-music', 'Music'], ['fa-solid fa-film', 'Film'], ['fa-solid fa-camera', 'Camera'], ['fa-solid fa-microphone', 'Microphone'],
  ['fa-solid fa-headphones', 'Headphones'], ['fa-solid fa-envelope', 'Mail'], ['fa-solid fa-comments', 'Chat'], ['fa-solid fa-calendar', 'Calendar'],
  ['fa-solid fa-folder', 'Folder'], ['fa-solid fa-house', 'Home'], ['fa-solid fa-lightbulb', 'Light'], ['fa-solid fa-power-off', 'Power'],
  ['fa-solid fa-lock', 'Lock'], ['fa-solid fa-moon', 'Moon'], ['fa-solid fa-sun', 'Sun'], ['fa-solid fa-gear', 'Gear'],
  ['fa-solid fa-download', 'Download'], ['fa-solid fa-cloud', 'Cloud'], ['fa-solid fa-globe', 'Globe'], ['fa-solid fa-book', 'Book'],
  ['fa-solid fa-cart-shopping', 'Cart'], ['fa-solid fa-chart-line', 'Chart'], ['fa-solid fa-robot', 'Robot'], ['fa-solid fa-bolt', 'Bolt'],
  ['fa-solid fa-star', 'Star'], ['fa-solid fa-heart', 'Heart'], ['fa-solid fa-bug', 'Bug'], ['fa-solid fa-database', 'Database'],
  ['fa-solid fa-server', 'Server'], ['fa-solid fa-video', 'Video'], ['fa-solid fa-paintbrush', 'Paint'], ['fa-solid fa-screwdriver-wrench', 'Tools'],
  ['fa-brands fa-github', 'GitHub'], ['fa-brands fa-discord', 'Discord'], ['fa-brands fa-spotify', 'Spotify'], ['fa-brands fa-youtube', 'YouTube'],
  ['fa-brands fa-steam', 'Steam'], ['fa-brands fa-twitch', 'Twitch'], ['fa-brands fa-slack', 'Slack'], ['fa-brands fa-docker', 'Docker'],
];

function liPickIcon(file, done) {
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const c = document.createElement('canvas');
    const s = Math.min(1, 192 / Math.max(img.width, img.height));
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    done(c.toDataURL('image/png'));
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

// ------------------------------------------------------------ saved sites

function liOpenBookmarks() {
  li.bm = { sources: null, source: '', list: null, chosen: new Set(), q: '', loading: true, error: '' };
  edBump(); render();
  api.bookmarkSources().then((s) => {
    li.bm.sources = s; li.bm.loading = false;
    if (s.length === 1) liLoadBookmarks(s[0].id); else { edBump(); render(); }
  }).catch((err) => { li.bm.error = err.message; li.bm.loading = false; edBump(); render(); });
}

function liLoadBookmarks(id) {
  Object.assign(li.bm, { source: id, list: null, chosen: new Set(), loading: true, error: '' });
  edBump(); render();
  api.bookmarksRead(id).then((r) => {
    li.bm.loading = false;
    if (!r.ok) li.bm.error = r.error; else li.bm.list = r.list;
    edBump(); render();
  });
}

function liBookmarks(save) {
  const bm = li.bm;
  const close = () => { li.bm = null; edBump(); render(); };
  const q = bm.q.trim().toLowerCase();
  const shown = (bm.list || []).filter((b) => !q || `${b.title} ${b.url} ${b.folder}`.toLowerCase().includes(q));
  return el('div', { class: 'li-bm' },
    el('div', { class: 'ed-inline' },
      el('strong', {}, 'Import saved sites'),
      el('div', { class: 'ed-spacer' }),
      el('button', { class: 'icon-btn', onclick: close }, icon('fa-solid fa-xmark'))),
    bm.error ? el('div', { class: 'banner warn' }, el('span', {}, bm.error)) : null,
    bm.sources && !bm.sources.length ? el('div', { class: 'ed-dim' }, 'No Chrome, Chromium, Brave, Edge, Vivaldi or Firefox bookmarks were found.') : null,
    bm.sources && bm.sources.length ? el('div', { class: 'ed-inline' }, ...bm.sources.map((s) => el('button', {
      class: `chip${bm.source === s.id ? ' on' : ''}`, onclick: () => liLoadBookmarks(s.id),
    }, s.name))) : null,
    bm.loading ? el('div', { class: 'ed-dim' }, 'Reading…') : null,
    bm.list ? el('input', { class: 'input', type: 'search', placeholder: `Search ${bm.list.length} bookmarks`, value: bm.q,
      oninput: (e) => { bm.q = e.target.value; edRebuild('inspector'); requestAnimationFrame(() => { const s = document.querySelector('.li-bm input[type=search]'); if (s) { s.focus(); s.setSelectionRange(bm.q.length, bm.q.length); } }); } }) : null,
    bm.list ? el('div', { class: 'li-bm-list' }, ...shown.slice(0, 200).map((b) => el('label', { class: 'li-bm-row' },
      el('input', { type: 'checkbox', checked: bm.chosen.has(b.url) || null,
        onchange: (e) => { if (e.target.checked) bm.chosen.add(b.url); else bm.chosen.delete(b.url); edRebuild('inspector'); } }),
      el('div', {}, el('div', { class: 'li-row-label' }, b.title), el('div', { class: 'li-row-sub' }, b.folder ? `${b.folder} · ${b.url}` : b.url))))) : null,
    bm.list ? el('div', { class: 'ed-inline' },
      el('button', { class: 'btn btn-small', onclick: () => { for (const b of shown) bm.chosen.add(b.url); edRebuild('inspector'); } }, 'Select shown'),
      el('button', { class: 'btn btn-small', onclick: () => { bm.chosen.clear(); edRebuild('inspector'); } }, 'None'),
      el('div', { class: 'ed-spacer' }),
      el('button', {
        class: 'btn btn-small', disabled: !bm.chosen.size || null,
        onclick: () => { const picked = bm.list.filter((b) => bm.chosen.has(b.url)); save((l) => { for (const b of picked) l.push(liFromBookmark(b)); }); close(); },
      }, `Add ${bm.chosen.size} here`),
      el('button', {
        class: 'btn btn-small btn-accent', disabled: !bm.chosen.size || null,
        onclick: () => {
          const picked = bm.list.filter((b) => bm.chosen.has(b.url));
          save((l) => { l.push({ id: liId(), kind: 'folder', label: 'Saved sites', items: picked.map(liFromBookmark) }); });
          close();
        },
      }, `Add ${bm.chosen.size} in a folder`)) : null);
}

function liFromBookmark(b) {
  return { id: liId(), kind: 'url', label: String(b.title || b.url).slice(0, 40), target: b.url };
}
