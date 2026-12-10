#!/usr/bin/env node
// Claude Code hook for the Xenon Edge "AI Agent Monitor" widget.
//
//  PermissionRequest -> sends the request to the companion and waits (up to the companion's
//                       approval timeout) for Approve / Deny tapped on the Xeneon Edge.
//                       No decision, companion down, or widget not visible -> exits silently,
//                       so Claude Code shows its normal permission prompt.
//  Notification / Stop / UserPromptSubmit -> forwards status so the widget can show
//                       "waiting for input" / idle immediately.
//
// Env overrides: XENON_PORT (default 47850), XENON_TOKEN_FILE, XENON_APPROVAL_TIMEOUT (seconds).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.XENON_PORT || '47850';
const TOKEN_FILE = process.env.XENON_TOKEN_FILE || path.join(here, '..', '..', 'companion', 'data', 'token.txt');

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { data += c; });
    process.stdin.on('end', () => resolve(data));
    setTimeout(() => resolve(data), 3000);
  });
}

async function post(pathname, body, timeoutMs) {
  let token = '';
  try { token = readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return null; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/ai-agents${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Xenon-Token': token },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const raw = await readStdin();
  let input;
  try { input = JSON.parse(raw); } catch { process.exit(0); }
  const event = input.hook_event_name;

  if (event === 'PermissionRequest') {
    const timeoutSec = Number(process.env.XENON_APPROVAL_TIMEOUT) || undefined;
    const res = await post('/approval/request', {
      session_id: input.session_id,
      cwd: input.cwd,
      tool_name: input.tool_name,
      tool_input: input.tool_input,
      permission_mode: input.permission_mode,
      timeoutSec,
    }, ((timeoutSec || 600) + 5) * 1000);
    const d = res && res.decision;
    if (d && (d.behavior === 'allow' || d.behavior === 'deny')) {
      const decision = { behavior: d.behavior };
      if (d.behavior === 'deny') decision.message = d.message || 'Denied from the Xeneon Edge';
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
    }
    process.exit(0);
  }

  if (['Notification', 'Stop', 'SubagentStop', 'UserPromptSubmit'].includes(event)) {
    await post('/notify', {
      hook_event_name: event,
      session_id: input.session_id,
      cwd: input.cwd,
      message: input.message,
      notification_type: input.notification_type,
    }, 1500);
  }
  process.exit(0);
}

main().catch(() => process.exit(0));
