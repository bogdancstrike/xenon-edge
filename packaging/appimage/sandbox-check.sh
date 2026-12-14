# Xenon-Edge AppImage: can Chromium's process sandbox work on this system?
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Sourced by AppRun (packaging/appimage/build.sh puts the line there). Sets
# SANDBOX_ARGS, which AppRun passes to the app before its own arguments.
#
# Chromium's sandbox needs one of two things. A setuid helper, which cannot
# exist inside an AppImage (it is mounted without setuid). Or a user namespace
# in which it may make its own process and network namespaces. Ubuntu 24.04
# and later refuse the second to any program that has no AppArmor profile, and
# Chromium then aborts before a window opens:
#
#   The SUID sandbox helper binary was found, but is not configured correctly.
#   Rather than run without sandboxing I'm aborting now.
#
# So ask the system for exactly what Chromium is about to ask for. If it says
# no, start without the sandbox and say so; that is the only way an AppImage
# opens at all there. The .deb keeps the sandbox on every system (its helper
# is installed setuid), so on Ubuntu it is the better package.
#
#   EDGELINE_REQUIRE_SANDBOX=1   refuse to start instead of dropping the sandbox

SANDBOX_ARGS=()

edgeline_sandbox_works() {
  # No tool to ask with: leave Chromium to find out for itself.
  command -v unshare >/dev/null 2>&1 || return 0
  unshare --user --map-root-user --pid --net --fork true >/dev/null 2>&1
}

case " ${args[*]} " in
  *" --no-sandbox "*) ;;
  *)
    if ! edgeline_sandbox_works; then
      if [ -n "${EDGELINE_REQUIRE_SANDBOX:-}" ]; then
        echo "Xenon-Edge: this system does not let an AppImage use Chromium's process sandbox, and EDGELINE_REQUIRE_SANDBOX is set. Not starting. The .deb package keeps the sandbox." >&2
        exit 1
      fi
      echo "Xenon-Edge: this system does not let an AppImage use Chromium's process sandbox (programs without an AppArmor profile may not set up user namespaces). Starting without it. The .deb package keeps the sandbox." >&2
      SANDBOX_ARGS=(--no-sandbox)
    fi
    ;;
esac
