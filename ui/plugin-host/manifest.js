// EdgeLine: plugin manifests (v1) and the iCUE widget translation.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One normalised shape comes out of both an EdgeLine manifest.json and an
// iCUE widget (its manifest.json plus the x-icue-property meta tags in its
// HTML), so the registry, the editor and the stage never care where a plugin
// came from. Validation is strict about anything security relevant (ids,
// paths, permissions) and lenient about cosmetics.
'use strict';

const ID_RE = /^[a-z0-9][a-z0-9.-]{1,62}[a-z0-9]$/;
const VERSION_RE = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/;
const CATEGORIES = ['system', 'media', 'productivity', 'social', 'gaming', 'dev', 'tools', 'info', 'controls', 'time'];
const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'image', 'sensor'];

// Topics a plugin may subscribe to, and actions it may call. Anything not
// listed here cannot be granted, whatever a manifest says.
const TOPICS = {
  sensors: 'Read system sensors (CPU, GPU, memory, disks, network, temperatures)',
  media: 'See what is playing (title, artist, player)',
  notifications: 'Read desktop notifications',
  processes: 'See the busiest processes',
  pages: 'See the panel pages',
  display: 'Read the panel picture settings',
  discord: 'See your Discord call, servers and notifications (from the Discord app on this computer)',
  codenotch: 'See your AI allowances, sessions, weather and system meters (from the Codenotch worker)',
  spotify: 'See your Spotify extras: liked songs, queue, playlists and devices (through your Spotify login)',
  slack: 'See your Slack status, presence, Do Not Disturb, mentions and unread messages (through your Slack sign-in)',
  youtube: 'See your YouTube playlists and whether you liked the song playing (through your Google sign-in)',
  docker: 'See your Docker containers, images, volumes, networks, events, logs and their live usage (from the local Docker daemon)',
  // The desktop integrations (the agent's <domain>.getStatus; docs/DBUS.md).
  'system.network': 'See the network: connection, Wi-Fi name and signal, IP addresses, nearby Wi-Fi and VPNs',
  'system.power': 'See the battery, the power profile and wireless devices\' batteries',
  'system.bluetooth': 'See Bluetooth: on or off, and your paired devices',
  'system.audio': 'See the speakers, microphones and the volume of each app',
  'system.services': 'See this computer\'s services (systemd), failed ones included',
  'system.storage': 'See disks and USB drives and where they are mounted',
  'system.session': 'See who is logged in, the computer\'s name, the system and uptime',
  'system.desktop': 'See Do Not Disturb, Night Light and the dark style',
  'system.printers': 'See your printers and their queues',
};
const ACTIONS = {
  'media.control': 'Control playback (play, pause, next, previous)',
  'pages.activate': 'Switch the page on the panel',
  'ddc.set': 'Change the panel picture (brightness, contrast)',
  'notifications.clear': 'Clear desktop notifications',
  'profiles.apply': 'Apply a saved profile',
  'mode.toggle': 'Switch between Desktop and Dashboard mode',
  'discord.control': 'Control Discord: mute, deafen, volumes, join and leave voice, open channels',
  'codenotch.control': 'Change Codenotch: refresh, auto-continue a session, providers, widgets and weather place',
  'spotify.control': 'Change Spotify: like songs, play playlists, skip in the queue, move playback to a device',
  'slack.control': 'Change Slack: set your status, away or active, pause notifications, open conversations',
  'youtube.control': 'Like or dislike songs on YouTube and open your playlists in YouTube Music',
  'docker.control': 'Control Docker: start, stop, restart, pause and resume containers and Compose projects, pull images, remove unused images, save logs',
  'system.network.control': 'Change the network: Wi-Fi on or off, join or leave networks, switch VPNs',
  'system.power.control': 'Change the power profile',
  'system.bluetooth.control': 'Turn Bluetooth on or off and connect or disconnect devices',
  'system.audio.control': 'Change volumes, mute, and pick the speakers and microphone',
  'system.services.control': 'Start, stop and restart services (system ones ask for your password)',
  'system.storage.control': 'Mount, unmount and eject drives',
  'system.session.control': 'Lock the screen, suspend, log out, restart or power off this computer',
  'system.desktop.control': 'Change Do Not Disturb, Night Light and the dark style',
};
// Permission types that exist in the spec but have no implementation yet are
// reported as unavailable rather than silently granted.
const PERMISSION_TYPES = ['topic', 'action', 'url', 'localhost', 'secrets', 'storage', 'notifications', 'clipboard',
  'exec', 'file', 'folder', 'input.inject', 'touch.raw'];
const NOT_YET = new Set(['exec', 'file', 'folder', 'input.inject', 'touch.raw', 'clipboard']);

function describePermission(p) {
  switch (p.type) {
    case 'topic': return TOPICS[p.name] || `Read "${p.name}"`;
    case 'action': return ACTIONS[p.name] || `Run "${p.name}"`;
    case 'url': return `Connect to ${p.scheme ? `${p.scheme}://` : ''}${p.domain}${p.port ? `:${p.port}` : ''}`;
    case 'localhost': return `Connect to a service on this computer (port ${p.port})`;
    case 'secrets': return `Store a secret called "${p.name}" in the keyring (the plugin can never read it back)`;
    case 'storage': return `Keep up to ${p.mb || 1} MB of its own data`;
    case 'notifications': return 'Show notifications';
    case 'clipboard': return 'Read and write the clipboard';
    case 'exec': return `Run: ${p.command}`;
    case 'file': return `Read the file ${p.path}`;
    case 'folder': return `Read files in ${p.path}`;
    case 'input.inject': return 'Type and press keys for you';
    case 'touch.raw': return 'See raw touches on the panel';
    default: return p.type;
  }
}

// The key a grant is stored under, e.g. "url:api.example.com:443".
function permissionKey(p) {
  switch (p.type) {
    case 'topic': case 'action': case 'secrets': return `${p.type}:${p.name}`;
    case 'url': return `url:${p.domain}${p.port ? `:${p.port}` : ''}`;
    case 'localhost': return `url:localhost:${p.port}`;
    case 'exec': return `exec:${p.command}`;
    case 'file': case 'folder': return `${p.type}:${p.path}`;
    default: return p.type;
  }
}

function normaliseOptions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((o) => {
    if (Array.isArray(o)) return [String(o[0]), String(o[1] ?? o[0])];
    if (o && typeof o === 'object') return [String(o.key ?? o.value), String(o.value ?? o.label ?? o.key)];
    return [String(o), String(o)];
  });
}

function normaliseProp(p, errors, where) {
  if (!p || typeof p !== 'object' || !/^[A-Za-z_][\w-]{0,63}$/.test(p.key || '')) {
    errors.push(`${where}: a setting needs a key made of letters, digits, _ or -`);
    return null;
  }
  if (p.key.startsWith('_')) { errors.push(`${where}: "${p.key}" starts with _, which is reserved for tile looks`); return null; }
  // The schema's names (int, string, enum, list) map onto the editor's.
  const ALIAS = { int: 'number', string: 'text', enum: 'select', list: 'textarea', 'secret-ref': 'text' };
  const type = PROP_TYPES.includes(p.type) ? p.type : (ALIAS[p.type] || 'text');
  const out = { key: p.key, label: String(p.label || p.key).slice(0, 80), type };
  if (p.group) out.group = String(p.group).slice(0, 60);
  if (type === 'select') out.options = normaliseOptions(p.options || p.values);
  if (type === 'number' || type === 'range') {
    for (const k of ['min', 'max', 'step']) if (Number.isFinite(Number(p[k])) && p[k] !== '') out[k] = Number(p[k]);
    if (p.unit) out.unit = String(p.unit).slice(0, 12);
  }
  out.default = p.default !== undefined ? p.default
    : type === 'bool' ? false : type === 'number' || type === 'range' ? (out.min ?? 0)
      : type === 'select' ? (out.options[0] || [''])[0] : type === 'sensor' ? 'auto' : '';
  if (p.expr) out.expr = String(p.expr);
  return out;
}

const SLOT_SIZES = { S: [4, 2], M: [8, 3], L: [8, 6], XL: [16, 6] };

function sizeFrom(m) {
  const clamp = (a, fb) => (Array.isArray(a) && a.length === 2 && a.every((n) => Number.isInteger(n) && n >= 1 && n <= 16)
    ? a : fb);
  if (m.size && typeof m.size === 'object') {
    const min = clamp(m.size.min, [2, 2]);
    const max = clamp(m.size.max, [16, 6]);
    const def = clamp(m.size.def, min);
    return { min, def, max };
  }
  const slots = (m.slots && m.slots.landscape) || null;
  if (Array.isArray(slots) && slots.length) {
    const s = slots.map((k) => SLOT_SIZES[k]).filter(Boolean);
    if (s.length) {
      const area = (a) => a[0] * a[1];
      s.sort((a, b) => area(a) - area(b));
      return { min: [Math.min(...s.map((a) => a[0])), Math.min(...s.map((a) => a[1]))], def: s[0], max: [16, 6] };
    }
  }
  return { min: [2, 2], def: [6, 3], max: [16, 6] };
}

// Validates and normalises an EdgeLine manifest. hasFile(path) checks the
// package for referenced files. Returns { manifest, errors, warnings }.
function validate(m, hasFile = () => true) {
  const errors = [];
  const warnings = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { manifest: null, errors: ['manifest.json is not a JSON object'], warnings };
  const id = String(m.id || '');
  if (!ID_RE.test(id)) errors.push('id must be 3 to 64 characters of a-z, 0-9, . and -, like "com.example.weather"');
  if (id === 'kit') errors.push('id "kit" is reserved');
  if (!m.name || typeof m.name !== 'string') errors.push('name is required');
  if (!VERSION_RE.test(String(m.version || ''))) errors.push('version must look like 1.0.0');
  if (m.api !== undefined && String(m.api) !== '1') errors.push(`api "${m.api}" is not supported (this EdgeLine speaks api 1)`);
  const entry = String(m.entry || 'index.html');
  if (!/\.html?$/.test(entry) || !hasFile(entry)) errors.push(`entry file "${entry}" is missing`);
  if (m.icon && !hasFile(m.icon)) warnings.push(`icon "${m.icon}" is missing; a generic icon is used`);
  let category = String(m.category || 'tools');
  if (!CATEGORIES.includes(category)) { warnings.push(`unknown category "${category}", shown under Plugins`); category = 'tools'; }

  const props = [];
  const seen = new Set();
  (Array.isArray(m.props) ? m.props : []).forEach((p, i) => {
    const n = normaliseProp(p, errors, `props[${i}]`);
    if (!n) return;
    if (seen.has(n.key)) { errors.push(`props: "${n.key}" appears twice`); return; }
    seen.add(n.key);
    props.push(n);
  });

  const permissions = [];
  (Array.isArray(m.permissions) ? m.permissions : []).forEach((p, i) => {
    if (!p || !PERMISSION_TYPES.includes(p.type)) { errors.push(`permissions[${i}]: unknown type "${p && p.type}"`); return; }
    const q = { type: p.type };
    if (['topic', 'action', 'secrets'].includes(p.type)) {
      q.name = String(p.name || '');
      if (!q.name) { errors.push(`permissions[${i}]: ${p.type} needs a name`); return; }
      if (p.type === 'topic' && !TOPICS[q.name]) { errors.push(`permissions[${i}]: there is no topic "${q.name}"`); return; }
      if (p.type === 'action' && !ACTIONS[q.name]) { errors.push(`permissions[${i}]: there is no action "${q.name}"`); return; }
    } else if (p.type === 'url') {
      q.domain = String(p.domain || '').toLowerCase();
      if (!/^(\*\.)?[a-z0-9.-]+$/.test(q.domain)) { errors.push(`permissions[${i}]: url needs a domain like api.example.com`); return; }
      if (p.port !== undefined) q.port = Number(p.port);
      if (p.scheme) q.scheme = String(p.scheme);
    } else if (p.type === 'localhost') {
      q.port = Number(p.port);
      if (!Number.isInteger(q.port) || q.port < 1 || q.port > 65535) { errors.push(`permissions[${i}]: localhost needs a port`); return; }
    } else if (p.type === 'storage') {
      q.mb = Math.max(1, Math.min(50, Number(p.mb) || 1));
    } else if (p.type === 'exec') q.command = Array.isArray(p.command) ? p.command.join(' ') : String(p.command || '');
    else if (p.type === 'file' || p.type === 'folder') q.path = String(p.path || '');
    if (p.reason) q.reason = String(p.reason).slice(0, 200);
    q.label = describePermission(q);
    q.key = permissionKey(q);
    q.available = !NOT_YET.has(q.type);
    if (!q.available) warnings.push(`"${q.label}" is not available in this version of EdgeLine and will be refused`);
    permissions.push(q);
  });

  // More than one widget from one plugin: each is a view of the same page
  // (the tile tells the plugin which, as the "view" setting), with its own
  // name, size, the settings it shows and their defaults.
  const widgets = [];
  if (m.widgets !== undefined && !Array.isArray(m.widgets)) errors.push('widgets: must be a list');
  (Array.isArray(m.widgets) ? m.widgets : []).slice(0, 16).forEach((w, i) => {
    const wid = String((w && w.id) || '');
    if (!/^[a-z0-9-]{1,24}$/.test(wid)) { errors.push(`widgets[${i}]: the id must be 1-24 lowercase letters, digits or dashes`); return; }
    if (widgets.some((x) => x.id === wid)) { errors.push(`widgets[${i}]: "${wid}" appears twice`); return; }
    const known = (k) => props.some((p) => p.key === k);
    const out = { id: wid, name: String(w.name || wid).slice(0, 60), description: String(w.description || '').slice(0, 300), size: sizeFrom(w.size ? w : m) };
    if (w.icon) out.icon = String(w.icon).slice(0, 60);
    if (Array.isArray(w.props)) out.props = w.props.map(String).filter(known);
    if (w.defaults && typeof w.defaults === 'object') out.defaults = Object.fromEntries(Object.entries(w.defaults).filter(([k]) => known(k)));
    widgets.push(out);
  });

  const manifest = {
    id, name: String(m.name || id).slice(0, 60), version: String(m.version || '0.0.0'),
    description: String(m.description || '').slice(0, 400), author: String(m.author || '').slice(0, 80),
    license: String(m.license || ''), homepage: /^https?:\/\//.test(m.homepage || '') ? m.homepage : '',
    category, entry, icon: m.icon && hasFile(m.icon) ? String(m.icon) : '',
    size: sizeFrom(m), props, permissions, kind: m.kind === 'icue' ? 'icue' : 'edgeline',
    live: m.live !== false,
    // "plugin": every tile of the plugin shares one store (a notebook shown
    // in several tiles); default "tile": each tile has its own.
    storageScope: m.storage && m.storage.scope === 'plugin' ? 'plugin' : 'tile',
    widgets,
  };
  if (m.icue) manifest.icue = m.icue;
  return { manifest, errors, warnings };
}

// ------------------------------------------------------------------- iCUE

function attrs(tag) {
  const out = {};
  const re = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[4];
  return out;
}

const decode = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// tr('Text') → the English translation (or the text itself).
function untr(s, t = {}) {
  return String(s ?? '').replace(/tr\(\s*'([^']*)'\s*\)|tr\(\s*"([^"]*)"\s*\)/g, (_, a, b) => t[a ?? b] ?? (a ?? b));
}

// A JS literal iCUE would evaluate: true, 12, 'text'. Anything else is an
// expression the shim evaluates inside the widget's own sandbox.
function literal(raw) {
  if (raw == null) return { value: undefined };
  const s = String(raw).trim();
  if (s === 'true' || s === 'false') return { value: s === 'true' };
  if (/^-?\d+(\.\d+)?$/.test(s)) return { value: Number(s) };
  const m = /^'(.*)'$/s.exec(s) || /^"(.*)"$/s.exec(s);
  if (m) return { value: m[1] };
  return { value: undefined, expr: s };
}

function looseJson(s, t) {
  const text = untr(decode(s), t);
  try { return JSON.parse(text); } catch { /* single-quoted JS */ }
  try { return JSON.parse(text.replace(/'/g, '"')); } catch { return null; }
}

const ICUE_TYPES = {
  switch: 'bool', checkbox: 'bool', slider: 'range', textfield: 'text', 'text-field': 'text', color: 'color',
  combobox: 'select', 'tab-buttons': 'select', 'media-selector': 'image', 'sensors-combobox': 'sensor',
};

// Reads the settings an iCUE widget declares in its HTML.
function icueProps(html, t) {
  const props = [];
  const groupOf = {};
  const groupRank = {};
  const g = /<script[^>]*id=["']x-icue-groups["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (g) {
    const groups = looseJson(g[1], t);
    if (Array.isArray(groups)) {
      for (const grp of groups) {
        if (grp && Array.isArray(grp.properties)) {
          for (const k of grp.properties) { groupOf[k] = untr(grp.title, t); groupRank[k] = Object.keys(groupRank).length; }
        }
      }
    }
  }
  const re = /<meta\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const a = attrs(m[0]);
    if ((a.name || '').toLowerCase() !== 'x-icue-property' || !a.content) continue;
    const icueType = (a['data-type'] || 'textfield').toLowerCase();
    const type = ICUE_TYPES[icueType] || 'text';
    const lit = literal(a['data-default'] !== undefined ? decode(a['data-default']) : undefined);
    const p = { key: a.content, label: untr(decode(a['data-label'] || a.content), t), type, icueType };
    if (groupOf[a.content]) p.group = groupOf[a.content];
    if (type === 'select') {
      const values = looseJson(a['data-values'] || '[]', t) || [];
      p.options = normaliseOptions(values);
    }
    if (type === 'range') {
      for (const k of ['min', 'max', 'step']) if (a[`data-${k}`] !== undefined) p[k] = Number(a[`data-${k}`]);
      if (a['data-unit-label']) p.unit = String(literal(decode(a['data-unit-label'])).value ?? '');
    }
    if (lit.value !== undefined) p.default = type === 'color' ? normaliseColor(lit.value) : lit.value;
    if (lit.expr) p.expr = lit.expr;
    props.push(p);
  }
  // In the order of the widget's groups, so each heading appears once.
  const rank = (p) => (p.key in groupRank ? groupRank[p.key] : 1e6);
  return props.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([p]) => p);
}

function normaliseColor(v) {
  const s = String(v || '');
  if (/^#[0-9a-f]{8}$/i.test(s)) return `#${s.slice(3)}`;
  return s;
}

// Providers iCUE widgets may require, and what EdgeLine offers for each.
const ICUE_PROVIDERS = {
  sensorsdataprovider: { ok: true, label: 'Sensors', note: 'from EdgeLine\'s sensors (CPU, GPU, memory, disks, fans where the board reports them)' },
  mediadataprovider: { ok: true, label: 'Media', note: 'now playing from MPRIS players (Spotify, browsers, VLC…)' },
  notificationsprovider: { ok: true, label: 'Notifications', note: 'the number of desktop notifications waiting (the panel keeps the latest 20)' },
};

function icueProvider(spec) {
  const [full, label] = String(spec).split(':');
  const name = String(full).split('.').pop().toLowerCase();
  const known = ICUE_PROVIDERS[name];
  return { id: name, label: label || name, ok: !!(known && known.ok), note: known ? known.note : 'no Linux equivalent; the widget shows its own fallback' };
}

// Turns an unpacked iCUE widget into an EdgeLine manifest (before validate).
function fromIcue(im, html, translations) {
  const t = (translations && translations.en && translations.en.translation) || {};
  const devices = Array.isArray(im.supported_devices) ? im.supported_devices : [];
  const supported = devices.some((d) => d && d.type === 'dashboard_lcd');
  const providers = (Array.isArray(im.required_plugins) ? im.required_plugins : []).map(icueProvider);
  const perms = [];
  for (const p of Array.isArray(im.permissions) ? im.permissions : []) {
    if (p && p.type === 'url' && p.domain) perms.push({ type: 'url', domain: p.domain, port: p.port });
  }
  if (providers.some((p) => p.id === 'sensorsdataprovider')) perms.push({ type: 'topic', name: 'sensors' });
  if (providers.some((p) => p.id === 'mediadataprovider')) perms.push({ type: 'topic', name: 'media' }, { type: 'action', name: 'media.control' });
  if (providers.some((p) => p.id === 'notificationsprovider')) perms.push({ type: 'topic', name: 'notifications' });
  const platforms = (Array.isArray(im.os) ? im.os : []).map((o) => o && o.platform).filter(Boolean);
  return {
    supported,
    manifest: {
      id: String(im.id || '').toLowerCase(), name: untr(im.name, t), version: String(im.version || '1.0.0'),
      description: untr(im.description || '', t), author: im.author || '', category: 'tools',
      entry: 'index.html', icon: im.preview_icon || '', kind: 'icue',
      size: { min: [3, 2], def: [8, 3], max: [16, 6] },
      props: icueProps(html, t), permissions: perms,
      icue: { providers, interactive: im.interactive !== false, platforms, translations: !!translations },
    },
  };
}

module.exports = {
  validate, fromIcue, icueProps, describePermission, permissionKey, untr, literal,
  TOPICS, ACTIONS, CATEGORIES, PROP_TYPES, ID_RE,
};
