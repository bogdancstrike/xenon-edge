# Test Plan

## 1. Objectives
Prove every requirement scenario in `openspec/changes/*/specs`, keep the performance budgets, and catch regressions in touch, modes and security before users do.

## 2. Test levels

| Level | Tooling | Scope | Runs |
|---|---|---|---|
| Unit (C++) | ctest plus the `CHECK` macro | Hotkey machine, gesture engine, slot decoder, calibration, alert engine, palette engine (via a Node binding where needed), permission matcher, manifest validator, VDF and JSONL parsers | every push |
| Unit (TS/JS) | `node --test` | Palette and contrast, kit components (jsdom), bridge validator, iCUE meta parser, PromQL mappers | every push |
| Replay | `touch_replay` with `touch-replay/v1` fixtures | Gestures, lock zone, SYN_DROPPED, multi-contact | every push |
| Agent integration | Agent under Xvfb or headless; fake ddcutil; uinput virtual touchscreen in a privileged VM job | Grab/ungrab, modes, subscriptions, supervisor, signals | every push (VM job nightly) |
| GNOME integration | Nested `gnome-shell --devkit` (or `mutter --nested`) in a GNOME 50 VM | Companion: barriers, clipboard, placement; portal shortcuts where scriptable | nightly |
| UI end-to-end | Playwright for Electron | Stage, picker, editor, permission prompts, plugin flows, tap delivery | every push |
| Visual | Playwright screenshots at 2560x720 and 720x2560 | Every skin x default pages; kit gallery | every push (diff), baseline update on approval |
| Performance | `agent.perf`, `/proc` sampling, Chromium tracing, `powertop` | Budgets in PERFORMANCE-BUDGETS.md | nightly plus pre-release |
| Security | Hostile plugin fixtures, fuzzing (libFuzzer for C++ parsers, fast-check for TS) | Sandbox, bridge, provider protocol, importers | nightly |
| Hardware sign-off | Manual checklist (section 6) | Everything that needs the real panel | per milestone |

## 3. Environments

| Env | Spec |
|---|---|
| CI-fast | Ubuntu 26.04 container, Xvfb, no GPU |
| CI-VM | Ubuntu 26.04 Desktop VM (GNOME 50), uinput, nested shell, virtual monitors 2560x720 plus 2560x1440 |
| Reference HW | Ubuntu 26.04, GNOME 50 Wayland, Xeneon Edge, NVIDIA RTX-class GPU, a second 1440p monitor |
| Secondary HW | Ubuntu 26.04 with AMD GPU; KDE Plasma 6 Wayland (Tier 2) |

## 4. Fixtures and test data
- `fixtures/touch/`: at least 50 samples per gesture plus a noise set, recorded on the real panel (M1 task 1.3).
- `fixtures/displays/`: Mutter `GetCurrentState` dumps and EDID blobs (Edge, 3840x1080, 5120x1440, fractional setups).
- `fixtures/icue/`: real widgets used under their licences for local tests (M4b task 1.2).
- `fixtures/ai/`: synthetic Claude Code, Codex and OpenCode transcripts with known totals. A recorded Prometheus TSDB snapshot of vLLM and DCGM.
- `fixtures/steam/`: synthetic library folders (two drives, 1000 games) with VDF and ACF files.
- `fixtures/plugins/hostile/`: the sandbox escape suite.

## 5. Entry and exit criteria per milestone
- **Entry:** dependencies archived; spikes for the milestone resolved and recorded.
- **Exit:** every AC for the milestone passes (automated or signed), with no open High-severity defects. Budgets met. Visual baselines approved.

## 6. Hardware sign-off checklist (excerpt; full list generated from the ACCEPTANCE-MATRIX rows marked HW)

| AC | Procedure | Pass condition |
|---|---|---|
| AC-1.2 | 10 fingers for 30 s, `edgeline touch --live` | 10 stable IDs, no merges |
| AC-1.3 | Theme mode, run `libinput debug-events --device <node>` as root in another TTY, touch the panel | No events printed |
| AC-1.4 | `kill -9` the agent in Theme mode | Desktop touch works within 1 s |
| AC-1.8 | Toggle the mode while a finger is down | No stuck contact; next desktop tap works |
| AC-1.9 | Desktop mode, tap the Edge's centre | The pointer or tap lands on the Edge |
| AC-1b.3 | Barriers on, the Edge in 4 arrangements | The pointer never enters |
| AC-2.2 to AC-2.4 | Hotkey hold, advance, autorepeat | As specified |
| AC-2.6 | Fresh user approves the GNOME shortcut dialog | Tap and hold work |
| AC-2.11 | 100 taps on a live-updating button | 100 clicks |
| AC-5.2.1 | Player matrix | Controls work |
| AC-5.3.3 | Shortcut key after reboot | No second prompt |
| AC-5.8.1 | Speaking indicator with a second account | At most 300 ms |

## 7. Defect severity

| Sev | Definition | Release rule |
|---|---|---|
| High | Input stuck or lost, security boundary broken, data loss, crash loop | Blocks the milestone |
| Med | Feature broken with a workaround; budget exceeded by more than 10% | Fix before the next release |
| Low | Cosmetic, copy, minor layout | Backlog |

## 8. Regression gates in CI
- Unit, replay, Playwright and visual diff must pass.
- Perf smoke: agent idle CPU and stage idle paint count within budget plus 10%.
- `openspec validate --all --strict`.
- License check (third-party notices for vendored code and fonts).
