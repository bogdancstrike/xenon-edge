// AI & Coding Agent Monitor - companion service.
// Sources: Claude Code transcripts (~/.claude), Codex rollouts (~/.codex), OpenCode storage,
// inference servers (vLLM / LiteLLM / Ollama / OpenAI-compatible), NVIDIA GPU memory,
// and Claude Code hook requests (pending permission approvals).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { claudePrice, DEFAULT_PRICING } from './pricing.mjs';
import { parsePrometheus, sumMetric, firstMetric, labelOf } from './prometheus.mjs';
import { CodexSource } from './codex.mjs';
import { OpenCodeSource } from './opencode.mjs';

const HOME = os.homedir();
const DAY = 86400000;
const HOUR = 3600000;
const BLOCK_MS = 5 * HOUR;

export default async function register(ctx) {
  const cfg = ctx.defaults({
    claude: {
      enabled: true,
      dir: path.join(HOME, '.claude'),
      // Optional limits for % bars (null = show time progress only)
      blockTokenLimit: null,
      blockCostLimit: null,
      weeklyTokenLimit: null,
      weeklyCostLimit: null,
    },
    codex: { enabled: true, dir: path.join(HOME, '.codex') },
    opencode: { enabled: true, dir: path.join(HOME, '.local', 'share', 'opencode') },
    pricing: DEFAULT_PRICING,
    inference: {
      enabled: true,
      pollMs: 2000,
      endpoints: [
        { name: 'vLLM', type: 'vllm', baseUrl: 'http://localhost:8000', enabled: true },
        { name: 'LiteLLM', type: 'litellm', baseUrl: 'http://localhost:4000', apiKey: '', enabled: true },
        { name: 'Ollama', type: 'ollama', baseUrl: 'http://localhost:11434', enabled: true },
      ],
    },
    approvals: {
      enabled: true,
      timeoutSec: 25,
      // Only hold a request while a widget has been seen recently, so the terminal is not delayed otherwise.
      requireWidgetSeenSec: 90,
    },
    hideEndedAfterMin: 60,
  });

  const log = ctx.log;
  let lastWidgetSeen = 0;
  const touchWidget = () => { lastWidgetSeen = Date.now(); };

  // ================================================================ Claude Code
  const claude = new ClaudeSource(() => cfg.claude, () => cfg.pricing, log);
  const codex = new CodexSource(() => cfg.codex, log);
  const opencode = new OpenCodeSource(() => cfg.opencode, log);

  // ================================================================ approvals + notifications
  const approvals = new Map(); // id -> approval
  const notices = new Map(); // sessionId -> { type, message, at }

  function approvalView(a) {
    return {
      id: a.id, sessionId: a.sessionId, project: a.project, cwd: a.cwd, tool: a.tool,
      summary: a.summary, detail: a.detail, createdAt: a.createdAt, expiresAt: a.expiresAt, agent: 'claude',
      title: a.title,
    };
  }

  ctx.post('/approval/request', async (req, res, { body }) => {
    const ac = cfg.approvals;
    const fresh = Date.now() - lastWidgetSeen < (ac.requireWidgetSeenSec || 90) * 1000;
    if (!ac.enabled || !fresh) return { decision: null, reason: ac.enabled ? 'no widget visible' : 'disabled' };
    const timeoutMs = Math.max(3, Math.min(600, Number(body.timeoutSec) || ac.timeoutSec || 25)) * 1000;
    const id = randomBytes(6).toString('hex');
    const toolInput = body.tool_input || {};
    const { summary, detail } = describeTool(body.tool_name, toolInput);
    const sess = claude.sessions.get(body.session_id);
    const a = {
      id,
      sessionId: body.session_id || '',
      cwd: body.cwd || '',
      project: projectName(body.cwd || sess?.cwd || ''),
      title: sess?.title || null,
      tool: body.tool_name || 'Tool',
      summary, detail,
      createdAt: Date.now(),
      expiresAt: Date.now() + timeoutMs,
      resolve: null,
    };
    approvals.set(id, a);
    changed();
    log.info(`approval requested: ${a.tool} (${a.project})`);
    const decision = await new Promise((resolve) => {
      a.resolve = resolve;
      const timer = setTimeout(() => resolve(null), timeoutMs);
      req.on('close', () => { clearTimeout(timer); resolve(null); });
    });
    approvals.delete(id);
    changed();
    return { id, decision };
  });

  ctx.post('/approval/decide', async (req, res, { body }) => {
    const a = approvals.get(body.id);
    if (!a) throw Object.assign(new Error('approval not found or already handled'), { status: 404 });
    const behavior = body.decision === 'allow' ? 'allow' : 'deny';
    a.resolve({ behavior, message: body.message || (behavior === 'deny' ? 'Denied from Xeneon Edge' : undefined) });
    log.info(`approval ${behavior}: ${a.tool}`);
    return { ok: true };
  });

  ctx.post('/notify', async (req, res, { body }) => {
    const sid = body.session_id;
    if (!sid) return { ok: false };
    const ev = body.hook_event_name || 'Notification';
    if (ev === 'Notification') {
      const msg = String(body.message || '');
      const type = body.notification_type || (/permission/i.test(msg) ? 'permission_prompt' : /waiting for your input|idle/i.test(msg) ? 'idle_prompt' : 'notice');
      notices.set(sid, { type, message: msg, at: Date.now() });
    } else if (ev === 'Stop' || ev === 'SubagentStop') {
      notices.set(sid, { type: 'stopped', message: '', at: Date.now() });
    } else if (ev === 'UserPromptSubmit' || ev === 'PostToolUse') {
      notices.delete(sid);
    }
    changed();
    return { ok: true };
  });

  ctx.post('/settings', async (req, res, { body }) => {
    if (body.approvalTimeout != null && isFinite(body.approvalTimeout)) {
      cfg.approvals.timeoutSec = Math.max(5, Math.min(300, Number(body.approvalTimeout)));
      ctx.saveConfig();
    }
    return { ok: true, approvals: cfg.approvals };
  });

  // ================================================================ inference servers
  const inference = new Map(); // name -> state
  let inferenceTimer = null;

  async function pollEndpoint(ep) {
    const st = inference.get(ep.name) || { name: ep.name, type: ep.type, baseUrl: ep.baseUrl, history: [], online: false, nextAt: 0 };
    inference.set(ep.name, st);
    st.type = ep.type; st.baseUrl = ep.baseUrl;
    if (Date.now() < st.nextAt) return;
    const headers = ep.apiKey ? { Authorization: `Bearer ${ep.apiKey}` } : {};
    const base = String(ep.baseUrl || '').replace(/\/+$/, '');
    try {
      if (ep.type === 'ollama') {
        const ps = await getJson(`${base}/api/ps`, headers);
        st.models = (ps.models || []).map((m) => ({ name: m.name, sizeMB: Math.round((m.size || 0) / 1048576), vramMB: Math.round((m.size_vram || 0) / 1048576), expiresAt: m.expires_at }));
        st.model = st.models[0]?.name || null;
        st.running = st.models.length;
        st.waiting = null; st.kvCache = null;
        st.tokensPerSec = null;
      } else if (ep.type === 'vllm') {
        const text = await getText(`${base}/metrics`, headers);
        const m = parsePrometheus(text);
        st.running = sumMetric(m, 'vllm:num_requests_running');
        st.waiting = sumMetric(m, 'vllm:num_requests_waiting');
        const kv = firstMetric(m, ['vllm:kv_cache_usage_perc', 'vllm:gpu_cache_usage_perc']);
        st.kvCache = kv == null ? null : kv;
        st.prefixHit = firstMetric(m, ['vllm:gpu_prefix_cache_hit_rate']);
        st.model = labelOf(m, 'vllm:num_requests_running', 'model_name') || st.model || null;
        rate(st, 'gen', sumMetric(m, 'vllm:generation_tokens_total'));
        rate(st, 'prompt', sumMetric(m, 'vllm:prompt_tokens_total'));
        st.tokensPerSec = st.rates.gen;
        st.promptPerSec = st.rates.prompt;
      } else if (ep.type === 'litellm') {
        let live = false;
        try { await getText(`${base}/health/liveliness`, headers); live = true; } catch {}
        let m = null;
        try { m = parsePrometheus(await getText(`${base}/metrics`, headers)); } catch {}
        if (!live && !m) throw new Error('offline');
        if (m) {
          const tokens = firstMetric(m, ['litellm_total_tokens_metric_total', 'litellm_total_tokens_total', 'litellm_total_tokens'], true);
          const spend = firstMetric(m, ['litellm_spend_metric_total', 'litellm_spend_metric'], true);
          const reqs = firstMetric(m, ['litellm_proxy_total_requests_metric_total', 'litellm_requests_metric_total', 'litellm_requests_metric'], true);
          const fails = firstMetric(m, ['litellm_proxy_failed_requests_metric_total', 'litellm_llm_api_failed_requests_metric_total'], true);
          st.running = firstMetric(m, ['litellm_in_flight_requests'], true);
          st.totalTokens = tokens; st.spend = spend; st.requests = reqs; st.failures = fails;
          rate(st, 'tok', tokens);
          rate(st, 'req', reqs);
          st.tokensPerSec = st.rates.tok;
          st.requestsPerMin = st.rates.req == null ? null : st.rates.req * 60;
        }
        st.waiting = null; st.kvCache = null;
      } else {
        const models = await getJson(`${base}/v1/models`, headers);
        st.models = (models.data || []).map((d) => ({ name: d.id }));
        st.model = st.models[0]?.name || null;
      }
      if (!st.online) log.info(`inference endpoint online: ${ep.name}`);
      st.online = true;
      st.error = null;
      st.lastOk = Date.now();
      st.history.push(st.tokensPerSec == null ? 0 : Math.round(st.tokensPerSec));
      if (st.history.length > 60) st.history.shift();
    } catch (e) {
      st.online = false;
      st.error = e.message;
      st.nextAt = Date.now() + 15000; // back off while offline
    }
  }

  function rate(st, key, value) {
    st.rates = st.rates || {};
    st.prev = st.prev || {};
    const now = Date.now();
    const p = st.prev[key];
    if (value != null && p && now > p.t && value >= p.v) st.rates[key] = (value - p.v) / ((now - p.t) / 1000);
    else st.rates[key] = st.rates[key] ?? null;
    if (value != null) st.prev[key] = { v: value, t: now };
  }

  async function pollInference() {
    const ic = cfg.inference;
    if (ic.enabled) {
      const eps = (ic.endpoints || []).filter((e) => e && e.enabled !== false && e.baseUrl);
      for (const n of [...inference.keys()]) if (!eps.find((e) => e.name === n)) inference.delete(n);
      await Promise.all(eps.map((e) => pollEndpoint(e).catch(() => {})));
    } else inference.clear();
    inferenceTimer = setTimeout(pollInference, Math.max(1000, ic.pollMs || 2000));
  }

  // ================================================================ GPU
  let gpuApps = [];
  async function refreshGpuApps() {
    try { gpuApps = await ctx.nvidia.computeApps(); } catch { gpuApps = []; }
  }
  const gpuTimer = setInterval(refreshGpuApps, 5000);
  refreshGpuApps();

  function gpuView() {
    if (!ctx.nvidia.available) return null;
    return ctx.nvidia.gpus.map((g) => ({
      index: g.index, name: g.name, util: g.util, vramUsedMB: g.vramUsedMB, vramTotalMB: g.vramTotalMB, temp: g.temp, power: g.power,
      apps: g.index === 0 ? gpuApps.filter((a) => a.usedMB > 0).sort((a, b) => b.usedMB - a.usedMB) : [],
    }));
  }

  // ================================================================ snapshot
  function snapshot() {
    const now = Date.now();
    const hideEnded = (cfg.hideEndedAfterMin || 60) * 60000;
    const pendingBySession = new Map();
    for (const a of approvals.values()) pendingBySession.set(a.sessionId, a);

    const sessions = [];
    for (const s of claude.sessionViews(now)) {
      const notice = notices.get(s.id);
      if (pendingBySession.has(s.id)) s.status = 'approval';
      else if (notice && notice.at >= (s.lastActivity || 0) - 1000) {
        if (notice.type === 'permission_prompt') s.status = 'approval';
        else if (notice.type === 'idle_prompt' && s.status !== 'working') s.status = 'waiting';
        else if (notice.type === 'stopped' && s.status === 'working' && !s.live?.busy) s.status = s.alive ? 'idle' : 'ended';
      }
      sessions.push(s);
    }
    sessions.push(...codex.sessionViews(now), ...opencode.sessionViews(now));
    const visible = sessions
      .filter((s) => s.status !== 'ended' || now - (s.lastActivity || 0) < hideEnded)
      .sort((a, b) => statusRank(a.status) - statusRank(b.status) || (b.lastActivity || 0) - (a.lastActivity || 0));

    const usage = claude.usage(now, cfg.claude);
    const codexLimits = codex.rateLimits();
    const today = { cost: usage.today.cost + codex.todayCost(now) + opencode.todayCost(now), tokens: usage.today.tokens + codex.todayTokens(now) + opencode.todayTokens(now), byAgent: {
      claude: usage.today,
      codex: { cost: codex.todayCost(now), tokens: codex.todayTokens(now) },
      opencode: { cost: opencode.todayCost(now), tokens: opencode.todayTokens(now) },
    } };

    const inf = [...inference.values()].map((s) => ({
      name: s.name, type: s.type, online: s.online, model: s.model || null, models: s.models || null,
      running: s.running ?? null, waiting: s.waiting ?? null, kvCache: s.kvCache ?? null, prefixHit: s.prefixHit ?? null,
      tokensPerSec: s.tokensPerSec ?? null, promptPerSec: s.promptPerSec ?? null, requestsPerMin: s.requestsPerMin ?? null,
      spend: s.spend ?? null, totalTokens: s.totalTokens ?? null, requests: s.requests ?? null, failures: s.failures ?? null,
      history: s.history.slice(), error: s.online ? null : s.error,
    }));

    return {
      generatedAt: now,
      sessions: visible,
      counts: {
        active: visible.filter((s) => ['working', 'approval', 'waiting'].includes(s.status)).length,
        working: visible.filter((s) => s.status === 'working').length,
        waiting: visible.filter((s) => s.status === 'waiting').length,
        approval: visible.filter((s) => s.status === 'approval').length,
        idle: visible.filter((s) => s.status === 'idle').length,
      },
      usage: { claude: usage, codex: codexLimits, today },
      approvals: [...approvals.values()].map(approvalView),
      inference: inf,
      gpu: gpuView(),
      sources: { claude: claude.found, codex: codex.found, opencode: opencode.found },
      approvalTimeoutSec: cfg.approvals.timeoutSec,
    };
  }

  // ================================================================ change broadcasting
  const streams = new Set();
  let lastHash = '';
  let changeTimer = null;
  function changed() {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(broadcast, 150);
  }
  function broadcast(force) {
    if (!streams.size) return;
    const snap = snapshot();
    const hash = JSON.stringify({ ...snap, generatedAt: 0 });
    if (!force && hash === lastHash) return;
    lastHash = hash;
    for (const s of streams) s.send('snapshot', snap);
  }
  const broadcastTimer = setInterval(() => { if (streams.size) touchWidget(); broadcast(false); }, 2000);

  ctx.get('/snapshot', async () => { touchWidget(); return snapshot(); });
  ctx.stream('/events', (stream) => {
    touchWidget();
    streams.add(stream);
    stream.send('snapshot', snapshot());
    return () => streams.delete(stream);
  });

  // ================================================================ start sources
  claude.onChange = changed;
  codex.onChange = changed;
  opencode.onChange = changed;
  await claude.start();
  codex.start();
  opencode.start();
  pollInference();

  ctx.setStatus(() => {
    const snap = snapshot();
    const online = snap.inference.filter((i) => i.online).map((i) => i.name);
    return {
      ok: true,
      'Claude Code': claude.found ? `${claude.sessions.size} sessions tracked` : 'not found',
      Codex: codex.found ? `${codex.sessions.size} sessions` : 'not found',
      OpenCode: opencode.found ? `${opencode.sessions.size} sessions` : 'not found',
      'Inference servers': online.length ? online.join(', ') : 'none online',
      'Pending approvals': snap.approvals.length,
      'Widget seen': lastWidgetSeen ? new Date(lastWidgetSeen).toLocaleTimeString() : 'never',
      setup: 'Approve Claude Code permission prompts from the Edge: run <code>ai-agents\\hooks\\install-claude-hooks.ps1</code> once (adds PermissionRequest / Notification / Stop hooks to ~/.claude/settings.json, with a backup).',
    };
  });

  return {
    stop() {
      clearTimeout(inferenceTimer); clearInterval(gpuTimer); clearInterval(broadcastTimer);
      claude.stop(); codex.stop(); opencode.stop();
    },
  };
}

// ==================================================================== helpers
function statusRank(s) { return { approval: 0, working: 1, waiting: 2, idle: 3, ended: 4 }[s] ?? 5; }

export function projectName(cwd) {
  if (!cwd) return '';
  const parts = String(cwd).split(/[\\/]+/).filter(Boolean);
  return parts.slice(-2).join('/') || cwd;
}

async function fetchWithTimeout(url, headers, ms = 2500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  } finally { clearTimeout(t); }
}
async function getText(url, headers) { return (await fetchWithTimeout(url, headers)).text(); }
async function getJson(url, headers) { return (await fetchWithTimeout(url, headers)).json(); }

function short(s, n = 140) {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function base(p) { return String(p || '').split(/[\\/]/).pop(); }

// Human description of a tool call: { summary (one line), detail (longer, for approvals) }
export function describeTool(name, input) {
  input = input || {};
  const n = String(name || '');
  let summary = n, detail = '';
  if (n === 'Bash' || n === 'PowerShell') { summary = input.description || short(input.command, 80); detail = input.command || ''; }
  else if (['Edit', 'Write', 'Read', 'NotebookEdit', 'MultiEdit'].includes(n)) { summary = `${n} ${base(input.file_path || input.notebook_path)}`; detail = input.file_path || input.notebook_path || ''; }
  else if (n === 'Grep' || n === 'Glob') { summary = `${n} ${short(input.pattern, 60)}`; detail = [input.pattern, input.path].filter(Boolean).join('  in  '); }
  else if (n === 'WebFetch') { summary = `Fetch ${short(input.url, 70)}`; detail = input.url || ''; }
  else if (n === 'WebSearch') { summary = `Search ${short(input.query, 70)}`; detail = input.query || ''; }
  else if (n === 'Agent' || n === 'Task') { summary = input.description ? `Agent: ${input.description}` : 'Agent'; detail = short(input.prompt, 400); }
  else if (n === 'TodoWrite') { summary = 'Update todos'; }
  else if (n.startsWith('mcp__')) {
    const parts = n.split('__');
    summary = `${parts[parts.length - 1].replace(/_/g, ' ')}`;
    detail = `${parts.slice(1, -1).join(' / ')}  ${short(JSON.stringify(input), 300)}`;
  } else { detail = short(JSON.stringify(input), 300); }
  return { summary: short(summary, 110), detail: short(detail, 600) };
}

// ==================================================================== Claude Code source
function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

class ClaudeSource {
  constructor(getCfg, getPricing, log) {
    this.getCfg = getCfg;
    this.getPricing = getPricing;
    this.log = log;
    this.files = new Map(); // path -> { offset, rest, sessionId }
    this.sessions = new Map(); // sessionId -> session state
    this.records = []; // { ts, tokens, cost, sessionId }
    this.seen = new Set(); // dedupe keys
    this.registry = new Map(); // sessionId -> registry entry
    this.found = false;
    this.onChange = null;
    this.watchers = [];
  }

  get dir() { return this.getCfg().dir; }

  async start() {
    if (!this.getCfg().enabled) return;
    await this.scan();
    this.timer = setInterval(() => this.scan().catch((e) => this.log.debug('claude scan: ' + e.message)), 4000);
    try {
      const w = fs.watch(path.join(this.dir, 'projects'), { recursive: true }, (ev, file) => {
        if (file && file.endsWith('.jsonl')) this.schedule(path.join(this.dir, 'projects', file));
      });
      this.watchers.push(w);
    } catch {}
  }

  stop() { clearInterval(this.timer); this.watchers.forEach((w) => { try { w.close(); } catch {} }); }

  schedule(file) {
    this.pendingFiles = this.pendingFiles || new Set();
    this.pendingFiles.add(file);
    clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(async () => {
      const files = [...this.pendingFiles]; this.pendingFiles.clear();
      let any = false;
      for (const f of files) { try { if (await this.readFile(f)) any = true; } catch {} }
      if (any && this.onChange) this.onChange();
    }, 250);
  }

  async scan() {
    const projects = path.join(this.dir, 'projects');
    let dirs;
    try { dirs = await fsp.readdir(projects, { withFileTypes: true }); } catch { this.found = false; return; }
    this.found = true;
    const cutoff = Date.now() - 8 * DAY;
    let changed = false;
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const pdir = path.join(projects, d.name);
      let entries;
      try { entries = await fsp.readdir(pdir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        const full = path.join(pdir, e.name);
        if (e.isFile() && e.name.endsWith('.jsonl')) {
          if (await this.maybeRead(full, cutoff, d.name)) changed = true;
        } else if (e.isDirectory()) {
          // <session>/subagents/*.jsonl -> usage counted towards the parent session
          const sub = path.join(full, 'subagents');
          let subs;
          try { subs = await fsp.readdir(sub); } catch { continue; }
          for (const f of subs) {
            if (f.endsWith('.jsonl') && await this.maybeRead(path.join(sub, f), cutoff, d.name, e.name)) changed = true;
          }
        }
      }
    }
    if (await this.readRegistry()) changed = true;
    this.prune();
    if (changed && this.onChange) this.onChange();
  }

  async maybeRead(file, cutoff, projectDir, parentSession) {
    let st;
    try { st = await fsp.stat(file); } catch { return false; }
    if (st.mtimeMs < cutoff) return false;
    const f = this.files.get(file);
    if (f && f.offset === st.size) return false;
    if (!f) this.files.set(file, { offset: 0, rest: '', projectDir, parentSession, size: 0 });
    return this.readFile(file, st.size);
  }

  async readFile(file, knownSize) {
    let f = this.files.get(file);
    if (!f) return false;
    let size = knownSize;
    if (size == null) { try { size = (await fsp.stat(file)).size; } catch { return false; } }
    if (size < f.offset) { f.offset = 0; f.rest = ''; } // truncated/rewritten
    if (size === f.offset) return false;
    const fh = await fsp.open(file, 'r');
    try {
      const CHUNK = 1 << 20;
      let pos = f.offset;
      while (pos < size) {
        const len = Math.min(CHUNK, size - pos);
        const buf = Buffer.alloc(len);
        const { bytesRead } = await fh.read(buf, 0, len, pos);
        if (!bytesRead) break;
        pos += bytesRead;
        const text = f.rest + buf.subarray(0, bytesRead).toString('utf8');
        const lines = text.split('\n');
        f.rest = lines.pop();
        for (const line of lines) if (line) this.ingest(line, f);
      }
      f.offset = pos;
    } finally { await fh.close(); }
    return true;
  }

  sessionFor(id, f) {
    let s = this.sessions.get(id);
    if (!s) {
      s = {
        id, agent: 'claude', projectDir: f.projectDir, cwd: null, branch: null, title: null, agentName: null, lastPrompt: null, firstPrompt: null,
        model: null, startedAt: null, lastActivity: 0, lastType: null, pendingTools: new Map(), lastTool: null, todos: null,
        tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }, cost: 0, messages: 0, subagents: new Set(), interrupted: false,
      };
      this.sessions.set(id, s);
    }
    return s;
  }

  ingest(line, f) {
    let o;
    try { o = JSON.parse(line); } catch { return; }
    const sid = f.parentSession || o.sessionId;
    if (!sid) return;
    const s = this.sessionFor(sid, f);
    const ts = o.timestamp ? Date.parse(o.timestamp) : null;
    const isSub = !!f.parentSession || o.isSidechain;

    switch (o.type) {
      case 'custom-title': if (!isSub && o.customTitle) s.title = o.customTitle; return;
      case 'agent-name': if (!isSub && o.agentName) s.agentName = o.agentName; return;
      case 'summary': if (!isSub && o.summary && !s.title) s.summaryTitle = o.summary; return;
      case 'last-prompt': if (!isSub && o.lastPrompt) s.lastPrompt = o.lastPrompt; return;
      default: break;
    }
    if (o.type !== 'assistant' && o.type !== 'user') return;
    if (ts) {
      if (!s.startedAt || ts < s.startedAt) s.startedAt = ts;
      if (!isSub && ts > s.lastActivity) s.lastActivity = ts;
      if (isSub && ts > (s.lastSubActivity || 0)) s.lastSubActivity = ts;
    }
    if (o.cwd && !isSub) s.cwd = o.cwd;
    if (o.gitBranch && !isSub) s.branch = o.gitBranch;
    const msg = o.message || {};
    const content = Array.isArray(msg.content) ? msg.content : [];

    if (o.type === 'assistant') {
      if (msg.model && msg.model !== '<synthetic>' && !isSub) s.model = msg.model;
      const u = msg.usage;
      const key = `${msg.id}:${o.requestId}`;
      if (u && msg.id && !this.seen.has(key)) {
        this.seen.add(key);
        const t = {
          input: u.input_tokens || 0,
          output: u.output_tokens || 0,
          cacheWrite: u.cache_creation_input_tokens || 0,
          cacheRead: u.cache_read_input_tokens || 0,
          cw1h: u.cache_creation?.ephemeral_1h_input_tokens ?? null,
        };
        const cost = claudePrice(this.getPricing(), msg.model, t);
        s.tokens.input += t.input; s.tokens.output += t.output; s.tokens.cacheWrite += t.cacheWrite; s.tokens.cacheRead += t.cacheRead;
        s.cost += cost;
        s.messages++;
        if (ts) this.records.push({ ts, tokens: t.input + t.output + t.cacheWrite, all: t.input + t.output + t.cacheWrite + t.cacheRead, cost, sessionId: sid });
      }
      if (isSub) { if (o.agentId) s.subagents.add(o.agentId); return; }
      s.lastType = 'assistant';
      for (const c of content) {
        if (c.type === 'tool_use') {
          s.pendingTools.set(c.id, { name: c.name, input: c.input, ts });
          s.lastTool = { name: c.name, ...describeTool(c.name, c.input), ts };
          if (c.name === 'TodoWrite' && Array.isArray(c.input?.todos)) s.todos = c.input.todos.map((t) => ({ content: t.content, status: t.status, activeForm: t.activeForm }));
          if (/update_plan$/.test(c.name) && Array.isArray(c.input?.items)) s.todos = c.input.items.map((t) => ({ content: t.content, status: t.status }));
          if (/update_plan$/.test(c.name) && s.todos && !Array.isArray(c.input?.items)) updatePlan(s.todos, c.input || {});
        }
      }
      if (msg.stop_reason === 'end_turn' || (content.length && !content.some((c) => c.type === 'tool_use') && msg.stop_reason !== 'tool_use')) {
        if (content.some((c) => c.type === 'text')) s.lastType = 'assistant_text';
      }
    } else if (o.type === 'user') {
      if (isSub) return;
      let hadResult = false;
      for (const c of content) {
        if (c.type === 'tool_result') { s.pendingTools.delete(c.tool_use_id); hadResult = true; }
      }
      const text = typeof msg.content === 'string' ? msg.content : content.filter((c) => c.type === 'text').map((c) => c.text).join(' ');
      if (!hadResult && text && !o.isMeta) {
        s.lastType = 'user_prompt';
        s.interrupted = /\[Request interrupted/.test(text);
        if (!s.firstPrompt && !/^<(command|local-command|system)/.test(text.trim())) s.firstPrompt = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        if (s.interrupted) { s.lastType = 'interrupted'; s.pendingTools.clear(); }
      } else if (hadResult) s.lastType = 'tool_result';
    }
  }

  async readRegistry() {
    const dir = path.join(this.dir, 'sessions');
    let files;
    try { files = await fsp.readdir(dir); } catch { return false; }
    const next = new Map();
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      try {
        const o = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'));
        if (o.sessionId) next.set(o.sessionId, { pid: o.pid, status: o.status, name: o.name, kind: o.kind, entrypoint: o.entrypoint, alive: pidAlive(o.pid), updatedAt: o.statusUpdatedAt || o.updatedAt });
      } catch {}
    }
    const changed = JSON.stringify([...next]) !== JSON.stringify([...this.registry]);
    this.registry = next;
    return changed;
  }

  prune() {
    const cutoff = Date.now() - 8 * DAY;
    if (this.records.length && this.records[0].ts < cutoff) {
      this.records.sort((a, b) => a.ts - b.ts);
      while (this.records.length && this.records[0].ts < cutoff) this.records.shift();
    }
    for (const [id, s] of this.sessions) if (s.lastActivity && s.lastActivity < cutoff && !this.registry.get(id)?.alive) this.sessions.delete(id);
  }

  sessionViews(now) {
    const out = [];
    for (const s of this.sessions.values()) {
      if (!s.lastActivity) continue;
      const reg = this.registry.get(s.id);
      const alive = reg ? reg.alive : null;
      const since = now - Math.max(s.lastActivity, s.lastSubActivity || 0);
      let status;
      if (reg && reg.alive && reg.status === 'busy') status = 'working';
      else if (reg && reg.alive && (reg.status === 'idle' || reg.status === 'waiting')) status = since < 30 * 60000 ? 'waiting' : 'idle';
      else if (s.pendingTools.size && since < 10 * 60000 && s.lastType !== 'interrupted') status = 'working';
      else if ((s.lastType === 'user_prompt' || s.lastType === 'tool_result') && since < 3 * 60000) status = 'working';
      else if (alive === false) status = since < 2 * 60000 ? 'idle' : 'ended';
      else if (since < 30 * 60000) status = alive ? 'waiting' : 'idle';
      else status = alive ? 'idle' : 'ended';

      const todos = s.todos || null;
      const todoDone = todos ? todos.filter((t) => t.status === 'completed').length : 0;
      const todoActive = todos ? todos.find((t) => t.status === 'in_progress') : null;
      out.push({
        id: s.id,
        agent: 'claude',
        title: s.title || reg?.name || s.agentName || s.summaryTitle || s.firstPrompt || s.lastPrompt || projectName(s.cwd),
        project: projectName(s.cwd) || s.projectDir,
        cwd: s.cwd,
        branch: s.branch,
        model: s.model,
        status,
        alive,
        live: reg ? { pid: reg.pid, busy: reg.status === 'busy', kind: reg.kind, entrypoint: reg.entrypoint } : null,
        startedAt: s.startedAt,
        lastActivity: Math.max(s.lastActivity, s.lastSubActivity || 0),
        task: s.lastTool && (status === 'working' || status === 'approval') ? { tool: s.lastTool.name, summary: s.lastTool.summary } : (s.lastTool ? { tool: s.lastTool.name, summary: s.lastTool.summary, done: true } : null),
        todos: todos ? { total: todos.length, done: todoDone, active: todoActive ? (todoActive.activeForm || todoActive.content) : null, items: todos.slice(0, 12) } : null,
        tokens: { ...s.tokens, total: s.tokens.input + s.tokens.output + s.tokens.cacheWrite + s.tokens.cacheRead },
        cost: round(s.cost, 4),
        subagents: s.subagents.size,
        runningTools: s.pendingTools.size,
      });
    }
    return out;
  }

  usage(now, limits) {
    const recs = this.records.slice().sort((a, b) => a.ts - b.ts);
    // ccusage-style 5h billing blocks
    let block = null;
    let cur = null;
    for (const r of recs) {
      if (!cur || r.ts >= cur.start + BLOCK_MS || r.ts - cur.last >= BLOCK_MS) {
        const start = Math.floor(r.ts / HOUR) * HOUR;
        cur = { start, end: start + BLOCK_MS, last: r.ts, tokens: 0, all: 0, cost: 0, first: r.ts, sessions: new Set() };
      }
      cur.last = r.ts; cur.tokens += r.tokens; cur.all += r.all; cur.cost += r.cost; cur.sessions.add(r.sessionId);
      block = cur;
    }
    let active = null;
    if (block && now < block.end && now - block.last < BLOCK_MS) {
      const elapsedMin = Math.max(1, (now - block.first) / 60000);
      const burn = block.tokens / elapsedMin;
      const costBurn = block.cost / elapsedMin;
      const remainingMin = (block.end - now) / 60000;
      active = {
        start: block.start, end: block.end, resetsInMs: block.end - now,
        tokens: block.tokens, tokensWithCache: block.all, cost: round(block.cost, 4), sessions: block.sessions.size,
        burnTokensPerMin: Math.round(burn), burnCostPerHour: round(costBurn * 60, 3),
        projectedTokens: Math.round(block.tokens + burn * remainingMin), projectedCost: round(block.cost + costBurn * remainingMin, 3),
        timeProgress: (now - block.start) / BLOCK_MS,
        tokenLimit: limits.blockTokenLimit || null, costLimit: limits.blockCostLimit || null,
      };
    }
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const sum = (from) => recs.filter((r) => r.ts >= from).reduce((a, r) => ({ tokens: a.tokens + r.tokens, cost: a.cost + r.cost }), { tokens: 0, cost: 0 });
    const today = sum(dayStart.getTime());
    const week = sum(now - 7 * DAY);
    // hourly histogram for the last 24h (sparkline)
    const hourly = new Array(24).fill(0);
    const h0 = Math.floor(now / HOUR) * HOUR - 23 * HOUR;
    for (const r of recs) if (r.ts >= h0) hourly[Math.min(23, Math.floor((r.ts - h0) / HOUR))] += r.cost;
    return {
      block: active,
      today: { tokens: today.tokens, cost: round(today.cost, 3) },
      week: { tokens: week.tokens, cost: round(week.cost, 2), tokenLimit: limits.weeklyTokenLimit || null, costLimit: limits.weeklyCostLimit || null },
      hourlyCost: hourly.map((v) => round(v, 3)),
    };
  }
}

// mcp__ccd_turn__update_plan incremental forms: {advance:true} | {done:[n], start:m} (1-based)
function updatePlan(todos, input) {
  if (input.advance) {
    const i = todos.findIndex((t) => t.status === 'in_progress');
    if (i >= 0) { todos[i].status = 'completed'; const n = todos.findIndex((t, j) => j > i && t.status === 'pending'); if (n >= 0) todos[n].status = 'in_progress'; }
  }
  if (Array.isArray(input.done)) for (const n of input.done) if (todos[n - 1]) todos[n - 1].status = 'completed';
  if (input.start && todos[input.start - 1]) {
    todos.forEach((t) => { if (t.status === 'in_progress') t.status = 'pending'; });
    todos[input.start - 1].status = 'in_progress';
  }
}

export function round(v, d) { const p = 10 ** d; return Math.round((v || 0) * p) / p; }
