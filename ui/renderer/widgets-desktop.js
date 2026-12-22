// EdgeLine widgets: desktop control. Wi-Fi, Bluetooth, VPN, audio, power,
// session, services, devices, printers and GNOME's quick settings, read from
// and acted on through the agent's desktop integrations (SystemHub). Tiles
// never talk to D-Bus: they read extra.system[domain] and ask the panel to
// run '<domain>.<action>' (act('system', { method, params })).
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, bar, none, head, slider, toggle, confirmButton, icon, agoText, uptimeText, state } = K;

  // ------------------------------------------------------------- helpers

  const sys = (extra, d) => (extra && extra.system ? extra.system[d] : undefined);
  // The tile's state is known and usable; otherwise it says why not.
  function ready(c, st, what) {
    if (st === undefined) { add(c, h('div', 'why ds-wait', `Reading ${what}…`)); return false; }
    if (!st || st.available === false) { none(c, `${what} unavailable`, (st && st.reason) || ''); return false; }
    return true;
  }
  // Run an action; a failure shows on the tile for a few seconds.
  function run(act, tile, method, params) {
    const st = state(`ds:${tile.id}`);
    const p = act('system', { method, params: params || {} });
    if (p && typeof p.then === 'function') {
      p.then((r) => {
        if (r && r.ok === false && !r.preview) { st.error = r.error || 'failed'; st.errorUntil = Date.now() + 6000; }
      });
    }
    return p;
  }
  function errorLine(c, tile) {
    const st = state(`ds:${tile.id}`);
    if (st.error && Date.now() < st.errorUntil) add(c, h('div', 'ds-error', st.error));
  }
  const pct = (v) => (v >= 0 ? `${Math.round(v)}%` : '—');
  const bytes = K.sizeText;
  function minutes(sec) {
    if (!(sec > 0)) return '';
    const hh = Math.floor(sec / 3600), mm = Math.round((sec % 3600) / 60);
    return hh ? `${hh} h ${mm} min` : `${mm} min`;
  }
  // Signal strength as four bars.
  function signal(strength) {
    const s = h('span', 'ds-signal');
    const lit = strength >= 75 ? 4 : strength >= 50 ? 3 : strength >= 25 ? 2 : strength > 0 ? 1 : 0;
    for (let i = 1; i <= 4; i++) add(s, h('i', i <= lit ? 'on' : ''));
    return s;
  }
  // A square quick-settings button: icon, label, state line.
  function quick(on, ic, label, sub, onPress, cls) {
    return add(button(`ds-quick${on ? ' on' : ''}${cls ? ` ${cls}` : ''}`, null, onPress),
      add(h('span', 'qi'), icon(ic)), add(h('span', 'qt'), h('span', 'ql', label), sub ? h('span', 'qs', sub) : null));
  }
  function row(cls, ...kids) { return add(h('div', `ds-row${cls ? ` ${cls}` : ''}`), ...kids); }
  function list(cls) { return h('div', `ds-list${cls ? ` ${cls}` : ''}`); }
  const BT_ICON = {
    'audio-headset': 'fa-solid fa-headset', 'audio-headphones': 'fa-solid fa-headphones', 'audio-card': 'fa-solid fa-volume-high',
    'input-keyboard': 'fa-regular fa-keyboard', 'input-mouse': 'fa-solid fa-computer-mouse', 'input-gaming': 'fa-solid fa-gamepad',
    phone: 'fa-solid fa-mobile-screen', computer: 'fa-solid fa-laptop', 'input-tablet': 'fa-solid fa-tablet-screen-button',
  };
  const PROFILE = {
    'power-saver': { icon: 'fa-solid fa-leaf', label: 'Saver' },
    balanced: { icon: 'fa-solid fa-scale-balanced', label: 'Balanced' },
    performance: { icon: 'fa-solid fa-rocket', label: 'Performance' },
  };

  // ------------------------------------------------------------ network

  W.define({
    id: 'wifi', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: ['quick-settings', 2], name: 'Wi-Fi', category: 'desktop', icon: 'fa-solid fa-wifi', system: ['network'],
    desc: 'Wi-Fi on/off, the network you are on with its signal, and nearby networks to join with a tap.',
    size: { min: [3, 1], def: [4, 4], max: [8, 6] },
    props: [
      { key: 'list', label: 'Nearby networks', type: 'bool', default: true },
      { key: 'rows', label: 'Networks shown', type: 'number', default: 5, min: 1, max: 12 },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-wifi');
      const n = sys(extra, 'network');
      const hd = head('WI-FI');
      add(c, hd);
      if (!ready(c, n, 'Network')) return;
      if (!n.wifiHardware) return none(c, 'No Wi-Fi adapter', n.primary && n.primary.type === 'ethernet' ? 'this computer is on a cable' : '');
      add(hd, toggle(n.wifiEnabled, () => run(act, tile, 'network.setWifiEnabled', { enabled: !n.wifiEnabled })));
      const cur = (n.wifi || []).find((w) => w.active);
      if (!n.wifiEnabled) add(c, h('div', 'ds-big dim', 'Off'));
      else if (cur) {
        add(c, row('ds-current', icon('fa-solid fa-wifi'), add(h('div', 'grow'), h('div', 'ds-name', cur.ssid),
          h('div', 'ds-sub', [cur.band, cur.secure ? 'secured' : 'open', n.primary && n.primary.ip4].filter(Boolean).join(' · '))), signal(cur.strength)));
      } else add(c, h('div', 'ds-big dim', 'Not connected'));
      // One row tall there is room for the connection only: no list, no Scan.
      if (p.list && n.wifiEnabled && !(tile && tile.h < 2)) {
        const l = list();
        for (const w of (n.wifi || []).filter((x) => !x.active).slice(0, p.rows)) {
          const can = w.known || !w.secure;
          add(l, add(button(`ds-row tap${can ? '' : ' locked'}`, null, () => {
            if (can) run(act, tile, 'network.connect', { ssid: w.ssid });
            else { const st = state(`ds:${tile.id}`); st.error = `${w.ssid} needs a password: join it once from GNOME's settings`; st.errorUntil = Date.now() + 6000; }
          }),
          h('span', 'grow ds-name', w.ssid), w.known ? h('span', 'ds-chip', 'saved') : null,
          w.secure ? icon('fa-solid fa-lock ds-dim') : null, signal(w.strength)));
        }
        if (!l.childElementCount) add(l, h('div', 'why', 'No other networks in range'));
        add(c, l);
        add(c, add(h('div', 'ds-actions'), button('ds-btn ghost', 'SCAN', () => run(act, tile, 'network.scan'))));
      }
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'vpn', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: ['quick-settings', 7], name: 'VPN', category: 'desktop', icon: 'fa-solid fa-shield-halved', system: ['network'],
    desc: 'Your VPN connections with a switch each.',
    size: { min: [3, 1], def: [4, 2], max: [8, 6] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-vpn');
      const n = sys(extra, 'network');
      const hd = head('VPN');
      add(c, hd);
      if (!ready(c, n, 'Network')) return;
      const vpns = n.vpns || [];
      add(hd, h('span', `ds-chip${n.vpnActive ? ' good' : ''}`, n.vpnActive ? 'PROTECTED' : 'OFF'));
      if (!vpns.length) return none(c, 'No VPNs set up', 'add one in GNOME Settings › Network');
      const l = list();
      for (const v of vpns) {
        add(l, row('', icon(`fa-solid ${v.active ? 'fa-lock' : 'fa-lock-open'} ds-dim`), h('span', 'grow ds-name', v.name),
          toggle(v.active, () => run(act, tile, 'network.setVpn', { uuid: v.uuid, active: !v.active }))));
      }
      add(c, l);
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'network-dashboard', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'Network dashboard', category: 'desktop', icon: 'fa-solid fa-network-wired', system: ['network'],
    readings: true,
    desc: 'The connection you are on (Wi-Fi name and signal, or cable and link speed), IP, internet check, live traffic, adapters and VPN.',
    size: { min: [4, 2], def: [6, 4], max: [16, 6] },
    props: [{ key: 'devices', label: 'Adapters', type: 'bool', default: true }],
    render(c, { s, props: p, extra }) {
      c.classList.add('w-ds', 'w-netdash');
      const n = sys(extra, 'network');
      const hd = head('NETWORK');
      add(c, hd);
      if (!ready(c, n, 'Network')) return;
      const online = n.internet === 'full';
      add(hd, h('span', `ds-chip ${online ? 'good' : n.state === 'connected' ? 'warn' : 'bad'}`,
        online ? 'ONLINE' : n.internet === 'portal' ? 'SIGN-IN NEEDED' : n.state === 'connected' ? 'LIMITED' : 'OFFLINE'));
      const pr = n.primary || {};
      const wifi = pr.type === 'wifi';
      const link = pr.speedMbps > 0 ? `${K.linkSpeedText(pr.speedMbps)} link` : '';
      add(c, row('ds-current', icon(wifi ? 'fa-solid fa-wifi' : pr.type === 'ethernet' ? 'fa-solid fa-ethernet' : 'fa-solid fa-globe'),
        add(h('div', 'grow'), h('div', 'ds-name', wifi ? pr.ssid : (pr.name || 'No connection')),
          h('div', 'ds-sub', [pr.iface, pr.ip4, link, n.vpnActive ? 'VPN on' : ''].filter(Boolean).join(' · '))),
        wifi ? signal(pr.strength) : null));
      const [dv, du] = K.netRate(s.netRxMBs);
      const [uv, uu] = K.netRate(s.netTxMBs);
      const traffic = add(h('div', 'ds-traffic'),
        add(h('div', 'ds-stat'), h('span', 'k', '↓ DOWN'), add(h('span', 'v'), document.createTextNode(dv), h('small', '', ` ${du}`))),
        add(h('div', 'ds-stat'), h('span', 'k', '↑ UP'), add(h('span', 'v'), document.createTextNode(uv), h('small', '', ` ${uu}`))));
      const hist = K.history('m:netRx');
      if (hist.length > 2) add(traffic, add(h('div', 'ds-spark'), K.spark(hist, 'rx', 1, true)));
      add(c, traffic);
      if (p.devices) {
        const l = list('compact');
        for (const d of (n.devices || []).filter((x) => x.type !== 'loopback').slice(0, 4)) {
          add(l, row('', h('span', `ds-dot ${d.state === 'connected' ? 'good' : 'off'}`), h('span', 'ds-name', d.iface),
            h('span', 'grow ds-sub', d.connection || d.state), h('span', 'ds-sub', d.ip4 || '')));
        }
        add(c, l);
      }
    },
  });

  // ---------------------------------------------------------- bluetooth

  W.define({
    id: 'bluetooth', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: ['quick-settings', 3], name: 'Bluetooth', category: 'desktop', icon: 'fa-brands fa-bluetooth-b', system: ['bluetooth'],
    desc: 'Bluetooth on/off and your paired devices with their batteries; tap one to connect or disconnect.',
    size: { min: [3, 1], def: [4, 4], max: [8, 6] },
    props: [{ key: 'rows', label: 'Devices shown', type: 'number', default: 5, min: 1, max: 12 }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-bt');
      const b = sys(extra, 'bluetooth');
      const hd = head('BLUETOOTH');
      add(c, hd);
      if (!ready(c, b, 'Bluetooth')) return;
      add(hd, toggle(b.powered, () => run(act, tile, 'bluetooth.setPowered', { powered: !b.powered })));
      if (!b.powered) { add(c, h('div', 'ds-big dim', 'Off')); errorLine(c, tile); return; }
      const devs = (b.devices || []).filter((d) => d.paired).sort((x, y) => (y.connected - x.connected));
      if (!devs.length) return none(c, 'No paired devices', 'pair one in GNOME Settings › Bluetooth');
      const l = list();
      for (const d of devs.slice(0, p.rows)) {
        add(l, add(button(`ds-row tap${d.connected ? ' on' : ''}`, null,
          () => run(act, tile, d.connected ? 'bluetooth.disconnect' : 'bluetooth.connect', { address: d.address })),
        icon(BT_ICON[d.icon] || 'fa-brands fa-bluetooth-b'), h('span', 'grow ds-name', d.name),
        d.battery >= 0 ? h('span', `ds-chip${d.battery <= 20 ? ' bad' : ''}`, `${d.battery}%`) : null,
        h('span', `ds-dot ${d.connected ? 'good' : 'off'}`)));
      }
      add(c, l);
      errorLine(c, tile);
    },
  });

  // --------------------------------------------------------------- power

  function profileButtons(pr, act, tile) {
    const seg = h('div', 'ds-seg');
    for (const id of (pr.profiles && pr.profiles.length ? pr.profiles : Object.keys(PROFILE))) {
      const m = PROFILE[id] || { icon: 'fa-solid fa-bolt', label: id };
      add(seg, add(button(`seg${pr.active === id ? ' on' : ''}`, null, () => pr.active !== id && run(act, tile, 'power.setProfile', { profile: id })),
        icon(m.icon), h('span', '', m.label)));
    }
    return seg;
  }

  W.define({
    id: 'power-profile', family: ['power', 2], name: 'Power profile', category: 'desktop', icon: 'fa-solid fa-gauge-high', system: ['power'],
    desc: 'Power saver, balanced or performance: big buttons for power-profiles-daemon.',
    size: { min: [3, 1], def: [5, 2], max: [12, 4] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-profile');
      const pw = sys(extra, 'power');
      add(c, head('POWER PROFILE', pw && pw.profile && pw.profile.degraded ? 'held back: hot' : ''));
      if (!ready(c, pw, 'Power')) return;
      if (!pw.profile || !pw.profile.available) return none(c, 'No power profiles', 'install power-profiles-daemon');
      add(c, profileButtons(pw.profile, act, tile));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'power-dashboard', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: ['power', 1], name: 'Power dashboard', category: 'desktop', icon: 'fa-solid fa-battery-three-quarters', system: ['power', 'bluetooth'],
    desc: 'Battery level, charging and time left (or AC power on a desktop), power draw, the power profile, and your wireless devices’ batteries.',
    size: { min: [4, 2], def: [6, 4], max: [16, 6] },
    props: [{ key: 'profile', label: 'Profile buttons', type: 'bool', default: true }],
    render(c, { s, props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-powerdash');
      const pw = sys(extra, 'power');
      add(c, head('POWER'));
      if (!pw?.available && !K.valid(K.power(s).value)) { ready(c, pw, 'Power'); return; }
      const b = pw?.battery || {};
      const top = h('div', 'ds-power-top');
      if (b.present) {
        const charging = b.state === 'charging' || b.state === 'full';
        add(top, K.ring(b.percent / 100, pct(b.percent), charging ? (b.state === 'full' ? 'full' : 'charging') : 'battery'));
        add(top, add(h('div', 'ds-power-facts'),
          h('div', 'ds-name', charging ? (b.timeToFull > 0 ? `Full in ${minutes(b.timeToFull)}` : 'On AC power') : (b.timeToEmpty > 0 ? `${minutes(b.timeToEmpty)} left` : 'On battery')),
          b.rateW > 0 ? h('div', 'ds-sub', `${b.rateW.toFixed(1)} W battery ${charging ? 'in' : 'out'}`) : null,
          b.health > 0 ? h('div', 'ds-sub', `health ${Math.round(b.health)}%`) : null));
      } else {
        const parts = ['cpu', 'gpu'].map((mode) => K.power(s, mode)).filter((r) => K.valid(r.value));
        add(top, add(h('div', 'ds-plug'), icon('fa-solid fa-plug')));
        add(top, add(h('div', 'ds-power-facts'), h('div', 'ds-name', 'Component power'),
          h('div', 'ds-sub', parts.map((r) => `${r.source} ${Math.round(r.value)} W`).join(' · ') || 'no component readings')));
      }
      add(c, top);
      if (p.profile && pw?.profile && pw.profile.available) add(c, profileButtons(pw.profile, act, tile));
      const bt = sys(extra, 'bluetooth');
      const devs = [...(pw?.devices || []).filter((d) => d.percent >= 0).map((d) => ({ name: d.model || d.kind, pc: d.percent })),
        ...((bt && bt.devices) || []).filter((d) => d.connected && d.battery >= 0).map((d) => ({ name: d.name, pc: d.battery }))];
      if (devs.length) {
        const l = list('compact');
        for (const d of devs.slice(0, 4)) add(l, row('', h('span', 'grow ds-name', d.name), add(h('span', 'ds-mini'), bar(d.pc / 100, d.pc <= 20 ? 'hot' : '')), h('span', 'ds-sub', pct(d.pc))));
        add(c, l);
      }
      errorLine(c, tile);
    },
  });

  // ------------------------------------------------------------- desktop

  W.define({
    id: 'dnd', family: ['quick-settings', 4], name: 'Do Not Disturb', category: 'desktop', icon: 'fa-solid fa-moon', system: ['desktop'],
    desc: 'Silence notification banners with one tap (GNOME).',
    size: { min: [2, 1], def: [3, 2], max: [8, 4] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-bigtoggle');
      const d = sys(extra, 'desktop');
      if (!ready(c, d, 'Do Not Disturb')) return;
      add(c, quick(d.dnd, d.dnd ? 'fa-solid fa-bell-slash' : 'fa-regular fa-bell', 'Do Not Disturb', d.dnd ? 'banners hidden' : 'off',
        () => run(act, tile, 'desktop.setDnd', { on: !d.dnd }), 'fill'));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'dark-style', family: ['quick-settings', 6], name: 'Dark style', category: 'desktop', icon: 'fa-solid fa-circle-half-stroke', system: ['desktop'],
    desc: 'Switch the desktop between dark and light style (GNOME).',
    size: { min: [2, 1], def: [3, 2], max: [8, 4] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-bigtoggle');
      const d = sys(extra, 'desktop');
      if (!ready(c, d, 'Dark style')) return;
      add(c, quick(d.darkStyle, d.darkStyle ? 'fa-solid fa-moon' : 'fa-solid fa-sun', 'Dark style', d.darkStyle ? 'on' : 'light',
        () => run(act, tile, 'desktop.setDarkStyle', { dark: !d.darkStyle }), 'fill'));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'night-light', family: ['quick-settings', 5], name: 'Night Light', category: 'desktop', icon: 'fa-solid fa-cloud-moon', system: ['desktop'],
    desc: 'Night Light on/off, its warmth, and pause until tomorrow (GNOME).',
    size: { min: [3, 1], def: [4, 2], max: [10, 4] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-night');
      const d = sys(extra, 'desktop');
      const hd = head('NIGHT LIGHT');
      add(c, hd);
      if (!ready(c, d, 'Night Light')) return;
      const nl = d.nightLight || {};
      add(hd, toggle(nl.enabled, () => run(act, tile, 'desktop.setNightLight', { enabled: !nl.enabled })));
      const status = !nl.enabled ? 'Off' : nl.pausedToday ? 'Paused until tomorrow' : nl.active ? `On · ${nl.current} K now` : nl.automatic ? 'Waiting for sunset' : 'Scheduled';
      add(c, h('div', `nl-status${nl.enabled ? ' on' : ''}`, status));
      // Warmer to the right: 4700 K (left) .. 1700 K (right).
      const frac = nl.temperature > 0 ? (4700 - nl.temperature) / 3000 : 0.5;
      add(c, add(h('div', 'ds-temp'), icon('fa-regular fa-sun ds-dim'),
        slider(frac, (f, final) => final && run(act, tile, 'desktop.setNightLightTemperature', { kelvin: Math.round((4700 - f * 3000) / 50) * 50 }), { cls: 'warm' }),
        h('span', 'ds-sub', `${nl.temperature || '—'} K`)));
      if (nl.enabled && nl.active && !nl.pausedToday)
        add(c, add(h('div', 'ds-actions'), button('ds-btn ghost', 'PAUSE TILL TOMORROW', () => run(act, tile, 'desktop.pauseNightLight', { paused: true }))));
      else if (nl.pausedToday)
        add(c, add(h('div', 'ds-actions'), button('ds-btn ghost', 'RESUME', () => run(act, tile, 'desktop.pauseNightLight', { paused: false }))));
      errorLine(c, tile);
    },
  });

  // --------------------------------------------------------------- audio

  function volumeRow(node, act, tile, { label, labelCls, iconOn, iconOff, target, cls } = {}) {
    const muted = !!node.muted;
    const params = target ? { target } : { id: node.id };
    const mute = add(button(`ds-ic${muted ? ' off' : ''}`, null, () => run(act, tile, 'audio.setMute', { ...params, muted: !muted })), icon(muted ? iconOff : iconOn));
    return row(`ds-vol${cls ? ` ${cls}` : ''}`, mute,
      label ? Object.assign(h('span', `ds-name lbl${labelCls ? ` ${labelCls}` : ''}`, label), { title: label }) : null,
      slider(node.volume >= 0 ? Math.min(1, node.volume / 100) : -1,
        (f) => run(act, tile, 'audio.setVolume', { ...params, percent: Math.round(f * 100) }), { cls: muted ? 'muted' : '' }),
      h('span', 'ds-pct', muted ? 'muted' : pct(node.volume)));
  }

  W.define({
    id: 'volume', family: 'audio', name: 'Volume', category: 'desktop', icon: 'fa-solid fa-volume-high', system: ['audio'],
    desc: 'The master volume: drag or tap the bar, tap the speaker to mute. Shows the output in use.',
    size: { min: [3, 1], def: [5, 1], max: [16, 3] },
    props: [{ key: 'device', label: 'Device name', type: 'bool', default: true }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-volume');
      const a = sys(extra, 'audio');
      if (!ready(c, a, 'Audio')) return;
      const out = a.output || {};
      if (!out.id) return none(c, 'No output', 'PipeWire has no default output');
      // One row high holds the slider and nothing above it (the heading
      // pushed the row 4 px out of the tile): the output's name goes in the row.
      const low = (tile && tile.px ? tile.px.height : ((tile && tile.h) || 1) * 115) < 150;
      if (p.device && !low) add(c, head('VOLUME', out.name));
      add(c, volumeRow(out, act, tile, { target: 'output', iconOn: 'fa-solid fa-volume-high', iconOff: 'fa-solid fa-volume-xmark', label: p.device && low ? out.name : '', labelCls: 'ds-out' }));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'volume-mixer', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: 'audio', name: 'Volume mixer', category: 'desktop', icon: 'fa-solid fa-sliders', system: ['audio'],
    desc: 'Master volume, the output device, a slider per app that is playing, and the microphone with its mute.',
    size: { min: [4, 3], def: [6, 5], max: [16, 6] },
    props: [
      { key: 'apps', label: 'Per-app sliders', type: 'bool', default: true },
      { key: 'mic', label: 'Microphone', type: 'bool', default: true },
      { key: 'outputs', label: 'Output picker', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-mixer');
      const a = sys(extra, 'audio');
      add(c, head('MIXER'));
      if (!ready(c, a, 'Audio')) return;
      const out = a.output || {};
      if (out.id) add(c, volumeRow(out, act, tile, { label: 'Master', target: 'output', iconOn: 'fa-solid fa-volume-high', iconOff: 'fa-solid fa-volume-xmark', cls: 'master' }));
      if (p.outputs && (a.sinks || []).length > 1) {
        const chips = h('div', 'ds-chips');
        for (const sk of a.sinks) add(chips, button(`ds-pill${sk.default ? ' on' : ''}`, sk.name, () => !sk.default && run(act, tile, 'audio.setDefault', { id: sk.id })));
        add(c, chips);
      }
      if (p.apps) {
        const l = list('apps');
        const apps = (a.streams || []).filter((x) => x.kind === 'playback');
        for (const st of apps.slice(0, 5)) add(l, volumeRow(st, act, tile, { label: st.app, iconOn: 'fa-solid fa-music', iconOff: 'fa-solid fa-volume-xmark' }));
        if (!apps.length) add(l, h('div', 'why', 'No app is playing sound'));
        add(c, l);
      }
      if (p.mic && a.input && a.input.id)
        add(c, volumeRow(a.input, act, tile, { label: 'Mic', target: 'input', iconOn: 'fa-solid fa-microphone', iconOff: 'fa-solid fa-microphone-slash', cls: 'mic' }));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'audio-devices', rows: '.ds-list', fill: '.ds-list:not(.compact)', family: 'audio', name: 'Audio devices', category: 'desktop', icon: 'fa-solid fa-headphones', system: ['audio'],
    desc: 'Pick the speakers or headset and the microphone to use, with a tap.',
    size: { min: [3, 2], def: [5, 4], max: [10, 6] },
    props: [{ key: 'inputs', label: 'Microphones', type: 'bool', default: true }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-audiodev');
      const a = sys(extra, 'audio');
      add(c, head('AUDIO DEVICES'));
      if (!ready(c, a, 'Audio')) return;
      const section = (title, items, ic) => {
        add(c, h('div', 'ds-section', title));
        const l = list();
        for (const d of items) {
          add(l, add(button(`ds-row tap${d.default ? ' on' : ''}`, null, () => !d.default && run(act, tile, 'audio.setDefault', { id: d.id })),
            icon(ic), h('span', 'grow ds-name', d.name), d.default ? icon('fa-solid fa-check ds-good') : null));
        }
        if (!items.length) add(l, h('div', 'why', 'none'));
        add(c, l);
      };
      section('OUTPUT', a.sinks || [], 'fa-solid fa-volume-high');
      if (p.inputs) section('INPUT', a.sources || [], 'fa-solid fa-microphone');
      errorLine(c, tile);
    },
  });

  // ---- Sound output: switch speakers / monitor / headset with one tap.
  // A device's icon and short name are guessed from its name; the owner can
  // rename (`HyperX = Headset`) or hide (`IEC958`) devices, one per line.
  function outputKind(name) {
    const n = String(name || '').toLowerCase();
    if (/headset|headphone|earbud|airpods|buds|hyperx|arctis|cloud|wh-|wf-|kraken|virtuoso|hs\d/.test(n)) return ['fa-solid fa-headphones', 'Headset'];
    if (/hdmi|displayport|\bdp\b|monitor|display|tv\b|nvidia|ga10|ad10|tu10|navi|radeon|xeneon/.test(n)) return ['fa-solid fa-display', 'Monitor'];
    if (/bluetooth|bt\b|a2dp/.test(n)) return ['fa-brands fa-bluetooth-b', 'Bluetooth'];
    if (/usb|dac|interface|focusrite|scarlett|motu|audient/.test(n)) return ['fa-solid fa-sliders', 'USB audio'];
    if (/iec958|spdif|optical|digital/.test(n)) return ['fa-solid fa-wave-square', 'Digital out'];
    return ['fa-solid fa-volume-high', 'Speakers'];
  }
  function outputShort(name) {
    let n = String(name || '').replace(/\s+/g, ' ').trim();
    n = n.replace(/\b(Analog|Digital) Stereo\b/gi, '').replace(/\bHigh Definition Audio Controller\b/gi, '')
      .replace(/\bAudio Controller\b/gi, '').replace(/\bWireless\b/gi, 'Wireless').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
    return n || name;
  }
  function outputRules(text) {
    const rename = [], hide = [];
    for (const line of String(text || '').split('\n')) {
      const l = line.trim();
      if (!l) continue;
      const m = l.split('=');
      if (m.length >= 2 && m[0].trim()) rename.push([m[0].trim().toLowerCase(), m.slice(1).join('=').trim()]);
      else hide.push(l.toLowerCase());
    }
    return { rename, hide };
  }
  W.define({
    id: 'sound-output', family: 'audio', name: 'Sound output', category: 'media', icon: 'fa-solid fa-headphones-simple', system: ['audio'],
    desc: 'Switch between speakers, monitor and headset with one tap; the device in use is lit, with its volume.',
    size: { min: [1, 1], def: [6, 2], max: [16, 4] },
    props: [
      { key: 'volume', label: 'Volume slider', type: 'bool', default: true },
      { key: 'title', label: 'Title', type: 'text', default: 'SOUND OUTPUT', placeholder: 'none' },
      { key: 'rules', label: 'Rename or hide devices', type: 'textarea', default: '',
        placeholder: 'HyperX = Headset\nGA102 = Monitor\nIEC958          (a line without = hides devices matching it)' },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-soundout');
      const a = sys(extra, 'audio');
      if (!ready(c, a, 'Audio')) return;
      const { rename, hide } = outputRules(p.rules);
      const devs = (a.sinks || []).filter((d) => !hide.some((x) => String(d.name).toLowerCase().includes(x)) || d.default)
        .map((d) => {
          const [ic, kind] = outputKind(d.name);
          const r = rename.find(([m]) => String(d.name).toLowerCase().includes(m));
          // A GPU's audio is the monitor it feeds: name it that way.
          const port = /hdmi/i.test(d.name) ? 'HDMI' : /displayport|\bdp\b/i.test(d.name) ? 'DisplayPort' : '';
          const auto = kind === 'Monitor' && port ? `Monitor (${port})` : outputShort(d.name);
          return { ...d, ic, label: r ? r[1] : auto, kind: r ? '' : kind };
        });
      const cur = devs.find((d) => d.default) || devs[0];
      const pick = (d) => { if (!d.default) { for (const x of devs) x.default = x === d; run(act, tile, 'audio.setDefault', { id: d.id }); } };
      // A small tile is one button that steps to the next device.
      if ((tile.w || 6) * (tile.h || 2) <= 2 || devs.length === 1) {
        c.classList.add('compact');
        const next = devs.length > 1 ? devs[(devs.indexOf(cur) + 1) % devs.length] : null;
        add(c, add(button('so-cycle', null, () => next && pick(next)),
          icon(cur ? cur.ic : 'fa-solid fa-volume-xmark'), h('span', 'so-cl', cur ? cur.label : 'No output'),
          next ? h('span', 'so-next', `tap: ${next.label}`) : null));
        errorLine(c, tile);
        return;
      }
      if (p.title) add(c, head(p.title));
      const row = h('div', 'so-row');
      for (const d of devs) {
        add(row, add(button(`so-dev${d.default ? ' on' : ''}`, null, () => pick(d)),
          add(h('span', 'so-ic'), icon(d.ic)),
          add(h('span', 'so-txt'), h('span', 'so-name', d.label), h('span', 'so-kind', d.default ? 'in use' : d.kind))));
      }
      if (!devs.length) add(row, h('div', 'why', 'No output devices'));
      add(c, row);
      if (p.volume && a.output && a.output.id && (tile.h || 2) >= 2) {
        add(c, volumeRow(a.output, act, tile, { target: 'output', iconOn: 'fa-solid fa-volume-high', iconOff: 'fa-solid fa-volume-xmark', cls: 'so-vol' }));
      }
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'microphone', family: 'audio', name: 'Microphone', category: 'desktop', icon: 'fa-solid fa-microphone', system: ['audio'],
    desc: 'A big mute button for the microphone in use, with its level.',
    size: { min: [2, 1], def: [3, 2], max: [8, 4] },
    props: [{ key: 'level', label: 'Level slider', type: 'bool', default: true }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-mic');
      const a = sys(extra, 'audio');
      if (!ready(c, a, 'Microphone')) return;
      const m = a.input || {};
      if (!m.id) return none(c, 'No microphone');
      add(c, add(button(`ds-micbtn${m.muted ? ' muted' : ''}`, null, () => run(act, tile, 'audio.setMute', { target: 'input', muted: !m.muted })),
        icon(m.muted ? 'fa-solid fa-microphone-slash' : 'fa-solid fa-microphone'), h('span', '', m.muted ? 'MUTED' : 'LIVE')));
      if (p.level) add(c, slider(m.volume >= 0 ? Math.min(1, m.volume / 100) : -1, (f) => run(act, tile, 'audio.setVolume', { target: 'input', percent: Math.round(f * 100) })));
      add(c, h('div', 'ds-sub center', m.name || ''));
      errorLine(c, tile);
    },
  });

  // ------------------------------------------------------------- session

  const SESSION_ACTIONS = [
    { key: 'lock', label: 'Lock', icon: 'fa-solid fa-lock', confirm: false },
    { key: 'suspend', label: 'Suspend', icon: 'fa-solid fa-moon', confirm: true },
    { key: 'logout', label: 'Log out', icon: 'fa-solid fa-right-from-bracket', confirm: true },
    { key: 'reboot', label: 'Restart', icon: 'fa-solid fa-rotate-right', confirm: true },
    { key: 'powerOff', label: 'Power off', icon: 'fa-solid fa-power-off', confirm: true, danger: true },
  ];
  function sessionButtons(se, act, tile, keys) {
    const st = state(`ds:${tile.id}`);
    const wrap = h('div', 'ds-session');
    for (const a of SESSION_ACTIONS.filter((x) => keys.includes(x.key))) {
      const can = !se.can || !(a.key in se.can) || se.can[a.key] === 'yes' || se.can[a.key] === 'challenge';
      if (!can) continue;
      const go = () => run(act, tile, `session.${a.key}`);
      const b = a.confirm
        ? confirmButton(`ds-sbtn${a.danger ? ' danger' : ''}`, null, null, st, a.key, go)
        : button('ds-sbtn', null, go);
      add(b, add(h('span', 'sb'), icon(a.icon), h('span', 'sl', a.label)), h('span', 'sa', 'tap again'));
      add(wrap, b);
    }
    return wrap;
  }

  W.define({
    id: 'screen-lock', family: ['power', 5], name: 'Screen lock', category: 'desktop', icon: 'fa-solid fa-lock', system: ['session'],
    desc: 'Lock the screen with one tap.',
    size: { min: [2, 1], def: [2, 2], max: [6, 4] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-bigtoggle');
      const se = sys(extra, 'session');
      if (!ready(c, se, 'Session')) return;
      add(c, quick(false, 'fa-solid fa-lock', 'Lock', se.locked ? 'locked' : 'screen', () => run(act, tile, 'session.lock'), 'fill accent'));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'session-control', family: ['power', 4], name: 'Session control', category: 'desktop', icon: 'fa-solid fa-power-off', system: ['session'],
    desc: 'Lock, suspend, log out, restart and power off. Everything but lock asks for a second tap.',
    size: { min: [3, 1], def: [6, 2], max: [16, 4] },
    props: [
      { key: 'suspend', label: 'Suspend', type: 'bool', default: true },
      { key: 'logout', label: 'Log out', type: 'bool', default: true },
      { key: 'power', label: 'Restart and power off', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-sesctl');
      const se = sys(extra, 'session');
      if (!ready(c, se, 'Session')) return;
      const keys = ['lock', p.suspend && 'suspend', p.logout && 'logout', p.power && 'reboot', p.power && 'powerOff'].filter(Boolean);
      add(c, sessionButtons(se, act, tile, keys));
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'session-dashboard', name: 'Session dashboard', category: 'desktop', icon: 'fa-solid fa-user-astronaut', system: ['session'],
    desc: 'Who is logged in where: user and host, OS and kernel, uptime, session type, with lock / suspend / log out / restart / power off.',
    size: { min: [4, 2], def: [6, 4], max: [16, 6] },
    props: [{ key: 'actions', label: 'Buttons', type: 'bool', default: true }],
    render(c, { s, props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-sesdash');
      const se = sys(extra, 'session');
      add(c, head('SESSION', se && se.locked ? 'locked' : ''));
      if (!ready(c, se, 'Session')) return;
      add(c, row('ds-current', h('span', 'ds-avatar', (se.user || '?').slice(0, 1).toUpperCase()),
        add(h('div', 'grow'), h('div', 'ds-name', `${se.user || '—'}@${se.host || '—'}`),
          h('div', 'ds-sub', [se.os, se.kernel].filter(Boolean).join(' · ')))));
      const facts = h('div', 'ds-facts');
      const fact = (k, v) => add(facts, add(h('div', 'f'), h('span', 'k', k), h('span', 'v', v)));
      fact('UP', uptimeText(se.uptimeS >= 0 ? se.uptimeS : s.uptimeSec));
      fact('SESSION', `${(se.type || '').toUpperCase()}${se.remote ? ' · REMOTE' : ''}`);
      fact('DESKTOP', (se.desktop || '—').split(':').pop());
      fact('STATE', se.locked ? 'LOCKED' : se.idle ? 'IDLE' : 'ACTIVE');
      add(c, facts);
      if (p.actions) add(c, sessionButtons(se, act, tile, ['lock', 'suspend', 'logout', 'reboot', 'powerOff']));
      errorLine(c, tile);
    },
  });

  // ------------------------------------------------------------ services

  W.define({
    id: 'service-manager', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'Service manager', category: 'desktop', icon: 'fa-solid fa-gears', system: ['services'],
    desc: 'systemd services: failed ones first, then the heaviest, with memory. Restart, stop or start with a confirming second tap.',
    size: { min: [4, 2], def: [6, 5], max: [16, 6] },
    props: [
      { key: 'scope', label: 'Services', type: 'select', default: 'all', options: [['all', 'System and user'], ['system', 'System'], ['user', 'User']] },
      { key: 'show', label: 'Show', type: 'select', default: 'all', options: [['all', 'Running and failed'], ['failed', 'Failed only']] },
      { key: 'filter', label: 'Name filter', type: 'text', default: '', placeholder: 'e.g. docker' },
      { key: 'rows', label: 'Rows', type: 'number', default: 6, min: 2, max: 14 },
      { key: 'buttons', label: 'Buttons', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-services');
      const sv = sys(extra, 'services');
      const hd = head('SERVICES');
      add(c, hd);
      if (!ready(c, sv, 'Services')) return;
      add(hd, h('span', `ds-chip ${sv.failed ? 'bad' : 'good'}`, sv.failed ? `${sv.failed} FAILED` : 'ALL OK'));
      let all = [...(p.scope !== 'user' ? sv.system || [] : []), ...(p.scope !== 'system' ? sv.user || [] : [])];
      if (p.show === 'failed') all = all.filter((u) => u.active === 'failed');
      const q = String(p.filter || '').trim().toLowerCase();
      if (q) all = all.filter((u) => `${u.name} ${u.description}`.toLowerCase().includes(q));
      all.sort((a, b) => ((b.active === 'failed') - (a.active === 'failed')) || ((b.memory || 0) - (a.memory || 0)));
      const st = state(`ds:${tile.id}`);
      const l = list('services');
      for (const u of all.slice(0, p.rows)) {
        const failed = u.active === 'failed';
        const running = u.sub === 'running';
        const key = `${u.scope}:${u.name}`;
        const ctl = (what) => run(act, tile, 'services.control', { scope: u.scope, name: u.name, action: what });
        add(l, row(failed ? 'bad' : '',
          h('span', `ds-dot ${failed ? 'bad' : running ? 'good' : 'warn'}`),
          add(h('div', 'grow'), h('div', 'ds-name', u.name.replace(/\.service$/, '')),
            h('div', 'ds-sub', [u.scope === 'user' ? 'user' : '', failed ? 'failed' : u.sub, u.memory ? bytes(u.memory) : ''].filter(Boolean).join(' · '))),
          p.buttons ? add(h('span', 'ds-svcbtns'),
            confirmButton('ds-mini-btn', '↻', 'sure?', st, `restart:${key}`, () => ctl('restart')),
            running ? confirmButton('ds-mini-btn', '■', 'sure?', st, `stop:${key}`, () => ctl('stop'))
              : button('ds-mini-btn', '▶', () => ctl('start'))) : null));
      }
      if (!l.childElementCount) add(l, h('div', 'why', q ? `nothing matches “${p.filter}”` : 'nothing to show'));
      add(c, l);
      errorLine(c, tile);
    },
  });

  // ------------------------------------------------------------- devices

  function driveRows(l, drives, act, tile, max) {
    for (const d of drives.slice(0, max)) {
      const vols = d.volumes || [];
      const mounted = vols.filter((v) => (v.mounts || []).length);
      const name = d.model || d.id || 'Drive';
      const ic = d.bus === 'usb' || d.removable ? 'fa-brands fa-usb' : d.rotational ? 'fa-solid fa-hard-drive' : 'fa-solid fa-memory';
      const sub = [bytes(d.size), vols.map((v) => v.label || v.fs).filter(Boolean).slice(0, 2).join(', '),
        mounted.length ? `${mounted.length} mounted` : vols.length ? 'not mounted' : ''].filter(Boolean).join(' · ');
      const btns = h('span', 'ds-svcbtns');
      const unmounted = vols.find((v) => !(v.mounts || []).length && !v.system && v.fs && v.fs !== 'swap');
      if (unmounted) add(btns, button('ds-mini-btn wide', 'MOUNT', () => run(act, tile, 'storage.mount', { device: unmounted.device })));
      if (d.removable) add(btns, button('ds-mini-btn wide', 'EJECT', () => run(act, tile, 'storage.eject', { drive: d.id })));
      add(l, row('', icon(`${ic} ds-dim`), add(h('div', 'grow'), h('div', 'ds-name', name), h('div', 'ds-sub', sub)), btns));
    }
  }

  W.define({
    id: 'usb-devices', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'USB drives', category: 'desktop', icon: 'fa-brands fa-usb', system: ['storage'],
    desc: 'Removable drives and memory cards: mount and safely eject them.',
    size: { min: [3, 1], def: [4, 3], max: [10, 6] },
    props: [],
    render(c, { act, extra, tile }) {
      c.classList.add('w-ds', 'w-usb');
      const sg = sys(extra, 'storage');
      add(c, head('USB DRIVES'));
      if (!ready(c, sg, 'Storage')) return;
      const rem = (sg.drives || []).filter((d) => d.removable);
      if (!rem.length) return none(c, 'Nothing plugged in', 'USB sticks and cards show here');
      const l = list();
      driveRows(l, rem, act, tile, 6);
      add(c, l);
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'device-manager', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'Device manager', category: 'desktop', icon: 'fa-solid fa-hard-drive', system: ['storage', 'bluetooth'],
    desc: 'Every disk and USB drive with its volumes (mount, eject), and connected Bluetooth devices.',
    size: { min: [4, 2], def: [6, 5], max: [16, 6] },
    props: [{ key: 'bt', label: 'Bluetooth devices', type: 'bool', default: true }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-devmgr');
      const sg = sys(extra, 'storage');
      add(c, head('DEVICES'));
      if (!ready(c, sg, 'Storage')) return;
      const drives = [...(sg.drives || [])].sort((a, b) => (b.removable - a.removable));
      const l = list();
      driveRows(l, drives, act, tile, 8);
      const bt = sys(extra, 'bluetooth');
      if (p.bt && bt && bt.available !== false) {
        for (const d of (bt.devices || []).filter((x) => x.connected)) {
          add(l, row('', icon(`${BT_ICON[d.icon] || 'fa-brands fa-bluetooth-b'} ds-dim`), add(h('div', 'grow'), h('div', 'ds-name', d.name),
            h('div', 'ds-sub', `Bluetooth${d.battery >= 0 ? ` · ${d.battery}%` : ''}`))));
        }
      }
      add(c, l);
      errorLine(c, tile);
    },
  });

  W.define({
    id: 'printers', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'Printers', category: 'desktop', icon: 'fa-solid fa-print', system: ['printers'],
    desc: 'Your printers, whether they are ready, printing or offline, and the jobs waiting.',
    size: { min: [3, 1], def: [4, 3], max: [10, 6] },
    props: [],
    render(c, { extra }) {
      c.classList.add('w-ds', 'w-printers');
      const pr = sys(extra, 'printers');
      const hd = head('PRINTERS');
      add(c, hd);
      if (!ready(c, pr, 'Printing')) return;
      if (pr.jobs) add(hd, h('span', 'ds-chip warn', `${pr.jobs} QUEUED`));
      const ps = pr.printers || [];
      if (!ps.length) return none(c, 'No printers', 'add one in GNOME Settings › Printers');
      const l = list();
      for (const x of ps) {
        const tone = x.state === 'idle' ? 'good' : x.state === 'printing' ? 'warn' : 'bad';
        add(l, row('', icon('fa-solid fa-print ds-dim'), add(h('div', 'grow'), h('div', 'ds-name', `${x.name.replace(/_/g, ' ')}${x.default ? ' ★' : ''}`),
          h('div', 'ds-sub', x.message || (x.state === 'printing' ? `printing ${x.job || ''}` : x.state))), h('span', `ds-dot ${tone}`)));
      }
      add(c, l);
    },
  });

  // ------------------------------------------------------- notifications

  const URGENCY = ['low', 'normal', 'critical'];
  W.define({
    id: 'notification-center', rows: '.ds-list', fill: '.ds-list:not(.compact)', name: 'Notification center', category: 'desktop', icon: 'fa-solid fa-inbox', system: ['notifications', 'desktop'],
    desc: 'Desktop notifications with urgency colours: dismiss one with ×, clear all, and Do Not Disturb in the corner.',
    size: { min: [3, 2], def: [5, 5], max: [10, 6] },
    props: [
      { key: 'rows', label: 'Shown', type: 'number', default: 6, min: 1, max: 20 },
      { key: 'dnd', label: 'Do Not Disturb switch', type: 'bool', default: true },
      { key: 'body', label: 'Message text', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-notecenter');
      const n = extra.notes;
      const items = (n && n.notifications) || [];
      const hd = head('NOTIFICATIONS');
      if (items.length) add(hd, h('span', 'ds-chip', String(items.length)));
      const d = sys(extra, 'desktop');
      if (p.dnd && d && d.available) {
        add(hd, add(button(`ds-dndbtn${d.dnd ? ' on' : ''}`, null, () => run(act, tile, 'desktop.setDnd', { on: !d.dnd })), icon(d.dnd ? 'fa-solid fa-bell-slash' : 'fa-regular fa-bell')));
      }
      add(c, hd);
      if (n === null || n === undefined) { add(c, h('div', 'why ds-wait', 'Reading notifications…')); return; }
      if (n.active === false) return none(c, 'not listening', n.error || 'the session bus refused a monitor');
      const l = list('notes');
      for (const x of [...items].reverse().slice(0, p.rows)) {
        add(l, add(h('div', `ds-note u-${URGENCY[x.urgency] || 'normal'}`),
          add(h('div', 'top'), h('span', 'app', (x.app || 'Desktop').toUpperCase()), h('span', 'when', agoText(x.whenMs)),
            button('x', '×', () => act('notify-dismiss', x.id))),
          h('div', 'title', x.summary || ''), p.body && x.body ? h('div', 'text', x.body) : null));
      }
      if (!items.length) add(l, add(h('div', 'ds-empty'), icon('fa-regular fa-circle-check'), h('span', '', d && d.dnd ? 'Quiet: Do Not Disturb is on' : 'All caught up')));
      add(c, l);
      if (items.length) add(c, add(h('div', 'ds-actions'), button('ds-btn ghost', 'CLEAR ALL', () => act('notifications-clear'))));
      errorLine(c, tile);
    },
  });

  // ------------------------------------------------------ control center

  W.define({
    id: 'control-center', family: ['quick-settings', 1], name: 'Control center', category: 'desktop', icon: 'fa-solid fa-table-cells-large',
    system: ['network', 'bluetooth', 'desktop', 'audio', 'power'],
    desc: 'GNOME-style quick settings on the panel: Wi-Fi, Bluetooth, Do Not Disturb, Night Light, dark style, volume and the power profile.',
    size: { min: [4, 3], def: [6, 5], max: [16, 6] },
    props: [
      { key: 'volume', label: 'Volume slider', type: 'bool', default: true },
      { key: 'profile', label: 'Power profile', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-cc');
      const n = sys(extra, 'network'), b = sys(extra, 'bluetooth'), d = sys(extra, 'desktop'), a = sys(extra, 'audio'), pw = sys(extra, 'power');
      const grid = h('div', 'ds-quickgrid');
      if (n && n.available && n.wifiHardware) {
        const cur = (n.wifi || []).find((w) => w.active);
        add(grid, quick(n.wifiEnabled, 'fa-solid fa-wifi', 'Wi-Fi', n.wifiEnabled ? (cur ? cur.ssid : 'not connected') : 'off',
          () => run(act, tile, 'network.setWifiEnabled', { enabled: !n.wifiEnabled })));
      } else if (n && n.available) {
        add(grid, quick(n.state === 'connected', n.primary && n.primary.type === 'ethernet' ? 'fa-solid fa-ethernet' : 'fa-solid fa-globe', 'Network',
          n.internet === 'full' ? 'online' : n.state, () => {}, 'static'));
      }
      if (b && b.available) {
        const on = (b.devices || []).filter((x) => x.connected);
        add(grid, quick(b.powered, 'fa-brands fa-bluetooth-b', 'Bluetooth', b.powered ? (on.length ? on[0].name : 'on') : 'off',
          () => run(act, tile, 'bluetooth.setPowered', { powered: !b.powered })));
      }
      if (d && d.available) {
        add(grid, quick(d.dnd, 'fa-solid fa-bell-slash', 'Do Not Disturb', d.dnd ? 'on' : 'off', () => run(act, tile, 'desktop.setDnd', { on: !d.dnd })));
        const nl = d.nightLight || {};
        add(grid, quick(nl.enabled, 'fa-solid fa-cloud-moon', 'Night Light', nl.enabled ? (nl.active ? `${nl.current} K` : 'scheduled') : 'off',
          () => run(act, tile, 'desktop.setNightLight', { enabled: !nl.enabled })));
        add(grid, quick(d.darkStyle, 'fa-solid fa-circle-half-stroke', 'Dark style', d.darkStyle ? 'on' : 'off',
          () => run(act, tile, 'desktop.setDarkStyle', { dark: !d.darkStyle })));
      }
      if (n && n.available && (n.vpns || []).length) {
        const v = n.vpns[0];
        add(grid, quick(v.active, 'fa-solid fa-shield-halved', 'VPN', v.active ? v.name : 'off', () => run(act, tile, 'network.setVpn', { uuid: v.uuid, active: !v.active })));
      }
      if (!grid.childElementCount) {
        if ([n, b, d, a, pw].every((x) => x === undefined)) K.skeleton(c, 3);
        else none(c, 'No quick settings', 'NetworkManager, BlueZ and GNOME were not found');
      } else add(c, grid);
      if (p.volume && a && a.available && a.output && a.output.id)
        add(c, volumeRow(a.output, act, tile, { target: 'output', iconOn: 'fa-solid fa-volume-high', iconOff: 'fa-solid fa-volume-xmark', cls: 'master' }));
      if (p.profile && pw && pw.profile && pw.profile.available) add(c, profileButtons(pw.profile, act, tile));
      errorLine(c, tile);
    },
  });

  // -------------------------------------------------------- system health

  W.define({
    id: 'system-health', name: 'System health', category: 'desktop', icon: 'fa-solid fa-heart-pulse', system: ['network', 'services', 'power'],
    readings: true,
    desc: 'One light for the whole machine: the Health light\'s six checks (temperatures, memory, root disk, GPU memory, failed services) plus the internet connection and, on a laptop, the battery. Green only when every check has a reading and is normal; it says how many it could check, and a tall tile lists each one.',
    size: { min: [2, 1], def: [4, 2], max: [10, 6] },
    props: [{ key: 'reasons', label: 'List the checks (tall tile) or the problems', type: 'bool', default: true }],
    render(c, { s, props: p, extra, tile }) {
      c.classList.add('w-ds', 'w-syshealth');
      // The same evaluation as the Health light (K.health), with the desktop's
      // own checks added. A check without a reading is never counted as passed.
      const H = K.health(s, { network: sys(extra, 'network'), services: sys(extra, 'services'), power: sys(extra, 'power') }, { desktop: true });
      const tone = { normal: 'good', warning: 'warn', critical: 'bad', unknown: 'unknown' }[H.level];
      const rows = p.reasons && (tile?.h || 2) >= 3;
      add(c, add(h('div', 'ds-health-top'), h('span', `ds-orb ${tone}`),
        add(h('div', 'grow'), add(h('div', 'ds-name'), h('span', null, H.title), h('span', 'hc-cover', ` · ${H.coverage}`)),
          h('div', 'ds-sub', H.detail(rows)))));
      if (rows) add(c, K.healthRows(H, (tile?.w || 4) >= 8 ? 2 : 1));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
