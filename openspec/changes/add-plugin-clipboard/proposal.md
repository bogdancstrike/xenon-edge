# Change: Clipboard plugin (M5.4)

## Why
The user wants the equivalent of the marketplace Clipboard widget:
- a newest-first history of text, links, formatted text, images and screenshots
- tap to put an item back on the clipboard; copy formatted text as plain text
- permanent favourites with names and groups, typed on an on-screen keyboard
- search with type filters
- automatic expiry, configurable size, and "move used items to top"
- recent and favourites shown side by side, stacked or as tabs
- password-like text skipped; history off until enabled; history paused while hidden

On GNOME Wayland a background client cannot read the clipboard, so this needs the companion's clipboard capability.

## What Changes
- Plugin `dev.edgeline.clipboard` with a provider in the agent (`clip.*`) fed by the companion's `ClipboardChanged` signal and `GetClipboard`.
- Item types: plain text, URL (detected), rich text (`text/html`, with a plain fallback), image (`image/png`), file list (`text/uri-list`, references only).
- Storage: SQLite in `~/.local/share/edgeline/clipboard.db` (0600), images as WebP files beside it, with an optional encryption key stored in the Secret Service.
- Privacy defaults:
  - off until enabled
  - offers marked sensitive by the companion are skipped
  - a heuristic skips password-like strings (high entropy, no spaces, 8 to 64 characters, mixed classes) unless the user disables it
  - an app denylist (password managers, by app id)
  - "pause history" switch
  - clear all
- Restore: tapping an item calls `SetClipboard` through the companion. Then a toast says "Copied. Press Ctrl+V".
- Layouts: S (last item with a copy button), M (recent list), L (recent and favourites split, adjustable ratio, or stacked, or tabs), XL (search, filters, groups sidebar, image grid).

## Impact
- Affected specs: new `plugin-clipboard`
- Code: `agent/src/providers/clipboard/*`, `plugins/clipboard/*`
- Depends on: `add-gnome-shell-companion` (clipboard capability), `add-plugin-platform`, `add-design-system` (on-screen keyboard)
