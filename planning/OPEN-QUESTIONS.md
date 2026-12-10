# Open Questions (decisions needed from the product owner)

| # | Question | Options | Recommendation | Needed by |
|---|---|---|---|---|
| Q1 | Upstream PRs or a fork? | (a) open issues with ADR-001 and ADR-003, then PRs; (b) fork as "EdgeLine Next" | (a), fall back to (b) | before M0 |
| Q2 | Default hold threshold | 1500 ms (as requested) or about 600 ms | Keep 1500 ms default as requested, ring from 300 ms, adjustable | M2 |
| Q3 | Default combo if Alt+` conflicts | Keep Alt+` and remove GNOME's binding; or `Super+grave` | Ask in the first-run wizard | M2 |
| Q4 | Keep X11 legacy touch modes? | Keep on Tier 3 only, or remove | Keep on Tier 3 only | M1 |
| Q5 | iCUE compatibility priority | Goal for v0.9, or post-1.0 | v0.9 (1 week) unless the S4 spike shows heavy divergence | M4 |
| Q6 | Plugin providers' language | Python 3 (fast to write, about 30 to 60 MB each) or C++ (lean, slower to write) | Python for network-bound plugins (Steam, Todoist, Discord, AI); C++ in-agent for high-rate ones (System, Media, Deck, Clipboard) | M4 |
| Q7 | Distribution of first-party plugins | Bundled in the .deb, or a separate package/catalogue | Bundled for 1.0 | M6 |
| Q8 | Localisation beyond en/ro | — | en and ro for 1.0 | M3 |
| Q9 | Approvals for Codex and OpenCode | Claude Code only first, or all | Claude Code first; others when their hook APIs support blocking decisions | M5.7 |
| Q10 | Publish the companion on extensions.gnome.org | Yes (wider reach, review) or bundled only | Bundled for 1.0, submit after | M6 |
