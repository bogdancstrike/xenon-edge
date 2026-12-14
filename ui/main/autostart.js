// Xenon-Edge main process: the entry that starts Xenon-Edge when you log in.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const lifecycle = require('../app-lifecycle');

// Needs nothing from main.js: it only has to be started once.
module.exports = function register() {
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


  return { autostartEnabled, setAutostart, healAutostart };
};
