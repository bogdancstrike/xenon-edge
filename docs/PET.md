# The Pet: review and roadmap

A review of the Pet page (December 2026): what it does, what this pass
added, and the ideas still to build. The user guide is in the app under
Documentation › Pet.

## What it does

| Area | Today |
| --- | --- |
| Cast | 34 characters: animals, anime-style friends and 12 people (Bog & Mia, Ava, Sofia, Elena, Chloe, Yuna, Isabella, Leo, Marco, Alex, Noah). Each has its own walk, 3 to 13 signature moves, a special, a temper and lines. |
| Looks | Colour sets, custom colours, accessories; wardrobes for the people (Mia 40 outfits, Bog 15, Vivi and Hana 14), changed on their own behind a dressing screen. Mia never wears glasses. |
| Motion | Turning in depth (head leads, hair and arms lag, shadow narrows), long-hair and fringe physics, 3D spins, idle weight shift. The head turns toward what the eyes look at (face, fringe and back hair slide by different amounts). Off the floor the shadow stays on the ground and shrinks with height; landings squash by how hard they are, with dust for a hard one. Poses ease in and out. |
| Cost | One clock per stage steps everything: 15 steps a second while a pet walks or performs, 24 in the air or in your hand, 5 while it breathes or sleeps, none when nothing is animated. Nobody at the panel for 45 s: idle loops stop, one breath every 7 to 12 s. Hidden window or panel off: nothing runs. Reduce motion: no idle loops, effects, eased poses or squash. See "What the pet costs" below. |
| Life | Moods (energy, tummy, fun, temper), sleeps when bored (2 to 3 minutes) and wakes when played with, optional bedtime, reacts to music and track changes, CPU and GPU heat, a busy CPU and new notifications. |
| Memory | Kept in the pet's saved state on this PC: visits by hour, what you do with it and how often, the last moves played, the duo's relationship. Used for greetings (first time, long gap, early, late, on time), for expecting your favourite, for bracing after rough handling, and so it does not repeat a move or a scene. |
| Play | Treat, ball, tricks, hide and seek, zoomies, sing. Touch (or mouse): tap, double tap, hold, head pat, tickle, lift and set down, fling; each with its own reaction. |
| Duos | 10 duos, 27 scenes, 30 to 70 chats each, reactions to each other, glances, happy when brought together, matching outfits (Bog & Mia). Bog & Mia: a relationship value (0 to 100) with a "not speaking" state after a quarrel, and scenes that need a reason (night, music, heat). |
| Make your own | Pet builder (people from parts), .edgepet import and export, a turntable preview, right-click menus. |
| Life together | Desk buddy (water, stretch, eyes, Pomodoro, quiet hours), moments (greetings, weekends, holidays, birthday, days together), photo booth, 16 trophies. |

## Added in this pass

- Duo reactions, matching outfits, 340 chats, the Studio session duo,
  readable speech bubbles (never overlapping, wrapping, tail on the speaker).
- Every scene playable from the page; tapping one cuts in at once.
- The turntable preview, the preview window and right-click menus.
- The pet builder.
- Desk buddy, moments, photo booth and trophies.

## Added in the second pass (Bog and Mia first)

- Moves. Bog: drone (toss, orbit overhead, photo from above), deploy
  (types, salutes the rocket; about three in ten come back down and he
  fixes it forward), back stretch. Mia: pirouette into an arabesque, grand
  jeté (two steps, a dip, a long leap, a held landing), smile check with a
  hand mirror.
- Scenes: high five (redone: a run-up and a jump), slow dance with a dip,
  hide and seek, gift, quarrel, making up, stargazing, shared earbuds,
  cooling down. Other duos can play them from the page as extras.
- Relationship: `stats.mem.bond[<duo>]`, 55 to start. +1 per scene played
  to the end, +2 hide and seek and earbuds, +3 slow dance, stargazing and
  cooling down, +5 a gift, -5 a quarrel, +8 making up. Names: Keeping their
  distance (<35), Getting along, Very close (60+), Inseparable (80+).
- Touch: hold, head pat versus tickle, lift versus rub (a rub no longer
  picks the pet up), gentle set-down, tumble.
- Memory (`pet-memory.js`), signals from the pet window, the on-demand
  loop, resting, pause and reduced motion.
- Tests: `ui/test/pet-memory.test.js`, `ui/test/pet-duo.test.js`.

Not done, and why:

- Weather, calendar and build results do not reach the pet window (it gets
  `sensors`, `touch.point`, `ddc`, the cursor and commands), so nothing was
  built on them. The battery level is not in the sensors snapshot either.
- Real 3D is not possible inside an SVG (no `translateZ` on parts); the
  depth is layered 2D parallax plus the existing `rotateY` turn.

## What the pet costs, and why it is drawn in steps

The pet window is transparent, always on top and as large as the whole Edge
(4096x1152 device pixels at scale 2). Every frame a pet produces has the
whole window composed again, so the cost is the number of frames a second,
not the size of the sprite. Measured on the installed app before this pass
(one pet, always shown): the pet window alone took 19.6% of a CPU core, with
about 98 animation-frame callbacks and 255 DOM changes a second and 11 CSS
animations running free (breathing, hair, snoring) at 60 frames a second.

What changed (`createClock` in `ui/renderer/pet-engine.js`, pinned by
`ui/test/pet-clock.test.js`):

- No `requestAnimationFrame` loop. One timer per stage steps the engine and
  every CSS animation and transition on the stage together, so a duo makes
  one frame where two loops made two.
- CSS animations are never run by the browser. The rule under `.pet-clocked`
  in `pet.css` keeps them paused from birth; the clock sets their
  `currentTime`. (Pausing them from script instead does not work here:
  Chromium then stops cancelling an animation when its class is removed, and
  old walk cycles pile up on the pet.) Transitions cannot be held by a
  stylesheet, so the clock pauses them, steps them and finishes them.
- Steps a second: 5 while a pet stands, sits or sleeps; 15 while it walks,
  poses or plays a scene; 24 in the air, in your hand, for a thrown toy and
  for spins (pirouette, twirl, flip, roll), where a step at 15 would turn
  the pet by about 50 degrees. Gravity
  is integrated exactly, so a jump is as high at 15 steps as at 60.
- The timer stops when nothing is animated and nobody moves. A pet nobody
  has touched for 45 s stops its idle loops and takes one breath every 7 to
  12 s. The engine then wakes only for the next thing due.
- The speech bubble is measured when its words are set, not at every step,
  and is moved only when its place changes.
- The previews on the Pet page run at twice these rates (10, 30, 30): a
  small ordinary window, on screen only while you look at it.

Measured in the test sandbox (Bog and Mia, pet page hosted in a 1536x886
window, software rendering, 20 to 30 s each; percent of one core for the
pet's renderer process, and for the GPU process in brackets):

| State | Before | After |
| --- | --- | --- |
| Standing, you are there (idle loops on) | 7.2 (4.7) | 1.7 (1.0) |
| Both asleep | 6.8 (4.3) | 1.0 (0.8) |
| Own behaviour, nobody at the panel | 7.5 (4.7) | 3.1 (1.6) |
| Scenes one after another | 7.3 (4.4) | 3.8 (2.1) |
| Both walking back and forth | not measured | 2.9 (1.9) |
| Paused (window hidden, panel off) | not measured | 0.05 (0.35) |

In the same runs: animation-frame callbacks 0 a second, CSS animations
running free 0, DOM changes about 4 a second standing and 18 walking. The
sandbox window is much smaller than the panel, so these numbers show the
ratio, not what the installed app will read; that has to be measured on the
Edge itself.

## Ideas for next

Grouped by what they bring. Each is small enough to ship on its own.

**Knows your day**
- Calendar: a minute before a meeting the pet taps its wrist ("Meeting in 1 min").
- Weather (from the Weather widget's source): umbrella in the rain, sunglasses in the sun, scarf when it is cold.
- Build and test results (Codenotch, Docker): cheers on green, facepalm on red.
- Discord or Slack mention: brings a little envelope.
- Long idle at the desk: falls asleep with you; comes back when you do.

**More play**
- Treat rain: a 30-second mini-game, tap the falling treats.
- Simon says: the pet does three moves, you tap them back in order.
- Rock, paper, scissors with the pet; it sulks when it loses.
- Toys box: yarn, frisbee, balloon, bubbles, a laser dot that follows the mouse.
- Visiting friends: now and then another character walks across and says hi.

**More character**
- A diary: one line a day about what happened ("Changed outfits four times. Bog fixed three bugs."), kept for a year, readable on the Pet page.
- Mood history chart on the Pet page.
- Soft sound effects, off by default.
- Seasonal outfits for the people (Christmas jumpers, Halloween costumes).
- ~~Pet-to-pet gifts in duos (flowers, coffee).~~ Done: the gift scene.

**For creators**
- The builder for animals (body shape, ears, tail, patterns).
- Share a duo: two built people with their own chats, as one file.
- Custom scenes from simple steps (walk, face, say, move, wait).
