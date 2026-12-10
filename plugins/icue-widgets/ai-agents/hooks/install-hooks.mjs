#!/usr/bin/env node
// Adds (or with --uninstall removes) the Xenon Edge hook entries in ~/.claude/settings.json.
// A timestamped backup of settings.json is written before any change.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const hookScript = path.join(here, 'xenon-hook.mjs').replace(/\\/g, '/');
const MARK = 'xenon-hook.mjs';
const settingsFile = process.env.CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const uninstall = process.argv.includes('--uninstall');
const dryRun = process.argv.includes('--dry-run');

const command = `node "${hookScript}"`;
const EVENTS = {
  PermissionRequest: { matcher: '*', timeout: 310 },
  Notification: { timeout: 10 },
  Stop: { timeout: 10 },
  UserPromptSubmit: { timeout: 10 },
};

let settings = {};
if (existsSync(settingsFile)) {
  const text = readFileSync(settingsFile, 'utf8');
  try { settings = text.trim() ? JSON.parse(text) : {}; }
  catch (e) { console.error(`Cannot parse ${settingsFile}: ${e.message}. Nothing changed.`); process.exit(1); }
}
settings.hooks = settings.hooks || {};

// strip existing xenon entries (idempotent install / uninstall)
for (const ev of Object.keys(settings.hooks)) {
  const groups = Array.isArray(settings.hooks[ev]) ? settings.hooks[ev] : [];
  const kept = groups
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !String(h.command || '').includes(MARK)) }))
    .filter((g) => g.hooks.length);
  if (kept.length) settings.hooks[ev] = kept; else delete settings.hooks[ev];
}

if (!uninstall) {
  for (const [ev, opt] of Object.entries(EVENTS)) {
    const group = { hooks: [{ type: 'command', command, timeout: opt.timeout }] };
    if (opt.matcher) group.matcher = opt.matcher;
    settings.hooks[ev] = [...(settings.hooks[ev] || []), group];
  }
}
if (!Object.keys(settings.hooks).length) delete settings.hooks;

const out = JSON.stringify(settings, null, 2) + '\n';
if (dryRun) { console.log(out); process.exit(0); }
mkdirSync(path.dirname(settingsFile), { recursive: true });
if (existsSync(settingsFile)) {
  const backup = `${settingsFile}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  copyFileSync(settingsFile, backup);
  console.log(`Backup: ${backup}`);
}
writeFileSync(settingsFile, out);
console.log(uninstall ? `Removed Xenon Edge hooks from ${settingsFile}` : `Installed Xenon Edge hooks (${Object.keys(EVENTS).join(', ')}) into ${settingsFile}`);
console.log('Restart running Claude Code sessions (or run /hooks) for the change to take effect.');
