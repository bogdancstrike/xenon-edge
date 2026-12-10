// OpenAI Codex CLI source: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
import fsp from 'node:fs/promises';
import path from 'node:path';

const DAY = 86400000;

function short(s, n = 110) {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function projectName(cwd) {
  const parts = String(cwd || '').split(/[\\/]+/).filter(Boolean);
  return parts.slice(-2).join('/');
}

export function describeCodexCall(name, argsRaw) {
  let args = argsRaw;
  if (typeof argsRaw === 'string') { try { args = JSON.parse(argsRaw); } catch { args = { raw: argsRaw }; } }
  args = args || {};
  if (name === 'shell' || name === 'exec_command' || name === 'local_shell') {
    const cmd = Array.isArray(args.command) ? args.command.slice(-1)[0] : (args.command || args.cmd || '');
    return short(cmd, 90);
  }
  if (name === 'apply_patch') {
    const m = /\*\*\* (?:Update|Add|Delete) File: (.+)/.exec(String(args.input || args.patch || args.raw || ''));
    return m ? `Patch ${m[1].split(/[\\/]/).pop()}` : 'Apply patch';
  }
  if (name === 'update_plan') return 'Update plan';
  return name || 'tool';
}

export class CodexSource {
  constructor(getCfg, log) {
    this.getCfg = getCfg;
    this.log = log;
    this.files = new Map();
    this.sessions = new Map();
    this.records = []; // { ts, tokens, cost }
    this.found = false;
    this.limits = null;
    this.onChange = null;
  }

  start() {
    if (!this.getCfg().enabled) return;
    const tick = () => this.scan().catch((e) => this.log.debug('codex scan: ' + e.message));
    tick();
    this.timer = setInterval(tick, 5000);
  }
  stop() { clearInterval(this.timer); }

  async scan() {
    const root = path.join(this.getCfg().dir, 'sessions');
    try { await fsp.access(root); } catch { this.found = false; return; }
    this.found = true;
    const cutoff = Date.now() - 8 * DAY;
    const files = [];
    const walk = async (dir, depth) => {
      let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        const full = path.join(dir, e.name);
        if (e.isDirectory() && depth < 4) await walk(full, depth + 1);
        else if (e.isFile() && /^rollout-.*\.jsonl$/.test(e.name)) files.push(full);
      }
    };
    await walk(root, 0);
    let changed = false;
    for (const f of files) {
      let st; try { st = await fsp.stat(f); } catch { continue; }
      if (st.mtimeMs < cutoff) continue;
      const known = this.files.get(f) || { offset: 0, rest: '', sid: null };
      if (known.offset === st.size) continue;
      this.files.set(f, known);
      await this.readFrom(f, known, st.size);
      changed = true;
    }
    if (changed && this.onChange) this.onChange();
  }

  async readFrom(file, f, size) {
    const fh = await fsp.open(file, 'r');
    try {
      const len = size - f.offset;
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, f.offset);
      f.offset = size;
      const lines = (f.rest + buf.toString('utf8')).split('\n');
      f.rest = lines.pop();
      for (const l of lines) if (l) this.ingest(l, f, file);
    } finally { await fh.close(); }
  }

  session(f, file) {
    const id = f.sid || path.basename(file, '.jsonl');
    let s = this.sessions.get(id);
    if (!s) {
      s = { id, agent: 'codex', cwd: null, model: null, branch: null, title: null, startedAt: null, lastActivity: 0, lastEvent: null, task: null, plan: null, tokens: { input: 0, cached: 0, output: 0, reasoning: 0, total: 0 }, cost: null };
      this.sessions.set(id, s);
    }
    return s;
  }

  ingest(line, f, file) {
    let o; try { o = JSON.parse(line); } catch { return; }
    const p = o.payload || {};
    const ts = o.timestamp ? Date.parse(o.timestamp) : null;
    if (o.type === 'session_meta' && p.id) {
      const prevId = f.sid || path.basename(file, '.jsonl');
      f.sid = p.id;
      if (prevId !== p.id && this.sessions.has(prevId)) { const s0 = this.sessions.get(prevId); this.sessions.delete(prevId); s0.id = p.id; this.sessions.set(p.id, s0); }
    }
    const s = this.session(f, file);
    if (ts) { if (!s.startedAt) s.startedAt = ts; if (ts > s.lastActivity) s.lastActivity = ts; }
    switch (o.type) {
      case 'session_meta':
        s.cwd = p.cwd || s.cwd; s.branch = p.git?.branch || s.branch; if (p.timestamp) s.startedAt = Date.parse(p.timestamp) || s.startedAt;
        break;
      case 'turn_context':
        s.model = p.model || s.model; s.cwd = p.cwd || s.cwd;
        break;
      case 'response_item':
        if (p.type === 'function_call' || p.type === 'local_shell_call' || p.type === 'custom_tool_call') {
          if (p.name !== 'update_plan') s.task = { tool: p.name || p.type, summary: describeCodexCall(p.name || 'shell', p.arguments ?? p.action ?? p.input), ts };
          if (p.name === 'update_plan') {
            try { const a = typeof p.arguments === 'string' ? JSON.parse(p.arguments) : p.arguments; if (Array.isArray(a?.plan)) s.plan = a.plan.map((x) => ({ content: x.step, status: x.status })); } catch {}
          }
          s.lastEvent = 'tool';
        } else if (p.type === 'message' && p.role === 'user') {
          const text = (p.content || []).map((c) => c.text || '').join(' ');
          if (!s.title && text && !/^<(environment_context|user_instructions)/.test(text.trim())) s.title = short(text, 90);
        }
        break;
      case 'event_msg':
        if (p.type === 'token_count') {
          const tot = p.info?.total_token_usage;
          const last = p.info?.last_token_usage;
          if (tot) s.tokens = { input: tot.input_tokens || 0, cached: tot.cached_input_tokens || 0, output: tot.output_tokens || 0, reasoning: tot.reasoning_output_tokens || 0, total: tot.total_tokens || 0 };
          if (last && ts) this.records.push({ ts, tokens: (last.input_tokens || 0) - (last.cached_input_tokens || 0) + (last.output_tokens || 0), cost: 0 });
          if (p.rate_limits) this.limits = normalizeLimits(p.rate_limits, ts);
        } else if (p.type === 'task_started') s.lastEvent = 'started';
        else if (p.type === 'task_complete') s.lastEvent = 'complete';
        else if (p.type === 'user_message' && !s.title && p.message) s.title = short(p.message, 90);
        else if (p.type === 'exec_approval_request' || p.type === 'apply_patch_approval_request') s.lastEvent = 'approval';
        else if (p.type === 'exec_command_end' || p.type === 'patch_apply_end') { if (s.lastEvent === 'approval') s.lastEvent = 'tool'; }
        break;
      default: break;
    }
  }

  sessionViews(now) {
    const out = [];
    for (const s of this.sessions.values()) {
      if (!s.lastActivity) continue;
      const since = now - s.lastActivity;
      let status;
      if (s.lastEvent === 'approval' && since < 15 * 60000) status = 'approval';
      else if (s.lastEvent !== 'complete' && since < 3 * 60000) status = 'working';
      else if (since < 30 * 60000) status = 'waiting';
      else if (since < 3 * 3600000) status = 'idle';
      else status = 'ended';
      const plan = s.plan;
      const active = plan ? plan.find((x) => x.status === 'in_progress') : null;
      out.push({
        id: 'codex:' + s.id, agent: 'codex', title: s.title || projectName(s.cwd) || 'Codex session', project: projectName(s.cwd), cwd: s.cwd,
        branch: s.branch, model: s.model, status, alive: null, startedAt: s.startedAt, lastActivity: s.lastActivity,
        task: s.task ? { tool: s.task.tool, summary: s.task.summary, done: status !== 'working' } : null,
        todos: plan ? { total: plan.length, done: plan.filter((x) => x.status === 'completed').length, active: active ? active.content : null, items: plan.slice(0, 12) } : null,
        tokens: { input: s.tokens.input, output: s.tokens.output + s.tokens.reasoning, cacheWrite: 0, cacheRead: s.tokens.cached, total: s.tokens.total },
        cost: s.cost, subagents: 0, runningTools: 0,
      });
    }
    return out;
  }

  rateLimits() {
    if (!this.limits) return null;
    const now = Date.now();
    const fix = (w) => w && ({ ...w, resetsInMs: w.resetsAt ? Math.max(0, w.resetsAt - now) : null });
    return { primary: fix(this.limits.primary), secondary: fix(this.limits.secondary), updatedAt: this.limits.updatedAt };
  }

  todayTokens(now) { const d = new Date(now); d.setHours(0, 0, 0, 0); return this.records.filter((r) => r.ts >= d.getTime()).reduce((a, r) => a + r.tokens, 0); }
  todayCost() { return 0; }
}

export function normalizeLimits(rl, ts) {
  const w = (x) => {
    if (!x) return null;
    let resetsAt = null;
    if (x.resets_at) resetsAt = typeof x.resets_at === 'number' ? (x.resets_at < 1e12 ? x.resets_at * 1000 : x.resets_at) : Date.parse(x.resets_at);
    else if (x.resets_in_seconds != null) resetsAt = (ts || Date.now()) + x.resets_in_seconds * 1000;
    return { usedPercent: x.used_percent ?? null, windowMinutes: x.window_minutes ?? null, resetsAt };
  };
  return { primary: w(rl.primary), secondary: w(rl.secondary), updatedAt: ts || Date.now() };
}
