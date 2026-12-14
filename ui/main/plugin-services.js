// Xenon-Edge main process: plugins and the services they use (Discord, Codenotch, Spotify, Slack, YouTube, Docker).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { execFile } = require('child_process');
const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRegistry } = require('../plugin-host/registry');
const { DiscordProvider } = require('../providers/discord');
const { CodenotchProvider } = require('../providers/codenotch');
const { SpotifyProvider } = require('../providers/spotify');
const { SlackProvider } = require('../providers/slack');
const { YouTubeProvider } = require('../providers/youtube');
const { DockerProvider } = require('../providers/docker');

// ctx gives this file what it needs from main.js. Each ctx.name is read when
// it is used, so it is always main.js's current value.
module.exports = function register(ctx) {
  // ---- Plugins: install, permissions, serving, and requests from tiles
  let plugins = null;

  // ---- Discord: local RPC to the Discord app, shared by every Discord tile
  let discord = null;
  let discordState = null;
  function discordProvider() {
    if (!discord) {
      discord = new DiscordProvider({
        dataDir: path.join(app.getPath('userData'), 'discord'),
        safeStorage,
        log: (m) => console.log(`[discord] ${m}`),
      });
      discord.on('state', (st) => { discordState = st; ctx.notify('provider-topic', { topic: 'discord', data: st }); });
      discordState = discord.snapshot();
    }
    return discord;
  }
  const DISCORD_READS = ['discord.state', 'discord.guilds', 'discord.channels', 'discord.voiceChannels'];
  function startDiscordIfConfigured() {
    const d = discordProvider();
    if (d.config().clientId) d.start();
  }

  // ---- Codenotch: the same worker as the GNOME extension, shared by every tile.
  // It scans only once a tile (or the Plugins page) has asked for it.
  let codenotch = null;
  let codenotchState = null;
  function codenotchProvider() {
    if (!codenotch) {
      codenotch = new CodenotchProvider({ log: (m) => console.log(`[codenotch] ${m}`) });
      codenotch.on('state', (st) => { codenotchState = st; ctx.notify('provider-topic', { topic: 'codenotch', data: st }); });
      codenotchState = codenotch.snapshot();
    }
    return codenotch;
  }
  const CODENOTCH_READS = ['codenotch.state', 'codenotch.search', 'codenotch.info'];

  // ---- Spotify (Web API extras) and Slack: each made on first use, polled only
  // while started. Their logins are set up from the Plugins page; a tile can use
  // them but never log in or out.
  const services = {};
  const serviceState = {};
  const SERVICE_MAKERS = {
    spotify: () => new SpotifyProvider({ dataDir: path.join(app.getPath('userData'), 'spotify'), safeStorage,
      log: (m) => console.log(`[spotify] ${m}`), openExternal: (u) => shell.openExternal(u) }),
    slack: () => new SlackProvider({ dataDir: path.join(app.getPath('userData'), 'slack'), safeStorage,
      log: (m) => console.log(`[slack] ${m}`), openExternal: (u) => shell.openExternal(u) }),
    youtube: () => new YouTubeProvider({ dataDir: path.join(app.getPath('userData'), 'youtube'), safeStorage,
      log: (m) => console.log(`[youtube] ${m}`), openExternal: (u) => shell.openExternal(u) }),
    // Crashes, out-of-memory kills and threshold alerts go to the panel's
    // notifications (the Notification center widget) through the agent.
    docker: () => new DockerProvider({ log: (m) => console.log(`[docker] ${m}`),
      notify: (n) => ctx.rpc('notifications.post', { app: 'Docker', summary: n.summary, body: n.body, urgency: n.urgency }).catch(() => {}) }),
  };
  const SERVICE_READS = { spotify: ['spotify.state'], slack: ['slack.state'], youtube: ['youtube.state'], docker: ['docker.state', 'docker.logs', 'docker.inspect'] };
  // Signing in and out happens in the Xenon-Edge window only, never from a tile.
  const SERVICE_SETUP_ONLY = /^(spotify|slack|youtube)\.(login|logout|cancelLogin)$/;
  function service(name) {
    if (!services[name]) {
      const s = SERVICE_MAKERS[name]();
      s.on('state', (st) => { serviceState[name] = st; ctx.notify('provider-topic', { topic: name, data: st }); });
      serviceState[name] = s.snapshot();
      services[name] = s;
    }
    return services[name];
  }

  function pluginRegistry() {
    if (!plugins) {
      plugins = createRegistry({
        providers: {
          discord: { reads: DISCORD_READS, act: (a, p) => { discordProvider().start(); return discordProvider().act(a, p); } },
          codenotch: { reads: CODENOTCH_READS, act: (a, p) => { codenotchProvider().start(); return codenotchProvider().act(a, p); } },
          ...Object.fromEntries(Object.keys(SERVICE_MAKERS).map((n) => [n, {
            reads: SERVICE_READS[n],
            act: (a, p) => {
              if (SERVICE_SETUP_ONLY.test(a)) throw new Error('set this up on the Plugins page');
              service(n).start();
              return service(n).act(a, p);
            },
          }])),
        },
        agent: (method, params) => ctx.rpc(method, params),
        confirmAction: async (name, action) => {
          const what = { suspend: 'suspend', hibernate: 'hibernate', reboot: 'restart', powerOff: 'power off', logout: 'log out' }[action] || action;
          const parent = BrowserWindow.getFocusedWindow() || ctx.mainWindow || undefined;
          const r = await dialog.showMessageBox(parent, {
            type: 'warning', buttons: [what.charAt(0).toUpperCase() + what.slice(1), 'Cancel'], defaultId: 1, cancelId: 1,
            message: `${name} wants to ${what} this computer`, detail: 'Unsaved work in other apps may be lost.',
          });
          return r.response === 0;
        },
        userData: app.getPath('userData'),
        kitDir: path.join(__dirname, '..', 'plugin-kit'),
        bundledDir: path.join(__dirname, '..', 'bundled-plugins'),
        safeStorage,
        onChange: () => ctx.notify('plugins-changed', plugins.list()),
        confirmOpen: async (name, url) => {
          const parent = BrowserWindow.getFocusedWindow() || ctx.mainWindow || undefined;
          const r = await dialog.showMessageBox(parent, {
            type: 'question', buttons: ['Open', 'Cancel'], defaultId: 1, cancelId: 1,
            message: `${name} wants to open a web page`, detail: url,
          });
          return r.response === 0;
        },
        openExternal: (u) => shell.openExternal(u),
      });
    }
    return plugins;
  }
  // WebRTC is the one way out of a page that the CSP does not govern, so no
  // window of ours may send UDP that does not go through a proxy (there is none).
  function noWebRtcLeaks(win) {
    try { win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch { /* older Electron */ }
  }
  const fromControl = (e) => !!ctx.mainWindow && e.sender === ctx.mainWindow.webContents;

  ipcMain.handle('plugins-list', () => pluginRegistry().list());
  ipcMain.handle('plugin-pick', async (e, kind) => {
    if (!fromControl(e)) return null;
    const folder = kind === 'folder';
    const r = await dialog.showOpenDialog(ctx.mainWindow, folder
      ? { title: 'Choose a plugin folder', defaultPath: os.homedir(), properties: ['openDirectory'] }
      : { title: 'Choose a plugin package', defaultPath: os.homedir(), properties: ['openFile'],
          filters: [{ name: 'Plugins', extensions: ['edgeplugin', 'icuewidget', 'zip'] }, { name: 'All files', extensions: ['*'] }] });
    return r.canceled ? null : r.filePaths[0] || null;
  });
  ipcMain.handle('plugin-inspect', (e, src) => {
    if (!fromControl(e)) return { errors: ['only the Xenon-Edge window can import plugins'] };
    try { return pluginRegistry().inspect(String(src || '')); }
    catch (err) { return { errors: [err.message], warnings: [], manifest: null }; }
  });
  const pluginOp = (fn) => (e, ...args) => {
    if (!fromControl(e)) return { ok: false, error: 'only the Xenon-Edge window can change plugins' };
    try { return { ok: true, value: fn(...args) }; } catch (err) { return { ok: false, error: err.message }; }
  };
  ipcMain.handle('plugin-install', pluginOp((token, grants) => pluginRegistry().install(String(token), Array.isArray(grants) ? grants.map(String) : [])));
  ipcMain.handle('plugin-uninstall', pluginOp((id) => pluginRegistry().uninstall(String(id))));
  ipcMain.handle('plugin-enable', pluginOp((id, on) => pluginRegistry().setEnabled(String(id), !!on)));
  ipcMain.handle('plugin-grant', pluginOp((id, key, on) => pluginRegistry().setGrant(String(id), String(key), !!on)));
  ipcMain.handle('plugin-rescan', pluginOp(() => { pluginRegistry().rescan(); ctx.notify('plugins-changed', plugins.list()); return plugins.list(); }));
  // Turning a plugin off is the safe direction, so the panel may do it too
  // (its "not responding" banner offers it).
  ipcMain.handle('plugin-disable', (_e, id) => { try { pluginRegistry().setEnabled(String(id), false); return true; } catch { return false; } });
  ipcMain.handle('plugin-logs', (_e, id) => pluginRegistry().logs(String(id || '')));
  ipcMain.handle('plugin-open-folder', (e) => { if (fromControl(e)) shell.openPath(pluginRegistry().userDir); });
  // Requests from plugin tiles, relayed by the panel (or the editor's preview).
  ipcMain.handle('provider-state', (_e, topic) => {
    if (String(topic) === 'discord') return discordState || discordProvider().snapshot();
    if (String(topic) === 'codenotch') return codenotch ? codenotchState : null;
    if (Object.prototype.hasOwnProperty.call(SERVICE_MAKERS, String(topic))) {
      // A tile that follows the topic is what starts the polling.
      service(String(topic)).start();
      return serviceState[String(topic)];
    }
    return null;
  });
  // The Plugins page's Codenotch card: the same actions a tile has, from the
  // control window only.
  ipcMain.handle('codenotch-act', async (e, action, params) => {
    if (!fromControl(e)) return { ok: false, error: 'not allowed' };
    try {
      const c = codenotchProvider();
      c.start();
      return { ok: true, value: await c.act(String(action), params || {}) };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  // The Xenon-Edge Companion GNOME Shell extension (focused app for the Time
  // Tracker; keeps the pointer off the Edge in dashboard mode). Installed by the
  // .deb; GNOME loads a newly installed extension at the next log-in, and only
  // when it is in the enabled list.
  const COMPANION = 'edgeline-companion@edgeline.dev';
  function companionInstalled() {
    return [path.join('/usr/share/gnome-shell/extensions', COMPANION), path.join(app.getPath('home'), '.local/share/gnome-shell/extensions', COMPANION)]
      .some((d) => { try { return fs.statSync(path.join(d, 'metadata.json')).isFile(); } catch { return false; } });
  }
  function gsettingsList(cb) {
    execFile('gsettings', ['get', 'org.gnome.shell', 'enabled-extensions'], { timeout: 3000 }, (err, out) => {
      if (err) return cb(null);
      cb((String(out).match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1)));
    });
  }
  ipcMain.handle('companion-state', (e) => new Promise((resolve) => {
    if (!fromControl(e)) return resolve(null);
    gsettingsList((list) => resolve({ installed: companionInstalled(), enabled: !!(list && list.includes(COMPANION)), gnome: !!list }));
  }));
  ipcMain.handle('companion-enable', (e) => new Promise((resolve) => {
    if (!fromControl(e)) return resolve({ ok: false, error: 'not allowed' });
    gsettingsList((list) => {
      if (!list) return resolve({ ok: false, error: 'GNOME settings are not available' });
      if (list.includes(COMPANION)) return resolve({ ok: true, already: true });
      const next = `[${[...list, COMPANION].map((x) => `'${x.replace(/'/g, '')}'`).join(', ')}]`;
      execFile('gsettings', ['set', 'org.gnome.shell', 'enabled-extensions', next], { timeout: 3000 }, (err) => resolve(err ? { ok: false, error: err.message } : { ok: true }));
    });
  }));

  // Codenotch's own preferences window (the GNOME extension's), when installed.
  ipcMain.handle('codenotch-prefs', (e) => {
    if (!fromControl(e)) return false;
    execFile('gnome-extensions', ['prefs', 'codenotch@ubuntu.local'], () => {});
    return true;
  });
  // Setup and sign-in for Spotify, Slack and YouTube, from the control window only.
  const knownService = (n) => Object.prototype.hasOwnProperty.call(SERVICE_MAKERS, String(n));
  ipcMain.handle('service-config', (e, name) => (fromControl(e) && knownService(name) ? service(String(name)).publicConfig() : null));
  ipcMain.handle('service-state', (e, name) => (fromControl(e) && knownService(name) ? service(String(name)).snapshot() : null));
  ipcMain.handle('service-setup', async (e, name, cfg) => {
    if (!fromControl(e) || !knownService(name)) return { ok: false, error: 'not allowed' };
    try { return { ok: true, value: await service(String(name)).setConfig(cfg || {}) }; } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('service-act', async (e, name, action, params) => {
    if (!fromControl(e) || !knownService(name)) return { ok: false, error: 'not allowed' };
    try {
      const s = service(String(name));
      const value = await s.act(String(action || ''), params || {});
      if (/\.login$/.test(String(action))) s.start();
      return { ok: true, value };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('discord-config', (e) => (fromControl(e) ? discordProvider().publicConfig() : null));
  ipcMain.handle('discord-setup', (e, cfg) => {
    if (!fromControl(e)) return { ok: false, error: 'only the Xenon-Edge window can change Discord settings' };
    try {
      const value = discordProvider().setConfig(cfg || {});
      if (value.clientId) discordProvider().start();
      return { ok: true, value };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  // The control window drives setup (Connect, Disconnect) without being a plugin.
  ipcMain.handle('discord-act', async (e, action, params) => {
    if (!fromControl(e)) return { ok: false, error: 'not allowed' };
    try {
      const d = discordProvider();
      if (action === 'discord.logout') return { ok: true, value: d.logout() };
      d.start();
      return { ok: true, value: await d.act(String(action || ''), params || {}) };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  // Touch on a plugin tile (a sandboxed frame) is replayed as real input in the
  // dashboard window; only that window may ask, and only for itself. Through
  // the DevTools protocol on the window's own debugger channel (sendInputEvent
  // presses made no click in a window that never takes focus).
  //
  // A contact that stays put is a mouse press and release: a tap clicks, and
  // holding still presses and holds, in every plugin. Once the finger travels
  // past the slop it becomes a touch drag from where it landed, so Chromium
  // scrolls lists the way a finger does on any touchscreen (Discord channels
  // and messages, logs...) and touch-aware controls follow it. (A touch tap
  // alone does not click in every frame, and a mouse drag never scrolls,
  // hence one of each.)
  const DASH_SLOP_PX = 9;
  const DASH_HOLD_MS = 450;
  let dashContact = null;
  ipcMain.on('dash-pointer', (e, p) => {
    if (!ctx.dashWindow || ctx.dashWindow.isDestroyed() || e.sender !== ctx.dashWindow.webContents || !p) return;
    const x = Math.round(Number(p.x)), y = Math.round(Number(p.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const dbg = ctx.dashWindow.webContents.debugger;
    try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch { return; }
    const mouse = (params, at = { x, y }) => dbg.sendCommand('Input.dispatchMouseEvent', { ...at, ...params }).catch(() => {});
    const touch = (type, at) => dbg.sendCommand('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ ...at, id: 1, radiusX: 6, radiusY: 6, force: 1 }] : [] }).catch(() => {});
    const c = dashContact;
    if (p.type === 'down') {
      if (c && c.timer) clearTimeout(c.timer);
      const at = { x, y };
      const next = { start: at, mode: 'wait', timer: null };
      // Holding still: press now, so long presses and press-and-drag controls work.
      next.timer = setTimeout(() => {
        if (dashContact !== next || next.mode !== 'wait') return;
        next.mode = 'mouse';
        mouse({ type: 'mouseMoved', button: 'none', buttons: 0 }, at);
        mouse({ type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1 }, at);
      }, DASH_HOLD_MS);
      dashContact = next;
      return;
    }
    if (!c) return;
    if (p.type === 'move') {
      if (c.mode === 'wait' && Math.hypot(x - c.start.x, y - c.start.y) > DASH_SLOP_PX) {
        clearTimeout(c.timer);
        c.mode = 'touch';
        touch('touchStart', c.start);
      }
      if (c.mode === 'touch') touch('touchMove', { x, y });
      else if (c.mode === 'mouse') mouse({ type: 'mouseMoved', button: 'left', buttons: 1 });
      return;
    }
    if (p.type === 'up' || p.type === 'cancel') {
      clearTimeout(c.timer);
      dashContact = null;
      if (c.mode === 'touch') touch(p.type === 'up' ? 'touchEnd' : 'touchCancel');
      else if (c.mode === 'mouse') mouse({ type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1 });
      else if (p.type === 'up') {
        // A tap: press and release where the finger landed.
        mouse({ type: 'mouseMoved', button: 'none', buttons: 0 }, c.start);
        mouse({ type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1 }, c.start);
        mouse({ type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1 }, c.start);
      }
    }
  });
  ipcMain.handle('plugin-rpc', async (e, id, tile, op, args) => {
    try {
      const value = await pluginRegistry().rpc(String(id || ''), String(tile || ''), String(op || ''), args || {});
      // A write is announced to every window, so the same tile in the editor's
      // preview and on the panel stay in step.
      if (op === 'storage' && args && ['set', 'del', 'replace'].includes(args.op)) {
        const rec = pluginRegistry().list().find((x) => x.id === String(id));
        const shared = rec && rec.storageScope === 'plugin';
        ctx.notify('plugin-storage', { id: String(id), tile: shared ? '*' : String(tile), key: args.op === 'replace' ? null : String(args.key), from: e.sender.id });
      }
      return { ok: true, value };
    } catch (err) { return { ok: false, error: err.message }; }
  });


  return { discordProvider, startDiscordIfConfigured, service, pluginRegistry, noWebRtcLeaks, fromControl, COMPANION, companionInstalled, gsettingsList };
};
