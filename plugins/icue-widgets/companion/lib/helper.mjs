// Bridge to native/XenonHelper.exe (line-delimited JSON over stdio).
import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const nativeDir = path.join(here, '..', 'native');
const exePath = path.join(nativeDir, 'XenonHelper.exe');

export class NativeHelper extends EventEmitter {
  constructor(log) {
    super();
    this.log = log;
    this.proc = null;
    this.nextId = 1;
    this.pending = new Map();
    this.ready = false;
    this.restarts = 0;
    this.spectrumWanted = null;
  }

  async ensureBuilt() {
    if (existsSync(exePath)) return true;
    this.log.info('Building native helper (first run)...');
    await new Promise((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(nativeDir, 'build-helper.ps1')],
        { windowsHide: true }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
    });
    return existsSync(exePath);
  }

  async start() {
    try {
      await this.ensureBuilt();
    } catch (e) {
      this.log.error('Native helper build failed: ' + e.message);
      return;
    }
    this.spawn();
  }

  spawn() {
    const proc = spawn(exePath, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;
    let buf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.event) {
          if (msg.event === 'ready') {
            this.ready = true;
            if (this.spectrumWanted) this.call('spectrum.start', this.spectrumWanted).catch(() => {});
          }
          this.emit(msg.event, msg);
        } else if (msg.id != null && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error));
        }
      }
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (d) => this.log.debug('[helper] ' + d.trim()));
    proc.on('exit', (code) => {
      this.ready = false;
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('helper exited')); }
      this.pending.clear();
      if (this.stopping) return;
      this.restarts++;
      const delay = Math.min(30000, 1000 * this.restarts);
      this.log.warn(`Native helper exited (${code}); restarting in ${delay}ms`);
      setTimeout(() => this.spawn(), delay);
    });
  }

  call(cmd, args = {}, timeoutMs = 8000) {
    if (!this.proc || !this.ready) return Promise.reject(new Error('native helper not running'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`helper timeout: ${cmd}`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n');
    });
  }

  startSpectrum(bands = 48, fps = 30) {
    this.spectrumWanted = { bands, fps };
    return this.call('spectrum.start', this.spectrumWanted);
  }

  stopSpectrum() {
    this.spectrumWanted = null;
    return this.call('spectrum.stop');
  }

  stop() {
    this.stopping = true;
    try { this.proc?.stdin.end(); } catch {}
    setTimeout(() => { try { this.proc?.kill(); } catch {} }, 1500);
  }
}
