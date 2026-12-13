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

async function encode(doc, password) {
  const text = JSON.stringify(validate(doc));
  if (Buffer.byteLength(text) > limit) throw Error('Backup exceeds 32 MiB');
  if (password === undefined) return text;
  if (typeof password !== 'string' || password.length < 12) throw Error('Use at least 12 characters');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = await derive(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return JSON.stringify({ kind: kind + '-encrypted', version: 1, salt: salt.toString('hex'),
    iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: data.toString('base64') });
}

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
module.exports = { kind, groups, layout, select, encode, decode, write, limit };
