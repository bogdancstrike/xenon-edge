# Change: Spotify, YouTube Music and Slack plugins (M5.12)

## Why
The owner asked for integrations with Spotify, YouTube Music and Slack, with any key or login set up
where the widget is configured.

## What Changes
- A shared music player in the plugin kit (`plugin-kit/media-player.js`) over MPRIS, used by two plugins.
- The agent reports every MPRIS player (`media.players`) and `media.control` can aim at one player and
  seek, set position, volume, shuffle and repeat.
- Spotify plugin: playback with no setup; optional account (PKCE, user's own client ID) for likes,
  queue, playlists and devices (`ui/providers/spotify.js`).
- YouTube Music plugin: browser tab or desktop app; the desktop app's API Server adds like, dislike
  and the queue.
- Slack plugin: status presets, presence, Do Not Disturb, mentions and unread DMs with a user token
  from a supplied app manifest (`ui/providers/slack.js`).
- Account setup cards shown in the Dashboard editor's widget settings and on the Plugins page.

## Impact
- Specs: plugin-music-slack (new).
- Code: agent MprisWatcher and Api, ui main/preload, plugin-frames, providers, plugin kit, three bundled plugins.
