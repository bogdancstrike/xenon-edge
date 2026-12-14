# Changelog

What changed in each version, for someone deciding whether to update. The newest is first. The release workflow takes a version's notes from its section here, so a version cannot be released without one.

Versions up to 0.7.0 are described on the [releases page](https://github.com/bogdancstrike/xenon-edge/releases).

## 0.8.0-alpha.1 (unreleased)

A pre-release. It is far larger than 0.7.0 and has been run on one desk: Ubuntu 26.04, GNOME on Wayland, an NVIDIA card and one Xeneon Edge. The picture controls, the pages and the panel are in daily use there; touch through the agent has been tested against a software twin of the controller, not yet with fingers on every gesture.

### New

- **A dashboard on the panel.** Pages of tiles on a grid, in landscape or turned to portrait, with 56 ready-made pages, profiles that group pages, and an editor with a widget list, page looks, 24 skins, 65 backgrounds and undo.
- **More than 320 widgets** in categories: system, media, desktop controls, time, web and feeds, AI, software engineering, finance, gaming, health, space, and more. Tap almost any tile to open it full screen, with its settings as filters.
- **Plugins.** A sandboxed plugin host that also runs iCUE widgets; bundled plugins for Discord, Spotify, YouTube Music, Slack, Docker, Notes and tasks, Codenotch and a launcher. Accounts sign in through the browser.
- **Touch owned by the agent** in Dashboard mode: gestures, two-finger swipe between pages, hold a tile to arrange it on the glass, an input lock, and `edgeline touch doctor`, `record` and `replay`.
- **Desktop integration over D-Bus:** network, power, Bluetooth, sound, services, storage, session, notifications and players, and a GNOME Shell companion for window focus on Wayland and for keeping the pointer off the panel.
- **The panel follows the app in front**, with rules by application; a manual choice of page is respected until the app in front changes.
- **Honest measurements.** A reading says where it comes from and whether it is measured, calculated or estimated; a missing reading is shown as missing and never counts as healthy. The Power tile shows the CPU, a graphics card, all of them, the whole PC from a meter, or the battery. Energy is counted per day by the agent, with how much of the day it covers.
- **A Diagnostics page** that checks the app, the agent, the panel, touch and the desktop, says what to do about each problem, and copies a report with personal details removed.
- **Backups** of settings, pages and plugin data, with a preview of what an export holds, an option to leave secrets out, and restore by section after a recovery copy is verified.
- **An editor that fits a small window:** the selected tile's settings stay beside the preview, the page strip folds to one row, the preview zooms and pans, a focus mode gives the editor the whole window, tiles move and resize from the keyboard, and one pill says whether a change is saved and where the page is showing.
- **Earlier versions of your pages**, kept by the agent (the last three changes and fourteen days) and restorable from Settings.
- **Accessibility settings:** larger touch targets, a minimum text size, stronger contrast, reduced motion, and keyboard focus that survives live updates.
- **Pets** on the panel, among them the duo Bog and Mia.
- **English and Romanian.**

### Fixed

- Opening the app while it is already running shows its window instead of doing nothing.
- The pointer and its cursor stay off the panel when asked to, without breaking a hiding dock; a dock that came back at twice its size beside a panel at another scale is redrawn.
- A damaged `pages.json` is kept and the last good revision restored, instead of being replaced by defaults.
- Undo no longer takes back changes made elsewhere; the editor rebuilds its state after the agent restarts.
- CPU power is read only from the package domain; disks and fans are sampled one by one instead of picking one silently.
- The installer gets through a network that re-signs HTTPS when the system trusts that network's certificate authority (Node did not, and Electron's download failed with "unable to get local issuer certificate"), and names the cause when a download fails.
- The AppImage builds and opens on Ubuntu; both packages are started in CI before anything is published, and an upgrade installs over the old version without removing it first.

### Changed

- The main process and the agent's API are divided into one file per job, each under a size limit checked by the tests.
- The panel steps slow animations a few times a second instead of composing every frame, so an idle panel costs little CPU and GPU.

### Known limits

- CPU package power needs a udev rule on kernels that keep the energy counter to root; without it the reading is shown as unavailable.
- The tray icon needs the AppIndicator extension on GNOME.
- On Ubuntu 24.04 and later the AppImage runs without Chromium's sandbox unless the system allows unprivileged user namespaces for it; the `.deb` is not affected.
