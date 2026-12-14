// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const derive = require('node:util').promisify(crypto.scrypt);
const kind = 'xenon-edge-settings';
const limit = 32 * 1024 * 1024;
const groups = {
  app: 'Interface', panel: 'Panel', pages: 'Pages and profiles', pet: 'Pet',
  pluginData: 'Plugin data', pluginsOn: 'Enabled plugins', snapshots: 'Picture snapshots', agent: 'Hardware settings',
};
function validate(doc) {
  if (doc?.kind !== kind || ![1, 2].includes(doc.version)) throw Error('Unsupported settings file');
  for (const key of Object.keys(groups)) {
    if (doc[key] != null && (typeof doc[key] !== 'object' || Array.isArray(doc[key]))) throw Error('Invalid ' + groups[key]);
  }
  if (doc.pages && !Array.isArray(doc.pages.pages)) throw Error('Invalid pages');
  if (doc.pluginData && Object.values(doc.pluginData).some((v) => !v || typeof v !== 'object' || JSON.stringify(v).length > 4194304))
    throw Error('Invalid or oversized plugin data');
  return doc;
}
function select(doc, keys) {
  const out = { kind, version: 2, exportedAt: doc.exportedAt, appVersion: doc.appVersion };
  for (const key of Object.keys(groups)) {
    if (keys.includes(key) && doc[key]) out[key] = doc[key];
  }
  if (out.pet && doc.petState) out.petState = doc.petState;
  if (!Object.keys(groups).some((key) => out[key])) throw Error('Select at least one section');
  return out;
}

// An allowlist keeps free text, URLs, credentials and plugin state out of a
// shareable layout, including properties introduced by future widgets.
function layout(doc) {
  const out = select(doc, ['pages']);
  const pages = doc.pages.pages.map((p, index) => {
    const id = 'page-' + (index + 1);
    const tiles = p.tiles.map((t, i) => ({
      id: id + '-' + (i + 1), plugin: t.plugin, x: t.x, y: t.y, w: t.w, h: t.h, props: {},
    }));
    return { id, name: 'Page ' + (index + 1), layout: p.layout, grid: { cols: p.grid.cols, rows: p.grid.rows }, tiles };
  });
  out.pages = { active: pages[0]?.id, pages, profiles: [], version: doc.pages.version };
  return out;
}

// What a backup holds that should not leave the machine by accident.
// A setting named like a credential is one whatever it holds. A web address
// is one too: a private calendar link or a webhook is a password in the shape
// of a URL, and nothing in the address says which kind it is. Both are found
// by name and shape, not from a list of widgets, so a widget or plugin added
// later is covered without anyone remembering to add it here.
const SECRET_WORDS = new Set(['password', 'passphrase', 'passwd', 'pass', 'pin', 'secret', 'token', 'auth', 'authorization',
  'bearer', 'cookie', 'cookies', 'credential', 'credentials', 'header', 'headers', 'webhook', 'ssid', 'apikey']);
// By whole words of the name (apiKey is "api key"), so "author" is not "auth".
function secretName(key) {
  const words = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => SECRET_WORDS.has(w))) return true;
  return words.includes('key') && (words.length === 1 || words.some((w) => ['api', 'private', 'access', 'secret'].includes(w)));
}
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/i;
const holds = (value, test) => typeof value === 'string' ? test(value)
  : Array.isArray(value) ? value.some((v) => holds(v, test))
  : value && typeof value === 'object' ? Object.values(value).some((v) => holds(v, test)) : false;
function sensitive(key, value) {
  // A switch or a number is a choice, not a credential, whatever its name.
  if (value == null || value === '' || typeof value === 'boolean' || typeof value === 'number') return null;
  if (secretName(key)) return 'secret';
  return holds(value, (text) => ADDRESS.test(text)) ? 'address' : null;
}
// Walks every tile's settings, wherever pages keep them (the pages, and the
// pages inside profiles). With `strip` the sensitive ones are emptied.
function walkProps(node, found, strip) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const item of node) walkProps(item, found, strip); return; }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'props' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [name, held] of Object.entries(value)) {
        const what = sensitive(name, held);
        if (!what) continue;
        found[what === 'secret' ? 'secrets' : 'addresses']++;
        if (strip) value[name] = Array.isArray(held) ? [] : typeof held === 'object' ? {} : '';
      }
    } else walkProps(value, found, strip);
  }
}
// What a full export would carry: counted, nothing changed.
function scan(doc) {
  const found = { secrets: 0, addresses: 0, plugins: Object.keys(doc.pluginData || {}).length };
  walkProps(doc.pages, found, false);
  return found;
}
// A copy for keeping somewhere less private than this machine: sensitive
// tile settings emptied (the tile stays, and asks to be set up again), and
// plugins' own stores left out whole, since what they hold (sign-in tokens,
// notes) cannot be told apart from here. `left` says what was taken out.
function redact(doc) {
  const out = structuredClone(doc);
  const left = { secrets: 0, addresses: 0, plugins: Object.keys(out.pluginData || {}).length };
  walkProps(out.pages, left, true);
  delete out.pluginData;
  return { doc: out, left };
}

function encode(doc) {
  const text = JSON.stringify(validate(doc), null, 2);
  if (Buffer.byteLength(text) > limit) throw Error('Backup exceeds 32 MiB');
  return text;
}

// Read compatibility with the earlier encrypted backup format.
async function decode(text, password) {
  if (Buffer.byteLength(text) > 2 * limit) throw Error('File too large');
  const doc = JSON.parse(text);
  if (doc?.kind !== kind + '-encrypted') return validate(doc);
  if (doc.version !== 1) throw Error('Unsupported encryption version');
  try {
    const key = await derive(password, Buffer.from(doc.salt, 'hex'), 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(doc.iv, 'hex'), { authTagLength: 16 });
    cipher.setAuthTag(Buffer.from(doc.tag, 'hex'));
    const bytes = Buffer.concat([cipher.update(Buffer.from(doc.data, 'base64')), cipher.final()]);
    if (bytes.length > limit) throw Error();
    return validate(JSON.parse(bytes.toString('utf8')));
  } catch { throw Error('Incorrect passphrase or damaged backup'); }
}

function write(file, text) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}
module.exports = { kind, groups, layout, select, scan, redact, sensitive, encode, decode, write, limit };
