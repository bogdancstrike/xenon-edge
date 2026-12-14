#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""What a release must agree on before anything is built.

  tools/release_check.py            check; in CI also writes the job outputs
  tools/release_check.py --notes V  print CHANGELOG.md's section for version V

The version lives in ui/package.json; both packages and the agent take it
from there. This checks the places that have to say the same thing by hand:
the tag being released, the changelog, and the AppStream metadata. A release
with the wrong version in one of them has shipped before (0.4.1 whose
binaries said 0.4.0).
"""
import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def version():
    return json.loads((ROOT / "ui" / "package.json").read_text())["version"]


def changelog_section(v):
    """The lines under '## <v> ...' up to the next '## ', or None."""
    lines = (ROOT / "CHANGELOG.md").read_text().split("\n")
    out, inside = [], False
    for line in lines:
        if line.startswith("## "):
            if inside:
                break
            head = line[3:].strip()
            inside = head == v or head.startswith(v + " ")
            continue
        if inside:
            out.append(line)
    if not inside and not out:
        return None
    return "\n".join(out).strip()


def problems(v, ref_type="", ref_name=""):
    found = []
    if not re.fullmatch(r"\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?", v):
        found.append("ui/package.json version %r is not MAJOR.MINOR.PATCH[-pre]" % v)
    lock = json.loads((ROOT / "ui" / "package-lock.json").read_text())
    if lock.get("version") != v:
        found.append("ui/package-lock.json says %s, package.json says %s" % (lock.get("version"), v))
    section = changelog_section(v)
    if section is None:
        found.append("CHANGELOG.md has no '## %s' section" % v)
    elif len(section) < 40:
        found.append("CHANGELOG.md's section for %s is empty" % v)
    if ref_type == "tag":
        if ref_name != "v" + v:
            found.append("tag %s does not match version %s (expected v%s)" % (ref_name, v, v))
        if section is not None and re.search(r"^## %s .*unreleased" % re.escape(v), (ROOT / "CHANGELOG.md").read_text(), re.M | re.I):
            found.append("CHANGELOG.md still calls %s unreleased: put the date" % v)
        meta = (ROOT / "packaging" / "dev.edgeline.Ctl.metainfo.xml").read_text()
        if 'version="%s"' % v not in meta:
            found.append("packaging/dev.edgeline.Ctl.metainfo.xml has no <release version=\"%s\">" % v)
    return found


def main(argv):
    if len(argv) == 3 and argv[1] == "--notes":
        section = changelog_section(argv[2])
        if section is None:
            print("CHANGELOG.md has no section for %s" % argv[2], file=sys.stderr)
            return 1
        print(section)
        return 0
    v = version()
    found = problems(v, os.environ.get("REF_TYPE", ""), os.environ.get("REF_NAME", ""))
    for p in found:
        print("release-check: " + p, file=sys.stderr)
    if found:
        return 1
    pre = "true" if "-" in v else "false"
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write("version=%s\nprerelease=%s\n" % (v, pre))
    print("release-check: %s (%s), changelog and lock file agree" % (v, "pre-release" if pre == "true" else "stable"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
