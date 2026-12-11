#!/usr/bin/env bash
# Xenon-Edge: build the .deb from this checkout and install it.
#
#   ./install.sh            build, then install (asks for your password once)
#   ./install.sh --no-deps  skip installing build dependencies with apt
#   ./install.sh --build-only
#
# The package lands in build/ and is installed with apt, which also pulls in
# its runtime dependencies (ddcutil, Qt 6, ...). Re-running it upgrades.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DEPS=1 INSTALL=1
for a in "$@"; do
  case "$a" in
    --no-deps) DEPS=0 ;;
    --build-only) INSTALL=0 ;;
    -h|--help) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $a (see --help)" >&2; exit 2 ;;
  esac
done

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

command -v apt-get >/dev/null || die "this installer is for Debian and Ubuntu (apt). See README › Build from source."

SUDO=""
[ "$(id -u)" -eq 0 ] || SUDO="sudo"

BUILD_DEPS=(
  build-essential cmake ninja-build pkg-config dpkg-dev
  qt6-base-dev qt6-base-dev-tools
  libhidapi-dev libx11-dev libxi-dev libxfixes-dev libdbus-1-dev
  libevdev-dev libudev-dev libsecret-1-dev
  ddcutil
)
# Node may come from nvm or NodeSource rather than apt: only ask apt for it
# when there is no node or npm at all.
command -v node >/dev/null || BUILD_DEPS+=(nodejs)
command -v npm >/dev/null || BUILD_DEPS+=(npm)

if [ "$DEPS" = 1 ]; then
  missing=()
  for p in "${BUILD_DEPS[@]}"; do
    dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "install ok installed" || missing+=("$p")
  done
  if [ ${#missing[@]} -gt 0 ]; then
    bold "==> installing build dependencies: ${missing[*]}"
    $SUDO apt-get update -qq
    $SUDO apt-get install -y --no-install-recommends "${missing[@]}"
  else
    bold "==> build dependencies already installed"
  fi
fi

command -v node >/dev/null || die "node is not installed"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || die "Node $NODE_MAJOR is too old: Electron needs Node 18 or newer (try nvm)."

bold "==> interface dependencies (npm ci)"
(cd "$ROOT/ui" && npm ci --no-audit --no-fund --loglevel=error)

bold "==> building the package"
bash "$ROOT/packaging/deb/build.sh"

DEB="$(ls -t "$ROOT"/build/edgeline_*.deb | head -1)"
[ -f "$DEB" ] || die "no package was produced in build/"
bold "==> built $DEB"

[ "$INSTALL" = 1 ] || exit 0

NEW_VER="$(dpkg-deb -f "$DEB" Version)"
OLD_VER="$(dpkg-query -W -f='${Status} ${Version}' edgeline 2>/dev/null | awk '$3=="installed"{print $4}')"

# Your pages, settings, plugins and their data live in ~/.config/edgeline.
# The package never touches that folder, but keep a copy anyway before
# swapping versions (the last five are kept).
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/edgeline"
if [ -d "$CONF" ]; then
  BK="${XDG_DATA_HOME:-$HOME/.local/share}/edgeline/backups"
  # Private: it holds sign-ins (encrypted) such as the Discord token.
  (umask 077; mkdir -p "$BK")
  chmod 700 "$BK"
  STAMP="$(date +%Y%m%d-%H%M%S)"
  (umask 077; tar -C "$CONF" -czf "$BK/config-$STAMP.tar.gz" \
    --exclude='icon-cache' --exclude='./discord/cache' --exclude='Shared Dictionary' \
    --exclude='Cache' --exclude='Code Cache' --exclude='GPUCache' --exclude='Dawn*' \
    --exclude='Crashpad' --exclude='Singleton*' --exclude='DevToolsActivePort' \
    --exclude='*Storage*' --exclude='Network*' --exclude='Trust Tokens*' --exclude='Dictionaries' . 2>/dev/null) \
    && bold "==> your settings are backed up to $BK/config-$STAMP.tar.gz"
  ls -1t "$BK"/config-*.tar.gz 2>/dev/null | tail -n +6 | xargs -r rm -f
fi

# Stop a running copy so the new one starts clean; reopen it afterwards.
UI_WAS_RUNNING=0
pgrep -x edgeline-ui >/dev/null && UI_WAS_RUNNING=1
pkill -x edgeline-ui 2>/dev/null || true
systemctl --user stop edgeline-agent 2>/dev/null || true
pkill -x edgeline-agent 2>/dev/null || true

if [ -n "$OLD_VER" ]; then
  bold "==> replacing Xenon-Edge $OLD_VER with $NEW_VER (your settings stay)"
  # remove, not purge: system config files and everything in your home stay.
  $SUDO apt-get remove -y edgeline
else
  bold "==> installing Xenon-Edge $NEW_VER"
fi
$SUDO apt-get install -y "$DEB"

# Start the agent again (the UI starts it too when it opens).
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user start edgeline-agent 2>/dev/null || true
if [ "$UI_WAS_RUNNING" = 1 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  (setsid edgeline-ui >/dev/null 2>&1 &)
  bold "==> Xenon-Edge reopened"
fi

cat <<MSG

$(bold "Xenon-Edge is installed.")
  Start it from the app grid (EdgeLine), or run:  edgeline-ui
  Command line:                                     edgeline --help
  Alt+\`  shows the dashboard;  hold it for the page menu.

  If the panel's touch or brightness does not answer straight away,
  unplug and replug the Edge once (new udev rules), or log out and in.
MSG
