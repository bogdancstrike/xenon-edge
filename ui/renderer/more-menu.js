// Xenon-Edge: the "⋯" button and its menu, for actions that need not be on show.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// moreMenu(items, opts) returns a button. Clicking it opens a menu next to it
// (in <body>, so a card's overflow never clips it). Items:
//   { label, icon, onclick, danger, disabled, hint, checked }   or   'sep'
// Keys: ↑ ↓ Home End move, Enter or Space picks, Esc or Tab closes and gives
// focus back to the button. A click outside, a scroll or a resize closes it.
'use strict';

(function (root) {
  let open = null; // { menu, button, onKey, onDown, close }

  function closeMenu(focusButton) {
    if (!open) return;
    const o = open;
    open = null;
    o.menu.remove();
    o.button.setAttribute('aria-expanded', 'false');
    o.button.classList.remove('open');
    document.removeEventListener('keydown', o.onKey, true);
    document.removeEventListener('pointerdown', o.onDown, true);
    window.removeEventListener('resize', o.close, true);
    document.removeEventListener('scroll', o.close, true);
    if (focusButton && o.button.isConnected) o.button.focus();
  }

  function place(menu, button, at) {
    const r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : button.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = at ? r.left : r.right - m.width;           // at the pointer, or right-aligned under the button
    if (at && left + m.width > vw - 8) left = r.left - m.width;
    if (left < 8) left = Math.min(r.left, vw - m.width - 8);
    let top = r.bottom + (at ? 2 : 6);
    if (top + m.height > vh - 8) top = Math.max(8, r.top - m.height - (at ? 2 : 6)); // flip up
    menu.style.left = `${Math.round(Math.max(8, left))}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function openMenu(button, items, opts) {
    closeMenu(false);
    const list = (typeof items === 'function' ? items() : items).filter(Boolean);
    const menu = document.createElement('div');
    menu.className = 'more-menu';
    menu.setAttribute('role', 'menu');
    if (opts.label) menu.setAttribute('aria-label', opts.label);
    if (opts.heading) { const h = document.createElement('div'); h.className = 'more-heading'; h.textContent = opts.heading; menu.append(h); }
    const entries = [];
    for (const it of list) {
      if (it === 'sep') { const s = document.createElement('div'); s.className = 'more-sep'; s.setAttribute('role', 'separator'); menu.append(s); continue; }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `more-item${it.danger ? ' danger' : ''}`;
      b.setAttribute('role', it.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
      if (it.checked !== undefined) b.setAttribute('aria-checked', it.checked ? 'true' : 'false');
      b.tabIndex = -1;
      if (it.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      const ic = document.createElement('i');
      ic.className = it.checked !== undefined ? (it.checked ? 'fa-solid fa-check' : '') : (it.icon || '');
      ic.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.className = 'more-label';
      text.textContent = it.label;
      b.append(ic, text);
      if (it.hint) { const h = document.createElement('span'); h.className = 'more-hint'; h.textContent = it.hint; b.append(h); }
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.disabled) return;
        closeMenu(true);
        try { it.onclick && it.onclick(e); } catch (err) { console.error(err); }
      });
      menu.append(b);
      if (!it.disabled) entries.push(b);
    }
    document.body.append(menu);
    place(menu, button, opts.at);
    button.setAttribute('aria-expanded', 'true');
    button.classList.add('open');

    const focusAt = (i) => { if (entries.length) entries[(i + entries.length) % entries.length].focus(); };
    const onKey = (e) => {
      const at = entries.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (e.key === 'Tab') closeMenu(true);
      else if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(at + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(at < 0 ? -1 : at - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
      else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
    };
    const onDown = (e) => { if (!menu.contains(e.target) && !button.contains(e.target)) closeMenu(false); };
    // A scroll caused by the page redrawing as the menu opens is not the user's.
    const openedAt = performance.now();
    const close = (e) => { if (performance.now() - openedAt < 250) return; if (!e || !menu.contains(e.target)) closeMenu(false); };
    open = { menu, button, onKey, onDown, close };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', close, true);
    document.addEventListener('scroll', close, true);
    if (opts.viaKeyboard) focusAt(0);
    else menu.focus?.();
  }

  /**
   * The ⋯ button. items: an array (or a function returning one, read when the
   * menu opens). opts: { label: 'More actions for X', small, title }.
   */
  function moreMenu(items, opts = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `more-btn${opts.small ? ' small' : ''}${opts.className ? ` ${opts.className}` : ''}`;
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-label', opts.label || 'More actions');
    b.title = opts.title || opts.label || 'More actions';
    const i = document.createElement('i');
    i.className = 'fa-solid fa-ellipsis';
    i.setAttribute('aria-hidden', 'true');
    b.append(i);
    if (opts.text) { const s = document.createElement('span'); s.textContent = opts.text; b.append(s); }
    // Kept on the button, so a redraw that keeps the button (patch) can give
    // it the newest items.
    b.__data = { items, opts };
    let viaKeyboard = false;
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { viaKeyboard = true; if (e.key === 'ArrowDown') { e.preventDefault(); b.click(); } }
    });
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (open && open.button === b) { closeMenu(false); viaKeyboard = false; return; }
      openMenu(b, b.__data.items, { ...b.__data.opts, viaKeyboard: viaKeyboard || e.detail === 0 });
      viaKeyboard = false;
    });
    return b;
  }

  /**
   * A context menu at a point (right-click). focusBack: the element that gets
   * focus when it closes. Same items as moreMenu.
   */
  function contextMenu(x, y, items, opts = {}) {
    const anchor = opts.focusBack || document.body;
    root.__edMenuAt = { x, y };   // a follow-up menu (a picker) opens at the same spot
    openMenu(anchor, items, { ...opts, at: { x, y }, viaKeyboard: !!opts.viaKeyboard });
  }

  root.moreMenu = moreMenu;
  root.contextMenu = contextMenu;
  root.closeMoreMenu = closeMenu;
})(typeof window !== 'undefined' ? window : globalThis);
