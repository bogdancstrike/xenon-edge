# AI Agent Monitor (Xenon Edge widget)

Mission control for your coding agents on the Corsair Xeneon Edge:

- **Sessions**: live Claude Code, Codex and OpenCode sessions. Each one shows its project, branch, model, status (Working / Approval / Your turn / Idle), current tool call, todo/plan progress, tokens and cost.
- **Usage and limits**:
  - Claude's 5-hour billing block (ccusage-style): cost, tokens, burn rate, a projection and a reset countdown.
  - Claude 7-day totals.
  - Codex primary/secondary rate-limit windows.
  - A 24-hour spend histogram.
- **Inference servers**: vLLM (running/queued requests, KV-cache %, generation tok/s), LiteLLM (liveliness, tokens, spend, request rate), Ollama (loaded models and their VRAM) and any OpenAI-compatible `/v1/models` endpoint.
- **GPU memory**: VRAM bar with a per-process breakdown wherever the NVIDIA driver reports one (Windows WDDM usually doesn't, so load, temperature and power are shown instead).
- **Approve or deny Claude Code permission prompts** by touch, from any slot size. The S slot switches to a full-screen Approve / Deny view.

| Slot | Shows |
|---|---|
| S (840x344, 696x416) | Four tiles: active agents, 5h block ring, today's spend, tok/s (or VRAM) |
| M (840x696, 696x840) | Tiles + session cards + limits + GPU |
| L / XL | Everything, including the inference server panel |

Appearance (theme, card style, accent, ambient light) comes from the shared Xenon Edge appearance settings. Widget settings:

- `hideIdleAfter`: hide idle or ended sessions after this many minutes.
- `showCost`, `showInference`, `showGpu`: toggle those parts of the widget.
- `approvalTimeout`: how long a permission prompt waits for a tap before Claude Code falls back to its normal terminal prompt.

## Requirements

- The Xenon Edge companion (`companion\start.ps1`) must be running. It loads `ai-agents/service/index.mjs`.
- Node.js 22.5 or later is needed to read OpenCode's SQLite database. Older Node versions still read OpenCode's JSON storage.

## Enable touch approvals (Claude Code hooks)

Run this once in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File G:\xenon-edge\plugins\ai-agents\hooks\install-claude-hooks.ps1
```

The installer:

- adds `PermissionRequest`, `Notification`, `Stop` and `UserPromptSubmit` hooks to `~/.claude/settings.json`;
- writes a timestamped backup (`settings.json.bak-...`) first;
- is idempotent, so running it again just updates the entries.

Restart running Claude Code sessions afterwards.

- Remove the hooks: `install-claude-hooks.ps1 -Uninstall`
- Preview the change without writing anything: `install-claude-hooks.ps1 -DryRun`

How it behaves:

- On each permission prompt, `hooks/xenon-hook.mjs` posts the request to the companion and waits up to `approvalTimeout` seconds for a tap.
- If the companion is not running, no widget has been connected in the last 90 seconds, or nobody taps, the hook exits silently and Claude Code shows its usual prompt in the terminal. Nothing is ever blocked.
- Requests are authenticated with the companion token in `companion/data/token.txt`.
- Hook environment overrides: `XENON_PORT`, `XENON_TOKEN_FILE`, `XENON_APPROVAL_TIMEOUT`.

## Configuration (`companion/data/config.json` → `"ai-agents"`)

```jsonc
{
  "claude":   { "dir": "~/.claude", "blockCostLimit": 50, "blockTokenLimit": null, "weeklyCostLimit": null, "weeklyTokenLimit": null },
  "codex":    { "dir": "~/.codex" },
  "opencode": { "dir": "~/.local/share/opencode" },
  "pricing":  { "claude-opus-5-5": { "input": 4, "output": 20, "cacheWrite5m": 5, "cacheWrite1h": 8, "cacheRead": 0.2 } },
  "inference": {
    "pollMs": 2000,
    "endpoints": [
      { "name": "vLLM",    "type": "vllm",    "baseUrl": "http://localhost:8000" },
      { "name": "LiteLLM", "type": "litellm", "baseUrl": "http://localhost:4000", "apiKey": "sk-..." },
      { "name": "Ollama",  "type": "ollama",  "baseUrl": "http://localhost:11434" }
    ]
  },
  "approvals": { "enabled": true, "timeoutSec": 25, "requireWidgetSeenSec": 90 },
  "hideEndedAfterMin": 60
}
```

- **Limits.** Set `blockCostLimit` or `blockTokenLimit` to turn the 5h ring into a percentage of your plan's limit. Without one, the ring shows elapsed time in the block. Anthropic does not publish plan limits in absolute numbers, so pick the value you usually hit.
- **Pricing.** Prices are USD per million tokens. Keys are model-ID prefixes, and the longest match wins. Costs are API list-price equivalents, which is useful on subscription plans too.
- **Endpoint types.** `type` is one of `vllm`, `litellm`, `ollama` or `openai`. Offline endpoints are retried every 15 seconds and shown greyed out.

## API (mounted by the companion under `/api/ai-agents`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/snapshot` | Full state: sessions, usage, approvals, inference, GPU |
| GET (SSE) | `/events` | `snapshot` event on every change, with a check every 2 s |
| POST | `/approval/request` | Used by the hook. Long-polls until a decision or the timeout |
| POST | `/approval/decide` | `{ id, decision: "allow" \| "deny" }` |
| POST | `/notify` | Used by the hook for Notification / Stop / UserPromptSubmit events |
| POST | `/settings` | `{ approvalTimeout }` (sent by the widget) |

## Data sources

- **Claude Code**:
  - transcripts in `~/.claude/projects/*/*.jsonl` and the subagent transcripts in `*/<session>/subagents/*.jsonl`, tailed incrementally (fs.watch plus a 4 s rescan);
  - usage is deduplicated by `message.id` + `requestId`;
  - live sessions come from `~/.claude/sessions/<pid>.json`, checked with a pid liveness test.
- **Codex**: `~/.codex/sessions/**/rollout-*.jsonl`, including `session_meta`, `turn_context`, function calls, `update_plan`, and `token_count` with `rate_limits`.
- **OpenCode**: `storage/{session,message,part}` JSON files, or `opencode.db`.

## Development

- Parser self-test (Codex and OpenCode fixtures, Prometheus parser, pricing): `node ai-agents/service/selftest.mjs`
- Build: `node build.mjs ai-agents` produces `dist/com.xenonedge.aiagents-1.0.0.icuewidget`.
- Browser preview with fake data, including a pending approval: `http://localhost:47850/preview/ai-agents/index.html?token=<token>&demo=1`. Add `&theme=aurora` to try a theme.
