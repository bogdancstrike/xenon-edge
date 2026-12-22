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
    kept = [(v["name"], v["modified"]) for v in c.call("pages.revisions")["result"]["revisions"]]
    rev = c.call("pages.get")["result"]["rev"]
    for _ in range(5):
        c.call("pages.activate", {"step": 1})
    c.call("pages.activate", {"id": "my-desk"})
    now = c.call("pages.get")["result"]
    check("AC-8.1.4 page switches leave the saved versions alone",
          kept == [(v["name"], v["modified"]) for v in c.call("pages.revisions")["result"]["revisions"]])
    check("a page switch still raises the revision", now["rev"] > rev and now["active"] == "my-desk", now["rev"])
    r = c.call("pages.set", {"doc": new, "baseRev": rev})
    check("a writer from before the switch is refused", "conflict" in str(r.get("error")), r)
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
    # A second edit, so the copy kept from before it has the personal page.
    edited = {k: v for k, v in doc.items() if k != "rev"}
    edited["pages"][0]["skin"] = "night"
    check("second edit accepted", "result" in c.call("pages.set", {"doc": edited}))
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

    # Earlier versions: listed, restored through the same door as any change,
    # and refused when the name is not one of them or no longer what was shown.
    listed = c.call("pages.revisions")["result"]["revisions"]
    kinds = sorted({v["kind"] for v in listed})
    check("revisions: saves and damaged files listed", kinds == ["damaged", "save"], kinds)
    check("revisions: damaged files are not valid", all(not v["valid"] for v in listed if v["kind"] == "damaged"))
    saves = [v for v in listed if v["kind"] == "save" and v["valid"]]
    check("revisions: a valid save carries its page names", bool(saves) and saves[0]["pages"] >= 2 and "System" in saves[0]["pageNames"], saves[:1])
    now = c.call("pages.get")["result"]
    renamed = json.loads(json.dumps({k: v for k, v in now.items() if k != "rev"}))
    renamed["pages"][0]["name"] = "Renamed"
    check("revisions: a change to restore from", "result" in c.call("pages.set", {"doc": renamed}))
    listed = c.call("pages.revisions")["result"]["revisions"]
    one = next(v for v in listed if v["name"] == "pages.json.1")
    r = c.call("pages.restoreRevision", {"name": "pages.json.1", "ifModified": "2020-01-01T00:00:00"})
    check("restore: refused when it is not the version that was shown", "error" in r and "changed" in str(r["error"]), r)
    check("restore: a refusal changes nothing", c.call("pages.get")["result"]["pages"][0]["name"] == "Renamed")
    for bad in ("../pages.json", "pages.json", "pages.json.bad", "pages.json.9", "/etc/hostname", ""):
        r = c.call("pages.restoreRevision", {"name": bad})
        check(f"restore: {bad!r} refused", "error" in r, r)
    c.events = []
    r = c.call("pages.restoreRevision", {"name": "pages.json.1", "ifModified": one["modified"]})
    check("restore: the earlier pages are back", r.get("result", {}).get("pages", [{}])[0].get("name") == "System", r.get("error"))
    ev = [e for e in c.events if e.get("event") == "pages"] + c.collect(1.0, "pages")
    check("restore: every window is told", bool(ev))
    again = next(v for v in c.call("pages.revisions")["result"]["revisions"] if v["name"] == "pages.json.1")
    check("restore: what it replaced is kept, so it can be undone", again["pageNames"][0] == "Renamed", again)
    c.close()
finally:
    a.cleanup()

print("M2 pages:", "PASS" if not fails else f"FAIL {fails}")
sys.exit(1 if fails else 0)
