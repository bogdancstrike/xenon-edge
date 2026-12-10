# Tasks: add-plugin-clipboard (M5.4)

## 1. Provider
- [ ] 1.1 Subscribe to the companion `ClipboardChanged`. Fetch by preferred MIME order (image/png, text/html, text/uri-list, text/plain) within the size caps
- [ ] 1.2 Sensitivity pipeline: companion flag, password heuristic, app denylist (AC-5.4.1)
- [ ] 1.3 SQLite store, dedupe by content hash, history size, expiry, favourites and groups, "move used to top" (AC-5.4.3)
- [ ] 1.4 Restore through `SetClipboard`, with plain-text conversion of rich items (AC-5.4.2)
- [ ] 1.5 Optional at-rest encryption (key in the Secret Service)
- [ ] 1.6 Opt-in onboarding: explains what is stored and where. Off by default (AC-5.4.4)

## 2. Front end
- [ ] 2.1 S to XL layouts. Split, stacked or tabs home with an adjustable split and a "favourites first" option
- [ ] 2.2 Search with on-screen keyboard. Filters (text, links, images)
- [ ] 2.3 Item long-press menu: copy as plain text, favourite, rename, move to group, delete
- [ ] 2.4 Image thumbnails (WebP) with lazy loading

## 3. Verification
- [ ] 3.1 Password manager copy never stored (AC-5.4.1)
- [ ] 3.2 Restore and Ctrl+V into gedit and Firefox (AC-5.4.2)
- [ ] 3.3 Favourites survive history clearing (AC-5.4.3)
- [ ] 3.4 Fresh install stores nothing until enabled (AC-5.4.4)
