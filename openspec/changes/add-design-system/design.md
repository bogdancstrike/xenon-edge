# Design: add-design-system

## Physical basis (Xeneon Edge)
- 14.5" diagonal at 32:9 gives a width of 354.6 mm. At 2560 px that is 0.1385 mm per pixel.
- A comfortable 9 to 10 mm touch target is 65 to 72 px. **The spec minimum is 80 px, with at least 12 px between targets.**
- At about 60 cm viewing distance: body text at least 22 px, labels at least 18 px, primary numerals 40 to 120 px with tabular figures.
- Grid: landscape 16 x 4 cells (160 x 180 px less gutters). Portrait 4 x 16. Gutter 12 px, outer margin 16 px.

## Slot sizes (grid spans, landscape)

| Slot | Span (cols x rows) | Typical use |
|---|---|---|
| S | 2 x 2 | single metric, single action, mini player |
| M | 4 x 2 | list of 3 to 4 rows, metric with sparkline |
| L | 4 x 4 or 8 x 2 | full widget: player with art, task columns |
| XL | 8 x 4 or 16 x 4 | immersive: library wall, voice room, AI sessions |

In portrait, spans are transposed. A plugin declares supported slots per orientation, and the editor snaps only to those.

## Token layers

```css
/* core roles (derived from seeds: bg, surface, text, accent) */
--bg --surface --surface-2 --surface-3 --text --text-2 --text-3 --line --line-strong
--accent --accent-2 --on-accent --focus
/* state */
--ok --warn --danger --info  (+ --ok-bg ... translucent, + --on-ok ...)
/* data viz */
--series-1 .. --series-8   --heat-0 .. --heat-5   --grid-line
/* material */
--card-bg --card-border --card-shadow --card-blur --card-radius --card-glow
/* type & motion */
--font-ui --font-num --font-display
--fs-xs:18px --fs-sm:22px --fs-md:28px --fs-lg:40px --fs-xl:64px --fs-hero:120px
--text-scale: 1  (0.85 .. 1.3)
--ease-out: cubic-bezier(.2,.8,.2,1) --dur-1:120ms --dur-2:220ms --dur-3:420ms
--density: 1 (compact .85, cozy 1, roomy 1.2)
```

### Palette derivation
- Work in OKLCH. Derive the surfaces by lightness steps from `bg` toward `text`, at about 4/8/12% L in dark skins and about 3/6/9% in light ones.
- Accent: the user's hue and lightness. `--on-accent` is chosen for at least 4.5:1 contrast.
- Data series: a fixed hue rotation from the accent, with lightness adjusted per skin, then validated (below).

### Validation (build time and theme import)
- Text roles against `--surface`, `--surface-2` and `--card-bg`: at least 4.5:1, or 3:1 for text of 28 px and larger.
- Series colours: pairwise ΔE2000 of at least 10 under simulated deuteranopia and protanopia.
- A failing user skin is accepted with an automatic correction, and the user sees what changed.

## Card styles
`solid` (opaque surface), `glass` (surface at alpha plus 24 px backdrop blur, budget-checked), `outline` (transparent with a 1.5 px line), `elevated` (solid with a soft two-layer shadow), `neon` (outline plus an accent glow of at most 12 px, animated only on state change), `flat` (no border, surface-2).

## Corner styles
`sharp` (4 px), `rounded` (16 px, the default), `pill` (28 px cards, full pills for controls).

## Fonts (bundled, OFL)
Inter, IBM Plex Sans (already bundled), Space Grotesk, Manrope, JetBrains Mono, Rajdhani (gaming), Ubuntu (already bundled). Each is subset to Latin plus Latin-Extended (for Romanian ă, â, î, ș, ț), in woff2.

## Skin presets (at least 24)
- Dark: Night (legacy), Graphite Glass, Neon Ember, Nord Frost, Midnight Violet, Carbon Red, Deep Ocean, Forest Moss, Synthwave, Mono Steel, OLED Black, Dracula-inspired "Vampire", Copper, Aurora, Terminal Green, Slate.
- Light: Daylight (legacy), Porcelain (legacy), Sage (legacy), Paper, Sand, Arctic, Blossom, Mint.
- Plus User (derived from seeds).

Each preset is JSON (`planning/schemas/skin.schema.json`) and can be exported and imported as a `.edgeskin` file (a zip of JSON plus a background asset).

## Backgrounds
- Shader types run in one shared WebGL2 canvas behind the grid, not one per tile.
- Frame cap 30 fps, and 0 fps when nothing visible is animating.
- Video: one `<video muted loop playsinline>` with hardware decode. Resolution capped at 2560x720 (or 720x2560) and bitrate at 8 Mbps.
- Image and GIF: decoded once. A GIF over 20 MB is refused.
- Everything pauses on `visibilitychange`, in Desktop mode, when the panel is blanked, in Low power, or on battery (UPower `OnBattery`).

## UI kit delivery
- Web components (`<el-card>`, `<el-ring>`, ...) with shadow DOM, styled only with the token variables. Shipped as one ES module served at `edgeline-plugin://kit/v1/kit.js`.
- Versioned: plugins declare `"kit":"1"` and the host serves the matching major version.
- The on-screen keyboard is a host overlay, not a plugin component. A plugin text field asks the host for it, and the host returns the text. This keeps keystrokes out of untrusted code until submitted.

## Settings sync
- A plugin declares `props` in its manifest (type, label, default, constraints).
- The agent keeps the values per tile, in `pages.json` under `tiles[].props`, and every change broadcasts `tile.props`.
- The tile's own settings sheet and the control window render the same schema-driven form, so the last write wins.

## Low power mode
Turns off background animation and ambient glows, lowers sparkline refresh to 2 s, and asks providers for their background rate. Can be automatic on battery.
