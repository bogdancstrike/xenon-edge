// Xenon-Edge: a settings file on disk.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every JSON file that holds something a person set goes through here, so they
// all behave alike when a disk is full, a file is damaged or a folder is
// read-only:
//   read()   the value, or the fallback when there is no file or it is damaged
//   write()  replaces the whole file in one step, or throws and leaves the old
//            one as it was. Only the owner can read the result.
//   update() read, change, write
// A damaged file is never written over: write() first sets it aside as
// <name>.bad (.bad.1, …). A file that is there but cannot be read is not
// replaced at all: nobody knows what would be lost.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Text into a file, whole or not at all.
function replaceFile(file, data, mode = 0o600) {
  // A settings file kept elsewhere through a link stays a link.
  let real = file;
  try { real = fs.realpathSync(file); } catch { /* not there yet */ }
  const tmp = `${real}.${crypto.randomUUID()}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'wx', mode);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, real);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

// valid(value): whether what was read is the kind of thing this file holds.
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function settingsFile(file, { valid = isObject, indent = 1, log = console.error } = {}) {
  // { state: 'missing' | 'ok' | 'damaged', value }; throws when it cannot be read.
  function load() {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (error) {
      if (error.code === 'ENOENT') return { state: 'missing' };
      throw error;
    }
    try {
      const value = JSON.parse(text);
      if (valid(value)) return { state: 'ok', value };
    } catch { /* damaged */ }
    return { state: 'damaged' };
  }
  function setAside() {
    let bad = `${file}.bad`;
    for (let i = 1; fs.existsSync(bad); i++) bad = `${file}.bad.${i}`;
    fs.renameSync(file, bad);
    log(`[settings] ${path.basename(file)} was damaged; kept as ${path.basename(bad)}`);
  }
  function read(fallback = {}) {
    try {
      const r = load();
      return r.state === 'ok' ? r.value : fallback;
    } catch (error) {
      log(`[settings] could not read ${path.basename(file)}: ${error.message}`);
      return fallback;
    }
  }
  function write(value) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    if (load().state === 'damaged') setAside();
    replaceFile(file, JSON.stringify(value, null, indent));
  }
  return { file, read, write, update: (change, fallback) => { const next = change(read(fallback)); write(next); return next; } };
}

module.exports = { settingsFile, replaceFile };
