// Xenon-Edge: voice notes for the Voice notes tile.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Records the default microphone only while the user holds a recording open
// (tap to start, tap to stop; ten minutes at most), as 48 kHz mono 16-bit
// WAV in <userData>/voice-notes, with notes.json beside it. While recording
// it reports the elapsed time and the level about ten times a second.
// Playback is served to the panel as edgeline-plugin://kit/voice/<id>.wav.
'use strict';

const fs = require('fs');
const path = require('path');

const RATE = 48000;
const MAX_MS = 10 * 60 * 1000;
const MAX_NOTES = 200;

function wavHeader(dataBytes, rate = RATE) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dataBytes, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(dataBytes, 40);
  return b;
}
// 0..1 from a chunk of s16 samples, on a log scale that suits speech.
function levelOf(buf) {
  const n = Math.floor(buf.length / 2);
  if (!n) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = buf.readInt16LE(i * 2) / 32768; sum += v * v; }
  const db = 20 * Math.log10(Math.sqrt(sum / n) + 1e-9);
  return Math.max(0, Math.min(1, (db + 60) / 50));
}
const validId = (id) => /^v[0-9a-z]{6,20}$/.test(String(id || ''));

function create({ dir, send, spawnFn = require('child_process').spawn, log = () => {}, now = () => Date.now() }) {
  const index = path.join(dir, 'notes.json');
  let notes = [];
  try { notes = JSON.parse(fs.readFileSync(index, 'utf8')).filter((x) => x && validId(x.id)); } catch { /* none yet */ }
  let rec = null; // { id, file, fd, bytes, startedAt, proc, level, timer }

  function save() {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${index}.tmp`, JSON.stringify(notes), { mode: 0o600 });
      fs.renameSync(`${index}.tmp`, index);
    } catch (e) { log(`voice-notes: ${e.message}`); }
  }
  function view() {
    return {
      ok: true,
      recording: rec ? { id: rec.id, ms: now() - rec.startedAt, level: rec.level, max: MAX_MS } : null,
      notes: notes.map((x) => ({ id: x.id, at: x.at, ms: x.ms, name: x.name || '', bytes: x.bytes })),
    };
  }
  const push = () => send(view());

  function finish(keep) {
    if (!rec) return;
    const r = rec; rec = null;
    clearInterval(r.timer);
    try { r.proc.kill('SIGTERM'); } catch { /* gone */ }
    try {
      // The real length goes into the header now that it is known.
      const head = wavHeader(r.bytes);
      fs.writeSync(r.fd, head, 0, 44, 0);
      fs.closeSync(r.fd);
    } catch { /* closed */ }
    const ms = Math.round((r.bytes / 2 / RATE) * 1000);
    if (keep && ms >= 400) {
      notes.unshift({ id: r.id, at: r.startedAt, ms, name: '', bytes: r.bytes + 44 });
      for (const old of notes.splice(MAX_NOTES)) { try { fs.unlinkSync(path.join(dir, `${old.id}.wav`)); } catch { /* gone */ } }
      save();
    } else {
      try { fs.unlinkSync(r.file); } catch { /* gone */ }
    }
    push();
  }

  function start() {
    if (rec) return view();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const id = `v${now().toString(36)}`;
    const file = path.join(dir, `${id}.wav`);
    const fd = fs.openSync(file, 'w', 0o600);
    fs.writeSync(fd, wavHeader(0));
    let proc;
    try {
      proc = spawnFn('pw-record', ['--rate', String(RATE), '--channels', '1', '--format', 's16', '--media-role', 'Communication', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      fs.closeSync(fd); try { fs.unlinkSync(file); } catch { /* gone */ }
      return { ok: false, error: 'pw-record is not installed (PipeWire)' };
    }
    rec = { id, file, fd, bytes: 0, startedAt: now(), proc, level: 0, odd: null };
    const mine = rec;
    proc.stdout.on('data', (d) => {
      if (rec !== mine) return;
      if (mine.odd) { d = Buffer.concat([mine.odd, d]); mine.odd = null; }
      if (d.length % 2) { mine.odd = d.subarray(d.length - 1); d = d.subarray(0, d.length - 1); }
      fs.writeSync(mine.fd, d);
      mine.bytes += d.length;
      mine.level = Math.max(levelOf(d), mine.level * 0.6);
    });
    proc.stderr.on('data', (d) => log(`voice-notes: ${String(d).trim().slice(0, 200)}`));
    proc.on('error', (e) => { if (rec === mine) { finish(false); send({ ...view(), ok: false, error: e.code === 'ENOENT' ? 'pw-record is not installed (PipeWire)' : e.message }); } });
    proc.on('exit', () => { if (rec === mine) finish(true); });
    mine.timer = setInterval(() => {
      if (rec !== mine) return;
      if (now() - mine.startedAt >= MAX_MS) { finish(true); return; }
      push();
      mine.level *= 0.7;
    }, 100);
    push();
    return view();
  }

  function op(a = {}) {
    switch (a.op) {
      case 'get': return view();
      case 'start': return start();
      case 'stop': finish(true); return view();
      case 'cancel': finish(false); return view();
      case 'delete': {
        const it = notes.find((x) => x.id === a.id);
        if (it) { notes = notes.filter((x) => x !== it); try { fs.unlinkSync(path.join(dir, `${it.id}.wav`)); } catch { /* gone */ } save(); push(); }
        return view();
      }
      case 'rename': {
        const it = notes.find((x) => x.id === a.id);
        if (it) { it.name = String(a.name || '').slice(0, 60); save(); push(); }
        return view();
      }
      default: return { ok: false, error: `unknown op ${a.op}` };
    }
  }

  // edgeline-plugin://kit/voice/<id>.wav, with ranges so the player can seek.
  function serve(url, range) {
    const m = /\/voice\/(v[0-9a-z]{6,20})\.wav$/.exec(new URL(url).pathname);
    const it = m && notes.find((x) => x.id === m[1]);
    const file = it && path.join(dir, `${it.id}.wav`);
    if (!file || !fs.existsSync(file)) return { status: 404 };
    const size = fs.statSync(file).size;
    const r = /^bytes=(\d*)-(\d*)$/.exec(range || '');
    if (r && (r[1] || r[2])) {
      const startAt = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
      const end = r[1] && r[2] ? Math.min(size - 1, Number(r[2])) : size - 1;
      if (startAt >= size || startAt > end) return { status: 416, size };
      return { status: 206, file, start: startAt, end, size };
    }
    return { status: 200, file, start: 0, end: size - 1, size };
  }

  return { op, view, serve, stop: () => finish(true), _notes: () => notes };
}

module.exports = { create, wavHeader, levelOf, RATE, MAX_MS };
