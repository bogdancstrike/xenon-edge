# Security Threat Model (STRIDE, summary)

## Assets
User input (touch, keyboard injection), clipboard contents, tokens (Todoist, Discord, Prometheus, Spotify), coding-agent approvals, the ability to run commands, panel hardware state.

## Trust boundaries

```
[Plugin front end] --MessagePort--> [Host shell] --IPC--> [Electron main] --socket--> [Agent]
[Provider process] --provider socket + token--> [Agent]
[Agent] --D-Bus (token handshake)--> [GNOME companion inside gnome-shell]
[Agent] --portals--> [xdg-desktop-portal]
[Agent/providers] --HTTPS--> [Todoist, Discord, CheapShark, LRCLIB, Prometheus]
```

## Threats and controls

| ID | Threat | STRIDE | Control | Verified by |
|---|---|---|---|---|
| T1 | A malicious plugin exfiltrates data over the network | I | Opaque-origin sandbox, CSP `connect-src 'none'`, host-mediated fetch with url permission | AC-4.2 |
| T2 | A plugin reads another plugin's secrets or storage | I | Secrets never readable by front ends; storage namespaced per tile; provider tokens per process | AC-4.6 |
| T3 | Any local process drives the companion (barriers, clipboard) | S, E | Token handshake plus sender check; fail open on agent exit | AC-1b.1, AC-1b.2 |
| T4 | Clipboard history leaks passwords | I | Sensitive MIME flag, heuristic, app denylist, off by default, 0600 DB, optional encryption | AC-5.4.1, AC-5.4.4 |
| T5 | Imported deck or edited config runs arbitrary commands | E | Content hashing plus confirm-before-run; third-party plugins can't create keys | AC-5.3.2 |
| T6 | The approval UI is used to approve dangerous agent actions | E, T | Off by default; timeout never approves; hold for dangerous classes; exact command shown; audit log; inspectable hook | AC-5.7.4, AC-5.7.5 |
| T7 | The agent socket is used by another user | S | Socket 0600 in `$XDG_RUNTIME_DIR` (already upstream) | baseline |
| T8 | The evdev rule exposes keyboards (keylogging) | I | udev match on `27c0:0859` only, `uaccess` (seat user), no input group | Scoped device permission requirement |
| T9 | Input injection abused | E | RemoteDesktop portal with user consent; only Deck keys inject; no plugin `input.inject` without a prompt | AC-5.3.3 |
| T10 | A malicious iCUE widget | T, I | Runs in the same sandbox as plugins; permissions mapped and shown at import | AC-4b.2 |
| T11 | Token leakage in logs or crash dumps | I | Redaction in logger; secrets in the Secret Service; providers receive secrets on demand only | AC-5.6.1 |
| T12 | A provider DoS (CPU or RAM) degrades the panel | D | systemd scope with MemoryMax; watchdog; give-up policy | AC-4.4 |
| T13 | Art cache fetches a malicious image | T | Allowlisted hosts; size and time caps; decoded and re-encoded by the agent (no raw passthrough) | AC-5.2.2 |
| T14 | Stuck input after a crash locks the user out of their desktop | D | Fail-open design: kernel releases the grab; barriers die with the agent's bus name | AC-1.4, AC-1b.2 |

## Residual risks
- The companion runs inside gnome-shell. A bug there can crash the shell (on Wayland that means the session). Keep it small, reviewed and version-gated.
- Users can still approve over-broad permissions. Prompts name concrete resources to make that a deliberate choice.
