// EdgeLine: the Settings page.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

/** One row of the settings list: label on the left, control on the right. */
function settingRow(label, control, opts = {}) {
  return el('div', {
    style: 'display:flex;justify-content:space-between;align-items:center;gap:16px;'
         + 'padding:9px 16px;font-size:13.5px;color:var(--text2);'
         + (opts.last ? '' : 'border-bottom:1px solid var(--sunken);'),
  },
    el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0' },
      el('div', {}, label),
      opts.note ? el('div', { style: 'font-size:11.5px;color:var(--text5);line-height:1.35' }, opts.note) : null),
    control);
}

const valueText = (text, colour) =>
  el('div', { style: `font-size:13px;color:${colour || 'var(--text3)'};white-space:nowrap` }, text);
const valueMono = (text) =>
  el('div', { class: 'mono', style: 'font-size:12px;color:var(--text3);white-space:nowrap' }, text);

function toggle(on, onclick, opts = {}) {
  return el('button', {
    class: `toggle${on ? ' on' : ''}${opts.lg ? ' lg' : ''}`,
    disabled: !!opts.disabled,
    onclick,
  }, el('div', { class: 'knob' }));
}

const shortcutUi = { status: null, error: '', loading: false };

function settingsListCard() {
  if (!shortcutUi.status && !shortcutUi.loading) {
    shortcutUi.loading = true;
    api.shortcutGet().then((st) => { shortcutUi.status = st; shortcutUi.loading = false; render(); })
      .catch(() => { shortcutUi.loading = false; });
  }
  const sys = state.system;
  const bus = sys.i2cBus >= 0 ? `auto (i2c-${sys.i2cBus})` : 'auto (not found)';
  const active = (typeof profileState !== 'undefined' && profileState.active) || '';

  return el('div', { class: 'card', style: 'overflow:hidden' },
    settingRow('Start on login',
      toggle(!!state.autostart, async () => {
        const r = await api.autostartSet(!state.autostart);
        if (r && r.ok) state.autostart = r.enabled;
        render();
      }),
      { note: 'Opens Xenon-Edge in the tray and starts the agent with it.' }),

    settingRow('Apply profile at startup',
      valueText(active || 'none'),
      { note: active
          ? 'The agent restores the saved touch mode. Picture values are held by the panel itself.'
          : 'Save a profile to use this.' }),

    settingRow('ddcutil path', valueMono(state.system.ddcutilPath || 'not found'),
      { note: state.system.ddcutilPath ? null : 'Picture control needs ddcutil on PATH.' }),

    settingRow('I2C bus', valueText(bus),
      { note: 'Found by matching the panel’s model string, because the bus number moves between reboots.' }),

    settingRow('Alt + ` switches desktop / dashboard',
      shortcutUi.status && shortcutUi.status.supported
        ? toggle(!!shortcutUi.status.enabled, async () => {
            const r = await api.shortcutSet(!shortcutUi.status.enabled);
            if (r && r.ok) shortcutUi.status = r;
            else shortcutUi.error = (r && r.error) || 'could not change the shortcut';
            render();
          })
        : valueText(shortcutUi.status ? 'GNOME only' : '…', 'var(--text5)'),
      { note: shortcutUi.error
          || 'A GNOME keyboard shortcut. GNOME’s own Alt+` (switch windows of an app) is moved out of the way and put back if you turn this off; Super+` still does that.',
        last: true }));
}

function updatesCard() {
  const u = state.update || { state: 'idle' };
  // Both versions, side by side. The line used to show the agent's version
  // with the interface's as a fallback, which is how a 0.4.2 agent left over
  // from before an upgrade served a 0.6.1 interface for a day without anyone
  // being able to see it. The interface replaces such an agent itself now;
  // this row is where the state is visible if that ever fails.
  const version = state.app.version || '—';
  const agentVersion = state.system.version || (state.connected ? '—' : 'not running');
  const mismatch = !!(state.connected && state.system.version && state.app.version
    && state.system.version !== state.app.version);
  const codename = state.system.codename || '';
  const available = u.state === 'available';
  const checking = u.state === 'checking';

  const badgeText = available ? 'update available' : checking ? 'checking'
    : u.state === 'failed' ? 'check failed' : 'up to date';

  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:9px' },
    el('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' },
      el('div', { class: 'card-kicker' }, 'UPDATES'),
      el('div', {
        style: 'font-size:11.5px;padding:2px 9px;border-radius:11px;'
             + (available
                 ? 'background:var(--accent);color:var(--on-accent)'
                 : 'border:1px solid var(--border2);color:var(--text3)'),
      }, badgeText),
      el('div', { style: 'margin-left:auto;font-size:12px;color:var(--text5)' },
        checking ? 'contacting release feed…' : u.error ? u.error : '')),

    el('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap' },
      el('div', { style: 'display:flex;flex-direction:column;gap:5px;min-width:0' },
        el('div', { style: 'font-size:14px' },
          `Xenon-Edge ${version} `,
          codename ? el('span', { style: 'color:var(--text3)' }, `“${codename}”`) : null),
        el('div', { class: 'card-sub' },
          available ? `${u.version} is available` : 'the newest stable release'),
        el('div', { class: 'mono', style: `font-size:12px;color:${mismatch ? '#f99b11' : 'var(--text4)'}` },
          mismatch
            ? `interface ${version} · agent ${agentVersion}: the agent serving the panel is another version; quit Xenon-Edge from the tray and start it again`
            : `interface ${version} · agent ${agentVersion}`)),
      el('div', { style: 'margin-left:auto;display:flex;align-items:center;gap:12px' },
        el('button', {
          class: `btn btn-small${available ? ' btn-accent' : ''}`,
          disabled: !state.connected || checking,
          onclick: () => {
            if (available && u.url) { api.openExternal(u.url); return; }
            state.update = { state: 'checking' };
            render();
            api.call('updates.check', { manual: true }).catch(() => {});
          },
        }, icon('fa-solid fa-arrows-rotate', 'margin-right:7px;font-size:12px'),
           available ? 'Open release' : checking ? 'Checking…' : 'Check for updates'))),

    available && u.version
      ? el('div', { style: 'border-top:1px solid var(--border);padding-top:12px;display:flex;flex-direction:column;gap:7px' },
          el('div', { style: 'font-size:13px;color:var(--text3)' }, `${u.version} — release notes`),
          el('div', { style: 'font-size:12px;color:var(--text5)' },
            'Install it the way you installed this one.'))
      : null,

    el('div', { style: 'border-top:1px solid var(--border);padding-top:12px;display:flex;align-items:center;gap:16px' },
      el('div', { style: 'font-size:14px;color:var(--text2)' }, 'Check automatically on launch'),
      el('div', { style: 'margin-left:auto' },
        toggle(state.system.updatesEnabled !== false, async () => {
          try {
            await api.call('updates.settings', { enabled: !(state.system.updatesEnabled !== false) });
            await refreshAll();
          } catch { /* ignore */ }
        }, { lg: true, disabled: !state.connected })),
      el('div', { style: 'font-size:11.5px;color:var(--text5);flex-basis:100%' },
        'One request to github.com a day. Nothing is downloaded or installed.')));
}

function configCard() {
  const sys = state.system;
  return el('div', {
    class: 'card',
    style: 'border-style:dashed;border-color:var(--border2);padding:var(--card-pad);display:flex;flex-direction:column;gap:6px',
  },
    el('div', { class: 'card-kicker' }, 'CONFIG'),
    el('div', { class: 'mono', style: 'font-size:12.5px;line-height:1.6;color:var(--text3);word-break:break-all' },
      el('div', {}, sys.configPath || '—'),
      el('div', {}, sys.profilesPath || '—'),
      el('div', {}, sys.hidLog || '—')));
}

// Where the dashboard goes: the Edge, any other monitor (whole, or a 32:9
// strip at its top or bottom) or a normal window. For setups without an
// Edge, and for ones with more screens than one.
const screenUi = { data: null, loading: false };
function loadPanelScreen() {
  if (screenUi.loading) return;
  screenUi.loading = true;
  api.panelScreenGet().then((d) => { screenUi.data = d; screenUi.loading = false; render(); }).catch(() => { screenUi.loading = false; });
}
function setPanelScreen(patch) {
  api.panelScreenSet(patch).then((panel) => { if (panel) state.app.panel = panel; screenUi.data = null; loadPanelScreen(); }).catch(() => {});
}
function panelScreenCard() {
  if (!screenUi.data) { loadPanelScreen(); return el('div', { class: 'card', style: 'padding:var(--card-pad)' }, el('div', { class: 'card-sub' }, 'Looking at your screens…')); }
  const { prefs, displays, panel } = screenUi.data;
  const auto = !prefs.screen || prefs.screen === 'auto';
  const chosen = displays.find((d) => d.id === prefs.screen);
  const area = auto ? null : prefs.area || 'full';
  const shape = (w, h) => { const k = Math.min(150 / w, 34 / h); return el('div', { style: `width:${Math.round(w * k)}px;height:${Math.round(h * k)}px` }); };
  const screenBtn = (id, title, sub, on, w, h) => el('button', { class: `ps-screen${on ? ' on' : ''}`, onclick: () => setPanelScreen({ screen: id }) },
    el('div', { class: 'ps-shape' }, w ? shape(w, h) : el('i', { class: 'fa-solid fa-wand-magic-sparkles', style: 'font-size:22px;color:var(--accent)' })),
    el('b', {}, title), el('span', {}, sub));
  const areaBtn = (id, label, mini, disabled) => el('button', {
    class: `ps-area${area === id ? ' on' : ''}`, disabled: disabled || null, onclick: () => setPanelScreen({ area: id }),
  }, el('div', { class: 'ps-mini' }, el('i', { style: mini })), label);
  const where = !panel ? 'No screen found.'
    : panel.isEdge && panel.area === 'full' ? 'The dashboard fills the XENEON EDGE, and touch belongs to it while it shows.'
    : panel.area === 'window' ? `The dashboard opens as a normal window${panel.isEdge ? ' on the Edge' : ` on ${panel.label}`}: move it, resize it, put it on any screen.`
    : `The dashboard covers ${panel.area === 'full' ? 'all of' : `a ${panel.width}×${panel.height} strip at the ${panel.area} of`} ${panel.isEdge ? 'the Edge' : panel.label}. The mouse works on it as usual.`;
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:14px' },
    el('div', {},
      el('div', { class: 'card-title' }, 'Dashboard screen'),
      el('div', { class: 'card-sub' }, 'No XENEON EDGE? Any monitor can show the dashboard: a small bar display, a second monitor, a strip of your main one, or a window.')),
    el('div', { class: 'ps-grid' },
      screenBtn('auto', 'Automatic', 'the XENEON EDGE when connected, else a window on the main screen', auto),
      displays.map((d) => screenBtn(d.id, d.edge ? 'XENEON EDGE' : d.label, `${d.width}×${d.height}${d.primary ? ' · main screen' : ''}`, !auto && prefs.screen === d.id, d.width, d.height))),
    !auto && chosen ? el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      el('div', { style: 'font-size:12px;color:var(--text4);text-transform:uppercase;letter-spacing:.06em' }, 'Use'),
      el('div', { class: 'ps-areas' },
        areaBtn('full', 'Whole screen', 'inset:2px'),
        areaBtn('bottom', 'Strip at the bottom', 'left:2px;right:2px;bottom:2px;height:9px'),
        areaBtn('top', 'Strip at the top', 'left:2px;right:2px;top:2px;height:9px'),
        areaBtn('window', 'A window', 'left:14px;right:14px;top:9px;bottom:9px'))) : null,
    (auto ? panel && panel.area === 'window' : area === 'window')
      ? settingRow('Keep the window above other windows', toggle(!!prefs.onTop, () => setPanelScreen({ onTop: !prefs.onTop })), { last: true }) : null,
    el('div', { style: 'display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text3)' },
      el('span', { class: `home-dot ${panel ? 'ok' : 'bad'}` }), where));
}

PAGES.settings = (host) => {
  fill(host,
    pageHead('Settings'),
    panelScreenCard(),
    el('div', { style: 'height:var(--gap-section)' }),
    settingsListCard(),
    el('div', { style: 'height:var(--gap-section)' }),
    updatesCard(),
    el('div', { style: 'height:var(--gap-section)' }),
    themeCard(),
    el('div', { style: 'height:var(--gap-section)' }),
    configCard());
};
