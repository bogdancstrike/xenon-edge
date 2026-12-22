// EdgeLine: the Picture page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every control here is built from what the panel reports, not from the
// mockup. The mockup drew a sharpness range of 0..10, four colour presets and a
// USB-C/HDMI input pair; this panel's maximum sharpness is 4, it offers seven
// presets, and its input list contains no USB-C at all. Anything the panel does
// not advertise is rendered disabled with the reason attached rather than
// hidden, so the window stays a truthful picture of the hardware.
'use strict';

// What a double-click on a slider's knob restores (slider-reset.js). The
// panel does not report factory values over DDC, so these are the usual MCCS
// mid-points, as a fraction of each control's own maximum. Gain at full scale
// is neutral (no channel attenuated).
const SLIDER_DEFAULTS = {
  0x10: 0.8,   // backlight
  0x12: 0.5,   // contrast
  0x87: 0.5,   // sharpness
  0x16: 1, 0x18: 1, 0x1a: 1,   // RGB gain
};
const SCREEN_DEFAULTS = { brightness: 50 };
const vcpDefault = (code, max) =>
  SLIDER_DEFAULTS[code] === undefined ? null : String(Math.round(SLIDER_DEFAULTS[code] * max));

const VCP = {
  BACKLIGHT: 0x10, CONTRAST: 0x12, PRESET: 0x14,
  GAIN_R: 0x16, GAIN_G: 0x18, GAIN_B: 0x1a,
  SHARPNESS: 0x87, INPUT: 0x60, POWER: 0xd6,
};

// The preset that unlocks per-channel gain. On this panel that is "User 1";
// the mockup called the same idea "Custom".
const USER_PRESET_LABEL = /^user/i;

// Writes are debounced so a slider drag issues one setvcp on release rather
// than one per pixel. The agent also coalesces per code, so this is belt and
// braces, but it keeps the i2c bus quiet during a drag.
const WRITE_DEBOUNCE_MS = 250;
const pendingWrites = new Map();

function writeVcp(code, value) {
  clearTimeout(pendingWrites.get(code));
  pendingWrites.set(code, setTimeout(async () => {
    pendingWrites.delete(code);
    try {
      await api.call('ddc.set', { code, value });
    } catch (err) {
      state.ddc.log = [...(state.ddc.log || []), `set ${code.toString(16)}: ${err.message}`].slice(-40);
      render();
    }
  }, WRITE_DEBOUNCE_MS));
}

// Brightness is not a VCP code: the panel keeps it on its HID channel (it is
// iCUE's "Brightness", separate from the backlight), so it has its own path.
let pendingScreen = null;

function writeScreen(field, value) {
  clearTimeout(pendingScreen);
  pendingScreen = setTimeout(async () => {
    pendingScreen = null;
    try {
      state.screen = await api.call('screen.set', { field, value });
    } catch (err) {
      state.ddc.log = [...(state.ddc.log || []), `set ${field}: ${err.message}`].slice(-40);
    }
    render();
  }, WRITE_DEBOUNCE_MS);
}

function screenSliderRow(label, field) {
  const scr = state.screen || {};
  const ok = !!scr.available;
  const value = ok ? scr[field] : 0;

  const out = el('div', {
    class: 'mono',
    style: 'font-size:13px;color:var(--text3);text-align:right',
  }, ok ? String(value) : '—');

  const input = el('input', {
    type: 'range', min: 0, max: '100', value: String(value),
    style: 'width:100%', 'aria-label': label,
    'data-default': SCREEN_DEFAULTS[field] === undefined ? null : String(SCREEN_DEFAULTS[field]),
    title: ok ? 'Double-click the knob to reset' : (scr.error || 'The panel\'s HID interface is not available'),
    disabled: !ok,
    oninput: (e) => { live(out).textContent = e.target.value; },
    onchange: (e) => writeScreen(field, Number(e.target.value)),
  });

  return el('div', { style: 'display:grid;grid-template-columns:minmax(70px,96px) minmax(0,1fr) 40px;align-items:center;gap:16px' },
    el('div', { style: 'font-size:14px;color:var(--text2)' }, label),
    input,
    out);
}

/** Slider row: label, range, live value. Disabled when the panel lacks it. */
function sliderRow(label, code, opts = {}) {
  const v = vcp(code);
  const f = feature(code);
  const supported = !!f || !!v;
  const max = v && v.max > 0 ? v.max : (opts.fallbackMax || 100);
  const value = v ? v.value : 0;

  const out = el('div', {
    class: 'mono',
    style: 'font-size:13px;color:var(--text3);text-align:right',
  }, supported ? String(value) : '—');

  const input = el('input', {
    type: 'range', min: 0, max: String(max), value: String(value),
    style: 'width:100%', 'aria-label': label,
    'data-default': vcpDefault(code, max),
    title: 'Double-click the knob to reset',
    disabled: !supported || !state.ddc.ready,
    oninput: (e) => { live(out).textContent = e.target.value; },
    onchange: (e) => writeVcp(code, Number(e.target.value)),
  });

  return el('div', { style: 'display:grid;grid-template-columns:minmax(70px,96px) minmax(0,1fr) 40px;align-items:center;gap:16px' },
    el('div', { style: 'font-size:14px;color:var(--text2)' }, label),
    input,
    out);
}

function slidersCard() {
  const sharp = feature(VCP.SHARPNESS);
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:12px' },
    sliderRow('Backlight', VCP.BACKLIGHT),
    screenSliderRow('Brightness', 'brightness'),
    sliderRow('Contrast', VCP.CONTRAST),
    sharp || vcp(VCP.SHARPNESS)
      ? sliderRow('Sharpness', VCP.SHARPNESS, { fallbackMax: 4 })
      : el('div', {},
          sliderRow('Sharpness', VCP.SHARPNESS),
          unavailableNote('This panel does not advertise sharpness (VCP 0x87).')));
}

function presetRow() {
  const f = feature(VCP.PRESET);
  const cur = vcp(VCP.PRESET);
  if (!f || !f.values.length) {
    return el('div', { style: 'display:flex;flex-direction:column;gap:6px' },
      el('div', { style: 'display:flex;align-items:center;gap:14px' },
        el('div', { style: 'font-size:14px;color:var(--text2);width:96px;flex:none' }, 'Preset'),
        el('div', { class: 'card-sub' }, 'not available')),
      unavailableNote('This panel does not advertise colour presets (VCP 0x14).'));
  }
  return el('div', { style: 'display:flex;align-items:center;gap:14px;flex-wrap:wrap' },
    el('div', { style: 'font-size:14px;color:var(--text2);width:96px;flex:none' }, 'Preset'),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      ...f.values.map((v) => el('button', {
        class: `chip${cur && cur.value === v.code ? ' on' : ''}`,
        disabled: !state.ddc.ready,
        onclick: () => writeVcp(VCP.PRESET, v.code),
      }, v.label))));
}

function gainCard() {
  const f = feature(VCP.PRESET);
  const cur = vcp(VCP.PRESET);
  const curLabel = f && cur ? (f.values.find((v) => v.code === cur.value) || {}).label || '' : '';
  // Gain is only writable under the user preset; every other preset drives the
  // channels itself and a write would be silently overridden.
  // A measured ICC profile carries its own calibration curves; letting gain be
  // dragged underneath it would silently invalidate them.
  const iccLocked = !!(state.color && state.color.calibrated);
  const unlocked = USER_PRESET_LABEL.test(curLabel) && !iccLocked;
  const userPreset = f ? f.values.find((v) => USER_PRESET_LABEL.test(v.label)) : null;

  const channels = [
    ['R', VCP.GAIN_R, '#c7162b'],
    ['G', VCP.GAIN_G, '#0e8420'],
    ['B', VCP.GAIN_B, '#2e7cbb'],
  ];

  return el('div', {
    class: 'card',
    style: `padding:var(--card-pad);display:flex;flex-direction:column;gap:9px;opacity:${unlocked ? 1 : 0.45}`,
  },
    el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline' },
      el('div', { style: 'font-size:14px;color:var(--text2)' }, 'RGB gain'),
      el('div', { style: 'font-size:12px;color:var(--text4)' },
        unlocked ? 'editable'
          : iccLocked ? 'locked by the bound ICC profile'
          : `enabled by the ${userPreset ? userPreset.label : 'user'} preset`)),
    ...channels.map(([name, code, colour]) => {
      const v = vcp(code);
      const max = v && v.max > 0 ? v.max : 255;
      const value = v ? v.value : 0;
      // Some monitors report a current value above their own maximum.
      const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
      const out = el('div', { class: 'mono', style: 'font-size:13px;color:var(--text3);text-align:right' },
        v ? String(value) : '—');
      return el('div', { style: 'display:grid;grid-template-columns:18px 1fr 40px;align-items:center;gap:14px' },
        el('div', { class: 'mono rgb-letter', style: `font-size:13px;color:${colour}` }, name),
        unlocked
          ? el('input', {
              type: 'range', min: 0, max: String(max), value: String(value),
              style: 'width:100%', 'aria-label': `${name} gain`,
              'data-default': vcpDefault(code, max),
              title: 'Double-click the knob to reset',
              disabled: !state.ddc.ready,
              oninput: (e) => { live(out).textContent = e.target.value; },
              onchange: (e) => writeVcp(code, Number(e.target.value)),
            })
          : el('div', { style: 'height:6px;border-radius:3px;background:var(--border2)' },
              el('div', { style: `width:${pct}%;height:6px;border-radius:3px;background:${colour}` })),
        out);
    }));
}

// The Edge has two video inputs, but its scaler reports the generic MCCS list.
// USB-C video is DisplayPort Alt Mode, which the firmware calls DisplayPort-1
// (0x0f): measured on the reference unit connected by USB-C only, where
// getvcp 60 answers 0x0f and Mutter shows the panel on a DP connector. HDMI
// is assumed to be HDMI-1 (0x11), the scaler's only other socket in use.
const EDGE_INPUTS = [
  { code: 0x0f, label: 'USB-C', sub: 'DisplayPort Alt Mode' },
  { code: 0x11, label: 'HDMI', sub: 'HDMI-1' },
];
let showAllInputCodes = false;

function inputSourceRow() {
  const f = feature(VCP.INPUT);
  const cur = vcp(VCP.INPUT);
  const body = [
    el('div', { style: 'font-size:14px;color:var(--text2)' }, 'Input source'),
    el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text4)' }, 'VCP 60'),
  ];
  const chip = (code, label, title) => el('button', {
    class: `chip${cur && cur.value === code ? ' on' : ''}`,
    style: 'padding:5px 13px;border-radius:14px;font-size:12.5px',
    title,
    disabled: !state.ddc.ready,
    onclick: () => writeVcp(VCP.INPUT, code),
  }, label);
  let extra = null;
  // Another monitor: its own list as it reports it (the Edge's socket names
  // and its phantom codes are the Edge's).
  const onEdge = !state.ddc.monitor || state.ddc.monitor.edge;
  if (f && f.values.length && !onEdge) {
    body.push(el('div', { style: 'margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
      ...f.values.map((v) => chip(v.code, v.label, `Input code 0x${v.code.toString(16).padStart(2, '0')}`))));
  } else if (f && f.values.length) {
    const offered = new Set(f.values.map((v) => v.code));
    const physical = EDGE_INPUTS.filter((i) => offered.has(i.code));
    const phantom = f.values.filter((v) => !EDGE_INPUTS.some((i) => i.code === v.code));
    const curPhantom = cur && phantom.find((v) => v.code === cur.value);
    body.push(el('div', { style: 'margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
      ...physical.map((i) => chip(i.code, i.label, `${i.sub} (scaler code 0x${i.code.toString(16).padStart(2, '0')})`)),
      // If the panel is somehow on a code it has no socket for, show it rather
      // than leaving no chip selected.
      curPhantom && !showAllInputCodes ? chip(curPhantom.code, curPhantom.label, 'Current scaler input') : null,
      phantom.length
        ? el('button', {
            class: 'chip',
            style: 'padding:5px 10px;border-radius:14px;font-size:12px;opacity:.7',
            title: 'The scaler also lists inputs this panel does not have',
            onclick: () => { showAllInputCodes = !showAllInputCodes; render(); },
          }, showAllInputCodes ? 'Hide other codes' : `+${phantom.length} codes`)
        : null));
    if (showAllInputCodes && phantom.length) {
      extra = el('div', { style: 'flex-basis:100%;display:flex;flex-direction:column;gap:8px' },
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end' },
          ...phantom.map((v) => chip(v.code, v.label, `Scaler code 0x${v.code.toString(16).padStart(2, '0')}`))),
        // The panel lists inputs it plainly does not have, so say so rather than
        // letting someone switch the display to a dead DVI socket and wonder why.
        unavailableNote('These come from the scaler\'s generic list; the Edge has no such sockets. Switching to one blanks the panel until you switch back.'));
    }
  } else {
    body.push(el('div', { style: 'margin-left:auto', class: 'card-sub' }, 'not available'));
  }
  return el('div', { class: 'card', style: 'padding:var(--xk-pad);display:flex;align-items:center;gap:12px;flex-wrap:wrap' },
    ...body, extra);
}

function actionRow() {
  const power = vcp(VCP.POWER);
  const blanked = power ? power.value !== 1 : false;
  const canBlank = !!feature(VCP.POWER) || !!power;
  const canReset = !!feature(0x04) || !!feature(0x05) || !!feature(0x08);

  return el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
    el('button', {
      class: `btn${blanked ? ' btn-accent' : ''}`,
      disabled: !canBlank || !state.ddc.ready,
      onclick: () => writeVcp(VCP.POWER, blanked ? 0x01 : 0x05),
    }, icon('fa-regular fa-eye-slash', 'margin-right:7px;font-size:12px'),
       blanked ? 'Unblank panel' : 'Blank panel'),
    el('button', {
      class: 'btn',
      disabled: !canReset || !state.ddc.ready,
      onclick: () => api.call('ddc.restoreDefaults', { scope: 'factory' }).catch(() => {}),
    }, icon('fa-solid fa-rotate-left', 'margin-right:7px;font-size:12px'), 'Reset to defaults'),
    el('div', { style: 'margin-left:auto;font-size:12px;color:var(--text5)' },
      'writes debounced on release'));
}

// ---------------------------------------------------------------- right rail

// The owner's own name for this panel, loaded once. The Edge cannot say which
// one it is (the black and white models are identical over USB, DDC and HID),
// so this is typed rather than detected.
const deviceUi = { label: '', loaded: false };

// Which monitor the controls drive: setups with ordinary monitors, or with
// the Edge and others. Automatic is the Edge, else the first one found.
const monitorUi = { list: null, loading: false, key: null };
function loadMonitors() {
  if (monitorUi.loading || !state.connected) return;
  monitorUi.loading = true;
  api.call('ddc.monitors').then((r) => { monitorUi.list = r; monitorUi.loading = false; render(); })
    .catch(() => { monitorUi.loading = false; });
}
function monitorCard() {
  const curKey = state.ddc.monitor ? state.ddc.monitor.key : '';
  if (!monitorUi.list || monitorUi.key !== curKey) { monitorUi.key = curKey; loadMonitors(); }
  const r = monitorUi.list || { monitors: [], target: '' };
  if (r.monitors.length < 2 && !(r.monitors.length === 1 && !r.monitors[0].edge)) return null;
  const pick = (key) => {
    api.call('ddc.target', { key }).then((d) => { state.ddc = d; monitorUi.list = null; render(); }).catch(() => {});
  };
  const row = (key, title, sub, on, ic) => el('button', {
    class: `mon-row${on ? ' on' : ''}`, onclick: () => pick(key),
  }, icon(ic), el('div', { class: 'mon-text' }, el('div', { class: 'mon-title' }, title), el('div', { class: 'mon-sub' }, sub)),
    on ? icon('fa-solid fa-check mon-check') : null);
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:8px' },
    el('div', { class: 'card-kicker' }, 'MONITOR'),
    el('div', { class: 'mon-list' },
      row('', 'Automatic', 'the XENEON EDGE when connected, else the first monitor', !r.target, 'fa-solid fa-wand-magic-sparkles'),
      r.monitors.map((m) => row(m.key, m.edge ? 'XENEON EDGE' : (m.model || m.connector),
        [m.mfg, m.connector, `i2c-${m.bus}`].filter(Boolean).join(' · '), r.target === m.key,
        m.edge ? 'fa-solid fa-ruler-horizontal' : 'fa-solid fa-desktop'))),
    el('div', { style: 'font-size:11.5px;color:var(--text5);line-height:1.45' },
      'Brightness, contrast, colour, input, auto brightness and profiles all act on the monitor in use: ',
      el('b', {}, state.ddc.monitor ? (state.ddc.monitor.edge ? 'XENEON EDGE' : state.ddc.monitor.model) : 'none'), '.'));
}

function genericMonitorCard(m) {
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:8px' },
    el('div', { class: 'card-kicker' }, 'DEVICE'),
    el('div', { class: 'mon-hero' }, icon('fa-solid fa-desktop')),
    el('div', { class: 'card-title' }, m.model || 'Monitor'),
    el('div', { style: 'font-size:12px;color:var(--text4)' },
      [m.mfg, m.connector, state.ddc.model ? `MCCS ${state.ddc.mccs || '?'}` : ''].filter(Boolean).join(' · ')));
}

function deviceCard() {
  if (state.ddc.monitor && !state.ddc.monitor.edge) return genericMonitorCard(state.ddc.monitor);
  const edge = state.app.edgePresent;
  if (!deviceUi.loaded) {
    deviceUi.loaded = true;
    api.deviceLabelGet().then((l) => { deviceUi.label = l || ''; render(); }).catch(() => {});
  }
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:8px' },
    el('div', { class: 'card-kicker' }, 'DEVICE'),
    el('div', { style: 'border-radius:8px;background:radial-gradient(120% 100% at 50% 40%,var(--sel) 0%,var(--card) 70%);padding:6px 4px' },
      el('img', { src: '../assets/img/xeneon-edge.png', alt: 'Corsair Xeneon Edge',
                  style: 'width:100%;display:block' })),
    el('div', { style: 'display:flex;flex-direction:column;gap:5px' },
      el('div', { class: 'card-title' },
        deviceUi.label ? `Corsair Xeneon Edge · ${deviceUi.label}` : 'Corsair Xeneon Edge'),
      el('div', { style: 'font-size:12px;color:var(--text4)' },
        edge ? '2560 × 720 · 14.5″ · attached' : '2560 × 720 · 14.5″ · not attached'),
      el('input', {
        type: 'text', value: deviceUi.label, maxlength: '40', spellcheck: 'false',
        'aria-label': 'Label for this panel',
        placeholder: 'Label this panel, e.g. Black or White',
        title: 'The black and white models are identical over USB, so this is yours to set',
        style: 'margin-top:4px;background:var(--sunken);border:1px solid var(--border2);border-radius:8px;'
             + 'padding:5px 9px;color:var(--text);font-family:inherit;font-size:12.5px;outline:none',
        onchange: async (e) => {
          try { deviceUi.label = await api.deviceLabelSet(e.target.value); } catch (err) { notSaved(err); }
          render();
        },
      })));
}

function ddcLogCard() {
  const lines = (state.ddc.log || []).slice(-6);
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:7px' },
    el('div', { class: 'card-kicker' }, 'DDC LOG'),
    el('div', { class: 'mono', style: 'font-size:11.5px;line-height:1.9;color:var(--text3);word-break:break-all' },
      ...(lines.length
        ? lines.map((l) => el('div', {
            style: /fail|error|unparsed|refus/i.test(l) ? 'color:#f99b11' : '',
          }, l))
        : [el('div', { style: 'color:var(--text5)' }, 'nothing yet')])));
}

function rulesCard() {
  const r = state.rules || {};
  const count = (r.rules || []).length;
  const focused = r.focused || {};
  const summary = count
    ? (r.rules.slice(0, 2)
        .map((x) => `${x.app || x.pattern} → ${x.profile}`)
        .join(' · ') + (count > 2 ? ` · +${count - 2} more` : ''))
    : 'No rules yet.';

  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:6px' },
    el('div', { style: 'display:flex;align-items:baseline;gap:10px' },
      el('div', { class: 'card-title' }, 'Per-app rules'),
      el('div', {
        style: 'margin-left:auto;font-size:11.5px;padding:2px 9px;border-radius:11px;'
             + (r.enabled ? 'background:var(--accent);color:var(--on-accent)'
                          : 'border:1px solid var(--border2);color:var(--text3)'),
      }, r.enabled ? 'on' : 'off')),
    el('div', { class: 'card-sub' }, summary),
    focused.valid
      ? el('div', { class: 'mono', style: 'font-size:11px;color:var(--text5)' },
          `focused: ${focused.wmClassFull}`)
      : null,
    el('button', {
      class: 'link-btn', disabled: !state.connected || null,
      onclick: () => { if (state.connected) openRulesModal(); },
    }, 'Edit rules ›'));
}

function iccCard() {
  const c = state.color || {};
  if (!c.available) {
    return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:6px' },
      el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline' },
        el('div', { class: 'card-title' }, 'ICC profile'),
        el('div', { style: 'font-size:12.5px;color:var(--text4)' }, 'colord')),
      unavailableNote(c.reason || 'colord is not available.'));
  }
  const name = (c.defaultProfile || '').split('/').pop() || 'none';
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:6px' },
    el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:10px' },
      el('div', { class: 'card-title' }, 'ICC profile'),
      el('div', { style: 'font-size:12.5px;color:var(--text4)' }, 'colord')),
    el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text3);word-break:break-all' }, name),
    el('div', { style: 'font-size:12px;color:var(--text4)' },
      c.calibrated
        ? 'A measured profile is bound, so gain is locked to protect it.'
        // colord gives every display an automatic EDID profile. Calling that a
        // calibration would lock the gain sliders on a panel nobody measured.
        : 'Automatic EDID profile, not a calibration. Gain stays editable.'));
}

PAGES.picture = (host) => {
  const left = el('div', { style: 'min-width:0;display:flex;flex-direction:column;gap:var(--gap-section)' },
    slidersCard(),
    presetRow(),
    gainCard(),
    el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' },
      rulesCard(), iccCard()),
    inputSourceRow(),
    actionRow());

  const right = el('div', { style: 'display:flex;flex-direction:column;gap:var(--gap-section)' },
    monitorCard(),
    deviceCard(),
    ddcLogCard(),
    autoBrightnessCard());

  // patch(), not fill(): the DDC log and readings change this page while it
  // is open, and a rebuilt page dropped keyboard focus and the slider in hand.
  patch(host,
    pageHead('Picture', 'DDC/CI'),
    !state.ddc.ready
      ? el('div', { class: 'banner warn', 'data-key': 'ddc-warn', role: 'status', style: 'margin:0 0 20px' },
          icon('fa-solid fa-triangle-exclamation'),
          el('span', {}, state.connected
            ? (state.ddc.message || 'looking for the panel on DDC…')
            : 'The agent is not running, so nothing here can reach the panel.'))
      : null,
    el('div', { style: 'display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:18px;align-items:start' },
      left, right));
};
