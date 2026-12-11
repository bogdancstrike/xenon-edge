## ADDED Requirements

### Requirement: Pet characters
The system SHALL offer sixteen pet characters, eight female and eight male, each with at least five colour sets, a set of accessories, its own default personality and lines, and a special move no other pet has, and SHALL let the user give the pet a name and custom colours.

#### Scenario: AC-5.10.1 Choosing a character
- **WHEN** the user picks Kage on the Pet page
- **THEN** the preview and the pet on the screen become Kage within one second, with his default colours and headband, and greet the user

### Requirement: Pet behaviour
The pet SHALL act on its own from a mood that drifts with time and a personality the user sets (playful, lazy, grumpy, chatty), and SHALL walk, run, sit, nap, sleep, dance, look around, get bored and sulk without input.

#### Scenario: AC-5.10.2 Night sleep
- **WHEN** night sleep is on and the clock enters the pet's sleeping hours
- **THEN** the pet yawns and falls asleep until the hours end or the user wakes it

#### Scenario: AC-5.10.3 Signals from the machine
- **WHEN** a media player starts playing, or the CPU temperature passes the configured threshold
- **THEN** the pet dances, or sweats and fans itself, if that reaction is switched on

### Requirement: Pet interaction
The pet SHALL react to taps, rubbing, dragging, throwing, treats, a ball and the cursor, through the mouse and through the panel's touch stream alike.

#### Scenario: AC-5.10.4 Too many pokes
- **WHEN** the pet is poked about five times in a few seconds
- **THEN** it gets cross (angry face, steam, a line) and walks off to sulk, and petting it calms it down

#### Scenario: AC-5.10.5 Thrown
- **WHEN** the user drags the pet and lets go fast
- **THEN** it flies, stays inside the screen (the top is a ceiling), lands, and is dizzy or grumpy

### Requirement: Pet stays out of the way
The pet window SHALL take input only inside the pet's box (the whole screen only while the pet is being carried), and on the Edge in dashboard mode a contact that starts on the pet SHALL go to the pet and SHALL NOT click the tile underneath.

#### Scenario: AC-5.10.6 Clicks pass through
- **WHEN** the user clicks anywhere on the pet's screen outside the pet
- **THEN** the click reaches the window or tile underneath as if the pet window were not there

#### Scenario: AC-5.10.7 Where it lives
- **WHEN** the dashboard opens, or the panel goes back to Desktop mode
- **THEN** the pet appears on the dashboard's screen with it, and leaves with it: it is never shown over the desktop or on the main screen, and its mood and counters are kept across restarts

#### Scenario: AC-5.10.8 Its own personality
- **WHEN** the user picks a pet on the Pet page
- **THEN** the personality sliders take that pet's own values, and its quirks show (night owl, always hungry, hyper, vain) and change what it does: a night owl naps in the afternoon instead of at night, a glutton gets hungry faster

### Requirement: Pet games and friendship
The pet SHALL play hide and seek, do tricks on request, and keep a friendship level that grows with petting, treats, games, tricks and days together.

#### Scenario: AC-5.10.9 Hide and seek
- **WHEN** the user presses Hide & seek
- **THEN** the pet vanishes in smoke and reappears half off one edge of the screen, and a tap on its visible part finds it, counts the find and brings it back in

#### Scenario: AC-5.10.10 Living on its own
- **WHEN** the pet is left alone
- **THEN** besides walking, napping and dancing it sometimes gets the zoomies, trips, sneezes, gets hiccups after eating, peeks in from the edge, scratches, meditates, sings, does a backflip or poses, throws a tantrum when very cross, and sleepwalks, never leaving the screen except when peeking or hiding

### Requirement: Duos interact and talk
The two pets of a duo SHALL notice each other: a camera move makes the partner pose, a dentist move or coat makes a man nervous, dancing is joined or filmed, a tantrum is comforted, and two pets brought close are happy. Each duo SHALL have 30 to 70 chats of its own, played without repeats, and every scene SHALL be playable on demand. Two speech bubbles SHALL never overlap.

#### Scenario: AC-5.10.11 A reaction
- **WHEN** Bog takes a photo in the Photo shoot duo
- **THEN** Mia turns to him and poses within a few seconds

#### Scenario: AC-5.10.12 Chats and scenes
- **WHEN** the Pet page lists a duo's scenes and one is tapped
- **THEN** it starts on the panel at once, cutting short a running scene; the duo's chats number between 30 and 70 (70 for Bog & Mia)

### Requirement: Pet builder
The Pet page SHALL let the user build a person from known parts (body, hair, face, skin, outfit, 3 to 10 moves, special, walk, personality, lines) with a live preview, save it, and export or import it as a .edgepet file. A built pet file SHALL carry no drawing; anything outside the known parts SHALL be dropped.

#### Scenario: AC-5.10.13 Build and save
- **WHEN** the user changes the hair in the builder and saves
- **THEN** the preview follows each change and the new pet appears among the pets

#### Scenario: AC-5.10.14 Safe files
- **WHEN** a built pet file names an unknown hairstyle, a bad colour or more than ten moves
- **THEN** defaults replace them and at most ten known moves are kept

### Requirement: Life together
The pet SHALL offer reminders (water, stretch, eye breaks, Pomodoro) outside quiet hours, mark moments of the day and the year at most once a day, take a photo of the panel with the pets posing into Pictures › Xenon-Edge, and award trophies from play.

#### Scenario: AC-5.10.15 Desk buddy
- **WHEN** a reminder is due outside quiet hours
- **THEN** an awake pet says it with an emote and an effect

#### Scenario: AC-5.10.16 Photo booth
- **WHEN** Take a photo is pressed with the pet on the panel
- **THEN** the pets pose and a captioned PNG of the panel is saved and shown as a thumbnail
