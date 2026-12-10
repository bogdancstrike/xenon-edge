# EdgeLine Next: specifications and plan

OpenSpec-style specification, plan and acceptance criteria for evolving
[EdgeLine](https://github.com/aabdelghani/corsair-xeneon-edge-linux) (Corsair Xeneon Edge
on Linux) into a touch-first panel platform. **Primary target: Ubuntu 26.04 LTS, GNOME 50,
Wayland.**

## What's inside

```
README.md                         this index
openspec/
  project.md                      context, platform tiers, stack, conventions, glossary
  AGENTS.md                       workflow for humans and coding assistants
  specs/                          baseline (upstream v0.7.0) capabilities that changes modify
    agent-runtime/  touch-input/  panel-dashboard/
  changes/                        16 changes = milestones; each has proposal, tasks, spec deltas (+ design)
planning/
  ROADMAP.md                      milestones, Gantt, spikes, definition of done, releases
  ANALYSIS.md                     upstream review: architecture, bugs B1-B12, efficiency, references
  PLATFORM-UBUNTU-26.04.md        Wayland-only consequences and the mechanism matrix
  DESIGN-LANGUAGE.md              visual direction, tile anatomy, motion, per-plugin signatures
  TEST-PLAN.md                    levels, environments, fixtures, entry/exit, hardware checklist
  ACCEPTANCE-MATRIX.md            all 92 acceptance criteria traced to change, requirement, verification (generated)
  PERFORMANCE-BUDGETS.md          CPU, RAM, latency and wakeup budgets
  SECURITY-THREAT-MODEL.md        STRIDE threats T1-T14 and controls
  RISKS.md                        risk register R1-R14
  OPEN-QUESTIONS.md               decisions needed from the product owner
  decisions/ADR-001..007          architecture decision records
  schemas/                        JSON Schemas: plugin manifest v1, pages v1, skin v1
tools/spec_check.py               offline structure checker + matrix generator
```

## Milestones at a glance

| ID | Change | Tasks | Delivers |
|---|---|---|---|
| M0 | `harden-agent-runtime` | 24 | non-blocking agent, NVML, refcounted streams, Edge identity, replay harness |
| M1 | `add-evdev-touch-ownership` | 20 | touch on Wayland, exclusive grab, kernel-timed gestures, lock zone everywhere |
| M1b | `add-gnome-shell-companion` | 15 | pointer barriers, clipboard access, stage and window placement on GNOME |
| M2 | `add-display-modes-and-pages` | 25 | Theme/Desktop modes, **Alt+` tap toggles / hold opens page picker**, pages with own skin, input lock, single stage |
| M3 | `add-design-system` | 26 | tokens, 24+ skins, accent sliders, card, corner and font styles, animated backgrounds, UI kit, on-screen keyboard, layout editor |
| M4 | `add-plugin-platform` | 21 | sandboxed plugins, permissions, providers, secrets, SDK CLI |
| M4b | `add-icue-widget-compat` | 12 | import and run iCUE widgets |
| M5.1 to M5.8 | 8 plugin changes | 117 | System Stats, Media & Music + Audio Mixer, Launcher & Macro Deck, Clipboard, Steam Hub, Task Board, AI & Agent Monitor, Discord |
| M6 | `update-packaging-ubuntu` | 10 | .deb for 26.04, AppArmor, udev, systemd user unit, onboarding, doctor |

Total: 270 tasks and 92 acceptance criteria, about 29 engineer-weeks (about 18 with two engineers).

## Using it

```sh
# offline checks + regenerate the matrix
python3 tools/spec_check.py --write-matrix

# official validator (Node 20+)
npx @fission-ai/openspec validate --all --strict

# start work: read the change, implement tasks in order, prove every scenario
less openspec/changes/harden-agent-runtime/proposal.md
```

Copy `openspec/` into the EdgeLine repository root, or into a fork, to use it with the
OpenSpec CLI and with coding assistants that read `openspec/AGENTS.md`.

## Key decisions (read these first)

1. **ADR-001**: the agent owns touch through evdev with `EVIOCGRAB`. This is required on Ubuntu 26.04, where xinput can't reach the device.
2. **ADR-002**: the agent's hotkey state machine uses the GlobalShortcuts portal for tap/hold, with fallbacks.
3. **ADR-003**: plugins are sandboxed iframes in one stage plus supervised provider processes, with an iCUE shim on top.
4. **ADR-004**: a minimal GNOME Shell companion for barriers, clipboard and placement, which fails open.
5. **ADR-005**: OKLCH-derived semantic tokens and skins, with a shared UI kit.
6. **ADR-006**: secrets live in the Secret Service and are never readable by plugin UIs.
7. **ADR-007**: inference metrics come through PromQL.

## Known limits, stated up front

- Discord: "friends online" isn't available without Discord's approval, and exact unread counts have no API. Voice, navigation and (if the scope is granted) read-only chat are specified.
- Without the GNOME companion: touch blocking still works, but the mouse is only ignored on the Edge, not confined. Clipboard history and workspace placement are unavailable.
- iCUE widgets that need Windows-only providers (FPS, Stream Deck) show their own fallback.

Not affiliated with Corsair, Elgato, Discord, Valve, Spotify or Todoist. Names are used descriptively.
