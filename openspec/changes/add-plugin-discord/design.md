# Design notes: add-plugin-discord (M5.8)

## Spike results (2026-12-11, Ubuntu 26.04, Discord snap 1.0.173)
- **Socket paths (1.2):** the snap client listens on `$XDG_RUNTIME_DIR/snap.discord/discord-ipc-0`; the deb client on `$XDG_RUNTIME_DIR/discord-ipc-N`; Flatpak on `$XDG_RUNTIME_DIR/app/com.discordapp.Discord/discord-ipc-N` (and `.flatpak/com.discordapp.Discord/xdg-run`). The provider tries all of them, N = 0..9.
- **Scopes (1.1):** for the application's owner, AUTHORIZE with `rpc identify rpc.voice.read rpc.voice.write rpc.notifications.read guilds messages.read` was granted in full, including `messages.read`. If Discord refuses a scope, the provider asks again without `messages.read`, and text channels then open in Discord instead of on the panel. `relationships.read` is not requested (friends list excluded).
- Before AUTHENTICATE the client answers READY with the user, and every other command fails with "Not authenticated or invalid scope".

## Shape (phase 1 of the plugin platform)
- The provider (`ui/providers/discord.js`) lives in the Electron main process. It is shared by every Discord tile, and the main process is the authority for its grants.
- Plugins see its state as the `discord` topic. They call `discord.<verb>` actions:
  - reads (`state`, `guilds`, `channels`, `voiceChannels`) need `topic:discord`;
  - everything else needs `action:discord.control`.
  - These checks run in the registry's `provider` request, and again in the stage.
- State is batched every 40 ms. Speaking changes that leave the rest of the state equal only toggle classes in the tile.
- Secrets:
  - The client secret and the OAuth token are encrypted with Electron safeStorage (the desktop keyring), in `userData/discord/`.
  - The client ID and redirect are plain settings.
  - The control window can set the secret and test whether it is set, never read it back.
- Avatars and server icons:
  - They are served at `edgeline-plugin://kit/discord/{avatars|icons|embed}/<id>/<hash>`, fetched from Discord's CDN once and cached on disk.
  - Plugin pages therefore need no network permission.
- Not available over RPC, so shown as unavailable or left out rather than faked: sending messages, camera, screen share, soundboard, friends online.

## Front end (`ui/bundled-plugins/dev.edgeline.discord`)
- Layouts by tile size:
  - S: one-line bar (avatars, mute, deafen, leave).
  - M: tabs for Call, Channels and Chat.
  - L: rail, channels and call; or, chat-first, rail, call and chat.
  - XL: rail, channels, call and chat.
  - Tall tiles: call on top, with chat or channels underneath.
- Settings:
  - style Standard or Compact; call-first or chat-first; which panes to show; people as cards, avatars or a list;
  - eight themes, including two animated ones and a custom gradient; accent and speaking colours; solid, see-through or transparent panels; text size; avatar shape;
  - timer, ping, confirm-to-leave, pop-ups, privacy blur, text-tap behaviour, sample data.
