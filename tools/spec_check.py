#!/usr/bin/env python3
"""Local structural checks for the EdgeLine Next OpenSpec tree, plus generation of
planning/ACCEPTANCE-MATRIX.md.

This is NOT the official validator. Run `npx @fission-ai/openspec validate --all --strict`
as well. This script checks the same core rules offline and cross-checks AC IDs between
spec scenarios and tasks.

Usage: python3 tools/spec_check.py [--write-matrix]
Exit code 1 if any error is found.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OS = ROOT / "openspec"

MILESTONE = {
    "harden-agent-runtime": "M0",
    "add-evdev-touch-ownership": "M1",
    "add-gnome-shell-companion": "M1b",
    "add-display-modes-and-pages": "M2",
    "add-any-monitor": "M2b",
    "add-plugin-notes": "M5.11",
    "add-design-system": "M3",
    "add-plugin-platform": "M4",
    "add-icue-widget-compat": "M4b",
    "add-plugin-system-stats": "M5.1",
    "add-plugin-media-center": "M5.2",
    "add-plugin-launcher-deck": "M5.3",
    "add-plugin-clipboard": "M5.4",
    "add-plugin-steam-hub": "M5.5",
    "add-plugin-task-board": "M5.6",
    "add-plugin-ai-agent-monitor": "M5.7",
    "add-plugin-discord": "M5.8",
    "add-plugin-codenotch": "M5.9",
    "add-pet": "M5.10",
    "add-settings-page": "M3.4",
    "add-plugin-music-slack": "M5.12",
    "add-desktop-control": "M5.13",
    "add-time-tracker": "M5.14",
    "add-plugin-docker": "M5.15",
    "update-packaging-ubuntu": "M6",
    "add-icue-parity": "M7",
    "deepen-pages-document": "M8.1",
    "deepen-settings-files": "M8.2",
    "deepen-feed-freshness": "M8.3",
    "deepen-page-previews": "M8.4",
    "deepen-editor-session": "M8.5",
    "deepen-widget-definition": "M8.6",
    "deepen-account-lifecycle": "M8.7",
    "deepen-agent-api": "M8.8",
}

# Acceptance criteria that need the real panel or a real desktop session for sign-off.
HARDWARE = {
    "AC-1.2", "AC-1.3", "AC-1.4", "AC-1.7", "AC-1.8", "AC-1.9", "AC-1.10",
    "AC-1b.3", "AC-1b.5", "AC-2.1", "AC-2.2", "AC-2.4", "AC-2.6", "AC-2.7", "AC-2.10", "AC-2.11",
    "AC-3.8", "AC-3.10", "AC-3.15", "AC-5.1.2", "AC-5.2.1", "AC-5.2.4", "AC-5.12.3", "AC-5.3.3", "AC-5.3.5", "AC-5.4.2",
    "AC-5.5.2", "AC-5.13.9", "AC-5.8.1", "AC-5.8.2", "AC-5.8.3", "AC-6.1", "AC-6.3",
}

AC_RE = re.compile(r"AC-\d+(?:b)?(?:\.\d+)+")
errors: list[str] = []
warnings: list[str] = []


def err(msg: str) -> None:
    errors.append(msg)


def warn(msg: str) -> None:
    warnings.append(msg)


def parse_requirements(text: str):
    """Yield (section, header, body, scenarios[(title, body)])."""
    section = None
    reqs = []
    cur = None
    scen = None
    for line in text.splitlines():
        m_sec = re.match(r"^## (ADDED|MODIFIED|REMOVED|RENAMED) Requirements\s*$", line)
        if m_sec:
            section = m_sec.group(1)
            cur = scen = None
            continue
        if re.match(r"^## Requirements\s*$", line):
            section = "BASE"
            cur = scen = None
            continue
        if line.startswith("## "):
            section = None if section not in (None,) else section
            if not line.startswith("## Purpose"):
                pass
        m_req = re.match(r"^### Requirement: (.+?)\s*$", line)
        if m_req:
            cur = {"section": section, "header": m_req.group(1), "body": "", "scenarios": []}
            reqs.append(cur)
            scen = None
            continue
        m_sc = re.match(r"^#### Scenario: (.+?)\s*$", line)
        if m_sc and cur is not None:
            scen = {"title": m_sc.group(1), "body": ""}
            cur["scenarios"].append(scen)
            continue
        if scen is not None:
            scen["body"] += line + "\n"
        elif cur is not None:
            cur["body"] += line + "\n"
    return reqs


def check_requirement(path: Path, r: dict) -> None:
    where = f"{path.relative_to(ROOT)} :: {r['header']}"
    if r["section"] == "REMOVED":
        if "**Reason**" not in r["body"]:
            err(f"{where}: REMOVED requirement needs a **Reason**")
        return
    if not re.search(r"\b(SHALL|MUST)\b", r["body"]):
        err(f"{where}: requirement text must contain SHALL or MUST")
    if not r["scenarios"]:
        err(f"{where}: requirement needs at least one '#### Scenario:'")
    for s in r["scenarios"]:
        if "**WHEN**" not in s["body"] or "**THEN**" not in s["body"]:
            err(f"{where} / {s['title']}: scenario needs **WHEN** and **THEN**")


def baseline_headers(cap: str) -> set[str]:
    p = OS / "specs" / cap / "spec.md"
    if not p.exists():
        return set()
    return {r["header"] for r in parse_requirements(p.read_text())}


def main() -> int:
    write_matrix = "--write-matrix" in sys.argv
    matrix_rows = []
    ac_in_specs: dict[str, str] = {}
    ac_in_tasks: dict[str, set[str]] = {}

    # Baseline specs
    for spec in sorted((OS / "specs").glob("*/spec.md")):
        text = spec.read_text()
        if "## Purpose" not in text:
            err(f"{spec.relative_to(ROOT)}: missing '## Purpose'")
        reqs = parse_requirements(text)
        if not reqs:
            err(f"{spec.relative_to(ROOT)}: no requirements")
        for r in reqs:
            check_requirement(spec, r)

    # Changes
    for change in sorted(p for p in (OS / "changes").iterdir() if p.is_dir() and p.name != "archive"):
        cid = change.name
        if cid not in MILESTONE:
            warn(f"{cid}: not in milestone map")
        prop = change / "proposal.md"
        if not prop.exists():
            err(f"{cid}: missing proposal.md")
        else:
            pt = prop.read_text()
            for h in ("## Why", "## What Changes", "## Impact"):
                if h not in pt:
                    err(f"{cid}/proposal.md: missing '{h}'")
        tasks = change / "tasks.md"
        if not tasks.exists():
            err(f"{cid}: missing tasks.md")
        else:
            tt = tasks.read_text()
            if not re.search(r"^- \[[ x~]\] ", tt, re.M):
                err(f"{cid}/tasks.md: no checklist items")
            for ac in AC_RE.findall(tt):
                ac_in_tasks.setdefault(ac, set()).add(cid)
        deltas = sorted((change / "specs").glob("*/spec.md"))
        if not deltas:
            err(f"{cid}: no delta specs")
        for d in deltas:
            cap = d.parent.name
            text = d.read_text()
            reqs = parse_requirements(text)
            if not reqs:
                err(f"{d.relative_to(ROOT)}: no delta requirements (need '## ADDED|MODIFIED|REMOVED Requirements')")
            base = baseline_headers(cap)
            for r in reqs:
                if r["section"] not in ("ADDED", "MODIFIED", "REMOVED", "RENAMED"):
                    err(f"{d.relative_to(ROOT)} :: {r['header']}: requirement outside a delta section")
                if r["section"] in ("MODIFIED", "REMOVED") and r["header"] not in base:
                    err(f"{d.relative_to(ROOT)} :: {r['header']}: {r['section']} header not found in openspec/specs/{cap}/spec.md")
                check_requirement(d, r)
                for s in r["scenarios"]:
                    for ac in AC_RE.findall(s["title"]):
                        if ac in ac_in_specs:
                            err(f"duplicate {ac} in {cid} and {ac_in_specs[ac]}")
                        ac_in_specs[ac] = cid
                        title = AC_RE.sub("", s["title"]).strip()
                        matrix_rows.append((ac, title, r["header"], cap, cid, MILESTONE.get(cid, "?")))

    # Cross-check AC references
    for ac, cids in sorted(ac_in_tasks.items()):
        if ac not in ac_in_specs:
            err(f"{ac} referenced in tasks of {sorted(cids)} but not defined in any scenario")
    for ac, cid in sorted(ac_in_specs.items()):
        if ac not in ac_in_tasks:
            warn(f"{ac} ({cid}) has no task referencing it")

    # JSON schemas parse
    for js in sorted((ROOT / "planning" / "schemas").glob("*.json")):
        try:
            json.loads(js.read_text())
        except json.JSONDecodeError as e:
            err(f"{js.relative_to(ROOT)}: invalid JSON: {e}")

    if write_matrix:
        def key(row):
            parts = re.findall(r"\d+|b", row[0])
            return [(-1 if p == "b" else int(p)) for p in parts]

        def ms_key(row):
            m = row[5]
            order = list(dict.fromkeys(MILESTONE.values()))
            return order.index(m) if m in order else 99

        matrix_rows.sort(key=lambda r: (ms_key(r), key(r)))
        out = [
            "# Acceptance Criteria Traceability Matrix",
            "",
            "Generated by `tools/spec_check.py --write-matrix` from the scenario titles in",
            "`openspec/changes/*/specs`. Do not edit by hand.",
            "",
            "Verification: **Auto** means an automated test in CI (unit, replay, integration, Playwright,",
            "visual or perf). **HW** means a manual sign-off on the reference machine (TEST-PLAN.md section 6),",
            "and it should also have automated coverage where an emulation exists (uinput, nested shell).",
            "",
            f"Total acceptance criteria: {len(matrix_rows)}",
            "",
            "| AC | Milestone | Change | Capability | Requirement | Scenario | Verification | Status |",
            "|---|---|---|---|---|---|---|---|",
        ]
        for ac, title, req, cap, cid, ms in matrix_rows:
            ver = "HW" if ac in HARDWARE else "Auto"
            out.append(f"| {ac} | {ms} | `{cid}` | {cap} | {req} | {title} | {ver} | Not started |")
        (ROOT / "planning" / "ACCEPTANCE-MATRIX.md").write_text("\n".join(out) + "\n")

    for w in warnings:
        print(f"WARN  {w}")
    for e in errors:
        print(f"ERROR {e}")
    print(f"\n{len(errors)} error(s), {len(warnings)} warning(s), {len(ac_in_specs)} acceptance criteria")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
