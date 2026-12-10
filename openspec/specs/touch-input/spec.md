# touch-input Specification

## Purpose
Baseline (upstream v0.7.0): how the Edge's digitizer (`27c0:0859`) is controlled and observed. Touch modes are applied with `xinput`, and raw contacts are read through XInput2 raw touch events on the root window. All of this is X11 only.

## Requirements

### Requirement: Touch modes via xinput
The agent SHALL offer the touch modes `off`, `main-cursor`, `own-pointer` and `ripple`, applied by enabling, disabling, floating or reattaching the `wch.cn TouchScreen` devices with `xinput`.

#### Scenario: Ripple floats the digitizer
- **WHEN** a client calls `touch.setMode` with `mode:"ripple"`
- **THEN** every `wch.cn TouchScreen` device is floated and drives no pointer

### Requirement: Raw touch stream
The agent SHALL read raw touch contacts through XI2 raw touch events and broadcast `touch.point` events with normalised coordinates while the touch stream is enabled.

#### Scenario: Contact broadcast
- **WHEN** the stream is enabled and a finger touches the panel
- **THEN** `touch.point` events with phases begin, update and end are broadcast with `nx` and `ny` in 0..1

### Requirement: Lock zone in ripple mode only
The agent SHALL ignore contacts that start inside the configured lock-zone band, and only while the digitizer is floating (ripple mode).

#### Scenario: Lock zone ineffective in pointer modes
- **WHEN** the mode is `main-cursor` and a contact starts inside the band
- **THEN** the contact still moves the pointer

### Requirement: Gesture recognition
The agent SHALL classify contact sequences into swipes, taps, long presses and pinches and run the bound action, when gestures are enabled.

#### Scenario: Swipe bound to brightness
- **WHEN** gestures are enabled, `swipe-up` is bound to `brightness-up`, and a swipe up is recognised
- **THEN** VCP 0x10 is raised by 10
