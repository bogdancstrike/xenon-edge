# Change: A shared signed-in account lifecycle (M8.7)

## Why
Slack, Spotify and YouTube repeat one lifecycle and have drifted apart. None limits how long a request may take, and a request that never settles keeps polling switched off. YouTube ignores rate limits.

From the architecture review of 2026-12-22, candidate 7.

## What Changes
- `ui/providers/account.js`: configuration, sign-in and cancel, tokens and refresh, polling, time-outs and backing off after a 429.
- Each provider keeps its own calls and state.

## Impact
- Affected specs: `account-lifecycle` (ADDED)
- Affected code: `ui/providers/{slack,spotify,youtube}.js`. `oauth.js` stays as it is.
- Stored tokens and settings stay valid; nobody has to sign in again.
