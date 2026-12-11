// EdgeLine widget: the Launcher plugin.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A tile of buttons that start things: apps, web pages and saved sites,
// scripts, command lines, EdgeLine actions, several of those at once
// (a multi-launch), or a folder that opens more buttons in place.
//
// Each button is an item: { id, kind, label, target, icon, color, ... }.
// Starting anything happens in the main process (launcher.js), which also
// keeps scripts and commands from running until approved on this computer.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, none } = K;

  const KINDS = {
    app: { label: 'App', icon: 'fa-solid fa-window-maximize' },
    url: { label: 'Website', icon: 'fa-solid fa-globe' },
    script: { label: 'Script', icon: 'fa-solid fa-file-code' },
    command: { label: 'Command', icon: 'fa-solid fa-terminal' },
    group: { label: 'Multi-launch', icon: 'fa-solid fa-layer-group' },
    dir: { label: 'Directory', icon: 'fa-solid fa-folder-open' },
    folder: { label: 'Button folder', icon: 'fa-solid fa-folder' },
    action: { label: 'Xenon-Edge action', icon: 'fa-solid fa-bolt' },
  };
  const ACTIONS = {
    desktop: { label: 'Back to desktop', icon: 'fa-solid fa-desktop' },
    'next-page': { label: 'Next page', icon: 'fa-solid fa-forward-step' },
    'prev-page': { label: 'Previous page', icon: 'fa-solid fa-backward-step' },
    'play-pause': { label: 'Play / pause', icon: 'fa-solid fa-play' },
    'next-track': { label: 'Next track', icon: 'fa-solid fa-forward' },
    'prev-track': { label: 'Previous track', icon: 'fa-solid fa-backward' },
    'bright-up': { label: 'Brighter', icon: 'fa-solid fa-sun' },
    'bright-down': { label: 'Dimmer', icon: 'fa-regular fa-sun' },
    'clear-notifications': { label: 'Clear notifications', icon: 'fa-solid fa-bell-slash' },
  };
  W.LAUNCHER = { KINDS, ACTIONS };

  const DEFAULT_ITEMS = [
    // @files / @terminal: whichever Settings › Default apps picks (the system's own by default)
    { id: 'files', kind: 'app', label: 'Files', target: '@files' },
    { id: 'term', kind: 'app', label: 'Terminal', target: '@terminal' },
    { id: 'settings', kind: 'app', label: 'Settings', target: 'org.gnome.Settings.desktop' },
    { id: 'github', kind: 'url', label: 'GitHub', target: 'https://github.com' },
    { id: 'sites', kind: 'folder', label: 'Sites', items: [
      { id: 'yt', kind: 'url', label: 'YouTube', target: 'https://www.youtube.com' },
      { id: 'mail', kind: 'url', label: 'Gmail', target: 'https://mail.google.com' },
      { id: 'maps', kind: 'url', label: 'Maps', target: 'https://www.openstreetmap.org' },
    ] },
    { id: 'desk', kind: 'action', label: 'Desktop', target: 'desktop' },
  ];

  // Old tiles kept their buttons as text, one per line: "Label | target".
  function itemsOf(p) {
    if (Array.isArray(p.items)) return p.items;
    if (typeof p.items === 'string') {
      return p.items.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0] && x[1])
        .map(([label, target], i) => ({ id: `i${i}`, kind: /^https?:\/\//i.test(target) ? 'url' : 'app', label, target }));
    }
    return DEFAULT_ITEMS;
  }
  W.LAUNCHER.itemsOf = itemsOf;
  W.LAUNCHER.DEFAULT_ITEMS = DEFAULT_ITEMS;

  // The icon a button shows: chosen (Font Awesome name, emoji or picture),
  // else the app's own icon or the site's favicon, else the kind's icon.
  function iconKey(it) {
    if (it.kind === 'app' && it.target) return `app:${it.target.startsWith('@') || it.target.endsWith('.desktop') ? it.target : `${it.target}.desktop`}`;
    if (it.kind === 'url' && /^https?:\/\//i.test(it.target || '')) return `url:${it.target}`;
    return null;
  }
  function iconEl(it, extra, depth = 0) {
    const ic = it.icon || {};
    if (ic.type === 'emoji' && ic.value) return h('span', 'li-emoji', ic.value);
    if (ic.type === 'fa' && ic.value) return add(h('span', 'li-fa'), h('i', ic.value));
    if (ic.type === 'image' && /^data:image\//.test(ic.value || '')) { const im = h('img', 'li-img'); im.src = ic.value; im.alt = ''; return im; }
    if (it.kind === 'folder' && depth === 0 && (it.items || []).length) {
      const g = h('span', 'li-folder');
      for (const child of it.items.slice(0, 4)) add(g, iconEl(child, extra, 1));
      return g;
    }
    const key = iconKey(it);
    const data = key && extra.icon ? extra.icon(key) : null;
    if (data) {
      const im = h('img', 'li-img');
      im.src = data; im.alt = '';
      // Site icons are drawn for light browser tabs: give them a plate.
      if (it.kind === 'url') return add(h('span', 'li-plate'), im);
      return im;
    }
    if (it.kind === 'url' && it.label) return h('span', 'li-letter', it.label.slice(0, 1).toUpperCase());
    const fa = it.kind === 'action' ? (ACTIONS[it.target] || {}).icon : (KINDS[it.kind] || KINDS.app).icon;
    return add(h('span', 'li-fa'), h('i', fa || 'fa-solid fa-circle'));
  }

  // Scripts, commands and multi-launches ask for a second tap, so a brush of
  // the panel cannot start them.
  const risky = (it) => it.kind === 'script' || it.kind === 'command' || it.kind === 'group';

  function run(it, act, p) {
    switch (it.kind) {
      case 'folder': return;
      case 'action': {
        const a = it.target;
        if (a === 'desktop') act('mode', 'desktop');
        else if (a === 'next-page') act('page-step', 1);
        else if (a === 'prev-page') act('page-step', -1);
        else if (a === 'play-pause') act('media', 'play-pause');
        else if (a === 'next-track') act('media', 'next');
        else if (a === 'prev-track') act('media', 'previous');
        else if (a === 'bright-up') act('bright-step', 10);
        else if (a === 'bright-down') act('bright-step', -10);
        else if (a === 'clear-notifications') act('notifications-clear');
        return;
      }
      case 'group': {
        const delay = Math.max(0, Math.min(10000, Number(it.delay) || 400));
        (it.items || []).filter((c) => c.kind !== 'group' && c.kind !== 'folder').forEach((c, i) => {
          setTimeout(() => run(c, act, p), i * delay);
        });
        return;
      }
      default:
        return act('launch', { kind: it.kind, target: it.target, args: it.args, terminal: !!it.terminal, browser: it.browser || '' });
    }
  }

  W.define({
    id: 'launcher', name: 'Launcher', category: 'controls', icon: 'fa-solid fa-rocket',
    desc: 'Apps, websites, scripts, commands, multi-launch and folders.',
    size: { min: [1, 1], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'items', label: 'Buttons', type: 'launcher-items', default: DEFAULT_ITEMS },
      { key: 'title', label: 'Title', type: 'text', default: '', placeholder: 'none' },
      { key: 'layout', label: 'Layout', type: 'select', default: 'grid',
        options: [['grid', 'Grid'], ['row', 'One row'], ['list', 'List'], ['dock', 'Dock']] },
      { key: 'columns', label: 'Columns (0 = fit)', type: 'number', min: 0, max: 12, default: 0 },
      { key: 'style', label: 'Button style', type: 'select', default: 'tile',
        options: [['tile', 'Tiles'], ['glass', 'Glass'], ['outline', 'Outline'], ['bare', 'Icons only'], ['color', 'Coloured']] },
      { key: 'shape', label: 'Icon shape', type: 'select', default: 'rounded',
        options: [['rounded', 'Rounded'], ['circle', 'Circle'], ['square', 'Square'], ['none', 'As is']] },
      { key: 'iconSize', label: 'Icon size', type: 'select', default: 'm',
        options: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Huge']] },
      { key: 'labels', label: 'Labels', type: 'select', default: 'below',
        options: [['below', 'Below'], ['beside', 'Beside'], ['hidden', 'Hidden']] },
      { key: 'confirm', label: 'Second tap for scripts, commands and multi-launch', type: 'bool', default: true },
      { key: 'feedback', label: 'Flash when tapped', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile, rerender }) {
      const st = K.state(tile.id, { path: [], armed: '', armedAt: 0, flash: '', note: '' });
      let items = itemsOf(p);
      const crumbs = [];
      for (const id of st.path) {
        const f = items.find((x) => x.id === id && x.kind === 'folder');
        if (!f) { st.path = []; items = itemsOf(p); crumbs.length = 0; break; }
        crumbs.push(f);
        items = f.items || [];
      }
      c.classList.add('w-launcher2', `ly-${p.layout}`, `st-${p.style}`, `sh-${p.shape}`, `is-${p.iconSize}`, `lb-${p.labels}`);
      if (p.title || crumbs.length) {
        const hd = h('div', 'lhead');
        if (crumbs.length) {
          add(hd, K.button('lback', '', () => { st.path.pop(); rerender(); })).append(h('i', 'fa-solid fa-chevron-left'));
          add(hd, h('span', 'ltitle', crumbs.map((f) => f.label).join(' / ')));
        } else add(hd, h('span', 'ltitle', p.title));
        add(c, hd);
      }
      if (!items.length) return none(c, crumbs.length ? 'empty folder' : 'no buttons yet', 'add some in the tile’s settings');
      const grid = h('div', 'lgrid');
      if (p.layout === 'grid' && p.columns > 0) grid.style.gridTemplateColumns = `repeat(${p.columns}, minmax(0, 1fr))`;
      if (p.layout === 'grid' && !(p.columns > 0)) {
        // Fit: as square-ish buttons as the tile allows.
        const ratio = tile.px ? tile.px.width / Math.max(1, tile.px.height) : tile.w / Math.max(1, tile.h) * 1.4;
        const cols = Math.max(1, Math.min(items.length, Math.round(Math.sqrt(items.length * ratio))));
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      }
      for (const it of items.slice(0, 48)) {
        const armed = st.armed === it.id && Date.now() - st.armedAt < 3000;
        const b = K.button(`lbtn${armed ? ' armed' : ''}${st.flash === it.id ? ' flash' : ''}`, '', () => {
          if (it.kind === 'folder') { st.path.push(it.id); rerender(); return; }
          if (p.confirm && risky(it) && !(st.armed === it.id && Date.now() - st.armedAt < 3000)) {
            st.armed = it.id; st.armedAt = Date.now(); rerender();
            setTimeout(() => { if (st.armed === it.id) { st.armed = ''; rerender(); } }, 3100);
            return;
          }
          st.armed = '';
          if (p.feedback) { st.flash = it.id; setTimeout(() => { st.flash = ''; rerender(); }, 450); }
          const r = run(it, act, p);
          if (r && r.then) r.then((res) => {
            if (res && res.ok === false) {
              st.note = `${it.label || 'That'}: ${res.error || 'could not start'}`;
              rerender();
              setTimeout(() => { st.note = ''; rerender(); }, 5000);
            }
          });
          rerender();
        });
        if (it.color && /^#[0-9a-f]{6}$/i.test(it.color)) b.style.setProperty('--lc', it.color);
        const ic = h('span', 'licon');
        add(ic, iconEl(it, extra));
        if (it.kind === 'group') add(ic, h('span', 'lbadge', String((it.items || []).length)));
        add(b, ic);
        if (p.labels !== 'hidden' || armed) add(b, h('span', 'llabel', armed ? 'Tap again' : it.label || ''));
        b.title = it.label || '';
        add(grid, b);
      }
      add(c, grid);
      if (st.note) add(c, h('div', 'lnote', st.note));
    },
  });
})(window);
