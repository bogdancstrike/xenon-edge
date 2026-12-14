// Xenon-Edge main process: the Alt+` desktop shortcut that switches the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const shortcut = require('../shortcut');

// Needs nothing from main.js: it only has to be started once.
module.exports = function register() {
  // ---- Alt+` : switch the panel between desktop and dashboard (GNOME keybinding)

  function shortcutPrefs() {
    const file = path.join(app.getPath('userData'), 'shortcut.json');
    return {
      get: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } },
      set: (obj) => { try { fs.writeFileSync(file, JSON.stringify(obj, null, 2)); } catch { /* best effort */ } },
    };
  }

  // The CLI that asks the running app to switch: the packaged one when present.
  function edgelineCommand() {
    for (const dir of (process.env.PATH || '').split(':').concat(['/usr/bin'])) {
      const p = path.join(dir || '.', 'edgeline');
      try { fs.accessSync(p, fs.constants.X_OK); return `${p} mode toggle`; } catch { /* next */ }
    }
    return 'edgeline mode toggle';
  }

  ipcMain.handle('shortcut-get', async () => {
    try { return await shortcut.status(); } catch (err) { return { supported: false, enabled: false, error: err.message }; }
  });
  ipcMain.handle('shortcut-set', async (_e, on) => {
    try {
      return on ? await shortcut.enable(edgelineCommand(), shortcutPrefs()) : await shortcut.disable(shortcutPrefs());
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Installed once on first run (the owner asked for Alt+`); Settings turns it off.
  async function installShortcutOnce() {
    const prefs = shortcutPrefs();
    const p = prefs.get();
    if (p.autoInstalled) return;
    try {
      const r = await shortcut.enable(edgelineCommand(), prefs);
      if (r.ok) prefs.set({ ...prefs.get(), autoInstalled: true });
    } catch { /* not GNOME, or gsettings missing: nothing to do */ }
  }


  return { installShortcutOnce };
};
