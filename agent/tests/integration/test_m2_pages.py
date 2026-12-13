#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""M2 pages: migration (AC-2.8), single writer, validation, conflicts, persistence (AC-2.15)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from agentkit import Agent  # noqa: E402

binary, fake = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
fails = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        fails.append(name)


a = Agent(binary, fake)
cfg = os.path.join(a.env["XDG_CONFIG_HOME"], "edgeline")
os.makedirs(cfg, exist_ok=True)
with open(os.path.join(cfg, "panel.json"), "w") as f:
    json.dump({"theme": "sage", "page": "media", "tiles": {"Clock": False, "Power": False}}, f)

try:
    a.start()
    c = a.client()
    doc = c.call("pages.get")["result"]
    names = [p["name"] for p in doc["pages"]]
    check("migration: System and Media pages", names == ["System", "Media"], names)
    check("migration: active page kept", doc["active"] == "media", doc["active"])
    check("migration: skin kept", all(p["skin"] == "sage" for p in doc["pages"]))
    plugins = [t["plugin"] for t in doc["pages"][0]["tiles"]]
    check("migration: hidden tiles absent", "clock" not in plugins and "power" not in plugins and "cpu" in plugins, plugins)
    check("pages.json written", os.path.exists(os.path.join(cfg, "pages.json")))

    # A personal page (AC-2.15)
    rev = doc["rev"]
    mine = {"id": "my-desk", "name": "My Desk", "skin": "ember", "orientation": "landscape",
            "grid": {"cols": 16, "rows": 6},
            "tiles": [{"id": "c1", "plugin": "clock", "x": 0, "y": 0, "w": 4, "h": 3, "props": {"seconds": False}},
                      {"id": "s1", "plugin": "cpu", "x": 4, "y": 0, "w": 6, "h": 3}]}
    new = dict(doc)
    new["pages"] = doc["pages"] + [mine]
    new["active"] = "my-desk"
    c.events = []
    r = c.call("pages.set", {"doc": new, "baseRev": rev})
    check("pages.set accepted", "result" in r, r.get("error"))
    ev = [e for e in c.events if e.get("event") == "pages"] + c.collect(1.0, "pages")
    check("pages event broadcast", bool(ev) and ev[-1]["data"]["active"] == "my-desk")

    # stale writer is refused
    r = c.call("pages.set", {"doc": new, "baseRev": rev})
    check("stale baseRev refused", "error" in r and "conflict" in r["error"]["message"] if isinstance(r.get("error"), dict) else "conflict" in str(r.get("error")), r)

    # overlap refused, file untouched
    bad = json.loads(json.dumps(new))
    bad["pages"][-1]["tiles"][1]["x"] = 3
    r = c.call("pages.set", {"doc": bad})
    check("overlap refused", "error" in r and "overlaps" in str(r["error"]), r)
    bad2 = json.loads(json.dumps(new))
    bad2["pages"] = []
    r = c.call("pages.set", {"doc": bad2})
    check("deleting the last page refused", "error" in r, r)

    # activate and step
    r = c.call("pages.activate", {"id": "system"})
    check("activate by id", r.get("result", {}).get("active") == "system")
    r = c.call("pages.activate", {"step": -1})
    check("step wraps to the last page", r.get("result", {}).get("active") == "my-desk", r)
    r = c.call("pages.activate", {"id": "nope"})
    check("activate unknown refused", "error" in r)
    c.close()

    # persistence across restart
    a.terminate()
    a.start()
    c = a.client()
    doc = c.call("pages.get")["result"]
    p = next((p for p in doc["pages"] if p["id"] == "my-desk"), None)
    check("personal page restored after restart", p is not None and p["skin"] == "ember"
          and p["tiles"][0]["props"] == {"seconds": False} and p["tiles"][1]["w"] == 6, p)
    check("active page restored", doc["active"] == "my-desk", doc["active"])
    check("state.all carries pages", "pages" in c.call("state.all")["result"])
    c.close()
    a.terminate()
    path = os.path.join(cfg, "pages.json")
    with open(path, "w") as f:
        f.write('{"pages":[')
    with open(path + ".bad", "w") as f:
        f.write("previous damaged file")
    a.start()
    c = a.client()
    check("recovered personal pages", any(p["id"] == "my-desk" for p in c.call("pages.get")["result"]["pages"]))
    check("visible recovery notice", ".bad.1" in c.call("system.info")["result"]["pageRecovery"])
    with open(path + ".bad.1") as f:
        check("preserved truncated input", f.read() == '{"pages":[')
    with open(path + ".bad") as f:
        check("preserved previous failure", f.read() == "previous damaged file")
    c.close()
finally:
    a.cleanup()

print("M2 pages:", "PASS" if not fails else f"FAIL {fails}")
sys.exit(1 if fails else 0)
