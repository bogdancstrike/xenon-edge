# Xenon-Edge Companion (GNOME Shell extension)

A small extension that tells Xenon-Edge which **app** has focus on GNOME Wayland,
where ordinary apps cannot see it. It is what lets the Time Tracker count time in
native Wayland apps (the agent also reads XWayland windows by itself).

- Exposes `dev.edgeline.Shell1` at `/dev/edgeline/Shell` on the session bus:
  `GetFocus() → a{sv}` and the `FocusChanged(a{sv})` signal, with `appId`, `name`,
  `wmClass` and `xwayland`.
- Never reads window titles or contents, and changes nothing on the desktop.
- GNOME 48–50. The `.deb` installs it to `/usr/share/gnome-shell/extensions/`;
  turn it on with `gnome-extensions enable edgeline-companion@edgeline.dev`
  (a new extension may need one log-out first).
