#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""A fake MPRIS player on the session bus, for testing media tiles without a
real player or account.

    fake-mpris-player.py spotify            # org.mpris.MediaPlayer2.spotify
    fake-mpris-player.py ytmusic            # a "chromium" tab on music.youtube.com

It plays a three-track sample list: Play/Pause/Next/Previous/Seek/SetPosition
and the Volume/Shuffle/LoopStatus properties all work, and position advances
while playing. Art URLs point nowhere real, so tiles show their placeholder.
"""
import sys
import warnings

warnings.simplefilter('ignore', DeprecationWarning)
import time

from gi.repository import Gio, GLib

KIND = sys.argv[1] if len(sys.argv) > 1 else 'spotify'
NAME = 'org.mpris.MediaPlayer2.spotify' if KIND == 'spotify' else 'org.mpris.MediaPlayer2.chromium.instance4242'
TRACKS = [
    ('Midnight Drive', ['Neon Coast'], 'Afterglow', 214),
    ('Paper Planes in June', ['Lila Hart', 'The Ferns'], 'Small Weather', 187),
    ('Cascade', ['Orbital Bloom'], 'Signals', 256),
]
URLS = ['https://open.spotify.com/track/1', 'https://open.spotify.com/track/2', 'https://open.spotify.com/track/3'] \
    if KIND == 'spotify' else ['https://music.youtube.com/watch?v=a1', 'https://music.youtube.com/watch?v=b2', 'https://music.youtube.com/watch?v=c3']

XML = """
<node>
  <interface name="org.mpris.MediaPlayer2">
    <method name="Raise"/><method name="Quit"/>
    <property name="Identity" type="s" access="read"/>
    <property name="CanQuit" type="b" access="read"/><property name="CanRaise" type="b" access="read"/>
  </interface>
  <interface name="org.mpris.MediaPlayer2.Player">
    <method name="Next"/><method name="Previous"/><method name="Pause"/><method name="PlayPause"/>
    <method name="Stop"/><method name="Play"/>
    <method name="Seek"><arg direction="in" name="Offset" type="x"/></method>
    <method name="SetPosition"><arg direction="in" name="TrackId" type="o"/><arg direction="in" name="Position" type="x"/></method>
    <property name="PlaybackStatus" type="s" access="read"/>
    <property name="LoopStatus" type="s" access="readwrite"/>
    <property name="Shuffle" type="b" access="readwrite"/>
    <property name="Volume" type="d" access="readwrite"/>
    <property name="Metadata" type="a{sv}" access="read"/>
    <property name="Position" type="x" access="read"/>
    <property name="CanGoNext" type="b" access="read"/><property name="CanGoPrevious" type="b" access="read"/>
    <property name="CanPlay" type="b" access="read"/><property name="CanPause" type="b" access="read"/>
    <property name="CanSeek" type="b" access="read"/><property name="CanControl" type="b" access="read"/>
  </interface>
</node>"""

state = {'i': 0, 'status': 'Playing', 'pos': 42_000_000, 'since': time.monotonic(), 'vol': 0.7, 'shuffle': False, 'loop': 'None'}


def position():
    if state['status'] != 'Playing':
        return state['pos']
    p = state['pos'] + int((time.monotonic() - state['since']) * 1e6)
    length = TRACKS[state['i']][3] * 1_000_000
    if p >= length:  # the track ended: on to the next one, as a player would
        go(1)
        return 0
    return p


def set_pos(us):
    state['pos'] = max(0, us)
    state['since'] = time.monotonic()


def metadata():
    t, artists, album, secs = TRACKS[state['i']]
    return GLib.Variant('a{sv}', {
        'mpris:trackid': GLib.Variant('o', f'/org/edgeline/track/{state["i"]}'),
        'mpris:length': GLib.Variant('x', secs * 1_000_000),
        'mpris:artUrl': GLib.Variant('s', f'https://example.invalid/art{state["i"]}.jpg'),
        'xesam:title': GLib.Variant('s', t),
        'xesam:artist': GLib.Variant('as', artists),
        'xesam:album': GLib.Variant('s', album),
        'xesam:url': GLib.Variant('s', URLS[state['i']]),
    })


def go(step):
    state['i'] = (state['i'] + step) % len(TRACKS)
    set_pos(0)


def on_call(conn, sender, path, iface, method, params, inv):
    if method == 'PlayPause':
        state['pos'] = position(); state['since'] = time.monotonic()
        state['status'] = 'Paused' if state['status'] == 'Playing' else 'Playing'
    elif method == 'Play':
        state['pos'] = position(); state['since'] = time.monotonic(); state['status'] = 'Playing'
    elif method in ('Pause', 'Stop'):
        state['pos'] = position(); state['status'] = 'Paused' if method == 'Pause' else 'Stopped'
    elif method == 'Next':
        go(1)
    elif method == 'Previous':
        go(-1)
    elif method == 'Seek':
        set_pos(position() + params.unpack()[0])
    elif method == 'SetPosition':
        set_pos(params.unpack()[1])
    inv.return_value(None)


def on_get(conn, sender, path, iface, prop):
    if iface == 'org.mpris.MediaPlayer2':
        return {'Identity': GLib.Variant('s', 'Spotify' if KIND == 'spotify' else 'Chromium'),
                'CanQuit': GLib.Variant('b', False), 'CanRaise': GLib.Variant('b', False)}[prop]
    return {
        'PlaybackStatus': GLib.Variant('s', state['status']), 'LoopStatus': GLib.Variant('s', state['loop']),
        'Shuffle': GLib.Variant('b', state['shuffle']), 'Volume': GLib.Variant('d', state['vol']),
        'Metadata': metadata(), 'Position': GLib.Variant('x', position()),
    }.get(prop, GLib.Variant('b', True))


def on_set(conn, sender, path, iface, prop, value):
    if prop == 'Volume':
        state['vol'] = max(0.0, min(1.0, value.unpack()))
    elif prop == 'Shuffle':
        state['shuffle'] = bool(value.unpack())
    elif prop == 'LoopStatus':
        state['loop'] = value.unpack()
    return True


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
node = Gio.DBusNodeInfo.new_for_xml(XML)
for iface in node.interfaces:
    bus.register_object('/org/mpris/MediaPlayer2', iface, on_call, on_get, on_set)
Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, None, None)
print(f'fake player {NAME} up', flush=True)
GLib.MainLoop().run()
