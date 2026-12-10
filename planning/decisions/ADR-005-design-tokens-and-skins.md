# ADR-005: Semantic design tokens, OKLCH palette derivation and skins

- Status: Accepted
- Date: 2026-12-10
- Change: `add-design-system`

## Context
- Design quality and customisation are top priorities.
- The reference widgets offer many themes, free accent colours, several card, corner and font styles, skins with animated backgrounds, and size/orientation variants.
- Without a token system, every plugin would hard-code a look, and customisation would never cover third-party plugins.

## Decision
- Four token layers (core roles, state, data visualisation, material and type/motion) as CSS custom properties, injected into every tile.
- A palette engine derives every role in OKLCH from up to three seeds plus an accent, validated for contrast and colour-vision safety.
- A skin bundles tokens, material, corner style, font, background and motion. Pages pick skins, and tiles may override props but not roles.
- A shared web-components UI kit, versioned with the plugin API.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Fixed theme files per plugin | Inconsistent; customisation doesn't scale |
| CSS framework (Tailwind and similar) inside plugins | Heavy per tile; utility classes don't carry semantic roles across skins |
| HSL-based derivation | Perceptually uneven; contrast drifts across hues |

## Consequences
- Any plugin, first or third party, follows the user's skin automatically.
- Contrast and colour-vision checks become build gates.
- The kit becomes a public API with semver discipline.
