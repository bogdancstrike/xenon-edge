# Change: Design system, skins, UI kit and layout editor (M3)

## Why
Design is the top priority: every plugin must look clean and consistent, and the user must be able to make it their own. The marketplace widgets the user pointed to (Clipboard, Steam Hub, Music, My Discord, Task Board) share one customisation vocabulary:
- many themes, light and dark
- a free accent colour (hue and lightness)
- several card styles, fonts and corner styles
- skins with animated backgrounds (image, GIF, video)
- text size and density controls
- S/M/L/XL sizes in landscape and portrait
- settings editable on the widget and in the host

EdgeLine has five hard-coded themes and no shared components, so each new tile would invent its own look.

## What Changes
- **Design tokens** in four layers: core roles, state, data visualisation, and motion and type. Every plugin consumes them as CSS custom properties. The palette engine derives every role from at most three seed colours plus an accent.
- **Skins**: a named bundle of tokens, material, card style, corner style, font, background and motion. At least 24 presets ship (at least 8 light), including the 5 legacy themes.
- **Global appearance controls**: accent hue and lightness sliders, 6 card styles (solid, glass, outline, elevated, neon, flat), 3 corner styles (sharp, rounded, pill), 7 bundled OFL fonts, text size from 85 to 130%, density (compact, cozy, roomy), spacing and card size.
- **Animated backgrounds**: gradient-mesh, aurora and particle shaders capped at 30 fps; image; GIF; muted looping video (VP9/AV1). Paused when hidden, in Desktop mode, on battery, or in Low power.
- **@edgeline/ui kit**, a web-components library served to every plugin:
  Card, Tile header, List row, Tabs, Segmented, Button, Icon button, Toggle, Slider, Ring and gauge, Sparkline and area chart (canvas), Media art (compact or circular), Avatar stack, Badge, Progress, Toast with Undo, Empty, Error and Setup states (with Try again and pairing-code entry), Search field, Pager arrows, Modal sheet, and an **On-screen keyboard**.
- **Slot sizes** S, M, L, XL and **orientation** (landscape 2560x720, portrait 720x2560). Plugins declare their supported slots and get a `slot` and `orientation` class to lay out against.
- **Settings sync**: each plugin's settings can be changed on the tile (a long-press gear) or in the control window. The last change wins, and both views update live.
- **Layout editor** on the panel: long-press to enter, drag to move, corner handles to resize to the plugin's allowed slots, a "+" palette, and undo.
- **Quality gates**: WCAG 2.2 AA contrast for text, colour-vision-safe data series, an 80 px minimum touch target, visual-regression baselines for every skin.
- Localisation scaffold (ICU MessageFormat). English and Romanian first.

## Impact
- Affected specs: new `design-system`, new `layout-editor`
- New code: `ui/kit/` (web components plus tokens), `ui/skins/*.json`, `ui/renderer/stage/editor/*`, `ui/renderer/stage/backgrounds/*`, `ui/assets/fonts/*` (OFL)
- Depends on: `add-display-modes-and-pages` (the stage)
- ADR: `planning/decisions/ADR-005-design-tokens-and-skins.md`. Visual direction: `planning/DESIGN-LANGUAGE.md`
