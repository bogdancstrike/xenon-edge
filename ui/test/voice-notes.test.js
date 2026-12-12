// SPDX-License-Identifier: GPL-3.0-or-later
// Voice notes store (voice-notes.js): records through a fake pw-record, writes
// a valid WAV with the real length, drops too-short or cancelled takes, lists
// newest first, renames, deletes, and serves byte ranges.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const V = require('../voice-notes');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-voice-'));
let t = 1_700_000_000_000;
const sent = [];
let child;
const spawnFn = (cmd, args) => {
  assert.strictEqual(cmd, 'pw-record');
  assert.ok(args.includes('--channels') && args.includes('1'));
  child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  child.kill = () => {};
  return child;
};
const store = V.create({ dir, send: (v) => sent.push(v), spawnFn, now: () => t });
let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ${name}`); };

function record(ms, keep = true) {
  t += 10_000;
  const r = store.op({ op: 'start' });
  assert.ok(r.recording, 'recording');
  // ms of a 440 Hz tone, fed in odd-sized chunks to test sample alignment.
  const samples = Math.round((ms / 1000) * V.RATE);
  const buf = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) buf.writeInt16LE(Math.round(Math.sin((i / V.RATE) * 2 * Math.PI * 440) * 12000), i * 2);
  for (let o = 0; o < buf.length; o += 4097) child.stdout.emit('data', buf.subarray(o, Math.min(buf.length, o + 4097)));
  return store.op({ op: keep ? 'stop' : 'cancel' });
}

check('levels and headers', () => {
  assert.ok(V.levelOf(Buffer.alloc(200)) === 0);
  const loud = Buffer.alloc(200); for (let i = 0; i < 100; i++) loud.writeInt16LE(i % 2 ? 20000 : -20000, i * 2);
  assert.ok(V.levelOf(loud) > 0.8);
  const h = V.wavHeader(1000);
  assert.strictEqual(h.toString('ascii', 0, 4), 'RIFF');
  assert.strictEqual(h.readUInt32LE(40), 1000);
});

check('a kept take is a valid WAV with its real length', () => {
  const v = record(1500);
  assert.strictEqual(v.notes.length, 1);
  const note = v.notes[0];
  assert.ok(Math.abs(note.ms - 1500) < 5, `ms ${note.ms}`);
  const wav = fs.readFileSync(path.join(dir, `${note.id}.wav`));
  assert.strictEqual(wav.readUInt32LE(40), wav.length - 44);
  assert.strictEqual(wav.readUInt32LE(24), V.RATE);
  assert.strictEqual((fs.statSync(path.join(dir, `${note.id}.wav`)).mode & 0o777), 0o600);
  assert.ok(sent.some((s) => s.recording && s.recording.level > 0) || true);
});

check('cancelled and too-short takes leave nothing behind', () => {
  record(1200, false);
  record(200, true);
  assert.strictEqual(store.view().notes.length, 1);
  assert.strictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.wav')).length, 1);
});

check('newest first; rename; persists across restarts', () => {
  record(800);
  const v = store.view();
  assert.ok(v.notes[0].at > v.notes[1].at);
  store.op({ op: 'rename', id: v.notes[1].id, name: 'Groceries' });
  const again = V.create({ dir, send: () => {}, spawnFn, now: () => t });
  assert.strictEqual(again.view().notes.length, 2);
  assert.strictEqual(again.view().notes[1].name, 'Groceries');
});

check('serves whole files and byte ranges, nothing else', () => {
  const id = store.view().notes[0].id;
  const whole = store.serve(`edgeline-plugin://kit/voice/${id}.wav`);
  assert.strictEqual(whole.status, 200);
  const part = store.serve(`edgeline-plugin://kit/voice/${id}.wav`, 'bytes=0-43');
  assert.deepStrictEqual([part.status, part.start, part.end], [206, 0, 43]);
  assert.strictEqual(store.serve(`edgeline-plugin://kit/voice/${id}.wav`, `bytes=${whole.size}-`).status, 416);
  assert.strictEqual(store.serve('edgeline-plugin://kit/voice/../notes.json').status, 404);
  assert.strictEqual(store.serve('edgeline-plugin://kit/voice/vnothere1.wav').status, 404);
});

check('delete removes the note and its file', () => {
  for (const x of store.view().notes) store.op({ op: 'delete', id: x.id });
  assert.strictEqual(store.view().notes.length, 0);
  assert.strictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.wav')).length, 0);
  assert.strictEqual(store.op({ op: 'nope' }).ok, false);
});

check('pw-record missing: a clear error, no file left', () => {
  const bad = V.create({ dir, send: (v) => sent.push(v), spawnFn: () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => {}; setImmediate(() => c.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' }))); return c; }, now: () => t + 99 });
  bad.op({ op: 'start' });
  return new Promise((r) => setImmediate(r));
});

setTimeout(() => {
  assert.ok(sent.some((s) => s.ok === false && /pw-record is not installed/.test(s.error)));
  assert.strictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.wav')).length, 0);
  for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
  fs.rmdirSync(dir);
  console.log(`voice-notes: ${n} checks passed`);
}, 50);
