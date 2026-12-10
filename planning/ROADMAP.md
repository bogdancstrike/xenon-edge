# Roadmap and Milestones

Assumptions: one experienced engineer, about 4 productive days a week. Start date is a placeholder (Monday 4 January 2027). Durations include tests and docs. Hardware sign-off happens on the reference machine: Ubuntu 26.04, GNOME 50 Wayland, Xeneon Edge, NVIDIA GPU.

## Milestones

| ID | Change | Weeks | Depends on | Exit criteria (all ACs pass) | Release |
|---|---|---|---|---|---|
| M0 | `harden-agent-runtime` | 1.5 | — | AC-0.1 to AC-0.6 | — |
| M1 | `add-evdev-touch-ownership` | 2 | M0 | AC-1.1 to AC-1.10 | — |
| M1b | `add-gnome-shell-companion` | 1.5 | M0 | AC-1b.1 to AC-1b.5 | — |
| M2 | `add-display-modes-and-pages` | 2 | M1, M1b | AC-2.1 to AC-2.12 | **v0.8 "Touch & Modes" (alpha)** |
| M3 | `add-design-system` | 2.5 | M2 | AC-3.1 to AC-3.11 | — |
| M4 | `add-plugin-platform` | 3 | M3 | AC-4.1 to AC-4.6 | — |
| M4b | `add-icue-widget-compat` | 1 | M4 | AC-4b.1 to AC-4b.3 | **v0.9 "Platform" (beta)**: built-in tiles as plugins |
| M5.1 | `add-plugin-system-stats` | 1.5 | M4 | AC-5.1.x | — |
| M5.2 | `add-plugin-media-center` | 2 | M4 | AC-5.2.x | — |
| M5.3 | `add-plugin-launcher-deck` | 1.5 | M4, M1b | AC-5.3.x | v0.9.1 |
| M5.4 | `add-plugin-clipboard` | 1.5 | M4, M1b | AC-5.4.x | — |
| M5.5 | `add-plugin-steam-hub` | 1.5 | M4 | AC-5.5.x | — |
| M5.6 | `add-plugin-task-board` | 1.5 | M4 | AC-5.6.x | v0.9.2 |
| M5.7 | `add-plugin-ai-agent-monitor` | 2.5 | M4 | AC-5.7.x | — |
| M5.8 | `add-plugin-discord` | 2 | M4 (spike from W15) | AC-5.8.x | v0.9.3 |
| M6 | `update-packaging-ubuntu` | 1 | all | AC-6.1 to AC-6.5 | **v1.0** |

Total: about 29 weeks for one engineer. With two engineers, M1 and M1b run in parallel, M3 overlaps M4's agent-side work, and the M5 plugins split by two, for about 18 weeks.

## Timeline

```mermaid
gantt
  dateFormat  YYYY-MM-DD
  title EdgeLine Next (single engineer, placeholder start)
  section Foundation
  M0 harden-agent-runtime        :m0, 2027-01-04, 8d
  M1 evdev touch ownership       :m1, after m0, 10d
  M1b GNOME companion            :m1b, after m1, 8d
  M2 modes, hotkey, pages, stage :m2, after m1b, 10d
  section Experience
  M3 design system and editor    :m3, after m2, 13d
  M4 plugin platform             :m4, after m3, 15d
  M4b iCUE compatibility         :m4b, after m4, 5d
  section Plugins
  M5.1 System Stats              :p1, after m4b, 8d
  M5.2 Media and Music           :p2, after p1, 10d
  M5.3 Launcher and Deck         :p3, after p2, 8d
  M5.4 Clipboard                 :p4, after p3, 8d
  M5.5 Steam Hub                 :p5, after p4, 8d
  M5.6 Task Board                :p6, after p5, 8d
  M5.7 AI and Agent Monitor      :p7, after p6, 13d
  M5.8 Discord                   :p8, after p7, 10d
  section Release
  M6 Packaging Ubuntu 26.04      :m6, after p8, 5d
```

## Spikes (scheduled at the start of their milestone; each result goes into the ADR)

| Spike | Milestone | Question | Fallback if negative |
|---|---|---|---|
| S1 | M1 | Does `EVIOCGRAB` with a finger down leave a stuck touch in Mutter? | Defer the grab until all contacts lift, with a 1 s timeout |
| S2 | M2 | Does GNOME 50's GlobalShortcuts portal emit `Deactivated` on release? | Companion `GetModifiers` polling |
| S3 | M2 | Can the portal bind `Alt+grave` while GNOME's `switch-group` uses it? | Conflict wizard; default combo changed to `Super+grave` |
| S4 | M4b | `.icuewidget` container format and provider API shapes | Folder import only; partial provider coverage |
| S5 | M5.8 | Which RPC scopes does a tester app get today? | Voice-only plugin; chat pane hidden |
| S6 | M3 | Video background decode path in Electron on NVIDIA and AMD under Xwayland | Shader and image backgrounds only on affected GPUs |

## Definition of Done (every change)

1. Every scenario has an automated test, or a signed row in the hardware checklist.
2. `openspec validate <change> --strict` passes.
3. The performance budgets (`PERFORMANCE-BUDGETS.md`) are re-measured. No regression over 10%.
4. Every new RPC method is documented in the README method table. Every new permission is documented in the SDK.
5. The threat model is updated if the change adds an input, a secret, a network path or exec.
6. Screenshots are refreshed for user-visible changes.
7. The change is archived after release.

## Releases

| Version | Contents | Audience |
|---|---|---|
| v0.8 alpha | Agent hardening, evdev touch, companion, Theme/Desktop, hotkey, pages, single stage | The user plus early testers with an Edge |
| v0.9 beta | Design system, plugin platform, iCUE import, built-ins as plugins | Wider testers, plugin authors |
| v0.9.x | Plugins in waves: (Stats, Media, Deck), (Clipboard, Steam, Tasks), (AI, Discord) | Testers |
| v1.0 | Ubuntu 26.04 package, onboarding, doctor, docs | Public |
