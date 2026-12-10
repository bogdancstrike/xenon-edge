// OpenCode source: ~/.local/share/opencode/storage/{session,message,part} JSON files,
// or (newer versions) the SQLite database opencode.db via node:sqlite when available.
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';

const DAY = 86400000;
function projectName(cwd) { return String(cwd || '').split(/[\\/]+/).filter(Boolean).slice(-2).join('/'); }
function short(s, n = 110) { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

export class OpenCodeSource {
  constructor(getCfg, log) {
    this.getCfg = getCfg;
    this.log = log;
    this.sessions = new Map();
    this.msgCache = new Map(); // file -> { mtime, msg }
    this.found = false;
    this.onChange = null;
  }

  start() {
    if (!this.getCfg().enabled) return;
    const tick = () => this.scan().catch((e) => this.log.debug('opencode scan: ' + e.message));
    tick();
    this.timer = setInterval(tick, 8000);
  }
  stop() { clearInterval(this.timer); }

  async scan() {
    const dir = this.getCfg().dir;
    const storage = path.join(dir, 'storage');
    const db = path.join(dir, 'opencode.db');
    const before = JSON.stringify([...this.sessions.values()].map((s) => [s.id, s.lastActivity, s.tokens.total]));
    if (fs.existsSync(path.join(storage, 'session'))) { this.found = true; await this.scanJson(storage); }
    else if (fs.existsSync(db)) { this.found = true; await this.scanSqlite(db); }
    else { this.found = false; return; }
    const after = JSON.stringify([...this.sessions.values()].map((s) => [s.id, s.lastActivity, s.tokens.total]));
    if (before !== after && this.onChange) this.onChange();
  }

  async scanJson(storage) {
    const cutoff = Date.now() - 8 * DAY;
    const sessRoot = path.join(storage, 'session');
    let projects; try { projects = await fsp.readdir(sessRoot); } catch { return; }
    for (const proj of projects) {
      let files; try { files = await fsp.readdir(path.join(sessRoot, proj)); } catch { continue; }
      for (const f of files) {
        if (!f.endsWith('.json')) continue;
        const full = path.join(sessRoot, proj, f);
        let st; try { st = await fsp.stat(full); } catch { continue; }
        let info; try { info = JSON.parse(await fsp.readFile(full, 'utf8')); } catch { continue; }
        const updated = info.time?.updated || st.mtimeMs;
        if (updated < cutoff) continue;
        const msgs = await this.readMessages(path.join(storage, 'message', info.id));
        await this.applySession(info, msgs, (msgId) => this.readParts(path.join(storage, 'part', msgId)));
      }
    }
  }

  async readMessages(dir) {
    let files; try { files = await fsp.readdir(dir); } catch { return []; }
    const out = [];
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      const full = path.join(dir, f);
      let st; try { st = await fsp.stat(full); } catch { continue; }
      const c = this.msgCache.get(full);
      if (c && c.mtime === st.mtimeMs) { out.push(c.msg); continue; }
      try { const msg = JSON.parse(await fsp.readFile(full, 'utf8')); this.msgCache.set(full, { mtime: st.mtimeMs, msg }); out.push(msg); } catch {}
    }
    return out;
  }

  async readParts(dir) {
    let files; try { files = await fsp.readdir(dir); } catch { return []; }
    const out = [];
    for (const f of files.sort()) { try { out.push(JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'))); } catch {} }
    return out;
  }

  async scanSqlite(file) {
    let DatabaseSync;
    try { ({ DatabaseSync } = await import('node:sqlite')); } catch { this.log.debug('node:sqlite unavailable'); return; }
    let db;
    try {
      db = new DatabaseSync(file, { readOnly: true });
      const rows = (sql) => { try { return db.prepare(sql).all(); } catch { return []; } };
      const parse = (r) => { if (r.data) { try { return { ...JSON.parse(r.data), id: r.id || JSON.parse(r.data).id }; } catch {} } return r; };
      const cutoff = Date.now() - 8 * DAY;
      const sessions = rows('SELECT * FROM session').map(parse).filter((s) => (s.time?.updated || s.time_updated || Date.now()) >= cutoff);
      for (const s of sessions) {
        const msgs = rows(`SELECT * FROM message WHERE session_id = '${String(s.id).replace(/'/g, "''")}'`).map(parse);
        const partsFor = async (msgId) => rows(`SELECT * FROM part WHERE message_id = '${String(msgId).replace(/'/g, "''")}'`).map(parse);
        await this.applySession(s, msgs, partsFor);
      }
    } catch (e) { this.log.debug('opencode sqlite: ' + e.message); }
    finally { try { db?.close(); } catch {} }
  }

  async applySession(info, msgs, partsFor) {
    const s = {
      id: info.id, title: info.title || null, cwd: info.directory || info.path?.cwd || null,
      startedAt: info.time?.created || null, lastActivity: info.time?.updated || 0, model: null,
      tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0 }, cost: 0, records: [], working: false, task: null,
    };
    let latest = null;
    for (const m of msgs) {
      const t = m.time?.created || 0;
      if (t > s.lastActivity) s.lastActivity = t;
      if (m.role !== 'assistant') continue;
      const tk = m.tokens || {};
      const input = tk.input || 0, output = (tk.output || 0) + (tk.reasoning || 0), cr = tk.cache?.read || 0, cw = tk.cache?.write || 0;
      s.tokens.input += input; s.tokens.output += output; s.tokens.cacheRead += cr; s.tokens.cacheWrite += cw;
      s.cost += Number(m.cost) || 0;
      s.records.push({ ts: t, tokens: input + output + cw, cost: Number(m.cost) || 0 });
      if (!latest || t > (latest.time?.created || 0)) latest = m;
    }
    s.tokens.total = s.tokens.input + s.tokens.output + s.tokens.cacheRead + s.tokens.cacheWrite;
    if (latest) {
      s.model = latest.modelID || null;
      s.working = !latest.time?.completed && Date.now() - (latest.time?.created || 0) < 15 * 60000;
      if (!s.cwd) s.cwd = latest.path?.cwd || null;
      if (s.working) {
        try {
          const parts = await partsFor(latest.id);
          const tool = parts.filter((p) => p.type === 'tool').pop();
          if (tool) s.task = { tool: tool.tool, summary: short(tool.state?.title || tool.state?.input?.command || tool.state?.input?.filePath || tool.tool, 100) };
        } catch {}
      }
    }
    this.sessions.set(s.id, s);
  }

  sessionViews(now) {
    const out = [];
    for (const s of this.sessions.values()) {
      const since = now - (s.lastActivity || 0);
      const status = s.working ? 'working' : since < 30 * 60000 ? 'waiting' : since < 3 * 3600000 ? 'idle' : 'ended';
      out.push({
        id: 'opencode:' + s.id, agent: 'opencode', title: s.title || projectName(s.cwd) || 'OpenCode session', project: projectName(s.cwd), cwd: s.cwd,
        branch: null, model: s.model, status, alive: null, startedAt: s.startedAt, lastActivity: s.lastActivity,
        task: s.task, todos: null, tokens: s.tokens, cost: Math.round(s.cost * 1e4) / 1e4, subagents: 0, runningTools: 0,
      });
    }
    return out;
  }

  todayRecords(now) { const d = new Date(now); d.setHours(0, 0, 0, 0); const t0 = d.getTime(); return [...this.sessions.values()].flatMap((s) => s.records.filter((r) => r.ts >= t0)); }
  todayTokens(now) { return this.todayRecords(now).reduce((a, r) => a + r.tokens, 0); }
  todayCost(now) { return this.todayRecords(now).reduce((a, r) => a + r.cost, 0); }
}
