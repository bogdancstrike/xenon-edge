# Platform notes: Ubuntu 26.04 LTS (Tier 1)

## Facts that shape the design

- Ubuntu 26.04 LTS "Resolute Raccoon" ships GNOME 50 and Linux 7.0. The desktop is **Wayland-only**: there is no "Ubuntu on Xorg" session. X11 applications still run through Xwayland.
- GNOME 48 and later implement `org.freedesktop.portal.GlobalShortcuts`. The portal spec defines `Activated` and `Deactivated` signals. Whether GNOME 50 delivers `Deactivated` on key release is unverified (spike S2).
- GNOME (Mutter) does not implement wlroots or ext data-control, so background clipboard access needs a GNOME Shell extension.
- Ordinary Wayland clients cannot position windows, confine the global pointer, or inject input without portals.
- Ubuntu restricts unprivileged user namespaces through AppArmor, so Electron's sandbox needs a profile when it's installed from a `.deb`.

## Mechanism matrix

| Need | Tier 1 mechanism (GNOME 50 Wayland) | Without companion | Tier 3 (X11) |
|---|---|---|---|
| Read touch | evdev (libevdev) on the digitizer node | same | same (XI2 legacy kept) |
| Block touch (Theme mode) | `EVIOCGRAB` | same | same |
| Desktop touch mapping | GNOME touchscreen `output` setting | same | `xinput map-to-output` |
| Block mouse from Edge | Companion `Meta.Barrier` | Stage ignores mouse; UI says "not confined" | XFixes pointer barriers |
| Stage placement on the Edge | Xwayland stage window plus companion `PlaceStage` | Xwayland bounds (works, weaker stacking) | Native X11 |
| Hotkey press | GlobalShortcuts `Activated` | same | `XGrabKey` |
| Hotkey release (hold detection) | `Deactivated` (S2), else companion `GetModifiers` poll | Discrete commands only | KeyRelease |
| Clipboard history | Companion `Meta.Selection` | Unavailable (stated) | XFixes selection events |
| Send key shortcuts (Deck) | RemoteDesktop portal plus libei | same | XTest |
| Window placement (workspaces) | Companion `PlaceWindow` | Launch only, no placement | EWMH |
| Edge identity | `org.gnome.Mutter.DisplayConfig.GetCurrentState` | same | DRM EDID |
| Notifications out | `org.freedesktop.portal.Notification` / FDO | same | same |
| Open URLs and apps | OpenURI portal, `systemd-run --user --scope` | same | same |
| Secrets | Secret Service (GNOME Keyring) via libsecret | same | same |

## Ubuntu-specific gotchas

- **Ubuntu Dock** may extend to the Edge when "show on all displays" is on. The companion offers to keep it off the Edge.
- **Fractional scaling**: Xwayland apps on fractionally scaled outputs may render blurry unless `xwayland-native-scaling` is enabled (GNOME 47+ experimental feature). The stage is rendered at the Edge's native 1x scale, and the first-run wizard checks this.
- **Snap or flatpak Discord, Steam and Spotify**: socket and file paths differ. Every provider checks all three install types.
- **t64 library names** (`libpipewire-0.3-0t64` and so on) in `.deb` dependencies.
- **NVIDIA**: NVML comes from the proprietary driver package (`libnvidia-compute-*`). The open kernel modules ship the same userspace NVML.
