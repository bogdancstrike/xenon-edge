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
if [ "$(id -u)" -ne 0 ]; then
  SUDO=sudo
  # In a graphical session launched without a terminal, authenticate in
  # the desktop's own dialog. No password is read by this script.
  # A script that drives this one names its own password helper the way sudo
  # documents (SUDO_ASKPASS): then no dialog is opened that nobody is there
  # to answer.
  if [ -n "${SUDO_ASKPASS:-}" ] && [ -x "${SUDO_ASKPASS}" ]; then
    SUDO="sudo -A"
  elif [ ! -t 0 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v pkexec >/dev/null && ! sudo -n true 2>/dev/null; then
    SUDO=pkexec
    PKEXEC_NOTE=1
  fi
fi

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
# Downloads the packages and Electron. The helper has Node trust the system's
# certificates as well as its own, and names the cause when a download fails.
bash "$ROOT/packaging/npm-deps.sh" "$ROOT/ui" || exit $?

bold "==> building the package"
bash "$ROOT/packaging/deb/build.sh"

DEB="$(ls -t "$ROOT"/build/edgeline_*.deb | head -1)"
[ -f "$DEB" ] || die "no package was produced in build/"
bold "==> built $DEB"

[ "$INSTALL" = 1 ] || exit 0

NEW_VER="$(dpkg-deb -f "$DEB" Version)"
OLD_VER="$(dpkg-query -W -f='${Status} ${Version}' edgeline 2>/dev/null | awk '$3=="installed"{print $4}' || true)"
apt-get --simulate --no-remove install --reinstall "$DEB" || die "package upgrade check failed"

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
  ARCHIVE="$BK/config-$STAMP.tar.gz"
  (umask 077; tar -C "$CONF" -czf "$ARCHIVE.tmp" \
    --exclude='icon-cache' --exclude='./discord/cache' --exclude='Shared Dictionary' \
    --exclude='Cache' --exclude='Code Cache' --exclude='GPUCache' --exclude='Dawn*' \
    --exclude='Crashpad' --exclude='Singleton*' --exclude='DevToolsActivePort' \
    --exclude='Network*' --exclude='Trust Tokens*' --exclude='Dictionaries' .) \
    && tar -tzf "$ARCHIVE.tmp" >/dev/null && mv "$ARCHIVE.tmp" "$ARCHIVE" \
    || die "configuration backup failed, existing installation unchanged"
  bold "==> your settings are backed up to $ARCHIVE"
  find "$BK" -maxdepth 1 -name 'config-*.tar.gz' -type f -print0 | sort -zr | tail -z -n +6 | xargs -0r rm -f --
fi

# Leave the running app alone until authentication and installation succeed.
UI_WAS_RUNNING=0
pgrep -u "$(id -u)" -x edgeline-ui >/dev/null && UI_WAS_RUNNING=1
# Started at login, it runs without its window: reopen it the same way.
UI_ARGS=()
pgrep -a -u "$(id -u)" -x edgeline-ui | grep -q -- ' --hidden' && UI_ARGS=(--hidden)
bold "==> installing Xenon-Edge $NEW_VER${OLD_VER:+ over $OLD_VER}"
[ -z "${PKEXEC_NOTE:-}" ] || echo "    (no terminal here: your desktop asks for the password in its own dialog)"
$SUDO apt-get --no-remove install -y --reinstall "$DEB"
pkill -u "$(id -u)" -x edgeline-ui 2>/dev/null || true
systemctl --user stop edgeline-agent 2>/dev/null || true
pkill -u "$(id -u)" -x edgeline-agent 2>/dev/null || true
for attempt in {1..50}; do
  pgrep -u "$(id -u)" -x 'edgeline-ui|edgeline-agent' >/dev/null || break
  sleep 0.1
done

# Start the agent again (the UI starts it too when it opens).
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user start edgeline-agent 2>/dev/null || true
if [ "$UI_WAS_RUNNING" = 1 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  (setsid edgeline-ui "${UI_ARGS[@]}" >/dev/null 2>&1 &)
  bold "==> Xenon-Edge reopened"
fi

# GNOME keeps the shell extension it loaded at login, so after an update the
# previous Xenon-Edge Companion is still the one running. The agent does not
# use an outdated one for the pointer stop; say that one log out finishes it.
RELOGIN=""
EXT_META=/usr/share/gnome-shell/extensions/edgeline-companion@edgeline.dev/metadata.json
if command -v gdbus >/dev/null && [ -f "$EXT_META" ] && [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
  want="$(sed -n 's/.*"version": *\([0-9][0-9]*\).*/\1/p' "$EXT_META" | head -1)"
  have="$(gdbus call --session --timeout 2 -d dev.edgeline.Shell -o /dev/edgeline/Shell \
    -m org.freedesktop.DBus.Properties.Get dev.edgeline.Shell1 Version 2>/dev/null \
    | sed -n 's/.*uint32 \([0-9][0-9]*\).*/\1/p' || true)"
  if [ -n "$want" ] && [ -n "$have" ] && [ "$have" != "$want" ]; then
    RELOGIN="  Log out and back in once: this session still runs Xenon-Edge Companion $have,
  the package brings $want. Until then the pointer stop at the Edge is off."
  elif [ -n "$want" ] && [ -z "$have" ] && [ "${XDG_CURRENT_DESKTOP:-}" != "${XDG_CURRENT_DESKTOP#*GNOME}" ]; then
    RELOGIN="  Log out and back in once so GNOME loads the Xenon-Edge Companion extension
  (the focused app for Time Tracker, the window list, the pointer stop at the Edge)."
  fi
fi

cat <<MSG

$(bold "Xenon-Edge is installed.")
  Start it from the app grid (Xenon-Edge), or run:  edgeline-ui
  Command line:                                     edgeline --help
  Alt+\`  shows the dashboard;  hold it for the page menu.

  If the panel's touch or brightness does not answer straight away,
  unplug and replug the Edge once (new udev rules), or log out and in.
${RELOGIN:+
$RELOGIN}
MSG
