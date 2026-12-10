# Design Language: "Edge"

The visual direction for the host and every first-party plugin. Third-party plugins get the same tokens and kit, so they look native by default.

## Principles

1. **Glanceable first.** One primary number or state per tile, readable from 60 cm. Secondary detail sits one step down in size and contrast.
2. **Calm by default, alive on change.** Nothing moves unless data changed or the user touched it. Ambient animation is the skin's background only, and it is optional.
3. **Touch is the primary input.** 80 px minimum targets, 12 px gaps, immediate press feedback (scale 0.97 and an accent ring within 16 ms), and no hover-only affordances.
4. **One system, many skins.** Plugins never pick colours. They pick roles. The skin decides the look.
5. **Strip-native composition.** The panel is 32:9. Favour horizontal rhythm: hero on the left, detail flowing right. In portrait, hero on top.
6. **Honest states.** Loading skeletons, empty states with a next step, errors with Try again, and "unavailable because..." labels. Never a blank tile.

## Anatomy of a tile

```
┌──────────────────────────────────────────────┐  card: --card-bg, --card-radius, --card-border
│ ICON  KICKER (18px, --text-3, tracking +4%)  ⋯│  header row 48px (optional at S)
│                                              │
│  HERO VALUE (--fs-xl, tabular, --text)       │  hero
│  secondary line (--fs-sm, --text-2)          │
│  ▁▂▃▅▆▇▆▅▃▂ sparkline (--series-1)           │  data
│ [ action ]  [ action ]                       │  actions: 80px min
└──────────────────────────────────────────────┘
padding: 20px x density   gap: 12px x density
```

## Motion

| Use | Duration | Easing |
|---|---|---|
| Press feedback | 120 ms | `--ease-out` |
| Value change (numbers count, ring sweep) | 220 ms | `--ease-out` |
| Page change, sheet open | 420 ms | spring-like `cubic-bezier(.2,.8,.2,1)` |
| Speaking ring (Discord), now-playing pulse | 220 ms on change only | |
| Background shaders | at most 30 fps, paused when hidden | |

`prefers-reduced-motion` and Low power mode replace every non-essential motion with an instant change.

## Colour

- Dark skins: surfaces step up in OKLCH lightness. The accent is used sparingly: the primary action, the active state, one data series.
- Light skins: paper-like surfaces, a soft two-layer shadow on the elevated style, the accent darkened to keep 4.5:1 contrast.
- Data: `--series-1..8` are colour-vision-safe. The heat scale `--heat-0..5` is used for temperatures and load, never for categories.
- State colours are reserved for state. A red series colour is never used for something that isn't a problem.

## Typography

- UI font: per skin (Inter by default). Numerals: tabular figures (the `--font-num` variant) so values don't jitter.
- Scale: 18 / 22 / 28 / 40 / 64 / 120 px, multiplied by `--text-scale` (0.85 to 1.3).
- Hero numbers use a weight of 600 at most. The weight and size contrast creates the hierarchy, not colour alone.

## Materials (card styles)

| Style | Look | Use |
|---|---|---|
| Solid | opaque surface | default, cheapest |
| Glass | surface at 70 to 85% alpha plus 24 px backdrop blur | over image or video backgrounds |
| Outline | transparent fill, 1.5 px line | minimal, OLED skins |
| Elevated | solid plus a soft shadow | light skins |
| Neon | outline plus an accent glow | gaming skins (glow animates on state change only) |
| Flat | `--surface-2`, no border | dense dashboards |

## Plugin look guide (first-party)

| Plugin | Hero | Signature element |
|---|---|---|
| System Stats | load or temp ring | heat-scaled rings, stacked area graphs |
| Music | album art (compact or circular) | blurred-art backdrop, radial visualiser |
| Audio Mixer | output device chip | tall faders with app icons |
| Launcher Deck | key grid | big icon keys, a running ring, folder pages |
| Clipboard | latest item | split recent/favourites, chips for type filters |
| Steam Hub | hero capsule art | showcase carousel with the logo overlay, deals with discount badges |
| Task Board | today count plus goal ring | priority-coloured check circles, Overdue/Today/Later columns |
| AI Monitor | spend today, active agents | session rows with state dots, approval takeover card |
| Discord | voice room avatars | speaking rings, mute/deafen hero buttons |

## Skins per page (examples)

- **Work**: Graphite Glass, Inter, rounded, solid cards. AI Monitor (XL), Task Board (L), System Stats (M), Clipboard (M).
- **Gaming**: Neon Ember, Rajdhani, sharp, neon cards, video background. Steam Hub (XL), Discord (L), System Stats (M).
- **Focus**: Paper, Manrope, pill, flat cards, no animation. Task Board (XL with timer), Music (M).
