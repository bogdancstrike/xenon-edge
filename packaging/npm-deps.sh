#!/usr/bin/env bash
# Xenon-Edge: install the interface's npm dependencies, and say what went
# wrong when a download fails.
#
#   packaging/npm-deps.sh [ui-directory]
#
# `npm ci` downloads the packages and then Electron itself (about 100 MB from
# GitHub). On most machines that just works. Where it does not, npm's own
# message is a stack trace that names no cause; this names it.
# SPDX-License-Identifier: GPL-3.0-or-later
set -uo pipefail

UI="${1:-$(cd "$(dirname "$0")/.." && pwd)/ui}"
[ -f "$UI/package-lock.json" ] || { echo "error: no package-lock.json in $UI" >&2; exit 2; }

red() { printf '\033[31m%s\033[0m\n' "$*" >&2; }
say() { printf '%s\n' "$*" >&2; }

# Have Node trust the system's certificates as well as its own (see
# system-ca.sh for why). CA_NOTE is the file used, for the message below.
# shellcheck source=packaging/system-ca.sh
. "$(dirname "$0")/system-ca.sh"
edgeline_trust_system_cas
CA_NOTE="${EDGELINE_CA_NOTE:-}"

LOG="$(mktemp "${TMPDIR:-/tmp}/edgeline-npm.XXXXXX")"
trap 'rm -f "$LOG"' EXIT

run() {
  # Shown as it happens and kept, so the cause can be read from it afterwards.
  (cd "$UI" && npm ci --no-audit --no-fund --loglevel=error) 2>&1 | tee "$LOG"
  return "${PIPESTATUS[0]}"
}

has() { grep -qiE "$1" "$LOG"; }

run && exit 0
status=$?

# A connection that dropped part way is worth one more try; the packages
# already fetched come from npm's cache the second time.
if has 'ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|socket hang up|EAI_AGAIN|network timeout|premature close|aborted'; then
  say ""
  say "==> the download was interrupted; trying once more"
  run && exit 0
  status=$?
fi

say ""
if has 'unable to get local issuer certificate|unable to verify the first certificate|self[- ]signed certificate|UNABLE_TO_GET_ISSUER_CERT|SELF_SIGNED_CERT|DEPTH_ZERO_SELF_SIGNED|CERT_UNTRUSTED'; then
  red "error: Node could not verify the certificate of a server it downloads from."
  say "  Something between this computer and the internet re-signs HTTPS: usually a"
  say "  company proxy, or VPN or antivirus software that inspects traffic. Its"
  say "  certificate authority is not one Node knows."
  if [ -n "$CA_NOTE" ]; then
    say "  The system's certificates ($CA_NOTE) were tried too, and it is not there either."
  elif [ -n "${NODE_EXTRA_CA_CERTS:-}" ]; then
    say "  NODE_EXTRA_CA_CERTS is set to $NODE_EXTRA_CA_CERTS and that did not cover it."
  fi
  say ""
  say "  What to do, one of:"
  say "   1. Install that authority's certificate for the whole system, then run this again:"
  say "        sudo cp your-authority.crt /usr/local/share/ca-certificates/"
  say "        sudo update-ca-certificates"
  say "   2. Or name the certificate file for this run only:"
  say "        NODE_EXTRA_CA_CERTS=/path/to/your-authority.pem ./install.sh"
  say "   3. Or run the installer on a network that does not inspect HTTPS."
  say "  Whoever runs the network can give you the certificate. Turning certificate"
  say "  checks off is not offered here: it would accept a download from anyone."
elif has 'CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|certificate has expired|certificate is not yet valid'; then
  red "error: a server's certificate was refused as expired or not yet valid."
  say "  This computer's clock reads: $(date)"
  say "  If that is wrong, set the clock (timedatectl set-ntp true) and run this again."
elif has 'ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ECONNRESET|ETIMEDOUT|network timeout|socket hang up'; then
  red "error: a download did not get through."
  say "  The packages come from registry.npmjs.org and Electron from github.com."
  say "  Check the connection and run this again; what was already fetched is kept."
  if [ -n "${https_proxy:-}${HTTPS_PROXY:-}${http_proxy:-}${HTTP_PROXY:-}" ]; then
    say "  A proxy is set in the environment (${https_proxy:-${HTTPS_PROXY:-${http_proxy:-${HTTP_PROXY:-}}}}); it has to allow both."
  else
    say "  Behind a proxy, set https_proxy first:  https_proxy=http://host:port ./install.sh"
  fi
elif has 'EACCES|EPERM|permission denied'; then
  red "error: npm could not write its files."
  say "  Do not run the installer with sudo: it asks for the password itself when it"
  say "  installs. If an earlier sudo run left files owned by root, give them back:"
  say "        sudo chown -R \"\$(id -un)\" \"$UI/node_modules\" ~/.npm ~/.cache/electron"
elif has 'ENOSPC|no space left'; then
  red "error: the disk is full."
  say "  The interface's dependencies need about 700 MB under $UI/node_modules."
else
  red "error: npm ci failed (exit $status). Its message is above."
fi
say ""
say "  npm keeps a full log of each run in ~/.npm/_logs/."
exit "$status"
