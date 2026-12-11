# Tasks: add-pet (M5.10)

## 1. Characters
- [x] 1.1 Six characters as SVG with named parts, three female (Mochi, Momo, Yuki) and three male (Kenta the swordsman, Kage the ninja, Ember), five palettes each, accessories, lines (`ui/renderer/pet-characters.js`, `pet.css`) (AC-5.10.1)

## 2. Engine
- [x] 2.1 Mood and personality-weighted choice of the next action; walking, running, sitting, naps, night sleep, dancing, boredom, sulking (`ui/renderer/pet-engine.js`) (AC-5.10.2)
- [x] 2.2 Pokes, petting, drag and throw with a ceiling, treats, ball, cursor tracking; one path for the mouse and the panel's touch stream (AC-5.10.4, AC-5.10.5)
- [x] 2.3 Music and CPU heat reactions from the `sensors` event (AC-5.10.3)
- [x] 2.4 A special move per character (pounce, super hop, foxfire, iai slash, smoke vanish, fire breath)
- [x] 2.5 Tests through a fake DOM with a controlled clock (`ui/test/pet-engine.test.js`)

## 3. Window
- [x] 3.1 Transparent always-on-top window over the Edge or the main screen; input shape = the pet's box, the whole screen while carried (AC-5.10.6)
- [x] 3.2 The dashboard leaves contacts that start on the pet to the pet (AC-5.10.6)
- [x] 3.3 Lives on the dashboard only: comes and goes with it; mood and counters saved every 30 s and on close (AC-5.10.7)
- [ ] 3.4 Real-mouse check of the input shape on the shipped window (the probe window passed; the screen was locked during the final check)

## 4. Page
- [x] 4.1 Pet page in the sidebar: live preview, actions, mood bars, counters, gallery, looks, personality (with quick moods), behaviour, where it lives
- [x] 4.2 Documentation section and screenshots

## 5. More pets and play
- [x] 5.1 Ten more characters (Luna, Pixel, Boba, Taro, Mira, Sora, Nyx, Chomp, Bao, Kero): 8 female, 8 male, each with its own special (AC-5.10.1)
- [x] 5.2 Per-pet personality and quirks: nocturnal, glutton, hyper, vain (AC-5.10.8)
- [x] 5.3 New behaviours: zoomies, trip, sneeze, hiccups, peek, scratch, meditate, sing, backflip, pose, tantrum, sleepwalk (AC-5.10.10)
- [x] 5.4 Hide and seek, Trick, Zoomies and Sing commands; friendship level (AC-5.10.9)
- [x] 5.5 Duo reactions, chats (30-70 per duo), every scene on demand, bubbles that never overlap (AC-5.10.11, AC-5.10.12)
- [x] 5.6 Pet builder with live turntable, save, export and import of built pets (AC-5.10.13, AC-5.10.14)
- [x] 5.7 Desk buddy, moments, photo booth, trophies (AC-5.10.15, AC-5.10.16)
