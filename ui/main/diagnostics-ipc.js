// Xenon-Edge main process: gathers the facts the Diagnostics page judges (diagnostics.js).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { app, ipcMain, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const diagnostics = require('../diagnostics');

// ctx gives this file what it needs from main.js. Each ctx.name is read when
// it is used, so it is always main.js's current value.
module.exports = function register(ctx) {
  // ---- Diagnostics: everything that can be looked at, in one place.
  // The facts are gathered here; diagnostics.js turns them into checks with a
  // status and a way out. Every question to the agent has its own short wait
  // and its own failure: one that goes unanswered leaves its checks "not
  // known" and the others still answer.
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
      ctx.rpc(method).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), method === 'touch.probe' ? 8000 : 3000)),
    ]);
    const [info, perf, device, ddc, display, touch, companion, fence, all] = ctx.connected
      ? await Promise.all(['system.info', 'agent.perf', 'device.state', 'ddc.state', 'display.edge', 'touch.probe', 'companion.status', 'pointer.fence', 'state.all'].map(ask))
      : [];
    const enabledList = await new Promise((resolve) => ctx.gsettingsList(resolve));
    await ctx.refreshTrayHost().catch(() => {});
    const sensors = all && all.sensors ? all.sensors : null;
    let distro = '';
    try { distro = (/^PRETTY_NAME=(.*)$/m.exec(fs.readFileSync(process.env.EDGELINE_OS_RELEASE || '/etc/os-release', 'utf8')) || [])[1].replace(/^["']|["']$/g, ''); } catch { /* not there */ }
    let plugins = null;
    try { plugins = ctx.pluginRegistry().list().map((p) => ({ id: p.id, name: p.name, enabled: p.enabled })); } catch { /* registry failed to load */ }
    let crashes = null;
    try { crashes = crashFacts(); } catch { /* unreadable */ }
    let autostart = null;
    try { autostart = { enabled: ctx.autostartEnabled() }; } catch { /* unreadable */ }
    const edge = ctx.edgeDisplay();
    return {
      at: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      system: { distro, kernel: os.release(), desktop: process.env.XDG_CURRENT_DESKTOP || '', electron: process.versions.electron },
      app: {
        version: app.getVersion(), kind: process.env.APPIMAGE ? 'appimage' : app.isPackaged ? 'deb' : 'dev',
        sandbox: !app.commandLine.hasSwitch('no-sandbox'), sessionType: process.env.XDG_SESSION_TYPE || '', crashes, autostart,
      },
      agent: { connected: ctx.connected, version: info ? info.version : null, perf },
      info, device, ddc,
      display: display ? { ...display, widthPx: edge ? Math.round(edge.size.width * edge.scaleFactor) : undefined, scale: edge ? edge.scaleFactor : undefined } : null,
      dashboard: (() => {
        const place = ctx.panelSummary();
        return { open: !!(ctx.dashWindow && !ctx.dashWindow.isDestroyed() && ctx.dashWindow.isVisible()), where: edge ? 'edge' : place ? 'screen' : 'window', label: place ? place.label : '' };
      })(),
      touch,
      companion: {
        gnome: !!enabledList, installed: ctx.companionInstalled(), enabled: !!(enabledList && enabledList.includes(ctx.COMPANION)),
        running: !!(companion && companion.running), outdated: !!(fence && fence.outdated), runningVersion: fence && fence.shellVersion ? fence.shellVersion : 0,
      },
      fence,
      tray: { visible: ctx.trayVisible() },
      sensors, sensorsAgeMs: sensors && sensors.sampledAtMs ? Date.now() - sensors.sampledAtMs : null,
      plugins,
    };
  }
  const diagnosisText = () => diagnostics.report(lastDiagnosis, { home: os.homedir(), user: os.userInfo().username, host: os.hostname() });
  ipcMain.handle('diagnostics-run', async (e) => {
    if (!ctx.fromControl(e)) return null;
    lastDiagnosis = diagnostics.evaluate(await gatherDiagnostics());
    return lastDiagnosis;
  });
  // The report as text, with the home folder, the user and the host name taken
  // out: to the clipboard, or to a file the person chooses.
  ipcMain.handle('diagnostics-copy', (e) => {
    if (!ctx.fromControl(e) || !lastDiagnosis) return false;
    require('electron').clipboard.writeText(diagnosisText());
    return true;
  });
  ipcMain.handle('diagnostics-save', async (e) => {
    if (!ctx.fromControl(e) || !lastDiagnosis) return { ok: false };
    const r = await dialog.showSaveDialog(ctx.mainWindow, { title: 'Save the diagnostics report', defaultPath: path.join(os.homedir(), `xenon-edge-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, diagnosisText(), { mode: 0o600 });
    return { ok: true, path: r.filePath };
  });
};
