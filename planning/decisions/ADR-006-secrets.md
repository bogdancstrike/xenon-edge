# ADR-006: Plugin secrets in the Secret Service, never readable by front ends

- Status: Accepted
- Date: 2026-12-10
- Change: `add-plugin-platform`

## Context
Task Board (Todoist token), Discord (client secret, OAuth tokens), the AI Monitor (Prometheus credentials) and optional Spotify or Steam keys all need credentials. Storing them in JSON config or plugin localStorage exposes them to any code that can read the profile, and to the plugin's own UI code.

## Decision
- Store secrets with libsecret under the schema `dev.edgeline.Secret`, attributes `{plugin, tile, name}`, in the user's default collection (GNOME Keyring, unlocked at login).
- Front ends can `has`, `set` and `clear`, never get. Host-mediated `fetch` injects the secret by name for permitted domains.
- Providers that declared a secret may request it over their authenticated provider socket.
- Logs redact any value that matches a stored secret.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Encrypted file with an app key | The key has to live somewhere readable by the app; adds no real protection on a single-user desktop |
| Plain config with 0600 | Readable by every process of the user; plugin UIs could read it via storage APIs |

## Consequences
- Depends on a running Secret Service (default on Ubuntu). Doctor checks it, and headless sessions fall back to a clear error, not plaintext.
