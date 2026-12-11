## ADDED Requirements

### Requirement: To-do lists on the panel
The Notes & Tasks plugin SHALL keep to-do lists on this computer with no account, and SHALL let the user add, edit, complete, prioritise, date and delete tasks by touch alone.

#### Scenario: AC-5.11.1 Add a task by touch
- **WHEN** the user taps + in a Tasks view on the panel, types on the built-in keyboard, picks a priority and a due day and taps Save
- **THEN** the task appears in the open list with its flag and due label, and the list's count and progress change

#### Scenario: AC-5.11.2 Complete and undo
- **WHEN** the user taps a task's circle
- **THEN** it is ticked with an animation and moves to Completed; clearing completed tasks or deleting one shows an Undo for five seconds that puts them back where they were

### Requirement: Notes and sticky notes
The plugin SHALL keep titled notes in colours, pinned first, and a board of sticky notes that the user moves and resizes by dragging and deletes by dropping on a bin.

#### Scenario: AC-5.11.3 Move a sticky note
- **WHEN** the user drags a sticky note with a finger
- **THEN** it follows the finger, a bin appears, and on release the new place is saved (or the note is deleted with Undo if dropped on the bin)

### Requirement: Typing without a keyboard
The plugin SHALL type with a touch keyboard of its own (QWERTY, QWERTZ or AZERTY, symbols, accented letters by holding a key, capitals at the start of a sentence), and SHALL also take a physical keyboard.

#### Scenario: AC-5.11.4 Accents
- **WHEN** the user holds "s" and slides to "ș"
- **THEN** "ș" is typed

### Requirement: Shared notebooks
Tiles that name the same notebook SHALL show the same data, and a change in one SHALL appear in the others, including the Dashboard editor's preview, within a second.

#### Scenario: AC-5.11.5 Two tiles, one notebook
- **WHEN** a sticky note is added in a Board tile
- **THEN** another tile on the same notebook shows the new count without being touched

### Requirement: Touch inside plugin tiles
In Dashboard mode a touch that starts on a plugin tile SHALL reach the plugin as pointer input (press, drag, release), so every plugin's buttons and drags work by finger.

#### Scenario: AC-5.11.6 A plugin button by finger
- **WHEN** the user taps a button inside any plugin tile on the panel
- **THEN** the plugin receives the click, exactly as with a mouse
