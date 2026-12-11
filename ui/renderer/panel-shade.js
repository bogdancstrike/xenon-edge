// Xenon-Edge: the quick settings shade on the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pulled down from the top edge with one finger (stage-touch calls pull()
// while the finger moves and release() when it lifts), or opened with the
// optional gear in the top-right corner. It holds what is worth reaching
// without leaving the dashboard: the running profile's pages, volume and the
// output device, brightness, the main desktop switches (Wi-Fi, Bluetooth, Do
// Not Disturb, Night Light, microphone, power profile), and back to desktop
// / lock. Everything goes through the agent's desktop API, so it works the
// same as the Desktop control widgets. Swipe it up, tap outside it, or press
// Escape to close it.
'use strict';

(function () {
  const W = window.EdgeWidgets;
  const call = (m, p) => window.edgeline.call(m, p || {});
  const reduce = () => document.body.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

  let root = null, sheet = null, body = null, gear = null;
  let open = false, height = 0, timer = 0, busy = new Set();
  let st = {};   // { audio, network, bluetooth, desktop, power }

  const h = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };
  const ic = (cls) => { const i = document.createElement('i'); i.className = cls; return i; };
  const tr = (s) => (window.I18N && I18N.t ? I18N.t(s) : s);

  function build() {
    root = h('div', 'shade');
    root.setAttribute('aria-hidden', 'true');
    const scrim = h('div', 'shade-scrim');
    scrim.addEventListener('click', () => close());
    sheet = h('div', 'shade-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', tr('Quick settings'));
    body = h('div', 'shade-body');
    const grip = h('div', 'shade-grip');
    grip.addEventListener('click', () => close());
    sheet.append(body, grip);
    root.append(scrim, sheet);
    document.body.append(root);

    gear = h('button', 'shade-gear', ic('fa-solid fa-sliders'));
    gear.setAttribute('aria-label', tr('Quick settings'));
    gear.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    document.body.append(gear);
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) close(); });
  }

  // ----------------------------------------------------------------- data

  async function refresh() {
    const want = ['audio', 'network', 'bluetooth', 'desktop', 'power'];
    const got = await Promise.all(want.map((d) => call(`${d}.getStatus`).catch(() => null)));
    want.forEach((d, i) => { if (got[i]) st[d] = got[i]; });
    if (tab !== 'controls') await refreshTab();
    if (open) draw();
  }
  // A switch flips at once (with a spinner) and the real state follows.
  async function run(key, method, params, optimistic) {
    if (busy.has(key)) return;
    busy.add(key);
    if (optimistic) optimistic();
    draw();
    try { await call(method, params); } catch (err) { flash(String((err && err.message) || err)); }
    busy.delete(key);
    await refresh();
  }
  let note = '', noteTimer = 0;
  function flash(msg) {
    note = msg; clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note = ''; if (open) draw(); }, 4000);
  }

  // ----------------------------------------------------------------- draw

  function tileBtn(key, on, iconCls, label, sub, onTap, avail = true) {
    const b = h('button', `sh-tile${on ? ' on' : ''}${avail ? '' : ' na'}${busy.has(key) ? ' busy' : ''}`,
      h('span', 'sh-ic', ic(iconCls)), h('span', 'sh-tl', h('b', '', tr(label)), sub ? h('small', '', sub) : null));
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (avail) b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
    else b.disabled = true;
    return b;
  }

  function sliderRow(iconCls, label, frac, onSet, onIcon, valueText) {
    const s = W.kit.slider(frac, onSet, { cls: 'sh-slider' });
    const btn = h('button', 'sh-sic', ic(iconCls));
    btn.setAttribute('aria-label', tr(label));
    if (onIcon) btn.addEventListener('click', (e) => { e.stopPropagation(); onIcon(); });
    return h('div', 'sh-srow', btn, s, h('span', 'sh-val', valueText));
  }

  // ----------------------------------------------------------------- tabs

  const TABS = [
    ['controls', 'fa-solid fa-toggle-on', 'Controls'],
    ['media', 'fa-solid fa-music', 'Media'],
    ['pages', 'fa-solid fa-table-cells-large', 'Dashboards'],
    ['xenon', 'fa-solid fa-display', 'Xenon-Edge'],
  ];
  let tab = 'controls';
  let players = [], playerSel = '', quick = null, fence = null, autoB = null;

  async function refreshTab() {
    if (tab === 'media') {
      const r = await call('media.players').catch(() => null);
      players = (r && r.players) || [];
    } else if (tab === 'xenon') {
      const [q, f, ab] = await Promise.all([
        window.edgeline.panelQuick ? window.edgeline.panelQuick('state').catch(() => null) : null,
        call('pointer.fence').catch(() => null),
        call('autoBrightness.get').catch(() => null)]);
      quick = q; fence = f; autoB = ab;
    }
    if (open) draw();
  }
  function setTabTo(id) {
    if (tab === id) return;
    tab = id;
    draw();
    refreshTab();
  }

  const btn = (cls, kids, onTap, label) => {
    const b = h('button', cls, ...[].concat(kids));
    if (label) b.setAttribute('aria-label', tr(label));
    b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
    return b;
  };
  const doc = () => (typeof pagesDoc !== 'undefined' ? pagesDoc : null);
  const lvl = (code) => { const d = typeof ddc !== 'undefined' && ddc && ddc.values && ddc.values[code]; return d && d.max > 0 ? d : null; };

  function volumeRow(a) {
    const out = a.output || {};
    return sliderRow(out.muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high', 'Volume',
      out.volume >= 0 ? Math.min(1, out.volume / 100) : -1,
      (f) => call('audio.setVolume', { target: 'output', percent: Math.round(f * 100) }).catch(() => {}),
      () => run('mute', 'audio.setMute', { target: 'output', muted: !out.muted }, () => { out.muted = !out.muted; }),
      out.muted ? tr('muted') : `${Math.round(out.volume || 0)}%`);
  }
  function ddcRow(code, iconCls, label) {
    const d = lvl(code);
    if (!d) return null;
    return sliderRow(iconCls, label, d.value / d.max,
      (f, final) => { const v = Math.round(f * d.max); if (final) d.value = v; call('ddc.set', { code: parseInt(code, 16), value: v }).catch(() => {}); },
      null, `${Math.round((d.value / d.max) * 100)}%`);
  }

  // ---- Controls: the desktop switches, volume, brightness, sound output.
  function controlsTab() {
    const a = st.audio || {}, n = st.network || {}, bt = st.bluetooth || {}, d = st.desktop || {}, pw = st.power || {};
    const mic = a.input || {};
    const wifiSub = !n.available ? tr('unavailable') : !n.wifiEnabled ? tr('Off')
      : ((n.wifi || []).find((x) => x.active) ? tr('Connected') : tr('On'));
    const btSub = !bt.available ? tr('unavailable') : bt.powered ? `${(bt.devices || []).filter((x) => x.connected).length} ${tr('connected')}` : tr('Off');
    const nl = d.nightLight || {};
    const prof = (pw.profile && pw.profile.available) ? pw.profile : null;
    const PROF = { 'power-saver': ['fa-solid fa-leaf', 'Power saver'], balanced: ['fa-solid fa-scale-balanced', 'Balanced'], performance: ['fa-solid fa-gauge-high', 'Performance'] };
    const nextProf = prof ? prof.profiles[(prof.profiles.indexOf(prof.active) + 1) % prof.profiles.length] : '';
    const tiles = h('div', 'sh-tiles',
      tileBtn('wifi', !!n.wifiEnabled, 'fa-solid fa-wifi', 'Wi-Fi', wifiSub,
        () => run('wifi', 'network.setWifiEnabled', { enabled: !n.wifiEnabled }, () => { n.wifiEnabled = !n.wifiEnabled; }), !!n.available && n.wifiHardware !== false),
      tileBtn('bt', !!bt.powered, 'fa-brands fa-bluetooth-b', 'Bluetooth', btSub,
        () => run('bt', 'bluetooth.setPowered', { powered: !bt.powered }, () => { bt.powered = !bt.powered; }), !!bt.available),
      tileBtn('dnd', !!d.dnd, d.dnd ? 'fa-solid fa-bell-slash' : 'fa-regular fa-bell', 'Do Not Disturb', d.dnd ? tr('On') : tr('Off'),
        () => run('dnd', 'desktop.setDnd', { on: !d.dnd }, () => { d.dnd = !d.dnd; }), !!d.available),
      tileBtn('night', !!nl.enabled, 'fa-solid fa-moon', 'Night Light', nl.enabled ? (nl.active ? tr('Active') : tr('Scheduled')) : tr('Off'),
        () => run('night', 'desktop.setNightLight', { enabled: !nl.enabled }, () => { nl.enabled = !nl.enabled; }), !!d.available && d.nightLight != null),
      tileBtn('mic', !mic.muted, mic.muted ? 'fa-solid fa-microphone-slash' : 'fa-solid fa-microphone', 'Microphone', mic.muted ? tr('Muted') : tr('On'),
        () => run('mic', 'audio.setMute', { target: 'input', muted: !mic.muted }, () => { mic.muted = !mic.muted; }), !!a.available && !!a.input),
      tileBtn('prof', !!prof && prof.active === 'performance', prof ? (PROF[prof.active] || PROF.balanced)[0] : 'fa-solid fa-bolt', 'Power mode',
        prof ? tr((PROF[prof.active] || ['', prof.active])[1]) : tr('unavailable'),
        () => run('prof', 'power.setProfile', { profile: nextProf }, () => { prof.active = nextProf; }), !!prof));
    const foot = h('div', 'sh-foot',
      btn('sh-act', [ic('fa-solid fa-desktop'), h('span', '', tr('Back to desktop'))], () => { close(); call('mode.toggle', { mode: 'desktop' }).catch(() => {}); }),
      btn('sh-act', [ic('fa-solid fa-lock'), h('span', '', tr('Lock'))], () => { close(); call('session.lock').catch((err) => flash(String(err.message || err))); }));
    const sliders = h('section', 'sh-sec', a.available && a.output ? volumeRow(a) : null, ddcRow('10', 'fa-solid fa-sun', 'Brightness'));
    let devs = null;
    if (a.available && (a.sinks || []).length > 1) {
      devs = h('div', 'sh-devs');
      for (const sk of a.sinks) {
        devs.append(btn(`sh-dev${sk.default ? ' on' : ''}`, [ic(sk.default ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle'), h('span', '', sk.name)],
          () => { if (!sk.default) run('dev', 'audio.setDefault', { id: sk.id }, () => { for (const x of a.sinks) x.default = x === sk; }); }));
      }
    }
    return h('div', 'sh-cols',
      h('div', 'sh-col', tiles, foot),
      h('div', 'sh-col', sliders, devs ? h('section', 'sh-sec', h('div', 'sh-h', tr('Sound output')), devs) : null));
  }

  // ---- Media: what is playing, on which player, and its controls.
  function mediaTab() {
    const a = st.audio || {};
    const live = players.filter((p) => p.valid || p.title);
    const cur = live.find((p) => p.service === playerSel) || live.find((p) => p.status === 'Playing') || live[0] || null;
    if (cur) playerSel = cur.service;
    const ctl = (action, extra) => call('media.control', { action, player: cur ? cur.service : '', ...(extra || {}) }).then(() => setTimeout(refreshTab, 250)).catch((e) => flash(String(e.message || e)));
    let card;
    if (!cur) {
      card = h('div', 'sh-np none', ic('fa-solid fa-music'), h('div', '', h('b', '', tr('Nothing playing')), h('small', '', tr('Start a player and it appears here.'))));
    } else {
      const art = h('div', 'sh-art');
      if (/^(https?:|data:)/.test(cur.art || '')) { const im = new Image(); im.src = cur.art; im.alt = ''; art.append(im); } else art.append(ic('fa-solid fa-music'));
      const pos = cur.lengthUs > 0 && cur.positionUs >= 0 ? cur.positionUs / cur.lengthUs : -1;
      const mmss = (us) => { const t = Math.max(0, Math.round(us / 1e6)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
      const playing = cur.status === 'Playing';
      card = h('div', 'sh-np', art,
        h('div', 'sh-npb',
          h('div', 'sh-npt', cur.title || tr('Untitled')),
          h('div', 'sh-npa', [cur.artist, cur.album].filter(Boolean).join(' — ') || cur.player),
          pos >= 0 ? h('div', 'sh-prog', cur.canSeek
            ? W.kit.slider(pos, (f, final) => { if (final) ctl('seek', { value: f * cur.lengthUs / 1e6 }); }, { cls: 'sh-slider' })
            : h('div', 'sh-bar', (() => { const i = h('i'); i.style.width = `${pos * 100}%`; return i; })()),
          h('span', 'sh-time', `${mmss(cur.positionUs)} / ${mmss(cur.lengthUs)}`)) : null,
          h('div', 'sh-mctl',
            cur.shuffle >= 0 ? btn(`sh-mb sm${cur.shuffle ? ' on' : ''}`, ic('fa-solid fa-shuffle'), () => ctl('shuffle', { value: cur.shuffle ? 0 : 1 }), 'Shuffle') : null,
            btn('sh-mb', ic('fa-solid fa-backward-step'), () => ctl('previous'), 'Previous'),
            btn('sh-mb big', ic(playing ? 'fa-solid fa-pause' : 'fa-solid fa-play'), () => { cur.status = playing ? 'Paused' : 'Playing'; draw(); ctl('playpause'); }, playing ? 'Pause' : 'Play'),
            btn('sh-mb', ic('fa-solid fa-forward-step'), () => ctl('next'), 'Next'),
            cur.loop ? btn(`sh-mb sm${cur.loop !== 'None' ? ' on' : ''}`, ic('fa-solid fa-repeat'), () => ctl('loop', { text: cur.loop === 'None' ? 'Playlist' : 'None' }), 'Repeat') : null)));
    }
    const chips = live.length > 1 ? h('div', 'sh-pages', ...live.map((p) => btn(`sh-page${cur && p.service === cur.service ? ' on' : ''}`,
      [ic(p.status === 'Playing' ? 'fa-solid fa-volume-high' : 'fa-solid fa-circle-pause'), h('span', '', p.player)], () => { playerSel = p.service; draw(); }))) : null;
    const right = h('div', 'sh-col',
      h('section', 'sh-sec', h('div', 'sh-h', tr('Volume')),
        a.available && a.output ? volumeRow(a) : null,
        cur && cur.volume >= 0 ? sliderRow('fa-solid fa-sliders', 'Player volume', Math.min(1, cur.volume),
          (f) => call('media.control', { action: 'volume', player: cur.service, value: f }).catch(() => {}), null, `${Math.round(cur.volume * 100)}%`) : null),
      chips ? h('section', 'sh-sec', h('div', 'sh-h', tr('Players')), chips) : null);
    return h('div', 'sh-cols', h('div', 'sh-col', card), right);
  }

  // ---- Dashboards: the running profile's pages, and the other profiles.
  function pagesTab() {
    const dd = doc();
    if (!dd) return h('div', 'sh-np none', h('b', '', tr('No pages yet')));
    const running = W.runningPages(dd).map((id) => (typeof id === 'string' ? dd.pages.find((x) => x.id === id) : id)).filter(Boolean);
    const grid = h('div', 'sh-pgrid', ...running.map((p) => btn(`sh-pcard${p.id === dd.active ? ' on' : ''}`,
      [h('b', '', p.name || p.id), h('small', '', `${(p.tiles || []).length} ${tr('widgets')}`)],
      () => { if (p.id !== dd.active) { dd.active = p.id; draw(); call('pages.activate', { id: p.id }).catch(() => {}); } })));
    const profs = (dd.profiles || []).filter((p) => p.enabled !== false);
    const prow = profs.length > 1 ? h('div', 'sh-pages', ...profs.map((p) => btn(`sh-page${p.id === dd.profile ? ' on' : ''}`,
      [ic(p.icon || 'fa-solid fa-layer-group'), h('span', '', p.name)], () => runProfile(p.id)))) : null;
    const nav = h('div', 'sh-foot',
      btn('sh-act', [ic('fa-solid fa-backward-step'), h('span', '', tr('Previous'))], () => call('pages.activate', { step: -1 }).catch(() => {})),
      btn('sh-act', [ic('fa-solid fa-forward-step'), h('span', '', tr('Next'))], () => call('pages.activate', { step: 1 }).catch(() => {})),
      btn('sh-act', [ic('fa-solid fa-pen-to-square'), h('span', '', tr('Edit pages'))], () => { close(); if (window.edgeline.panelQuick) window.edgeline.panelQuick('open-app', 'dashboard'); }));
    return h('div', 'sh-stack',
      h('section', 'sh-sec', h('div', 'sh-h', `${tr('Pages')} · ${((dd.profiles || []).find((p) => p.id === dd.profile) || {}).name || ''}`), grid),
      prow ? h('section', 'sh-sec', h('div', 'sh-h', tr('Profiles')), prow) : null,
      nav);
  }
  async function runProfile(id) {
    for (let i = 0; i < 2; i++) {
      try {
        const d = await call('pages.get');
        const pr = (d.profiles || []).find((p) => p.id === id);
        if (!pr) return;
        d.profile = id;
        if (pr.pages.length && !pr.pages.includes(d.active)) d.active = pr.pages[0];
        const rev = d.rev; delete d.rev;
        await call('pages.set', { doc: d, baseRev: rev });
        if (pr.picture) call('profiles.apply', { name: pr.picture }).catch(() => {});
        setTimeout(() => { if (open) draw(); }, 300);
        return;
      } catch { /* a conflict: read again */ }
    }
  }

  // ---- Xenon-Edge: the panel itself.
  function xenonTab() {
    const dd = doc();
    const lockOn = !!(dd && dd.defaults && dd.defaults.inputLock);
    const ab = autoB || {};
    const q = quick || {};
    const fenceOn = fence ? !!fence.enabled : true;
    const tiles = h('div', 'sh-tiles',
      tileBtn('ab', !!ab.enabled, 'fa-solid fa-clock-rotate-left', 'Auto brightness', ab.enabled ? (ab.paused ? tr('Paused') : tr('On')) : tr('Off'),
        () => run('ab', 'autoBrightness.set', { enabled: !ab.enabled }, () => { ab.enabled = !ab.enabled; }).then(refreshTab), !!autoB),
      tileBtn('fence', !fenceOn, 'fa-solid fa-arrow-pointer', 'Mouse on panel', fenceOn ? tr('Kept out') : tr('Can enter'),
        () => run('fence', 'pointer.fence.set', { enabled: !fenceOn }, () => { if (fence) fence.enabled = !fenceOn; }).then(refreshTab), !!fence),
      tileBtn('lock', lockOn, lockOn ? 'fa-solid fa-lock' : 'fa-solid fa-lock-open', 'Input lock', lockOn ? tr('Mouse can’t press') : tr('Off'),
        () => setInputLock(!lockOn), !!dd),
      tileBtn('pet', !!q.pet, 'fa-solid fa-paw', 'Pet', q.pet ? tr('On the panel') : tr('Off'),
        () => quickSet('pet', !q.pet, () => { q.pet = !q.pet; }), !!quick),
      tileBtn('cursor', !q.hideCursor, 'fa-solid fa-eye', 'Mouse pointer', q.hideCursor ? tr('Hidden') : tr('Shown'),
        () => quickSet('pref', { key: 'hideCursor', value: !q.hideCursor }, () => { q.hideCursor = !q.hideCursor; }), !!quick),
      tileBtn('tap', !!q.tapSound, q.tapSound ? 'fa-solid fa-volume-low' : 'fa-solid fa-volume-off', 'Tap sound', q.tapSound ? tr('On') : tr('Off'),
        () => quickSet('pref', { key: 'tapSound', value: !q.tapSound }, () => { q.tapSound = !q.tapSound; }), !!quick));
    const sliders = h('section', 'sh-sec', h('div', 'sh-h', tr('Picture')),
      ddcRow('10', 'fa-solid fa-sun', 'Brightness'), ddcRow('12', 'fa-solid fa-circle-half-stroke', 'Contrast'));
    const foot = h('div', 'sh-foot',
      // The same page menu as holding Alt+` (page-menu.js).
      window.EdgePageMenu ? btn('sh-act primary', [ic('fa-solid fa-table-cells-large'), h('span', '', tr('Switch page'))], () => { close(); setTimeout(() => window.EdgePageMenu.show(), 180); }) : null,
      btn('sh-act', [ic('fa-solid fa-up-right-from-square'), h('span', '', tr('Open Xenon-Edge'))], () => { close(); if (window.edgeline.panelQuick) window.edgeline.panelQuick('open-app', 'home'); }),
      btn('sh-act', [ic('fa-solid fa-gear'), h('span', '', tr('Settings'))], () => { close(); if (window.edgeline.panelQuick) window.edgeline.panelQuick('open-app', 'settings'); }));
    return h('div', 'sh-cols', h('div', 'sh-col', tiles, foot), h('div', 'sh-col', sliders));
  }
  async function quickSet(op, arg, optimistic) {
    if (!window.edgeline.panelQuick) return;
    optimistic(); draw();
    const r = await window.edgeline.panelQuick(op, arg).catch(() => null);
    if (!r || r.ok === false) flash((r && r.error) || tr('Could not change that'));
    refreshTab();
  }
  async function setInputLock(on) {
    for (let i = 0; i < 2; i++) {
      try {
        const d = await call('pages.get');
        d.defaults = { ...(d.defaults || {}), inputLock: on };
        const rev = d.rev; delete d.rev;
        await call('pages.set', { doc: d, baseRev: rev });
        setTimeout(() => { if (open) draw(); }, 300);
        return;
      } catch { /* conflict: read again */ }
    }
  }

  function draw() {
    if (!body) return;
    if (W.kit.sliding) return;   // a finger is on a slider: leave it be
    const now = new Date();
    const tabs = h('div', 'sh-tabs', ...TABS.map(([id, iconCls, label]) => {
      const b = btn(`sh-tab${tab === id ? ' on' : ''}`, [ic(iconCls), h('span', '', tr(label))], () => setTabTo(id));
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', tab === id ? 'true' : 'false');
      return b;
    }));
    tabs.setAttribute('role', 'tablist');
    const head = h('div', 'sh-head',
      h('div', 'sh-clock', now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
      h('div', 'sh-date', now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })),
      tabs,
      btn('sh-x', ic('fa-solid fa-chevron-up'), () => close(), 'Close'));
    const content = tab === 'media' ? mediaTab() : tab === 'pages' ? pagesTab() : tab === 'xenon' ? xenonTab() : controlsTab();
    body.replaceChildren(head, content, note ? h('div', 'sh-note', note) : h('span'));
  }

  // ----------------------------------------------------------------- motion

  function measure() { height = sheet.getBoundingClientRect().height || innerHeight * 0.8; }
  function place(frac, animate) {
    const f = Math.max(0, Math.min(1, frac));
    sheet.style.transition = animate && !reduce() ? 'transform .34s cubic-bezier(.16,1,.3,1)' : 'none';
    root.firstChild.style.transition = animate && !reduce() ? 'opacity .3s ease' : 'none';
    sheet.style.transform = `translateY(${(f - 1) * 100}%)`;
    root.firstChild.style.opacity = String(f);
  }
  function show() {
    if (!root) build();
    root.classList.add('live');
    root.setAttribute('aria-hidden', 'false');
  }

  function pull(dy) {
    if (open) return;
    show();
    if (!body.childNodes.length) draw();
    if (!height) measure();
    if (!timer) refresh();
    place(dy / Math.max(1, height), false);
  }
  function release(commit) {
    if (!root || open) return;
    const cur = new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;
    const frac = 1 + cur / Math.max(1, height);
    if (commit || frac > 0.45) openNow();
    else hide();
  }
  function openNow() {
    show();
    open = true;
    draw();
    place(1, true);
    clearInterval(timer);
    refresh();
    timer = setInterval(refresh, 3000);
  }
  function hide() {
    open = false;
    clearInterval(timer); timer = 0;
    place(0, true);
    setTimeout(() => { if (!open && root) { root.classList.remove('live'); root.setAttribute('aria-hidden', 'true'); } }, reduce() ? 0 : 360);
  }
  function close() { if (root && (open || root.classList.contains('live'))) hide(); }
  function toggle() { if (open) close(); else openNow(); }

  build();
  window.EdgeShade = { pull, release, open: openNow, close, toggle, get isOpen() { return open; } };
})();
