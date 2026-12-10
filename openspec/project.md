# Project Context: EdgeLine Next

## Purpose

EdgeLine is native Linux control software for the Corsair Xeneon Edge, a 14.5 inch
2560x720 touchscreen strip (USB IDs: display control `1b1c:1d0d`, touch controller
`27c0:0859`). Upstream: https://github.com/aabdelghani/corsair-xeneon-edge-linux (v0.7.0).

"EdgeLine Next" is the set of changes in `openspec/changes/` that turns EdgeLine from a
picture-control app with a fixed dashboard into a touch-first panel platform:

- the agent owns touch input through evdev, which also makes it work on Wayland
- Theme mode and Desktop mode, switched by a tap/hold hotkey (default Alt+`)
- multiple pages, each with its own theme and layout
- a sandboxed plugin platform with a shared UI kit and design system
- compatibility with iCUE (Elgato) widgets
- eight first-party plugins: System Stats, Media Center, Launcher and Macro Deck,
  AI and Agent Monitor, Discord, Clipboard, Steam Hub, Task Board

## Target platform (tiers)

| Tier | Platform | Meaning |
|---|---|---|
| 1 | Ubuntu 26.04 LTS, GNOME 50, Wayland session (Wayland-only), x86_64, NVIDIA or AMD | Every requirement must pass here. CI and hardware sign-off run here. |
| 2 | Other GNOME 48+ Wayland distros; KDE Plasma 6 Wayland | Best effort. A feature may degrade, but the UI must show the degraded state. |
| 3 | X11 sessions (non-GNOME desktops); Hyprland | Kept working where it already works. No new feature may depend on X11. |

Consequences of Tier 1 (GNOME 50 is Wayland-only and has no Xorg session):

- `xinput` and XI2 only see Xwayland's virtual devices, never the real digitizer. They
  MUST NOT be on any Tier 1 code path.
- Global pointer barriers, background clipboard monitoring, and window placement on a
  chosen monitor are not available to ordinary Wayland clients on GNOME. They are
  provided by the optional **EdgeLine Shell Companion** GNOME Shell extension (ADR-004).
- Global shortcuts use `org.freedesktop.portal.GlobalShortcuts`, supported by GNOME 48
  and later.
- Synthetic input (Macro Deck) uses the RemoteDesktop portal with libei.
- Electron renderers run under the Ubuntu AppArmor user-namespace policy, so the package
  ships an AppArmor profile.

## Tech stack

| Layer | Technology |
|---|---|
| Agent | C++17, Qt 6 Core/Network/DBus, libevdev, libudev, hidapi-hidraw, libpulse (PipeWire), libpipewire-0.3, NVML (loaded with dlopen at runtime), libsecret |
| UI host | Electron (current LTS line, at least 33), vanilla JS and TypeScript, no remote origins |
| Plugins | HTML/CSS/TS front ends in sandboxed iframes. Providers are separate executables in any language (reference providers in C++ or Python 3) |
| Shell companion | GNOME Shell extension (GJS, ESM), D-Bus name `dev.edgeline.Shell1` |
| IPC | NDJSON over `$XDG_RUNTIME_DIR/edgeline.sock` (mode 0600). Session D-Bus for the companion and portals |
| Packaging | `.deb` for Ubuntu 26.04 (resolute), AppImage (Tier 2), udev rules, AppArmor profile, systemd user unit |
| Tests | C++ `CHECK` suites (ctest), `node --test`, Playwright for Electron, replay fixtures, a uinput virtual touchscreen in a VM |

## Architecture principles

1. **One owner per device.** The agent owns every device and the UI owns none. Plugins
   own nothing. They ask.
2. **Fail open for input.** If the agent dies, the user gets their touchscreen and mouse
   back without doing anything (the kernel releases the evdev grab, and the barriers die
   with the companion's D-Bus peer).
3. **No forks on hot paths.** Nothing that runs per frame, per sample or per RPC call may
   spawn a process.
4. **Pay only for what is visible.** Hidden pages, blanked panels and Desktop mode cost
   close to nothing.
5. **Say what does not work.** A degraded or unsupported feature is shown in the UI with
   the reason. It is never hidden and never faked.
6. **Least privilege for plugins.** Plugins have no network, no filesystem and no exec
   unless a permission the user approved grants it.
7. **Secrets never go in config files.** Tokens go in the Secret Service (GNOME Keyring)
   through libsecret.

## Conventions

- Change IDs: verb-led kebab-case (`add-`, `update-`, `harden-`, `remove-`).
- Requirements use SHALL or MUST. Every requirement has at least one `#### Scenario:`.
- Acceptance-criterion IDs (`AC-<milestone>.<n>`) are embedded in scenario titles and
  traced in `planning/ACCEPTANCE-MATRIX.md`.
- Bug IDs (`B1`..`B12`) refer to `planning/ANALYSIS.md`.
- RPC method names are `domain.verb`. Events are `domain` or `domain.sub`.
- Commit style is unchanged from upstream: imperative, explains the why.
- C++ tests use the existing `CHECK` macro, never `assert`, because asserts compile out
  under NDEBUG.

## Domain glossary

| Term | Meaning |
|---|---|
| Stage | The single Electron window that covers the Edge in Theme mode |
| Theme mode | The stage is visible and the agent owns touch (and the mouse, if input lock is on) |
| Desktop mode | The stage is hidden and touch belongs to the compositor |
| Page | A named layout of tiles with its own theme |
| Tile | One placed instance of a plugin on a page |
| Slot size | S, M, L or XL: the size classes a plugin supports, mapped to grid spans |
| Provider | A plugin back end process that publishes topics on the agent's provider bus |
| Skin | A plugin-agnostic visual preset: theme tokens, material, font, background |
| Companion | The EdgeLine Shell Companion GNOME Shell extension |

## External constraints

- **Discord local RPC.** Requires an approved app or membership of the app's tester list
  (at most 50 testers). Only one app at a time may modify voice settings.
- **Steam.** The local library is read from files. Deals and store data need network
  permission and a configurable provider.
- **Todoist.** Personal API token, sent only to the Todoist API host.
- **iCUE widgets.** Their licences belong to their authors. EdgeLine imports only files
  the user supplies and never redistributes them.
- **Trademarks.** Corsair, Elgato, iCUE, Discord, Steam, Spotify and Todoist are used
  descriptively only. Plugin names stay generic.
