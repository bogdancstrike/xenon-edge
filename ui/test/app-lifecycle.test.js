// Starting, hiding and coming back: the tray that may not be there, and the
// login entry that may have gone stale.
'use strict';
const assert = require('assert');
const L = require('../app-lifecycle');

// ---- is there a tray to come back from?
assert.strictEqual(L.parseNameHasOwner('(true,)\n'), true);
assert.strictEqual(L.parseNameHasOwner('(false,)\n'), false);
assert.strictEqual(L.parseNameHasOwner(''), null);
assert.strictEqual(L.parseNameHasOwner('Error: no bus'), null);

(async () => {
  const calls = [];
  const fake = (out, err) => (cmd, args, opts, cb) => { calls.push([cmd, ...args]); cb(err || null, out); };
  assert.strictEqual(await L.trayHostPresent(fake('(true,)')), true);
  assert.strictEqual(await L.trayHostPresent(fake('(false,)')), false);
  assert.strictEqual(await L.trayHostPresent(fake('', new Error('gdbus: not found'))), null);
  assert.strictEqual(await L.trayHostPresent(() => { throw new Error('spawn failed'); }), null);
  assert.strictEqual(calls[0][0], 'gdbus');
  assert.ok(calls[0].includes('org.kde.StatusNotifierWatcher'), 'asks the bus for the status notifier host');
  assert.ok(calls[0].includes('org.freedesktop.DBus.NameHasOwner'));

  // Electron's Tray object exists even where no icon is shown: only the host
  // decides. Not knowing (no gdbus) trusts the object.
  assert.strictEqual(L.hasTray({}, true), true);
  assert.strictEqual(L.hasTray({}, false), false, 'GNOME without AppIndicator support: no icon');
  assert.strictEqual(L.hasTray({}, null), true);
  assert.strictEqual(L.hasTray(null, true), false);

  // The hint never sends someone to a top bar icon that is not there.
  assert.match(L.closeHint(true).body, /top bar/);
  assert.doesNotMatch(L.closeHint(false).body, /top bar/);
  assert.match(L.closeHint(false).body, /app menu/);

  // ---- the login entry
  const installed = '"/opt/edgeline/edgeline-ui" --hidden';
  const checkout = '"/home/u/dev/xenon-edge/ui/node_modules/electron/dist/electron" "/home/u/dev/xenon-edge/ui" --class=edgeline --hidden';
  const entry = L.autostartEntry(installed);
  assert.match(entry, /^\[Desktop Entry\]\n/);
  assert.match(entry, /^Name=Xenon-Edge$/m);
  assert.strictEqual(L.autostartExec(entry), installed);
  assert.strictEqual(L.autostartExec('[Desktop Entry]\nName=x\n'), '');
  assert.strictEqual(L.execTarget(installed), '/opt/edgeline/edgeline-ui');
  assert.strictEqual(L.execTarget(checkout), '/home/u/dev/xenon-edge/ui/node_modules/electron/dist/electron');
  assert.strictEqual(L.execTarget('edgeline-ui --hidden'), 'edgeline-ui');
  assert.strictEqual(L.execTarget('"/opt/my apps/x" --hidden'), '/opt/my apps/x');

  const all = () => true, none = () => false;
  // The installed app finds an entry left by a source checkout: it takes it
  // over, whether or not that checkout still exists.
  assert.strictEqual(L.autostartStale({ text: L.autostartEntry(checkout), wanted: installed, packaged: true, exists: all }), true);
  assert.strictEqual(L.autostartStale({ text: L.autostartEntry(checkout), wanted: installed, packaged: true, exists: none }), true);
  // Its own entry is left alone.
  assert.strictEqual(L.autostartStale({ text: entry, wanted: installed, packaged: true, exists: all }), false);
  // A checkout does not steal the installed app's entry...
  assert.strictEqual(L.autostartStale({ text: entry, wanted: checkout, packaged: false, exists: all }), false);
  // ...but repairs one that points at a program that is gone,
  assert.strictEqual(L.autostartStale({ text: entry, wanted: checkout, packaged: false, exists: none }), true);
  // and one with no command at all.
  assert.strictEqual(L.autostartStale({ text: '[Desktop Entry]\n', wanted: installed, packaged: false, exists: all }), true);

  // The window at start: never at login, tray or not (this once opened it at
// every login on a desktop without tray icons).
assert.strictEqual(L.windowAtStart({ login: true, hidden: false, asked: false }), 'hide');
assert.strictEqual(L.windowAtStart({ login: true, hidden: true, asked: false }), 'hide');
assert.strictEqual(L.windowAtStart({ login: false, hidden: true, asked: false }), 'unless-tray');
assert.strictEqual(L.windowAtStart({ login: false, hidden: false, asked: false }), 'show');
assert.strictEqual(L.windowAtStart({ login: true, hidden: true, asked: true }), 'show', 'opened by hand meanwhile');
{
  const main = require('fs').readFileSync(require('path').join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /once\('show', \(\) => mainWindow\.maximize\(\)\)/, 'a hidden window is not maximized: that shows it');
}

console.log('app-lifecycle: ok');
})().catch((e) => { console.error(e); process.exit(1); });
