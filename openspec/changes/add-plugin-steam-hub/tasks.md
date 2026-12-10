# Tasks: add-plugin-steam-hub (M5.5)

## 1. Provider
- [ ] 1.1 Steam root discovery (deb, snap, flatpak). Parse `libraryfolders.vdf` and `appmanifest_*.acf`. inotify updates (AC-5.5.1)
- [ ] 1.2 Local art resolver for capsule, hero and logo, supporting both the flat and the per-app-folder cache layouts, with a generated placeholder
- [ ] 1.3 Launch through `steam://rungameid/` via the OpenURI portal. Running-game and session-time detection from `registry.vdf` (AC-5.5.2)
- [ ] 1.4 Deals source interface. CheapShark implementation (Steam store filter, 30-minute cache, rate limit). Off until enabled (AC-5.5.3)
- [ ] 1.5 Wishlist with stored price history. Price-drop badge

## 2. Front end
- [ ] 2.1 Library grid with virtualised scrolling (handles 1000+ games at 60 fps), search with on-screen keyboard, sort, favourites
- [ ] 2.2 Showcase carousel (hero art, logo overlay, swipe through)
- [ ] 2.3 Deals list and grid with category filter, discount badge and store link
- [ ] 2.4 S to XL layouts, portrait variants. Optional video background from skin settings

## 3. Verification
- [ ] 3.1 Library matches the installed games across two library folders (AC-5.5.1)
- [ ] 3.2 Launch from the panel and see the "Now playing" state (AC-5.5.2)
- [ ] 3.3 Network audit: with deals off, the provider makes zero requests (AC-5.5.3)
- [ ] 3.4 1000-game fixture scroll performance (AC-5.5.4)
