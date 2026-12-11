## 1. Provider
- [x] 1.1 Socket discovery, containers and stats, CPU/memory/network/disk rates, inspect refresh (tests against a fake daemon; AC-5.15.1)
- [x] 1.2 Images, volumes, networks, disk usage, Compose projects
- [x] 1.3 Events with crash, OOM and health alerts; a kill followed by exit 137 is a stop (AC-5.15.4)
- [x] 1.4 Health and security checks (AC-5.15.5)
- [x] 1.5 Actions: container and project verbs, pull, prune, logs (demuxed, levels, since), save logs; inspect without environment values (AC-5.15.2, AC-5.15.3)
- [x] 1.6 Thresholds with one alert per 10 minutes; polling stops when no tile asks (AC-5.15.6)

## 2. Plugin
- [x] 2.1 Five tabs, container and logs sheets, second-tap guard, drag-to-scroll
- [x] 2.2 Small-tile summary, compact and portrait layouts, sample data, looks
- [x] 2.3 Live test against the real daemon on a throwaway container (pause, resume, restart, stop, start)

## 3. Pages and docs
- [x] 3.1 Docker Host and Docker Ops templates; Developer profile
- [x] 3.2 README, in-app docs, screenshots (sample data)
