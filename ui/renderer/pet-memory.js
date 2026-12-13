// Xenon-Edge Pet: what the pet remembers. A small record of what you do with
// it and when (taps, holds, petting, carrying, throwing, treats, the ball),
// the hours you usually show up, the moves it played last, and for a duo how
// well the two get on. It is used to greet you, to guess what you came for,
// to rest when you are usually away and not to repeat itself.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Everything here is counted from what happened on this PC and stays in the
// pet's own state file. Nothing is guessed about you beyond those counts, and
// nothing is sent anywhere.
(function (root) {
  'use strict';
  const P = root.EdgePet = root.EdgePet || {};
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const HOUR = 3600000, DAY = 24 * HOUR;

  // What you can do with a pet. `liked` ones count toward its favourite.
  P.TOUCH_KINDS = ['tap', 'double', 'hold', 'headpat', 'tickle', 'carry', 'fling', 'treat', 'ball'];
  const LIKED = new Set(['hold', 'headpat', 'tickle', 'carry', 'treat', 'ball']);
  const VISIT_GAP = 20 * 60000;   // a touch after this long counts as "you came by"
  const RECENT = 8;
  const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const hours24 = (v) => Array.from({ length: 24 }, (_, i) => clamp(Math.round(Number(v && v[i]) || 0), 0, 9999));

  P.BOND_START = 55;
  // In words, for the Pet page.
  P.bondName = (v) => (v >= 80 ? 'Inseparable' : v >= 60 ? 'Very close' : v >= 35 ? 'Getting along' : 'Keeping their distance');

  P.createMemory = function createMemory(saved, clock) {
    const now = clock || (() => Date.now());
    const s = saved && typeof saved === 'object' ? saved : {};
    const m = {
      v: 1,
      hours: hours24(s.hours),      // visits by hour of the day
      firsts: hours24(s.firsts),    // the first visit of each day, by hour
      kinds: {},                    // how often each kind of touch happened
      visits: clamp(Math.round(Number(s.visits) || 0), 0, 1e7),
      days: clamp(Math.round(Number(s.days) || 0), 0, 1e6),
      day: typeof s.day === 'string' ? s.day.slice(0, 12) : '',
      last: Number(s.last) > 0 ? Number(s.last) : 0,
      recent: (Array.isArray(s.recent) ? s.recent : []).filter((x) => typeof x === 'string').slice(-RECENT).map((x) => x.slice(0, 24)),
      bond: {}, tiff: {},
    };
    for (const k of P.TOUCH_KINDS) m.kinds[k] = clamp(Math.round(Number(s.kinds && s.kinds[k]) || 0), 0, 1e7);
    for (const [k, v] of Object.entries(s.bond && typeof s.bond === 'object' ? s.bond : {}).slice(0, 40)) if (/^[a-z0-9-]{1,32}$/.test(k) && Number.isFinite(Number(v))) m.bond[k] = clamp(Number(v), 0, 100);
    for (const [k, v] of Object.entries(s.tiff && typeof s.tiff === 'object' ? s.tiff : {}).slice(0, 40)) if (/^[a-z0-9-]{1,32}$/.test(k) && Number(v) > 0) m.tiff[k] = Number(v);

    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const top = (a) => { let best = -1, at = -1; a.forEach((v, i) => { if (v > best) { best = v; at = i; } }); return best > 0 ? at : -1; };

    const api = {
      // Something you did. Returns what it meant: how long you had been away,
      // whether this is a new visit and a new day, and the greeting it earns.
      note(kind) {
        const t = now(), gap = m.last ? t - m.last : Infinity;
        const out = { kind, gap, visit: false, newDay: false, greeting: null };
        if (gap > VISIT_GAP) {
          out.visit = true;
          const key = dayKey(t), h = new Date(t).getHours();
          out.newDay = key !== m.day;
          // The greeting is worked out before this visit is counted, so
          // "earlier than usual" compares with the days before today.
          out.greeting = api.greeting(t, gap, out.newDay);
          m.hours[h]++; m.visits++;
          if (out.newDay) { m.day = key; m.days++; m.firsts[h]++; }
          if (m.hours[h] > 5000) { m.hours = m.hours.map((v) => Math.round(v / 2)); m.firsts = m.firsts.map((v) => Math.round(v / 2)); }
        }
        if (kind in m.kinds) m.kinds[kind]++;
        m.last = t;
        return out;
      },
      // The touch it has had most, once there is enough to tell (null before).
      favourite() {
        const liked = Object.entries(m.kinds).filter(([k]) => LIKED.has(k));
        const total = liked.reduce((n, [, v]) => n + v, 0);
        if (total < 12) return null;
        liked.sort((a, b) => b[1] - a[1]);
        return liked[0][1] / total >= 0.34 ? liked[0][0] : null;
      },
      // Thrown more than anything gentle: it braces when picked up.
      roughHandled() { return m.kinds.fling >= 6 && m.kinds.fling > m.kinds.carry * 0.6 + m.kinds.headpat + m.kinds.hold; },
      // 0..1: how usual it is for you to be here at this hour (null: too early to say).
      expected(hour) {
        if (m.visits < 8 || m.days < 3) return null;
        const max = Math.max(...m.hours);
        return max ? m.hours[hour] / max : null;
      },
      // The hour you usually first show up (-1: not known yet).
      usualStart() { return sum(m.firsts) >= 4 ? top(m.firsts) : -1; },
      // What to say when you come back. Only what the record supports.
      greeting(t = now(), gap = Infinity, newDay = false) {
        if (!m.visits) return { key: 'first', lines: ['Hi. I am new here.', 'Hello. Nice panel.'] };
        const h = new Date(t).getHours(), usual = api.usualStart();
        if (gap >= 3 * DAY) { const n = Math.floor(gap / DAY); return { key: 'long', lines: [`${n} days. I counted.`, `There you are. It has been ${n} days.`] }; }
        if (newDay && usual >= 0) {
          if (h === usual) return { key: 'ontime', lines: ['Right on time.', 'There you are. Same time as usual.'] };
          if (h <= usual - 2) return { key: 'early', lines: ['You are early today.', 'Up before your usual hour.'] };
          if (h >= usual + 3) return { key: 'late', lines: ['There you are. Later than usual.', 'I was starting to wonder.'] };
        }
        if (newDay) return { key: 'day', lines: ['Hello again.', 'A new day. Hi.'] };
        if (gap >= 2 * HOUR) return { key: 'back', lines: ['Back again.', 'Oh, you are back.'] };
        return null;
      },
      // Moves it played last: a new pick leans away from them.
      played(name) { if (!name) return; m.recent = m.recent.filter((x) => x !== name); m.recent.push(String(name).slice(0, 24)); if (m.recent.length > RECENT) m.recent.shift(); },
      recent: () => m.recent.slice(),
      // A weight, cut down if `name` was played lately (the last one hardest).
      damp(name, w) {
        const i = m.recent.lastIndexOf(name);
        if (i < 0) return w;
        const age = m.recent.length - 1 - i;
        return w * (age === 0 ? 0.08 : age === 1 ? 0.3 : age < 4 ? 0.55 : 0.8);
      },
      // A duo's relationship, 0..100, and a tiff they have not made up yet.
      bond: (id) => (id in m.bond ? m.bond[id] : P.BOND_START),
      addBond(id, d) { m.bond[id] = clamp(api.bond(id) + d, 0, 100); return m.bond[id]; },
      tiff: (id) => !!m.tiff[id] && now() - m.tiff[id] < 45 * 60000,
      setTiff(id, on) { if (on) m.tiff[id] = now(); else delete m.tiff[id]; },
      lastSeen: () => m.last,
      counts: () => ({ ...m.kinds }),
      dump: () => ({ v: 1, hours: m.hours.slice(), firsts: m.firsts.slice(), kinds: { ...m.kinds }, visits: m.visits, days: m.days, day: m.day, last: m.last, recent: m.recent.slice(), bond: { ...m.bond }, tiff: { ...m.tiff } }),
    };
    return api;
  };

  // One of [name, weight] pairs, by weight. `r` is a number in 0..1.
  P.pickWeighted = function pickWeighted(pairs, r) {
    const list = pairs.filter(([, w]) => w > 0);
    if (!list.length) return null;
    let x = (r == null ? Math.random() : r) * list.reduce((n, [, w]) => n + w, 0);
    for (const [k, w] of list) { x -= w; if (x <= 0) return k; }
    return list[list.length - 1][0];
  };

  // Which scenes a duo may play right now, and how likely each is. Some need
  // a reason: stargazing needs night, sharing headphones needs music, the
  // comforting needs heat, making up needs a tiff (and then comes first).
  // ctx: { hour, playing, hot, bond, tiff, memory }.
  P.NIGHT = (hour) => hour >= 21 || hour < 5;
  P.sceneWeights = function sceneWeights(combo, ctx = {}) {
    const bond = ctx.bond == null ? P.BOND_START : ctx.bond;
    const warm = clamp((bond - 20) / 60, 0, 1.3);            // 0 when distant, 1 when close
    const out = {};
    for (const [k, base] of Object.entries(combo.scenes || {})) {
      if (!(base > 0)) continue;
      let w = base;
      if (k === 'stargaze') w = P.NIGHT(ctx.hour) ? base * 3 : 0;
      else if (k === 'headphones') w = ctx.playing ? base * 3 : 0;
      else if (k === 'comfort') w = ctx.hot ? base * 4 : 0;
      else if (k === 'makeup') w = ctx.tiff ? 40 : 0;
      else if (k === 'quarrel') w = ctx.tiff ? 0 : base * (bond > 85 ? 0.5 : 1);
      else if (['slowdance', 'gift', 'selfie', 'highfive', 'hideseek'].includes(k)) w = base * (0.3 + warm);
      // Cross with each other: nothing playful until they have made up.
      if (ctx.tiff && !['makeup', 'talk', 'rest', 'comfort'].includes(k)) w *= 0.1;
      if (ctx.memory) w = ctx.memory.damp(`scene:${k}`, w);
      out[k] = w;
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
