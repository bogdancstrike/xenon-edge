# Tasks: add-plugin-discord (M5.8)

## 1. Spike (start on day one of M5, runs in parallel)
- [ ] 1.1 Register a Discord application, add a tester, and confirm which RPC scopes are granted to a tester app today (`rpc`, `rpc.voice.read`, `rpc.voice.write`, `messages.read`, `rpc.notifications.read`). Record results in design notes
- [ ] 1.2 Confirm IPC socket paths for the deb, snap and flatpak Discord clients on Ubuntu 26.04

## 2. Provider
- [ ] 2.1 IPC transport (frame: opcode u32 LE, length u32 LE, JSON). Handshake. Reconnect across Discord restarts (AC-5.8.4)
- [ ] 2.2 OAuth: AUTHORIZE, then code exchange at the token endpoint, then AUTHENTICATE. Refresh. Secrets in the Secret Service
- [ ] 2.3 Voice: subscribe to the selected voice channel's state and speaking events. Self and per-user voice settings (AC-5.8.1, AC-5.8.2)
- [ ] 2.4 Navigation: guilds, channels, select voice and text channel (AC-5.8.3)
- [ ] 2.5 Messages (if scope granted): subscribe to the selected text channel, keep the last 100 in memory only
- [ ] 2.6 Unread counter from desktop notifications (app name match)
- [ ] 2.7 Voice-settings lock detection and messaging (AC-5.8.5)

## 3. Front end
- [ ] 3.1 Setup wizard (steps, links, client ID and secret entry into secrets, Test connection)
- [ ] 3.2 S to XL layouts: avatar grid with speaking rings (CSS animation only on speaking change), mute and deafen hero buttons, per-user volume sheet on tap
- [ ] 3.3 Read-only chat pane with markdown subset rendering (sanitised), link confirmation

## 4. Verification
- [ ] 4.1 Speaking indicator latency at most 300 ms (AC-5.8.1)
- [ ] 4.2 Mute, deafen and per-user volume reflected in the Discord client (AC-5.8.2)
- [ ] 4.3 Join and leave voice, switch servers and channels (AC-5.8.3)
- [ ] 4.4 Discord restart recovery (AC-5.8.4). Lock-held messaging (AC-5.8.5)
