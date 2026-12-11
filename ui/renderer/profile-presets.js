// EdgeLine: the starter profiles. A profile is a named, ordered collection of
// pages; the panel pages (swipes, Page Up/Down, Alt+` hold menu) stay inside
// the running one.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const W = root.EdgeWidgets;
  const MAX_PAGES = 32;

  W.PROFILE_ICONS = ['fa-solid fa-house', 'fa-solid fa-gamepad', 'fa-solid fa-briefcase', 'fa-solid fa-tower-broadcast',
    'fa-solid fa-moon', 'fa-solid fa-music', 'fa-solid fa-code', 'fa-solid fa-chart-line', 'fa-solid fa-mug-hot',
    'fa-solid fa-film', 'fa-solid fa-headset', 'fa-solid fa-palette', 'fa-solid fa-rocket', 'fa-solid fa-leaf',
    'fa-solid fa-bolt', 'fa-solid fa-star'];
  W.PROFILE_COLORS = ['#FF5B1E', '#C04BFF', '#3FB5FF', '#FF3D6E', '#8C6A5E', '#2BC48A', '#F0B232', '#7B86FF', '#E8EAED'];

  // A page that is just the Discord plugin, full size.
  const discordPage = () => ({
    id: 'discord', name: 'Discord', skin: 'night', orientation: 'landscape', layout: 'grid', grid: { cols: 16, rows: 6 }, inputLock: null,
    tiles: [{ id: 'discord-1', plugin: 'plugin:dev.edgeline.discord', x: 0, y: 0, w: 16, h: 6, props: {} }],
  });

  // id, name, icon, colour, pages (template ids, 'discord', or '*' for the
  // pages the user already had).
  W.PROFILE_PRESETS = [
    { id: 'everyday', name: 'Everyday', icon: 'fa-solid fa-house', color: '#FF5B1E', desc: 'Your own pages.', pages: ['*'] },
    { id: 'gaming', name: 'Gaming', icon: 'fa-solid fa-gamepad', color: '#C04BFF', desc: 'GPU and CPU, Discord, every sensor.', pages: ['gaming', 'discord', 'system-monitor'] },
    { id: 'work', name: 'Work', icon: 'fa-solid fa-briefcase', color: '#3FB5FF', desc: 'Tasks and focus, AI agents, launch buttons.', pages: ['productivity', 'coding-ai', 'macro-deck'] },
    { id: 'streaming', name: 'Streaming', icon: 'fa-solid fa-tower-broadcast', color: '#FF3D6E', desc: 'Stream controls, chat and music.', pages: ['streaming', 'discord', 'media-music'] },
    { id: 'night', name: 'Night', icon: 'fa-solid fa-moon', color: '#8C6A5E', desc: 'Dim, a big clock, a picture.', pages: ['night', 'minimal-clock', 'ambient'] },
  ];

  // Adds the starter profiles (and the pages they use) that the document does
  // not have yet. Pages that already exist with a template's id are reused.
  // Returns the number of profiles added.
  W.addPresetProfiles = function addPresetProfiles(doc, only) {
    if (!Array.isArray(doc.profiles)) doc.profiles = [];
    const own = doc.pages.map((p) => p.id);
    let added = 0;
    for (const pre of W.PROFILE_PRESETS) {
      if (only && !only.includes(pre.id)) continue;
      if (doc.profiles.some((p) => p.id === pre.id)) continue;
      const ids = [];
      for (const ref of pre.pages) {
        if (ref === '*') { ids.push(...own); continue; }
        if (doc.pages.some((p) => p.id === ref)) { ids.push(ref); continue; }
        if (doc.pages.length >= MAX_PAGES) continue;
        let page = null;
        if (ref === 'discord') page = discordPage();
        else {
          const tpl = W.TEMPLATES.find((t) => t.id === ref);
          if (tpl) page = W.pageFromTemplate(tpl, doc.pages.map((p) => p.id));
        }
        if (!page) continue;
        doc.pages.push(page);
        ids.push(page.id);
      }
      doc.profiles.push({ id: pre.id, name: pre.name, icon: pre.icon, color: pre.color, enabled: true, pages: [...new Set(ids)], picture: '' });
      added++;
    }
    if (!doc.profile && doc.profiles.length) doc.profile = doc.profiles[0].id;
    return added;
  };

  // Pages of the running profile, in its order (all pages when there is none).
  W.runningPages = function runningPages(doc) {
    const all = (doc.pages || []).map((p) => p.id);
    const pr = (doc.profiles || []).find((p) => p.id === doc.profile && p.enabled !== false);
    const list = pr ? (pr.pages || []).filter((id) => all.includes(id)) : [];
    return list.length ? list : all;
  };

  // Input lock for a page: its own setting when it has one, else the global
  // default (doc.defaults.inputLock), else off.
  W.inputLockFor = function inputLockFor(doc, page) {
    if (page && typeof page.inputLock === 'boolean') return page.inputLock;
    return !!(doc && doc.defaults && doc.defaults.inputLock === true);
  };

  W.runningProfile = function runningProfile(doc) {
    return (doc.profiles || []).find((p) => p.id === doc.profile && p.enabled !== false) || null;
  };

  // A fresh profile id from a name.
  W.profileId = function profileId(name, taken) {
    const base = String(name || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'profile';
    let id = base;
    for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
    return id;
  };
})(typeof window !== 'undefined' ? window : globalThis);
