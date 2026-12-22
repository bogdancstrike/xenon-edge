# Change: Feed freshness lives in the main process (M8.3)

## Why
The panel and the main process each cache every feed and each decide what is fresh. Only the panel hears Try again, so the main process answers with the same stored error for up to a minute. The panel carries its own copy of 79 refresh times, and the request helper is written nine times.

From the architecture review of 2026-12-22, candidate 3.

## What Changes
- `ui/feed-store.js`: refresh times, how long a failure is remembered, the last good answer, its age, and forced refresh, with the clock passed in.
- Weather becomes a feed like the others.
- The panel asks and shows what it is told; its table of refresh times goes.
- `ui/feed-http.js`: one `getJson`, `inlineImage` and `geocode` for every feed file.

## Impact
- Affected specs: `feed-freshness` (ADDED)
- Affected code: `ui/feeds.js`, `ui/feeds-*.js`, `ui/main/weather.js`, `ui/renderer/dashboard.js`, `ui/preload*.js`
- Feed names, parameters and answers do not change.
