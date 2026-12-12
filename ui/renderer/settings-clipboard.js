// Xenon-Edge: Settings › Clipboard history. Turns the Clipboard shelf's
// history on and off and sets what it keeps, for how long, and from which
// apps never. The history itself lives in the main process.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const ui = { v: null, asked: false, deny: null, favText: '', favName: '' };
  const redraw = () => { if (typeof render === 'function') render(); };
  function load() {
    if (ui.asked || !root.edgeline || !root.edgeline.clip) return;
    ui.asked = true;
    root.edgeline.onClipboard((v) => { ui.v = v; redraw(); });
    root.edgeline.clip('get').then((v) => { ui.v = v; redraw(); }).catch(() => { ui.asked = false; });
  }
  const call = (op, args) => root.edgeline.clip(op, args).then((v) => {
    if (v && v.ok === false && v.error) { if (root.UI) UI.toast(v.error, { kind: 'error' }); return; }
    if (v && v.items) ui.v = v;
    redraw();
  });
  const select = (cur, opts, onchange, label) => el('select', { class: 'set-select', 'aria-label': label, onchange: (e) => onchange(e.target.value) },
    opts.map(([v, t]) => el('option', { value: String(v), selected: String(cur) === String(v) || null }, t)));

  function card() {
    load();
    const v = ui.v;
    if (!v) return setCard('fa-solid fa-clipboard-list', 'Clipboard history', null, settingRow('Loading…', null, { last: true }));
    const favs = v.items.filter((x) => x.fav).length;
    const rows = [
      settingRow('Keep what I copy', toggle(v.enabled, () => call('enable', { on: !v.enabled }), { label: 'Keep clipboard history' }),
        { note: v.enabled
          ? `${v.items.length} items, ${favs} favourites${v.skipped ? `, ${v.skipped} ${v.skipped === 1 ? 'secret' : 'secrets'} not kept` : ''}. Stored only on this PC, in ${v.where}.`
          : `Off. When on, the Clipboard shelf tile lists what you copy (text, links, pictures) so you can tap to copy it again. Kept only on this PC, in ${v.where}.` }),
    ];
    if (v.enabled) {
      rows.push(
        settingRow('Pause', toggle(v.paused, () => call('pause', { on: !v.paused }), { label: 'Pause clipboard history' }),
          { note: 'Keep nothing new for now; what is already kept stays.' }),
        settingRow('Remember', select(v.limit, [[50, 'Last 50 copies'], [100, 'Last 100'], [200, 'Last 200'], [500, 'Last 500'], [1000, 'Last 1000']], (x) => call('settings', { limit: Number(x) }), 'History size'),
          { note: 'Favourites never count toward this.' }),
        settingRow('Keep for', select(v.expiryDays, [[1, 'A day'], [7, 'A week'], [30, 'A month'], [90, 'Three months'], [0, 'Until I clear it']], (x) => call('settings', { expiryDays: Number(x) }), 'Keep for'),
          { note: 'Older copies are forgotten; favourites stay.' }),
        settingRow('Skip passwords and keys', toggle(v.skipSecrets, () => call('settings', { skipSecrets: !v.skipSecrets }), { label: 'Skip passwords and keys' }),
          { note: 'Text that looks like a password, an API key or a token is not kept. Copies a password manager marks as secret are never kept, whatever this says.' }),
        settingRow('Copy again moves to the top', toggle(v.moveUsedToTop, () => call('settings', { moveUsedToTop: !v.moveUsedToTop }), { label: 'Move used items to the top' })),
        settingRow('Never keep from', el('input', {
          class: 'set-select clip-deny', type: 'text', spellcheck: 'false', 'aria-label': 'Apps never kept from',
          value: ui.deny !== null ? ui.deny : v.denyApps.join(', '),
          oninput: (e) => { ui.deny = e.target.value; },
          onchange: (e) => { ui.deny = null; call('settings', { denyApps: e.target.value.split(',') }); },
        }), { note: 'Apps (by name or window class, comma separated) whose copies are never kept. Password managers are listed already.' }),
        settingRow('Add a favourite', el('div', { class: 'clip-add' },
          el('input', { class: 'set-select', type: 'text', placeholder: 'Text to keep at hand', 'aria-label': 'Favourite text', value: ui.favText, oninput: (e) => { ui.favText = e.target.value; } }),
          el('input', { class: 'set-select clip-name', type: 'text', placeholder: 'Name (optional)', 'aria-label': 'Favourite name', value: ui.favName, oninput: (e) => { ui.favName = e.target.value; } }),
          UI.Btn('Add', { small: true, icon: 'fa-solid fa-star', onclick: () => {
            if (!ui.favText.trim()) return;
            call('add', { text: ui.favText, name: ui.favName }).then(() => { ui.favText = ''; ui.favName = ''; redraw(); });
          } })),
          { note: 'A reply, an address, a command: a favourite is one tap away on the panel and never expires.' }),
        settingRow('Clear history', UI.Btn('Clear', { small: true, icon: 'fa-regular fa-trash-can', onclick: () => {
          if (confirm(`Forget the ${v.items.length - favs} copies in the history? Favourites stay.`)) call('clear');
        } }), { note: 'Forgets every copy but the favourites.', last: true }));
    }
    return setCard('fa-solid fa-clipboard-list', 'Clipboard history', v.enabled ? (v.paused ? 'paused' : 'on') : 'off', ...rows);
  }

  root.SettingsClipboard = { card };
})(window);
