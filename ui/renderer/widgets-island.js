// Xenon-Edge widgets (widgets-island). SPDX-License-Identifier: GPL-3.0-or-later
//
// Status pill: one pill, like a phone's island, showing the most important
// thing going on right now. In your order of priority: the PC running hot,
// a low battery (laptop or a wireless mouse/headset), a meeting starting or
// in progress (with Join), what is playing (with progress; tap to pause),
// a muted microphone, and otherwise a calm summary (time and load). The
// other live things sit beside it as bubbles; tap one to bring it forward.
// Changes show as a toast that grows out of the pill and fades: volume,
// mute, the output device, a new track, a device connected or running low.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, state } = K;
  const put = (parent, child) => { parent.append(child); return child; };
  const MIN = 60000;
  const TOAST_MS = 3800;
  const KINDS = ['hot', 'battery', 'meeting', 'media', 'mic', 'calm'];
  const LABEL = { hot: 'PC running hot', battery: 'Low battery', meeting: 'Meetings', media: 'Now playing', mic: 'Muted microphone', calm: 'Time and load' };

  const sys = (extra, d) => (extra && extra.system ? extra.system[d] : undefined);
  const mins = (ms) => {
    const m = Math.max(1, Math.round(ms / MIN));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  };
  const deviceName = (d) => String(d.model || d.kind || 'Device').replace(/^(Logitech|Razer|Corsair|HyperX|SteelSeries)\s+/i, '');

  // ------------------------------------------------------------ activities
  // Each returns null, or { kind, icon, text, sub, frac, tone, tap, short }.
  function activities(ctx, p, now, sample) {
    if (sample) {
      return [
        { kind: 'media', icon: 'fa-solid fa-music', text: 'Midnight City', sub: 'M83', frac: 0.42, playing: true, short: '' },
        { kind: 'meeting', icon: 'fa-solid fa-video', text: 'Stand-up in 6 min', sub: 'Google Meet', short: '6m', tone: 'soon' },
        { kind: 'hot', icon: 'fa-solid fa-temperature-high', text: 'CPU 88°C', sub: 'running hot', short: '88°', tone: 'hot' },
      ];
    }
    const s = ctx.s || {};
    const out = [];
    const hotC = Number(p.hotC) || 85;
    const cpuT = s.cpuTempC >= 0 ? s.cpuTempC : -1;
    const gpuT = s.gpuTempC >= 0 ? s.gpuTempC : -1;
    if (cpuT >= hotC || gpuT >= hotC) {
      const which = gpuT > cpuT ? ['GPU', gpuT] : ['CPU', cpuT];
      out.push({ kind: 'hot', icon: 'fa-solid fa-temperature-high', text: `${which[0]} ${Math.round(which[1])}°C`, sub: 'running hot', short: `${Math.round(which[1])}°`, tone: 'hot' });
    }
    const pw = sys(ctx.extra, 'power');
    if (pw && pw.available !== false) {
      const low = Number(p.lowPct) || 20;
      const b = pw.battery || {};
      if (b.present && b.percent >= 0 && b.percent <= low && b.state !== 'charging') out.push({ kind: 'battery', icon: 'fa-solid fa-battery-quarter', text: `Battery ${Math.round(b.percent)}%`, sub: 'plug in soon', short: `${Math.round(b.percent)}%`, tone: 'hot' });
      for (const d of pw.devices || []) {
        if (d.percent >= 0 && d.percent <= low) out.push({ kind: 'battery', icon: 'fa-solid fa-battery-quarter', text: `${deviceName(d)} ${Math.round(d.percent)}%`, sub: 'charge it soon', short: `${Math.round(d.percent)}%`, tone: 'warn' });
      }
    }
    if (p.meetings) {
      const f = ctx.extra && ctx.extra.feed ? ctx.extra.feed('cal_agenda', { feeds: String(p.feeds || '').trim(), local: true, days: 14 }) : null;
      if (f && f.ok) {
        const ev = (f.events || []).filter((e) => !e.all && !e.free && e.e > now && e.s - now <= 60 * MIN).sort((a, b) => a.s - b.s)[0];
        if (ev) {
          const live = ev.s <= now;
          out.push({ kind: 'meeting', icon: ev.link ? 'fa-solid fa-video' : 'fa-regular fa-calendar', tone: live ? 'live' : ev.s - now <= 5 * MIN ? 'soon' : '',
            text: live ? ev.t : `${ev.t} in ${mins(ev.s - now)}`, sub: live ? `${mins(ev.e - now)} left` : ev.link ? 'tap to join' : (ev.loc || ''),
            short: live ? 'now' : `${Math.max(1, Math.round((ev.s - now) / MIN))}m`, frac: live ? (now - ev.s) / (ev.e - ev.s) : undefined,
            tap: ev.link ? () => ctx.act('launch', { kind: 'url', target: ev.link, browser: '' }) : null });
        }
      }
    }
    const np = s.nowPlaying || {};
    if (np.valid && (np.status === 'Playing' || np.status === 'Paused')) {
      out.push({ kind: 'media', icon: 'fa-solid fa-music', text: np.title || 'Untitled', sub: [np.artist, np.status === 'Paused' ? 'paused' : ''].filter(Boolean).join(' · '),
        frac: np.lengthUs > 0 && np.positionUs >= 0 ? np.positionUs / np.lengthUs : undefined, playing: np.status === 'Playing', short: np.status === 'Playing' ? '' : 'paused',
        tap: () => ctx.act('media', 'playpause') });
    }
    const au = sys(ctx.extra, 'audio');
    if (au && au.input && au.input.muted) out.push({ kind: 'mic', icon: 'fa-solid fa-microphone-slash', text: 'Microphone muted', sub: au.input.name || '', short: 'mic', tone: 'warn' });
    return out;
  }
  function calm(ctx, p, now) {
    const s = ctx.s || {};
    const d = new Date(now);
    const bits = [];
    if (s.cpuLoadPct >= 0) bits.push(`CPU ${Math.round(s.cpuLoadPct)}%`);
    if (s.gpuUtilPct >= 0) bits.push(`GPU ${Math.round(s.gpuUtilPct)}%`);
    if (s.cpuTempC >= 0) bits.push(`${Math.round(s.cpuTempC)}°C`);
    return { kind: 'calm', icon: 'fa-regular fa-clock', text: K.clockText(d.getHours(), d.getMinutes(), p.h24 !== false), sub: bits.join(' · ') || 'all quiet', short: '' };
  }
  function order(p) {
    const want = String(p.order || '').split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter((x) => KINDS.includes(x));
    return [...new Set([...want, ...KINDS])];
  }

  // ------------------------------------------------------------ toasts
  // What changed since the last draw becomes one toast (the newest wins).
  function noticeChanges(st, ctx, now) {
    const s = ctx.s || {};
    const au = sys(ctx.extra, 'audio');
    const pw = sys(ctx.extra, 'power');
    const np = s.nowPlaying || {};
    const snap = {
      vol: au && au.output ? au.output.volume : null, mute: au && au.output ? !!au.output.muted : null,
      out: au && au.output ? au.output.name : null, mic: au && au.input ? !!au.input.muted : null,
      track: np.valid ? `${np.title}|${np.artist}` : null, playing: np.status === 'Playing',
      devs: pw && pw.devices ? pw.devices.map((d) => `${d.kind}|${d.model}`) : null,
      low: pw && pw.devices ? pw.devices.filter((d) => d.percent >= 0 && d.percent <= 20).map((d) => d.model) : null,
    };
    const was = st.snap;
    st.snap = snap;
    if (!was) return;
    const toast = (t) => { st.toast = { ...t, at: now }; };
    if (was.vol !== null && snap.vol !== null && snap.vol !== was.vol && !snap.mute) toast({ icon: snap.vol === 0 ? 'fa-solid fa-volume-off' : 'fa-solid fa-volume-high', text: `Volume ${Math.round(snap.vol)}%`, frac: snap.vol / 100 });
    if (was.mute !== null && snap.mute !== null && snap.mute !== was.mute) toast({ icon: snap.mute ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high', text: snap.mute ? 'Sound muted' : 'Sound on', tone: snap.mute ? 'warn' : '' });
    if (was.out && snap.out && snap.out !== was.out) toast({ icon: 'fa-solid fa-headphones', text: 'Output changed', sub: snap.out });
    if (was.mic !== null && snap.mic !== null && snap.mic !== was.mic) toast({ icon: snap.mic ? 'fa-solid fa-microphone-slash' : 'fa-solid fa-microphone', text: snap.mic ? 'Microphone muted' : 'Microphone on', tone: snap.mic ? 'warn' : 'ok' });
    if (snap.track && snap.track !== was.track && snap.playing) toast({ icon: 'fa-solid fa-music', text: (np.title || 'New track'), sub: np.artist ? `Now playing · ${np.artist}` : 'Now playing' });
    if (was.devs && snap.devs) {
      const added = snap.devs.filter((x) => !was.devs.includes(x));
      if (added.length) toast({ icon: 'fa-solid fa-plug-circle-check', text: 'Connected', sub: added[0].split('|')[1] || added[0].split('|')[0], tone: 'ok' });
    }
    if (was.low && snap.low) {
      const newly = snap.low.filter((x) => !was.low.includes(x));
      if (newly.length) toast({ icon: 'fa-solid fa-battery-quarter', text: 'Battery low', sub: newly[0], tone: 'warn' });
    }
  }

  // ------------------------------------------------------------ drawing
  function eq() {
    const e = h('span', 'is-eq');
    for (let i = 0; i < 4; i++) put(e, h('i'));
    return e;
  }
  function pill(a, big, opts = {}) {
    const el = h('div', `is-pill${a.tone ? ` t-${a.tone}` : ''}${opts.toast ? ' toast' : ''}`);
    const ic = put(el, h('span', 'is-ic'));
    put(ic, h('i', a.icon));
    const body = put(el, h('span', 'is-body'));
    put(body, h('span', 'is-t', a.text));
    if (a.sub && big) put(body, h('span', 'is-s', a.sub));
    if (a.playing) put(el, eq());
    else if (a.frac >= 0 && a.frac <= 1 && !opts.toast) {
      const r = put(el, h('span', 'is-ring'));
      r.style.setProperty('--f', String(a.frac));
    }
    if (opts.toast && a.frac >= 0) {
      const b = put(el, h('span', 'is-bar'));
      put(b, h('i')).style.width = `${(Math.max(0, Math.min(1, a.frac)) * 100).toFixed(1)}%`;
    }
    if (a.frac >= 0 && a.frac <= 1 && a.kind === 'media' && big) {
      const pr = put(el, h('span', 'is-prog'));
      put(pr, h('i')).style.width = `${(a.frac * 100).toFixed(1)}%`;
    }
    return el;
  }

  W.define({
    id: 'status-island', name: 'Status pill', category: 'media', icon: 'fa-solid fa-capsules', system: ['audio', 'power'], live: 1000,
    desc: 'One pill with the most important live thing: PC hot, low battery, next meeting, now playing, muted mic. Changes pop up and fade.',
    size: { min: [3, 1], def: [6, 1], max: [16, 2] },
    props: [
      { key: 'order', label: 'Priority, first wins (hot, battery, meeting, media, mic, calm)', type: 'text', default: 'hot, battery, meeting, media, mic, calm' },
      { key: 'style', label: 'Style', type: 'select', default: 'island', options: [['island', 'Floating island'], ['edge', 'From the top edge'], ['square', 'Squarer'], ['glass', 'Glass']] },
      { key: 'bubbles', label: 'Show other live things as bubbles', type: 'bool', default: true },
      { key: 'toasts', label: 'Pop up changes (volume, mute, track, device)', type: 'bool', default: true },
      { key: 'meetings', label: 'Meetings from your calendars', type: 'bool', default: true },
      { key: 'feeds', label: 'Calendar addresses (ICS or webcal, one per line; this computer\'s calendars are always read)', type: 'textarea', default: '' },
      { key: 'hotC', label: 'Running hot above (°C)', type: 'number', default: 85, min: 50, max: 105 },
      { key: 'lowPct', label: 'Low battery at (%)', type: 'number', default: 20, min: 5, max: 50 },
      { key: 'h24', label: '24-hour clock', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const p = ctx.props;
      const { tile, preview } = ctx;
      const now = Date.now();
      c.classList.add('w-status-island', `is-${['island', 'edge', 'square', 'glass'].includes(p.style) ? p.style : 'island'}`);
      const st = state(`island:${tile.id}`, { snap: null, toast: null, pin: null, pinAt: 0 });
      if (!preview && p.toasts) noticeChanges(st, ctx, now);
      const live = activities(ctx, p, now, preview);
      const rank = order(p);
      live.sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
      // A bubble tapped stays in front for 30 s.
      if (st.pin && now - st.pinAt < 30000) {
        const i = live.findIndex((a) => a.kind === st.pin);
        if (i > 0) live.unshift(live.splice(i, 1)[0]);
      }
      const main = live[0] || calm(ctx, p, now);
      const rest = live.slice(1);
      const H = tile.px ? tile.px.height : tile.h * 54;
      const Wd = tile.px ? tile.px.width : tile.w * 77;
      const room = p.bubbles ? Math.min(rest.length, 3, Math.max(0, Math.floor((Wd - 380) / 110))) : 0;
      const limit = (Wd - room * 110 - 32) / 5.2;
      const big = H > 90 && limit > 65;
      c.style.setProperty('--is-h', `${Math.round(Math.min(H * (big ? 0.74 : 0.82), Math.max(30, limit), 150))}px`);
      const stage = put(c, h('div', 'is-stage'));
      stage.style.setProperty('--is-t', `${(now % 60000) / 1000}s`);
      const toast = st.toast && now - st.toast.at < TOAST_MS ? st.toast : null;
      const shown = toast || main;
      const el = put(stage, pill(shown, big, { toast: !!toast }));
      // Animations continue across redraws: each starts at the time already played.
      if (toast) el.style.setProperty('--is-age', `${now - toast.at}ms`);
      if (!toast && main.tap && !preview) {
        el.classList.add('tappable');
        el.addEventListener('click', (e) => { if (e.stopPropagation) e.stopPropagation(); main.tap(); });
      }
      if (p.bubbles && rest.length && Wd > 360) {
        for (const a of rest.slice(0, Math.min(3, room))) {
          const b = put(stage, h('div', `is-bubble${a.tone ? ` t-${a.tone}` : ''}`));
          put(b, h('i', a.icon));
          if (a.short) put(b, h('span', null, a.short));
          b.title = a.text;
          if (!preview) b.addEventListener('click', (e) => { if (e.stopPropagation) e.stopPropagation(); st.pin = a.kind; st.pinAt = Date.now(); if (ctx.rerender) ctx.rerender(); });
        }
      }
      if (preview) put(c, h('span', 'is-sample', 'SAMPLE'));
    },
  });
  W.islandKinds = LABEL;
})(typeof window !== 'undefined' ? window : globalThis);
