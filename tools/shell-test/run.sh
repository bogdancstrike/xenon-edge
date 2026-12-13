#!/usr/bin/env bash
# Runs the Xenon-Edge Companion extension in a throwaway headless GNOME Shell
# beside the real Ubuntu dock, and checks there:
#   fence          the pointer fence and the cursor guard
#   dock-picture   a dock that hides beside an Edge at scale 1.25 is drawn right
# SPDX-License-Identifier: GPL-3.0-or-later
#
#   tools/shell-test/run.sh                          both, the extension from this checkout
#   tools/shell-test/run.sh --scenario dock-picture  one of them
#   tools/shell-test/run.sh --ref HEAD~1             the extension as it was at a commit
#
# Nothing of the real session is touched: HOME, the XDG folders and the
# runtime folder are set to a temporary place BEFORE the private bus starts
# (settings are written by a bus-activated service that inherits the bus's
# environment, not the caller's), and the real dconf file is compared before
# and after.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
EXT=edgeline-companion@edgeline.dev
REF=""
SCENARIO=""
ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --ref) REF="$2"; shift 2 ;;
    --scenario) SCENARIO="$2"; shift 2 ;;
    *) ARGS+=("$1"); shift ;;
  esac
done
if [ -z "$SCENARIO" ]; then
  # Each scenario gets its own shell: one after the other.
  rc=0
  for s in fence dock-picture; do
    echo "== $s"
    "$0" --scenario "$s" ${REF:+--ref "$REF"} "${ARGS[@]}" || rc=$?
  done
  exit "$rc"
fi
case "$SCENARIO" in fence|dock-picture) ;; *) echo "shell-test: unknown scenario $SCENARIO" >&2; exit 2 ;; esac

command -v gnome-shell >/dev/null || { echo "shell-test: gnome-shell is not installed, skipped"; exit 77; }

REAL_DCONF="${XDG_CONFIG_HOME:-$HOME/.config}/dconf/user"
before="$(stat -c %Y "$REAL_DCONF" 2>/dev/null || echo none)"

T="$(mktemp -d)"
trap 'rm -rf -- "$T"' EXIT
mkdir -p "$T/home" "$T/config" "$T/data/gnome-shell/extensions" "$T/cache" "$T/run"
chmod 700 "$T/run"
if [ -n "$REF" ]; then
  mkdir -p "$T/data/gnome-shell/extensions/$EXT"
  git -C "$ROOT" archive "$REF" "shell-extension/$EXT" | tar -x -C "$T" 
  cp "$T/shell-extension/$EXT/"* "$T/data/gnome-shell/extensions/$EXT/"
else
  cp -r "$ROOT/shell-extension/$EXT" "$T/data/gnome-shell/extensions/"
fi
cp -r "$HERE/unsafe@edgeline.dev" "$T/data/gnome-shell/extensions/"

export HOME="$T/home" XDG_CONFIG_HOME="$T/config" XDG_DATA_HOME="$T/data" XDG_CACHE_HOME="$T/cache" XDG_RUNTIME_DIR="$T/run"
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS XDG_SESSION_ID XDG_CURRENT_DESKTOP DESKTOP_SESSION
export XDG_SESSION_TYPE=wayland

status=0
dbus-run-session -- bash -c '
  set -euo pipefail
  gsettings set org.gnome.shell disable-user-extensions false
  gsettings set org.gnome.shell enabled-extensions "['"'"'unsafe@edgeline.dev'"'"', '"'"'edgeline-companion@edgeline.dev'"'"', '"'"'ubuntu-dock@ubuntu.com'"'"']"
  gsettings set org.gnome.shell welcome-dialog-last-shown-version "999" || true
  # The test pointer starts in the top left corner: no overview from there.
  gsettings set org.gnome.desktop.interface enable-hot-corners false
  if [ "$3" = dock-picture ]; then
    gsettings set org.gnome.mutter experimental-features "['"'"'scale-monitor-framebuffer'"'"']"
  fi
  if gsettings list-schemas | grep -qx org.gnome.shell.extensions.dash-to-dock; then
    S=org.gnome.shell.extensions.dash-to-dock
    gsettings set $S dock-position BOTTOM
    gsettings set $S dock-fixed false
    gsettings set $S extend-height false
    gsettings set $S autohide true
    gsettings set $S intellihide false
    if [ "$3" = dock-picture ]; then
      # As on the reference desk: the dock dodges windows, and the Edge is at 1.25.
      gsettings set $S intellihide true
      gsettings set $S intellihide-mode ALL_WINDOWS
    fi
    gsettings set $S require-pressure-to-show true
    gsettings set $S pressure-threshold 100.0
    gsettings set $S multi-monitor false
  fi
  gnome-shell --headless --wayland --no-x11 --wayland-display=edgeline-shell-test \
    --virtual-monitor 1920x1080 --virtual-monitor 1280x720 >"$1/shell.log" 2>&1 &
  shell=$!
  trap "kill $shell 2>/dev/null || true; wait $shell 2>/dev/null || true" EXIT
  python3 "$2/drive.py" "${@:3}"
' _ "$T" "$HERE" "$SCENARIO" "${ARGS[@]}" 2>"$T/session.log" || status=$?

if [ "$status" -ne 0 ]; then
  echo "--- shell log (tail) ---"; grep -v "St-CRITICAL" "$T/shell.log" 2>/dev/null | grep -v '^$' | tail -n 30 || true
  echo "--- session log (tail) ---"; grep -v "dbus-daemon\[" "$T/session.log" 2>/dev/null | tail -n 15 || true
fi
after="$(stat -c %Y "$REAL_DCONF" 2>/dev/null || echo none)"
if [ "$before" != "$after" ]; then
  echo "shell-test: the REAL dconf database changed while the test ran ($before -> $after)." >&2
  echo "The test writes only to its own; check what else was changing settings." >&2
  exit 1
fi
exit "$status"
