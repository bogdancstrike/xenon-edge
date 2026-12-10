# Change: Steam Hub plugin (M5.5)

## Why
The user wants the equivalent of the marketplace Steam Hub widget:
- browse installed games, search, sort and favourite them
- launch a game with one touch
- library and showcase views
- track Steam deals with art, price and discount; filter them, keep a widget-only wishlist, and open the store page
- skins with animated backgrounds, including video behind the library

On Linux the library can be read directly from Steam's files, with no companion app, no Steam password and no Web API key.

## What Changes
- Plugin `dev.edgeline.steam-hub` with a Python 3 provider (`steam.*`), shipped in the package.
- Library: find Steam roots (deb `~/.local/share/Steam`, snap `~/snap/steam/common/.local/share/Steam`, flatpak `~/.var/app/com.valvesoftware.Steam/.local/share/Steam`). Parse `steamapps/libraryfolders.vdf` and each `appmanifest_*.acf` (name, appid, size, last updated). Watch them with inotify.
- Art: from Steam's local library cache (`appcache/librarycache`: capsule, hero and logo images), served by the provider as files the host converts to data URIs. No network is needed for the installed library.
- Launch: `steam://rungameid/<appid>` through the OpenURI portal (works for deb, snap and flatpak installs). The running game and session time are detected from Steam's `registry.vdf` `RunningAppID`.
- Deals: a pluggable deals source. The default is the CheapShark public API filtered to the Steam store, behind the `url` permission and off until enabled. A widget-local wishlist with price-drop badges. Store pages open through `openExternal`.
- Views: Library (grid), Showcase (hero art carousel with the logo), Deals (list or grid), Wishlist. Favourites pinned first. Sort by name, last played, size or recently installed.
- Layouts: S (now playing or last played with a Play button), M (5 favourites row), L (library grid with search), XL (showcase hero plus library rail plus deals strip, optional video background).

## Impact
- Affected specs: new `plugin-steam-hub`
- Code: `plugins/steam-hub/` (front end and `provider/steam_provider.py` with a vendored VDF parser under its MIT licence)
- Depends on: `add-plugin-platform`, `add-design-system`
- Note: Steam is a trademark of Valve. The plugin name stays descriptive.
