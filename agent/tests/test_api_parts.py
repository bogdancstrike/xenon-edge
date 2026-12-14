#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The agent API is one class written across several files. This keeps it so.

Api.cpp was 2,100 lines with one 840-line function registering every method.
It is now divided by job. These checks fail when a part grows back into a
catch-all, when a method is registered twice (the second silently replaces
the first), or when a part is written but never started.
"""
import pathlib
import re
import sys

SRC = pathlib.Path(__file__).resolve().parent.parent / "src"
AGENT = SRC / "agent"
MAX_LINES = 900          # no file of the API
MAX_FUNCTION = 260       # no single function in it

failures = []


def check(ok, what):
    if not ok:
        failures.append(what)


parts = sorted(AGENT.glob("Api*.cpp"))
check(len(parts) >= 6, "expected Api.cpp and at least five parts, found %d" % len(parts))

for f in parts:
    lines = f.read_text().split("\n")
    check(len(lines) <= MAX_LINES, "%s is %d lines (limit %d): divide it" % (f.name, len(lines), MAX_LINES))
    # Functions start at column 0 and end at a "}" at column 0.
    start = None
    for i, line in enumerate(lines):
        if start is None and re.match(r"^[A-Za-z].*\)( const)?$", line) and i + 1 < len(lines) and lines[i + 1] == "{":
            start = i
        elif start is not None and line == "}":
            length = i - start + 1
            check(length <= MAX_FUNCTION,
                  "%s: %s is %d lines (limit %d)" % (f.name, lines[start].strip(), length, MAX_FUNCTION))
            start = None

# Every method name once, anywhere in the agent.
seen = {}
for f in sorted(SRC.rglob("*.cpp")):
    for name in re.findall(r'addMethod\(\s*QStringLiteral\("([^"]+)"\)', f.read_text()):
        check(name not in seen, 'method "%s" is registered in %s and again in %s' % (name, seen.get(name), f.name))
        seen[name] = f.name
# Integrations register theirs from a table, by variable; those are not seen here.
check(len(seen) >= 60, "only %d methods found: the pattern no longer matches the code" % len(seen))

# Every part declared in Api.h is defined once and started once.
header = (AGENT / "Api.h").read_text()
core = (AGENT / "Api.cpp").read_text()
declared = re.findall(r"void (register[A-Z][A-Za-z]*Methods)\(\);", header)
check(len(declared) >= 4, "expected at least four register*Methods in Api.h, found %d" % len(declared))
everything = "\n".join(f.read_text() for f in parts)
for name in declared:
    check(len(re.findall(r"^void Api::%s\(\)$" % name, everything, re.M)) == 1, "%s is not defined exactly once" % name)
    check(len(re.findall(r"^    %s\(\);$" % name, core, re.M)) == 1, "%s is not started exactly once in Api.cpp" % name)

# The shared header stays private to the API's own files.
for f in sorted(SRC.rglob("*")):
    if f.suffix in (".cpp", ".h") and "ApiShared.h" in f.read_text() and f.name != "ApiShared.h":
        check(f.parent == AGENT and f.name.startswith("Api"), "%s includes ApiShared.h; it is for Api*.cpp only" % f.name)

if failures:
    for what in failures:
        print("FAILED:", what, file=sys.stderr)
    sys.exit(1)
print("api-parts: %d files, %d methods, %d parts started" % (len(parts), len(seen), len(declared)))
