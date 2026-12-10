# Change: Discord Command Center plugin (M5.8)

## Why
The user wants Discord voice and chat on the panel. Their list, plus the marketplace "My Discord Widget":
- voice participants with speaking highlight
- mute, deafen and volume
- per-user volume and local mute
- join and leave voice
- server and channel switching
- read-only text channels with links
- friends online and unread messages

## What Changes
- Plugin `dev.edgeline.discord` with a provider (`discord.*`) that speaks the Discord client's **local RPC over IPC** (`$XDG_RUNTIME_DIR/discord-ipc-N`, including the snap and flatpak socket paths).
- **Authorisation model:** the user registers their own Discord application and adds themselves as a tester. Discord limits RPC to approved apps or listed testers (up to 50). The client ID and client secret are stored in the Secret Service. The OAuth2 code from `AUTHORIZE` is exchanged for a token by the provider, and the token is refreshed automatically.
- Guided setup in the tile and the control window, with the steps and links, and a "Test connection" check.
- **Supported (subject to the scopes the user's app is granted):**
  - voice channel participants and speaking indicators (`VOICE_STATE_*`, `SPEAKING_START/STOP`)
  - self mute, deafen and input/output volume (`GET/SET_VOICE_SETTINGS`)
  - per-user volume and local mute (`SET_USER_VOICE_SETTINGS`)
  - join and leave voice (`SELECT_VOICE_CHANNEL`)
  - server and channel lists and navigation (`GET_GUILDS`, `GET_CHANNELS`, `SELECT_TEXT_CHANNEL`)
  - read-only messages of the selected text channel where the `messages.read` RPC scope is granted
  - links opened with confirmation
- **Unread messages:** counted from Discord's desktop notifications through the existing notification watcher ("new since you looked"). There is no API for exact unread counts.
- **Friends online: excluded.** It needs Discord's `relationships.read` approval. It will be added only if such approval is obtained. Self-bot or user-token methods are explicitly rejected.
- Handles Discord's single voice-settings controller: if another app holds voice settings, controls show "controlled by another app".
- Layouts: S (mute and deafen buttons plus a speaking dot), M (voice room avatars with speaking rings), L (voice room plus channel list), XL (servers rail, channels, voice room, read-only chat pane).

## Impact
- Affected specs: new `plugin-discord`
- Code: `plugins/discord/` (front end, provider with IPC framing: opcode, length, JSON)
- Depends on: `add-plugin-platform` (secrets, url permission for `discord.com` token exchange), `add-design-system`
- Risk: Discord can change RPC access. This plugin ships last and is isolated, so it blocks nothing else.

## Starting point
The owner's own iCUE widget `plugins/icue-widgets/discord/` (widget + companion service) is the starting code for this plugin: port it to the plugin platform and to Ubuntu, keep its features, and make it more customisable. See `plugins/README.md`.
The visual bar is `REFERENCE-sidekick.md`: at least as good as Sidekick for Discord.
