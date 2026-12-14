// EdgeLine UI: Electron main process.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// This process renders and relays. It never touches the panel: DDC, xinput,
// XI2 and hidraw all live in edgeline-agent, and everything here goes through
// the socket. Two windows (this one and the dashboard on the panel) therefore
// cannot fight over one i2c bus.
'use strict';

const { app, BrowserWindow, Menu, Tray, ipcMain, screen, shell, nativeTheme,
        Notification, dialog, protocol, safeStorage, session, net: electronNet } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const lifecycle = require('./app-lifecycle');

const AGENT_NAME = 'edgeline-agent';

// Plugin files are served from their own scheme, so each plugin's pages have
// an origin of their own and the CSP can name exactly what they may load.
protocol.registerSchemesAsPrivileged([{
  scheme: 'edgeline-plugin',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);
const APP_ICON = path.join(__dirname, 'assets', 'icons', '256x256.png');
const SOCKET = path.join(
  process.env.XDG_RUNTIME_DIR || `/run/user/${os.userInfo().uid}`,
  'edgeline.sock'
);
const RPC_TIMEOUT_MS = 8000;
const RECONNECT_MS = 1500;
const MAX_AUTO_RESTARTS = 3;

let mainWindow = null;
let tray = null;
let quitting = false;
let trayHintShown = false;
// Whether the desktop shows tray icons at all (a status notifier host on the
// session bus): null until asked. Electron's Tray object exists either way.
let trayHost = null;
// Launched a second time while the first was still starting: come up visible.
let showOnReady = false;
const trayVisible = () => lifecycle.hasTray(tray, trayHost);
async function refreshTrayHost() {
  const host = await lifecycle.trayHostPresent(execFile);
  if (host !== trayHost) {
    trayHost = host;
    notify('agent-event', { event: 'tray-host', data: { created: !!tray, host, visible: trayVisible() } });
  }
  return host;
}

// A small mirror of agent state, kept only so the tray menu can show what is
// currently true without a round trip every time it is opened.
const agentState = { touchMode: null, profiles: [], activeProfile: '', blanked: false, pages: [], activePage: '' };
let sock = null;
let buffer = '';
let nextId = 1;
const pending = new Map();
let connected = false;
let autoRestarts = 0;
let reconnectTimer = null;

// ---------------------------------------------------------------- agent bin

// Ordered by specificity: a packaged copy first, then a system install, then a
// developer's build tree. Anything not executable is skipped rather than
// spawned and failed.
function agentCandidates() {
  return [
    path.join(process.resourcesPath || '', 'agent', AGENT_NAME),
    `/usr/bin/${AGENT_NAME}`,
    `/usr/local/bin/${AGENT_NAME}`,
    path.join(os.homedir(), '.local', 'bin', AGENT_NAME),
    path.join(__dirname, '..', 'agent', 'build', AGENT_NAME),
  ].filter((p) => {
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

let agentChild = null;

function startAgent() {
  // One agent at a time. A spawn that is still starting has not created the
  // socket yet, so every reconnect attempt in that window would otherwise
  // start another one.
  if (agentChild && agentChild.exitCode === null && agentChild.signalCode === null) return true;
  const bin = agentCandidates()[0];
  if (!bin) return false;
  try {
    // detached:false so the agent dies with the UI when run from a checkout;
    // a packaged install uses the systemd user unit instead.
    const child = spawn(bin, [], { stdio: 'ignore', env: require('./launcher').childEnv() });
    child.unref();
    agentChild = child;
    child.on('exit', () => { if (agentChild === child) agentChild = null; });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- transport

function notify(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload);
  }
}

function failAllPending(reason) {
  for (const [, p] of pending) p.reject(new Error(reason));
  pending.clear();
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_MS);
}

function connect() {
  if (sock) return;
  sock = net.createConnection(SOCKET);
  sock.setEncoding('utf8');

  sock.on('connect', async () => {
    connected = true;
    autoRestarts = 0;
    buffer = '';
    if (!(await agentVersionAccepted())) return;   // being replaced; reconnect follows
    notify('agent-status', { connected: true, socket: SOCKET });
    rpc('display.edge', {}).then((e) => { if (e && typeof e.found === 'boolean') edgeIdentity = e; }).catch(() => {});
    primeTrayState();
    pushSystemWatch();
    // A restarted agent starts in Desktop mode; the panel may be showing the
    // dashboard already.
    if (dashWindow && !dashWindow.isDestroyed()) setDisplayMode('theme');
  });

  sock.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      if (!line.trim()) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue; // a malformed line must not kill the connection
      }
      if (msg.event) {
        notify('agent-event', msg);
        noteAgentEvent(msg);
        continue;
      }
      const p = pending.get(msg.id);
      if (!p) continue;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg.result ?? {});
    }
  });

  // A refused connection emits 'error' and then 'close' for the same socket, so
  // without this guard drop ran twice per failure. It spawned two agents a
  // second apart; the second took the socket over from the first, which was
  // left orphaned and still polling the panel over DDC.
  let dropped = false;
  const drop = () => {
    if (dropped) return;
    dropped = true;
    const wasConnected = connected;
    connected = false;
    if (sock) sock.destroy();
    sock = null;
    failAllPending('agent disconnected');
    notify('agent-status', { connected: false, socket: SOCKET });
    refreshTray();
    // Only try to start the agent when it was never up, and only a few times,
    // so a crash loop is not amplified into a spawn loop.
    if (!wasConnected && autoRestarts < MAX_AUTO_RESTARTS) {
      autoRestarts += 1;
      startAgent();
    }
    scheduleReconnect();
  };

  sock.on('error', drop);
  sock.on('close', drop);
}

// ------------------------------------------------------- agent version check

// The agent outlives the interface on purpose: closing the window must not
// drop the panel. The cost is that an upgrade leaves the old agent running,
// and the new interface connected to it without a second thought. A 0.4.2
// agent under a 0.6.1 interface showed "no GPU telemetry" on a machine whose
// GPU the 0.6.1 command line found fine, because the agent predated the GPU
// list entirely. So on connect the agent's version is compared with ours; a
// different one is asked to quit, or sent SIGTERM if it is too old to know
// agent.quit, and an agent of our own version is started in its place.
//
// Done once per run. A second mismatch is accepted, so a developer whose tree
// build is older than package.json is not caught in a replace loop.
let agentReplaced = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The agent holding our socket. Since 0.5.1 the lock file beside the socket
// names its pid. Older agents are found by process name, restricted to ones
// whose runtime dir is ours, so an agent on some other socket is left alone.
function agentPidsOnThisSocket() {
  const pids = new Set();
  try {
    const first = fs.readFileSync(`${SOCKET}.lock`, 'utf8').split('\n')[0].trim();
    if (/^\d+$/.test(first)) pids.add(Number(first));
  } catch { /* no lock file: an agent from before 0.5.1 */ }
  if (pids.size === 0) {
    const runtimeDir = path.dirname(SOCKET);
    let entries = [];
    try { entries = fs.readdirSync('/proc'); } catch { /* not Linux, nothing to scan */ }
    for (const d of entries) {
      if (!/^\d+$/.test(d)) continue;
      try {
        if (fs.readFileSync(`/proc/${d}/comm`, 'utf8').trim() !== AGENT_NAME) continue;
        const env = fs.readFileSync(`/proc/${d}/environ`, 'utf8').split('\0');
        const rt = (env.find((e) => e.startsWith('XDG_RUNTIME_DIR=')) || '').slice(16);
        if ((rt || `/run/user/${os.userInfo().uid}`) === runtimeDir) pids.add(Number(d));
      } catch { /* not ours to read */ }
    }
  }
  if (agentChild && agentChild.pid) pids.delete(agentChild.pid);
  return [...pids];
}

async function agentVersionAccepted() {
  let theirs = null;
  try { theirs = (await rpc('system.info')).version || null; } catch { /* very old, or dying */ }
  const ours = app.getVersion();
  if (theirs === ours || agentReplaced) {
    if (theirs !== ours) console.log(`[agent] version ${theirs} differs from ${ours}; already replaced once, keeping it`);
    return true;
  }
  agentReplaced = true;
  console.log(`[agent] running agent is ${theirs || 'unknown'}, this interface is ${ours}; replacing it`);

  try { await rpc('agent.quit'); } catch { /* agents before 0.6.2 have no such method */ }
  for (const pid of agentPidsOnThisSocket()) {
    try { process.kill(pid, 'SIGTERM'); } catch { /* already gone, or not ours */ }
  }
  for (let i = 0; i < 40 && fs.existsSync(SOCKET); i += 1) await sleep(100);
  try { fs.unlinkSync(SOCKET); } catch { /* the agent removed it itself */ }

  // Drop the connection as if the agent had died with nothing ever up, so the
  // ordinary path starts our own agent and reconnects to it.
  connected = false;
  if (sock) sock.destroy();
  return false;
}

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    if (!sock || !connected) {
      reject(new Error('agent not connected'));
      return;
    }
    const id = nextId++;
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout calling ${method}`));
      }
    }, RPC_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    sock.write(JSON.stringify({ id, method, params: params || {} }) + '\n');
  });
}

// Development switches used by shot.sh to capture a specific page and theme on
// a private display. They only preselect UI state; nothing here is privileged.
function devSwitch(name) {
  const pref = `--edgeline-${name}=`;
  const arg = process.argv.find((a) => a.startsWith(pref));
  return arg ? arg.slice(pref.length) : null;
}

// ---------------------------------------------------------------- windows

// The Edge is found by its resolution, never by a remembered connector name:
// the connector index changes across reboots and recables on this hardware.
//
// Matching the exact pixel size breaks under XWayland: X11 has no concept of
// per-output scale, so when any other monitor in the session uses fractional
// scaling, XWayland picks one global factor and reports every output's
// geometry pre-multiplied by it (e.g. a 145% primary turns the Edge's real
// 2560x720 into 3712x1044 at the X11 level). Electron then converts that back
// to its own logical/DIP size using its own detected scale factor, which
// rounds slightly differently and can land a bit either side of 2560x720
// (observed: 2555x719 at 145%). So match on the 32:9 aspect ratio, which
// survives uniform scaling exactly, with a loose size floor just to reject
// unrelated small windows rather than requiring the exact native pixels.
//
// The aspect ratio alone also takes a 49 inch 32:9 super-ultrawide for the
// Edge, so the matching itself, with the guards against that, lives in
// edge-display.js, where a table of display layouts tests it.
const { findEdgeDisplay } = require('./edge-display');
const { choosePanel, describeDisplays, AREAS } = require('./panel-screen');
const { detectDistro } = require('./distro');
// The agent's display.edge answer (Mutter's vendor/product/position), kept
// current from its event; the matcher trusts it before any resolution rule.
let edgeIdentity = null;
function edgeDisplay() {
  const primary = screen.getPrimaryDisplay();
  return findEdgeDisplay(screen.getAllDisplays(), primary ? primary.id : null, edgeIdentity);
}

// Where the dashboard goes: the Edge, a monitor the user chose (whole, or a
// 32:9 strip at its top or bottom), or a normal window. See panel-screen.js.
function currentPanel() {
  const primary = screen.getPrimaryDisplay();
  return choosePanel(screen.getAllDisplays(), primary ? primary.id : null, readPanelPrefs().screen || {}, edgeIdentity);
}
function panelSummary() {
  const c = currentPanel();
  if (!c) return null;
  return { label: c.isEdge ? 'XENEON EDGE' : (c.display.label || displayNameCache.get(c.display.id) || 'Screen'), isEdge: c.isEdge, how: c.how || '', area: c.area, chosen: c.chosen,
    width: c.rect.width, height: c.rect.height };
}

// The control window opens where it was left; the first time, at about 80 %
// of the main screen's work area (at least 1360 x 860, at most 1920 x 1200).
const WINDOW_STATE = () => path.join(app.getPath('userData'), 'window-state.json');
function savedWindowBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(WINDOW_STATE(), 'utf8'));
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
    // Only if it is still on a screen that exists.
    const on = screen.getAllDisplays().some((d) => b.x < d.workArea.x + d.workArea.width - 80 && b.x + b.width > d.workArea.x + 80
      && b.y >= d.workArea.y - 40 && b.y < d.workArea.y + d.workArea.height - 80);
    return on ? b : null;
  } catch { return null; }
}
function defaultWindowBounds() {
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.round(Math.min(wa.width, Math.max(1360, Math.min(1920, wa.width * 0.8))));
  const height = Math.round(Math.min(wa.height, Math.max(860, Math.min(1200, wa.height * 0.82))));
  return { width, height, x: wa.x + Math.round((wa.width - width) / 2), y: wa.y + Math.round((wa.height - height) / 2) };
}
function keepWindowState(win) {
  let t = null;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized()) return;
      const b = win.getNormalBounds();
      try { fs.writeFileSync(WINDOW_STATE(), JSON.stringify({ ...b, maximized: win.isMaximized() })); } catch { /* not worth failing for */ }
    }, 400);
  };
  win.on('resize', save);
  win.on('move', save);
  win.on('maximize', save);
  win.on('unmaximize', save);
}

function createMainWindow() {
  // shot.sh can ask for a taller window so a whole page fits in one capture.
  const devH = parseInt(devSwitch('height') || '', 10);
  const saved = Number.isFinite(devH) && devH > 0 ? null : savedWindowBounds();
  const start = saved || defaultWindowBounds();
  mainWindow = new BrowserWindow({
    icon: APP_ICON,
    x: start.x, y: start.y,
    width: start.width,
    height: Number.isFinite(devH) && devH > 0 ? devH : start.height,
    minWidth: 940,
    minHeight: 620,
    frame: false,               // the design draws its own titlebar
    backgroundColor: '#1e1e1e', // ubuntu-dark --bg, so there is no white flash
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.removeMenu();
  // Renderer errors are otherwise invisible when the app runs under systemd.
  mainWindow.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) console.error(`[renderer] ${source}:${line} ${message}`);
  });
  noWebRtcLeaks(mainWindow);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Developing: a reload of the control window reloads the pet window too, so
  // both run the same pet files (new characters, duos, outfits).
  if (!app.isPackaged) {
    let first = true;
    mainWindow.webContents.on('did-finish-load', () => {
      if (first) { first = false; return; }
      if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.reload();
    });
  }
  const prefs = appPrefs();
  const startHidden = !showOnReady && (process.argv.includes('--hidden') || prefs.startHidden);
  mainWindow.webContents.on('did-finish-load', () => applyAppPrefs());
  if (saved && saved.maximized) mainWindow.maximize();
  keepWindowState(mainWindow);
  mainWindow.once('ready-to-show', () => {
    // Started by the login entry (or asked to in Settings): come up in the
    // tray rather than throwing a window at someone who just logged in.
    if (!startHidden) mainWindow.show();
    // No tray to come back from (none made, or a desktop that shows none):
    // show it after all.
    else setTimeout(async () => {
      await refreshTrayHost();
      if (!trayVisible() && mainWindow && !mainWindow.isVisible()) mainWindow.show();
    }, 2500);
    refreshTray();
    if (startsInDashboard(prefs)) setTimeout(() => { if (!dashWindow) openDashboardWindow(); }, 2500);
  });
  mainWindow.on('show', refreshTray);
  mainWindow.on('hide', refreshTray);

  mainWindow.on('close', (e) => {
    // With a tray present, closing hides. Quitting outright would stop the
    // dashboard on the panel too, which is rarely what closing a window means.
    if (quitting || !tray) return;
    if (appPrefs().closeAction === 'quit') { quitting = true; app.quit(); return; }
    e.preventDefault();
    mainWindow.hide();
    refreshTray();
    if (!trayHintShown) {
      trayHintShown = true;
      // Say where it went truthfully: "in the top bar" only when the desktop
      // really shows the icon there.
      refreshTrayHost().then(() => {
        if (!Notification.isSupported()) return;
        new Notification({ ...lifecycle.closeHint(trayVisible()), icon: APP_ICON }).show();
      });
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

let dashWindow = null;

// ---- Alt+` : a press switches desktop / dashboard; held (or pressed twice)
// it shows the page menu of the running profile on the panel.
const { createPressTracker } = require('./shortcut-press');
let pageMenuOpen = false;
function showPageMenu() {
  if (!dashWindow) return;
  pageMenuOpen = true;
  const send = () => { if (dashWindow) dashWindow.webContents.send('page-menu', { show: true }); };
  if (dashWindow.webContents.isLoading()) dashWindow.webContents.once('did-finish-load', () => setTimeout(send, 400));
  else send();
}
function hidePageMenu() {
  pageMenuOpen = false;
  if (dashWindow) dashWindow.webContents.send('page-menu', { show: false });
}
const altGrave = createPressTracker({
  isOpen: () => !!dashWindow,
  open: () => openDashboardWindow(),
  close: () => { pageMenuOpen = false; closeDashboardWindow(); },
  showMenu: showPageMenu,
  hideMenu: hidePageMenu,
  isMenuOpen: () => pageMenuOpen && !!dashWindow,
});
// The keyboard's repeat delay decides how long a press may wait for a repeat.
execFile('gsettings', ['get', 'org.gnome.desktop.peripherals.keyboard', 'delay'], { timeout: 3000 }, (err, out) => {
  const m = !err && /(\d+)\s*$/.exec(String(out).trim());
  if (m) altGrave.setRepeatDelay(Number(m[1]));
});
let calWindow = null;
let rippleWindow = null;

// Both of these live on the panel itself, so they are placed by finding a
// display of exactly 2560x720. The connector name is never used: it changes
// between reboots on this hardware.
// Bounds for the panel window, one pixel larger than the monitor.
//
// Electron trims a pixel off each axis of a window whose bounds exactly equal
// its monitor, before and after the window is shown alike: asked for 2560x720
// on the Edge it gave 2559x719, leaving a strip of desktop along the right and
// bottom edges. It is not the window manager (resizing the mapped window to
// 2560x720 from outside sticks, and mutter refuses fullscreen for it anyway).
// Asking for one pixel more avoids the trim; measured 2561x721.
//
// The extra pixel must land where no other monitor is, or it would draw a dark
// line along the edge of a neighbouring screen. So it goes past the right edge
// only if nothing is there, else past the left, and the same for bottom and
// top. A panel boxed in on both sides of an axis keeps the trimmed pixel on
// that axis, which is the lesser problem.
function panelBounds(edge) {
  const e = edge.bounds;
  const others = screen.getAllDisplays().filter((d) => d.id !== edge.id).map((d) => d.bounds);
  const clear = (r) => !others.some((o) => r.x < o.x + o.width && o.x < r.x + r.width
                                        && r.y < o.y + o.height && o.y < r.y + r.height);
  const b = { ...e };
  if (clear({ x: e.x + e.width, y: e.y, width: 1, height: e.height })) b.width += 1;
  else if (clear({ x: e.x - 1, y: e.y, width: 1, height: e.height })) { b.x -= 1; b.width += 1; }
  if (clear({ x: e.x, y: e.y + e.height, width: e.width, height: 1 })) b.height += 1;
  else if (clear({ x: e.x, y: e.y - 1, width: e.width, height: 1 })) { b.y -= 1; b.height += 1; }
  return b;
}

function applyHyprlandRules(edge) {
  if (!process.env.HYPRLAND_INSTANCE_SIGNATURE) return;
  let monitorName = '';
  if (edge && edge.label) {
    const m = /\(([^)]+)\)$/.exec(edge.label.trim());
    if (m) monitorName = m[1];
  }
  const monArg = monitorName ? `, monitor = "${monitorName}"` : '';
  const lua = `if o and o.window then o.window({ title = "Xenon-Edge dashboard" }, { float = true${monArg}, move = "0 0", size = "2560 720", pin = true }) elseif hl and hl.window_rule then hl.window_rule({ match = { title = "^(Xenon-Edge dashboard)$" }, float = true${monArg}, move = "0 0", size = "2560 720", pin = true }) end`;
  execFile('hyprctl', ['eval', lua], (err) => {
    if (err) {
      execFile('hyprctl', ['keyword', 'windowrulev2', 'float,title:^(Xenon-Edge dashboard)$'], () => {});
      if (monitorName) execFile('hyprctl', ['keyword', 'windowrulev2', `monitor ${monitorName},title:^(Xenon-Edge dashboard)$`], () => {});
      execFile('hyprctl', ['keyword', 'windowrulev2', 'move 0 0,title:^(Xenon-Edge dashboard)$'], () => {});
      execFile('hyprctl', ['keyword', 'windowrulev2', 'size 2560 720,title:^(Xenon-Edge dashboard)$'], () => {});
      execFile('hyprctl', ['keyword', 'windowrulev2', 'pin,title:^(Xenon-Edge dashboard)$'], () => {});
    }
  });
}

// The panel's screen moved, turned (Settings › Displays › Orientation) or
// changed size: the panel window follows, so a turned Edge gets a tall window
// and the dashboard lays its pages out for portrait.
function refitDashboard() {
  if (!dashWindow || dashWindow.isDestroyed()) return;
  const choice = currentPanel();
  if (!choice || choice.area === 'window') return;
  const want = choice.area === 'full' ? panelBounds(choice.display) : choice.rect;
  const cur = dashWindow.getBounds();
  if (cur.x === want.x && cur.y === want.y && cur.width === want.width && cur.height === want.height) return;
  dashWindow.setBounds(want);
  // Mutter can apply a move and a resize in two steps; set it once more after.
  setTimeout(() => { if (dashWindow && !dashWindow.isDestroyed()) dashWindow.setBounds(want); syncPetWindow(); }, 400);
}

function openDashboardWindow() {
  const choice = currentPanel();
  if (!choice) return { ok: false, error: 'no screen to show the dashboard on' };
  const edge = choice.display;
  const asWindow = choice.area === 'window';
  const screenPrefs = readPanelPrefs().screen || {};
  if (dashWindow && !dashWindow.isDestroyed()) {
    dashWindow.show();
    notify('dashboard-status', { open: true });
    refreshTray();
    return { ok: true };
  }

  if (!asWindow) applyHyprlandRules(edge);
  const rect = choice.rect;

  dashWindow = new BrowserWindow({
    title: 'Xenon-Edge dashboard',
    icon: APP_ICON,
    x: rect.x, y: rect.y,
    width: rect.width, height: rect.height,
    // Resizable on purpose. resizable:false publishes a minimum and maximum
    // size of exactly 2560x720, and with both pinned mutter will neither
    // fullscreen the window nor place it at the monitor's full size: it came
    // up 2559x719. With no frame and no focus nobody can drag it anyway.
    // As a normal window (setups without an Edge) it has a frame, a taskbar
    // entry and focus like any app; on a panel it is a borderless overlay.
    frame: asWindow, alwaysOnTop: asWindow ? !!screenPrefs.onTop : true, skipTaskbar: !asWindow, resizable: true,
    minWidth: asWindow ? 480 : undefined, minHeight: asWindow ? 135 : undefined,
    show: false,   // shown once ready, then sized exactly; see below
    // A readout, not an input surface. Focusable it would sit on top of the
    // panel and swallow keyboard focus, and since it does nothing with keys
    // that looks exactly like the keyboard having stopped working.
    focusable: asWindow,
    backgroundColor: '#07080A',   // the panel's own ground, so there is no white flash
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  dashWindow.removeMenu();
  if (!asWindow) dashWindow.setAlwaysOnTop(true, 'screen-saver');
  if (asWindow) {
    // Remember where the user put it.
    let saveTimer = null;
    const remember = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!dashWindow || dashWindow.isDestroyed()) return;
        const next = readPanelPrefs();
        next.screen = { ...(next.screen || {}), windowBounds: dashWindow.getNormalBounds() };
        writePanelPrefs(next);
      }, 400);
    };
    dashWindow.on('moved', remember);
    dashWindow.on('resized', remember);
  }

  let shown = false;
  const showWindow = () => {
    if (shown || !dashWindow || dashWindow.isDestroyed()) return;
    shown = true;
    dashWindow.show();
    setTimeout(() => {
      if (!dashWindow || dashWindow.isDestroyed()) return;
      dashWindow.setBounds(choice.area === 'full' ? panelBounds(edge) : rect);
      const b = dashWindow.getBounds();
      console.log(`[panel] bounds ${b.width}x${b.height}+${b.x}+${b.y}`);
    }, 250);
  };

  dashWindow.once('ready-to-show', showWindow);
  dashWindow.webContents.once('did-finish-load', () => setTimeout(showWindow, 50));
  setTimeout(showWindow, 600);

  noWebRtcLeaks(dashWindow);
  dashWindow.loadFile(path.join(__dirname, 'renderer', 'dashboard.html'));
  dashWindow.on('closed', () => {
    dashWindow = null;
    audioLevels.stop();
    setTimeout(syncPetWindow, 100);
    setDisplayMode('desktop');
    notify('dashboard-status', { open: false });
    refreshTray();
  });
  // The pet stays above the dashboard (or appears/leaves with it).
  dashWindow.once('show', () => setTimeout(() => { syncPetWindow(); notifyPetRect(); }, 400));
  // Theme mode: the agent takes the digitizer from the compositor and
  // delivers contacts to the dashboard instead (M1). Only when the dashboard
  // fills the Edge; on any other screen the desktop keeps its input.
  if (choice.isEdge && choice.area === 'full') setDisplayMode('theme');
  notify('dashboard-status', { open: true });
  rememberDashboard(true);
  refreshTray();
  return { ok: true };
}

// The agent owns touch while the panel shows the dashboard (Theme mode) and
// hands it back to the desktop otherwise. This connection is the stage's, so
// if the UI quits or crashes the agent returns to Desktop on its own.
function setDisplayMode(mode) {
  rpc('mode.set', { mode }).catch(() => { /* agent not up: nothing to own */ });
}

// For the "as I left it" start policy. Quitting closes the dashboard too,
// which is not the user leaving dashboard mode, so it is not recorded.
function rememberDashboard(open) {
  if (quitting) return;
  if (appPrefs().lastDashboard !== open) setAppPrefs({ lastDashboard: open });
}

function closeDashboardWindow() {
  rememberDashboard(false);
  if (dashWindow && !dashWindow.isDestroyed()) dashWindow.close();
  if (dashWindow) setDisplayMode('desktop');
  dashWindow = null;
  notify('dashboard-status', { open: false });
  refreshTray();
}

function openCalibrationWindow() {
  const edge = edgeDisplay();
  if (!edge) return { ok: false, error: 'the Edge is not attached to this session' };
  if (calWindow) { calWindow.focus(); return { ok: true }; }

  calWindow = new BrowserWindow({
    icon: APP_ICON,
    x: edge.bounds.x, y: edge.bounds.y,
    width: edge.bounds.width, height: edge.bounds.height,
    frame: false, fullscreen: false, alwaysOnTop: true, skipTaskbar: true,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  calWindow.removeMenu();
  calWindow.setAlwaysOnTop(true, 'screen-saver');
  calWindow.loadFile(path.join(__dirname, 'renderer', 'calibrate.html'));
  calWindow.on('closed', () => { calWindow = null; });
  return { ok: true, bounds: edge.bounds, scale: edge.scaleFactor };
}

function openRippleWindow() {
  const edge = edgeDisplay();
  if (!edge) return { ok: false, error: 'the Edge is not attached to this session' };
  if (rippleWindow) return { ok: true };

  rippleWindow = new BrowserWindow({
    icon: APP_ICON,
    x: edge.bounds.x, y: edge.bounds.y,
    width: edge.bounds.width, height: edge.bounds.height,
    frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true,
    focusable: false, hasShadow: false, resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  rippleWindow.removeMenu();
  rippleWindow.setAlwaysOnTop(true, 'screen-saver');
  // Click-through: the overlay is feedback, not a target. Without this it
  // would swallow every click on the panel underneath it.
  rippleWindow.setIgnoreMouseEvents(true, { forward: true });
  rippleWindow.loadFile(path.join(__dirname, 'renderer', 'ripple.html'));
  rippleWindow.on('closed', () => { rippleWindow = null; });
  return { ok: true };
}

// ---------------------------------------------------------------- pet
// A transparent window over the Edge (or the main screen) with the pet in it.
// Its input shape is only the pet's own box, so everything else on that
// screen stays clickable. Config in pet.json, mood and counters in
// pet-state.json; the Pet page edits the first and shows the second.
let petWindow = null;
let petStatus = null;
let petShapeRects = [];
// The pet lives on the dashboard only: it comes with it and leaves when the
// panel goes back to Desktop mode. Never on the main desktop.
const PET_DEFAULTS = { enabled: true };
function petFile(name) { return path.join(app.getPath('userData'), name); }
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, value) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1)); fs.renameSync(`${file}.tmp`, file); }
  catch (e) { console.log(`[pet] could not save ${path.basename(file)}: ${e.message}`); }
}
function petConfig() { return { ...PET_DEFAULTS, ...readJson(petFile('pet.json'), {}) }; }

// ------------------------------------------------------------ app settings
// Interface-wide settings from the Settings page (app-prefs.json). The main
// process applies the window ones; the control window and the dashboard get
// the whole object and apply their own parts.
const { APP_PREFS_DEFAULTS, mergeAppPrefs, readAppPrefs, resetPatch, startsInDashboard } = require('./app-prefs');
function appPrefs() { return readAppPrefs(readJson(petFile('app-prefs.json'), {})); }
function setAppPrefs(patch) {
  const next = mergeAppPrefs(appPrefs(), patch);
  writeJson(petFile('app-prefs.json'), next);
  if (patch && ['pageRulesOn', 'pageRules', 'pageRulesPauseUntil'].some(k => k in patch)) {
    pageRules.reset();
    if (next.pageRulesOn) refreshFocus();
  }
  applyAppPrefs(next);
  notify('app-prefs', next);
  return next;
}
function applyAppPrefs(p = appPrefs()) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.setZoomFactor((p.zoom || 100) / 100);
}
function dashboardShown() { return !!(dashWindow && !dashWindow.isDestroyed() && dashWindow.isVisible()); }
// The dashboard's own screen (the Edge, or the monitor chosen for the panel).
function petDisplay() { return dashboardShown() ? screen.getDisplayMatching(dashWindow.getBounds()) : null; }
function petWanted(cfg = petConfig()) { return !!cfg.enabled && dashboardShown(); }
const PET_BOUNDS_SLACK = 2;
function syncPetWindow() {
  const cfg = petConfig();
  const disp = petDisplay();
  if (!petWanted(cfg) || !disp) { closePetWindow(); return; }
  if (petWindow && !petWindow.isDestroyed()) {
    const b = petWindow.getBounds();
    const d = disp.bounds;
    // Some window managers hand back a pixel less than was asked (1919x1079
    // on a 1920x1080 screen): that is the same place, not a reason to build
    // the window again on every check.
    const off = Math.max(Math.abs(b.x - d.x), Math.abs(b.y - d.y), Math.abs(b.width - d.width), Math.abs(b.height - d.height));
    if (off > PET_BOUNDS_SLACK) { closePetWindow(); }
    else { keepPetOnTop(); return; }
  }
  const win = petWindow = new BrowserWindow({
    title: 'Xenon-Edge pet', icon: APP_ICON,
    x: disp.bounds.x, y: disp.bounds.y, width: disp.bounds.width, height: disp.bounds.height,
    frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false,
    hasShadow: false, resizable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  petWindow.removeMenu();
  petWindow.setAlwaysOnTop(true, 'screen-saver');
  // Nothing takes input until the engine reports where the pet is.
  petWindow.setShape([{ x: 0, y: 0, width: 1, height: 1 }]);
  petWindow.once('ready-to-show', () => { if (petWindow === win) { win.showInactive(); win.setBounds(disp.bounds); keepPetOnTop(); } });
  noWebRtcLeaks(petWindow);
  petWindow.loadFile(path.join(__dirname, 'renderer', 'pet.html'));
  // "closed" arrives after the call that closed it has returned. When the
  // window was closed to be built again, petWindow already names the new
  // one by then: forgetting it here left that window on screen, unknown to
  // this file, and the next check built another on top of it.
  win.on('closed', () => { if (petWindow !== win) return; petWindow = null; petShapeRects = []; notifyPetRect(); });
  if (!petCursorTimer) petCursorTimer = setInterval(petCursorPoll, 80);
}
// Above the dashboard (set again once shown: on XWayland the hint given
// before the window is mapped does not always stick).
function keepPetOnTop() {
  if (!petWindow || petWindow.isDestroyed()) return;
  petWindow.setAlwaysOnTop(true, 'screen-saver');
  petWindow.moveTop();
}
function closePetWindow() {
  if (petWindow && !petWindow.isDestroyed()) petWindow.close();
  petWindow = null;
}
// The dashboard needs the pet's box: taps there go to the pet, not the tile.
function notifyPetRect() {
  if (!dashWindow || dashWindow.isDestroyed()) return;
  // The pet's box in the dashboard window's own coordinates (the two windows
  // may differ: a strip, a normal window, another screen altogether).
  if (!petWindow || petWindow.isDestroyed()) { dashWindow.webContents.send('pet-rect', []); return; }
  const pb = petWindow.getBounds(), db = dashWindow.getBounds();
  dashWindow.webContents.send('pet-rect', petShapeRects
    .map((r) => ({ x: r.x + pb.x - db.x, y: r.y + pb.y - db.y, width: r.width, height: r.height }))
    .filter((r) => r.x < db.width && r.y < db.height && r.x + r.width > 0 && r.y + r.height > 0));
}
const fromPet = (e) => !!petWindow && !petWindow.isDestroyed() && e.sender === petWindow.webContents;
ipcMain.handle('pet-boot', (e) => (fromPet(e) ? { config: petConfig(), state: readJson(petFile('pet-state.json'), null) } : null));
ipcMain.on('pet-shape', (e, rects) => {
  if (!fromPet(e) || !Array.isArray(rects)) return;
  const b = petWindow.getBounds();
  petShapeRects = rects.slice(0, 8).map((r) => ({
    x: Math.max(0, Math.round(r[0])), y: Math.max(0, Math.round(r[1])),
    width: Math.max(1, Math.min(b.width, Math.round(r[2]))), height: Math.max(1, Math.min(b.height, Math.round(r[3]))),
  }));
  petWindow.setShape(petShapeRects.length ? petShapeRects : [{ x: 0, y: 0, width: 1, height: 1 }]);
  notifyPetRect();
});
ipcMain.on('pet-status', (e, st) => {
  if (!fromPet(e)) return;
  petStatus = st;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pet-status', st);
});
ipcMain.on('pet-save', (e, st) => { if (fromPet(e) && st && typeof st === 'object') writeJson(petFile('pet-state.json'), { mood: st.mood, stats: st.stats }); });
ipcMain.handle('pet-get', (e) => (fromControl(e) ? { config: petConfig(), status: petStatus, running: !!petWindow, state: readJson(petFile('pet-state.json'), null) } : null));
ipcMain.handle('pet-set', (e, next) => {
  if (!fromControl(e) || !next || typeof next !== 'object') return null;
  const cfg = { ...petConfig(), ...next };
  writeJson(petFile('pet.json'), cfg);
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send('pet-config', cfg);
  syncPetWindow();
  return cfg;
});
// The panel's quick settings: a short, fixed list of what the dashboard may
// change on its own (everything else stays with the control window).
ipcMain.handle('panel-quick', (e, op, arg) => {
  if (!dashWindow || dashWindow.isDestroyed() || e.sender !== dashWindow.webContents) return null;
  switch (String(op)) {
    case 'state': {
      const pet = petConfig();
      const ap = appPrefs();
      return { pet: !!pet.enabled, petName: pet.character || '', hideCursor: !!ap.hideCursor, tapSound: !!ap.tapSound };
    }
    case 'pet': {
      const cfg = { ...petConfig(), enabled: !!arg };
      writeJson(petFile('pet.json'), cfg);
      if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send('pet-config', cfg);
      syncPetWindow();
      notify('pet-config', cfg);
      return { ok: true, pet: cfg.enabled };
    }
    case 'pref': {
      const key = String((arg && arg.key) || '');
      if (!['hideCursor', 'tapSound'].includes(key)) return { ok: false, error: 'not a panel setting' };
      setAppPrefs({ [key]: !!arg.value });
      return { ok: true };
    }
    case 'open-app': {
      showMainWindow();
      const tab = String(arg || '');
      if (tab && /^[a-z]{2,20}$/.test(tab) && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('open-tab', tab);
      return { ok: true };
    }
    default: return { ok: false, error: 'unknown' };
  }
});

// The photo booth: the pet poses, then the panel and the pet window are
// captured; the control window puts them together and sends back the PNG.
ipcMain.handle('pet-photo', async (e) => {
  if (!fromControl(e)) return null;
  if (!petWindow || petWindow.isDestroyed() || !petWindow.isVisible()) return { error: 'The pet is not on the panel right now.' };
  petWindow.webContents.send('pet-command', { name: 'photo', arg: null });
  await new Promise((r) => setTimeout(r, 1300));
  const grab = async (w) => { try { return w && !w.isDestroyed() && w.isVisible() ? (await w.capturePage()).toDataURL() : null; } catch { return null; } };
  return { bg: await grab(dashWindow), fg: await grab(petWindow) };
});
ipcMain.handle('pet-photo-save', async (e, dataUrl) => {
  if (!fromControl(e) || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return null;
  const dir = path.join(app.getPath('pictures'), 'Xenon-Edge');
  await fs.promises.mkdir(dir, { recursive: true });
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  const file = path.join(dir, `pet-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.png`);
  await fs.promises.writeFile(file, Buffer.from(dataUrl.slice(22), 'base64'));
  return { file };
});
ipcMain.handle('pet-photo-show', (e, file) => {
  if (!fromControl(e) || typeof file !== 'string') return false;
  const dir = path.join(app.getPath('pictures'), 'Xenon-Edge');
  if (!path.resolve(file).startsWith(dir + path.sep)) return false;
  shell.showItemInFolder(file);
  return true;
});
ipcMain.handle('pet-command', (e, name, arg) => {
  if (!fromControl(e)) return false;
  if (!petWindow || petWindow.isDestroyed()) return false;
  petWindow.webContents.send('pet-command', { name: String(name), arg: arg == null ? null : arg });
  return true;
});
// The cursor, for the pet's eyes and its following. Under XWayland Electron
// only sees it move over X11 windows (ours, the dashboard, XWayland apps);
// elsewhere it reports the last place it saw, which the pet treats as stale.
let petCursorTimer = null;
let petCursorLast = '';
function petCursorPoll() {
  if (!petWindow || petWindow.isDestroyed()) { clearInterval(petCursorTimer); petCursorTimer = null; return; }
  const c = screen.getCursorScreenPoint();
  const b = petWindow.getBounds();
  const key = `${c.x},${c.y}`;
  if (key === petCursorLast) return;
  petCursorLast = key;
  const inside = c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
  petWindow.webContents.send('pet-pointer', { x: c.x - b.x, y: c.y - b.y, inside });
}

function closeRippleWindow() {
  if (rippleWindow) rippleWindow.close();
  rippleWindow = null;
}

// ---------------------------------------------------------------- tray

function trayIconPath() {
  // 24px reads correctly in the GNOME top bar; larger sizes get downscaled
  // badly by the indicator extension.
  return path.join(__dirname, 'assets', 'icons', '24x24.png');
}

function showMainWindow() {
  if (!mainWindow) { createMainWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function buildTrayMenu() {
  const connected = connected_();
  const items = [
    { label: mainWindow && mainWindow.isVisible() ? 'Hide window' : 'Show window',
      click: () => {
        if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
        else showMainWindow();
      } },
    { type: 'separator' },
  ];

  if (!connected) {
    items.push({ label: 'Agent not running', enabled: false });
  } else {
    items.push({
      label: 'Page',
      enabled: agentState.pages.length > 0,
      submenu: agentState.pages.length
        ? agentState.pages.map((pg) => ({
            label: pg.name,
            type: 'radio',
            checked: agentState.activePage === pg.id,
            click: () => rpc('pages.activate', { id: pg.id }).catch(() => {}),
          }))
        : [{ label: 'No pages', enabled: false }],
    });

    items.push({
      label: 'Profile',
      enabled: agentState.profiles.length > 0,
      submenu: agentState.profiles.length
        ? agentState.profiles.map((name) => ({
            label: name,
            type: 'radio',
            checked: agentState.activeProfile === name,
            click: () => rpc('profiles.apply', { name }).catch(() => {}),
          }))
        : [{ label: 'No profiles saved', enabled: false }],
    });

    items.push({
      label: 'Dashboard on panel',
      type: 'checkbox',
      checked: !!dashWindow,
      enabled: !!currentPanel(),
      click: () => { if (dashWindow) closeDashboardWindow(); else openDashboardWindow(); refreshTray(); },
    });

    items.push({
      label: 'Blank panel',
      type: 'checkbox',
      checked: agentState.blanked,
      // 0x01 is on, 0x05 is the write-only "turn the display off" value.
      click: () => rpc('ddc.set', { code: 0xd6, value: agentState.blanked ? 0x01 : 0x05 })
        .catch(() => {}),
    });
  }

  items.push({ type: 'separator' });
  items.push({ label: 'Quit Xenon-Edge', click: () => { quitting = true; app.quit(); } });
  return Menu.buildFromTemplate(items);
}

function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(buildTrayMenu());
  tray.setToolTip(connected_()
    ? `Xenon-Edge${agentState.activeProfile ? ' - ' + agentState.activeProfile : ''}`
    : 'Xenon-Edge (agent not running)');
}

function connected_() { return connected; }

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(trayIconPath());
  } catch (err) {
    // Swallowing this made a missing tray look like a working one. If there is
    // no status notifier host the app still works, but say so.
    console.error(`[tray] could not create a tray icon: ${err.message}`);
    tray = null;
    return;
  }
  console.error('[tray] created');
  tray.setTitle('');
  // On GNOME the indicator has no separate click event, so the menu is the
  // whole interaction.
  tray.on('click', () => showMainWindow());
  refreshTray();
}

// The tray menu shows live state, so it follows the same events the UI does.
// Cover art the media players publish right now: the only images the
// kit/media-art route will hand to a plugin page, so a tile can show a
// Spotify cover or a browser's file:// thumbnail without reaching anything else.
const mediaArt = new Set();
function noteMediaArt(players) {
  mediaArt.clear();
  for (const p of players || []) if (p && typeof p.art === 'string' && p.art) mediaArt.add(p.art);
}
// ------------------------------------------------------------ media library
// Pictures, GIFs and videos the user adds for wallpapers, tile backgrounds,
// slideshows and video tiles. Copied into ~/.config/edgeline/media and served
// as edgeline-plugin://kit/media/<name>, so a page stores only the name and
// stays small whatever the file's size.
const MEDIA_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4',
};
const MEDIA_MAX_BYTES = 500 * 1024 * 1024;
const mediaDir = () => path.join(app.getPath('userData'), 'media');
function mediaName(n) {
  const b = path.basename(String(n || ''));
  return b.length <= 140 && /^[^/\\\0]+$/.test(b) && !b.startsWith('.') && MEDIA_TYPES[path.extname(b).toLowerCase()] ? b : null;
}
function mediaList() {
  let names = [];
  try { names = fs.readdirSync(mediaDir()); } catch { return []; }
  return names.filter(mediaName).map((name) => {
    const st = fs.statSync(path.join(mediaDir(), name));
    const type = MEDIA_TYPES[path.extname(name).toLowerCase()];
    return { name, kind: type.startsWith('video/') ? 'video' : 'image', type, size: st.size, at: st.mtimeMs };
  }).sort((a, b) => b.at - a.at);
}
function mediaUnique(name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext).replace(/[^\p{L}\p{N} ._()-]+/gu, '-').slice(0, 100) || 'media';
  let n = `${base}${ext.toLowerCase()}`, i = 2;
  while (fs.existsSync(path.join(mediaDir(), n))) n = `${base} (${i++})${ext.toLowerCase()}`;
  return n;
}
ipcMain.handle('media-list', () => mediaList());
ipcMain.handle('media-add', async (e, opts = {}) => {
  const kinds = opts.kind === 'video' ? ['mp4', 'webm', 'mov', 'm4v'] : opts.kind === 'image' ? ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif']
    : Object.keys(MEDIA_TYPES).map((x) => x.slice(1));
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || undefined, {
    title: 'Add to the media library', properties: ['openFile', ...(opts.multi ? ['multiSelections'] : [])],
    filters: [{ name: opts.kind === 'video' ? 'Videos' : opts.kind === 'image' ? 'Pictures and GIFs' : 'Pictures, GIFs and videos', extensions: kinds }],
  });
  if (r.canceled) return { added: [], list: mediaList() };
  fs.mkdirSync(mediaDir(), { recursive: true });
  const added = [], skipped = [];
  for (const f of r.filePaths) {
    try {
      const st = fs.statSync(f);
      if (!MEDIA_TYPES[path.extname(f).toLowerCase()]) { skipped.push(`${path.basename(f)}: not a picture or video`); continue; }
      if (st.size > MEDIA_MAX_BYTES) { skipped.push(`${path.basename(f)}: larger than 500 MB`); continue; }
      const name = mediaUnique(path.basename(f));
      await fs.promises.copyFile(f, path.join(mediaDir(), name));
      added.push(name);
    } catch (err) { skipped.push(`${path.basename(f)}: ${err.message}`); }
  }
  return { added, skipped, list: mediaList() };
});
ipcMain.handle('media-remove', (e, name) => {
  const n = mediaName(name);
  if (!n) return { ok: false, error: 'not a library file' };
  try { fs.unlinkSync(path.join(mediaDir(), n)); } catch (err) { return { ok: false, error: err.message }; }
  return { ok: true, list: mediaList() };
});
ipcMain.handle('media-open-folder', () => { fs.mkdirSync(mediaDir(), { recursive: true }); return shell.openPath(mediaDir()); });
// Served with byte ranges so a video can seek and loop.
function serveMedia(req) {
  const raw = decodeURIComponent(new URL(req.url).pathname.replace(/^\/media\//, ''));
  const name = mediaName(raw);
  const file = name && path.join(mediaDir(), name);
  if (!file || !fs.existsSync(file)) return new Response('not found', { status: 404 });
  const size = fs.statSync(file).size;
  const type = MEDIA_TYPES[path.extname(name).toLowerCase()];
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  const { Readable } = require('stream');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    if (start >= size || start > end) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: 206, headers: {
      'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=3600' } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers: {
    'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=3600' } });
}

async function serveMediaArt(reqUrl) {
  const u = new URL(reqUrl).searchParams.get('u') || '';
  if (!mediaArt.has(u)) return new Response('not a current cover', { status: 404 });
  const type = (n) => ({ '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[path.extname(n).toLowerCase()] || 'image/jpeg');
  try {
    if (u.startsWith('file://')) {
      const file = decodeURIComponent(new URL(u).pathname);
      const st = fs.statSync(file);
      if (!st.isFile() || st.size > 8 * 1024 * 1024) return new Response('not found', { status: 404 });
      return new Response(fs.readFileSync(file), { status: 200, headers: { 'Content-Type': type(file), 'Cache-Control': 'max-age=3600' } });
    }
    if (/^https:\/\//.test(u)) {
      const r = await electronNet.fetch(u);
      if (!r.ok) return new Response('not found', { status: 404 });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 8 * 1024 * 1024) return new Response('too big', { status: 404 });
      return new Response(buf, { status: 200, headers: { 'Content-Type': r.headers.get('content-type') || 'image/jpeg', 'Cache-Control': 'max-age=3600' } });
    }
  } catch { /* fall through */ }
  return new Response('not found', { status: 404 });
}

function noteAgentEvent(msg) {
  const d = msg.data || {};
  let dirty = false;
  if (msg.event === 'sensors' && Array.isArray(d.players)) noteMediaArt(d.players);
  // `edgeline mode toggle` (the Alt+` shortcut) asks the UI to switch,
  // because the dashboard window is the UI's to open or close.
  if (msg.event === 'ui.action' && d.action === 'page-menu') {
    if (d.show) { if (!dashWindow) openDashboardWindow(); showPageMenu(); } else hidePageMenu();
    return;
  }
  if (msg.event === 'ui.action' && d.action === 'mode-request') {
    // The shortcut (a plain toggle): press, hold or double press.
    if (d.toggle) { altGrave.press(); return; }
    if (d.mode === 'theme') openDashboardWindow();
    else closeDashboardWindow();
    return;
  }
  if (msg.event === 'display.edge' && typeof d.found === 'boolean') edgeIdentity = d;
  if (msg.event === 'touch' && d.mode !== agentState.touchMode) {
    agentState.touchMode = d.mode;
    dirty = true;
  }
  if (msg.event === 'ddc' && d.values && d.values.d6) {
    const blanked = d.values.d6.value !== 1;
    if (blanked !== agentState.blanked) { agentState.blanked = blanked; dirty = true; }
  }
  if (msg.event === 'profiles') {
    refreshProfilesForTray();
    dirty = true;
  }
  if (msg.event === 'activity') pageRules.onActivity(d);
  if (msg.event === 'pages' && d.pages) {
    pageRules.onPages(d);
    setTrayPages(d);
    dirty = true;
  }
  if (dirty) refreshTray();
}

async function refreshProfilesForTray() {
  try {
    const r = await rpc('profiles.list');
    agentState.profiles = (r.profiles || []).map((p) => p.name);
    agentState.activeProfile = r.active || '';
  } catch {
    agentState.profiles = [];
  }
  refreshTray();
}

// The tray's Page submenu: the running profile's pages, in its order (all
// pages when no profile runs), as the panel's swipe and page menu step them.
function setTrayPages(doc) {
  const byId = new Map((doc.pages || []).map((p) => [p.id, p]));
  const pr = (doc.profiles || []).find((p) => p.id === doc.profile && p.enabled !== false);
  let ids = pr ? (pr.pages || []).filter((id) => byId.has(id)) : [];
  if (!ids.length) ids = [...byId.keys()];
  agentState.pages = ids.map((id) => ({ id, name: byId.get(id).name || id }));
  agentState.activePage = doc.active || '';
}

async function primeTrayState() {
  try {
    const all = await rpc('state.all');
    if (all.pages) { setTrayPages(all.pages); pageRules.onPages(all.pages); }
    pageRules.reset();
    if (appPrefs().pageRulesOn) refreshFocus();
    agentState.touchMode = (all.touch || {}).mode || null;
    const d6 = ((all.ddc || {}).values || {}).d6;
    agentState.blanked = d6 ? d6.value !== 1 : false;
  } catch { /* the tray simply shows less */ }
  await refreshProfilesForTray();
}

// ---------------------------------------------------------------- autostart

// The autostart entry has to launch the UI, not the agent. The agent alone is
// headless: it restores your touch mode and then sits there, so "start on
// login" produced no window and no tray icon, which reads as the app simply
// not starting. The UI brings the agent up itself when the socket is absent.
const AUTOSTART_FILE = path.join(os.homedir(), '.config', 'autostart', 'edgeline.desktop');

// How to relaunch this exact build. A packaged install has a real executable;
// a source checkout is electron plus the app directory, and hardcoding either
// would break the other.
function relaunchCommand() {
  if (app.isPackaged) return `"${process.execPath}" --hidden`;
  return `"${process.execPath}" "${app.getAppPath()}" --class=edgeline --hidden`;
}

function autostartEnabled() {
  try {
    return fs.existsSync(AUTOSTART_FILE);
  } catch {
    return false;
  }
}

function setAutostart(on) {
  try {
    if (!on) {
      if (fs.existsSync(AUTOSTART_FILE)) fs.unlinkSync(AUTOSTART_FILE);
      return { ok: true, enabled: false };
    }
    fs.mkdirSync(path.dirname(AUTOSTART_FILE), { recursive: true });
    fs.writeFileSync(AUTOSTART_FILE, lifecycle.autostartEntry(relaunchCommand()), { mode: 0o644 });
    return { ok: true, enabled: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// A login entry written by another build goes stale: one left by a source
// checkout starts that checkout's development Electron, which breaks whenever
// its sandbox helper loses its permissions, and then nothing starts at login.
// The installed app takes the entry over; a checkout only repairs one whose
// program is gone.
function healAutostart() {
  try {
    if (!fs.existsSync(AUTOSTART_FILE)) return false;
    const stale = lifecycle.autostartStale({
      text: fs.readFileSync(AUTOSTART_FILE, 'utf8'),
      wanted: relaunchCommand(),
      packaged: app.isPackaged,
      exists: (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } },
    });
    if (stale) setAutostart(true);
    return stale;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- ipc

ipcMain.handle('rpc', (_e, method, params) => rpc(method, params));

// Desktop integrations (network.*, audio.*, ...) push <domain>.changed only
// for domains someone watches. Every window shares this one socket, so the
// watch is the union of what each window asked for, sent again on reconnect.
const systemWatches = new Map();   // webContents id -> [domains]
function pushSystemWatch() {
  const all = new Set();
  for (const list of systemWatches.values()) for (const d of list) all.add(d);
  if (connected) rpc('system.watch', { domains: [...all] }).catch(() => {});
}
ipcMain.handle('system-watch', (e, domains) => {
  const id = e.sender.id;
  const list = Array.isArray(domains) ? domains.filter((d) => typeof d === 'string').slice(0, 16) : [];
  if (list.length) {
    if (!systemWatches.has(id)) e.sender.once('destroyed', () => { systemWatches.delete(id); pushSystemWatch(); });
    systemWatches.set(id, list);
  } else systemWatches.delete(id);
  pushSystemWatch();
  return true;
});
ipcMain.handle('agent-connected', () => ({ connected, socket: SOCKET }));
// The control window's "Start the agent" / "Reconnect now" buttons.
ipcMain.handle('agent-start', () => {
  if (connected) return { ok: true, already: true };
  const ok = startAgent();
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  setTimeout(() => { if (!connected) connect(); }, ok ? 600 : 0);
  return { ok };
});

ipcMain.handle('window-action', (e, action) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return false;
  if (action === 'minimize') w.minimize();
  else if (action === 'maximize') w.isMaximized() ? w.unmaximize() : w.maximize();
  else if (action === 'close') w.close();
  else if (action === 'quit' && w === mainWindow) { quitting = true; app.quit(); }
  else return false;
  return true;
});
// Whether closing the window leaves an icon in the top bar to come back from.
ipcMain.handle('tray-host', async () => {
  await refreshTrayHost();
  return { created: !!tray, host: trayHost, visible: trayVisible() };
});

ipcMain.handle('open-external', (_e, url) => {
  // Only ever hand http(s) to the desktop, never a file: or a shell string.
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  shell.openExternal(url);
  return true;
});

// ---- Web feeds for dashboard widgets: named sources only (feeds.js).
const { feed: webFeed } = require('./feeds');
ipcMain.handle('feed', (_e, name, params) => webFeed(String(name || ''), params));

// ---- Weather for the dashboard's weather widget (Open-Meteo, no account).
// Fetched here because the panel window's content policy allows no network.
// Only the city name the user typed into the widget leaves the machine.
const weatherMemo = new Map();
async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`weather service answered ${r.status}`);
  return r.json();
}
ipcMain.handle('weather', async (_e, q) => {
  const city = String((q && q.city) || '').trim().slice(0, 80);
  const units = q && q.units === 'f' ? 'f' : 'c';
  if (!city) return { ok: false, error: 'set a city in the tile’s settings' };
  const key = `${city.toLowerCase()}|${units}`;
  const hit = weatherMemo.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.value;
  try {
    const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`);
    const place = geo.results && geo.results[0];
    if (!place) return { ok: false, error: `no place called “${city}”` };
    const f = await fetchJson('https://api.open-meteo.com/v1/forecast'
      + `?latitude=${place.latitude}&longitude=${place.longitude}&timezone=auto&forecast_days=10`
      + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max,uv_index_max'
      + (units === 'f' ? '&temperature_unit=fahrenheit' : ''));
    const value = {
      ok: true,
      place: [place.name, place.country_code].filter(Boolean).join(', '),
      temp: f.current.temperature_2m, feels: f.current.apparent_temperature,
      code: f.current.weather_code, wind: f.current.wind_speed_10m,
      daily: (f.daily.time || []).map((date, i) => ({
        date, code: f.daily.weather_code[i], max: f.daily.temperature_2m_max[i], min: f.daily.temperature_2m_min[i],
        sunrise: (f.daily.sunrise || [])[i] || '', sunset: (f.daily.sunset || [])[i] || '',
        rain: (f.daily.precipitation_probability_max || [])[i], wind: (f.daily.wind_speed_10m_max || [])[i], uv: (f.daily.uv_index_max || [])[i],
      })),
    };
    weatherMemo.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? 'the weather service did not answer' : err.message };
  }
});

// ---- Launcher widget: an http(s) link in the browser, or an installed app by
// its desktop id. Nothing else: a tile never runs an arbitrary command line.
// ---- Launcher plugin: apps, links, scripts, commands, saved sites
const launcher = require('./launcher');
const launcherApprovals = () => launcher.approvals(path.join(app.getPath('userData'), 'launcher-approved.json'));

ipcMain.handle('launch', async (_e, spec) => {
  try {
    const pr = appPrefs();
    return await launcher.launch(spec || {}, { openExternal: (u) => shell.openExternal(u), approved: launcherApprovals(), defaults: { fileManager: pr.fileManager, terminal: pr.terminal } });
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ---- HTTP request buttons: sent from here, approved once per method + URL
// in the Xenon-Edge window (same store as approved launcher commands).
const httpButton = require('./http-button');
ipcMain.handle('http-request', (_e, spec) => httpButton.send(spec || {}, { approved: launcherApprovals() }));
ipcMain.handle('http-approve', (e, spec) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { ok: false, error: 'only the Xenon-Edge window can approve' };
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
  if (k.startsWith('app:')) return launcher.appIcon(launcher.resolveDefaultApp(k.slice(4), appPrefs()));
  if (k.startsWith('url:')) return launcher.siteIcon(k.slice(4), path.join(app.getPath('userData'), 'icon-cache'));
  return null;
});

// Settings › Default apps: what is installed and what Automatic means here.
ipcMain.handle('default-apps', () => { try { return launcher.defaultApps(appPrefs()); } catch (err) { return { error: err.message, fileManagers: [], terminals: [], system: {}, chosen: {} }; } });

// Approving a script or command happens only here, in the control window,
// when the user picks a file or confirms a command they typed.
ipcMain.handle('launcher-approve', (e, spec) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return { ok: false, error: 'only the Xenon-Edge window can approve' };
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
  if (!mainWindow || e.sender !== mainWindow.webContents) return null;
  const r = await dialog.showOpenDialog(mainWindow, { title: 'Choose a script or program', defaultPath: os.homedir(), properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  launcherApprovals().add(launcher.approvalKey({ kind: 'script', target: file }));
  return file;
});

// A directory for a launcher button that opens it in the file manager.
ipcMain.handle('launcher-pick-dir', async (e, start) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return null;
  const from = typeof start === 'string' && start.startsWith('/') && fs.existsSync(start) ? start : os.homedir();
  const r = await dialog.showOpenDialog(mainWindow, { title: 'Choose a directory', defaultPath: from, properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});

ipcMain.handle('bookmark-sources', () => launcher.bookmarkSources());
ipcMain.handle('bookmarks-read', (_e, id) => {
  try { return { ok: true, list: launcher.readBookmarks(String(id || '')) }; }
  catch (err) { return { ok: false, error: err.message }; }
});

// ---- Plugins: install, permissions, serving, and requests from tiles
const { createRegistry } = require('./plugin-host/registry');
const { DiscordProvider } = require('./providers/discord');
const { CodenotchProvider } = require('./providers/codenotch');
const { SpotifyProvider } = require('./providers/spotify');
const { SlackProvider } = require('./providers/slack');
const { YouTubeProvider } = require('./providers/youtube');
const { DockerProvider } = require('./providers/docker');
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
    discord.on('state', (st) => { discordState = st; notify('provider-topic', { topic: 'discord', data: st }); });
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
    codenotch.on('state', (st) => { codenotchState = st; notify('provider-topic', { topic: 'codenotch', data: st }); });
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
    notify: (n) => rpc('notifications.post', { app: 'Docker', summary: n.summary, body: n.body, urgency: n.urgency }).catch(() => {}) }),
};
const SERVICE_READS = { spotify: ['spotify.state'], slack: ['slack.state'], youtube: ['youtube.state'], docker: ['docker.state', 'docker.logs', 'docker.inspect'] };
// Signing in and out happens in the Xenon-Edge window only, never from a tile.
const SERVICE_SETUP_ONLY = /^(spotify|slack|youtube)\.(login|logout|cancelLogin)$/;
function service(name) {
  if (!services[name]) {
    const s = SERVICE_MAKERS[name]();
    s.on('state', (st) => { serviceState[name] = st; notify('provider-topic', { topic: name, data: st }); });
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
      agent: (method, params) => rpc(method, params),
      confirmAction: async (name, action) => {
        const what = { suspend: 'suspend', hibernate: 'hibernate', reboot: 'restart', powerOff: 'power off', logout: 'log out' }[action] || action;
        const parent = BrowserWindow.getFocusedWindow() || mainWindow || undefined;
        const r = await dialog.showMessageBox(parent, {
          type: 'warning', buttons: [what.charAt(0).toUpperCase() + what.slice(1), 'Cancel'], defaultId: 1, cancelId: 1,
          message: `${name} wants to ${what} this computer`, detail: 'Unsaved work in other apps may be lost.',
        });
        return r.response === 0;
      },
      userData: app.getPath('userData'),
      kitDir: path.join(__dirname, 'plugin-kit'),
      bundledDir: path.join(__dirname, 'bundled-plugins'),
      safeStorage,
      onChange: () => notify('plugins-changed', plugins.list()),
      confirmOpen: async (name, url) => {
        const parent = BrowserWindow.getFocusedWindow() || mainWindow || undefined;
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
const fromControl = (e) => !!mainWindow && e.sender === mainWindow.webContents;

ipcMain.handle('plugins-list', () => pluginRegistry().list());
ipcMain.handle('plugin-pick', async (e, kind) => {
  if (!fromControl(e)) return null;
  const folder = kind === 'folder';
  const r = await dialog.showOpenDialog(mainWindow, folder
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
ipcMain.handle('plugin-rescan', pluginOp(() => { pluginRegistry().rescan(); notify('plugins-changed', plugins.list()); return plugins.list(); }));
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
  if (!dashWindow || dashWindow.isDestroyed() || e.sender !== dashWindow.webContents || !p) return;
  const x = Math.round(Number(p.x)), y = Math.round(Number(p.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const dbg = dashWindow.webContents.debugger;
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
      notify('plugin-storage', { id: String(id), tile: shared ? '*' : String(tile), key: args.op === 'replace' ? null : String(args.key), from: e.sender.id });
    }
    return { ok: true, value };
  } catch (err) { return { ok: false, error: err.message }; }
});

// ---- Alt+` : switch the panel between desktop and dashboard (GNOME keybinding)
const shortcut = require('./shortcut');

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

// ---- Diagnostics: everything that can be looked at, in one place.
// The facts are gathered here; diagnostics.js turns them into checks with a
// status and a way out. Every question to the agent has its own short wait
// and its own failure: one that goes unanswered leaves its checks "not
// known" and the others still answer.
const diagnostics = require('./diagnostics');
let lastDiagnosis = null;
function crashFacts() {
  const since = Date.now() - 7 * 86400000;
  let recent = 0, last = '';
  for (const name of ['crash.log.1', 'crash.log']) {
    let text = '';
    try { text = fs.readFileSync(path.join(app.getPath('userData'), name), 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) {
      const m = /^(\S+) (.*)$/.exec(line);
      // Windows and helpers that were closed or told to stop are logged too,
      // and are not crashes.
      if (!m || /gone: (killed|clean-exit)/.test(m[2]) || !(Date.parse(m[1]) >= since)) continue;
      recent++;
      last = `${m[1].slice(0, 16).replace('T', ' ')} ${m[2]}`.slice(0, 160);
    }
  }
  return { recent, last };
}
async function gatherDiagnostics() {
  // The touch checks look at USB, udev and the event node, and take longest.
  const ask = (method) => Promise.race([
    rpc(method).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), method === 'touch.probe' ? 8000 : 3000)),
  ]);
  const [info, perf, device, ddc, display, touch, companion, fence, all] = connected
    ? await Promise.all(['system.info', 'agent.perf', 'device.state', 'ddc.state', 'display.edge', 'touch.probe', 'companion.status', 'pointer.fence', 'state.all'].map(ask))
    : [];
  const enabledList = await new Promise((resolve) => gsettingsList(resolve));
  await refreshTrayHost().catch(() => {});
  const sensors = all && all.sensors ? all.sensors : null;
  let distro = '';
  try { distro = (/^PRETTY_NAME=(.*)$/m.exec(fs.readFileSync(process.env.EDGELINE_OS_RELEASE || '/etc/os-release', 'utf8')) || [])[1].replace(/^["']|["']$/g, ''); } catch { /* not there */ }
  let plugins = null;
  try { plugins = pluginRegistry().list().map((p) => ({ id: p.id, name: p.name, enabled: p.enabled })); } catch { /* registry failed to load */ }
  let crashes = null;
  try { crashes = crashFacts(); } catch { /* unreadable */ }
  let autostart = null;
  try { autostart = { enabled: autostartEnabled() }; } catch { /* unreadable */ }
  const edge = edgeDisplay();
  return {
    at: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    system: { distro, kernel: os.release(), desktop: process.env.XDG_CURRENT_DESKTOP || '', electron: process.versions.electron },
    app: {
      version: app.getVersion(), kind: process.env.APPIMAGE ? 'appimage' : app.isPackaged ? 'deb' : 'dev',
      sandbox: !app.commandLine.hasSwitch('no-sandbox'), sessionType: process.env.XDG_SESSION_TYPE || '', crashes, autostart,
    },
    agent: { connected, version: info ? info.version : null, perf },
    info, device, ddc,
    display: display ? { ...display, widthPx: edge ? Math.round(edge.size.width * edge.scaleFactor) : undefined, scale: edge ? edge.scaleFactor : undefined } : null,
    dashboard: (() => {
      const place = panelSummary();
      return { open: !!(dashWindow && !dashWindow.isDestroyed() && dashWindow.isVisible()), where: edge ? 'edge' : place ? 'screen' : 'window', label: place ? place.label : '' };
    })(),
    touch,
    companion: {
      gnome: !!enabledList, installed: companionInstalled(), enabled: !!(enabledList && enabledList.includes(COMPANION)),
      running: !!(companion && companion.running), outdated: !!(fence && fence.outdated), runningVersion: fence && fence.shellVersion ? fence.shellVersion : 0,
    },
    fence,
    tray: { visible: trayVisible() },
    sensors, sensorsAgeMs: sensors && sensors.sampledAtMs ? Date.now() - sensors.sampledAtMs : null,
    plugins,
  };
}
const diagnosisText = () => diagnostics.report(lastDiagnosis, { home: os.homedir(), user: os.userInfo().username, host: os.hostname() });
ipcMain.handle('diagnostics-run', async (e) => {
  if (!fromControl(e)) return null;
  lastDiagnosis = diagnostics.evaluate(await gatherDiagnostics());
  return lastDiagnosis;
});
// The report as text, with the home folder, the user and the host name taken
// out: to the clipboard, or to a file the person chooses.
ipcMain.handle('diagnostics-copy', (e) => {
  if (!fromControl(e) || !lastDiagnosis) return false;
  require('electron').clipboard.writeText(diagnosisText());
  return true;
});
ipcMain.handle('diagnostics-save', async (e) => {
  if (!fromControl(e) || !lastDiagnosis) return { ok: false };
  const r = await dialog.showSaveDialog(mainWindow, { title: 'Save the diagnostics report', defaultPath: path.join(os.homedir(), `xenon-edge-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, diagnosisText(), { mode: 0o600 });
  return { ok: true, path: r.filePath };
});

ipcMain.handle('autostart-get', () => ({ enabled: autostartEnabled() }));
ipcMain.handle('autostart-set', (_e, on) => setAutostart(!!on));

ipcMain.handle('dashboard', (_e, on) => {
  const r = on ? openDashboardWindow() : (closeDashboardWindow(), { ok: true });
  return { ...r, open: !!dashWindow };
});
let panelOrient = 'landscape';
ipcMain.handle('dashboard-state', () => ({ open: !!dashWindow, orientation: panelOrient }));
// The visualizer tiles hear the speakers (or the microphone) through
// pw-record, only while one is on the panel (audio-levels.js).
const audioLevels = require('./audio-levels').create({
  send: (m) => { if (dashWindow && !dashWindow.isDestroyed()) dashWindow.webContents.send('audio-levels', m); },
});
ipcMain.on('audio-levels-want', (e, m) => {
  if (!dashWindow || e.sender !== dashWindow.webContents || !m) return;
  audioLevels.want(String(m.id || '').slice(0, 64), !!m.on, m.source === 'mic' ? 'mic' : 'output');
});

// Clipboard history for the Clipboard shelf tile: off until the user turns
// it on; only the control window and the panel's own page may use it (no
// plugin frame, no pet window).
let clipShelf = null;
app.whenReady().then(() => {
  clipShelf = require('./clipboard-shelf').create({
    dir: path.join(app.getPath('userData'), 'clipboard'),
    electron: require('electron'),
    send: (v) => notify('clipboard', v),
    // The app focused when something was copied, for the deny list.
    currentApp: () => rpc('activity.get', { days: 1 }).then((r) => (r && r.current && (r.current.wmClass || r.current.name)) || ''),
    log: (m) => console.warn(m),
  });
});
// Page rules: the panel follows the app in front (Settings › Pages by app).
const pageRules = require('./page-rules').create({ rpc: (m, p) => rpc(m, p), prefs: () => appPrefs(), log: (m) => console.warn(m) });
let resumeRules;
function refreshFocus() {
  clearTimeout(resumeRules);
  const pause = appPrefs().pageRulesPauseUntil - Date.now();
  if (pause > 0) {
    resumeRules = setTimeout(refreshFocus, Math.min(2147483647, pause));
    return;
  }
  rpc('activity.get', { days: 1 }).then(pageRules.onActivity).catch(() => {});
}
ipcMain.handle('app-prefs-reset', (e) => fromControl(e) ? setAppPrefs(resetPatch()) : null);
ipcMain.handle('page-rules-status', () => pageRules.status());
// Voice notes (tap to record from the microphone, tap to stop).
let voiceNotes = null;
app.whenReady().then(() => {
  voiceNotes = require('./voice-notes').create({
    dir: path.join(app.getPath('userData'), 'voice-notes'),
    send: (v) => notify('voice-notes', v),
    log: (m) => console.warn(m),
  });
});
ipcMain.handle('voice-op', (e, a) => {
  const ours = (mainWindow && !mainWindow.isDestroyed() && e.sender === mainWindow.webContents) || (dashWindow && !dashWindow.isDestroyed() && e.sender === dashWindow.webContents);
  if (!ours || (e.senderFrame && e.senderFrame !== e.sender.mainFrame)) return { ok: false, error: 'not allowed' };
  if (!voiceNotes) return { ok: false, error: 'starting' };
  return voiceNotes.op(a && typeof a === 'object' ? a : {});
});
ipcMain.handle('clip-op', (e, a) => {
  const ours = (mainWindow && !mainWindow.isDestroyed() && e.sender === mainWindow.webContents) || (dashWindow && !dashWindow.isDestroyed() && e.sender === dashWindow.webContents);
  if (!ours || (e.senderFrame && e.senderFrame !== e.sender.mainFrame)) return { ok: false, error: 'not allowed' };
  if (!clipShelf) return { ok: false, error: 'starting' };
  return clipShelf.op(a && typeof a === 'object' ? a : {});
});

ipcMain.on('panel-orientation', (e, o) => {
  if (!dashWindow || e.sender !== dashWindow.webContents) return;
  if (o !== 'portrait' && o !== 'landscape') return;
  panelOrient = o;
  notify('panel-orientation', o);
});
// The panel closed its page menu (a page was picked, or it timed out).
ipcMain.on('page-menu-closed', () => { pageMenuOpen = false; });
// For testing and for a button: show the menu as a hold would.
ipcMain.handle('page-menu', (_e, on) => { if (on) { if (!dashWindow) openDashboardWindow(); showPageMenu(); } else hidePageMenu(); return true; });
// The panel's theme, page and tile visibility, written the moment they change.
// A file here rather than the renderers' localStorage, which Chromium flushes
// to disk lazily: a theme picked shortly before the app was stopped was simply
// lost, and the panel came back up in Night.
function panelPrefsPath() {
  return path.join(app.getPath('userData'), 'panel.json');
}

function readPanelPrefs() {
  try {
    return JSON.parse(fs.readFileSync(panelPrefsPath(), 'utf8')) || {};
  } catch {
    return {};
  }
}

function writePanelPrefs(prefs) {
  try {
    fs.writeFileSync(panelPrefsPath(), JSON.stringify(prefs, null, 2));
  } catch { /* an unwritable config dir costs persistence, not the panel */ }
}

// A name for this particular panel. Nothing the Edge reports says which one
// it is: the black and white models share the USB ids, product string, EDID
// and firmware string, and the serial reads as zeros after a warm replug. So
// the only honest way to tell "the black one" from "the white one" is a label
// the owner types, kept with the other panel preferences.
// Which screen the dashboard uses, for setups without an Edge or with more
// monitors than one.
// Electron has no monitor names under XWayland; the agent knows each one's
// connector (Mutter) and the model behind each connector (DDC/CI).
let displayNameCache = new Map();
async function displayNames() {
  const names = new Map();
  try {
    const [edge, ddc] = await Promise.all([rpc('display.edge', {}), rpc('ddc.monitors', {})]);
    if (edge && typeof edge.found === 'boolean') edgeIdentity = edge;
    const layout = (edge && edge.layout) || [];
    const mons = (ddc && ddc.monitors) || [];
    for (const d of screen.getAllDisplays()) {
      const l = layout.find((m) => Math.abs(m.x - d.bounds.x) <= 2 && Math.abs(m.y - d.bounds.y) <= 2);
      if (!l) continue;
      const m = mons.find((x) => x.connector && x.connector.endsWith(`-${l.connector}`));
      names.set(d.id, m && m.model ? `${m.model}` : l.connector);
    }
  } catch { /* the agent is not up: Electron's own labels */ }
  if (names.size) displayNameCache = names;
  return names;
}
ipcMain.handle('panel-screen-get', async () => {
  const primary = screen.getPrimaryDisplay();
  const names = await displayNames();
  const all = screen.getAllDisplays().map((d) => (names.has(d.id) && !d.label ? { ...d, label: names.get(d.id) } : d));
  return {
    prefs: { screen: 'auto', area: 'full', onTop: false, ...(readPanelPrefs().screen || {}) },
    displays: describeDisplays(all, primary ? primary.id : null, edgeIdentity),
    panel: panelSummary(),
    areas: AREAS,
  };
});
ipcMain.handle('panel-screen-set', (e, next) => {
  if (!fromControl(e) || !next || typeof next !== 'object') return null;
  const prefs = readPanelPrefs();
  const cur = prefs.screen || {};
  const upd = { ...cur };
  if (typeof next.screen === 'string') {
    upd.screen = next.screen.slice(0, 40);
    const d = screen.getAllDisplays().find((x) => String(x.id) === upd.screen);
    upd.screenLabel = d && d.label ? d.label : '';
  }
  if (AREAS.includes(next.area)) upd.area = next.area;
  if (typeof next.onTop === 'boolean') upd.onTop = next.onTop;
  prefs.screen = upd;
  writePanelPrefs(prefs);
  // An open dashboard moves to the new place at once.
  if (dashWindow && !dashWindow.isDestroyed()) {
    closeDashboardWindow();
    setTimeout(() => openDashboardWindow(), 300);
  }
  setTimeout(syncPetWindow, 500);
  notify('displays-changed', { edgePresent: !!edgeDisplay(), panel: panelSummary() });
  return panelSummary();
});

ipcMain.handle('device-label-get', () => readPanelPrefs().deviceLabel || '');
ipcMain.handle('device-label-set', (_e, label) => {
  const next = readPanelPrefs();
  next.deviceLabel = String(label || '').trim().slice(0, 40);
  writePanelPrefs(next);
  return next.deviceLabel;
});

ipcMain.handle('dashboard-layout', (_e, layout) => {
  const next = readPanelPrefs();
  if (layout && typeof layout.theme === 'string') next.theme = layout.theme;
  if (layout && typeof layout.page === 'string') next.page = layout.page;
  if (layout && layout.tiles && typeof layout.tiles === 'object') next.tiles = layout.tiles;
  // The User theme's own colours, kept only when every one is a valid hex, so a
  // half-typed value can never be saved and come back broken at next start.
  const hex = /^#[0-9a-fA-F]{6}$/;
  if (layout && layout.userTheme && ['bg', 'card', 'text'].every((k) => hex.test(layout.userTheme[k])))
    next.userTheme = { bg: layout.userTheme.bg, card: layout.userTheme.card, text: layout.userTheme.text };
  writePanelPrefs(next);
  if (dashWindow && !dashWindow.isDestroyed())
    dashWindow.webContents.send('agent-event', { event: 'dashboard', data: layout });
  return true;
});

ipcMain.handle('open-calibration', () => openCalibrationWindow());
ipcMain.handle('close-calibration', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && w === calWindow) w.close();
  else if (calWindow) calWindow.close();
  return true;
});
ipcMain.handle('ripple', (_e, on) => (on ? openRippleWindow() : (closeRippleWindow(), { ok: true })));
ipcMain.handle('edge-display', () => {
  const d = edgeDisplay();
  return d ? { bounds: d.bounds, scale: d.scaleFactor, workArea: d.workArea } : null;
});

ipcMain.handle('app-prefs-get', () => appPrefs());
ipcMain.handle('app-prefs-set', (e, patch) => (fromControl(e) ? setAppPrefs(patch) : null));
// Settings backup: interface settings, the pet and every page (with profiles)
// in one JSON file. Plugin data and sign-ins stay out.
// ---- Settings backup: everything a person set up, in one file.
// In it: interface settings, the panel's look, the pet (and its mood), every
// page and profile, picture snapshots, plugin data and which plugins are on,
// and the agent's own settings (auto brightness, the monitor it drives, the
// pointer fence). Not in it, on purpose: sign-ins and secrets (Discord,
// Spotify, Slack...), plugin permissions and approved launcher commands; a
// file someone hands you must not be able to grant those.
const backup = require('./backup');
const BACKUP_KIND = backup.kind;
function backupRead(fn, fallback) {
  try { return fn(); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
const backupJson = (file, fallback = {}) => backupRead(() => JSON.parse(fs.readFileSync(file, 'utf8')), fallback);
const pluginDataDir = () => path.join(app.getPath('userData'), 'plugin-data');
const PLUGIN_ID = /^[a-z0-9][a-z0-9.-]{0,79}$/;
const SNAPSHOT_NAME = /^[\w .,()+-]{1,64}\.(json|ini|conf)$/;

async function buildBackup() {
  const pages = await rpc('pages.get');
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
  const plist = await rpc('profiles.list');
  if (!plist.directory) throw Error('Could not locate picture snapshots');
  for (const f of backupRead(() => fs.readdirSync(plist.directory), [])) {
    if (!SNAPSHOT_NAME.test(f)) continue;
    const text = fs.readFileSync(path.join(plist.directory, f), 'utf8');
    if (text.length > 64 * 1024) throw Error('Picture snapshot too large to restore');
    snapshots[f] = text;
  }
  const ab = await rpc('autoBrightness.get');
  const ddc = await rpc('ddc.state');
  const fence = await rpc('pointer.fence');
  return {
    kind: BACKUP_KIND, version: 2, exportedAt: new Date().toISOString(), appVersion: app.getVersion(),
    app: { ...APP_PREFS_DEFAULTS, ...backupJson(petFile('app-prefs.json')) },
    panel: backupJson(panelPrefsPath()), pet: { ...PET_DEFAULTS, ...backupJson(petFile('pet.json')) },
    petState: backupJson(petFile('pet-state.json'), null),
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
  if (doc.app && typeof doc.app === 'object') await step('interface', () => setAppPrefs({ ...APP_PREFS_DEFAULTS, ...doc.app }));
  if (doc.panel && typeof doc.panel === 'object') await step('panel look', () => { writePanelPrefs(doc.panel); });
  if (doc.pet && typeof doc.pet === 'object') {
    await step('pet', () => {
      const cfg = { ...PET_DEFAULTS, ...doc.pet };
      writeJson(petFile('pet.json'), cfg);
      if (doc.petState && typeof doc.petState === 'object') writeJson(petFile('pet-state.json'), { mood: doc.petState.mood, stats: doc.petState.stats });
      if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send('pet-config', cfg);
      syncPetWindow();
    });
  }
  if (doc.pages && Array.isArray(doc.pages.pages)) {
    await step('pages and profiles', async () => { const cur = await rpc('pages.get'); await rpc('pages.set', { doc: doc.pages, baseRev: cur.rev }); });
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
  if (doc.pluginsOn && typeof doc.pluginsOn === 'object' && plugins) {
    await step('plugins on/off', async () => {
      for (const [id, on] of Object.entries(doc.pluginsOn)) {
        if (!PLUGIN_ID.test(id) || typeof on !== 'boolean' || !plugins.get(id)) continue;
        try { await plugins.setEnabled(id, on); } catch (e) { failed.push(`${id}: ${e.message}`); }
      }
    });
  }
  if (doc.snapshots && typeof doc.snapshots === 'object') {
    await step('picture snapshots', async () => {
      const list = await rpc('profiles.list');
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
    if (ag.autoBrightness && typeof ag.autoBrightness === 'object') await step('auto brightness', () => rpc('autoBrightness.set', ag.autoBrightness));
    if (typeof ag.ddcTarget === 'string') await step('monitor choice', () => rpc('ddc.target', { key: ag.ddcTarget }));
    if (typeof ag.pointerFence === 'boolean') await step('pointer fence', () => rpc('pointer.fence.set', { enabled: ag.pointerFence }));
  }
  // The panel and the pet start over from what was restored.
  for (const w of [dashWindow, petWindow]) if (w && !w.isDestroyed()) w.webContents.reload();
  return { done, failed };
}

ipcMain.handle('settings-export', async (e, options = {}) => {
  if (!fromControl(e)) return null;
  const r = await dialog.showSaveDialog(mainWindow, { title: 'Export all Xenon-Edge settings', defaultPath: path.join(os.homedir(), `xenon-edge-backup-${new Date().toISOString().slice(0, 10)}.json`), filters: [{ name: 'Xenon-Edge backup', extensions: ['json'] }] });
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
  if (!fromControl(e)) return null;
  const full = await buildBackup();
  return { pages: full.pages ? full.pages.pages.length : 0, ...backup.scan(full) };
});
let pendingImport;
ipcMain.handle('settings-inspect', async (e, password) => {
  if (!fromControl(e)) return null;
  pendingImport = null;
  const r = await dialog.showOpenDialog(mainWindow, { title: 'Choose settings to review', properties: ['openFile'], filters: [{ name: 'Xenon-Edge backup', extensions: ['json'] }] });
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
  if (!fromControl(e)) return null;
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
// .edgeskin files: the renderer builds and checks the skin; main only does
// the file dialogs. Files over 64 KB are not skins.
ipcMain.handle('skin-export', async (e, doc, name) => {
  if (!fromControl(e) || !doc || typeof doc !== 'object') return { ok: false };
  const safe = String(name || 'skin').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'skin';
  const r = await dialog.showSaveDialog(mainWindow, { title: 'Export skin', defaultPath: path.join(os.homedir(), `${safe}.edgeskin`), filters: [{ name: 'Xenon-Edge skin', extensions: ['edgeskin'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, JSON.stringify(doc, null, 1));
  return { ok: true, path: r.filePath };
});
ipcMain.handle('skin-import', async (e) => {
  if (!fromControl(e)) return { ok: false };
  const r = await dialog.showOpenDialog(mainWindow, { title: 'Import skin', properties: ['openFile'], filters: [{ name: 'Xenon-Edge skin', extensions: ['edgeskin', 'json'] }] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  try {
    if (fs.statSync(r.filePaths[0]).size > 64 * 1024) return { ok: false, error: 'too big to be a skin (over 64 KB)' };
    return { ok: true, doc: JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')), path: r.filePaths[0] };
  } catch { return { ok: false, error: 'not a JSON file' }; }
});
ipcMain.handle('open-config-folder', (e) => (fromControl(e) ? shell.openPath(app.getPath('userData')) : null));

ipcMain.handle('app-info', () => ({
  startTab: devSwitch('tab') || appPrefs().startPage,
  startTheme: devSwitch('theme'),
  // Shows the panel in a given theme without saving it, so a screenshot run
  // can capture all three without touching anyone's chosen theme.
  panelTheme: devSwitch('panel-theme'),
  panelPage: devSwitch('panel-page'),
  panelPrefs: readPanelPrefs(),
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  edgePresent: !!edgeDisplay(),
  panel: panelSummary(),
  prefersDark: nativeTheme.shouldUseDarkColors,
  // The theme family matching this machine: ubuntu, fedora or nixos.
  distro: detectDistro(),
}));

// ---------------------------------------------------------------- lifecycle

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Crash guard: a window whose page dies is written to crash.log and loaded
  // again (at most three times a minute, so a page that dies on load does not
  // loop). Without this, a crashed panel stayed black with no trace.
  const crashLog = (line) => {
    try {
      const f = path.join(app.getPath('userData'), 'crash.log');
      try { if (fs.statSync(f).size > 256 * 1024) fs.renameSync(f, `${f}.1`); } catch { /* none yet */ }
      fs.appendFileSync(f, `${new Date().toISOString()} ${line}\n`);
    } catch { /* never let logging crash us */ }
  };
  process.on('uncaughtExceptionMonitor', (e) => crashLog(`main: uncaught ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`));
  app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') crashLog(`process ${d.type} gone: ${d.reason} (exit ${d.exitCode})`); });
  app.on('web-contents-created', (_e, wc) => {
    const recent = [];
    wc.on('render-process-gone', (_ev, d) => {
      let where = '';
      try { where = wc.getURL().replace(/^.*\/renderer\//, '').split('?')[0]; } catch { /* gone */ }
      crashLog(`page ${where || '?'} gone: ${d.reason} (exit ${d.exitCode})`);
      if (quitting || d.reason === 'clean-exit' || wc.isDestroyed()) return;
      const now = Date.now();
      while (recent.length && now - recent[0] > 60000) recent.shift();
      if (recent.length >= 3) { crashLog(`page ${where} not reloaded: crashed 3 times in a minute`); return; }
      recent.push(now);
      setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, 800);
    });
    wc.on('unresponsive', () => {
      let where = '';
      try { where = wc.getURL().replace(/^.*\/renderer\//, '').split('?')[0]; } catch { /* gone */ }
      crashLog(`page ${where} unresponsive`);
    });
  });

  // Opening Xenon-Edge while it is already running means "show me the
  // window". It used to only focus a window that was already on screen, so
  // with the window closed to the tray (or started hidden at login) a second
  // launch did nothing at all, which read as the app not starting.
  app.on('second-instance', () => {
    if (!app.isReady()) { showOnReady = true; return; }
    showMainWindow();
  });

  app.whenReady().then(() => {
    // Web page and YouTube tiles: a site in a tile is an iframe in our own
    // page, which many sites forbid (X-Frame-Options, frame-ancestors). For
    // web frames only (never a top window, never a plugin frame) those two
    // are dropped, so the site the user chose can show; the frame stays
    // sandboxed without top navigation or pop-ups.
    const webTile = (d) => d.resourceType === 'subFrame' && /^https?:/i.test(d.url);
    session.defaultSession.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      if (!webTile(d) || !d.responseHeaders) { cb({}); return; }
      const out = {};
      for (const [k, v] of Object.entries(d.responseHeaders)) {
        const lk = k.toLowerCase();
        if (lk === 'x-frame-options') continue;
        if (lk === 'content-security-policy') {
          const kept = [].concat(v).map((x) => String(x).split(';').filter((part) => !/^\s*frame-ancestors\b/i.test(part)).join(';'));
          out[k] = kept;
          continue;
        }
        out[k] = v;
      }
      cb({ responseHeaders: out });
    });
    // YouTube refuses embeds without a referrer (error 153); our pages are
    // file:// and send none.
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*', 'https://www.youtube.com/embed/*'] }, (d, cb) => {
      const headers = { ...d.requestHeaders };
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'referer')) headers.Referer = 'https://xenon-edge.app/';
      cb({ requestHeaders: headers });
    });
    protocol.handle('edgeline-plugin', async (req) => {
      // Discord avatars and server icons, fetched once and cached on disk, so
      // plugin pages need no network.
      const dm = /^edgeline-plugin:\/\/kit\/discord\/(avatars|icons|embed)\/(\d+)\/([a-zA-Z0-9_]+)$/.exec(req.url.split('?')[0]);
      if (dm) {
        const buf = await discordProvider().image(dm[1], dm[2], dm[3]);
        return buf ? new Response(buf, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' } })
          : new Response('not found', { status: 404 });
      }
      if (/^edgeline-plugin:\/\/kit\/media-art\b/.test(req.url)) return serveMediaArt(req.url);
      if (/^edgeline-plugin:\/\/kit\/media\//.test(req.url)) return serveMedia(req);
      if (/^edgeline-plugin:\/\/kit\/voice\//.test(req.url) && voiceNotes) {
        const r = voiceNotes.serve(req.url, req.headers.get('range'));
        if (!r.file) return new Response(r.status === 416 ? '' : 'not found', { status: r.status, headers: r.size ? { 'Content-Range': `bytes */${r.size}` } : {} });
        const { Readable } = require('stream');
        return new Response(Readable.toWeb(fs.createReadStream(r.file, { start: r.start, end: r.end })), { status: r.status, headers: {
          'Content-Type': 'audio/wav', 'Content-Length': String(r.end - r.start + 1), 'Accept-Ranges': 'bytes',
          ...(r.status === 206 ? { 'Content-Range': `bytes ${r.start}-${r.end}/${r.size}` } : {}) } });
      }
      if (/^edgeline-plugin:\/\/kit\/spotify-img\b/.test(req.url)) {
        const img = await service('spotify').image(new URL(req.url).searchParams.get('u') || '').catch(() => null);
        return img ? new Response(img.buf, { status: 200, headers: { 'Content-Type': img.type, 'Cache-Control': 'max-age=86400' } })
          : new Response('not found', { status: 404 });
      }
      const r = pluginRegistry().serve(req.url);
      return new Response(r.body, { status: r.status, headers: r.headers });
    });
    connect();
    startDiscordIfConfigured();
    // Monitor names for the screen chooser and the status lines.
    setTimeout(() => displayNames().then(() => notify('displays-changed', { edgePresent: !!edgeDisplay(), panel: panelSummary() })), 4000);
    // The pet comes up a moment after the control window, on its screen.
    setTimeout(syncPetWindow, 2500);
    screen.on('display-added', () => setTimeout(syncPetWindow, 1500));
    screen.on('display-removed', () => setTimeout(syncPetWindow, 500));
    // Nothing is listening on a fresh machine, so bring the agent up rather
    // than showing a window that can do nothing.
    if (!fs.existsSync(SOCKET)) startAgent();
    // Light or dark follows the desktop live, so a window on "Match system"
    // changes the moment the desktop does, not at the next launch.
    nativeTheme.on('updated', () => {
      notify('system-theme', { prefersDark: nativeTheme.shouldUseDarkColors });
    });
    const onDisplaysChanged = () => {
      refitDashboard();
      const present = !!edgeDisplay();
      notify('displays-changed', { edgePresent: present, panel: panelSummary() });
      refreshTray();
    };
    screen.on('display-added', onDisplaysChanged);
    screen.on('display-removed', onDisplaysChanged);
    screen.on('display-metrics-changed', onDisplaysChanged);
    createTray();
    refreshTrayHost();
    createMainWindow();
    installShortcutOnce();
    healAutostart();
    // Opening the panel window normally takes a click on the Dashboard page.
    // A plain flag lets shot.sh, and anyone checking the panel layout, bring
    // it up without driving the interface blind.
    if (process.argv.includes('--edgeline-panel'))
      setTimeout(openDashboardWindow, 800);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  // Not app.quit(): with a tray the app deliberately outlives its windows.
  app.on('window-all-closed', () => { if (!tray) app.quit(); });
  app.on('before-quit', () => { quitting = true; if (clipShelf) clipShelf.stop(); if (voiceNotes) voiceNotes.stop(); });
  // Logging out or shutting down ends Xenon-Edge with a signal; that is not
  // the user leaving dashboard mode either, so it quits the same way.
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => { quitting = true; app.quit(); });
  app.on('before-quit', () => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (sock) sock.destroy();
  });
}
