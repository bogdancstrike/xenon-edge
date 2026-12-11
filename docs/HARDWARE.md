# XENEON EDGE: hardware facts

Everything here was measured on a real unit (the reference machine:
Ubuntu 26.04, GNOME 50 on Wayland, NVIDIA RTX 3080, the Edge connected by
USB-C beside a 5120x1440 AORUS CO49DQ). Where a fact differs per unit, it
says so. Raw captures live in `agent/tests/fixtures/displays/`.

## The Edge is three devices

| What | Bus | ID | Used for |
| --- | --- | --- | --- |
| The monitor | DisplayPort (USB-C Alt Mode, or HDMI) | EDID `CRX` / `0xED00` | video, DDC/CI picture control |
| The touch controller | USB | `27c0:0859` | 10-point multitouch (evdev) |
| Corsair's own channel | USB HID | `1b1c:1d0d` "Corsair XENEON EDGE" | iCUE's proprietary protocol; not needed on Linux |

The touch controller has its own USB link. A USB-C cable carries video and
both USB devices; an HDMI setup needs the USB-A cable for touch.

## Display identity (EDID)

| Field | Value |
| --- | --- |
| Manufacturer (PNP id) | `CRX` (the PNP registry says "Cyrix Corporation") |
| Product code | `0xED00` (60672) |
| Monitor name (descriptor 0xFC) | `XENEON EDGE` |
| Serial (descriptor 0xFF) | per unit, 12 digits |
| Binary serial | `0x01010101` (the same on every unit, do not use it) |
| Manufacture date | week 23, 2011 (a placeholder in the firmware) |
| EDID version | 1.4 |
| Image size | 34 x 20 cm in the base block |
| Preferred timing | 2560 x 720, 138 MHz pixel clock |

The connector changes across reboots and recabling (DP-2 on the reference
machine today), so Xenon-Edge never remembers a connector. It finds the Edge
by vendor and product: through Mutter's `org.gnome.Mutter.DisplayConfig`
(`GetCurrentState`) on GNOME, else from `/sys/class/drm/*/edid`. The UI then
matches the agent's logical position to Electron's display bounds
(`ui/edge-display.js`); the old resolution rules are only a fallback.

Under GNOME at 125% the Edge is a 2048 x 576 logical monitor. With a
fractionally scaled primary under XWayland, Electron has reported 2555 x 719
and 3712 x 1044 for it; only the 32:9 ratio survives, which a 49 inch
super-ultrawide shares.

## Picture control (DDC/CI)

MCCS 2.2 through the monitor's scaler (ddcutil reports the model as `RTK`).
The I2C bus number differs per machine and per boot; ddcutil finds it by the
EDID. Features the panel lists in its capabilities string:

| VCP | Feature | Notes |
| --- | --- | --- |
| 0x10 | Brightness | 0..100 |
| 0x12 | Contrast | 0..100 |
| 0x14 | Colour preset | seven presets |
| 0x16 / 0x18 / 0x1A | Red / green / blue gain | |
| 0x87 | Sharpness | maximum 4 |
| 0x60 | Input source | 0x0F = USB-C (the firmware calls DisplayPort Alt Mode "DisplayPort-1"), 0x11 = HDMI |
| 0x04 / 0x05 / 0x08 | Factory reset (all, brightness/contrast, colour) | |
| 0x0B / 0x0C | Colour temperature increment / request | |
| 0xD6 | Power mode | |
| 0xCC | OSD language | |
| 0xCA | OSD and button control | |
| 0xAC / 0xAE | Horizontal / vertical frequency (read only) | |
| 0xB2 / 0xB6 / 0xC8 / 0xDF | Sub-pixel layout, technology, controller, VCP version (read only) | |
| 0x02, 0x52, 0xC6, 0xFD, 0xFF | MCCS housekeeping and manufacturer specific | not used |

The input list contains no "USB-C" entry: measured with the panel connected by
USB-C only, `getvcp 60` answers `0x0F`.

## Touch

| Fact | Value |
| --- | --- |
| Event node | one `/dev/input/eventN` with `ID_INPUT_TOUCHSCREEN=1` under `27c0:0859` (event4 on the reference machine) |
| Protocol | Linux multitouch Type B (slots) |
| Slots | 15 declared; peak 10 simultaneous contacts measured |
| X axis | 0..16383, resolution 76 units/mm |
| Y axis | 0..9599, resolution 106 units/mm |
| Exclusive grab | `EVIOCGRAB` stops Mutter seeing the panel (checked with `libinput debug-events`) |

The udev rule `61-edgeline-touch.rules` gives the seat's user access to
that node and to nothing else. `edgeline touch doctor` checks the whole
chain; see [TOUCH.md](TOUCH.md) for the descriptor and the measurements.

## Fixtures

| File | What |
| --- | --- |
| `agent/tests/fixtures/displays/xeneon-edge.edid` | the Edge's EDID, as read from sysfs |
| `agent/tests/fixtures/displays/aorus-co49dq-5120x1440.edid` | a 32:9 monitor that must never be taken for the Edge |
| `agent/tests/fixtures/displays/mutter-getcurrentstate-edge-plus-5120x1440.txt` | Mutter's answer with both connected |

`agent/tests/test_display.cpp` parses them (AC-0.5).
