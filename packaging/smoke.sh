#!/usr/bin/env bash
# Xenon-Edge: does a built package actually start?
# SPDX-License-Identifier: GPL-3.0-or-later
#
#   packaging/smoke.sh <app> [<cli>]
#
#   packaging/smoke.sh /opt/edgeline/edgeline-ui /usr/bin/edgeline   the installed .deb
#   packaging/smoke.sh dist/EdgeLine-0.8.0-x86_64.AppImage           the AppImage
#
# A package can build, install and still not start: a file left out of the
# payload, an agent linked against a library the target does not have, a
# version the two halves disagree on. So this starts the packaged app in a
# throwaway home on a virtual screen and checks what a person would notice:
#
#   1. the control window's page loaded,
#   2. the agent the app started answers the command line tool,
#   3. the tool, the agent binary and the running agent report one version,
#      and the app did not find the agent's version different from its own,
#   4. nothing was written to crash.log and the main process logged no
#      missing module or uncaught error,
#   5. the app is still running at the end.
#
# An AppImage is unpacked first and run from its AppDir, so its contents are
# tested, not the runtime that mounts it.
#
# It starts the real agent, which looks for the panel. Run it on a build
# machine or in a sandbox, not on a desk where Xenon-Edge is in use.
#
# Needs xvfb-run, dbus-run-session, curl and python3.
# Environment: SMOKE_FLAGS (extra flags for the app, default --disable-gpu),
# SMOKE_WAIT (seconds to wait for the window, default 60), SMOKE_PORT,
# SMOKE_INNER=1 with SMOKE_TMP=<dir> to run inside a screen, session bus and
# home that the caller already set up.
set -euo pipefail

APP="${1:?usage: smoke.sh <app> [<cli>]}"
CLI="${2:-}"
PORT="${SMOKE_PORT:-9377}"
WAIT="${SMOKE_WAIT:-60}"
FLAGS="${SMOKE_FLAGS---disable-gpu}"

if [ -z "${SMOKE_INNER:-}" ]; then
  # A home of its own and a virtual screen with a private session bus, so
  # nothing of the machine's real session is read or written. The screen has
  # no GLX: with the NVIDIA driver installed Xvfb crashes loading it, and the
  # app is started without GPU drawing anyway.
  T="$(mktemp -d)"
  mkdir -p "$T/home/.config" "$T/home/.local/share" "$T/home/.cache" "$T/run"
  chmod 700 "$T/run"
  APP="$(readlink -f "$APP")"
  [ -z "$CLI" ] || CLI="$(readlink -f "$CLI")"
  status=0
  env -u WAYLAND_DISPLAY -u XDG_SESSION_TYPE \
      SMOKE_INNER=1 SMOKE_TMP="$T" HOME="$T/home" XDG_CONFIG_HOME="$T/home/.config" \
      XDG_DATA_HOME="$T/home/.local/share" XDG_CACHE_HOME="$T/home/.cache" XDG_RUNTIME_DIR="$T/run" \
      xvfb-run -a -s "-extension GLX -screen 0 1920x1080x24" dbus-run-session -- "$0" "$APP" "$CLI" || status=$?
  [ "$status" -eq 0 ] || { echo "--- the app's own output"; tail -40 "$T/app.log" 2>/dev/null || true; }
  echo "(left for a look: $T)"
  exit "$status"
fi

T="${SMOKE_TMP:?SMOKE_INNER needs SMOKE_TMP}"
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"
fail() { echo "FAIL: $*"; exit 1; }
ok() { echo "ok: $*"; }

case "$APP" in
  *.AppImage)
    chmod +x "$APP" 2>/dev/null || true
    ( cd "$T" && "$APP" --appimage-extract >/dev/null )
    [ -x "$T/squashfs-root/AppRun" ] || fail "the AppImage did not unpack to an AppDir with AppRun"
    APP="$T/squashfs-root/AppRun"
    # What the AppImage runtime sets; AppRun cannot find its own folder
    # without it once it is given arguments.
    export APPDIR="$T/squashfs-root"
    [ -n "$CLI" ] || CLI="$T/squashfs-root/resources/agent/edgeline"
    ;;
esac
[ -x "$APP" ] || fail "$APP is not there or not executable"
[ -n "$CLI" ] || CLI="$(dirname "$APP")/resources/agent/edgeline"
[ -x "$CLI" ] || fail "the command line tool is not at $CLI"
AGENT_BIN="$(dirname "$CLI")/edgeline-agent"
[ -x "$AGENT_BIN" ] || fail "no edgeline-agent beside $CLI"

# shellcheck disable=SC2086  # the flags are meant to split
"$APP" $FLAGS --remote-debugging-port="$PORT" >"$T/app.log" 2>&1 &
PID=$!
trap 'kill "$PID" 2>/dev/null || true; "$CLI" call agent.quit >/dev/null 2>&1 || true' EXIT

# 1. The control window's page.
page=""
for _ in $(seq "$WAIT"); do
  kill -0 "$PID" 2>/dev/null || fail "the app exited within seconds of starting"
  page="$(curl -fsS -m 2 "http://127.0.0.1:$PORT/json" 2>/dev/null || true)"
  case "$page" in *renderer/index.html*) break ;; esac
  page=""
  sleep 1
done
[ -n "$page" ] || fail "no control window after $WAIT s"
ok "the control window loaded"

# 2. The agent, through the command line tool.
state=""
for _ in $(seq 20); do
  state="$("$CLI" status --json 2>/dev/null || true)"
  [ -z "$state" ] || break
  sleep 1
done
[ -n "$state" ] || fail "the agent does not answer '$CLI status --json'"
printf '%s' "$state" | python3 -c 'import json, sys; json.load(sys.stdin)' || fail "status --json is not JSON"
ok "the agent answers the command line tool"

# 3. One version everywhere.
cli_v="$("$CLI" --version | awk '{print $NF}')"
bin_v="$("$AGENT_BIN" --version | awk '{print $NF}')"
run_v="$("$CLI" call --compact system.info | python3 -c 'import json, sys; print(json.load(sys.stdin).get("version", ""))')"
[ -n "$cli_v" ] || fail "the tool reports no version"
[ "$cli_v" = "$bin_v" ] || fail "tool $cli_v and agent binary $bin_v differ"
[ "$cli_v" = "$run_v" ] || fail "tool $cli_v and running agent '$run_v' differ"
if grep -E "^\[agent\] (running agent is|version .* differs)" "$T/app.log"; then
  fail "the app found the agent's version different from its own"
fi
ok "version $cli_v: tool, agent binary, running agent, and the app agrees"

# 4. Nothing crashed on the way up.
sleep 5
crash="$(find "$CONFIG" -name crash.log -size +0 2>/dev/null | head -1)"
[ -z "$crash" ] || { cat "$crash"; fail "crash.log was written"; }
if grep -E "Cannot find module|Uncaught|UnhandledPromiseRejection|A JavaScript error occurred" "$T/app.log"; then
  fail "the main process logged an error"
fi
ok "no crash log, no error from the main process"

# 5. Still there.
kill -0 "$PID" 2>/dev/null || fail "the app exited by itself"
ok "still running after the checks"
echo "smoke test passed"
