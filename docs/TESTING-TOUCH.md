# Testing touch without a finger

The M1 suite (`agent/tests/integration/test_m1_touch.py`, ctest label `uinput`)
drives the agent with a virtual panel: a uinput touchscreen with the Edge's
axes (X 0..16383, Y 0..9599, 15 slots). It covers ownership, exclusivity,
fail-open on SIGKILL, kernel timestamps under a stalled loop, gestures, ten
contacts, the lock zone, deferred ungrab, foreign contacts and replug.

Creating a uinput device needs root, and the compositor must never act on the
simulated touches. Set up once per boot:

```sh
# 1. runtime-only udev rule: libinput (the compositor) ignores the virtual
#    panel, and the unprivileged test may read it. Lives in /run, gone at reboot.
sudo mkdir -p /run/udev/rules.d
echo 'SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="EdgeLine test TouchScreen", ENV{LIBINPUT_IGNORE_DEVICE}="1", MODE="0666"' \
  | sudo tee /run/udev/rules.d/99-edgeline-test-touch.rules
sudo udevadm control --reload-rules

# 2. the virtual panel, driven through a FIFO
D=$(mktemp -d); mkfifo $D/in
sudo sh -c "exec agent/build/fake_edge_touch 0<>$D/in > $D/out 2>&1" &

# 3. the suite (a grab probe makes the exclusivity checks stricter)
gcc -O2 -o $D/grabprobe tools/grabprobe.c
EDGELINE_FAKE_TOUCH_DIR=$D EDGELINE_GRABPROBE=$D/grabprobe ctest --test-dir agent/build -L uinput -V
```

Check the compositor really ignores it: `sudo libinput list-devices | grep -c "EdgeLine test"` prints 0.
