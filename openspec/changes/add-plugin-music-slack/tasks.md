# Tasks: add-plugin-music-slack (M5.12)

## 1. Agent
- [x] 1.1 MprisWatcher keeps every player (service, URL, track id, volume, shuffle, loop, can-seek); `media.players` RPC; `players` in the sensor snapshot; unit tests for matching by name, bus name and site
- [x] 1.2 `media.control` aims at a player (`player`: short name, bus name or a site in the track URL) and adds play, pause, stop, seek, position, volume, shuffle and loop (AC-5.12.1, AC-5.12.2)
- [x] 1.3 Fake MPRIS player fixture (`agent/tests/fixtures/fake-mpris-player.py`) for tests without accounts

## 2. Plugin kit and plugins
- [x] 2.1 Shared player (`plugin-kit/media-player.{js,css}`): strip, mini, card, wide (extras pane) and portrait layouts; seek by tap and drag; volume; marquee; vinyl cover; sample data (AC-5.12.3)
- [x] 2.2 `kit/media-art` serves only covers that players publish right now (AC-5.12.4)
- [x] 2.3 Spotify plugin, with like, Up next, playlists and the device chip when the account is connected
- [x] 2.4 YouTube Music plugin, with the desktop app's API Server (connect, like, dislike, queue)
- [x] 2.5 Slack plugin: presets, clear-after, presence, pause, mentions and DMs, strip/card/wide/portrait (AC-5.12.8)

## 3. Accounts
- [x] 3.1 Spotify provider: PKCE on a 127.0.0.1 loopback, refresh, 401 retry, 429 back-off, Premium errors, CDN-only images (AC-5.12.5)
- [x] 3.2 Slack provider: user token checked with auth.test before it is kept; status, presence, DND, mentions, unread DMs; slack:// links only (AC-5.12.6, AC-5.12.9)
- [x] 3.3 Setup cards in the Dashboard editor's widget settings and on the Plugins page; tiles cannot log in or out (AC-5.12.7)
- [x] 3.4 `ui/test/services.test.js`: both providers against fake APIs, including the PKCE login and a forged callback

## 3b. Browser sign-in
- [x] 3b.1 `ui/providers/oauth.js`: loopback server (127.0.0.1, localhost also on ::1), PKCE, state check, branded landing page, encrypted token file, built-in clients from `oauth-clients.json` (AC-5.12.10)
- [x] 3b.2 Spotify on the shared module; Slack OAuth v2 with PKCE (user scopes, rotating tokens, revoke on sign-out, pasted xoxp- still accepted); manifest with `pkce_enabled`, localhost redirect and token rotation, one-click "Create the Slack app" link (AC-5.12.10, AC-5.12.11)
- [x] 3b.3 Google provider for YouTube Music: desktop client, any loopback port, likes and dislikes (`videos.rate`), playlists, the song by address or one cached search; the tile uses it when the desktop app's API is not on (AC-5.12.12)
- [x] 3b.4 Account cards: one Sign in with … button, who is signed in with picture, Cancel while waiting, "use your own app" with steps; bundled plugins get permissions added in an update (not ones the user turned off)
- [x] 3b.5 Tests: Slack sign-in, renewal and revoke; Google sign-in on a free port, rating, search cache, playlists, revoked grant; forged and denied callbacks; built-in clients; bundled permission update
- [ ] 3b.6 Real sign-in with each service: needs app registrations in `oauth-clients.json` or the owner's own apps (docs/ACCOUNTS.md)

## 4. Sign-off
- [x] 4.1 On the panel with the virtual touchscreen: next and seek reach only the Spotify player
- [ ] 4.2 With a real Spotify account, Slack workspace and the YouTube Music desktop app (needs the owner's accounts)
