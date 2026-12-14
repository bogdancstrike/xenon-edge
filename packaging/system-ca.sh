# Xenon-Edge: have Node trust the system's certificate authorities as well as
# its own. Sourced by the scripts that download through Node (npm-deps.sh and
# the two package builds); it defines one function and does nothing else.
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Node checks HTTPS against a list of authorities built into Node, not the
# system's list. On a network that re-signs HTTPS (a company proxy, some VPN
# and antivirus software) the authority doing it is installed in the system's
# store, so curl and apt work and Node does not: Electron's download ends in
# "unable to get local issuer certificate". NODE_EXTRA_CA_CERTS adds a file of
# authorities to Node's own. Nothing is trusted that apt and curl on this
# machine do not trust already, and a value the user set is left alone.
#
# Sets EDGELINE_CA_NOTE to the file used, for messages; empty when the user
# chose their own or none was found.
edgeline_trust_system_cas() {
  [ -n "${EDGELINE_CA_NOTE:-}" ] && return 0      # a script further up did it
  EDGELINE_CA_NOTE=""
  [ -z "${NODE_EXTRA_CA_CERTS:-}" ] || return 0
  local f
  # Debian and Ubuntu, Fedora and RHEL, openSUSE, Alpine and Arch.
  for f in ${EDGELINE_CA_BUNDLES:-/etc/ssl/certs/ca-certificates.crt /etc/pki/tls/certs/ca-bundle.crt /etc/ssl/ca-bundle.pem /etc/ssl/cert.pem}; do
    if [ -r "$f" ] && [ -s "$f" ]; then
      export NODE_EXTRA_CA_CERTS="$f"
      export EDGELINE_CA_NOTE="$f"
      return 0
    fi
  done
}
