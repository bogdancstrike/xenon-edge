// EdgeLine: the Developer page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Two of the design's four cards describe things this build does not do. They
// are rendered as designed and marked, with the reason on the card, because a
// page that quietly drops the features it cannot deliver is how you end up
// trusting a mockup instead of the software.
'use strict';

function codeBlock(lines, firstBright) {
  return el('div', {
    class: 'mono',
    style: 'font-size:12px;line-height:2;color:var(--text3);background:var(--sunken);'
         + 'border-radius:8px;padding:9px 12px;word-break:break-all',
  }, ...lines.map((l, i) =>
    el('div', { style: firstBright && i > 0 ? 'color:var(--text4)' : '' }, l)));
}

function devCard(iconCls, title, note, body, extra) {
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:7px' },
    el('div', { style: 'display:flex;align-items:baseline;gap:10px' },
      el('div', { style: 'font-size:15px' },
        icon(iconCls, 'margin-right:8px;color:var(--text4);font-size:13px'), title),
      note ? el('div', { style: 'margin-left:auto;font-size:12px;color:var(--text4)' }, note) : null),
    body,
    extra);
}

function iconSvg(size, radius) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('fill', 'none');
  svg.style.cssText = 'display:block;flex:none';
  // The Xenon-Edge mark (packaging/icons/edgeline.svg); ids unique per copy.
  const id = `xe-dev-${(iconSvg.n = (iconSvg.n || 0) + 1)}`;
  svg.innerHTML =
    `<defs><linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7A2F"/><stop offset="1" stop-color="#E0322E"/></linearGradient>`
    + `<linearGradient id="${id}-x" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFE3D2"/></linearGradient></defs>`
    + `<rect width="64" height="64" rx="${radius}" fill="url(#${id}-bg)"></rect>`
    + `<path d="M17 13 L47 51 M47 13 L17 51" stroke="url(#${id}-x)" stroke-width="9" stroke-linecap="round"></path>`
    + '<rect x="5" y="26" width="54" height="12" rx="4" fill="#16131F"></rect>'
    + '<rect x="9" y="30" width="10" height="4" rx="1.4" fill="#FF8A3D"></rect><rect x="21.5" y="30" width="21" height="4" rx="1.4" fill="#FFFFFF" opacity=".85"></rect><rect x="45" y="30" width="10" height="4" rx="1.4" fill="#5CE1E6"></rect>';
  return svg;
}

function packagingCard() {
  return el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:10px' },
    el('div', { class: 'card-kicker' }, 'PACKAGING'),
    el('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px' },
      el('div', { style: 'border:1px solid var(--border2);border-radius:9px;padding:10px;display:flex;flex-direction:column;gap:5px' },
        el('div', { style: 'font-size:14px;color:var(--text)' }, icon('fa-brands fa-ubuntu', 'margin-right:7px;color:var(--text4);font-size:12px'), '.deb package'),
        el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text4)' }, 'packaging/deb/build.sh → build/*.deb')),
      el('div', { style: 'border:1px solid var(--border2);border-radius:9px;padding:10px;display:flex;flex-direction:column;gap:5px' },
        el('div', { style: 'font-size:14px;color:var(--text)' }, icon('fa-solid fa-download', 'margin-right:7px;color:var(--text4);font-size:12px'), 'Build and install'),
        el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text4)' }, './install.sh  (updates in place, keeps your settings)'))),
    el('div', {
      style: 'border-top:1px solid var(--border);padding-top:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap',
    },
      el('div', { style: 'font-size:13.5px;color:var(--text2)' }, 'Device access'),
      el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text4)' },
        '/usr/lib/udev/rules.d/60-corsair-xeneon.rules'),
      el('div', { style: 'margin-left:auto;font-size:12.5px;color:var(--text3)' },
        state.device.accessible ? 'hidraw reachable' : 'hidraw denied')),
    el('div', { class: 'card-sub' },
      'Picture control also needs your user in the i2c group. The package prints a '
      + 'reminder; it cannot add you to a group on your behalf.'));
}

PAGES.developer = (host) => {
  const sys = state.system;

  fill(host,
    pageHead('Developer', 'CLI · SOCKET · D-BUS · PLUGINS · PACKAGING'),

    el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px' },
      devCard('fa-solid fa-terminal', 'Command line', 'talks to the same agent', codeBlock([
        '$ edgeline status',
        '$ edgeline mode toggle',
        '$ edgeline pages next',
        '$ edgeline set backlight 40',
        '$ edgeline call system.status',
        '$ edgeline methods',
      ])),
      devCard('fa-solid fa-diagram-project', 'Local socket', 'JSON, one per line', codeBlock([
        sys.socket || '/run/user/…/edgeline.sock',
        '{"id":1,"method":"ddc.set",',
        '  "params":{"code":16,"value":40}}',
        '{"id":2,"method":"subscribe",',
        '  "params":{"events":["sensors"]}}',
      ], true))),

    el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:var(--gap-section)' },
      devCard('fa-solid fa-bus', 'D-Bus', 'dev.edgeline.Ctl on the session bus', codeBlock([
        '$ gdbus call --session \\',
        '   --dest dev.edgeline.Ctl \\',
        '   --object-path /dev/edgeline/Ctl \\',
        '   --method dev.edgeline.Ctl1.ToggleDashboard',
        'ShowPage · NextPage · SetBrightness',
        'Notify · GetNotifications · ClearNotifications',
      ], true),
        el('div', { class: 'card-sub' }, 'Full list, signals and the desktop integrations: docs/DBUS.md.')),
      devCard('fa-solid fa-puzzle-piece', 'Plugins', 'HTML, CSS and JavaScript in a sandbox', codeBlock([
        'manifest.json   id, size, props, permissions',
        'index.html      loads edgeline.js',
        'edgeline.subscribe("sensors", cb)',
        'edgeline.call("media.control", {…})',
        'edgeline.props() · storage · toast',
      ], true),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          el('button', { class: 'btn btn-small', onclick: () => setTab('plugins') }, icon('fa-solid fa-file-import', 'margin-right:6px'), 'Import a plugin'),
          el('button', { class: 'btn btn-small', onclick: () => { setTab('docs'); } }, icon('fa-solid fa-book', 'margin-right:6px'), 'How to write one')))),

    el('div', { style: 'height:var(--gap-section)' }),

    el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;align-items:center;gap:18px;flex-wrap:wrap' },
      el('div', { style: 'display:flex;align-items:flex-end;gap:16px' },
        iconSvg(72, 18), iconSvg(48, 12), iconSvg(32, 8), iconSvg(22, 6)),
      el('div', { style: 'display:flex;flex-direction:column;gap:6px;min-width:0;flex:1' },
        el('div', { style: 'font-size:15px' }, 'App icon'),
        el('div', { class: 'card-sub' },
          'One SVG, drawn at 128 / 64 / 48 / 32 / 22. The corner radius tightens as it '
          + 'shrinks so the mark stays readable at tray size.'),
        el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--text5)' },
          'Icon=dev.edgeline.Ctl · StartupWMClass=edgeline'))),

    el('div', { style: 'height:var(--gap-section)' }),
    packagingCard());
};
