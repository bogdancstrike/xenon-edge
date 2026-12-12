// Xenon-Edge widgets (widgets-windows). SPDX-License-Identifier: GPL-3.0-or-later
//
// The Window switcher: every open window with its app's icon, title and
// screen, through the Xenon-Edge Companion shell extension (the agent's
// `windows` domain). Tap a window to bring it forward (tap the one in front
// to minimise it, like a taskbar); its action bar maximises or restores,
// snaps it to the left or right half, sends it to the next screen, minimises
// or closes it (tap Close twice). Pinned apps sit first and open when
// nothing of theirs is open. Wide tiles are a taskbar strip; taller ones a
// list.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, none, head, state, confirmButton } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const SAMPLE = {
    available: true,
    screens: [{ index: 0, connector: 'DP-1', name: 'Main', primary: true }, { index: 1, connector: 'DP-2', name: 'Side', primary: false }],
    windows: [
      { id: 11, title: 'xenon-edge — main.js', appId: 'code.desktop', app: 'Visual Studio Code', monitor: 0, screen: 'DP-1', focused: true },
      { id: 12, title: 'Pull request #128 · GitHub', appId: 'firefox_firefox.desktop', app: 'Firefox', monitor: 0, screen: 'DP-1' },
      { id: 13, title: 'you@my-pc: ~/projects', appId: 'com.gexperts.Tilix.desktop', app: 'Tilix', monitor: 1, screen: 'DP-2', maximized: true },
      { id: 14, title: 'Downloads', appId: 'nemo.desktop', app: 'Files', monitor: 1, screen: 'DP-2', minimized: true },
      { id: 15, title: '#general | Discord', appId: 'discord.desktop', app: 'Discord', monitor: 1, screen: 'DP-2' },
    ],
  };

  function iconEl(extra, w) {
    const box = h('span', 'ws-ic');
    const data = w.appId && extra && extra.icon ? extra.icon(`app:${w.appId}`) : null;
    if (data) {
      const img = document.createElement('img');
      img.src = data; img.alt = '';
      box.append(img);
    } else {
      box.classList.add('ws-letter');
      box.textContent = (w.app || w.title || '?').trim().charAt(0).toUpperCase();
      let x = 0;
      for (const ch of String(w.app || w.title)) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
      box.style.setProperty('--hue', String(x % 360));
    }
    return box;
  }

  W.define({
    id: 'window-switcher', name: 'Window switcher', category: 'desktop', icon: 'fa-solid fa-window-restore', system: ['windows'],
    desc: 'Your open windows with their app icons: tap to bring one forward, then maximise, snap left or right, move to another screen, minimise or close it. Pinned apps open with a tap. Needs the Xenon-Edge Companion extension.',
    size: { min: [3, 1], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'which', label: 'Show windows on', type: 'select', default: 'all', options: [['all', 'Every screen'], ['main', 'The main screen'], ['others', 'Screens other than the main one']] },
      { key: 'titles', label: 'Show window titles', type: 'bool', default: true },
      { key: 'tapFront', label: 'Tapping the window in front', type: 'select', default: 'minimize', options: [['minimize', 'Minimises it'], ['nothing', 'Keeps it in front']] },
      { key: 'pins', label: 'Pinned apps (desktop ids, comma separated)', type: 'text', default: '' },
    ],
    render(c, { tile, props: p, extra, act, preview, rerender }) {
      c.classList.add('w-winswitch');
      let st = extra && extra.system ? extra.system.windows : undefined;
      const sample = !!preview && (!st || st.available === false);
      if (sample) st = SAMPLE;
      const mine = state(`ws:${tile.id}`, () => ({ sel: 0 }));
      if (st === undefined) { add(c, head('WINDOWS', ''), h('div', 'why ds-wait', 'Reading windows…')); return; }
      if (!st || st.available === false) { add(c, head('WINDOWS', '')); none(c, 'Window list unavailable', (st && st.reason) || ''); return; }
      const screens = st.screens || [];
      const primary = (screens.find((s) => s.primary) || screens[0] || {}).index;
      let wins = (st.windows || []).filter((w) => p.which === 'all' || (p.which === 'main' ? w.monitor === primary : w.monitor !== primary));
      const pins = String(p.pins || '').split(/[,\n]/).map((s) => s.trim().replace(/\.desktop$/, '')).filter(Boolean).slice(0, 12);
      const openApps = new Set((st.windows || []).map((w) => String(w.appId || '').replace(/\.desktop$/, '')));
      const pinOnly = pins.filter((id) => !openApps.has(id));
      if (!wins.some((w) => w.id === mine.sel)) mine.sel = 0;
      const sel = wins.find((w) => w.id === mine.sel);
      const run = (action, w, arg) => {
        if (preview) return;
        const r = act('system', { method: `windows.${action}`, params: { id: w.id, arg: arg || '' } });
        if (r && r.then) r.then((x) => { if (x && x.ok === false) { mine.error = x.error; mine.errorUntil = Date.now() + 5000; if (rerender) rerender(); } });
      };
      const multi = screens.length > 1;
      const screenName = (w) => (multi ? ((screens.find((s) => s.index === w.monitor) || {}).name || `Screen ${w.monitor + 1}`) : '');
      add(c, head('WINDOWS', `${wins.length} OPEN${sample ? ' · SAMPLE' : ''}`));

      const px = tile.px || {};
      const TW = px.width > 0 ? px.width : tile.w * 157.6 - 14;
      const TH = px.height > 0 ? px.height : tile.h * 115 - 14;
      // A wide, low tile is a taskbar strip (icons only when very low);
      // anything taller is a grid whose rows share the height, with type
      // sized to the row.
      const count = Math.max(1, wins.length + pinOnly.length);
      const barH = sel && TH >= 150 ? clamp(TH * 0.11, 32, 48) + 8 : 0;
      const availH = TH - 2 * Math.min(22, 0.18 * Math.min(TW, TH)) - 30 - barH;
      const strip = TW / TH > 2.6 && TH < 300;
      const iconsOnly = strip && availH < 70;
      const list = h('div', `ws-list${strip ? ' strip' : ' grid'}${iconsOnly ? ' icons' : ''}`);
      if (strip) {
        const cols = clamp(count, 1, Math.max(1, Math.floor(TW / (iconsOnly ? 90 : 190))));
        list.style.setProperty('--cols', String(cols));
        list.style.setProperty('--fs', `${clamp(availH * 0.14, 13, 22).toFixed(1)}px`);
      } else {
        // Columns so each cell is about 3.5 times as wide as it is tall.
        const cols = clamp(Math.round(Math.sqrt((count * TW) / (Math.max(60, availH) * 3.5))), 1, Math.max(1, Math.min(4, Math.floor(TW / 300))));
        const rows = Math.ceil(count / cols);
        const fit = Math.max(1, Math.floor(availH / 56));
        const rowH = rows <= fit ? availH / rows : 56;
        list.style.setProperty('--cols', String(Math.min(cols, count)));
        list.style.setProperty('--rowh', rows <= fit ? `minmax(0, 1fr)` : '56px');
        list.style.setProperty('--fs', `${clamp(rowH * 0.2, 13, 34).toFixed(1)}px`);
      }
      for (const id of pinOnly) {
        const item = h('div', 'ws-item ws-pin');
        item.setAttribute('role', 'button');
        const fake = { appId: `${id}.desktop`, app: id.split('.').pop() };
        add(item, iconEl(extra, fake), add(h('span', 'ws-txt'), h('span', 'ws-title', fake.app), h('span', 'ws-sub', 'Pinned · tap to open')));
        item.onclick = (e) => { e.stopPropagation(); if (!preview) act('launch', { kind: 'app', target: `${id}.desktop` }); };
        list.append(item);
      }
      for (const w of wins) {
        const item = h('div', `ws-item${w.focused ? ' front' : ''}${w.minimized ? ' min' : ''}${w.id === mine.sel ? ' sel' : ''}`);
        item.setAttribute('role', 'button');
        const title = p.titles ? w.title || w.app : w.app;
        const sub = [p.titles ? w.app : '', screenName(w), w.minimized ? 'minimised' : w.maximized ? 'maximised' : ''].filter(Boolean).join(' · ');
        add(item, iconEl(extra, w), add(h('span', 'ws-txt'), h('span', 'ws-title', title), sub ? h('span', 'ws-sub', sub) : null));
        item.onclick = (e) => {
          e.stopPropagation();
          if (w.focused && !w.minimized && mine.sel === w.id && p.tapFront === 'minimize') run('minimize', w);
          else run('focus', w);
          mine.sel = w.id;
          if (rerender) rerender();
        };
        list.append(item);
      }
      if (!wins.length && !pinOnly.length) {
        add(c, h('div', 'ws-empty', p.which === 'all' ? 'No windows open' : 'No windows on that screen'));
      } else add(c, list);

      if (sel) {
        const bar = h('div', 'ws-bar');
        const b = (icon, label, fn, cls) => {
          const x = h('button', `ws-btn${cls ? ` ${cls}` : ''}`);
          const i = document.createElement('i'); i.className = icon;
          x.append(i, h('span', null, label));
          x.onclick = (e) => { e.stopPropagation(); fn(); };
          return x;
        };
        add(bar, h('span', 'ws-bar-name', (p.titles ? sel.title : sel.app) || sel.app));
        add(bar, sel.maximized ? b('fa-regular fa-window-restore', 'Restore', () => run('restore', sel)) : b('fa-regular fa-window-maximize', 'Maximise', () => run('maximize', sel)));
        add(bar, b('fa-solid fa-table-columns', 'Left', () => run('snapLeft', sel)), b('fa-solid fa-table-columns fa-flip-horizontal', 'Right', () => run('snapRight', sel)));
        if (multi) add(bar, b('fa-solid fa-display', 'Next screen', () => run('moveScreen', sel, 'next')));
        add(bar, b('fa-regular fa-window-minimize', 'Minimise', () => run('minimize', sel)));
        const close = confirmButton('ws-btn danger', 'Close', 'Tap to close', mine, `close:${sel.id}`, () => { run('close', sel); mine.sel = 0; });
        add(bar, close);
        add(c, bar);
      }
      if (mine.error && Date.now() < mine.errorUntil) add(c, h('div', 'ds-error', mine.error));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
