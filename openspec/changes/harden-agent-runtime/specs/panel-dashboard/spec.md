## MODIFIED Requirements

### Requirement: Edge display detection by resolution
The system SHALL identify the Edge by the monitor's own identity: on GNOME through `org.gnome.Mutter.DisplayConfig` vendor and product, elsewhere through the DRM EDID. It SHALL match that monitor to the UI's display list by connector and logical geometry. Resolution-based guessing SHALL be used only when no identity is available, and the UI SHALL then label the detection as guessed.

#### Scenario: AC-0.5 Ultrawide is never mistaken for the Edge
- **WHEN** a secondary 3840x1080 monitor is attached, no Edge is attached, and its EDID does not identify an Edge
- **THEN** no display is chosen as the Edge and the stage does not open

#### Scenario: Edge found under fractional scaling
- **WHEN** the Edge is attached and the primary monitor uses 145% scaling
- **THEN** the Edge is identified by identity, not by its reported logical size
