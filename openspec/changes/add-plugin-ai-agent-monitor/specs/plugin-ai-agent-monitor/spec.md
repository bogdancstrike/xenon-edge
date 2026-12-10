## ADDED Requirements

### Requirement: Coding agent sessions and usage
The AI provider SHALL show Claude Code, Codex and OpenCode sessions with their state, model, token usage and estimated cost, computed from local session data and a versioned price table. Formats it does not recognise SHALL be reported as unsupported, not mis-parsed.

#### Scenario: AC-5.7.1 Accurate token totals
- **WHEN** fixture transcripts with known usage are processed
- **THEN** reported token totals match the hand-computed values within 0.5%

#### Scenario: Unknown format
- **WHEN** a transcript uses an unrecognised schema version
- **THEN** that session is shown as "unsupported version" and no numbers are reported for it

### Requirement: Efficient transcript tailing
The provider SHALL read transcripts incrementally using persisted byte offsets and file change notifications, and MUST NOT re-read whole files on change.

#### Scenario: AC-5.7.2 Large history
- **WHEN** the transcript directory holds 200 MB and receives appends for an hour
- **THEN** provider RSS stays at or below 50 MB and the bytes read equal the bytes appended plus the initial index

### Requirement: Inference metrics via Prometheus
The provider SHALL query a configured Prometheus with PromQL, or scrape a single `/metrics` endpoint, for vLLM, LiteLLM and GPU metrics, using a version-aware metric name map.

#### Scenario: AC-5.7.3 vLLM panel
- **WHEN** the provider is pointed at a test Prometheus holding recorded vLLM and DCGM series
- **THEN** the tile shows running and waiting requests, KV-cache usage, generation tokens per second and GPU memory matching the PromQL results

### Requirement: Safe agent approvals
When the approvals feature is enabled, a pending agent tool request SHALL be shown on the panel with its exact command and risk class. Dangerous classes SHALL require a continuous 1 second hold to allow. A request with no decision before the timeout SHALL be returned to the terminal and MUST NOT be approved. Every decision SHALL be written to an audit log.

#### Scenario: AC-5.7.4 Timeout never approves
- **WHEN** an approval request is shown and nobody touches the panel for the full timeout
- **THEN** the hook returns "ask in terminal" and the tool call is not executed

#### Scenario: AC-5.7.5 Hold required for git push
- **WHEN** a pending request runs `git push` and the user taps Allow briefly
- **THEN** it is not approved until Allow is held for 1 continuous second, and the audit log records the final decision with time and command
