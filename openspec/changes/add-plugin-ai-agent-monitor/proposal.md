# Change: AI & Coding Agent Monitor plugin (M5.7)

## Why
The user runs Claude Code, Codex and OpenCode, plus self-hosted LiteLLM and vLLM. They want one place on the panel that shows:
- session status, tokens, costs and usage limits
- active agents and running tasks
- LiteLLM and vLLM throughput and GPU memory
- pending agent approvals, where the tool supports them

## What Changes
- Plugin `dev.edgeline.ai-monitor` with a provider (`ai.*`, Python 3 or C++).
- **Coding agents (local, read-only by default):**
  - Claude Code: incremental tail of `~/.claude/projects/**/*.jsonl` (inotify, byte offsets), giving sessions, model, token usage, tool activity and last activity. Optional hooks (`Notification`, `Stop`, `PreToolUse`) installed into the user's Claude Code settings on request, posting state changes to a local socket.
  - Codex: session files under `~/.codex/sessions`, plus its notify hook.
  - OpenCode: the `opencode serve` HTTP API and its event stream, on a user-configured localhost port.
  - Parsers are versioned per tool. Unknown formats are reported as "unsupported version", never mis-parsed silently.
- **Costs and limits:** tokens × a versioned price table (offline, updatable). Usage limits are shown only where a tool exposes them. Otherwise there is a user-set budget, labelled as an estimate.
- **Inference metrics:** PromQL against a user-configured Prometheus (recommended for Kubernetes and KServe deployments), or a direct `/metrics` scrape for a single host. The version-to-metric-name map covers vLLM (requests running and waiting, KV-cache usage, prompt and generation tokens/s, time to first token, inter-token latency), LiteLLM (requests, spend, latency, failures) and DCGM-exporter (GPU utilisation and memory).
- **Pending approvals (opt-in, separate flag `ai.approvals`):** a blocking Claude Code hook asks the panel to allow or deny a tool call:
  - shows the exact command or diff summary and its risk class
  - dangerous classes (`git push`, publishing, deletes, network, paths outside the project) need a 1 s hold
  - on timeout (default 60 s), the decision goes back to the terminal; nothing is ever auto-approved
  - every decision is written to an audit log
- Layouts: S (spend today plus active count), M (session list), L (sessions plus usage bars), XL (sessions, approvals queue, inference panel with graphs).

## Impact
- Affected specs: new `plugin-ai-agent-monitor`
- Code: `plugins/ai-monitor/` (front end, provider, `hooks/` templates)
- Depends on: `add-plugin-platform` (localhost and folder permissions, secrets for Prometheus auth), `add-design-system`
- ADR: `planning/decisions/ADR-007-metrics-via-prometheus.md`. Threat model section T6 in `planning/SECURITY-THREAT-MODEL.md`

## Starting point
The owner's own iCUE widget `plugins/icue-widgets/ai-agents/` (widget + companion service) is the starting code for this plugin: port it to the plugin platform and to Ubuntu, keep its features, and make it more customisable. See `plugins/README.md`.
