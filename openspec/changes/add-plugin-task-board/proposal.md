# Change: Task Board plugin (Todoist) (M5.6)

## Why
The user wants the equivalent of the marketplace Task Board Edge widget:
- overdue, today and later columns sorted by priority, with a live count
- tap the circle to complete, with five seconds of undo
- task details with project, labels, description and subtasks; reschedule and change priority
- quick add from templates
- a daily-goal ring and streak
- a focus timer of 15, 25 or 50 minutes
- up to six pinned filter views
- cached tasks shown when offline, with Try again
- a first-run setup screen

## What Changes
- Plugin `dev.edgeline.task-board` with a Python 3 provider (`tasks.*`) talking to the Todoist API over HTTPS.
- The API token is stored in the Secret Service. It is sent only to `api.todoist.com` and is never visible to the front end.
- Views: up to 6 pinned views, each with a Todoist filter query. Columns Overdue, Today and Later in wide slots; a single paged list in narrow ones.
- Actions: complete and uncomplete (5 s undo toast), reschedule (today, tomorrow, next week, pick a date), set priority, complete subtasks, quick add from templates (project, labels, priority, due preset), open in Todoist (portal OpenURI, `todoist://` with a web fallback).
- Daily goal ring and streak (from completed-today counts, kept in tile storage).
- Focus timer (15, 25 or 50 minutes, then a break) bound to a task, with a desktop notification at the end.
- Offline cache in tile storage. Shows "last synced" and Try again. Writes made offline are queued and replayed.
- Layouts: S (count plus the next task with a complete button), M (single list), L (two columns), XL (three columns plus a goal ring and timer).
- Before implementation, confirm the current Todoist API version and endpoints (Todoist consolidated its REST and Sync APIs into a unified API).

## Impact
- Affected specs: new `plugin-task-board`
- Code: `plugins/task-board/` (front end, `provider/todoist_provider.py`)
- Depends on: `add-plugin-platform` (secrets, url permission), `add-design-system`
