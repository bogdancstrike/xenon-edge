# Discord Command Center

An iCUE widget for the Xeneon Edge that controls the Discord desktop app through Discord's local RPC.

## What it does

- **Voice:** shows the channel and server, the people in it with live speaking rings, mute and deafen state, and your ping.
- **Controls:** mute, deafen, disconnect, mic volume and output volume. Long-press (or tap, in larger slots) a person to change their volume or mute them for you only.
- **Messages:** an unread counter and a list of your recent Discord notifications. Tap one to open that channel in Discord. Use **Show Message Text** to hide message text for privacy.
- **Friends online**, where Discord allows it (see Limits below).
- **Servers:** browse servers and their channels. Tap a voice channel to join it. Tap a text channel to open it in Discord.
- **Layout by size:** the S slot is a compact voice bar. M adds tabs. L shows Voice, Messages and tabs side by side. XL shows all four panels. Vertical slots stack the panels.

## Setup (one time)

1. In the Discord Developer Portal, open your own app (its client ID goes in the widget's settings), go to **OAuth2** and:
   - add the redirect `http://localhost:47850/api/discord/callback`
   - copy the **Client Secret** (or press Reset Secret)
2. Start the Xenon Edge Companion (`companion\start.ps1`) and open <http://localhost:47850>.
3. Paste your app's client ID and client secret into the **Discord Command Center** card, press **Connect Discord**, and approve the prompt that opens inside Discord.

The login is saved in `companion\data\discord\token.json` and refreshes automatically. To unlink, press **Disconnect** on the settings page.

## Limits

- Discord RPC only works for the app's owner and the testers listed under App Testers. Add anyone else who will use it there.
- **Friends online** needs the `relationships.read` scope, which Discord usually grants only to approved apps. The companion asks for it once. If Discord refuses, the companion connects without it and the Friends panel explains why.
- **Unread messages** count the notifications Discord sends to RPC clients after the widget connects. They are not the full unread state of every channel.

## Companion API (`/api/discord/...`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/state` | Full snapshot |
| GET (SSE) | `/events` | `state`, `speaking`, `notification` events |
| POST | `/connect`, `/logout` | Link or unlink Discord |
| POST | `/voice/mute`, `/voice/deaf` | Toggle, or set with `{mute}` / `{deaf}` |
| POST | `/voice/settings` | `{inputVolume 0-100, outputVolume 0-200}` |
| POST | `/voice/join`, `/voice/leave` | `{channelId}` |
| POST | `/voice/user` | `{userId, volume 0-200, mute}` |
| POST | `/text/select` | `{channelId}`: opens the channel in Discord |
| POST | `/notifications/read`, `/notifications/clear` | Mark read, or clear the list |
| GET | `/guilds`, `/channels/:guildId` | Server navigation |
| GET | `/img/:kind/:id/:hash` | Cached proxy for Discord avatars and server icons |

To preview the design without Discord, open `build/discord/index.html?demo=1` through the companion's `/preview/` route.
