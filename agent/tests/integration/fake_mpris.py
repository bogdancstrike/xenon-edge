#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""A minimal MPRIS player on the session bus for tests: org.mpris.MediaPlayer2.edgelinetest.
Records transport calls to stdout. usage: fake_mpris.py [title] [status]"""
import sys
from gi.repository import Gio, GLib

TITLE = sys.argv[1] if len(sys.argv) > 1 else "Test Song"
STATUS = sys.argv[2] if len(sys.argv) > 2 else "Playing"
XML = """<node><interface name="org.mpris.MediaPlayer2.Player">
<method name="PlayPause"/><method name="Next"/><method name="Previous"/>
<property name="PlaybackStatus" type="s" access="read"/>
<property name="Metadata" type="a{sv}" access="read"/>
<property name="Position" type="x" access="read"/>
</interface></node>"""
state = {"status": STATUS}

def on_call(conn, sender, path, iface, method, params, inv):
    print("call", method, flush=True)
    if method == "PlayPause":
        state["status"] = "Paused" if state["status"] == "Playing" else "Playing"
    inv.return_value(None)

def on_get(conn, sender, path, iface, prop):
    if prop == "PlaybackStatus":
        return GLib.Variant("s", state["status"])
    if prop == "Position":
        return GLib.Variant("x", 42_000_000)
    return GLib.Variant("a{sv}", {"xesam:title": GLib.Variant("s", TITLE),
                                  "xesam:artist": GLib.Variant("as", ["EdgeLine"]),
                                  "mpris:length": GLib.Variant("x", 200_000_000)})

node = Gio.DBusNodeInfo.new_for_xml(XML)
def on_bus(conn, name):
    conn.register_object("/org/mpris/MediaPlayer2", node.interfaces[0], on_call, on_get, None)
Gio.bus_own_name(Gio.BusType.SESSION, "org.mpris.MediaPlayer2.edgelinetest", 0, on_bus,
                 lambda *a: print("ready", flush=True), None)
GLib.MainLoop().run()
