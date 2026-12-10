# Change: Packaging and installation for Ubuntu 26.04 (M6)

## Why
Next adds a udev rule, a GNOME Shell extension, provider processes, new libraries and a plugin directory. Ubuntu 26.04 also enforces an AppArmor policy on unprivileged user namespaces, which Electron's sandbox needs. Installation must be one `apt install` plus at most one log-out, with no manual steps.

## What Changes
- `.deb` for Ubuntu 26.04 (resolute), amd64, with dependencies: libevdev2, libudev1, libpulse0, libpipewire-0.3-0t64, libsecret-1-0, libqt6core6t64, libqt6dbus6, libqt6network6, hidapi, ddcutil, python3, plus gnome-shell-extension-prefs recommended.
- Ships:
  - `udev/60-corsair-xeneon.rules` (existing) and `udev/61-edgeline-touch.rules` (new); postinst triggers udev
  - AppArmor profile `/etc/apparmor.d/edgeline` allowing `userns` for the Electron binary path, loaded in postinst
  - GNOME companion in `/usr/share/gnome-shell/extensions/edgeline-companion@edgeline.dev/`
  - systemd user unit `edgeline-agent.service` (`WantedBy=graphical-session.target`), started with the session, not by the UI
  - first-party plugins in `/usr/share/edgeline/plugins/`; user plugins in `~/.local/share/edgeline/plugins/`
- First-run wizard: group check (i2c), udev status, companion enable, hotkey approval (GNOME dialog), GNOME conflict check, Edge identification, and a touch calibration offer.
- `edgeline doctor`: one command that checks everything above and prints fixes.
- AppImage stays as a Tier 2 artefact (no udev, AppArmor or extension; the doctor explains what is missing).

## Impact
- Affected specs: new `packaging`
- Code: `packaging/deb/*`, `packaging/apparmor/edgeline`, `packaging/systemd/edgeline-agent.service`, `ui/renderer/onboarding/*`, `agent/src/cli/doctor.cpp`
- Depends on: all previous milestones (final integration)
