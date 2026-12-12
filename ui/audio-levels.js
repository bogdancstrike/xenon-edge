// Xenon-Edge: what the speakers (or the microphone) sound like, for the
// visualizer tiles. SPDX-License-Identifier: GPL-3.0-or-later
//
// pw-record reads the monitor of the default output (what is playing) or the
// default microphone as 16-bit mono. Every 33 ms the newest 2048 samples go
// through a Hann window and an FFT into 64 log-spaced bands, 30 Hz to 11 kHz,
// with an automatic gain, plus a 128-point waveform, the loudness and a beat
// flag. Runs only while a tile asks for it; stops three seconds after the
// last one lets go. Nothing is recorded or kept.
'use strict';

const { spawn } = require('child_process');

const RATE = 24000;
const N = 2048;
const BANDS = 64;
const WAVE = 128;

// ------------------------------------------------------------------ the maths

// In-place radix-2 FFT of re/im (length a power of two).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// The bin ranges of `bands` log-spaced bands between lo and hi Hz; every band
// has at least one bin of its own, so the bass is not one bar copied.
function bandEdges(bands = BANDS, rate = RATE, n = N, lo = 30, hi = 11000) {
  const binHz = rate / n;
  hi = Math.min(hi, rate * 0.46);
  const edges = [];
  let prev = Math.max(1, Math.floor(lo / binHz));
  for (let i = 1; i <= bands; i++) {
    const f = lo * Math.pow(hi / lo, i / bands);
    let b = Math.round(f / binHz);
    if (b <= prev) b = prev + 1;
    edges.push([prev, Math.min(b, n / 2)]);
    prev = b;
  }
  return edges;
}

const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));

// One frame: samples (Float32/64, -1..1, length N) → { bands 0..1, wave -1..1,
// rms 0..1 }. `state` keeps the gain, the smoothing and the beat history.
function analyse(samples, state, edges = state.edges || (state.edges = bandEdges())) {
  const re = new Float64Array(N), im = new Float64Array(N);
  let sum = 0;
  for (let i = 0; i < N; i++) { const v = samples[i] || 0; re[i] = v * HANN[i]; sum += v * v; }
  const rms = Math.sqrt(sum / N);
  fft(re, im);
  const raw = new Float64Array(edges.length);
  for (let b = 0; b < edges.length; b++) {
    const [s, e] = edges[b];
    let m = 0;
    for (let k = s; k < e; k++) m = Math.max(m, Math.hypot(re[k], im[k]));
    // Higher bands carry less energy: lift them a little so the treble moves.
    raw[b] = m * (1 + (b / edges.length) * 2.5);
  }
  // Automatic gain: follow the loudest band, fall slowly, never divide by ~0.
  const peak = Math.max(...raw);
  state.gain = Math.max(peak, (state.gain || 0) * 0.995, 2);
  const prev = state.prev || new Float64Array(edges.length);
  const bands = new Array(edges.length);
  for (let b = 0; b < edges.length; b++) {
    const v = Math.pow(Math.min(1, raw[b] / state.gain), 0.7);
    // Fast up, slow down, as a meter falls.
    const sm = v > prev[b] ? v : prev[b] * 0.82 + v * 0.18;
    prev[b] = sm;
    bands[b] = Math.round(sm * 1000) / 1000;
  }
  state.prev = prev;
  // A beat: the bass louder than 1.45× its recent average, at most every 180 ms.
  const bass = bands.slice(0, 6).reduce((a, v) => a + v, 0) / 6;
  state.bassAvg = state.bassAvg == null ? bass : state.bassAvg * 0.93 + bass * 0.07;
  const now = state.now ? state.now() : Date.now();
  const beat = rms > 0.004 && bass > 0.18 && bass > state.bassAvg * 1.45 && now - (state.lastBeat || 0) > 180;
  if (beat) state.lastBeat = now;
  const wave = new Array(WAVE);
  const step = N / WAVE;
  for (let i = 0; i < WAVE; i++) wave[i] = Math.round((samples[Math.floor(i * step)] || 0) * 1000) / 1000;
  return { bands, wave, rms: Math.round(Math.min(1, rms * 3) * 1000) / 1000, beat, silent: rms < 0.002 };
}

// ------------------------------------------------------------- the recorder

function create({ send, spawnFn = spawn, log = () => {} } = {}) {
  let proc = null, timer = null, stopTimer = null, source = 'output';
  let ring = new Float32Array(N), filled = 0, carry = null;
  const state = {};
  let failed = '';
  const users = new Map(); // id → { source, at }

  function onData(chunk) {
    let buf = carry ? Buffer.concat([carry, chunk]) : chunk;
    const whole = buf.length - (buf.length % 2);
    carry = whole < buf.length ? buf.subarray(whole) : null;
    const n = whole / 2;
    if (!n) return;
    if (n >= N) {
      for (let i = 0; i < N; i++) ring[i] = buf.readInt16LE((n - N + i) * 2) / 32768;
    } else {
      ring.copyWithin(0, n);
      for (let i = 0; i < n; i++) ring[N - n + i] = buf.readInt16LE(i * 2) / 32768;
    }
    filled = Math.min(N, filled + n);
  }

  function start() {
    if (proc) return;
    failed = '';
    const args = ['--rate', String(RATE), '--channels', '1', '--format', 's16', '--latency', '20ms'];
    // The monitor of the default output; or the default microphone.
    if (source === 'output') args.unshift('-P', '{ stream.capture.sink = true }');
    args.push('-');
    // One frame timer, however often the recorder restarts.
    if (!timer) timer = setInterval(tick, 33);
    let child;
    try {
      child = spawnFn('pw-record', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { failed = 'pw-record is not installed (PipeWire)'; return; }
    proc = child;
    child.stdout.on('data', (d) => { if (proc === child) onData(d); });
    child.stderr.on('data', (d) => log(`audio-levels: ${String(d).trim().slice(0, 200)}`));
    // A recorder that was replaced (the source changed) must not touch its successor.
    child.on('error', (e) => { if (proc !== child) return; failed = e.code === 'ENOENT' ? 'pw-record is not installed (PipeWire)' : e.message; proc = null; });
    child.on('exit', () => {
      if (proc !== child) return;
      proc = null;
      // The default output changed, or PipeWire restarted: try again shortly.
      if (users.size && !failed) setTimeout(() => { if (users.size && !proc) start(); }, 1500);
    });
  }
  function stop() {
    clearInterval(timer); timer = null;
    if (proc) { try { proc.kill('SIGTERM'); } catch { /* gone */ } }
    proc = null; filled = 0; ring = new Float32Array(N); carry = null;
    for (const k of Object.keys(state)) delete state[k];
  }
  function tick() {
    if (failed) { send({ ok: false, error: failed, source }); return; }
    if (!filled) { send({ ok: true, source, bands: new Array(BANDS).fill(0), wave: new Array(WAVE).fill(0), rms: 0, beat: false, silent: true }); return; }
    send({ ok: true, source, ...analyse(ring, state) });
  }
  // A tile says it is showing (on) or gone (off); `source` output|mic.
  function want(id, on, src) {
    if (on) users.set(id, { source: src === 'mic' ? 'mic' : 'output', at: Date.now() });
    else users.delete(id);
    clearTimeout(stopTimer);
    if (!users.size) { stopTimer = setTimeout(stop, 3000); return; }
    // The microphone wins only when every tile asks for it.
    const next = [...users.values()].every((u) => u.source === 'mic') ? 'mic' : 'output';
    if (next !== source) { source = next; stop(); }
    start();
  }
  return { want, stop, get running() { return !!proc; }, get users() { return users.size; } };
}

module.exports = { create, analyse, fft, bandEdges, RATE, N, BANDS, WAVE };
