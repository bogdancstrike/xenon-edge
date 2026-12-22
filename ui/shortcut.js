// EdgeLine: the Alt+` shortcut that switches the panel between the desktop
// and the dashboard, installed as a GNOME custom keybinding.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// GNOME already uses Alt+` (Alt+Above_Tab) for "switch windows of an app";
// two bindings on one key means only one fires. Installing removes just that
// Alt variant from switch-group (Super+` keeps working) and remembers the
// original, so turning the shortcut off restores it exactly.
'use strict';

const { execFile } = require('child_process');

const MEDIA_KEYS = 'org.gnome.settings-daemon.plugins.media-keys';
const CUSTOM_SCHEMA = 'org.gnome.settings-daemon.plugins.media-keys.custom-keybinding';
const KB_PATH = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/edgeline-mode/';
const WM_KEYS = 'org.gnome.desktop.wm.keybindings';
const BINDING = '<Alt>grave';
const CONFLICTS = ['<Alt>Above_Tab', '<Alt>grave'];

// gsettings prints string arrays as "['a', 'b']" or "@as []".
function parseStrv(text) {
  const t = String(text || '').trim().replace(/^@as\s*/, '');
  const out = [];
  const re = /'((?:[^'\\]|\\.)*)'/g;
  let m;
  while ((m = re.exec(t))) out.push(m[1].replace(/\\'/g, "'"));
  return out;
}

function formatStrv(list) {
  return `[${list.map((s) => `'${String(s).replace(/'/g, "\\'")}'`).join(', ')}]`;
}

function withPath(list, p) { return list.includes(p) ? list : [...list, p]; }
function withoutPath(list, p) { return list.filter((x) => x !== p); }
function withoutConflicts(list) { return list.filter((x) => !CONFLICTS.includes(x)); }

const run = (args) => new Promise((resolve, reject) =>
  execFile('gsettings', args, { timeout: 4000 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout).trim()))));

// Supported where GNOME's media-keys schema is installed: the environment is
// not a reliable signal (Electron's main process does not always inherit
// XDG_CURRENT_DESKTOP).
async function customBindings() {
  try { return parseStrv(await run(['get', MEDIA_KEYS, 'custom-keybindings'])); } catch { return null; }
}

async function status() {
  const list = await customBindings();
  if (!list) return { supported: false, enabled: false, binding: 'Alt+`' };
  let enabled = false;
  if (list.includes(KB_PATH)) {
    const b = (await run(['get', `${CUSTOM_SCHEMA}:${KB_PATH}`, 'binding'])).replace(/'/g, '');
    enabled = b === BINDING;
  }
  return { supported: true, enabled, binding: 'Alt+`' };
}

// prefs: { get(), set(obj) } persisting { switchGroupOriginal }.
async function enable(command, prefs) {
  const list = await customBindings();
  if (!list) return { ok: false, error: 'Keyboard shortcuts are set up automatically on GNOME only.' };
  await run(['set', `${CUSTOM_SCHEMA}:${KB_PATH}`, 'name', 'EdgeLine: switch desktop / dashboard']);
  await run(['set', `${CUSTOM_SCHEMA}:${KB_PATH}`, 'command', command]);
  await run(['set', `${CUSTOM_SCHEMA}:${KB_PATH}`, 'binding', BINDING]);
  await run(['set', MEDIA_KEYS, 'custom-keybindings', formatStrv(withPath(list, KB_PATH))]);
  const group = parseStrv(await run(['get', WM_KEYS, 'switch-group']));
  const freed = withoutConflicts(group);
  if (freed.length !== group.length) {
    const p = prefs.get();
    if (!p.switchGroupOriginal) prefs.set({ ...p, switchGroupOriginal: group });
    await run(['set', WM_KEYS, 'switch-group', formatStrv(freed)]);
  }
  return { ok: true, ...(await status()) };
}

async function disable(prefs) {
  const list = await customBindings();
  if (!list) return { ok: true, supported: false, enabled: false };
  await run(['set', MEDIA_KEYS, 'custom-keybindings', formatStrv(withoutPath(list, KB_PATH))]);
  for (const k of ['name', 'command', 'binding'])
    await run(['reset', `${CUSTOM_SCHEMA}:${KB_PATH}`, k]).catch(() => {});
  const p = prefs.get();
  if (p.switchGroupOriginal) {
    await run(['set', WM_KEYS, 'switch-group', formatStrv(p.switchGroupOriginal)]);
    const { switchGroupOriginal, ...rest } = p;   // eslint-disable-line no-unused-vars
    // The key is GNOME's again; a note that stays behind says the same thing.
    try { prefs.set(rest); } catch { /* kept */ }
  }
  return { ok: true, ...(await status()) };
}

module.exports = { parseStrv, formatStrv, withPath, withoutPath, withoutConflicts, status, enable, disable, KB_PATH };
