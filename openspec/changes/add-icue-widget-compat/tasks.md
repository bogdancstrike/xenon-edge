# Tasks: add-icue-widget-compat (M4b)

## 1. Research (first, 2 days)
- [ ] 1.1 Read Elgato docs pages: Specification, iCUE Global Object, Device Object, Sensors/Media/Notifications Data Provider, File System Provider, Permissions, Local Storage, Controls. Write `docs/icue-api-map.md` mapping every symbol to an EdgeLine equivalent or "unsupported"
- [x] 1.2 Fixtures: the owner's five widgets (`.icuewidget` = plain ZIP, verified) plus `ui/test/fixtures/icue-mini` (own, sensors + an unavailable provider) and `ui/test/fixtures/icue-notes` (own, the Notifications provider).

## 2. Importer
- [x] 2.1 Unpack and validate (manifest fields `id`, `name`, `version`, `supported_devices` containing `dashboard_lcd`, `required_plugins`, `permissions`, `interactive`)
- [x] 2.2 EdgeLine manifest generated: permissions mapped (url, plus topics/actions for the providers), props from the meta tags in group order
- [x] 2.3 Compatibility report in the import sheet: each required provider available or not, platform warning (AC-4b.2)

## 3. Shim
- [x] 3.1 Property globals (with JS-expression defaults), `iCUE_initialized`, `icueEvents` dispatch, `uniqueId` per tile, `tr()` in markup and scripts
- [x] 3.2 `localStorage` (and `sessionStorage`) shim backed by tile storage, preloaded so reads are synchronous
- [x] 3.3 Provider adapters: Sensorsdataprovider, Mediadataprovider and Notificationsprovider (Qt WebChannel shape: request ids, asyncResponse and change signals). Notificationsprovider: `getNotificationCount()` and `notificationCountChanged()`, from the panel's notification list (topic `notifications`).
- [x] 3.4 Unsupported providers: `_initialized=false`, no `onInitialized` call
- [x] 3.5 Settings controls: color, combobox, slider, switch, textfield, tab-buttons, media-selector (picture picker), sensors-combobox (EdgeLine sensors)

## 4. Verification
- [x] 4.1 Fixture widgets render and update on the panel: System Stats, Media and Audio, Mini Stats (AC-4b.1)
- [x] 4.2 Unsupported-provider fixture shows its fallback, no script error (AC-4b.3)
