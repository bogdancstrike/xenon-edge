# Tasks: add-plugin-ai-agent-monitor (M5.7)

## 1. Local agents (read-only)
- [ ] 1.1 Incremental JSONL tailer (inotify, offsets persisted, partial-line safe, rotation-aware) (AC-5.7.2)
- [ ] 1.2 Claude Code parser (sessions, model, usage fields, tool events) with a format-version guard
- [ ] 1.3 Codex parser. OpenCode HTTP and event client
- [ ] 1.4 Price table (versioned JSON) and cost aggregation per session, day, project and model (AC-5.7.1)
- [ ] 1.5 Budgets and "estimate" labelling where a tool exposes no limits

## 2. Inference metrics
- [ ] 2.1 Prometheus client (PromQL instant and range queries, bearer or basic auth from secrets, TLS with a custom CA)
- [ ] 2.2 Metric map per vLLM, LiteLLM and DCGM version, with auto-detection by probing metric names (AC-5.7.3)
- [ ] 2.3 Direct `/metrics` scrape mode (text-format parser) for single hosts

## 3. Approvals (flagged)
- [ ] 3.1 Hook script (shipped, inspectable) that connects to the provider socket and blocks for a decision
- [ ] 3.2 Risk classifier (command patterns, path checks against the project root, network tools)
- [ ] 3.3 Panel approval card. Hold-to-allow for dangerous classes. Timeout returns to the terminal. Audit log (AC-5.7.4, AC-5.7.5)
- [ ] 3.4 Installer that shows the exact settings diff before writing the user's Claude Code settings, plus an uninstaller

## 4. Front end
- [ ] 4.1 S to XL layouts: session rows (state dot, step, elapsed time, tokens), usage bars, cost sparkline, inference graphs
- [ ] 4.2 Approval queue view (XL) and a full-stage takeover card for pending approvals

## 5. Verification
- [ ] 5.1 Token totals vs hand-computed fixtures within 0.5% (AC-5.7.1)
- [ ] 5.2 200 MB transcript directory: RSS at most 50 MB, no full re-reads (AC-5.7.2)
- [ ] 5.3 PromQL panels against a test Prometheus with recorded vLLM metrics (AC-5.7.3)
- [ ] 5.4 Approval test suite: timeout never approves, hold enforced, audit complete (AC-5.7.4, AC-5.7.5)
