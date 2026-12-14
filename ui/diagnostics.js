// Xenon-Edge: one answer to "what is wrong, and what do I do about it".
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The main process gathers facts (what the agent says about itself, the
// panel, touch and the desktop; what this process knows about its own
// windows and files) and hands them to evaluate(), which turns them into
// checks a person can read: what was looked at, how it stands, and what to
// do when it is not right. Nothing here talks to the agent or the system, so
// every case can be tested with made-up facts.
//
// A check is one of five things, and they are kept apart on purpose:
//   ok       looked at, and fine
//   warn     works, with something worth knowing
//   problem  does not work
//   off      turned off, or does not apply to this machine (not a fault)
//   unknown  could not be looked at (a missing fact is never reported as fine)
'use strict';

const STATUSES = ['ok', 'warn', 'problem', 'off', 'unknown'];
const has = (v) => v !== undefined && v !== null;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v, d = 0) => { const m = 10 ** d; return Math.round(v * m) / m; };

function duration(sec) {
  const s = Math.max(0, Math.round(sec));
  if (s < 90) return `${s} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172800) return `${round(s / 3600, 1)} h`;
  return `${Math.round(s / 86400)} days`;
}

// A serial number identifies one device: the report keeps its last four.
const maskSerial = (s) => { const t = String(s || ''); return t.length > 4 ? `…${t.slice(-4)}` : t; };

function check(id, title, status, detail, fix) {
  return { id, title, status: STATUSES.includes(status) ? status : 'unknown', detail: detail || '', fix: fix || '' };
}

const NO_AGENT = 'Not known while the agent is not connected.';
const NO_ANSWER = 'The agent did not answer this in time. Check again.';

// ------------------------------------------------------------- the app

function appChecks(f) {
  const out = [];
  const app = f.app || {};
  const agent = f.agent || {};
  const kind = { deb: 'installed package', appimage: 'AppImage', dev: 'run from the source tree' }[app.kind] || 'unknown packaging';
  out.push(check('app.version', 'Xenon-Edge', has(app.version) ? 'ok' : 'unknown', has(app.version) ? `${app.version}, ${kind}` : 'version not known'));

  if (!agent.connected) {
    out.push(check('agent.connection', 'Agent', 'problem', 'The interface is not connected to edgeline-agent, the service that talks to the panel.',
      'Close Xenon-Edge and open it again. If it stays like this, run “edgeline-agent” in a terminal: it says why it stops.'));
  } else {
    const perf = agent.perf || {};
    const up = num(perf.windowSec);
    out.push(check('agent.connection', 'Agent', 'ok',
      `Connected${has(agent.version) ? `, version ${agent.version}` : ''}${up !== null ? `, measuring for ${duration(up)}` : ''}`));
    if (has(agent.version) && has(app.version) && agent.version !== app.version) {
      out.push(check('agent.version', 'Agent version', 'warn', `The agent is ${agent.version}, the interface ${app.version}. An older agent may not know newer settings.`,
        'Close Xenon-Edge completely and open it again so it starts its own agent. If another copy is installed, remove it.'));
    }
    const p99 = num(perf.lagP99);
    if (p99 !== null) {
      const cpu = num(perf.cpuPct), rss = num(perf.rssKb);
      const detail = `Answers within ${round(p99, 1)} ms 99 times in 100`
        + (cpu !== null ? `, uses ${round(cpu, 1)} % of one core` : '') + (rss !== null ? ` and ${Math.round(rss / 1024)} MB of memory` : '');
      out.push(check('agent.load', 'Agent load', p99 > 20 ? 'warn' : 'ok', detail,
        p99 > 20 ? 'The agent is slow to answer. Look for a program keeping the CPU busy; if there is none, report it with this page’s report.' : ''));
    } else out.push(check('agent.load', 'Agent load', 'unknown', 'The agent did not report its timings.'));
  }

  if (has(app.sandbox)) {
    out.push(app.sandbox
      ? check('app.sandbox', 'Process sandbox', 'ok', 'Web content shown in tiles runs inside Chromium’s process sandbox.')
      : app.kind === 'appimage'
        ? check('app.sandbox', 'Process sandbox', 'warn', 'Off. This system does not let an AppImage set up the sandbox, so web content shown in tiles runs with your user’s rights.',
          'Install the .deb package: it keeps the sandbox on every system.')
        : check('app.sandbox', 'Process sandbox', 'warn', 'Off: Xenon-Edge was started with --no-sandbox, so web content shown in tiles runs with your user’s rights.',
          'Start it without that option.'));
  }

  const crashes = app.crashes;
  if (!crashes) out.push(check('app.crashes', 'Crashes', 'unknown', 'The crash log could not be read.'));
  else if (!crashes.recent) out.push(check('app.crashes', 'Crashes', 'ok', 'None in the last seven days.'));
  else out.push(check('app.crashes', 'Crashes', 'warn', `${crashes.recent} in the last seven days. The last: ${crashes.last}`,
    'The window that failed was loaded again by itself. If it keeps happening, send the report from this page with an issue.'));

  const auto = app.autostart;
  if (!auto) out.push(check('app.autostart', 'Starts when you log in', 'unknown', 'The login entry could not be read.'));
  else if (!auto.enabled) out.push(check('app.autostart', 'Starts when you log in', 'off', 'Off. Settings › Start when you log in turns it on.'));
  else out.push(check('app.autostart', 'Starts when you log in', 'ok', 'On.'));
  return out;
}

// ------------------------------------------------------------- the panel

function panelChecks(f) {
  const out = [];
  const connected = !!(f.agent && f.agent.connected);
  const none = (id, title) => check(id, title, 'unknown', connected ? NO_ANSWER : NO_AGENT);

  const dev = f.device;
  if (!connected || !dev) out.push(none('panel.usb', 'USB control channel'));
  else if (!dev.present) out.push(check('panel.usb', 'USB control channel', 'problem', 'No XENEON EDGE on USB.',
    'Plug in the panel’s USB cable (the USB-C or the USB-A one that came with it). Xenon-Edge still shows the dashboard in a window without it.'));
  else if (!dev.accessible) out.push(check('panel.usb', 'USB control channel', 'problem',
    `${dev.product || 'The panel'} is on USB, but your user may not open it.`,
    'The package installs the udev rule that allows it; it takes effect for devices plugged in afterwards. Unplug the USB cable and plug it in again, or log out and back in.'));
  else out.push(check('panel.usb', 'USB control channel', 'ok', `${dev.product || 'Panel'} on USB${dev.serial ? `, serial ${maskSerial(dev.serial)}` : ''}`));

  const disp = f.display;
  if (!connected || !disp) out.push(none('panel.display', 'Display output'));
  else if (!disp.found) out.push(check('panel.display', 'Display output', 'problem', 'The desktop does not list the panel as a screen.',
    'Check the DisplayPort or USB-C video cable, and Settings › Displays in your desktop.'));
  else if (!disp.active) out.push(check('panel.display', 'Display output', 'warn', `Found on ${disp.connector || 'a connector'}, but turned off in the desktop.`,
    'Turn the screen on in Settings › Displays.'));
  else out.push(check('panel.display', 'Display output', 'ok',
    `${disp.connector || 'Connected'}${has(disp.widthPx) && has(disp.heightPx) ? `, ${disp.widthPx} × ${disp.heightPx}` : has(disp.heightPx) ? `, ${disp.heightPx} lines` : ''}`
    + (num(disp.scale) && disp.scale !== 1 ? ` at ${Math.round(disp.scale * 100)} %` : '')));

  const ddc = f.ddc;
  if (!connected || !ddc) out.push(none('panel.ddc', 'Picture control (DDC/CI)'));
  else if (ddc.ready) out.push(check('panel.ddc', 'Picture control (DDC/CI)', 'ok', ddc.message || 'Ready.'));
  else out.push(check('panel.ddc', 'Picture control (DDC/CI)', 'problem', ddc.message || 'Brightness, contrast and colour cannot be set.',
    f.info && !f.info.ddcutil ? 'ddcutil is not installed: sudo apt install ddcutil.'
      : 'Run “ddcutil detect” in a terminal. If it finds no display, your user lacks access to the i2c bus: log out and back in after installing, or add yourself to the i2c group.'));

  const dash = f.dashboard;
  if (!dash) out.push(check('panel.dashboard', 'Dashboard', 'unknown', 'Not known.'));
  else if (!dash.open) out.push(check('panel.dashboard', 'Dashboard', 'off', 'Not showing. Home › Show dashboard opens it.'));
  else if (dash.where === 'edge') out.push(check('panel.dashboard', 'Dashboard', 'ok', 'Showing on the panel.'));
  else if (dash.where === 'screen') out.push(check('panel.dashboard', 'Dashboard', 'ok', `Showing on ${dash.label || 'the screen you chose'}, as set in Settings.`));
  else out.push(check('panel.dashboard', 'Dashboard', 'warn', 'Showing in a window, because no panel screen was found.',
    'This is how Xenon-Edge runs without the panel. With the panel connected, see Display output above.'));
  return out;
}

// ------------------------------------------------------------- touch

// The agent already runs these (edgeline touch doctor); they are shown as
// they are, with its own wording and fixes.
function touchChecks(f) {
  const probe = f.touch;
  if (!probe || !Array.isArray(probe.checks)) return [check('touch.none', 'Touch', 'unknown', f.agent && f.agent.connected ? NO_ANSWER : NO_AGENT)];
  const map = { ok: 'ok', problem: 'problem', warning: 'warn', skipped: 'off' };
  return probe.checks.map((c, i) => check(`touch.${i}`, c.check || 'Check', map[c.status] || 'unknown',
    c.status === 'skipped' && c.detail ? `Not looked at: ${c.detail}` : c.detail, c.fix));
}

// ------------------------------------------------------------- the desktop

function desktopChecks(f) {
  const out = [];
  const session = (f.info && f.info.sessionType) || (f.app && f.app.sessionType) || '';
  out.push(session ? check('desk.session', 'Session', 'ok', session === 'wayland' ? 'Wayland' : session === 'x11' ? 'X11' : session)
    : check('desk.session', 'Session', 'unknown', 'The kind of session (Wayland or X11) is not known.'));

  // The companion tells the Time Tracker which app has focus on Wayland and
  // is what keeps the pointer off the panel there.
  const c = f.companion;
  if (!c) out.push(check('desk.companion', 'Companion extension', 'unknown', 'Not known.'));
  else if (c.gnome === false) out.push(check('desk.companion', 'Companion extension', 'off', 'This desktop is not GNOME Shell; the companion extension is for GNOME.'));
  else if (!c.installed) out.push(check('desk.companion', 'Companion extension', 'warn', 'Not installed. Per-app time, per-app pages and keeping the pointer off the panel need it on Wayland.',
    'It comes with the .deb package. Install that, then log out and back in.'));
  else if (!c.enabled) out.push(check('desk.companion', 'Companion extension', 'warn', 'Installed, but turned off.', 'Turn it on in Settings › Time Tracker, or in the Extensions app.'));
  else if (!c.running) out.push(check('desk.companion', 'Companion extension', 'problem',
    'Installed and turned on, but not running in this session. GNOME loads an extension, or a newer version of it, only when you log in.',
    'Log out and back in once.'));
  else if (c.outdated) out.push(check('desk.companion', 'Companion extension', 'warn',
    `Running an older version${c.runningVersion ? ` (${c.runningVersion})` : ''} than the one installed. GNOME loads the new one when you log in.`, 'Log out and back in once.'));
  else out.push(check('desk.companion', 'Companion extension', 'ok', `Running${c.runningVersion ? `, version ${c.runningVersion}` : ''}.`));

  const fence = f.fence;
  if (!fence) out.push(check('desk.fence', 'Pointer kept off the panel', 'unknown', f.agent && f.agent.connected ? NO_ANSWER : NO_AGENT));
  else if (!fence.enabled) out.push(check('desk.fence', 'Pointer kept off the panel', 'off', 'Off: the mouse may move onto the panel.'));
  else if (fence.fenced) out.push(check('desk.fence', 'Pointer kept off the panel', 'ok', 'In force.'));
  else if (!fence.active) out.push(check('desk.fence', 'Pointer kept off the panel', 'off', 'Set, and waiting: it applies while the dashboard owns the panel.'));
  else out.push(check('desk.fence', 'Pointer kept off the panel', 'problem',
    fence.error || 'Set, but not in force: the mouse can move onto the panel.',
    c && c.installed && c.enabled && !c.running ? 'It is the companion extension that holds the pointer back. Log out and back in once.'
      : 'On Wayland this needs the companion extension (above).'));

  const tray = f.tray;
  if (!tray) out.push(check('desk.tray', 'Top bar icon', 'unknown', 'Not known.'));
  else if (tray.visible) out.push(check('desk.tray', 'Top bar icon', 'ok', 'Shown. Closing the window leaves Xenon-Edge running there.'));
  else out.push(check('desk.tray', 'Top bar icon', 'warn', 'Your desktop shows no tray icons, so there is no icon to come back from.',
    'Opening Xenon-Edge again from the app grid brings the window back. For an icon, turn on the “Ubuntu AppIndicators” extension (or AppIndicator support on other GNOME desktops).'));
  return out;
}

// ------------------------------------------------------------- readings

function readingChecks(f) {
  const s = f.sensors;
  if (!s) return [check('read.none', 'Sensor readings', 'unknown', 'No readings yet: the agent is not connected or has not sent any.')];
  const out = [];
  const age = num(f.sensorsAgeMs);
  if (age !== null && age > 10000) out.push(check('read.fresh', 'Sensor readings', 'problem', `The last reading is ${duration(age / 1000)} old.`,
    'The agent has stopped sending readings. Close Xenon-Edge and open it again.'));
  else out.push(check('read.fresh', 'Sensor readings', 'ok', age !== null ? 'Arriving about once a second.' : 'Arriving.'));

  const got = (v) => num(v) !== null && v >= 0;
  out.push(got(s.cpuTempC) ? check('read.cpuTemp', 'CPU temperature', 'ok', `${Math.round(s.cpuTempC)} °C`)
    : check('read.cpuTemp', 'CPU temperature', 'unknown', 'No CPU temperature sensor found.', 'Tiles that show it say “no reading”. On a desktop this usually means the k10temp (AMD) or coretemp (Intel) kernel module is not loaded.'));
  out.push(got(s.packageWatts) ? check('read.cpuPower', 'CPU power', 'ok', `${round(s.packageWatts, 1)} W${s.packageDomain ? `, from ${s.packageDomain}` : ''}`)
    : check('read.cpuPower', 'CPU power', 'unknown', 'Not readable. The kernel lets only the administrator read the CPU’s energy counter.',
      'Power tiles use the graphics card’s reading and say when a figure is an estimate. Making the counter readable is a system setting, not something Xenon-Edge changes for you.'));
  if (s.gpuOk || got(s.gpuTempC)) {
    out.push(check('read.gpu', 'Graphics card', 'ok', `${s.gpuName || 'Found'}${s.gpuSource ? `, read through ${s.gpuSource}` : ''}${got(s.gpuPowerW) ? `, ${round(s.gpuPowerW, 1)} W` : ''}`));
  } else out.push(check('read.gpu', 'Graphics card', 'unknown', 'No graphics card readings.', 'NVIDIA cards are read through the driver’s NVML library, AMD cards through the kernel. Integrated graphics report little.'));
  out.push(got(s.fanRpm) ? check('read.fans', 'Fans', 'ok', `${Math.round(s.fanRpm)} rpm${s.fanChip ? `, from ${s.fanChip}` : ''}`)
    : check('read.fans', 'Fans', 'unknown', 'No fan speed sensor found.', 'Many motherboards need their own kernel module for this (for example nct6775 or it87). Fan tiles say “no reading” until there is one.'));
  out.push(got(s.batteryPct) ? check('read.battery', 'Battery', 'ok', `${Math.round(s.batteryPct)} %${s.batteryStatus ? `, ${String(s.batteryStatus).toLowerCase()}` : ''}`)
    : check('read.battery', 'Battery', 'off', 'This machine has no battery.'));
  if (has(s.notifyActive)) {
    out.push(s.notifyActive ? check('read.notify', 'Notifications', 'ok', 'Seen as they arrive.')
      : check('read.notify', 'Notifications', 'warn', s.notifyError || 'Not being watched.', 'Notification tiles stay empty. The session bus must allow watching notifications.'));
  }
  return out;
}

function pluginChecks(f) {
  const list = f.plugins;
  if (!Array.isArray(list)) return [check('plug.none', 'Plugins', 'unknown', 'The plugin list could not be read.')];
  const on = list.filter((p) => p.enabled);
  return [check('plug.count', 'Plugins', 'ok', on.length ? `${on.length} of ${list.length} on: ${on.map((p) => p.name || p.id).join(', ')}` : `None of ${list.length} is on.`)];
}

// ------------------------------------------------------------- together

function evaluate(facts) {
  const f = facts || {};
  const groups = [
    { id: 'app', title: 'Xenon-Edge', checks: appChecks(f) },
    { id: 'panel', title: 'The panel', checks: panelChecks(f) },
    { id: 'touch', title: 'Touch', checks: touchChecks(f) },
    { id: 'desktop', title: 'The desktop', checks: desktopChecks(f) },
    { id: 'readings', title: 'Readings', checks: readingChecks(f) },
    { id: 'plugins', title: 'Plugins', checks: pluginChecks(f) },
  ];
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const g of groups) for (const c of g.checks) counts[c.status]++;
  return { at: f.at || null, groups, counts, system: f.system || null };
}

const WORD = { ok: 'OK', warn: 'NOTE', problem: 'PROBLEM', off: 'OFF', unknown: 'NOT KNOWN' };

// The same result as text, for an issue report. `priv` lists what must not
// leave the machine in it: the home folder, the user and the host name.
function report(result, priv) {
  const lines = ['Xenon-Edge diagnostics', ''];
  const sys = result.system || {};
  const about = [sys.distro, sys.kernel && `kernel ${sys.kernel}`, sys.desktop, sys.electron && `Electron ${sys.electron}`].filter(Boolean).join(' · ');
  if (about) lines.push(about);
  if (result.at) lines.push(`Checked ${result.at}`);
  const c = result.counts;
  lines.push(`${c.problem} problems, ${c.warn} notes, ${c.unknown} not known, ${c.ok} fine, ${c.off} off`, '');
  for (const g of result.groups) {
    lines.push(`## ${g.title}`);
    for (const k of g.checks) {
      lines.push(`[${WORD[k.status]}] ${k.title}: ${k.detail}`);
      if (k.fix && k.status !== 'ok') lines.push(`    What to do: ${k.fix}`);
    }
    lines.push('');
  }
  return sanitize(lines.join('\n'), priv);
}

function sanitize(text, priv) {
  const p = priv || {};
  let out = String(text);
  if (p.home && String(p.home).length >= 2) out = out.split(String(p.home)).join('~');
  // A name as a whole word only: a user called "bo" must not eat "about".
  for (const [what, to] of [[p.user, '<user>'], [p.host, '<host>']]) {
    if (!what || String(what).length < 2) continue;
    out = out.replace(new RegExp(`(^|[^A-Za-z0-9_-])${String(what).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`, 'g'), `$1${to}`);
  }
  // Network card addresses.
  out = out.replace(/\b([0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, '<mac>');
  return out;
}

module.exports = { evaluate, report, sanitize, duration, maskSerial, STATUSES, WORD };
