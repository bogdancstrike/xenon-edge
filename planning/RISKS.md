# Risk Register

Scale: Likelihood (L) and Impact (I), 1 to 5. Score = L x I.

| ID | Risk | L | I | Score | Mitigation | Owner milestone | Trigger to watch |
|---|---|---|---|---|---|---|---|
| R1 | The evdev grab leaves a stuck touch in Mutter when toggled mid-contact | 3 | 4 | 12 | Spike S1; deferred grab/ungrab with timeout; AC-1.8 | M1 | Any stuck-press report |
| R2 | GNOME 50 portal does not deliver `Deactivated`, so hold can't be detected | 3 | 3 | 9 | Companion `GetModifiers` polling; discrete CLI commands | M2 | Spike S2 result |
| R3 | Alt+` conflicts with GNOME `switch-group` | 4 | 2 | 8 | Conflict wizard; alternative default `Super+grave` | M2 | Spike S3 |
| R4 | GNOME Shell API changes break the companion on a GNOME update | 3 | 3 | 9 | Small surface; version gates; nested-shell CI on each GNOME point release; every feature degrades without it | M1b | Ubuntu SRU of gnome-shell |
| R5 | Discord RPC access narrowed further, or tester scopes insufficient | 3 | 3 | 9 | Ships last and isolated; spike S5; voice-only fallback | M5.8 | Discord changelog |
| R6 | Approval feature (AI Monitor) approves something it shouldn't | 2 | 5 | 10 | Off by default; fail closed; hold for dangerous classes; audit log; dedicated test suite; threat model T6 | M5.7 | Any false allow in tests |
| R7 | Plugin sandbox escape (Chromium iframe or protocol handler bug) | 2 | 5 | 10 | Opaque origin, CSP, no Node, strict protocol handler, fuzzing, prompt Electron updates | M4 | Electron security advisories |
| R8 | Electron memory footprint exceeds budget with many tiles | 3 | 3 | 9 | One stage renderer; measure sandboxed-iframe process model; virtualised lists; budgets in CI | M4 | Nightly RSS trend |
| R9 | Video backgrounds fall back to software decode under Xwayland on some GPUs | 3 | 2 | 6 | Spike S6; auto-disable video with a notice when software decode is detected | M3 | GPU process CPU over budget |
| R10 | Upstream maintainer rejects the architectural changes | 3 | 3 | 9 | Share ADR-001 and ADR-003 as issues first; keep changes in reviewable PRs; a fork is possible (GPL-3.0) | M0 | Issue discussion |
| R11 | iCUE widget API differs from the docs, or changes | 3 | 2 | 6 | Fixture-based tests; pinned shim per framework version; folder import fallback | M4b | Failing fixture |
| R12 | Todoist, Steam (CheapShark) or LRCLIB API changes or rate limits | 3 | 2 | 6 | Source interfaces; caching; offline states; versioned clients | M5.x | HTTP 4xx/429 rates |
| R13 | The panel's EDID doesn't uniquely identify the Edge | 2 | 3 | 6 | Combine EDID with the HID presence of `1b1c:1d0d` on the same USB hub path | M0 | Fixture capture |
| R14 | Scope creep from plugin wishlist | 4 | 3 | 12 | Roadmap order; plugins ship in waves; each change archived before the next starts | all | Unplanned work over 20% of a milestone |
