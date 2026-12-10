// Fixture self-test for the Codex and OpenCode parsers (neither tool is required to be installed).
//   node ai-agents/service/selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { CodexSource } from './codex.mjs';
import { OpenCodeSource } from './opencode.mjs';
import { parsePrometheus, sumMetric, firstMetric } from './prometheus.mjs';
import { claudePrice, DEFAULT_PRICING } from './pricing.mjs';

const log = { debug() {}, info() {}, warn() {}, error: console.error };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-ai-'));
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

// ---------------- Codex
const day = new Date(now);
const cdir = path.join(tmp, 'codex', 'sessions', String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'));
fs.mkdirSync(cdir, { recursive: true });
const lines = [
  { timestamp: iso(now - 60000), type: 'session_meta', payload: { id: 'cx-1', timestamp: iso(now - 60000), cwd: 'C:\\code\\shop-api', git: { branch: 'main' } } },
  { timestamp: iso(now - 59000), type: 'turn_context', payload: { cwd: 'C:\\code\\shop-api', model: 'gpt-5-codex' } },
  { timestamp: iso(now - 58000), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add pagination to the orders endpoint' }] } },
  { timestamp: iso(now - 50000), type: 'event_msg', payload: { type: 'task_started' } },
  { timestamp: iso(now - 40000), type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', 'npm test -- orders'] }) } },
  { timestamp: iso(now - 30000), type: 'response_item', payload: { type: 'function_call', name: 'update_plan', arguments: JSON.stringify({ plan: [{ step: 'Read handler', status: 'completed' }, { step: 'Add cursor param', status: 'in_progress' }, { step: 'Tests', status: 'pending' }] }) } },
  { timestamp: iso(now - 20000), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 52000, cached_input_tokens: 30000, output_tokens: 4100, reasoning_output_tokens: 900, total_tokens: 57000 }, last_token_usage: { input_tokens: 12000, cached_input_tokens: 9000, output_tokens: 800 } }, rate_limits: { primary: { used_percent: 37.5, window_minutes: 300, resets_in_seconds: 5400 }, secondary: { used_percent: 12, window_minutes: 10080, resets_at: Math.floor(now / 1000) + 3 * 86400 } } } },
];
fs.writeFileSync(path.join(cdir, 'rollout-2026-12-10T10-00-00-cx-1.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
const codex = new CodexSource(() => ({ enabled: true, dir: path.join(tmp, 'codex') }), log);
await codex.scan();
const cv = codex.sessionViews(now);
assert.equal(cv.length, 1);
assert.equal(cv[0].id, 'codex:cx-1');
assert.equal(cv[0].status, 'working');
assert.equal(cv[0].model, 'gpt-5-codex');
assert.equal(cv[0].title, 'Add pagination to the orders endpoint');
assert.equal(cv[0].task.summary, 'npm test -- orders');
assert.equal(cv[0].todos.total, 3);
assert.equal(cv[0].todos.active, 'Add cursor param');
assert.equal(cv[0].tokens.total, 57000);
const rl = codex.rateLimits();
assert.equal(rl.primary.usedPercent, 37.5);
assert.ok(rl.primary.resetsInMs > 5000 * 1000 && rl.primary.resetsInMs <= 5400 * 1000);
assert.ok(rl.secondary.resetsInMs > 2.9 * 86400000);
assert.equal(codex.todayTokens(now), 3800);
// incremental append
fs.appendFileSync(path.join(cdir, 'rollout-2026-12-10T10-00-00-cx-1.jsonl'), JSON.stringify({ timestamp: iso(now - 1000), type: 'event_msg', payload: { type: 'task_complete' } }) + '\n');
await codex.scan();
assert.equal(codex.sessionViews(now)[0].status, 'waiting');
console.log('codex parser: ok', cv[0].task.summary);

// ---------------- OpenCode (JSON storage)
const oc = path.join(tmp, 'opencode', 'storage');
fs.mkdirSync(path.join(oc, 'session', 'proj1'), { recursive: true });
fs.mkdirSync(path.join(oc, 'message', 'ses_1'), { recursive: true });
fs.mkdirSync(path.join(oc, 'part', 'msg_2'), { recursive: true });
fs.writeFileSync(path.join(oc, 'session', 'proj1', 'ses_1.json'), JSON.stringify({ id: 'ses_1', title: 'Refactor auth middleware', directory: '/home/me/web-app', time: { created: now - 600000, updated: now - 5000 } }));
fs.writeFileSync(path.join(oc, 'message', 'ses_1', 'msg_1.json'), JSON.stringify({ id: 'msg_1', role: 'assistant', modelID: 'claude-sonnet-5-5', cost: 0.042, tokens: { input: 1200, output: 800, reasoning: 100, cache: { read: 5000, write: 300 } }, time: { created: now - 300000, completed: now - 290000 } }));
fs.writeFileSync(path.join(oc, 'message', 'ses_1', 'msg_2.json'), JSON.stringify({ id: 'msg_2', role: 'assistant', modelID: 'claude-sonnet-5-5', cost: 0.01, tokens: { input: 300, output: 50, reasoning: 0, cache: { read: 6000, write: 0 } }, time: { created: now - 4000 } }));
fs.writeFileSync(path.join(oc, 'part', 'msg_2', 'prt_1.json'), JSON.stringify({ type: 'tool', tool: 'bash', state: { status: 'running', input: { command: 'pnpm lint --fix' }, title: 'pnpm lint --fix' } }));
const ocs = new OpenCodeSource(() => ({ enabled: true, dir: path.join(tmp, 'opencode') }), log);
await ocs.scan();
const ov = ocs.sessionViews(now);
assert.equal(ov.length, 1);
assert.equal(ov[0].status, 'working');
assert.equal(ov[0].title, 'Refactor auth middleware');
assert.equal(ov[0].task.summary, 'pnpm lint --fix');
assert.equal(ov[0].tokens.input, 1500);
assert.equal(ov[0].cost, 0.052);
console.log('opencode parser: ok');

// ---------------- absent tools are handled
const none = new CodexSource(() => ({ enabled: true, dir: path.join(tmp, 'nope') }), log);
await none.scan();
assert.equal(none.found, false);
assert.equal(none.rateLimits(), null);

// ---------------- prometheus + pricing
const m = parsePrometheus('# HELP x\nvllm:num_requests_running{model_name="qwen"} 3\nvllm:num_requests_running{model_name="b"} 1\nvllm:gpu_cache_usage_perc{model_name="qwen"} 0.42\nvllm:generation_tokens_total{model_name="qwen"} 1.5e6\n');
assert.equal(sumMetric(m, 'vllm:num_requests_running'), 4);
assert.equal(firstMetric(m, ['vllm:kv_cache_usage_perc', 'vllm:gpu_cache_usage_perc']), 0.42);
assert.equal(sumMetric(m, 'vllm:generation_tokens_total'), 1500000);
const c = claudePrice(DEFAULT_PRICING, 'claude-opus-5-5', { input: 1e6, output: 1e6, cacheWrite: 1e6, cacheRead: 1e6, cw1h: 1e6 });
assert.equal(Math.round(c * 100) / 100, 4 + 20 + 8 + 0.2);
console.log('prometheus + pricing: ok');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('ALL OK');
