// EdgeLine: the Touch page.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const TOUCH_MODES = [
  { id: 'off', label: 'Off', glyph: 'no input', icon: 'fa-solid fa-ban',
    desc: 'Digitizer disabled in xinput. The panel is display-only.' },
  { id: 'main-cursor', label: 'Main cursor', glyph: '↖ shared', icon: 'fa-solid fa-arrow-pointer',
    desc: 'Mapped to the Edge only; your pointer jumps there on touch.' },
  { id: 'own-pointer', label: 'Own pointer', glyph: '↖ + ↖ split', icon: 'fa-solid fa-clone',
    desc: 'A floating master device. Your main cursor never moves.' },
  { id: 'ripple', label: 'Ripple only', glyph: '◎ feedback', icon: 'fa-regular fa-circle-dot',
    desc: 'No pointer at all. Touches just draw a ripple on the panel.' },
];

const touchUi = { busy: false, error: '', points: new Map(), lastCal: null, lastGesture: null, gesturesOpen: false };

async function startCalibration() {
  touchUi.error = '';
  try {
    const r = await api.openCalibration();
    if (!r.ok) touchUi.error = r.error || 'could not open the calibration window';
  } catch (err) {
    touchUi.error = err.message;
  }
  render();
}

async function setTouchMode(id) {
  if (touchUi.busy) return;
  touchUi.busy = true;
  touchUi.error = '';
  render();
  try {
    state.touch = await api.call('touch.setMode', { mode: id });
  } catch (err) {
    touchUi.error = err.message;
  }
  touchUi.busy = false;
  render();
}

function modeCard(m) {
  const selected = state.touch.mode === m.id;
  // A real button: reachable with Tab and pressed with Enter or Space.
  return el('button', {
    type: 'button', 'aria-pressed': selected ? 'true' : 'false', disabled: touchUi.busy || null,
    style: 'border-radius:12px;padding:12px 14px;cursor:pointer;background:var(--card);'
         + 'font:inherit;color:inherit;text-align:left;display:block;width:100%;'
         + `border:1px solid ${selected ? 'var(--accent)' : 'var(--border)'};`
         + (touchUi.busy ? 'opacity:.6;pointer-events:none;' : ''),
    onclick: () => setTouchMode(m.id),
  },
    el('div', { style: 'display:flex;align-items:center;gap:10px' },
      el('div', {
        style: 'width:14px;height:14px;border-radius:50%;flex:none;border:2px solid '
             + (selected ? 'var(--accent)' : 'var(--line)')
             + (selected ? ';background:var(--accent)' : ''),
      }),
      icon(m.icon, 'font-size:13px;color:var(--text3)'),
      el('div', { style: 'font-size:16px;color:var(--text)' }, m.label)),
    el('div', { style: 'font-size:12.5px;line-height:1.45;color:var(--text3);margin-top:7px' }, m.desc));
}

function calibrationCard() {
  const cal = touchUi.lastCal;
  const isX11 = (state.system.sessionType || '').toLowerCase() === 'x11';
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;align-items:center;gap:14px;flex-wrap:wrap' },
    el('div', { style: 'display:flex;flex-direction:column;gap:5px;min-width:0' },
      el('div', { style: 'font-size:16px' }, 'Calibration'),
      el('div', { style: 'font-size:13px;color:var(--text3)' },
        cal
          ? `Last run: residual ${cal.rmsPx.toFixed(1)} px, worst ${cal.worstPx.toFixed(1)} px`
          : 'Tap five targets on the panel; the residual is shown before anything is written.')),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      el('div', {
        style: 'padding:4px 11px;border-radius:13px;font-size:12px;border:1px solid var(--border2);'
             + 'background:var(--sunken);color:var(--text2)',
      }, 'X11 · xinput'),
      el('div', {
        style: 'padding:4px 11px;border-radius:13px;font-size:12px;border:1px dashed var(--border2);color:var(--text4)',
      }, 'Wayland · not supported')),
    el('div', { style: 'margin-left:auto;display:flex;gap:10px;flex-wrap:wrap' },
      el('button', {
        class: 'btn btn-accent',
        disabled: !state.connected || !isX11 || !state.app.edgePresent,
        title: !state.app.edgePresent ? 'The Edge is not attached to this session' : '',
        onclick: () => startCalibration(),
      }, icon('fa-solid fa-crosshairs', 'margin-right:7px;font-size:12px'), 'Run 5-point calibration'),
      el('button', {
        class: 'btn',
        disabled: !state.connected,
        onclick: async () => {
          try { await api.call('touch.applyOutputMapping'); state.touch = await api.call('touch.state'); }
          catch (err) { touchUi.error = err.message; }
          render();
        },
      }, 'Reset matrix')),
    !isX11
      ? el('div', { style: 'flex-basis:100%' },
          unavailableNote('Touch mapping is X11 only. The transformation matrix, the '
            + 'floating-pointer modes and the raw touch reader all go through xinput and XInput2.'))
      : null);
}

function touchTestCard() {
  const points = [...touchUi.points.values()];
  const g = touchUi.lastGesture && Date.now() - touchUi.lastGesture.at < 4000 ? touchUi.lastGesture : null;
  return el('div', { class: 'card tc-test' },
    el('div', { class: 'tc-test-area' },
      el('div', { class: 'tc-test-grid' }),
      !points.length ? el('div', { class: 'tc-test-hint' }, icon('fa-regular fa-hand-pointer', 'margin-right:8px'), 'Touch the Edge: every finger shows here') : null,
      ...points.map((p, i) => el('div', {
        class: 'tc-dot', style: `left:${(p.nx * 100).toFixed(2)}%;top:${(p.ny * 100).toFixed(2)}%`,
      }, String(i + 1)))),
    el('div', { class: 'tc-test-foot mono' },
      el('span', {}, `${points.length} contact${points.length === 1 ? '' : 's'}`),
      el('span', {}, points.length ? `x ${Math.round(points[0].nx * 2560)}  y ${Math.round(points[0].ny * 720)}` : 'x —  y —'),
      el('span', { class: 'ed-spacer' }),
      g ? el('span', { class: 'tc-last' }, icon('fa-solid fa-bolt', 'margin-right:6px'), (g.name || g.gesture || 'gesture').replace(/-/g, ' ')) : null));
}

// The gestures the recogniser produces, in the order they are worth binding.
const GESTURE_NAMES = [
  'swipe-left', 'swipe-right', 'swipe-up', 'swipe-down',
  'two-finger-swipe-left', 'two-finger-swipe-right',
  'two-finger-tap', 'three-finger-tap',
  'long-press', 'pinch-in', 'pinch-out',
];

const LOCK_SIDES = ['left', 'right', 'top', 'bottom'];

// Shown before "show more". The four single-finger swipes cover most of what
// anyone binds, and listing all eleven made the page taller than the window.
const PRIMARY_GESTURES = 3;

function touchCfg() {
  return state.touchConfig || { gestures: { enabled: false, bindings: {} }, lockZone: {} };
}

async function saveTouchCfg(mutate) {
  const cfg = JSON.parse(JSON.stringify(touchCfg()));
  mutate(cfg);
  try {
    state.touchConfig = await api.call('touch.setConfig', cfg);
    touchUi.error = '';
  } catch (err) {
    touchUi.error = err.message;
  }
  render();
}

// Live when the agent reads the digitizer itself (evdev, M1), or on X11 in
// Ripple mode where the device is floated.
function touchFeaturesLive() {
  const ev = (state.touch && state.touch.evdev) || {};
  return !!ev.available || (state.touch && state.touch.mode === 'ripple' && touchIsX11());
}

function touchIsX11() {
  return (state.system.sessionType || '').toLowerCase() === 'x11';
}

function comingSoon(text) {
  return el('div', { class: 'why' }, icon('fa-solid fa-circle-info'),
    el('span', {}, text));
}

const GESTURE_ICONS = {
  'swipe-left': 'fa-solid fa-arrow-left', 'swipe-right': 'fa-solid fa-arrow-right', 'swipe-up': 'fa-solid fa-arrow-up', 'swipe-down': 'fa-solid fa-arrow-down',
  'two-finger-swipe-left': 'fa-solid fa-angles-left', 'two-finger-swipe-right': 'fa-solid fa-angles-right',
  'two-finger-tap': 'fa-solid fa-hand-peace', 'three-finger-tap': 'fa-solid fa-hand',
  'long-press': 'fa-solid fa-hand-pointer', 'pinch-in': 'fa-solid fa-down-left-and-up-right-to-center', 'pinch-out': 'fa-solid fa-up-right-and-down-left-from-center',
};
// What the panel does without any binding (see Documentation › Panel gestures).
const BUILTIN_GESTURES = [
  ['fa-solid fa-angles-left', 'Two or three fingers sideways', 'next or previous page, following the fingers'],
  ['fa-solid fa-arrow-right-to-bracket', 'Swipe in from the left edge', 'back to the page shown before'],
  ['fa-solid fa-arrow-right-from-bracket', 'Swipe in from the right edge', 'forward again'],
  ['fa-solid fa-arrow-down', 'Swipe down from the top edge', 'quick settings (swipe up to close)'],
  ['fa-solid fa-hand-pointer', 'Tap and drag', 'press buttons, drag sliders, scroll lists'],
];

function gestureRow(g, bindings, actions, on) {
  const v = bindings[g] || 'none';
  return el('div', { class: `tc-g${v !== 'none' ? ' bound' : ''}` },
    el('span', { class: 'tc-g-ic' }, icon(GESTURE_ICONS[g] || 'fa-solid fa-hand')),
    el('span', { class: 'tc-g-name' }, g.replace(/-/g, ' ')),
    el('select', {
      class: 'input tc-g-sel', 'aria-label': `Action for ${g.replace(/-/g, ' ')}`,
      disabled: !on || !state.connected || null,
      onchange: (e) => saveTouchCfg((c) => {
        c.gestures = c.gestures || {};
        c.gestures.bindings = { ...(c.gestures.bindings || {}) };
        c.gestures.bindings[g] = e.target.value;
      }),
    }, ...Object.entries(actions).map(([id, label]) => el('option', { value: id, selected: v === id || null }, label))));
}

function gesturesCard() {
  const cfg = touchCfg();
  const live = touchFeaturesLive();
  const on = live && !!(cfg.gestures && cfg.gestures.enabled);
  const bindings = (cfg.gestures && cfg.gestures.bindings) || {};
  const actions = cfg.availableActions || { none: 'do nothing' };
  return el('div', { class: `tc-gest${live ? '' : ' dim'}` },
    el('div', { class: 'card tc-builtin' },
      el('div', { class: 'card-kicker' }, 'ALWAYS ON THE PANEL'),
      ...BUILTIN_GESTURES.map(([ic, name, what]) => el('div', { class: 'tc-b' },
        el('span', { class: 'tc-g-ic' }, icon(ic)),
        el('div', {}, el('div', { class: 'tc-b-name' }, name), el('div', { class: 'tc-b-what' }, what))))),
    el('div', { class: `card tc-bind${on ? '' : ' off'}` },
      el('div', { class: 'tc-bind-head' },
        el('div', { class: 'card-kicker' }, 'YOUR BINDINGS'),
        el('span', { class: 'card-sub' }, on ? 'A binding wins over the built-in meaning.' : 'Switch gestures on to bind them to actions.')),
      el('div', { class: 'tc-g-grid' }, ...GESTURE_NAMES.map((g) => gestureRow(g, bindings, actions, on))),
      !live ? unavailableNote('Needs access to the touch controller: see Troubleshooting in Documentation.') : null));
}

function lockZoneCard() {
  const cfg = touchCfg();
  const z = cfg.lockZone || {};
  const live = touchFeaturesLive();
  const on = live && !!z.enabled;
  const effective = !!cfg.lockZoneEffective;
  const pct = Math.round((z.fraction || 0.4) * 100);
  const side = z.side || 'right';

  const band = el('div', { class: 'tc-zone' },
    on ? el('div', { class: `tc-zone-band ${side}`, style: side === 'left' || side === 'right' ? `width:${pct}%` : `height:${pct}%` }, 'ignored')
      : el('div', { class: 'tc-zone-none' }, 'The whole panel accepts touch'));
  return el('div', { class: `card tc-lock${live ? '' : ' dim'}` },
    band,
    el('div', { class: `tc-lock-ctl${on ? '' : ' off'}` },
      el('div', { class: 'seg' }, ...LOCK_SIDES.map((sd) => el('button', {
        class: `seg-btn${side === sd ? ' on' : ''}`, disabled: !on || !state.connected || null,
        onclick: () => saveTouchCfg((c) => { c.lockZone = { ...(c.lockZone || {}), side: sd, enabled: true, fraction: z.fraction || 0.4 }; }),
      }, sd[0].toUpperCase() + sd.slice(1)))),
      el('input', {
        type: 'range', min: '5', max: '90', value: String(pct), class: 'tc-lock-range', 'data-default': '40', 'aria-label': 'Size of the lock zone',
        title: 'Double-click the knob to reset', disabled: !on || !state.connected || null,
        onchange: (e) => saveTouchCfg((c) => { c.lockZone = { ...(c.lockZone || {}), enabled: true, side, fraction: Number(e.target.value) / 100 }; }),
      }),
      el('span', { class: 'mono tc-lock-pct' }, `${pct}%`)),
    !live ? unavailableNote('Needs access to the touch controller: see Troubleshooting in Documentation.') : null);
}

// Every gesture and its binding, in a dialog. The card shows only the few most
// people bind, because listing all eleven made the page taller than the window.
function gesturesModal() {
  const cfg = touchCfg();
  const on = !!(cfg.gestures && cfg.gestures.enabled);
  const bindings = (cfg.gestures && cfg.gestures.bindings) || {};
  const actions = cfg.availableActions || { none: 'do nothing' };

  const row = (g, last) => el('div', {
    style: 'display:grid;grid-template-columns:minmax(0,1fr) 210px;gap:14px;align-items:center;'
         + 'padding:9px 4px' + (last ? '' : ';border-bottom:1px solid var(--border)'),
  },
    el('div', { style: 'font-size:13.5px;color:var(--text2)' }, g.replace(/-/g, ' ')),
    el('select', {
      'aria-label': `Action for ${g.replace(/-/g, ' ')}`,
      style: 'background:var(--sunken);border:1px solid var(--border2);border-radius:12px;'
           + 'padding:4px 10px;color:var(--text3);font-family:inherit;font-size:12.5px;outline:none',
      disabled: !on || !state.connected,
      onchange: (e) => saveTouchCfg((c) => {
        c.gestures = c.gestures || {};
        c.gestures.bindings = { ...(c.gestures.bindings || {}) };
        c.gestures.bindings[g] = e.target.value;
      }),
    }, ...Object.entries(actions).map(([id, label]) =>
      el('option', { value: id, selected: (bindings[g] || 'none') === id || null }, label))));

  return el('div', {
    style: 'position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;'
         + 'justify-content:center;padding:40px;z-index:50',
    onclick: (e) => { if (e.target === e.currentTarget) { touchUi.gesturesOpen = false; render(); } },
  },
    el('div', {
      style: 'width:640px;max-width:100%;max-height:100%;background:var(--bg);'
           + 'border:1px solid var(--shell-border);border-radius:12px;overflow:hidden;'
           + 'display:flex;flex-direction:column;box-shadow:0 30px 80px rgba(0,0,0,.5)',
    },
      el('div', {
        style: 'display:flex;align-items:center;gap:12px;height:48px;background:var(--header);'
             + 'padding:0 18px;flex:none',
      },
        el('div', { style: 'font-size:14px;font-weight:500;color:var(--text)' }, 'All gestures'),
        el('div', { style: 'font-size:12px;color:var(--text4)' },
          on ? 'recognised in every touch mode' : 'gestures are off'),
        el('button', {
          style: 'margin-left:auto;width:24px;height:24px;border-radius:50%;background:var(--border);'
               + 'color:var(--text2);border:none;cursor:pointer',
          'aria-label': 'Close', title: 'Close',
          onclick: () => { touchUi.gesturesOpen = false; render(); },
        }, '✕')),

      el('div', { style: 'padding:14px 18px;overflow-y:auto' },
        ...GESTURE_NAMES.map((g, i) => row(g, i === GESTURE_NAMES.length - 1))),

      el('div', {
        style: 'padding:12px 18px;background:var(--sidebar);border-top:1px solid var(--border);'
             + 'display:flex;justify-content:flex-end',
      },
        el('button', {
          class: 'btn btn-small',
          onclick: () => { touchUi.gesturesOpen = false; render(); },
        }, 'Done'))));
}

// How touch is owned (M1). Desktop: the panel is an ordinary touchscreen,
// mapped by GNOME to the Edge. Dashboard: EdgeLine holds the digitizer
// exclusively, so nothing reaches the desktop; gestures, the lock zone and
// taps on the dashboard all come from the agent.
function ownershipCard() {
  const t = state.touch || {};
  const ev = t.evdev || {};
  const dash = t.displayMode === 'theme';
  const mode = (theme, ic, title, text) => el('button', {
    class: `card tc-mode${dash === theme ? ' on' : ''}`, 'aria-pressed': dash === theme ? 'true' : 'false',
    disabled: !state.connected || !state.app.edgePresent || null,
    onclick: async () => { if (dash === theme) return; try { await api.dashboard(theme); } catch (err) { touchUi.error = err.message; } render(); },
  },
    el('span', { class: 'tc-mode-ic' }, icon(ic)),
    el('span', { class: 'tc-mode-txt' },
      el('span', { class: 'tc-mode-title' }, title, dash === theme ? el('span', { class: 'tc-now' }, 'now') : null),
      el('span', { class: 'tc-mode-text' }, text)));
  const stat = (ok, ic, label, value) => el('div', { class: `tc-stat${ok ? ' ok' : ''}` },
    icon(ic), el('div', {}, el('div', { class: 'tc-stat-label' }, label), el('div', { class: 'tc-stat-value' }, value)));
  return el('div', {},
    el('div', { class: 'tc-modes' },
      mode(false, 'fa-solid fa-display', 'Desktop', 'The Edge is an ordinary touchscreen: tap, scroll and drag like on a phone. Touch is mapped to the Edge, so it never lands on your other monitor.'),
      mode(true, 'fa-solid fa-table-cells-large', 'Dashboard', 'Xenon-Edge owns touch: taps press dashboard buttons, gestures run their actions, the lock zone applies, and nothing reaches the desktop. If Xenon-Edge stops, touch returns to the desktop at once.')),
    el('div', { class: 'tc-stats' },
      stat(!!ev.available, 'fa-solid fa-microchip', 'Touch controller', ev.available ? `${ev.name || 'digitizer'}` : 'not found'),
      stat(!!ev.node, 'fa-solid fa-plug', 'Device', ev.node ? `${ev.node}${ev.contacts ? ` · ${ev.contacts} down` : ''}` : '—'),
      stat(t.owner === 'agent', 'fa-solid fa-hand', 'Who owns touch', t.owner === 'agent' ? 'Xenon-Edge (dashboard)' : 'the desktop'),
      stat(!!t.gnomeMapping, 'fa-solid fa-arrows-to-dot', 'Desktop mapping', t.gnomeMapping ? 'mapped to the Edge' : 'not mapped')),
    ev.error && !ev.available ? unavailableNote(ev.error) : null);
}

// The Touch test only sees contacts while subscribed; the page subscribes
// while it is open and app.js unsubscribes when it is left.
function ensureTouchSubscription() {
  if (touchUi.subscribed || !state.connected) return;
  touchUi.subscribed = true;
  api.call('touch.subscribe').catch(() => { touchUi.subscribed = false; });
}

PAGES.touch = (host) => {
  ensureTouchSubscription();
  const ev = (state.touch && state.touch.evdev) || {};
  const x11 = touchIsX11();
  const cfg = touchCfg();
  const live = touchFeaturesLive();
  const gOn = live && !!(cfg.gestures && cfg.gestures.enabled);
  const z = cfg.lockZone || {};
  const zOn = live && !!z.enabled;
  const bound = GESTURE_NAMES.filter((g) => ((cfg.gestures && cfg.gestures.bindings) || {})[g] && cfg.gestures.bindings[g] !== 'none').length;
  const sw = (on, title, fn) => el('button', { class: `toggle${on ? ' on' : ''}`, role: 'switch', 'aria-checked': on ? 'true' : 'false', title,
    disabled: !live || !state.connected || null, onclick: fn }, el('div', { class: 'knob' }));
  // patch(), not fill(): every contact on the Touch test and every reading
  // redraws this page, and a rebuilt page dropped keyboard focus each time.
  patch(host,
    pageHeadBar('Touch', ev.available ? `${(ev.node || '').replace('/dev/input/', '').toUpperCase()} · ${ev.name || 'DIGITIZER'}` : 'NO DIGITIZER',
      el('button', { class: 'btn', onclick: () => { setTab('docs'); setTimeout(() => { const d = document.getElementById('doc-gestures'); if (d) d.scrollIntoView(); }, 300); } },
        icon('fa-solid fa-book', 'margin-right:8px'), 'All gestures')),
    touchUi.error ? el('div', { class: 'banner warn', 'data-key': 'touch-error', role: 'alert', style: 'margin:0 0 12px' }, icon('fa-solid fa-triangle-exclamation'), el('span', {}, touchUi.error)) : null,
    sectionHead('Mode', { note: 'Who the Edge’s touch belongs to. Alt+` switches too.' }),
    ownershipCard(),
    sectionHead('Gestures', { count: bound || null, note: 'The panel’s own gestures, and your bindings for the rest.',
      actions: [el('span', { class: 'sec-state' }, gOn ? 'On' : 'Off'), sw(gOn, gOn ? 'Turn gestures off' : 'Recognise gestures while Xenon-Edge owns touch',
        () => saveTouchCfg((c) => { c.gestures = c.gestures || {}; c.gestures.enabled = !gOn; }))] }),
    gesturesCard(),
    el('div', { class: 'tc-two' },
      el('div', {},
        sectionHead('Lock zone', { note: 'Ignore touches that start in a band of the panel.', actions: [el('span', { class: 'sec-state' }, zOn ? 'On' : 'Off'), sw(zOn, zOn ? 'Turn the lock zone off' : 'Ignore touches that start in a band of the panel',
          () => saveTouchCfg((c) => { c.lockZone = { ...(c.lockZone || {}), enabled: !zOn, side: z.side || 'right', fraction: z.fraction || 0.4 }; }))] }),
        lockZoneCard()),
      el('div', {},
        sectionHead('Touch test', { note: 'Live contacts from the touch controller.' }),
        touchTestCard())),
    x11 ? sectionHead('X11 pointer modes') : null,
    x11 ? el('div', { style: 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px' }, ...TOUCH_MODES.map(modeCard)) : null,
    x11 ? el('div', { style: 'height:16px' }) : null,
    x11 ? calibrationCard() : null);
};
