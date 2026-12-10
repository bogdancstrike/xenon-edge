# Tasks: add-icue-widget-compat (M4b)

## 1. Research (first, 2 days)
- [ ] 1.1 Read Elgato docs pages: Specification, iCUE Global Object, Device Object, Sensors/Media/Notifications Data Provider, File System Provider, Permissions, Local Storage, Controls. Write `docs/icue-api-map.md` mapping every symbol to an EdgeLine equivalent or "unsupported"
- [ ] 1.2 Collect 5 or more real widgets as test fixtures (sensors-only, media, notifications, no-data, interactive). Check each licence permits local test use. Verify the `.icuewidget` container format

## 2. Importer
- [ ] 2.1 Unpack and validate (manifest fields `id`, `name`, `version`, `supported_devices` containing `dashboard_lcd`, `required_plugins`, `permissions`, `interactive`)
- [ ] 2.2 Generate an EdgeLine manifest wrapper: slots from the declared sizes, permissions mapped, props from the meta tags
- [ ] 2.3 Compatibility report shown before install (AC-4b.2)

## 3. Shim
- [ ] 3.1 Property globals, `iCUE_initialized`, `icueEvents` dispatch, `uniqueId` per tile, `tr()`
- [ ] 3.2 `localStorage` shim backed by TileStorage (namespaced per tile)
- [ ] 3.3 Provider adapters: Sensorsdataprovider (from System Stats topics), Mediadataprovider (from Media topics), Notificationsprovider (from the notification watcher)
- [ ] 3.4 Unsupported providers: `_initialized=false`, no `onInitialized` call
- [ ] 3.5 Settings controls mapping: color, combobox, slider, switch, textfield, tab-buttons, media-selector (file picker through the portal), sensors-combobox

## 4. Verification
- [ ] 4.1 Fixture widgets render and update (AC-4b.1)
- [ ] 4.2 Unsupported-provider widgets show their fallback (AC-4b.3)
