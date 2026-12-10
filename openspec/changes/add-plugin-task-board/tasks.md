# Tasks: add-plugin-task-board (M5.6)

## 1. Provider
- [ ] 1.1 Confirm the current Todoist API (version, auth, filter endpoint, completion, subtasks). Write `docs/todoist-api.md`
- [ ] 1.2 Token from the Secret Service. HTTPS only to `api.todoist.com`. Redact the token from logs (AC-5.6.1)
- [ ] 1.3 View queries with filters, refresh interval (30 to 3600 s), ETag or sync-token where available
- [ ] 1.4 Actions with optimistic update, server confirmation and rollback. Offline write queue (AC-5.6.2, AC-5.6.3)
- [ ] 1.5 Templates for quick add. Goal and streak bookkeeping

## 2. Front end
- [ ] 2.1 First-run setup screen with a "Get my token" link (openExternal) and token entry through the on-screen keyboard into secrets
- [ ] 2.2 Column and list layouts S to XL with project colours (validated against skin contrast)
- [ ] 2.3 Task detail sheet: labels, description (markdown, sanitised), subtasks, reschedule, priority
- [ ] 2.4 Undo toast (5 s) for every change
- [ ] 2.5 Daily goal ring, streak, and focus timer with the break phase

## 3. Verification
- [ ] 3.1 Token audit: only `api.todoist.com` is contacted, and the token is absent from the front end and logs (AC-5.6.1)
- [ ] 3.2 Complete then undo within 5 s leaves the server state unchanged (AC-5.6.2)
- [ ] 3.3 Offline: cached tasks visible, actions queued and replayed on reconnect (AC-5.6.3)
