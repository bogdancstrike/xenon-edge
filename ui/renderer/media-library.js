// Xenon-Edge: the media library picker (pictures, GIFs and videos you add).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Used by the page editor for wallpapers, tile backgrounds, slideshows and
// video tiles. Files live in ~/.config/edgeline/media (main.js copies them in);
// a page keeps only their names.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets = root.EdgeWidgets || {};
  const lib = { list: null, loading: null, subs: new Set() };

  function load(force) {
    if (lib.loading && !force) return lib.loading;
    lib.loading = (root.edgeline && root.edgeline.mediaList ? root.edgeline.mediaList() : Promise.resolve([]))
      .then((l) => { lib.list = Array.isArray(l) ? l : []; lib.subs.forEach((f) => f()); return lib.list; })
      .catch(() => { lib.list = []; return lib.list; });
    return lib.loading;
  }
  W.mediaLibrary = { load, get: () => lib.list || [], onChange: (f) => { lib.subs.add(f); return () => lib.subs.delete(f); } };

  const mb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(n >= 104857600 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  function thumb(item) {
    const url = W.mediaUrl(item.name);
    if (item.kind === 'video') {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, preload: 'metadata', playsInline: true, src: `${url}#t=0.5` });
      v.className = 'ml-media';
      return v;
    }
    const i = document.createElement('img');
    Object.assign(i, { src: url, alt: '', loading: 'lazy', decoding: 'async' });
    i.className = 'ml-media';
    return i;
  }

  // A grid of the library with Add and a selection.
  //   opts: { selected: [names], multi, kind: 'image'|'video'|'', onChange(names), note }
  W.mediaPicker = function mediaPicker(opts = {}) {
    const box = document.createElement('div');
    box.className = 'ml';
    let selected = (opts.selected || []).slice();
    let msg = '';
    const draw = () => {
      const list = (lib.list || []).filter((m) => !opts.kind || m.kind === opts.kind);
      box.replaceChildren();
      const bar = document.createElement('div');
      bar.className = 'ml-bar';
      const add = document.createElement('button');
      add.className = 'btn btn-small btn-accent';
      add.innerHTML = '<i class="fa-solid fa-plus"></i> Add from your computer…';
      add.onclick = async () => {
        const r = await root.edgeline.mediaAdd({ multi: !!opts.multi, kind: opts.kind || '' }).catch((err) => ({ error: err.message }));
        if (r && r.list) lib.list = r.list;
        msg = r && r.error ? r.error : r && r.skipped && r.skipped.length ? `Not added: ${r.skipped.join('; ')}` : '';
        const T = root.UI && root.UI.toast;
        if (T && r && r.error) T(r.error, { kind: 'error' });
        else if (T && r && r.added && r.added.length) T(r.added.length === 1 ? `Added ${r.added[0]} to the library.` : `Added ${r.added.length} files to the library.`);
        if (T && r && r.skipped && r.skipped.length) T(`Not added: ${r.skipped.join('; ')}`, { kind: 'error' });
        if (r && r.added && r.added.length) {
          selected = opts.multi ? [...selected, ...r.added] : [r.added[0]];
          opts.onChange && opts.onChange(selected.slice());
        }
        lib.subs.forEach((f) => f());
        draw();
      };
      const folder = document.createElement('button');
      folder.className = 'btn btn-small';
      folder.innerHTML = '<i class="fa-regular fa-folder-open"></i> Open the library folder';
      folder.onclick = () => root.edgeline.mediaOpenFolder && root.edgeline.mediaOpenFolder();
      const count = document.createElement('span');
      count.className = 'ml-count';
      count.textContent = opts.multi && selected.length ? `${selected.length} chosen · in order` : list.length ? `${list.length} in the library` : '';
      bar.append(add, folder, count);
      box.append(bar);
      if (opts.note) { const n = document.createElement('div'); n.className = 'ml-note'; n.textContent = opts.note; box.append(n); }
      if (msg) { const m = document.createElement('div'); m.className = 'ml-msg'; m.textContent = msg; box.append(m); }
      if (lib.list === null) { const e = document.createElement('div'); e.className = 'ml-empty'; e.textContent = 'Reading the library…'; box.append(e); return; }
      if (!list.length) {
        const e = document.createElement('div');
        e.className = 'ml-empty';
        e.innerHTML = '<i class="fa-regular fa-images"></i><b>No pictures or videos yet</b><span>Add photos, GIFs or short videos. They are copied into Xenon-Edge, so moving the originals later changes nothing.</span>';
        box.append(e);
        return;
      }
      const grid = document.createElement('div');
      grid.className = 'ml-grid';
      for (const item of list) {
        const at = selected.indexOf(item.name);
        const b = document.createElement('button');
        b.className = `ml-item${at >= 0 ? ' on' : ''}`;
        b.title = `${item.name} · ${mb(item.size)}`;
        b.setAttribute('aria-pressed', at >= 0 ? 'true' : 'false');
        b.append(thumb(item));
        const tag = document.createElement('span');
        tag.className = 'ml-tag';
        tag.innerHTML = item.kind === 'video' ? '<i class="fa-solid fa-film"></i>' : /\.gif$/i.test(item.name) ? 'GIF' : '';
        if (tag.innerHTML) b.append(tag);
        if (at >= 0) { const n = document.createElement('span'); n.className = 'ml-check'; n.textContent = opts.multi ? String(at + 1) : '✓'; b.append(n); }
        const name = document.createElement('span');
        name.className = 'ml-name';
        name.textContent = item.name.replace(/\.[^.]+$/, '');
        b.append(name);
        b.onclick = () => {
          if (opts.multi) selected = at >= 0 ? selected.filter((x) => x !== item.name) : [...selected, item.name];
          else selected = at >= 0 ? [] : [item.name];
          opts.onChange && opts.onChange(selected.slice());
          draw();
        };
        b.oncontextmenu = (e) => {
          e.preventDefault();
          if (!confirm(`Remove "${item.name}" from the library? Pages that use it show nothing in its place.`)) return;
          root.edgeline.mediaRemove(item.name).then((r) => {
            if (r && r.list) lib.list = r.list;
            if (root.UI && root.UI.toast) root.UI.toast(r && r.ok === false ? `Could not remove ${item.name}: ${r.error || 'unknown error'}` : `Removed ${item.name} from the library.`, { kind: r && r.ok === false ? 'error' : 'ok' });
            if (selected.includes(item.name)) { selected = selected.filter((x) => x !== item.name); opts.onChange && opts.onChange(selected.slice()); }
            lib.subs.forEach((f) => f());
            draw();
          });
        };
        grid.append(b);
      }
      box.append(grid);
      const hint = document.createElement('div');
      hint.className = 'ml-note';
      hint.textContent = `${opts.multi ? 'Tap to add or take out; they play in the order chosen.' : 'Tap to choose, tap again to clear.'} Right-click a file to remove it from the library.`;
      box.append(hint);
    };
    if (lib.list === null) load().then(draw);
    draw();
    return box;
  };
})(typeof window !== 'undefined' ? window : globalThis);
