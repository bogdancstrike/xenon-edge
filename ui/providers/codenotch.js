// EdgeLine: the Codenotch provider. Runs the Codenotch worker (the same one the
// GNOME extension runs) and republishes its secret-free JSON snapshot.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One backend for the extension and the panel: the installed worker is used
// when present (/usr/lib/codenotch), so settings, cache and locks are shared.
// The worker throttles provider HTTP itself; this only decides how often its
// ~15 ms local scan runs. Disabled providers are never read (the worker checks
// enablement before touching credentials).
'use strict';

const { EventEmitter } = require('events');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const INSTALLED = '/usr/lib/codenotch/codenotch-worker';
const SETTABLE = new Set(['widgets', 'clock24', 'clockSeconds', 'dateStyle', 'weatherUnits', 'textContrast', 'quotaDisplay',
  'forecast', 'pollSeconds', 'idlePollSeconds', 'ringOrder', 'watchThreshold', 'criticalThreshold', 'bandStyle', 'demo',
  'autoContinueMinutes', 'autoContinuePrompt', 'usageHistory', 'weeklyRing', 'pinnedWindows']);
const ID = /^[a-z0-9][a-z0-9:._-]{0,63}$/;
const SESSION = /^[A-Za-z0-9._-]{1,40}#[A-Za-z0-9._:/@-]{1,200}$/;

function bundledWorker() {
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'codenotch', 'codenotch-worker'),
    // Packaged, the worker is unpacked next to app.asar: python3 cannot read
    // inside the archive.
    path.join(__dirname, '..', 'vendor', 'codenotch-backend', 'codenotch-worker').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`),
  ].filter(Boolean);
  return candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || '';
}

class CodenotchProvider extends EventEmitter {
  constructor(opts = {}) {
    super();
    this.log = opts.log || (() => {});
    this.workerOverride = opts.worker || process.env.EDGELINE_CODENOTCH_WORKER || '';
    this.intervalMs = opts.intervalMs || 20000;
    this.data = null;
    this.error = '';
    this.at = 0;
    this.running = false;
    this.timer = null;
    this.started = false;
    this.queue = Promise.resolve();
  }

  worker() {
    if (this.workerOverride) return { path: this.workerOverride, source: 'custom' };
    if (fs.existsSync(INSTALLED)) return { path: INSTALLED, source: 'installed' };
    const b = bundledWorker();
    return b ? { path: b, source: 'bundled' } : { path: '', source: 'missing' };
  }

  // Worker runs are serialised: the worker has its own locks, but there is no
  // point in two scans racing each other.
  run(args, timeoutMs = 45000) {
    const w = this.worker();
    if (!w.path) return Promise.reject(new Error('The Codenotch worker is not installed.'));
    const job = () => new Promise((resolve, reject) => {
      const python = w.source === 'bundled';
      const cmd = python ? 'python3' : w.path;
      const argv = python ? [w.path, ...args] : args;
      execFile(cmd, argv, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } },
        (err, stdout, stderr) => {
          if (err) { reject(new Error((stderr || err.message || 'worker failed').toString().trim().split('\n').pop())); return; }
          resolve(stdout.toString());
        });
    });
    const p = this.queue.then(job, job);
    this.queue = p.catch(() => {});
    return p;
  }

  async scan(extra = []) {
    if (this.running && !extra.length) return this.data;
    this.running = true;
    try {
      const out = await this.run(['--snapshot', ...extra]);
      this.data = JSON.parse(out);
      this.error = '';
      this.at = Date.now();
    } catch (e) {
      // The last real snapshot stays; the error says why it is not newer.
      this.error = e.message;
      this.log(`scan: ${e.message}`);
    } finally {
      this.running = false;
    }
    this.emit('state', this.snapshot());
    return this.data;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.scan();
    this.timer = setInterval(() => this.scan(), this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    this.started = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  snapshot() {
    const w = this.worker();
    return { ...(this.data || {}), ready: !!this.data, error: this.error, at: this.at, worker: w.source, workerPath: w.path };
  }

  async act(action, params = {}) {
    const p = params || {};
    switch (action) {
      case 'codenotch.state':
        if (!this.data && !this.running) await this.scan();
        return this.snapshot();
      case 'codenotch.refresh':
        await this.scan();
        return this.snapshot();
      case 'codenotch.widgets':
        await this.run(['--widgets']).catch(() => {});
        await this.scan();
        return this.snapshot();
      case 'codenotch.autoContinue': {
        const key = String(p.key || '');
        if (!SESSION.test(key)) throw new Error('bad session key');
        await this.run(['--auto-continue', key, p.on ? 'on' : 'off']);
        await this.scan();
        return this.snapshot();
      }
      case 'codenotch.enable':
      case 'codenotch.disable': {
        const id = String(p.id || '');
        if (!ID.test(id)) throw new Error('bad provider id');
        await this.run([action === 'codenotch.enable' ? '--enable' : '--disable', id]);
        await this.scan();
        return this.snapshot();
      }
      case 'codenotch.set': {
        const key = String(p.key || '');
        if (!SETTABLE.has(key)) throw new Error(`setting "${key}" cannot be changed from the panel`);
        await this.run(['--set', key, JSON.stringify(p.value === undefined ? null : p.value)]);
        await this.scan();
        return this.snapshot();
      }
      case 'codenotch.search': {
        const place = String(p.place || '').trim().slice(0, 80);
        if (!place) return [];
        const out = await this.run(['--search', place], 20000);
        try { return JSON.parse(out).results || []; } catch { return []; }
      }
      case 'codenotch.location': {
        // {} clears it; otherwise a search result: label, latitude, longitude.
        const loc = p.location && typeof p.location === 'object' ? p.location : {};
        const label = String(loc.label || loc.name || '').slice(0, 120);
        const clean = label ? { label, latitude: Number(loc.latitude), longitude: Number(loc.longitude) } : {};
        if (label && !(Number.isFinite(clean.latitude) && Number.isFinite(clean.longitude))) throw new Error('bad coordinates');
        await this.run(['--location', JSON.stringify(clean)]);
        await this.run(['--widgets']).catch(() => {});
        await this.scan();
        return this.snapshot();
      }
      case 'codenotch.info': {
        const out = await this.run(['--info'], 15000);
        try { return JSON.parse(out); } catch { return { text: out }; }
      }
      default:
        throw new Error(`unknown action ${action}`);
    }
  }
}

module.exports = { CodenotchProvider, SETTABLE };
