# Tasks: add-plugin-launcher-deck (M5.3)

## 1. Provider
- [ ] 1.1 DesktopEntries: index XDG application dirs (including snap and flatpak exports), icon resolution, inotify refresh
- [ ] 1.2 Launch through `systemd-run --user --scope`. Track the unit for a running-state ring (AC-5.3.1)
- [ ] 1.3 Script runner: argv only (never `sh -c` with a user string unless the key explicitly is a shell script file), env allowlist, timeout, output ring buffer of 64 KB (AC-5.3.4)
- [ ] 1.4 PortalInput: RemoteDesktop portal session (keyboard device type), libei for key events. Persist the restore token so the user approves once (AC-5.3.3)
- [ ] 1.5 Workspaces: step runner. Wait for a window (companion window-created signal, matched by app id) and place it through `PlaceWindow`
- [ ] 1.6 Content hashing and the confirm-before-run gate (AC-5.3.2)

## 2. Front end
- [ ] 2.1 Key grid S to XL, folders, pages, press feedback (scale plus accent ring), running ring
- [ ] 2.2 Key editor on the panel (on-screen keyboard) and in the control window: type, icon picker, colour, label
- [ ] 2.3 Import and export of decks (`.edgedeck`), with every command shown at import

## 3. Verification
- [ ] 3.1 Launched app survives an agent restart (AC-5.3.1)
- [ ] 3.2 Tampered key refused until confirmed (AC-5.3.2)
- [ ] 3.3 Shortcut injection on GNOME 50 after one approval (AC-5.3.3)
- [ ] 3.4 Script timeout kills the whole process group (AC-5.3.4)
- [ ] 3.5 Workspace places three apps on the configured monitors (AC-5.3.5)
