// EdgeLine: the page menu on the panel (Alt+` held, or a double press).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Big cards for the running profile's pages, drawn as little maps of their
// tiles, and a row of the other profiles. Taps reach it as clicks (the agent's
// touch stream, see stage-touch.js), so plain click handlers are enough.
'use strict';

(function () {
  const W = window.EdgeWidgets;
  const bridge = window.edgeline;
  if (!bridge || !bridge.onPageMenu || new URLSearchParams(location.search).has('preview')) return;

  let root = null;
  let hideTimer = 0;
  let doc = null;
  const IDLE_MS = 9000;

  const el = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    for (const k of kids) if (k != null) n.append(k);
    return n;
  };
  const fa = (cls) => { const i = document.createElement('i'); i.className = cls; return i; };

  function poke() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => hide(true), IDLE_MS);
  }

  function hide(tell) {
    clearTimeout(hideTimer);
    if (!root) return;
    const r = root;
    root = null;
    r.classList.remove('show');
    setTimeout(() => r.remove(), 220);
    if (tell) bridge.pageMenuClosed();
  }

  function minimap(page) {
    const skin = (W.SKINS || []).find((s) => s.id === page.skin) || W.SKINS[0];
    const box = el('div', 'pm-map');
    box.style.background = page.bg && page.bg.color ? page.bg.color : skin.bg;
    const canvas = page.layout === 'canvas';
    const cols = canvas ? 320 : (page.grid && page.grid.cols) || 16;
    const rows = canvas ? 90 : (page.grid && page.grid.rows) || 6;
    for (const t of (page.tiles || []).slice(0, 60)) {
      const def = W.registry[t.plugin];
      const tile = el('div', 'pm-tile', def && def.icon ? fa(def.icon) : null);
      tile.style.left = `${(t.x / cols) * 100}%`;
      tile.style.top = `${(t.y / rows) * 100}%`;
      tile.style.width = `calc(${(t.w / cols) * 100}% - 3px)`;
      tile.style.height = `calc(${(t.h / rows) * 100}% - 3px)`;
      tile.style.background = skin.card;
      tile.style.color = skin.accent;
      box.append(tile);
    }
    return box;
  }

  async function pick(id) {
    poke();
    try { await bridge.call('pages.activate', { id }); } catch { /* the page stays */ }
    setTimeout(() => hide(true), 260);
  }

  async function runProfile(id) {
    poke();
    for (let i = 0; i < 2; i++) {
      try {
        const d = await bridge.call('pages.get');
        const pr = (d.profiles || []).find((p) => p.id === id);
        if (!pr) return;
        d.profile = id;
        if (pr.pages.length && !pr.pages.includes(d.active)) d.active = pr.pages[0];
        const rev = d.rev; delete d.rev;
        doc = await bridge.call('pages.set', { doc: d, baseRev: rev });
        if (pr.picture) bridge.call('profiles.apply', { name: pr.picture }).catch(() => {});
        draw();
        return;
      } catch { /* a conflict: read again */ }
    }
  }

  function draw() {
    if (!root || !doc) return;
    const ids = W.runningPages(doc);
    const running = W.runningProfile(doc);
    const panel = root.querySelector('.pm-panel');
    panel.replaceChildren();
    const head = el('div', 'pm-head',
      el('div', 'pm-badge', fa(running ? running.icon || 'fa-solid fa-layer-group' : 'fa-solid fa-layer-group')),
      el('div', 'pm-titles',
        el('div', 'pm-kicker', running ? 'PROFILE' : 'ALL PAGES'),
        el('div', 'pm-title', running ? running.name : 'Pages')),
      el('div', 'pm-hint', 'Tap a page'));
    if (running && running.color) panel.style.setProperty('--pm', running.color);
    else panel.style.removeProperty('--pm');
    const cards = el('div', 'pm-cards');
    ids.forEach((id, i) => {
      const page = doc.pages.find((p) => p.id === id);
      if (!page) return;
      const card = el('div', `pm-card${id === doc.active ? ' on' : ''}`,
        minimap(page),
        el('div', 'pm-name', el('span', 'pm-num', String(i + 1)), page.name),
        id === doc.active ? el('div', 'pm-now', 'On screen') : null);
      card.addEventListener('click', (e) => { e.stopPropagation(); pick(id); });
      cards.append(card);
    });
    if (ids.length > 5) cards.classList.add('many');
    panel.append(head, cards);
    const others = (doc.profiles || []).filter((p) => p.enabled !== false && (!running || p.id !== running.id));
    if (others.length) {
      const row = el('div', 'pm-profiles', el('span', 'pm-plabel', 'Switch profile'));
      for (const p of others) {
        const chip = el('div', 'pm-chip', fa(p.icon || 'fa-solid fa-layer-group'), document.createTextNode(p.name));
        chip.style.setProperty('--c', p.color || '#FF5B1E');
        chip.addEventListener('click', (e) => { e.stopPropagation(); runProfile(p.id); });
        row.append(chip);
      }
      panel.append(row);
    }
  }

  async function show() {
    try { doc = await bridge.call('pages.get'); } catch { return; }
    if (!root) {
      root = el('div', 'pm-root', el('div', 'pm-panel'));
      root.addEventListener('click', (e) => { if (e.target === root) hide(true); });
      document.body.append(root);
      requestAnimationFrame(() => root && root.classList.add('show'));
    }
    draw();
    poke();
  }

  bridge.onPageMenu((m) => { if (m && m.show) show(); else hide(false); });
  bridge.onEvent((msg) => {
    if (root && msg.event === 'pages' && msg.data) { doc = msg.data; draw(); }
  });
  window.EdgePageMenu = { show, hide: () => hide(true), get open() { return !!root; } };
})();
