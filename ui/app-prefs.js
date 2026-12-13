// Xenon-Edge: interface-wide settings (the Settings page), and their checks.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const APP_PREFS_DEFAULTS = Object.freeze({
  accent: '', zoom: 100, compactSidebar: false, reduceMotion: false,
  startHidden: false, openDashboardAtStart: false, closeAction: 'tray', startPage: 'home',
  // At start: 'desktop', 'dashboard' or 'last' (as it was left; lastDashboard).
  startMode: '', lastDashboard: false,
  rotateSec: 0, idleDimMin: 0, idleDimLevel: 35, nightDim: false, nightFrom: '22:00', nightTo: '07:00', nightLevel: 55,
  pixelShift: false, hideCursor: false, shadeGear: false, tapSound: false, tapVolume: 40, tapDetails: true, holdArrange: true,
  // The panel's orientation: 'auto' (follow the screen), 'landscape' or 'portrait'.
  panelOrientation: 'auto',
  // Animated page backgrounds: 'on', 'battery' (still on battery power) or 'off' (always still).
  bgMotion: 'battery',
  // Interface language: 'en' (default) or 'ro'.
  language: 'en',
  // Settings › Default apps: .desktop ids for the launcher ('' = the system's own).
  fileManager: '', terminal: '',
  // Microphone muted, on the panel: 'off', 'pill' (a pill at the top) or 'full' (a banner across it).
  muteIndicator: 'pill',
  // Switch the panel's page by the app in front: off unless turned on.
  // pageRules: [{ app: 'steam', page: 'gaming', on: true }]; first match wins.
  pageRulesPauseUntil: 0, pageRulesOn: false, pageRulesBack: true, pageRules: [],
});

function clampNum(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : undefined;
}
const hhmm = (v) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(v));
  return m && +m[1] < 24 && +m[2] < 60 ? String(v) : undefined;
};
// A rule returns the cleaned value, or undefined to keep the old one.
const RULES = {
  accent: (v) => (v === '' || /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : undefined),
  zoom: (v) => clampNum(v, 70, 160),
  idleDimLevel: (v) => clampNum(v, 5, 90),
  nightLevel: (v) => clampNum(v, 5, 90),
  rotateSec: (v) => clampNum(v, 0, 3600),
  idleDimMin: (v) => clampNum(v, 0, 240),
  tapVolume: (v) => clampNum(v, 0, 100),
  closeAction: (v) => (v === 'quit' || v === 'tray' ? v : undefined),
  startMode: (v) => (['desktop', 'dashboard', 'last'].includes(v) ? v : undefined),
  startPage: (v) => (/^[a-z]{2,20}$/.test(String(v)) ? String(v) : undefined),
  panelOrientation: (v) => (['auto', 'landscape', 'portrait'].includes(v) ? v : undefined),
  bgMotion: (v) => (['on', 'battery', 'off'].includes(v) ? v : undefined),
  language: (v) => (['en', 'ro'].includes(v) ? v : undefined),
  muteIndicator: (v) => (['off', 'pill', 'full'].includes(v) ? v : undefined),
  pageRulesPauseUntil: (v) => clampNum(v, 0, Number.MAX_SAFE_INTEGER),
  pageRules: (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object').slice(0, 30).map((r) => ({
    app: typeof r.app === 'string' ? r.app.trim().slice(0, 60) : '',
    page: typeof r.page === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(r.page) ? r.page : '',
    on: r.on !== false,
  })) : undefined),
  fileManager: (v) => (v === '' || /^[A-Za-z0-9._-]{1,120}\.desktop$/.test(String(v)) ? String(v) : undefined),
  terminal: (v) => (v === '' || /^[A-Za-z0-9._-]{1,120}\.desktop$/.test(String(v)) ? String(v) : undefined),
  nightFrom: hhmm,
  nightTo: hhmm,
};

/** `current` with the valid keys of `patch` applied; unknown keys and bad values are dropped. */
function mergeAppPrefs(current, patch) {
  const next = { ...APP_PREFS_DEFAULTS, ...(current || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    if (!Object.prototype.hasOwnProperty.call(APP_PREFS_DEFAULTS, k)) continue;
    const rule = RULES[k];
    const val = rule ? rule(v) : typeof APP_PREFS_DEFAULTS[k] === 'boolean' ? !!v : undefined;
    if (val !== undefined) next[k] = val;
  }
  return next;
}

// What the panel shows when Xenon-Edge starts. Unless the user picked
// Desktop or Dashboard, it is whatever it showed when Xenon-Edge last exited
// (lastDashboard is saved on every switch). Settings saved before the policy
// existed may only have openDashboardAtStart.
function startModeOf(p) { return p.startMode || (p.openDashboardAtStart ? 'dashboard' : 'last'); }
function startsInDashboard(p) {
  const mode = startModeOf(p);
  return mode === 'dashboard' || (mode === 'last' && !!p.lastDashboard);
}

module.exports = { APP_PREFS_DEFAULTS, mergeAppPrefs, startsInDashboard, startModeOf };
