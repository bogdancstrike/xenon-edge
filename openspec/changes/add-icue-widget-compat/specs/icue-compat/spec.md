## ADDED Requirements

### Requirement: Import iCUE widgets
The system SHALL import iCUE widget packages that declare `dashboard_lcd` support, wrap them as EdgeLine plugins with slots, props and permissions derived from the package, and run them unmodified in the plugin sandbox.

#### Scenario: AC-4b.1 Unmodified widgets work
- **WHEN** at least three fixture widgets that use only the sensors provider, the media provider, or no provider are imported
- **THEN** each renders on the stage, its settings appear in EdgeLine's settings form, and it updates when its data changes

### Requirement: Compatibility report
Before installing an iCUE widget, the system SHALL show which declared providers and permissions are available on Linux and which are not.

#### Scenario: AC-4b.2 Report for a Stream Deck widget
- **WHEN** the user imports a widget whose `required_plugins` includes the Stream Deck provider
- **THEN** the report marks that provider unavailable before the user confirms the install

### Requirement: Graceful unsupported providers
For providers that have no Linux equivalent, the shim SHALL report the provider as not initialised and SHALL NOT fire its initialisation callback, so the widget can show its own fallback.

#### Scenario: AC-4b.3 Fallback instead of blank
- **WHEN** a widget that needs the FPS provider runs on EdgeLine
- **THEN** the widget shows its own unavailable state rather than a blank tile, and no script error escapes the tile
