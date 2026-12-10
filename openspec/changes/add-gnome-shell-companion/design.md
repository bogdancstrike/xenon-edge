# Design: add-gnome-shell-companion

## D-Bus interface `dev.edgeline.Shell1` (object `/dev/edgeline/Shell`)

```xml
<interface name="dev.edgeline.Shell1">
  <property name="Version" type="u" access="read"/>
  <property name="Capabilities" type="as" access="read"/>   <!-- barriers, clipboard, place, modifiers -->
  <method name="Handshake"><arg name="agent_token" type="s" direction="in"/></method>

  <!-- Input lock -->
  <method name="SetPointerBarrier">
    <arg name="connector" type="s" direction="in"/>          <!-- e.g. "DP-3" -->
    <arg name="enabled" type="b" direction="in"/>
  </method>

  <!-- Clipboard (opt-in) -->
  <method name="SetClipboardWatch"><arg name="enabled" type="b" direction="in"/></method>
  <signal name="ClipboardChanged">
    <arg name="mime_types" type="as"/><arg name="sensitive" type="b"/>
  </signal>
  <method name="GetClipboard">
    <arg name="mime" type="s" direction="in"/><arg name="data" type="ay" direction="out"/>
  </method>
  <method name="SetClipboard">
    <arg name="mime" type="s" direction="in"/><arg name="data" type="ay" direction="in"/>
  </method>

  <!-- Windows -->
  <method name="PlaceStage">
    <arg name="wm_class" type="s" direction="in"/><arg name="connector" type="s" direction="in"/>
  </method>
  <method name="PlaceWindow">
    <arg name="app_id" type="s" direction="in"/><arg name="connector" type="s" direction="in"/>
    <arg name="workspace" type="i" direction="in"/><arg name="rect" type="(iiii)" direction="in"/>
  </method>

  <!-- Hotkey fallback -->
  <method name="GetModifiers"><arg name="mask" type="u" direction="out"/></method>
</interface>
```

## Caller authorisation
- The agent generates a random token at start, writes it to `$XDG_RUNTIME_DIR/edgeline.shell-token` (0600), and calls `Handshake(token)`.
- The extension reads the file, compares the token, and stores the caller's unique bus name.
- Every later call checks `invocation.get_sender() === agentName`. Any other caller gets `AccessDenied`.
- The extension watches the agent's name (`Gio.bus_watch_name`). When it vanishes, the extension destroys barriers, stops clipboard watching and forgets the agent (fail open).

## Barriers
- Get the Edge monitor's rectangle from `global.display` and the logical monitor that matches the connector.
- For each side of the Edge that touches another monitor, create a `Meta.Barrier` along that segment, blocking movement into the Edge.
- Rebuild on `monitors-changed`.

## Clipboard
- Listen to `global.display.get_selection()` `owner-changed` for `Meta.SelectionType.SELECTION_CLIPBOARD`.
- Report MIME types and a `sensitive` flag, which is true when the offer includes `x-kde-passwordManagerHint` or a known password-manager MIME type.
- The agent fetches content only when not sensitive, and only up to size limits (text 1 MB, images 20 MB).

## Stage placement
- Find the window by WM class `edgeline-stage` (the Electron window class).
- `move_to_monitor`, `make_above`, `stick`, and skip-taskbar.
- Exclude it from the overview with a window-tracker filter.
- If Ubuntu Dock or Dash to Dock is set to show on all monitors, ask the user whether to hide it on the Edge.

## Hotkey modifier fallback
If the GlobalShortcuts portal does not emit `Deactivated` on GNOME (to be confirmed by the spike in add-display-modes-and-pages), the agent polls `GetModifiers` every 40 ms from the `Activated` event until the combo's modifier is released.

## Security review checklist
- No `eval`. No code downloaded at runtime.
- No clipboard data is logged.
- Size caps on every byte array.
- The extension is under 600 lines and passes the extensions.gnome.org review rules, so it could later be published there.
