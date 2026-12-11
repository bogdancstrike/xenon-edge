// Xenon-Edge: the app's layout kit. Every page builds from these, so cards,
// headers, rows and spacing look and line up the same everywhere.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The rules they enforce (all in styles.css under "ui kit"):
//   - a card has the same padding on every side (--xk-pad) and its parts sit
//     a fixed gap apart (--xk-gap); nothing inside adds its own outer margin
//   - a card header is a kicker (and optional note) on the left, actions on
//     the right, primary last
//   - groups of cards are separated by a Section header and sit 16px apart
//   - buttons are .btn (page and section actions) or .btn.btn-small (inside a
//     card); icons inside them get the same gap
//
//   Card({ kicker, title, note, actions, tone, flush, cls, attrs }, ...body)
//   Section(label, { count, note, actions })            (alias of sectionHead)
//   Grid({ min, cols, cls }, ...cards)                   responsive card grid
//   Row(label, control, { note, icon })                  a labelled setting line
//   ListItem({ icon, title, sub, trailing, onclick, active })
//   Stat({ icon, label, value, ok })
//   Btn(label, { icon, primary, small, danger, onclick, title, disabled })
//   Empty(text, action)                                  a card's "nothing here"
'use strict';

(function (root) {
  const clean = (xs) => xs.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false);

  function Btn(label, o = {}) {
    return el('button', {
      class: `btn${label ? '' : ' icon-only'}${o.small ? ' btn-small' : ''}${o.primary ? ' btn-accent' : ''}${o.danger ? ' danger' : ''}${o.cls ? ` ${o.cls}` : ''}`,
      title: o.title || null, disabled: o.disabled ? true : null, onclick: o.onclick || null,
      'aria-label': !label && o.title ? o.title : null,
    }, o.icon ? el('i', { class: `${o.icon} xk-btn-ic`, 'aria-hidden': 'true' }) : null, label || null);
  }

  function Card(o = {}, ...body) {
    const head = o.kicker || o.title || o.note || (o.actions && clean([o.actions]).length)
      ? el('div', { class: 'xk-card-head' },
        el('div', { class: 'xk-card-titles' },
          o.kicker ? el('div', { class: 'card-kicker' }, o.kicker) : null,
          o.title ? el('div', { class: `xk-card-title${o.icon ? ' with-icon' : ''}` }, o.icon ? el('i', { class: o.icon }) : null, o.title) : null,
          o.note ? el('div', { class: 'card-sub' }, o.note) : null),
        o.actions && clean([o.actions]).length ? el('div', { class: 'xk-card-actions' }, ...clean([o.actions])) : null)
      : null;
    return el('div', {
      class: `card xk-card${o.flush ? ' flush' : ''}${o.tone ? ` tone-${o.tone}` : ''}${o.cls ? ` ${o.cls}` : ''}`,
      ...(o.attrs || {}),
    }, head, ...clean(body));
  }

  function Grid(o = {}, ...cards) {
    const style = o.cols ? `--xk-cols:${o.cols}` : `--card-min:${o.min || 340}px`;
    return el('div', { class: `xk-grid${o.cols ? ' fixed' : ''}${o.cls ? ` ${o.cls}` : ''}`, style }, ...clean(cards));
  }

  function Row(label, control, o = {}) {
    return el('div', { class: `xk-row${o.cls ? ` ${o.cls}` : ''}` },
      o.icon ? el('span', { class: 'xk-row-ic' }, el('i', { class: o.icon })) : null,
      el('div', { class: 'xk-row-text' },
        el('div', { class: 'xk-row-label' }, label),
        o.note ? el('div', { class: 'xk-row-note' }, o.note) : null),
      el('div', { class: 'xk-row-ctl' }, ...clean([control])));
  }

  function ListItem(o = {}) {
    const tag = o.onclick ? 'button' : 'div';
    return el(tag, { class: `xk-item${o.active ? ' on' : ''}${o.cls ? ` ${o.cls}` : ''}`, onclick: o.onclick || null, title: o.hint || null },
      o.icon ? el('span', { class: 'xk-item-ic' }, el('i', { class: o.icon })) : null,
      el('span', { class: 'xk-item-text' },
        el('span', { class: 'xk-item-title' }, o.title || ''),
        o.sub ? el('span', { class: 'xk-item-sub' }, o.sub) : null),
      o.trailing ? el('span', { class: 'xk-item-trail' }, ...clean([o.trailing])) : null);
  }

  function Stat(o = {}) {
    return el('div', { class: `xk-stat${o.ok ? ' ok' : ''}` },
      o.icon ? el('span', { class: 'xk-stat-ic' }, el('i', { class: o.icon })) : null,
      el('div', { class: 'xk-stat-text' },
        el('div', { class: 'xk-stat-label' }, o.label || ''),
        el('div', { class: 'xk-stat-value' }, o.value == null ? '—' : String(o.value))));
  }

  function Empty(text, action) {
    return el('div', { class: 'xk-empty' }, el('span', {}, text), action || null);
  }

  // ---- Toasts: the one way an action says it happened (or did not).
  // UI.toast('Saved', { kind: 'ok'|'info'|'error', action: { label: 'Undo', run }, ms })
  // Bottom centre, newest last, at most three; errors stay longer; the same
  // message twice in a row only restarts its timer. Read out by screen readers.
  const TOAST_ICON = { ok: 'fa-solid fa-circle-check', info: 'fa-solid fa-circle-info', error: 'fa-solid fa-circle-exclamation' };
  let toastHost = null;
  function toast(msg, o = {}) {
    if (!msg) return null;
    if (!toastHost) {
      toastHost = el('div', { class: 'xk-toasts', role: 'status', 'aria-live': 'polite' });
      document.body.append(toastHost);
    }
    const kind = TOAST_ICON[o.kind] ? o.kind : 'ok';
    const ms = o.ms || (kind === 'error' ? 7000 : o.action ? 6000 : 3200);
    const last = toastHost.lastElementChild;
    if (last && last.dataset.msg === `${kind}|${msg}` && !last.classList.contains('out')) { last._arm(); return last; }
    const t = el('div', { class: `xk-toast ${kind}` },
      el('i', { class: `${TOAST_ICON[kind]} xk-toast-ic`, 'aria-hidden': 'true' }),
      el('span', { class: 'xk-toast-msg' }, msg),
      o.action ? el('button', { class: 'xk-toast-act', onclick: () => { close(); try { o.action.run(); } catch (err) { toast(err.message, { kind: 'error' }); } } }, o.action.label) : null,
      el('button', { class: 'xk-toast-x', title: 'Dismiss', 'aria-label': 'Dismiss', onclick: () => close() }, el('i', { class: 'fa-solid fa-xmark' })));
    t.dataset.msg = `${kind}|${msg}`;
    let timer = 0;
    function close() { clearTimeout(timer); t.classList.add('out'); setTimeout(() => t.remove(), 220); }
    t._arm = () => { clearTimeout(timer); timer = setTimeout(close, ms); t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); };
    t.addEventListener('pointerenter', () => clearTimeout(timer));
    t.addEventListener('pointerleave', () => { timer = setTimeout(close, 1800); });
    toastHost.append(t);
    while (toastHost.children.length > 3) toastHost.firstElementChild.remove();
    t._arm();
    return t;
  }

  root.UI = { Btn, Card, Grid, Row, ListItem, Stat, Empty, toast, Section: (...a) => root.sectionHead(...a) };
})(window);
