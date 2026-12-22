# Change: The agent's Api owns less (M8.8)

## Why
The agent's `Api` class is spread over six files but is still one class with 42 members, so none of its rules can be tested without starting the agent.

From the architecture review of 2026-12-22, candidate 8.

## What Changes
- `PagesModel`: the document, its revision, switching and stepping.
- `TouchOwnership`: who owns the panel's touch, and when to grab or let go.
- `ProfileRules`: which picture profile an app asks for, and what to go back to.
- `Api` routes calls and passes events on, as it does with `AutoBrightness` today.

## Impact
- Affected specs: `agent-modules` (ADDED)
- Affected code: `agent/src/agent/Api*.cpp`, `agent/src/core/`
- No RPC changes.
