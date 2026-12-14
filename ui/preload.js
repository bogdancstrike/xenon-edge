// EdgeLine UI: the entire surface the renderer is allowed to touch.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The renderer runs sandboxed with no Node. Everything it can do is listed
// here, and every hardware operation goes through one generic `call`, so
// adding an agent method needs no change on this side.
'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('edgeline', {
  // Agent RPC. Rejects with the agent's own message on failure.
  call: (method, params) => ipcRenderer.invoke('rpc', method, params || {}),
  systemWatch: (domains) => ipcRenderer.invoke('system-watch', domains || []),

  // Connection state, and a subscription for changes to it.
  connected: () => ipcRenderer.invoke('agent-connected'),
  startAgent: () => ipcRenderer.invoke('agent-start'),
  onStatus: (cb) => ipcRenderer.on('agent-status', (_e, st) => cb(st)),

  // Unsolicited agent events: ddc, ddcLog, device, touch, touch.point,
  // sensors, update.
  onEvent: (cb) => ipcRenderer.on('agent-event', (_e, msg) => cb(msg)),

  // Chrome for the frameless window the design draws itself.
  windowAction: (action) => ipcRenderer.invoke('window-action', action),
  trayHost: () => ipcRenderer.invoke('tray-host'),

  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Windows that live on the panel itself.
  autostartGet: () => ipcRenderer.invoke('autostart-get'),
  autostartSet: (on) => ipcRenderer.invoke('autostart-set', on),
  deviceLabelGet: () => ipcRenderer.invoke('device-label-get'),
  deviceLabelSet: (label) => ipcRenderer.invoke('device-label-set', label),
  dashboard: (on) => ipcRenderer.invoke('dashboard', on),
  shortcutGet: () => ipcRenderer.invoke('shortcut-get'),
  weather: (q) => ipcRenderer.invoke('weather', q),
  feed: (name, params) => ipcRenderer.invoke('feed', name, params),
  launch: (spec) => ipcRenderer.invoke('launch', spec),
  appsList: () => ipcRenderer.invoke('apps-list'),
  launcherIcon: (key) => ipcRenderer.invoke('launcher-icon', key),
  launcherApprove: (spec) => ipcRenderer.invoke('launcher-approve', spec),
  launcherApproved: (spec) => ipcRenderer.invoke('launcher-approved', spec),
  httpRequest: (spec) => ipcRenderer.invoke('http-request', spec),
  httpApprove: (spec) => ipcRenderer.invoke('http-approve', spec),
  httpApproved: (spec) => ipcRenderer.invoke('http-approved', spec),
  launcherPickScript: () => ipcRenderer.invoke('launcher-pick-script'),
  launcherPickDir: (start) => ipcRenderer.invoke('launcher-pick-dir', start),
  bookmarkSources: () => ipcRenderer.invoke('bookmark-sources'),
  bookmarksRead: (id) => ipcRenderer.invoke('bookmarks-read', id),
  shortcutSet: (on) => ipcRenderer.invoke('shortcut-set', on),
  dashboardState: () => ipcRenderer.invoke('dashboard-state'),
  // The panel says which way it is laid out; the control window hears it.
  panelOrientation: (o) => ipcRenderer.send('panel-orientation', o),
  onPanelOrientation: (cb) => ipcRenderer.on('panel-orientation', (_e, v) => cb(v)),
  // Visualizer tiles: ask for the sound (output or mic) and hear its bands.
  audioLevels: (id, on, source) => ipcRenderer.send('audio-levels-want', { id, on, source }),
  onAudioLevels: (cb) => ipcRenderer.on('audio-levels', (_e, m) => cb(m)),
  // Clipboard history (off until turned on): get, enable, pause, copy, fav, delete…
  clip: (op, args) => ipcRenderer.invoke('clip-op', { ...(args || {}), op }),
  onClipboard: (cb) => ipcRenderer.on('clipboard', (_e, v) => cb(v)),
  // Page rules: which rule holds the panel now.
  resetAppPrefs: () => ipcRenderer.invoke('app-prefs-reset'),
  pageRulesStatus: () => ipcRenderer.invoke('page-rules-status'),
  // Voice notes: get, start, stop, cancel, delete, rename.
  voice: (op, args) => ipcRenderer.invoke('voice-op', { ...(args || {}), op }),
  onVoiceNotes: (cb) => ipcRenderer.on('voice-notes', (_e, v) => cb(v)),
  dashboardLayout: (layout) => ipcRenderer.invoke('dashboard-layout', layout),
  openCalibration: () => ipcRenderer.invoke('open-calibration'),
  closeCalibration: () => ipcRenderer.invoke('close-calibration'),
  ripple: (on) => ipcRenderer.invoke('ripple', on),
  edgeDisplay: () => ipcRenderer.invoke('edge-display'),
  appInfo: () => ipcRenderer.invoke('app-info'),
  // Interface-wide settings (Settings page); every window gets changes.
  appPrefsGet: () => ipcRenderer.invoke('app-prefs-get'),
  defaultApps: () => ipcRenderer.invoke('default-apps'),
  mediaList: () => ipcRenderer.invoke('media-list'),
  mediaAdd: (opts) => ipcRenderer.invoke('media-add', opts || {}),
  mediaRemove: (name) => ipcRenderer.invoke('media-remove', name),
  mediaOpenFolder: () => ipcRenderer.invoke('media-open-folder'),
  appPrefsSet: (patch) => ipcRenderer.invoke('app-prefs-set', patch),
  onAppPrefs: (cb) => ipcRenderer.on('app-prefs', (_e, v) => cb(v)),
  settingsExport: (options) => ipcRenderer.invoke('settings-export', options),
  settingsExportPreview: () => ipcRenderer.invoke('settings-export-preview'),
  diagnosticsRun: () => ipcRenderer.invoke('diagnostics-run'),
  diagnosticsCopy: () => ipcRenderer.invoke('diagnostics-copy'),
  diagnosticsSave: () => ipcRenderer.invoke('diagnostics-save'),
  settingsInspect: (password) => ipcRenderer.invoke('settings-inspect', password),
  settingsImport: (id, sections) => ipcRenderer.invoke('settings-import', id, sections),
  skinExport: (doc, name) => ipcRenderer.invoke('skin-export', doc, name),
  skinImport: () => ipcRenderer.invoke('skin-import'),
  openConfigFolder: () => ipcRenderer.invoke('open-config-folder'),
  // The desktop switched between light and dark.
  onSystemTheme: (cb) => ipcRenderer.on('system-theme', (_e, v) => cb(v)),
  // Displays added, removed or resized.
  onDisplaysChanged: (cb) => ipcRenderer.on('displays-changed', (_e, v) => cb(v)),
  // Plugins: the list, importing (control window only), and tile requests.
  pluginsList: () => ipcRenderer.invoke('plugins-list'),
  pluginPick: (kind) => ipcRenderer.invoke('plugin-pick', kind),
  pluginInspect: (src) => ipcRenderer.invoke('plugin-inspect', src),
  pluginInstall: (token, grants) => ipcRenderer.invoke('plugin-install', token, grants),
  pluginUninstall: (id) => ipcRenderer.invoke('plugin-uninstall', id),
  pluginEnable: (id, on) => ipcRenderer.invoke('plugin-enable', id, on),
  pluginGrant: (id, key, on) => ipcRenderer.invoke('plugin-grant', id, key, on),
  pluginRescan: () => ipcRenderer.invoke('plugin-rescan'),
  pluginDisable: (id) => ipcRenderer.invoke('plugin-disable', id),
  pluginLogs: (id) => ipcRenderer.invoke('plugin-logs', id),
  pluginOpenFolder: () => ipcRenderer.invoke('plugin-open-folder'),
  providerState: (topic) => ipcRenderer.invoke('provider-state', topic),
  onProviderTopic: (cb) => ipcRenderer.on('provider-topic', (_e, m) => cb(m)),
  onPluginStorage: (cb) => ipcRenderer.on('plugin-storage', (_e, m) => cb(m)),
  serviceConfig: (name) => ipcRenderer.invoke('service-config', name),
  serviceState: (name) => ipcRenderer.invoke('service-state', name),
  serviceSetup: (name, cfg) => ipcRenderer.invoke('service-setup', name, cfg),
  serviceAct: (name, action, params) => ipcRenderer.invoke('service-act', name, action, params),
  discordConfig: () => ipcRenderer.invoke('discord-config'),
  discordSetup: (cfg) => ipcRenderer.invoke('discord-setup', cfg),
  discordAct: (action, params) => ipcRenderer.invoke('discord-act', action, params),
  codenotchAct: (action, params) => ipcRenderer.invoke('codenotch-act', action, params),
  codenotchPrefs: () => ipcRenderer.invoke('codenotch-prefs'),
  companionState: () => ipcRenderer.invoke('companion-state'),
  companionEnable: () => ipcRenderer.invoke('companion-enable'),
  pluginRpc: (id, tile, op, args) => ipcRenderer.invoke('plugin-rpc', id, tile, op, args),
  onPluginsChanged: (cb) => ipcRenderer.on('plugins-changed', (_e, list) => cb(list)),
  // A dropped file's path on disk (File.path is gone in sandboxed renderers).
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  // The dashboard panel window opened or closed.
  onDashboardStatus: (cb) => ipcRenderer.on('dashboard-status', (_e, v) => cb(v)),
  // The page menu on the panel (Alt+` held): shown/hidden by main, closed here.
  onPageMenu: (cb) => ipcRenderer.on('page-menu', (_e, v) => cb(v)),
  pageMenuClosed: () => ipcRenderer.send('page-menu-closed'),
  pageMenu: (on) => ipcRenderer.invoke('page-menu', on),
  // Pet: the pet window's side (boot, shape, status, saves; incoming config,
  // commands, cursor), the dashboard's side (the pet's box, where taps are the
  // pet's) and the Pet page's side (read, change, command, status).
  petBoot: () => ipcRenderer.invoke('pet-boot'),
  petShape: (rects) => ipcRenderer.send('pet-shape', rects),
  petStatus: (st) => ipcRenderer.send('pet-status', st),
  petSave: (st) => ipcRenderer.send('pet-save', st),
  onPetConfig: (cb) => ipcRenderer.on('pet-config', (_e, v) => cb(v)),
  onPetCommand: (cb) => ipcRenderer.on('pet-command', (_e, v) => cb(v)),
  onPetPointer: (cb) => ipcRenderer.on('pet-pointer', (_e, v) => cb(v)),
  onPetRect: (cb) => ipcRenderer.on('pet-rect', (_e, v) => cb(v)),
  // Dashboard window only: replay a touch contact as real pointer input.
  injectPointer: (p) => ipcRenderer.send('dash-pointer', p),
  // Which screen (and which part of it) shows the dashboard.
  panelScreenGet: () => ipcRenderer.invoke('panel-screen-get'),
  panelScreenSet: (v) => ipcRenderer.invoke('panel-screen-set', v),
  petGet: () => ipcRenderer.invoke('pet-get'),
  petSet: (cfg) => ipcRenderer.invoke('pet-set', cfg),
  panelQuick: (op, arg) => ipcRenderer.invoke('panel-quick', op, arg),
  onOpenTab: (cb) => ipcRenderer.on('open-tab', (_e, tab) => cb(tab)),
  petCommand: (name, arg) => ipcRenderer.invoke('pet-command', name, arg),
  petPhoto: () => ipcRenderer.invoke('pet-photo'),
  petPhotoSave: (dataUrl) => ipcRenderer.invoke('pet-photo-save', dataUrl),
  petPhotoShow: (file) => ipcRenderer.invoke('pet-photo-show', file),
  onPetStatus: (cb) => ipcRenderer.on('pet-status', (_e, v) => cb(v)),
});
