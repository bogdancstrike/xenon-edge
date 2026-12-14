// Xenon-Edge main process: launcher buttons and HTTP request buttons.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { app, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const launcher = require('../launcher');
const httpButton = require('../http-button');

// ctx gives this file what it needs from main.js. Each ctx.name is read when
// it is used, so it is always main.js's current value.
module.exports = function register(ctx) {
  // ---- Launcher widget: an http(s) link in the browser, or an installed app by
  // its desktop id. Nothing else: a tile never runs an arbitrary command line.
  // ---- Launcher plugin: apps, links, scripts, commands, saved sites
  const launcherApprovals = () => launcher.approvals(path.join(app.getPath('userData'), 'launcher-approved.json'));

  ipcMain.handle('launch', async (_e, spec) => {
    try {
      const pr = ctx.appPrefs();
      return await launcher.launch(spec || {}, { openExternal: (u) => shell.openExternal(u), approved: launcherApprovals(), defaults: { fileManager: pr.fileManager, terminal: pr.terminal } });
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // ---- HTTP request buttons: sent from here, approved once per method + URL
  // in the Xenon-Edge window (same store as approved launcher commands).
  ipcMain.handle('http-request', (_e, spec) => httpButton.send(spec || {}, { approved: launcherApprovals() }));
  ipcMain.handle('http-approve', (e, spec) => {
    if (!ctx.mainWindow || e.sender !== ctx.mainWindow.webContents) return { ok: false, error: 'only the Xenon-Edge window can approve' };
    const v = httpButton.validate(spec);
    if (v.error) return { ok: false, error: v.error };
    launcherApprovals().add(httpButton.approvalKey(v));
    return { ok: true };
  });
  ipcMain.handle('http-approved', (_e, spec) => {
    const v = httpButton.validate(spec);
    return !v.error && launcherApprovals().has(httpButton.approvalKey(v));
  });

  // Installed apps (with whether each is a web browser), for the launcher's settings.
  ipcMain.handle('apps-list', () => launcher.listApps());

  // Icons for launcher buttons: an app's themed icon, or a site's own favicon.
  ipcMain.handle('launcher-icon', async (_e, key) => {
    const k = String(key || '');
    if (k.startsWith('app:')) return launcher.appIcon(launcher.resolveDefaultApp(k.slice(4), ctx.appPrefs()));
    if (k.startsWith('url:')) return launcher.siteIcon(k.slice(4), path.join(app.getPath('userData'), 'icon-cache'));
    return null;
  });

  // Settings › Default apps: what is installed and what Automatic means here.
  ipcMain.handle('default-apps', () => { try { return launcher.defaultApps(ctx.appPrefs()); } catch (err) { return { error: err.message, fileManagers: [], terminals: [], system: {}, chosen: {} }; } });

  // Approving a script or command happens only here, in the control window,
  // when the user picks a file or confirms a command they typed.
  ipcMain.handle('launcher-approve', (e, spec) => {
    if (!ctx.mainWindow || e.sender !== ctx.mainWindow.webContents) return { ok: false, error: 'only the Xenon-Edge window can approve' };
    const kind = spec && spec.kind;
    const target = String((spec && spec.target) || '').trim();
    if (!target || (kind !== 'script' && kind !== 'command')) return { ok: false, error: 'nothing to approve' };
    launcherApprovals().add(launcher.approvalKey({ kind, target }));
    return { ok: true };
  });
  ipcMain.handle('launcher-approved', (_e, spec) => {
    const target = String((spec && spec.target) || '').trim();
    return !!target && launcherApprovals().has(launcher.approvalKey({ kind: spec.kind, target }));
  });

  ipcMain.handle('launcher-pick-script', async (e) => {
    if (!ctx.mainWindow || e.sender !== ctx.mainWindow.webContents) return null;
    const r = await dialog.showOpenDialog(ctx.mainWindow, { title: 'Choose a script or program', defaultPath: os.homedir(), properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const file = r.filePaths[0];
    launcherApprovals().add(launcher.approvalKey({ kind: 'script', target: file }));
    return file;
  });

  // A directory for a launcher button that opens it in the file manager.
  ipcMain.handle('launcher-pick-dir', async (e, start) => {
    if (!ctx.mainWindow || e.sender !== ctx.mainWindow.webContents) return null;
    const from = typeof start === 'string' && start.startsWith('/') && fs.existsSync(start) ? start : os.homedir();
    const r = await dialog.showOpenDialog(ctx.mainWindow, { title: 'Choose a directory', defaultPath: from, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return r.filePaths[0];
  });

  ipcMain.handle('bookmark-sources', () => launcher.bookmarkSources());
  ipcMain.handle('bookmarks-read', (_e, id) => {
    try { return { ok: true, list: launcher.readBookmarks(String(id || '')) }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

};
