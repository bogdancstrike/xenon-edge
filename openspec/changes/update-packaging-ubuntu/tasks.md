# Tasks: update-packaging-ubuntu (M6)

## 1. Package
- [ ] 1.1 Update `packaging/deb/build.sh` for resolute library names (t64) and the new dependencies
- [ ] 1.2 udev rules plus a postinst trigger. postrm cleanup
- [ ] 1.3 AppArmor profile for the Electron binary (`userns`). Load in postinst and unload in postrm (AC-6.1)
- [ ] 1.4 systemd user unit. The UI stops spawning the agent when the unit exists (AC-6.2)
- [ ] 1.5 Install the companion extension and first-party plugins

## 2. Onboarding and doctor
- [ ] 2.1 First-run wizard covering every check listed in the proposal (AC-6.3)
- [ ] 2.2 `edgeline doctor` with machine-readable `--json` (AC-6.4)

## 3. Release
- [ ] 3.1 Clean-VM install test on Ubuntu 26.04 (fresh, and upgraded from 24.04) (AC-6.1 to AC-6.4)
- [ ] 3.2 Upgrade path from upstream 0.7.x: settings, profiles and panel prefs migrated (AC-6.5)
- [ ] 3.3 Docs: README, SDK, theme authoring guide, threat model, hardware notes
