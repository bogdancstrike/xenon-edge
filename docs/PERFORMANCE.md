# What Xenon-Edge costs to run

Xenon-Edge sits on a desk all day, so what matters is what it uses when nothing
much is happening. This page gives the numbers, says where they come from, and
lists the rules the code follows to keep them low.

## The numbers

Measured on one desk with `tools/perf/cpu.py`, 15 to 20 seconds a run, as a
percentage of **one** CPU core (the machine has 32 threads, so 16 % of a core
is 0.5 % of the machine):

| What was running | Before | Now |
|---|---:|---:|
| Everything: the System page with a busy Codenotch tile, Bog and Mia on the panel, the control window open | 36.5 % | 12.5 to 17.6 % |
| The pet window | 19.6 % | 3.0 % |
| Readings gliding to new values, and the Codenotch tile while a session is at work | 4.7 % + 4.4 % | 3.5 % together |
| The control window, open on Home | 1.6 % | 1.6 % |
| The dashboard page itself, readings once a second | not split out | 2.4 % |
| All windows hidden (the floor) | 1.8 % | 2.0 % |

"Before" is commit `262a350`, "now" is `88fff8b`, both as the installed
package. The parts were found by taking one away at a time (hide the window,
turn the effect off) and measuring again. The setup: Ubuntu 26.04, GNOME on
Wayland, the Edge at 2560x720 with the desktop at 125 %, the app under
XWayland. Four runs of "everything" gave 12.5, 13.8, 16.1 and 17.6 %: it is at
the high end while a pet walks or performs.

Of the 12.5 % in the split run, 7.3 % was the GPU process, which composes
every frame any window produces, and 0.3 % the main process.

Not measured: load on the graphics card itself, and power draw.

## Why frames matter most

The panel window is drawn at twice its size under XWayland, 4096x1152 pixels,
and the pet window covers it again, transparent. Every frame either of them
produces makes the GPU process compose those buffers once more. One endless
CSS animation, however small, keeps a window producing frames at the screen's
rate. So the work was mostly to produce fewer frames:

- **Page backgrounds** move a few times a second, not 60. Their endless
  animations are held and stepped by one timer (`backgrounds.js`,
  `W.bgSlowClock`). 36.5 % to 32.1 %.
- **Readings** glide to their new value in six steps that all tiles take in
  the same frames (`stage.js`, `W.easing`), where each tile used to animate on
  its own at the screen's rate.
- **The Codenotch busy dot** goes round in twelve steps a turn.
- **Pets** run off one clock per window: 5 steps a second standing or asleep,
  15 walking or in a scene, 24 in the air or in your hand, and none at all
  when nothing on the stage is animated (`pet-engine.js`, `createClock`).
- **The Settings page** patches the nodes that changed where it used to
  rebuild itself once a second (3.5 % to 0.4 % while it is open).

## Rules for new code

1. Nothing on the panel or in the pet window may animate without end at the
   screen's rate. No free `requestAnimationFrame` loop, no
   `animation: … infinite` left to run by itself. Hold it and step it (the
   three clocks above show how), or animate only while something happens.
2. A redraw is a whole frame for the whole window. Redraw when a value
   changed, a few times a second at most for something that is plainly
   moving, and stop when it stops.
3. Tiles get new readings once a second. Do not poll faster than the thing
   you show can change.
4. A hidden window does nothing: no timers that draw, no animations.
5. Measure before and after, on the installed app, with everything else as
   it was.

## Measuring

```sh
# The installed app, 15 seconds, by kind of process
python3 tools/perf/cpu.py 15 "as it runs"

# What each window is busy with (start the app with a debugging port)
/opt/edgeline/edgeline-ui --remote-debugging-port=9334 &
node tools/perf/frames.js 9334 10
```

`frames.js` prints, for every window and plugin tile, frame callbacks a
second, DOM changes a second, the timers that fire, and the animations that
are running. On the installed app the panel and the pet window show 0 frame
callbacks a second; the Codenotch tile shows about 9 while a session is at
work. To find what a part costs, take it away, measure again and compare;
then put it back.

Tests pin the step rates so they cannot creep back up:
`ui/test/backgrounds-clock.test.js`, `ui/test/easing.test.js`,
`ui/test/pet-clock.test.js`.
