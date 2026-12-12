# Tasks: add-plugin-clipboard (M5.4)

## 1. Provider
- [x] 1.1 Watch the clipboard. Built in the main process instead of the companion (no re-login needed): it polls once a second while on, text and HTML first, pictures decoded at most every 2.5 s, within the size caps (100k characters, 12 MB)
- [x] 1.2 Sensitivity pipeline: the password manager's secret flag (x-kde-passwordManagerHint), the password and token heuristic, the app deny list via the agent's focused app (AC-5.4.1)
- [x] 1.3 Store (JSON plus one PNG per picture, mode 0600, instead of SQLite), dedupe by content hash, history size, expiry, favourites and groups, "move used to top" (AC-5.4.3)
- [x] 1.4 Restore through Electron's clipboard, with plain-text conversion of rich items (AC-5.4.2)
- [ ] 1.5 Optional at-rest encryption (key in the Secret Service)
- [x] 1.6 Opt-in onboarding: explains what is stored and where. Off by default (AC-5.4.4)

## 2. Front end
- [x] 2.1 S to XL layouts: History and Favourites tabs, a tile can open on Favourites; even card grid sized to the tile, a sideways row on short tiles
- [ ] 2.2 Search with on-screen keyboard (open). Filters (text, links, pictures) done
- [ ] 2.3 Item long-press menu: copy, copy as plain text, favourite, delete done; rename and move to group are in the store but have no panel UI yet
- [x] 2.4 Picture thumbnails (PNG, 240 px, made once and cached)

## 3. Verification
- [x] 3.1 Password manager copy never stored (AC-5.4.1): unit checks, and live a copied token was skipped
- [ ] 3.2 Restore and Ctrl+V into gedit and Firefox (AC-5.4.2): restore verified by reading the system clipboard back; pasting into apps still to try by hand
- [x] 3.3 Favourites survive history clearing (AC-5.4.3)
- [x] 3.4 Fresh install stores nothing until enabled (AC-5.4.4)
