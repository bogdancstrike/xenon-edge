// EdgeLine: the Home page, first in the sidebar and where the app opens.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One look at everything: whether the Edge, its picture control, touch and
// the dashboard are working, the machine at a glance, and the things people
// do most (dashboard on/off, brightness, a page, a profile) one click away.
// Anything that needs attention says what to do about it, with a button that
// goes there.
'use strict';

const homeUi = { display: null, displayAsked: false, streaming: false, busy: '' };

const HOME_BRIGHT = [['Night', 15], ['Low', 35], ['Day', 60], ['Bright', 90]];

function homeGreeting(d) {
  const h = d.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function homeAgo(min) {
  if (min == null || min < 0) return '';
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  return `in ${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
}

// One status tile: an icon, a state word coloured by health, a detail line
// and, when something is wrong, the fix.
// An agent time (ISO, local) as people read it: 23:00, or Sat 07:00.
function homeWhen(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString([], { weekday: 'short' })} ${hm}`;
}

function homeStatus({ icon: ic, title, value, detail, health, action }) {
  return el('div', { class: `card home-stat ${health}` },
    el('div', { class: 'home-stat-top' },
      el('div', { class: 'home-stat-icon' }, icon(ic)),
      el('div', { class: 'card-kicker' }, title),
      el('span', { class: `home-dot ${health}` })),
    el('div', { class: 'home-stat-value' }, value),
    el('div', { class: 'home-stat-detail' }, detail || ''),
    action ? el('button', { class: 'btn btn-small home-stat-act', onclick: action.run }, action.label) : null);
}

function homeStatuses() {
  const out = [];
  const edge = !!state.app.edgePresent || !!state.device.present;
  const disp = homeUi.display;
  out.push(homeStatus({
    icon: 'fa-solid fa-display', title: 'XENEON EDGE',
    value: edge ? 'Connected' : 'Not found',
    detail: edge
      ? [disp && disp.connector, disp && disp.found ? `${disp.widthPx || 2560}×${disp.heightPx || 720}` : '', disp && disp.scale ? `scale ${disp.scale}` : '']
        .filter(Boolean).join(' · ') || (state.device.serial ? `serial ${state.device.serial}` : '')
      : state.app.panel ? `Not connected: the dashboard uses ${state.app.panel.area === 'window' ? 'a window' : state.app.panel.label}. Plug the Edge in by USB-C or HDMI + USB.`
        : 'Plug the Edge in by USB-C (video and USB on one cable) or HDMI + USB.',
    health: edge ? 'ok' : state.app.panel ? 'warn' : 'bad',
  }));
  const ddcReady = !!state.ddc.ready;
  const bl = vcp(0x10);
  out.push(homeStatus({
    icon: 'fa-solid fa-sliders', title: 'PICTURE CONTROL',
    value: ddcReady ? (bl ? `Backlight ${Math.round(bl.value * 100 / (bl.max || 100))} %` : 'Ready') : state.system.ddcutilPath ? 'Waiting' : 'ddcutil missing',
    detail: ddcReady ? `DDC/CI on i2c-${state.system.i2cBus ?? '?'}` : state.system.ddcutilPath ? 'The panel has not answered DDC/CI yet.' : 'Install ddcutil to change brightness and colour.',
    health: ddcReady ? 'ok' : 'warn',
    action: ddcReady ? null : { label: 'Open Picture', run: () => setTab('picture') },
  }));
  const tch = state.touch || {};
  const ev = tch.evdev || {};
  const touchOk = !!ev.available;
  out.push(homeStatus({
    icon: 'fa-solid fa-hand-pointer', title: 'TOUCH',
    value: touchOk ? (tch.displayMode === 'theme' ? 'Dashboard' : 'Desktop') : 'Not found',
    detail: touchOk
      ? (tch.displayMode === 'theme' ? 'Touch belongs to the dashboard.' : 'Touch drives the desktop pointer.')
      : 'The touch controller is not on USB. Check the cable or replug the Edge.',
    health: touchOk ? 'ok' : 'warn',
    action: { label: 'Open Touch', run: () => setTab('touch') },
  }));
  const doc = typeof ed !== 'undefined' ? ed.doc : null;
  const active = doc && doc.pages.find((p) => p.id === doc.active);
  const open = typeof ed !== 'undefined' && ed.open;
  out.push(homeStatus({
    icon: 'fa-solid fa-gauge-high', title: 'DASHBOARD',
    value: open ? 'On the panel' : 'Off',
    detail: doc ? `${doc.pages.length} page${doc.pages.length === 1 ? '' : 's'}${active ? ` · showing ${active.name}` : ''}` : '',
    health: open ? 'ok' : 'idle',
    action: { label: 'Edit pages', run: () => setTab('dashboard') },
  }));
  const ab = state.autoBrightness || {};
  out.push(homeStatus({
    icon: 'fa-solid fa-sun', title: 'AUTO BRIGHTNESS',
    value: ab.enabled ? (ab.paused ? 'Paused' : `${ab.targetPercent ?? '—'} % now`) : 'Off',
    detail: ab.enabled
      ? (ab.paused ? `until ${homeWhen(ab.pausedUntil) || 'the next change'}` : ab.nextPointInMin != null ? `next change ${homeAgo(ab.nextPointInMin)}` : '')
      : 'Follow the time of day with a schedule.',
    health: ab.enabled && !ab.paused ? 'ok' : 'idle',
  }));
  const ver = state.system.version;
  const mismatch = state.connected && ver && state.app.version && ver !== state.app.version;
  out.push(homeStatus({
    icon: 'fa-solid fa-microchip', title: 'AGENT',
    value: state.connected ? (mismatch ? 'Version mismatch' : 'Running') : 'Not running',
    detail: state.connected ? `v${ver || '?'} · ${state.system.sessionType || ''}` : 'Start it with: systemctl --user start edgeline-agent',
    health: !state.connected ? 'bad' : mismatch ? 'warn' : 'ok',
    action: mismatch ? { label: 'Settings', run: () => setTab('settings') } : null,
  }));
  return out;
}

async function homeRun(key, fn) {
  homeUi.busy = key;
  render();
  try { await fn(); } catch (err) { homeUi.error = err.message; }
  homeUi.busy = '';
  render();
}

// The desktop's sound, Do Not Disturb and Night Light, read while Home is
// open (every 5 s, and right after an action).
function homeDesktop(force) {
  const now = Date.now();
  if (!force && (homeUi.sysBusy || now - (homeUi.sysAt || 0) < 5000)) return;
  homeUi.sysBusy = true;
  api.call('system.status').then((r) => { homeUi.sys = r || null; }).catch(() => { homeUi.sys = null; })
    .finally(() => { homeUi.sysBusy = false; homeUi.sysAt = Date.now(); if (state.tab === 'home') render(); });
}
const homeShort = (name) => String(name || '').replace(/\s*(Analog|Digital)? ?Stereo.*$/i, '').replace(/ High Definition Audio Controller/i, ' HDMI').replace(/\s+\(.*\)$/, '').slice(0, 26);

function homeQuick() {
  const doc = typeof ed !== 'undefined' ? ed.doc : null;
  const open = typeof ed !== 'undefined' && ed.open;
  const edge = !!state.app.panel;   // a screen for the dashboard (the Edge or any other)
  const bl = vcp(0x10);
  const blPct = bl ? Math.round(bl.value * 100 / (bl.max || 100)) : null;
  const ab = state.autoBrightness || {};
  const big = (ic, label, sub, onclick, on, disabled) => el('button', {
    class: `home-action${on ? ' on' : ''}`, onclick, disabled: disabled || null,
  }, el('div', { class: 'home-action-icon' }, icon(ic)),
    el('div', {}, el('div', { class: 'home-action-label' }, label), el('div', { class: 'home-action-sub' }, sub)));
  return el('div', { class: 'card xk-card home-quick' },
    el('div', { class: 'card-kicker' }, 'QUICK ACTIONS'),
    el('div', { class: 'home-actions' },
      big(open ? 'fa-solid fa-toggle-on' : 'fa-solid fa-toggle-off', open ? 'Dashboard on' : 'Dashboard off', 'Alt+` anywhere',
        () => toggleDashboard(), open, !edge || !state.connected),
      big('fa-solid fa-forward-step', 'Next page', 'on the panel',
        () => homeRun('page', () => api.call('pages.activate', { step: 1 })), false, !doc || doc.pages.length < 2),
      big('fa-solid fa-pen-ruler', 'Edit layout', 'widgets and pages', () => setTab('dashboard')),
      big(ab.enabled ? 'fa-solid fa-sun' : 'fa-regular fa-sun', ab.enabled ? 'Auto brightness on' : 'Auto brightness off', 'by the hour',
        () => homeRun('ab', async () => { state.autoBrightness = await api.call('autoBrightness.set', { enabled: !ab.enabled }); }), ab.enabled, !state.connected),
      ...homeDesktopActions(big)),
    el('div', { class: 'home-bright' },
      el('div', { class: 'home-bright-head' },
        el('span', {}, icon('fa-solid fa-lightbulb', 'margin-right:8px'), 'Backlight'),
        el('span', { class: 'mono' }, blPct == null ? '—' : `${blPct} %`)),
      el('div', { class: 'home-bright-row' },
        ...HOME_BRIGHT.map(([label, pct]) => el('button', {
          class: `chip${blPct != null && Math.abs(blPct - pct) <= 2 ? ' on' : ''}`,
          disabled: !state.ddc.ready || null,
          onclick: () => homeRun('bl', async () => {
            await api.call('ddc.set', { code: 0x10, value: Math.round(pct * (bl ? bl.max || 100 : 100) / 100) });
          }),
        }, `${label} ${pct} %`))),
      ab.enabled && !ab.paused ? el('div', { class: 'home-note' }, 'Choosing a level pauses auto brightness until its next change.') : null),
    homeUi.error ? el('div', { class: 'banner warn' }, icon('fa-solid fa-triangle-exclamation'), el('span', {}, homeUi.error)) : null);
}

function homeDesktopActions(big) {
  if (state.connected) homeDesktop(false);
  const sys = homeUi.sys || {};
  const au = sys.audio && sys.audio.available ? sys.audio : null;
  const dk = sys.desktop && sys.desktop.available ? sys.desktop : null;
  const sinks = au ? (au.sinks || []) : [];
  const cur = au && au.output ? au.output : null;
  const after = (fn) => homeRun('sys', async () => { await fn(); homeDesktop(true); });
  const nextSink = () => {
    const i = sinks.findIndex((x) => x.default);
    return sinks.length > 1 ? sinks[(i + 1) % sinks.length] : null;
  };
  const nx = nextSink();
  return [
    big('fa-solid fa-headphones', 'Sound output', cur ? homeShort(cur.name) : au ? 'no device' : 'not available',
      () => after(() => nx && api.call('audio.setDefault', { id: nx.id })), false, !nx),
    big(cur && cur.muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high', cur && cur.muted ? 'Sound muted' : 'Mute sound',
      cur ? `${cur.muted ? 'tap to unmute' : `${cur.volume} %`}` : 'not available',
      () => after(() => api.call('audio.setMute', { muted: !(cur && cur.muted) })), !!(cur && cur.muted), !cur),
    big(dk && dk.dnd ? 'fa-solid fa-bell-slash' : 'fa-regular fa-bell', dk && dk.dnd ? 'Do not disturb on' : 'Do not disturb', 'banners on this computer',
      () => after(() => api.call('desktop.setDnd', { on: !(dk && dk.dnd) })), !!(dk && dk.dnd), !dk),
    big(dk && dk.nightLight && dk.nightLight.enabled ? 'fa-solid fa-moon' : 'fa-regular fa-moon',
      dk && dk.nightLight && dk.nightLight.enabled ? 'Night light on' : 'Night light', 'warmer screen colours',
      () => after(() => api.call('desktop.setNightLight', { enabled: !(dk && dk.nightLight && dk.nightLight.enabled) })), !!(dk && dk.nightLight && dk.nightLight.enabled), !dk),
  ];
}

function homeGlance() {
  const s = state.sensors || {};
  const n = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—');
  const rate = (mbs) => {
    if (typeof mbs !== 'number') return '—';
    const kbit = mbs * 8 * 1024;
    return kbit < 1000 ? `${Math.round(kbit)} Kb/s` : `${(kbit / 1024).toFixed(kbit < 10240 ? 1 : 0)} Mb/s`;
  };
  const up = s.uptimeSec ? `${Math.floor(s.uptimeSec / 86400) ? `${Math.floor(s.uptimeSec / 86400)} d ` : ''}${Math.floor((s.uptimeSec % 86400) / 3600)} h ${Math.floor((s.uptimeSec % 3600) / 60)} min` : '—';
  const cell = (label, value, unit, sub, pct) => el('div', { class: 'home-g' },
    el('div', { class: 'home-g-label' }, label),
    el('div', { class: 'home-g-value' }, value, unit ? el('span', {}, unit) : null),
    el('div', { class: 'home-g-sub' }, sub || ''),
    pct != null ? el('div', { class: 'home-g-bar' }, el('i', { style: `width:${Math.max(0, Math.min(100, pct))}%` })) : null);
  return el('div', { class: 'card xk-card home-glance' },
    el('div', { class: 'home-glance-head' },
      el('div', { class: 'card-kicker' }, `THIS MACHINE${s.hostName ? ` · ${s.hostName.toUpperCase()}` : ''}`),
      el('div', { class: 'home-dim' }, `up ${up}`)),
    el('div', { class: 'home-glance-grid' },
      cell('CPU', n(s.cpuLoadPct), '%', s.cpuTempC != null ? `${n(s.cpuTempC)} °C · ${s.cpuCores || '?'} cores` : '', s.cpuLoadPct),
      cell('GPU', s.gpuOk ? n(s.gpuUtilPct) : '—', s.gpuOk ? '%' : '', s.gpuOk ? `${n(s.gpuTempC)} °C · ${s.gpuName || ''}` : 'no readings', s.gpuOk ? s.gpuUtilPct : null),
      cell('Memory', n(s.ramPct), '%', s.ramTotalGiB ? `${n(s.ramUsedGiB, 1)} of ${n(s.ramTotalGiB)} GB` : '', s.ramPct),
      cell('Disk', n(s.diskUsedPct), '%', s.diskDevice ? `${s.diskDevice} · ${n(s.diskReadMBs, 1)} / ${n(s.diskWriteMBs, 1)} MB/s` : '', s.diskUsedPct),
      cell('Network', rate(s.netRxMBs), '', `↑ ${rate(s.netTxMBs)} · ${s.netInterface || ''}`),
      cell('Power', s.packageWatts != null || s.gpuPowerW != null ? n((s.packageWatts || 0) + (s.gpuPowerW || 0)) : '—', 'W',
        [s.packageWatts != null ? `CPU ${n(s.packageWatts)} W` : '', s.gpuPowerW != null ? `GPU ${n(s.gpuPowerW)} W` : ''].filter(Boolean).join(' · '))));
}

function homeProfiles() {
  const doc = typeof ed !== 'undefined' ? ed.doc : null;
  const list = ((doc && doc.profiles) || []).filter((p) => p.enabled !== false);
  return el('div', { class: 'card xk-card home-profiles' },
    el('div', { class: 'home-glance-head' },
      el('div', { class: 'card-kicker' }, 'PROFILES'),
      el('button', { class: 'btn btn-small', onclick: () => setTab('profiles') }, 'Manage')),
    list.length
      ? el('div', { class: 'home-bright-row' }, ...list.map((p) => el('button', {
          class: `chip${doc.profile === p.id ? ' on' : ''}`,
          onclick: () => homeRun('prof', () => pfRun(p.id)),
        }, el('i', { class: p.icon || 'fa-solid fa-layer-group', style: 'margin-right:6px' }), p.name)))
      : el('div', { class: 'home-dim' }, 'A profile is a collection of pages: the panel steps through the running one. Make one on the Profiles page.'));
}

// The panel's built-in gestures, by name; Documentation explains each.
function homeGestures() {
  const g = (ic, title, sub) => UI.ListItem({ icon: ic, title, sub });
  return UI.Card({ kicker: 'PANEL GESTURES', cls: 'home-gestures',
    actions: UI.Btn('All gestures', { small: true, icon: 'fa-solid fa-book', onclick: () => { setTab('docs'); setTimeout(() => { const t = document.getElementById('doc-gestures'); if (t) t.scrollIntoView({ block: 'start' }); }, 120); } }) },
    g('fa-solid fa-arrows-left-right', 'Two- or three-finger swipe', 'next / previous page'),
    g('fa-solid fa-arrow-right-to-bracket', 'Swipe in from the left edge', 'back to the last page'),
    g('fa-solid fa-arrow-down', 'Swipe down from the top', 'quick settings'),
    g('fa-solid fa-hand-pointer', 'Tap, drag, scroll', 'buttons, sliders, plugin lists'));
}

PAGES.home = (host) => {
  if (!homeUi.displayAsked && state.connected) {
    homeUi.displayAsked = true;
    api.call('display.edge').then((d) => { homeUi.display = d; render(); }).catch(() => { homeUi.displayAsked = false; });
  }
  if (!homeUi.streaming && state.connected) {
    homeUi.streaming = true;
    api.call('sensors.stream', { enabled: true, intervalMs: 1000 }).catch(() => { homeUi.streaming = false; });
  }
  if (typeof ed !== 'undefined') {
    if (!ed.doc) edLoad();
    if (!ed.openLoaded) {
      ed.openLoaded = true;
      api.dashboardState().then((s) => { ed.open = s.open; edBump(); render(); }).catch(() => { ed.openLoaded = false; });
    }
  }
  const now = new Date();
  const edge = !!state.app.edgePresent;
  const panel = state.app.panel;
  const open = typeof ed !== 'undefined' && ed.open;
  patch(host,
    el('div', { class: 'home' },
      el('div', { class: 'card home-hero' },
        el('div', {},
          el('div', { class: 'home-hello' }, homeGreeting(now)),
          el('div', { class: 'home-time' }, now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })),
          el('div', { class: 'home-date' }, now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))),
        el('div', { class: 'home-hero-right' },
          el('div', { class: 'home-hero-edge' },
            el('span', { class: `home-dot ${edge ? 'ok' : panel ? 'warn' : 'bad'}` }),
            edge ? 'XENEON EDGE connected'
              : panel ? el('span', {}, `No XENEON EDGE · dashboard ${panel.area === 'window' ? 'in a window' : `on ${panel.label}`} `,
                  el('a', { href: '#', style: 'color:var(--accent)', onclick: (e) => { e.preventDefault(); setTab('settings'); } }, 'change'))
              : 'No screen for the dashboard'),
          el('button', {
            class: `btn${open ? '' : ' btn-accent'} home-hero-btn`, disabled: !panel || !state.connected || null,
            onclick: () => toggleDashboard(),
          }, icon(open ? 'fa-solid fa-desktop' : 'fa-solid fa-gauge-high', 'margin-right:8px'),
            open ? 'Back to desktop' : 'Show dashboard'),
          el('div', { class: 'home-dim' }, 'or press Alt+` anywhere'))),
      el('div', { class: 'home-stats' }, ...homeStatuses()),
      el('div', { class: 'home-cols' },
        el('div', { class: 'home-col' }, homeQuick()),
        el('div', { class: 'home-col' }, homeGlance(), homeProfiles(), homeGestures()))));
};
