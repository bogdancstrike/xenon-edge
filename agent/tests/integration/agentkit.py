# SPDX-License-Identifier: GPL-3.0-or-later
"""Helpers for driving a real edgeline-agent in an isolated environment."""
import json
import os
import select
import shutil
import signal
import socket
import subprocess
import tempfile
import time


class Client:
    def __init__(self, path, timeout=5.0):
        self.s = socket.socket(socket.AF_UNIX)
        self.s.settimeout(timeout)
        self.s.connect(path)
        self.buf = b""
        self.n = 0
        self.events = []

    def _read_line(self, deadline):
        while b"\n" not in self.buf:
            left = deadline - time.monotonic()
            if left <= 0:
                return None
            r, _, _ = select.select([self.s], [], [], left)
            if not r:
                return None
            chunk = self.s.recv(1 << 20)
            if not chunk:
                return None
            self.buf += chunk
        line, self.buf = self.buf.split(b"\n", 1)
        return json.loads(line)

    def call(self, method, params=None, timeout=5.0):
        self.n += 1
        rid = self.n
        self.s.sendall((json.dumps({"id": rid, "method": method, "params": params or {}}) + "\n").encode())
        deadline = time.monotonic() + timeout
        while True:
            msg = self._read_line(deadline)
            if msg is None:
                raise TimeoutError(f"{method}: no reply")
            if "event" in msg:
                self.events.append(msg)
                continue
            if msg.get("id") == rid:
                return msg

    def collect(self, seconds, event=None, *more):
        """Read pushed events for `seconds`; returns those matching `event`
        (or any of `event, *more`; all events when None)."""
        wanted = None if event is None else {event, *more}
        deadline = time.monotonic() + seconds
        got = []
        while True:
            msg = self._read_line(deadline)
            if msg is None:
                break
            if "event" in msg:
                self.events.append(msg)
                if wanted is None or msg["event"] in wanted:
                    got.append(msg)
        return got

    def close(self):
        self.s.close()


class Agent:
    """Starts edgeline-agent with a private runtime dir, config and a fake ddcutil."""

    def __init__(self, binary, fake_bin=None, keep_session_bus=True, extra_env=None):
        self.binary = binary
        self.dir = tempfile.mkdtemp(prefix="edgeline-it-")
        self.sock = os.path.join(self.dir, "edgeline.sock")
        env = dict(os.environ)
        env["XDG_RUNTIME_DIR"] = self.dir
        env["HOME"] = os.path.join(self.dir, "home")
        env["XDG_CONFIG_HOME"] = os.path.join(self.dir, "home", ".config")
        env["FAKE_DDCUTIL_STATE"] = os.path.join(self.dir, "ddc-state")
        if fake_bin:
            env["PATH"] = fake_bin + os.pathsep + env.get("PATH", "")
        if not keep_session_bus:
            env.pop("DBUS_SESSION_BUS_ADDRESS", None)
        env.update(extra_env or {})
        os.makedirs(env["XDG_CONFIG_HOME"], exist_ok=True)
        self.env = env
        self.proc = None

    def start(self, wait=5.0):
        self.proc = subprocess.Popen([self.binary], env=self.env,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + wait
        while time.monotonic() < deadline:
            if os.path.exists(self.sock):
                try:
                    Client(self.sock).close()
                    return self
                except OSError:
                    pass
            if self.proc.poll() is not None:
                raise RuntimeError("agent exited: " + self.proc.stdout.read().decode(errors="replace"))
            time.sleep(0.01)
        raise TimeoutError("agent did not start listening")

    def client(self):
        return Client(self.sock)

    def terminate(self, sig=signal.SIGTERM, timeout=5.0):
        t0 = time.monotonic()
        self.proc.send_signal(sig)
        try:
            self.proc.wait(timeout)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
            return None
        return time.monotonic() - t0

    def __enter__(self):
        return self.start()

    def __exit__(self, *exc):
        self.cleanup()

    def cleanup(self):
        if self.proc and self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait()
        shutil.rmtree(self.dir, ignore_errors=True)


def processes_running(script):
    """PIDs of live processes executing `script` (as argv[0] or as the
    interpreter's first argument), excluding this test and its parents."""
    me = {os.getpid(), os.getppid()}
    pids = []
    for d in os.listdir("/proc"):
        if not d.isdigit() or int(d) in me:
            continue
        try:
            with open(f"/proc/{d}/cmdline", "rb") as f:
                argv = f.read().split(b"\0")
        except OSError:
            continue
        if script.encode() in argv[:2]:
            pids.append(int(d))
    return pids
