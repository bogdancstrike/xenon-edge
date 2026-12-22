// Xenon-Edge: starting, hiding and coming back.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The parts of the app's life that used to make it look as if it "did not
// start", kept free of Electron so they can be tested:
//
//  - Is there anything in the top bar to come back from? Electron creates a
//    tray icon without complaint on a desktop that shows none (GNOME without
//    AppIndicator support), so a created tray proves nothing. Only a status
//    notifier host on the session bus does.
//  - What closing the window should say, given that.
//  - The login entry: which command it runs, and when it has gone stale (it
//    was written by a source checkout and the packaged app now runs, or the
//    program it names is gone).
'use strict';

const WATCHER = 'org.kde.StatusNotifierWatcher';

// gdbus prints "(true,)" or "(false,)".
function parseNameHasOwner(stdout) {
  const m = /\(\s*(true|false)\s*,?\s*\)/.exec(String(stdout || ''));
  return m ? m[1] === 'true' : null;
}

// true / false, or null when it cannot be known (no gdbus, no session bus).
function trayHostPresent(execFile) {
  return new Promise((resolve) => {
    try {
      execFile('gdbus', ['call', '--session', '--dest', 'org.freedesktop.DBus', '--object-path', '/org/freedesktop/DBus',
        '--method', 'org.freedesktop.DBus.NameHasOwner', WATCHER], { timeout: 2500 }, (err, out) => {
        resolve(err ? null : parseNameHasOwner(out));
      });
    } catch {
      resolve(null);
    }
  });
}

// Unknown counts as present: on a desktop where it cannot be asked, the tray
// Electron made is the best information there is.
const hasTray = (trayCreated, host) => !!trayCreated && host !== false;

// What to tell someone whose window just went away but whose app did not.
function closeHint(trayVisible) {
  return trayVisible
    ? { title: 'Xenon-Edge is still running', body: 'It is in the top bar. Quit it from there when you are done.' }
    : {
      title: 'Xenon-Edge is still running',
      body: 'The dashboard keeps going. Open Xenon-Edge again from the app menu to get this window back; Settings has Quit.',
    };
}

// Whether the control window opens when the app starts: 'show', 'hide', or
// 'unless-tray' (hidden, but shown after all when no tray icon turns up).
//   login:  started by the login entry, so nobody asked for a window. It stays
//           away even without a tray: the app menu opens it.
//   hidden: Settings › Start in the tray, for a start by hand. Without a tray
//           that would look like an app that does not start.
//   asked:  the app was opened again while this start was still under way.
function windowAtStart({ login, hidden, asked }) {
  if (asked) return 'show';
  if (login) return 'hide';
  return hidden ? 'unless-tray' : 'show';
}

// ---- the login entry

function autostartEntry(exec) {
  return '[Desktop Entry]\n'
    + 'Type=Application\n'
    + 'Name=Xenon-Edge\n'
    + 'Comment=Picture, touch and a dashboard for the Corsair Xeneon Edge\n'
    + `Exec=${exec}\n`
    + 'Icon=dev.edgeline.Ctl\n'
    // The panel and the display manager both need a moment to settle before
    // DDC detection will find anything.
    + 'X-GNOME-Autostart-Delay=6\n'
    + 'X-GNOME-Autostart-enabled=true\n'
    + 'StartupWMClass=edgeline\n';
}

function autostartExec(text) {
  const m = /^Exec=(.*)$/m.exec(String(text || ''));
  return m ? m[1].trim() : '';
}

// The program an Exec line starts: its first word, quoted or not.
function execTarget(exec) {
  const s = String(exec || '').trim();
  const q = /^"((?:[^"\\]|\\.)*)"/.exec(s);
  if (q) return q[1].replace(/\\(.)/g, '$1');
  return s.split(/\s+/)[0] || '';
}

// A login entry is rewritten when it would start something other than this
// build and either this is the installed app (which then owns the entry: one
// left by a source checkout starts a development Electron that an update can
// break) or the program it names no longer exists.
function autostartStale({ text, wanted, packaged, exists }) {
  const exec = autostartExec(text);
  if (!exec) return true;
  if (exec === wanted) return false;
  if (packaged) return true;
  return !exists(execTarget(exec));
}

module.exports = {
  WATCHER, parseNameHasOwner, trayHostPresent, hasTray, closeHint, windowAtStart,
  autostartEntry, autostartExec, execTarget, autostartStale,
};
