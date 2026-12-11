// EdgeLine: the starter profiles. A profile is a named, ordered collection of
// pages; the panel pages (swipes, Page Up/Down, Alt+` hold menu) stay inside
// the running one.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const W = root.EdgeWidgets;
  // Limits, matching the agent's (agent/src/core/Pages.h).
  const MAX_PAGES = 69;
  const MAX_PROFILES = 32;
  W.MAX_PAGES = MAX_PAGES;
  W.MAX_PROFILES = MAX_PROFILES;

  W.PROFILE_ICONS = ['fa-solid fa-house', 'fa-solid fa-gamepad', 'fa-solid fa-briefcase', 'fa-solid fa-tower-broadcast',
    'fa-solid fa-moon', 'fa-solid fa-music', 'fa-solid fa-code', 'fa-solid fa-chart-line', 'fa-solid fa-mug-hot',
    'fa-solid fa-film', 'fa-solid fa-headset', 'fa-solid fa-palette', 'fa-solid fa-rocket', 'fa-solid fa-leaf',
    'fa-solid fa-bolt', 'fa-solid fa-star', 'fa-solid fa-sliders', 'fa-solid fa-cloud-sun', 'fa-solid fa-dumbbell', 'fa-solid fa-dice'];
  W.PROFILE_COLORS = ['#FF5B1E', '#C04BFF', '#3FB5FF', '#FF3D6E', '#8C6A5E', '#2BC48A', '#F0B232', '#7B86FF', '#E8EAED'];

  // A page that is just the Discord plugin, full size.
  const discordPage = () => ({
    id: 'discord', name: 'Discord', skin: 'night', orientation: 'landscape', layout: 'grid', grid: { cols: 16, rows: 6 }, inputLock: null,
    tiles: [{ id: 'discord-1', plugin: 'plugin:dev.edgeline.discord', x: 0, y: 0, w: 16, h: 6, props: {} }],
  });

  // id, name, icon, colour, pages (template ids, 'discord', or '*' for the
  // pages the user already had).
  W.PROFILE_PRESETS = [
    { id: 'everyday', starter: true, name: 'Everyday', icon: 'fa-solid fa-house', color: '#FF5B1E', desc: 'Your own pages.', pages: ['*'] },
    { id: 'gaming', starter: true, name: 'Gaming', icon: 'fa-solid fa-gamepad', color: '#C04BFF', desc: 'GPU and CPU, Discord and music, every sensor.', pages: ['gaming', 'game-night', 'discord', 'system-monitor'] },
    { id: 'work', starter: true, name: 'Work', icon: 'fa-solid fa-briefcase', color: '#3FB5FF', desc: 'Tasks and focus, Slack, AI agents, launch buttons.', pages: ['productivity', 'slack-hq', 'coding-ai', 'macro-deck'] },
    { id: 'streaming', starter: true, name: 'Streaming', icon: 'fa-solid fa-tower-broadcast', color: '#FF3D6E', desc: 'Stream controls, scenes, chat and music.', pages: ['creator-studio', 'streaming', 'discord', 'media-music'] },
    { id: 'night', starter: true, name: 'Night', icon: 'fa-solid fa-moon', color: '#8C6A5E', desc: 'Dim, a big clock, a picture.', pages: ['night', 'minimal-clock', 'ambient'] },
    { id: 'music', name: 'Music', icon: 'fa-solid fa-music', color: '#2BC48A', desc: 'Spotify, YouTube Music, a DJ booth and a listening party.', pages: ['music-lounge', 'youtube-music', 'dj-booth', 'listening-party'] },
    { id: 'focus', name: 'Focus', icon: 'fa-solid fa-mug-hot', color: '#7B86FF', desc: 'Deep work, tasks and Slack, nothing else.', pages: ['deep-work', 'focus-flow', 'slack-hq', 'planner'] },
    { id: 'developer', name: 'Developer', icon: 'fa-solid fa-code', color: '#F0B232', desc: 'AI agents, your repository, launch buttons and the machine.', pages: ['ai-pair', 'coding-ai', 'developer', 'docker', 'docker-host', 'launchpad', 'system-monitor'] },
    { id: 'team', name: 'Team', icon: 'fa-solid fa-headset', color: '#3FB5FF', desc: 'Slack, Discord and clocks for the whole team.', pages: ['team-hub', 'world-office', 'slack-hq'] },
    { id: 'system-control', name: 'System Control', icon: 'fa-solid fa-sliders', color: '#2BC48A', desc: 'The panel as a Linux control panel: quick settings, network, audio, services and power.', pages: ['quick-settings', 'network-hub', 'audio-desk', 'sysadmin', 'power-session'] },
    { id: 'finance', name: 'Finance', icon: 'fa-solid fa-chart-line', color: '#F0B232', desc: 'Markets, the morning brief and clocks for the trading day.', pages: ['markets', 'morning-brief', 'world-office'] },
    { id: 'movie-night', name: 'Movie Night', icon: 'fa-solid fa-film', color: '#FF3D6E', desc: 'The film, the sound, the lights down, then a calm screen.', pages: ['cinema', 'night', 'ambient'] },
    { id: 'arcade', name: 'Arcade', icon: 'fa-solid fa-dice', color: '#C04BFF', desc: 'Party games, game night with Discord, and the GPU working hard.', pages: ['arcade', 'fun-games', 'game-night', 'discord'] },
    { id: 'outdoors', name: 'Weather & Sky', icon: 'fa-solid fa-cloud-sun', color: '#3FB5FF', desc: 'The forecast, the sky tonight and a picture of space.', pages: ['weather-sky', 'space', 'ambient'] },
    { id: 'fitness', name: 'Fitness', icon: 'fa-solid fa-dumbbell', color: '#2BC48A', desc: 'Workout timers and habits, breathing, then music to cool down.', pages: ['fitness', 'wellbeing', 'music-lounge'] },
    { id: 'home', name: 'Home', icon: 'fa-solid fa-leaf', color: '#E8EAED', desc: 'Morning coffee, the kitchen, music and a calm evening.', pages: ['morning-coffee', 'kitchen', 'music-lounge', 'wellbeing', 'ambient'] },
  ];

  // Adds the starter profiles (and the pages they use) that the document does
  // not have yet. Pages that already exist with a template's id are reused.
  // Returns the number of profiles added.
  // A profile whose new pages would not fit under the page limit is left out
  // whole (never half-made); their names are in W.presetsSkipped.
  W.presetsSkipped = [];
  W.addPresetProfiles = function addPresetProfiles(doc, only) {
    if (!Array.isArray(doc.profiles)) doc.profiles = [];
    const own = doc.pages.map((p) => p.id);
    let added = 0;
    W.presetsSkipped = [];
    for (const pre of W.PROFILE_PRESETS) {
      if (only && !only.includes(pre.id)) continue;
      if (doc.profiles.some((p) => p.id === pre.id)) continue;
      if (doc.profiles.length >= MAX_PROFILES) { W.presetsSkipped.push(pre.name); continue; }
      const fresh = pre.pages.filter((ref) => ref !== '*' && !doc.pages.some((p) => p.id === ref));
      if (doc.pages.length + fresh.length > MAX_PAGES) { W.presetsSkipped.push(pre.name); continue; }
      const ids = [];
      for (const ref of pre.pages) {
        if (ref === '*') { ids.push(...own); continue; }
        if (doc.pages.some((p) => p.id === ref)) { ids.push(ref); continue; }
        if (doc.pages.length >= MAX_PAGES) continue;
        let page = null;
        if (ref === 'discord') page = discordPage();
        else {
          const tpl = W.TEMPLATES.find((t) => t.id === ref);
          if (tpl) page = W.pageFromTemplate(tpl, doc.pages.map((p) => p.id));
        }
        if (!page) continue;
        doc.pages.push(page);
        ids.push(page.id);
      }
      doc.profiles.push({ id: pre.id, name: pre.name, icon: pre.icon, color: pre.color, enabled: true, pages: [...new Set(ids)], picture: '' });
      added++;
    }
    if (!doc.profile && doc.profiles.length) doc.profile = doc.profiles[0].id;
    return added;
  };

  W.STARTER_PROFILES = W.PROFILE_PRESETS.filter((p) => p.starter).map((p) => p.id);

  // Pages of the running profile, in its order (all pages when there is none).
  W.runningPages = function runningPages(doc) {
    const all = (doc.pages || []).map((p) => p.id);
    const pr = (doc.profiles || []).find((p) => p.id === doc.profile && p.enabled !== false);
    const list = pr ? (pr.pages || []).filter((id) => all.includes(id)) : [];
    return list.length ? list : all;
  };

  // Input lock for a page: its own setting when it has one, else the global
  // default (doc.defaults.inputLock), else off.
  W.inputLockFor = function inputLockFor(doc, page) {
    if (page && typeof page.inputLock === 'boolean') return page.inputLock;
    return !!(doc && doc.defaults && doc.defaults.inputLock === true);
  };

  W.runningProfile = function runningProfile(doc) {
    return (doc.profiles || []).find((p) => p.id === doc.profile && p.enabled !== false) || null;
  };

  // A fresh profile id from a name.
  W.profileId = function profileId(name, taken) {
    const base = String(name || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'profile';
    let id = base;
    for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
    return id;
  };
})(typeof window !== 'undefined' ? window : globalThis);
