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

  let root = null;      // the menu while it is open
  let kept = null;      // the menu, kept (hidden) between presses
  let dropTimer = 0;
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
    // Hidden, not removed: its previews stay loaded, so the next press shows
    // them at once instead of loading every page again. Dropped after a while
    // unused, to give the memory back.
    setTimeout(() => { if (root !== r) r.style.visibility = 'hidden'; }, 220);
    clearTimeout(dropTimer);
    dropTimer = setTimeout(() => { if (root !== r) { r.remove(); if (kept === r) kept = null; } }, 5 * 60 * 1000);
    if (tell) bridge.pageMenuClosed();
  }

  // The real page, drawn live (page-preview.js), so you see what you pick.
  window.PagePreview.source(() => ({
    pages: doc, sensors: typeof sensors !== 'undefined' ? sensors : null,
    plugins: W.pluginFrames && W.pluginFrames.list,
    ddc: typeof ddc !== 'undefined' ? ddc : null,
    system: typeof system !== 'undefined' ? system : null,
    notes: typeof notes !== 'undefined' ? notes : null,
    activity: typeof activity !== 'undefined' ? activity : null,
  }));
  function minimap(page) {
    const box = el('div', 'pm-map');
    box.append(window.PagePreview.get(`pm:${page.id}`, page));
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
    const head = el('div', 'pm-head',
      el('div', 'pm-badge', fa(running ? running.icon || 'fa-solid fa-layer-group' : 'fa-solid fa-layer-group')),
      el('div', 'pm-titles',
        el('div', 'pm-kicker', running ? 'PROFILE' : 'ALL PAGES'),
        el('div', 'pm-title', running ? running.name : 'Pages')),
      el('div', 'pm-hint', 'Tap a page'));
    if (running && running.color) panel.style.setProperty('--pm', running.color);
    else panel.style.removeProperty('--pm');
    const idsKey = ids.join('|');
    if (root._cards && root._idsKey === idsKey) {
      for (const card of root._cards.children) {
        const on = card.dataset.id === doc.active;
        card.classList.toggle('on', on);
        const now = card.querySelector('.pm-now');
        if (on && !now) card.append(el('div', 'pm-now', 'On screen'));
        if (!on && now) now.remove();
        const page = doc.pages.find((p) => p.id === card.dataset.id);
        if (page) window.PagePreview.get(`pm:${page.id}`, page);
      }
      // Only the header and the profile row change: moving the cards would
      // reload every preview.
      for (const n of [...panel.children]) if (n !== root._cards) n.remove();
      panel.prepend(head);
      appendProfiles(panel, running);
      return;
    }
    panel.replaceChildren();
    const cards = el('div', 'pm-cards');
    root._cards = cards; root._idsKey = idsKey;
    ids.forEach((id, i) => {
      const page = doc.pages.find((p) => p.id === id);
      if (!page) return;
      const card = el('div', `pm-card${id === doc.active ? ' on' : ''}`,
        minimap(page),
        el('div', 'pm-name', el('span', 'pm-num', String(i + 1)), page.name),
        id === doc.active ? el('div', 'pm-now', 'On screen') : null);
      card.dataset.id = id;
      card.addEventListener('click', (e) => { e.stopPropagation(); pick(id); });
      cards.append(card);
    });
    if (ids.length > 5) cards.classList.add('many');
    panel.append(head, cards);
    appendProfiles(panel, running);
  }

  function appendProfiles(panel, running) {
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
      clearTimeout(dropTimer);
      if (kept && kept.isConnected) {
        root = kept;
        root.style.visibility = '';
      } else {
        root = kept = el('div', 'pm-root', el('div', 'pm-panel'));
        const r = root;
        r.addEventListener('click', (e) => { if (e.target === r && root === r) hide(true); });
        document.body.append(r);
      }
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
