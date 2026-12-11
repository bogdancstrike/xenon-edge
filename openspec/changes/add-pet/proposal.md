# Change: Pet, a companion on the Edge (M5.10)

## Why
The owner asked for a Pet in the sidebar: the user chooses a character, it stays on the
screen, moves, sleeps, dances, wakes up, gets angry and bored, and reacts to the mouse
cursor when it hits it or moves on the Edge. It should be smart, funny, customisable and
well animated. The cast: animals in an anime style, three female and three male, one of
them a ninja and one a swordsman.

## What Changes
- Six characters drawn as SVG with named parts (Mochi the cat, Momo the bunny, Yuki the
  fox; Kenta the shiba swordsman, Kage the red panda ninja, Ember the baby dragon), each
  with five colour sets, accessories, its own lines and a special move.
- An engine: mood (energy, tummy, fun, temper) that drifts over time, a choice of what to
  do next weighted by personality, walking and jumping physics, cursor tracking, pokes,
  petting, drag and throw, treats, a ball, speech bubbles and effects.
- A pet window: transparent, always on top, over the Edge or the main screen, whose
  input shape is only the pet's box. It follows the dashboard window and the agent's touch
  stream; taps inside the pet's box go to the pet, never to the tile underneath.
- A Pet page in the sidebar: live preview, actions, mood bars and counters, character
  gallery, looks, personality, behaviour and where the pet lives.

## Impact
- Affected specs: `pet` (ADDED)
- No agent change: the pet reads the existing `sensors` (now playing, CPU temperature) and
  `touch.point` events.
