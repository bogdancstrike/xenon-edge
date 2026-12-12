// Xenon-Edge editor: widget families for the Style strip (iCUE parity, AC-7.5).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A family is a set of widgets that show the same thing in different ways
// (clocks, readings, now playing…). A member is a widget, or a widget with
// some settings fixed (one clock face). Swapping keeps the tile's place and
// size, its personalization (settings starting with "_") and every setting
// both widgets share, with a few renamed ones mapped (a gauge's reading is a
// pair's first reading).
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const m = (plugin, props) => ({ plugin, props: props || null });
  const face = (f) => m('clock-face', { face: f });

  W.FAMILIES = [
    { id: 'clocks', label: 'Clocks', members: [m('clock'), m('analog-clock'), m('flip-clock'), m('word-clock'), m('binary-clock'),
      face('neon'), face('minimal'), face('bold'), face('outline'), face('lcd'), face('nixie'), face('dots'), face('terminal'),
      face('split'), face('stacked'), face('rings'), face('progress'), face('analog-min'), face('analog-classic'), face('analog-sport')] },
    { id: 'readings', label: 'Readings', members: [m('gauge'), m('graph'), m('stat'), m('sensor-chart'), m('sensor-pair'), m('speedometer'), m('thermometer')] },
    { id: 'many-readings', label: 'Many readings', members: [m('sensor-list'), m('metric-bars'), m('multi-stat'), m('sparklines'), m('temps')] },
    { id: 'cpu', label: 'Processor', members: [m('cpu'), m('cpu-cores'), m('cpu-temp'), m('load')] },
    { id: 'gpu', label: 'Graphics', members: [m('gpu'), m('gpu-detail'), m('gpu-temp'), m('vram')] },
    { id: 'network', label: 'Network', members: [m('network'), m('network-info'), m('net-graph'), m('data-usage')] },
    { id: 'disks', label: 'Disks', members: [m('storage'), m('disk-io'), m('disk-graph')] },
    { id: 'timers', label: 'Timers', members: [m('countdown'), m('timer'), m('stopwatch'), m('pomodoro'), m('interval-timer')] },
    { id: 'calendar', label: 'Calendar', members: [m('calendar'), m('cal-next'), m('cal-agenda'), m('cal-day'), m('cal-week'), m('cal-free'), m('day-timeline')] },
    { id: 'day', label: 'The day', members: [m('date'), m('day-progress'), m('sun-times'), m('moon-phase'), m('week-number')] },
    { id: 'now-playing', label: 'Now playing', members: [m('now-playing'), m('track-card'), m('media-mini'), m('album-poster'), m('track-progress'), m('track-waveform'), m('synced-lyrics'), m('visualizer'), m('audio-visualizer')] },
    { id: 'weather', label: 'Weather', members: [m('weather'), m('week-weather'), m('hourly-forecast'), m('rain-radar'), m('air-quality')] },
    { id: 'notes', label: 'Notes and lists', members: [m('note'), m('todo'), m('kanban'), m('sticker')] },
    { id: 'quick-settings', label: 'Quick settings', members: [m('control-center'), m('wifi'), m('bluetooth'), m('dnd'), m('night-light'), m('dark-style'), m('vpn')] },
    { id: 'audio', label: 'Sound', members: [m('volume'), m('volume-mixer'), m('audio-devices'), m('sound-output'), m('microphone')] },
    { id: 'power', label: 'Power and session', members: [m('power-dashboard'), m('power-profile'), m('battery'), m('session-control'), m('screen-lock')] },
    { id: 'scenes', label: 'Living scenes', members: [m('scene-rain'), m('scene-aquarium'), m('scene-lava')] },
    { id: 'markets', label: 'Markets', members: [m('fin-quote'), m('fin-watchlist'), m('fin-movers'), m('fin-world-markets'), m('fin-crypto-movers'), m('crypto')] },
  ];

  // Settings that mean the same thing under another name.
  const ALIASES = [['metric', 'a']];

  const same = (member, tile) => member.plugin === tile.plugin
    && (!member.props || Object.entries(member.props).every(([k, v]) => String((tile.props || {})[k] ?? '') === String(v)));

  // The family of a tile and the member it is now; members whose widget is
  // not loaded are left out.
  W.familyOf = function familyOf(tile) {
    if (!tile) return null;
    for (const f of W.FAMILIES) {
      const members = f.members.filter((x) => W.registry[x.plugin]);
      const i = members.findIndex((x) => same(x, tile));
      const loose = i < 0 ? members.findIndex((x) => x.plugin === tile.plugin) : i;
      if (loose >= 0 && members.length > 1) return { ...f, members, current: loose };
    }
    return null;
  };

  // The props a tile keeps when it becomes `member`: personalization, the
  // settings both widgets define (when the value is valid there), aliases,
  // then the member's own fixed settings.
  W.swapProps = function swapProps(tile, member) {
    const to = W.registry[member.plugin];
    const old = tile.props || {};
    const out = {};
    for (const [k, v] of Object.entries(old)) if (k.startsWith('_')) out[k] = v;
    if (to) {
      const valid = (p, v) => p.type !== 'select' || p.options.some(([o]) => String(o) === String(v));
      for (const p of to.props || []) {
        let src = p.key in old ? p.key : null;
        if (!src) for (const pair of ALIASES) { const j = pair.indexOf(p.key); if (j >= 0 && pair[1 - j] in old) src = pair[1 - j]; }
        if (src && valid(p, old[src])) out[p.key] = old[src];
      }
    }
    return { ...out, ...(member.props || {}) };
  };

  // A display name for a member: the face's label for a clock face.
  W.memberName = function memberName(member) {
    const d = W.registry[member.plugin];
    if (!d) return member.plugin;
    if (member.props) {
      for (const [k, v] of Object.entries(member.props)) {
        const p = (d.props || []).find((x) => x.key === k && x.type === 'select');
        const o = p && p.options.find(([ov]) => String(ov) === String(v));
        if (o) return o[1];
      }
    }
    return d.name;
  };
})(typeof window !== 'undefined' ? window : globalThis);
