// Xenon-Edge: what each screenshot in docs/screenshots shows and how to take it.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Each recipe's run(h) is sent to the app window as source and called with
// the helpers in shoot.js (h.tab, h.panels, h.tpl, h.doc, h.sheet, h.rect,
// h.wait). It returns the area to capture in CSS pixels, or null for the
// whole window. after(h), if given, undoes anything run() changed.
'use strict';

// A card on the current page by the text of its title.
const CARD = `(t) => [...document.querySelectorAll('.card, .set-card')].find((c) => (c.querySelector('.card-kicker, .set-card-head, .card-title, h3') || c).textContent.trim().toUpperCase().startsWith(t.toUpperCase()))`;

const control = (file, tab, what, scroll) => ({
  file, what,
  run: new Function('h', `return h.tab(${JSON.stringify(tab)}, ${JSON.stringify(scroll || null)});`),
});

const panel = (file, pages, what, opts) => ({
  file, what,
  run: new Function('h', `return h.panels(${pages}, ${JSON.stringify(opts || {})});`),
});

module.exports = [
  // ------------------------------------------------------- control window
  control('control-home.png', 'home', 'Home: status, quick actions, this machine, profiles'),
  control('control-profiles.png', 'profiles', 'Profiles as collections of pages, with live previews'),
  control('control-plugins.png', 'plugins', 'Plugins page'),
  control('control-pet.png', 'pet', 'Pet page: live stage, actions, moods'),
  control('control-picture.png', 'picture', 'Picture page'),
  control('control-touch.png', 'touch', 'Touch page'),
  control('control-documentation.png', 'docs', 'Documentation'),
  control('control-settings.png', 'settings', 'Settings'),
  {
    file: 'control-picture-auto-brightness.png', what: 'The hour-based auto brightness curve',
    run: new Function('h', `return (async () => { await h.tab('picture'); const c = (${CARD})('Auto brightness'); if (c) { c.scrollIntoView({ block: 'center' }); await h.wait(500); return h.rect(c, 16); } return null; })();`),
  },
  {
    file: 'control-touch-2.png', what: 'Touch page, lower half',
    run: new Function('h', `return (async () => { await h.tab('touch'); const m = document.querySelector('main'); m.scrollTo(0, m.scrollHeight); await h.wait(500); return null; })();`),
  },
  {
    file: 'control-pet-settings.png', what: 'Pet page: characters, duos, looks and behaviour',
    run: new Function('h', `return (async () => { await h.tab('pet'); const c = document.querySelector('.petp-choose') || (${CARD})('Choose'); if (c) { c.scrollIntoView({ block: 'start' }); await h.wait(600); } return null; })();`),
  },
  {
    file: 'settings-backup.png', what: 'Settings › Default apps and Backup',
    run: new Function('h', `return (async () => { await h.tab('settings'); const a = (${CARD})('Default apps'); const b = (${CARD})('Backup'); a.scrollIntoView({ block: 'center' }); await h.wait(500); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); const x = Math.min(ra.left, rb.left) - 14, y = Math.min(ra.top, rb.top) - 14; return { x, y, width: Math.max(ra.right, rb.right) - x + 14, height: Math.max(ra.bottom, rb.bottom) - y + 14 }; })();`),
  },
  {
    file: 'home-quick-actions.png', what: 'Home › Quick actions: dashboard, pages, sound output, mute, Do not disturb, night light, backlight',
    run: new Function('h', `return (async () => { await h.tab('home'); const c = document.querySelector('.home-quick'); c.scrollIntoView({ block: 'center' }); await h.wait(600); return h.rect(c, 14); })();`),
  },
  {
    file: 'control-small-window-scroll.png', what: 'The window at its minimum size, scrolling',
    run: new Function('h', `return (async () => { await h.tab('settings'); const m = document.querySelector('main'); m.scrollTo(0, 900); await h.wait(500); return { x: 0, y: 0, width: Math.min(innerWidth, 1100), height: Math.min(innerHeight, 720) }; })();`),
  },

  // ------------------------------------------------------- panel pages
  panel('hero-panel.png', `[h.tpl('coding-ai'), h.tpl('system-monitor'), h.tpl('productivity')]`, 'README hero: Coding & AI, System Monitor, Productivity'),
  panel('panel-system.png', `[h.doc('system')]`, 'The System page'),
  panel('panel-media.png', `[h.doc('media')]`, 'The Media page'),
  panel('panel-system-monitor.png', `[h.tpl('system-monitor')]`, 'System Monitor'),
  panel('panel-productivity.png', `[h.tpl('productivity')]`, 'Productivity'),
  panel('panel-coding-ai.png', `[h.tpl('coding-ai')]`, 'Coding & AI'),
  panel('panel-macro-deck.png', `[h.tpl('macro-deck')]`, 'Macro deck'),
  panel('panel-night.png', `[h.tpl('night')]`, 'Night'),
  panel('panel-minimal-clock.png', `[h.tpl('minimal-clock')]`, 'Minimal clock'),
  panel('panel-launcher.png', `[h.page('launcher', [['launcher', 0, 0, 10, 6, { layout: 'grid' }], ['clock', 10, 0, 6, 2, { uptime: false }], ['weather', 10, 2, 6, 2], ['quick-links', 10, 4, 6, 2]], { skin: 'slate' })]`, 'Launcher buttons on the panel'),
  panel('panel-docker-host.png', `[h.tpl('docker-host')]`, 'Docker Host page (sample data)'),
  panel('panel-time-tracker.png', `[h.tpl('screen-time')]`, 'Screen time: Time Tracker (sample week)'),
  panel('panel-system-quick-settings.png', `[h.tpl('quick-settings')]`, 'System Control › Quick Settings'),
  panel('panel-system-network-hub.png', `[h.tpl('network-hub')]`, 'System Control › Network Hub'),
  panel('panel-system-audio-desk.png', `[h.tpl('audio-desk')]`, 'System Control › Audio Desk'),
  panel('panel-system-sysadmin.png', `[h.tpl('sysadmin')]`, 'System Control › Sysadmin'),
  panel('panel-system-power-session.png', `[h.tpl('power-session')]`, 'System Control › Power & Session'),
  panel('panel-music-players.png', `[h.tpl('music-lounge')]`, 'Music Lounge: Spotify with its queue, the lyrics and the time (sample data)'),
  panel('panel-spotify-slack.png', `[h.page('spotify-discord', [['p:spotify', 0, 0, 6, 6, { pane: 'none' }], ['p:discord', 6, 0, 6, 6, { priority: 'call' }], ['synced-lyrics', 12, 0, 4, 4], ['flip-clock', 12, 4, 4, 2, { seconds: false }]], { skin: 'midnight' })]`, 'Spotify beside a Discord voice channel (sample data)'),
  panel('panel-slack-ytmusic-tall.png', `[h.tpl('slack-hq')]`, 'Slack HQ (sample data)'),
  panel('panel-portrait-templates.png', `[h.tpl('command-center'), h.tpl('zen'), h.tpl('poster'), h.tpl('morning-brief'), h.tpl('glass-cockpit')].map((p) => EW.viewFor(p, 'portrait'))`, 'The Edge upright: five pages laid out for portrait', { portrait: true, cols: 5 }),
  panel('template-glass-cockpit.png', `[h.tpl('glass-cockpit')]`, 'Canvas template Glass Cockpit'),
  panel('template-poster.png', `[h.tpl('poster')]`, 'Canvas template Poster'),
  panel('template-zen.png', `[h.tpl('zen')]`, 'Canvas template Zen'),
  panel('template-dock.png', `[h.tpl('dock')]`, 'Canvas template Dock'),
  panel('panel-new-pages.png', `[h.tpl('markets'), h.tpl('cinema'), h.tpl('arcade'), h.tpl('weather-sky'), h.tpl('fitness')]`, 'Markets, Cinema, Arcade, Weather & Sky and Fitness'),
];
