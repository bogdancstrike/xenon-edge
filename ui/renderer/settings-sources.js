// Xenon-Edge: Settings › Data sources. Which network interface the Network
// tiles measure and which GPUs the GPU tiles show. (Was a tab of the
// Dashboard editor; these are machine settings, not a page's.)
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const pick = { gpus: [], gpuIds: [], gpusLoaded: false, ifaces: [], iface: '', ifacesLoaded: false, showVirtual: false };
  const redraw = () => { if (typeof render === 'function') render(); };

  function load() {
    if (!pick.gpusLoaded) {
      pick.gpusLoaded = true;
      api.call('sensors.gpus').then((r) => { pick.gpus = r.gpus || []; pick.gpuIds = r.selected || []; redraw(); })
        .catch(() => { pick.gpusLoaded = false; });
    }
    if (!pick.ifacesLoaded) {
      pick.ifacesLoaded = true;
      api.call('sensors.interfaces').then((r) => { pick.ifaces = r.interfaces || []; pick.iface = r.selected || ''; redraw(); })
        .catch(() => { pick.ifacesLoaded = false; });
    }
  }

  function setGpus(ids) {
    pick.gpuIds = ids; redraw();
    // The agent answers with what it kept (a card removed since is dropped).
    api.call('sensors.selectGpus', { ids }).then((r) => { pick.gpus = r.gpus || pick.gpus; pick.gpuIds = r.selected || []; redraw(); }).catch(() => {});
  }
  function setIface(name) {
    pick.iface = name; redraw();
    api.call('sensors.selectInterface', { name }).then((r) => { pick.ifaces = r.interfaces || pick.ifaces; pick.iface = r.selected || ''; redraw(); }).catch(() => {});
  }

  const bytes = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b >= 1024 ** 2 ? `${Math.round(b / 1024 ** 2)} MB` : `${Math.round(b / 1024)} KB`);
  const mark = (on, round) => el('span', { class: `src-mark${round ? ' round' : ''}${on ? ' on' : ''}`, 'aria-hidden': 'true' });

  function netCard() {
    const physical = pick.ifaces.filter((n) => !n.virtual);
    const virtual = pick.ifaces.filter((n) => n.virtual);
    // A saved virtual choice stays visible with the list folded.
    const shown = [...physical, ...virtual.filter((n) => pick.showVirtual || n.name === pick.iface)];
    const auto = !pick.iface;
    const reading = (state.sensors || {}).netInterface;
    const item = (on, title, sub, onclick) => UI.ListItem({ active: on, title, sub, onclick, cls: 'src-item', trailing: mark(on, true) });
    return UI.Card({
      icon: 'fa-solid fa-network-wired', title: 'Network tiles', note: 'The interface the Network tiles measure.',
      actions: el('span', { class: 'src-now mono' }, reading ? `reading ${reading}` : auto ? 'automatic' : pick.iface),
    },
    !pick.ifaces.length ? UI.Empty('Loading interfaces…') : null,
    pick.ifaces.length ? el('div', { class: 'src-list', role: 'radiogroup', 'aria-label': 'Network interface' },
      item(auto, 'Automatic', 'the busiest interface that is up', () => setIface('')),
      ...shown.map((n) => item(pick.iface === n.name, n.name,
        [n.up ? 'up' : 'down', n.wireless ? 'Wi-Fi' : n.virtual ? 'virtual' : '', bytes(n.rxBytes + n.txBytes)].filter(Boolean).join(' · '),
        () => setIface(n.name)))) : null,
    virtual.length ? UI.Btn(pick.showVirtual ? 'Hide bridges, containers and tunnels' : `Show bridges, containers and tunnels (${virtual.length})`, {
      small: true, icon: pick.showVirtual ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye',
      onclick: () => { pick.showVirtual = !pick.showVirtual; redraw(); },
    }) : null);
  }

  function gpuCard() {
    const auto = pick.gpuIds.length === 0;
    const item = (on, title, sub, onclick) => UI.ListItem({ active: on, title, sub, onclick, cls: 'src-item', trailing: mark(on, false) });
    const many = pick.gpus.length > 1;
    return UI.Card({
      icon: 'fa-solid fa-microchip', title: 'GPU tiles',
      note: many ? 'Show any one card, or several side by side.' : 'One graphics card in this machine; the GPU tiles show it.',
      actions: el('span', { class: 'src-now' }, auto ? 'automatic' : `${pick.gpuIds.length} of ${pick.gpus.length}`),
    },
    !pick.gpus.length ? UI.Empty(pick.gpusLoaded ? 'No graphics card found.' : 'Loading graphics cards…') : null,
    pick.gpus.length ? el('div', { class: 'src-list' },
      many ? item(auto, 'Automatic', 'the card with the most VRAM', () => setGpus([])) : null,
      ...pick.gpus.map((g) => item(many ? pick.gpuIds.includes(g.id) : true, g.name || g.id,
        [g.memTotalGiB >= 0 ? `${Math.round(g.memTotalGiB)} GB` : '', g.source].filter(Boolean).join(' · '),
        many ? () => setGpus(pick.gpuIds.includes(g.id) ? pick.gpuIds.filter((x) => x !== g.id) : [...pick.gpuIds, g.id]) : null))) : null);
  }

  root.SettingsSources = {
    cards() { load(); return [netCard(), gpuCard()]; },
    section() {
      load();
      return [
        sectionHead('Data sources', { note: 'Where the System tiles read from. These apply to every page.' }),
        UI.Grid({ min: 420 }, netCard(), gpuCard()),
      ];
    },
  };
})(window);
