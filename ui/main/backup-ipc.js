// Xenon-Edge main process: settings backup (export, inspect, import).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { APP_PREFS_DEFAULTS } = require('../app-prefs');
const { app, ipcMain, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const backup = require('../backup');
const PagesDoc = require('../renderer/pages-doc');

// ctx gives this file what it needs from main.js. Each ctx.name is read when
// it is used, so it is always main.js's current value.
module.exports = function register(ctx) {
  // ---- Settings backup: everything a person set up, in one file.
  // In it: interface settings, the panel's look, the pet (and its mood), every
  // page and profile, picture snapshots, plugin data and which plugins are on,
  // and the agent's own settings (auto brightness, the monitor it drives, the
  // pointer fence). Not in it, on purpose: sign-ins and secrets (Discord,
  // Spotify, Slack...), plugin permissions and approved launcher commands; a
  // file someone hands you must not be able to grant those.
  const BACKUP_KIND = backup.kind;
  function backupRead(fn, fallback) {
    try { return fn(); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
  }
  const backupJson = (file, fallback = {}) => backupRead(() => JSON.parse(fs.readFileSync(file, 'utf8')), fallback);
  const pluginDataDir = () => path.join(app.getPath('userData'), 'plugin-data');
  const PLUGIN_ID = /^[a-z0-9][a-z0-9.-]{0,79}$/;
  const SNAPSHOT_NAME = /^[\w .,()+-]{1,64}\.(json|ini|conf)$/;

  async function buildBackup() {
    const pages = await ctx.rpc('pages.get');
    if (!Array.isArray(pages?.pages)) throw Error('Could not read the current pages');
    delete pages.rev;
    const pluginData = {};
    for (const f of backupRead(() => fs.readdirSync(pluginDataDir()), [])) {
      const id = f.replace(/\.json$/, '');
      if (!f.endsWith('.json') || !PLUGIN_ID.test(id)) continue;
      pluginData[id] = JSON.parse(fs.readFileSync(path.join(pluginDataDir(), f), 'utf8'));
    }
    const pluginsOn = {};
    for (const [id, st] of Object.entries((backupJson(path.join(app.getPath('userData'), 'plugins.json'), {}) || {}).plugins || {})) {
      if (st && typeof st.enabled === 'boolean') pluginsOn[id] = st.enabled;
    }
    const snapshots = {};
    const plist = await ctx.rpc('profiles.list');
    if (!plist.directory) throw Error('Could not locate picture snapshots');
    for (const f of backupRead(() => fs.readdirSync(plist.directory), [])) {
      if (!SNAPSHOT_NAME.test(f)) continue;
      const text = fs.readFileSync(path.join(plist.directory, f), 'utf8');
      if (text.length > 64 * 1024) throw Error('Picture snapshot too large to restore');
      snapshots[f] = text;
    }
    const ab = await ctx.rpc('autoBrightness.get');
    const ddc = await ctx.rpc('ddc.state');
    const fence = await ctx.rpc('pointer.fence');
    return {
      kind: BACKUP_KIND, version: 2, exportedAt: new Date().toISOString(), appVersion: app.getVersion(),
      app: { ...APP_PREFS_DEFAULTS, ...backupJson(ctx.petFile('app-prefs.json')) },
      panel: backupJson(ctx.panelPrefsPath()), pet: { ...ctx.PET_DEFAULTS, ...backupJson(ctx.petFile('pet.json')) },
      petState: backupJson(ctx.petFile('pet-state.json'), null),
      pages, pluginData, pluginsOn, snapshots,
      agent: {
        autoBrightness: ab ? { enabled: ab.enabled, points: ab.points, rampMin: ab.rampMin } : null,
        ddcTarget: ddc && typeof ddc.target === 'string' ? ddc.target : null,
        pointerFence: fence && typeof fence.enabled === 'boolean' ? fence.enabled : null,
      },
    };
  }

  // Replaces what is there with what the file holds, section by section; a
  // section the file does not have is left alone. Returns the sections done and
  // the ones that failed.
  async function restoreBackup(doc) {
    const done = [];
    const failed = [];
    const step = async (name, fn) => { try { if (await fn() !== false) done.push(name); } catch (err) { failed.push(`${name}: ${err.message || err}`); } };
    if (doc.app && typeof doc.app === 'object') await step('interface', () => ctx.setAppPrefs({ ...APP_PREFS_DEFAULTS, ...doc.app }));
    if (doc.panel && typeof doc.panel === 'object') await step('panel look', () => { ctx.writePanelPrefs(doc.panel); });
    if (doc.pet && typeof doc.pet === 'object') {
      await step('pet', () => {
        const cfg = { ...ctx.PET_DEFAULTS, ...doc.pet };
        ctx.writeJson(ctx.petFile('pet.json'), cfg);
        if (doc.petState && typeof doc.petState === 'object') ctx.writeJson(ctx.petFile('pet-state.json'), { mood: doc.petState.mood, stats: doc.petState.stats });
        if (ctx.petWindow && !ctx.petWindow.isDestroyed()) ctx.petWindow.webContents.send('pet-config', cfg);
        ctx.syncPetWindow();
      });
    }
    if (doc.pages && Array.isArray(doc.pages.pages)) {
      await step('pages and profiles', async () => { const { rev, ...pages } = doc.pages; const r = await PagesDoc.create({ call: ctx.rpc }).edit((cur) => { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, pages); }); if (!r.ok) throw Error(r.error); });
    }
    if (doc.pluginData && typeof doc.pluginData === 'object') {
      await step('plugin data', () => {
        fs.mkdirSync(pluginDataDir(), { recursive: true });
        for (const [id, data] of Object.entries(doc.pluginData)) {
          if (!PLUGIN_ID.test(id) || !data || typeof data !== 'object') continue;
          const text = JSON.stringify(data);
          if (text.length > 4 * 1024 * 1024) continue;
          backup.write(path.join(pluginDataDir(), `${id}.json`), text);
        }
      });
    }
    if (doc.pluginsOn && typeof doc.pluginsOn === 'object') {
      await step('plugins on/off', async () => {
        // The registry is made on first use; a restore right after start must not skip this step.
        const registry = ctx.pluginRegistry();
        for (const [id, on] of Object.entries(doc.pluginsOn)) {
          if (!PLUGIN_ID.test(id) || typeof on !== 'boolean' || !registry.get(id)) continue;
          try { await registry.setEnabled(id, on); } catch (e) { failed.push(`${id}: ${e.message}`); }
        }
      });
    }
    if (doc.snapshots && typeof doc.snapshots === 'object') {
      await step('picture snapshots', async () => {
        const list = await ctx.rpc('profiles.list');
        if (!list || !list.directory) return false;
        fs.mkdirSync(list.directory, { recursive: true });
        for (const [f, text] of Object.entries(doc.snapshots)) {
          if (!SNAPSHOT_NAME.test(f) || path.basename(f) !== f || typeof text !== 'string' || text.length > 64 * 1024) continue;
          backup.write(path.join(list.directory, f), text);
        }
      });
    }
    const ag = doc.agent && typeof doc.agent === 'object' ? doc.agent : null;
    if (ag) {
      if (ag.autoBrightness && typeof ag.autoBrightness === 'object') await step('auto brightness', () => ctx.rpc('autoBrightness.set', ag.autoBrightness));
      if (typeof ag.ddcTarget === 'string') await step('monitor choice', () => ctx.rpc('ddc.target', { key: ag.ddcTarget }));
      if (typeof ag.pointerFence === 'boolean') await step('pointer fence', () => ctx.rpc('pointer.fence.set', { enabled: ag.pointerFence }));
    }
    // The panel and the pet start over from what was restored.
    for (const w of [ctx.dashWindow, ctx.petWindow]) if (w && !w.isDestroyed()) w.webContents.reload();
    return { done, failed };
  }

  ipcMain.handle('settings-export', async (e, options = {}) => {
    if (!ctx.fromControl(e)) return null;
    const r = await dialog.showSaveDialog(ctx.mainWindow, { title: 'Export all Xenon-Edge settings', defaultPath: path.join(os.homedir(), `xenon-edge-backup-${new Date().toISOString().slice(0, 10)}.json`), filters: [{ name: 'Xenon-Edge backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { ok: false };
    const full = await buildBackup();
    // Three kinds of file: everything; everything but what should stay on this
    // machine; or the bare layout, for showing to someone else.
    const cut = options.redact && !options.layout ? backup.redact(full) : null;
    const doc = options.layout ? backup.layout(full) : cut ? cut.doc : full;
    backup.write(r.filePath, backup.encode(doc));
    return { ok: true, path: r.filePath, left: cut ? cut.left : null, holds: options.layout ? null : backup.scan(doc), pages: !!doc.pages, counts: { pages: doc.pages ? doc.pages.pages.length : 0, profiles: doc.pages && doc.pages.profiles ? doc.pages.profiles.length : 0, plugins: Object.keys(doc.pluginData || {}).length, snapshots: Object.keys(doc.snapshots || {}).length } };
  });
  // What an export would put in the file, for the person to see before choosing.
  ipcMain.handle('settings-export-preview', async (e) => {
    if (!ctx.fromControl(e)) return null;
    const full = await buildBackup();
    return { pages: full.pages ? full.pages.pages.length : 0, ...backup.scan(full) };
  });
  let pendingImport;
  ipcMain.handle('settings-inspect', async (e, password) => {
    if (!ctx.fromControl(e)) return null;
    pendingImport = null;
    const r = await dialog.showOpenDialog(ctx.mainWindow, { title: 'Choose settings to review', properties: ['openFile'], filters: [{ name: 'Xenon-Edge backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const file = r.filePaths[0];
    if (fs.statSync(file).size > 2 * backup.limit) throw Error('Backup too large');
    const doc = await backup.decode(fs.readFileSync(file, 'utf8'), password);
    const from = path.basename(file);
    const id = require('node:crypto').randomUUID();
    pendingImport = { id, doc, from };
    setTimeout(() => { if (pendingImport?.id === id) pendingImport = null; }, 300000).unref();
    const groups = Object.entries(backup.groups).filter(([k]) => doc[k]);
    return { id, from, groups, pages: doc.pages?.pages.length || 0 };
  });
  let restoringSettings = false;
  ipcMain.handle('settings-import', async (e, id, sections) => {
    if (!ctx.fromControl(e)) return null;
    if (restoringSettings) throw Error('Another restore is in progress');
    if (!pendingImport || pendingImport.id !== id) throw Error('Review expired. Choose the backup again.');
    const { doc: source, from } = pendingImport;
    pendingImport = null;
    const doc = backup.select(source, sections);
    restoringSettings = true;
    try {
      const dir = path.join(app.getPath('userData'), 'backups');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const safety = path.join(dir, `before-import-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      // Abort before the first change if even one section cannot be captured.
      const current = await buildBackup();
      backup.write(safety, backup.encode(current));
      await backup.decode(fs.readFileSync(safety, 'utf8'));
      const res = await restoreBackup(doc);
      if (!res.failed.length) {
        const old = fs.readdirSync(dir).filter((f) => /^before-import-[0-9TZ-]+\.json$/.test(f)).sort();
        for (const f of old.slice(0, -10)) {
          try { fs.unlinkSync(path.join(dir, f)); } catch (err) { console.warn('Backup rotation', err.message); }
        }
      }
      return { ok: !res.failed.length, done: res.done, error: res.failed.join('; '), safety, from };
    } finally { restoringSettings = false; }
  });
};
