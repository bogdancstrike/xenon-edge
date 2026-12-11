# Tasks: add-design-system (M3)

## 1. Tokens and palette engine
- [x] 1.1 OKLCH palette engine (pure TS): derives roles from seeds and accent. Unit tests (`renderer/palette.js`, plain JS, mixes in OKLab; every role from bg/card/text/accent, faint labels pushed until they read; `test/palette.test.js`)
- [~] 1.2 Contrast and colour-vision validator. CI gate for every bundled skin (AC-3.1) (partial: contrast gate over all 24 presets in `npm test`, which CI runs; names the failing role pair; Midnight's dim labels are the one named exception. Colour-vision check of series colours not yet)
- [x] 1.3 Token CSS generation, injected into the stage and into each plugin iframe (tokens on the stage root; plugins get them through the bridge, now also on every skin change, with a light/dark scheme so frames stay transparent)

## 2. Skins and appearance
- [~] 2.1 `skin.schema.json`. 24 presets (8 or more light). Legacy theme migration (partial: 24 presets, 9 light; no `skin.schema.json` yet)
- [~] 2.2 Appearance panel: accent hue and lightness sliders with live preview, card style, corner style, font, text size, density, spacing (AC-3.7) (partial: per page card style (6), corners (3), spacing (3), font (4), text size 85-130%, applied live to every tile; accent hue and lightness sliders per page with live preview, also for the app in Settings)
- [x] 2.3 `.edgeskin` import and export with validation and auto-correction report (`renderer/skin-file.js`: a page's skin, colours, card look, font, accent and background as JSON, kind `xenon-edge-skin`; import corrects text to 4.5:1 and the accent to 3:1 against the cards, replaces unknown options and clamps numbers, and lists every change in the editor; Undo takes an import back; `test/skin-file.test.js`, every built-in skin round-trips with no corrections. JSON rather than a zip because backgrounds are built-in, with no asset to carry)
- [~] 2.4 Background engine: shared WebGL2 shaders (mesh, aurora, particles), image, GIF, video. Pause rules (AC-3.6, AC-3.8) (partial: 26 animated backgrounds per page (`renderer/backgrounds.js`, `backgrounds.css`): 21 compositor-only CSS (mesh blobs, aurora, waves, synthwave grid, patterns, 5 light) and 5 canvas particle ones capped at 30 fps and drawn at reduced resolution; speed and dim per page; paused while hidden, in thumbnails, with Reduce motion, and on battery or always per Settings; measured about +5% of one core on the reference machine. No WebGL, image, GIF or video yet)

## 3. UI kit v1
- [ ] 3.1 Layout primitives: Card, Tile header, Stack, Grid (slot- and orientation-aware)
- [ ] 3.2 Controls: Button, Icon button, Toggle, Segmented, Slider, Tabs, Search field, Pager
- [ ] 3.3 Data: Ring and gauge, Sparkline, Area chart, Bar list, Badge, Progress, Avatar stack
- [ ] 3.4 Media art (compact or circular, blurred-art backdrop option)
- [ ] 3.5 States: Empty, Error with Try again, Setup with pairing code or token entry, Loading skeleton
- [ ] 3.6 Toast with Undo (5 s default), Modal sheet, long-press menu
- [ ] 3.7 Host on-screen keyboard overlay: QWERTY plus Romanian diacritics long-press, numeric pad mode (AC-3.9)
- [ ] 3.8 Touch-target audit script (AC-3.3)
- [ ] 3.9 Storybook-like gallery page (`edgeline kit gallery`) rendering every component in every skin

## 4. Layout editor
- [ ] 4.1 Long-press enters edit mode. Drag to move. Resize handles snap to allowed slots. Collision avoidance (AC-3.5) (partial: editor in the control window does drag, 8-way resize within widget min/max, collision refusal on grid pages, canvas pages with layers and smart guides; on-panel long-press edit mode not yet)
- [x] 4.2 "+" palette listing installed plugins by category with slot previews (43 built-in widgets, 5 categories with counts, search, drag or click to add)
- [x] 4.3 Undo and redo (20 steps). Changes persisted through `pages.set` (60 steps; conflict retry on a stale revision)
- [x] 4.4 Portrait orientation (AC-3.10, AC-3.15, AC-3.16, AC-3.17): the agent reports the Edge's Mutter transform and turns owned touch with Mutter's own table (`core/TouchRotate.h`, unit tests); the panel window follows its screen and lays pages out for portrait automatically (`EdgeWidgets.portraitView`: reading order, area kept, widths snap to full/half/third, heights fill the panel, canvas groups and backgrounds kept together); Settings › Orientation (Automatic, Landscape, Portrait); the editor's Portrait view edits a page's own portrait layout (`page.portrait`, validated by the agent) with a reset to automatic; widgets and plugins told landscape-equivalent cells; every widget checked at four turned shapes. Verified on the Edge turned with Mutter's temporary config: detection, re-flow, a rotated tap pressing play/pause

## 5. Settings sync
- [ ] 5.1 Schema-driven settings form shared by the tile sheet and the control window
- [ ] 5.2 `tile.props` broadcast. Last write wins (AC-3.11)

## 6. Migrate built-in tiles
- [ ] 6.1 Rewrite the built-in tiles (clock, CPU, GPU, memory, disk, network, now playing, power, notifications) as first-party plugins using the kit. Values patched, never rebuilt (B7, AC-3.2)

## 7. Quality gates
- [ ] 7.1 Playwright visual baselines: every skin x the default pages x both orientations (AC-3.4)
- [ ] 7.2 Paint-count probe for the idle stage (AC-3.6)
- [x] 7.3 Localisation scaffold. English and Romanian strings for host and kit
  - `ui/renderer/i18n.js` translates the window and the panel as text appears (exact English strings plus patterns for text with numbers), restores English on switching back, and moves dates to `ro-RO`; `ui/renderer/i18n-ro.js` holds the Romanian strings. Settings › Appearance › Language (`language`: `en` default, `ro`). Previews in frames follow the window. Plugin tiles (sandboxed) and the Documentation text stay English. `ui/test/i18n.test.js`.
