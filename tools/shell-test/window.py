#!/usr/bin/env python3
"""A maximized window for the test shell, so a dock that dodges windows hides.

SPDX-License-Identifier: GPL-3.0-or-later
"""
import gi

gi.require_version("Gtk", "4.0")
from gi.repository import Gtk  # noqa: E402

app = Gtk.Application(application_id="dev.edgeline.ShellTestWindow")


def on_activate(a):
    w = Gtk.ApplicationWindow(application=a, title="shell-test window")
    w.set_default_size(1200, 700)
    w.set_child(Gtk.Label(label="shell-test"))
    w.maximize()
    w.present()


app.connect("activate", on_activate)
app.run([])
