# Account sign-in (Spotify, Slack, YouTube Music)

Xenon-Edge signs in to these services the way desktop apps should (RFC 8252):

1. The user presses **Sign in with …** on the plugin's card (Plugins page, or the widget's settings in the Dashboard editor).
2. Xenon-Edge opens the **system browser** on the service's own sign-in page. The user signs in and presses Allow there; their password never passes through Xenon-Edge.
3. The service sends the browser back to a one-shot server on this computer (`127.0.0.1`, or `localhost` for Slack). That server checks the `state` and takes the one-time code.
4. The code is exchanged for tokens using **PKCE** (S256), with no client secret except Google's. Google treats a desktop client's secret as public.
5. Tokens are kept encrypted with Electron `safeStorage` (the desktop keyring) under `~/.config/Xenon-Edge/<service>/token.bin`.
6. They are renewed on their own. **Sign out** deletes them and revokes them at the service.

The code lives in `ui/providers/oauth.js` (shared loopback, PKCE and token storage), `ui/providers/spotify.js`, `ui/providers/slack.js` and `ui/providers/youtube.js`. Tests are in `ui/test/services.test.js`.

## Built-in app registrations

Each service needs an *app registration* (a client ID) to sign in against. If `ui/oauth-clients.json` has one, users only press Sign in. If it is empty, the card asks the user to register their own app once (steps shown on the card) and paste its client ID.

```json
{
  "spotify": { "clientId": "" },
  "slack":   { "clientId": "" },
  "google":  { "clientId": "", "clientSecret": "" }
}
```

Client IDs are public by design, so they can be committed. A user's own app, saved on the card, always wins over the built-in one.

### Spotify

- Create the app at <https://developer.spotify.com/dashboard/create>.
- Redirect URI: `http://127.0.0.1:43821/callback` (exact, port included). APIs: **Web API**.
- Copy the **Client ID** into `spotify.clientId`. There is no secret (PKCE).
- Limits (from February 2026): an app in Development Mode serves at most **5 allow-listed users**, and its owner needs **Premium**. Wider use needs Spotify's extended quota. For anyone else, the "use your own Spotify app" path on the card is the way.

### Slack

- Create the app from the manifest. The card's **Create the Slack app** button opens `https://api.slack.com/apps?new_app=1&manifest_json=…`, and the manifest is also in `ui/providers/slack.js`.
- The manifest sets:
  - user scopes only (desktop redirects may not ask for bot scopes);
  - `oauth_config.pkce_enabled: true`, which Slack cannot undo without its support team;
  - redirect URL `http://localhost:43822/slack`;
  - `token_rotation_enabled: true`.
- Copy the **Client ID** (Basic Information › App Credentials) into `slack.clientId`.
- To let other workspaces sign in, turn on **Manage Distribution › Public Distribution**. Slack's docs ask for HTTPS redirect URLs for distributed apps, so confirm the localhost redirect is accepted before relying on it.
- Tokens: 12-hour access tokens and single-use refresh tokens. A PKCE app's refresh token runs out after 30 days, so a user who hasn't run Xenon-Edge for a month signs in again.
- An old pasted `xoxp-` token is still accepted (it does not renew).

### Google (YouTube Music)

- In the Google Cloud console create a project and enable the **YouTube Data API v3**.
- Under **Google Auth Platform**, choose audience **External** and request the scope `https://www.googleapis.com/auth/youtube`.
- Under **Clients**, create a client of type **Desktop app**. Put its **Client ID** and **Client secret** in `google`.
- Any loopback port is accepted; Xenon-Edge picks a free one on `127.0.0.1`.
- While the app is in **Testing**, only listed test users can sign in and Google expires their sign-in after 7 days. Publishing the app keeps users signed in. Until the app is verified, users see an "unverified app" screen, and the `youtube` scope is a sensitive scope.
- What it is used for:
  - `videos.rate` and `videos.getRating` (likes and dislikes);
  - `playlists.list` (your playlists);
  - `channels.list` (your name and picture);
  - `search.list` (finding the song when the player does not give its address). This costs 100 of the default 10,000 daily quota units and is cached per song.

### Discord

Discord needs none of this: the plugin asks the Discord desktop app itself (local RPC), and Discord shows its own Authorize dialog.
