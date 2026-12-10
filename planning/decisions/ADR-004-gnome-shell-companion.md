# ADR-004: A minimal GNOME Shell extension for compositor-only capabilities

- Status: Accepted
- Date: 2026-12-10
- Change: `add-gnome-shell-companion`

## Context
On GNOME 50 Wayland, ordinary clients can't confine the global pointer, observe the clipboard in the background, or place and stack windows on a chosen monitor. The user asked for input lock (mouse blocked from the Edge while a theme is on), clipboard history, and workspaces that arrange apps.

## Decision
- Ship `edgeline-companion@edgeline.dev`. It exports a narrow D-Bus API (`dev.edgeline.Shell1`) callable only by the agent after a token handshake. It provides barriers, clipboard watch/get/set, stage and window placement, and modifier state.
- It fails open when the agent's bus name disappears.
- Every dependent feature has a documented degraded mode without it.

## Alternatives considered
| Option | Why rejected |
|---|---|
| No extension; accept the limits | Loses input-lock mouse confinement, clipboard history and workspace placement on Tier 1 |
| A general "automation" extension (arbitrary JS eval over D-Bus) | Unacceptable attack surface |
| Use existing extensions (GPaste, clipboard indicators) | Not designed as an API for a third party; can't guarantee their presence |
| Ask GNOME for portals | Correct long-term, not available now |

## Consequences
- An extra component to maintain across GNOME releases (R4). Kept under about 600 lines with nested-shell CI.
- The first install may need a log-out for gnome-shell to pick up a new extension under Wayland.
