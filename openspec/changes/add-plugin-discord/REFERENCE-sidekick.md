# Visual and feature reference: "Sidekick for Discord" (Elgato marketplace)

Product owner's bar (2026-12-10): the Discord plugin must look **at least as good** as
this widget and cover a similar feature set. The work stays original: no copied assets,
names or art.

Source: https://marketplace.elgato.com/product/sidekick-for-discord-0db33c7e-a780-4cd7-a5ea-4a0d5954b62c
(by Respawn Icons, v1.15, 2026-12-04; Windows/iCUE plus a companion app). Demo:
https://respawnicons.com/blog/sidekick-for-discord-xeneon-edge

## Features to match
- Voice call panel: participants, speaking and muted indicators, per-user volume, own input
  and output (mute, deafen, devices).
- Call actions: join, hang up, share screen, soundboard, each one touch.
- Favourite channels, chat view, switching between DMs and group DMs; drag channels and DMs
  between pages.
- Notifications for messages and call invites, shown on the widget.
- Two styles: **Compact** (bigger touch targets) and **Standard** (close to the Discord
  layout). Preset and custom themes, text size, solid or transparent background,
  participant cards readable over wallpapers.
- Layout priority: call-first or chat-first.
- Adapts across S, M, L and XL, landscape and portrait, with a compact servers/channels
  menu at small sizes.
- Touch and mouse.

## What we can and cannot do (see proposal.md and the S5 spike)
- Local RPC scopes (`rpc`, `rpc.voice.read/write`, `messages.read`) need app approval or the
  tester list. Sending messages and screen share aren't available over RPC; the UI marks
  them unavailable instead of faking them (principle 5).
- Gallery screenshots are client-rendered, so capture them with a browser at the start of
  M5.8 to set the visual bar.
