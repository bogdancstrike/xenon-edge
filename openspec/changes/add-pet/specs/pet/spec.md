## ADDED Requirements

### Requirement: Pet characters
The system SHALL offer six pet characters, three female and three male, each with at least five colour sets, a set of accessories and a special move, and SHALL let the user give the pet a name and custom colours.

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
