# OpenSpec Instructions for EdgeLine Next

These instructions are for the people and AI coding assistants working on this repository.

## Layout

```
openspec/
  project.md              conventions, platform tiers, stack (read first)
  specs/<capability>/     CURRENT truth: what is built and shipped
  changes/<change-id>/    PROPOSED changes
    proposal.md           why, what changes, impact
    design.md             technical decisions (when the change is non-trivial)
    tasks.md              ordered checklist; each task references AC IDs
    specs/<capability>/spec.md   deltas: ADDED / MODIFIED / REMOVED Requirements
planning/                 roadmap, ADRs, test plan, acceptance matrix, risks
```

## Workflow

1. **Pick a change** in roadmap order (`planning/ROADMAP.md`). Don't start a change whose
   dependencies aren't archived.
2. **Read** `proposal.md`, `design.md`, the delta specs and the relevant ADRs.
3. **Implement** `tasks.md` in order. Tick a task (`- [x]`) only when its code, tests and
   docs are merged.
4. **Prove** every scenario. Each `#### Scenario: AC-x.y ...` must have an automated test,
   or a row in the hardware checklist (`planning/TEST-PLAN.md` section 6) marked as a
   manual sign-off.
5. **Validate**: `openspec validate <change-id> --strict`.
6. **Archive** after release: `openspec archive <change-id>`. This merges the deltas into
   `openspec/specs/`.

## Rules

- A requirement uses SHALL or MUST and has at least one scenario with WHEN/THEN.
- A MODIFIED requirement repeats the requirement header exactly as it appears in
  `openspec/specs/` and gives the complete new text, not only the difference.
- No feature may depend on X11 on Tier 1 (see `project.md`).
- Every new RPC method is added to the method table in the upstream README, with its
  writes flag.
- Every plugin permission prompt names the concrete resource (domain, command or file).
- Hot-path code (touch frames, sensor ticks, renderer frames) must not spawn processes or
  do synchronous I/O on the agent's event loop.

## Commands

```sh
npx @fission-ai/openspec list                 # active changes
npx @fission-ai/openspec show <change-id>     # proposal + deltas
npx @fission-ai/openspec validate --all --strict
```
