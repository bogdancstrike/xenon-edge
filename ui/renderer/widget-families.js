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
  // Which widgets are in one is for the widgets to say: family in W.define.
  const LABELS = {
    clocks: 'Clocks',
    readings: 'Readings',
    'many-readings': 'Many readings',
    cpu: 'Processor',
    gpu: 'Graphics',
    network: 'Network',
    disks: 'Disks',
    timers: 'Timers',
    calendar: 'Calendar',
    day: 'The day',
    'now-playing': 'Now playing',
    weather: 'Weather',
    notes: 'Notes and lists',
    'quick-settings': 'Quick settings',
    audio: 'Sound',
    power: 'Power and session',
    scenes: 'Living scenes',
    markets: 'Markets',
  };

  // Members by their place, the ones that give none last, as defined.
  function families() {
    const all = new Map(Object.entries(LABELS).map(([id, label]) => [id, { id, label, members: [] }]));
    for (const plugin of W.order) {
      const { family } = W.registry[plugin];
      if (!family) continue;
      const [id, at = Infinity, styles = [null]] = typeof family === 'string' ? [family] : family;
      if (all.has(id)) for (const props of styles) all.get(id).members.push({ plugin, props, at });
    }
    for (const f of all.values()) f.members.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
    return [...all.values()];
  }
  Object.defineProperty(W, 'FAMILIES', { get: families });

  // Settings that mean the same thing under another name.
  const ALIASES = [['metric', 'a']];

  const same = (member, tile) => member.plugin === tile.plugin
    && (!member.props || Object.entries(member.props).every(([k, v]) => String((tile.props || {})[k] ?? '') === String(v)));

  // The family of a tile and the member it is now.
  W.familyOf = function familyOf(tile) {
    if (!tile) return null;
    for (const f of W.FAMILIES) {
      const { members } = f;
      const i = members.findIndex((x) => same(x, tile));
      const loose = i < 0 ? members.findIndex((x) => x.plugin === tile.plugin) : i;
      if (loose >= 0 && members.length > 1) return { ...f, current: loose };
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
