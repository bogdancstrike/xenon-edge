// Xenon-Edge: Settings › Earlier versions of your pages. The agent keeps the
// pages as they were before each of the last three saves and at the end of
// each of the last fourteen days; this lists them and brings one back.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const ui = { list: null, asked: false, error: '', busy: '' };
  const redraw = () => { if (typeof render === 'function') render(); };

  function load(force) {
    if ((ui.asked && !force) || !root.edgeline) return;
    ui.asked = true;
    root.edgeline.call('pages.revisions')
      .then((r) => { ui.list = r.revisions || []; ui.error = ''; redraw(); })
      // An agent from before this feature does not know the call.
      .catch((e) => { ui.list = []; ui.error = /unknown method|not found/i.test(e.message) ? 'old-agent' : e.message; redraw(); });
  }

  const SAVE_TITLES = { 'pages.json.1': 'Before the last change', 'pages.json.2': 'Two changes back', 'pages.json.3': 'Three changes back' };

  // What one version is called and what is said about it. Pure: `now` and
  // the locale come in, so it can be tested.
  function describe(rev, now, locale) {
    const at = new Date(rev.modified);
    const known = !isNaN(at);
    const sameDay = known && at.toDateString() === new Date(now).toDateString();
    const time = known ? at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '';
    const date = known ? at.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    const when = !known ? 'time not known' : sameDay ? `today at ${time}` : `${date} at ${time}`;
    let title;
    if (rev.kind === 'day') title = known ? `End of ${date}` : 'End of a day';
    else if (rev.kind === 'damaged') title = 'A damaged file, set aside';
    else title = SAVE_TITLES[rev.name] || 'An earlier save';
    // Two sentences, kept apart: what it holds and when it is from. Each is
    // shown and translated on its own, so no sentence has a sentence inside.
    let what;
    let saved;
    if (rev.kind === 'damaged') {
      what = `Could not be read as pages. Kept as ${rev.name} in the settings folder for you to look at; it cannot be restored from here.`;
      saved = `Set aside ${when}.`;
    } else {
      if (!rev.valid) {
        what = 'This copy cannot be read as pages, so it cannot be restored.';
      } else {
        const names = (rev.pageNames || []).filter(Boolean);
        const more = rev.pages - names.length;
        const list = names.length ? `: ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}` : '';
        what = `${rev.pages} ${rev.pages === 1 ? 'page' : 'pages'}${list}.`;
      }
      saved = `${rev.kind === 'day' ? 'Last changed' : 'Saved'} ${when}.`;
    }
    return { title, what, saved, detail: `${what} ${saved}`, when, canRestore: !!rev.valid && rev.kind !== 'damaged' };
  }

  function restore(rev, d) {
    if (ui.busy) return;
    // A system dialog is not translated on its way to the screen like the page is.
    const t = (text) => (root.I18N && I18N.t ? I18N.t(text) : text);
    const ask = [t(`Bring back your pages as they were ${d.when}?`), `${t(d.what)} ${t(d.saved)}`,
      t('The pages you have now are kept as "Before the last change", so you can come back to them the same way.')].join('\n\n');
    if (!confirm(ask)) return;
    ui.busy = rev.name;
    redraw();
    root.edgeline.call('pages.restoreRevision', { name: rev.name, ifModified: rev.modified })
      .then(() => {
        if (root.UI) UI.toast(`Your pages are back as they were ${d.when}.`);
      })
      .catch((e) => {
        if (root.UI) UI.toast(/^changed:/.test(e.message)
          ? 'The pages were saved again since this list was made. Nothing was restored; the list is up to date now.'
          : 'Not restored. ' + e.message, { kind: 'error' });
      })
      .finally(() => { ui.busy = ''; load(true); });
  }

  function row(rev) {
    const d = describe(rev, Date.now(), root.I18N && I18N.locale ? I18N.locale() : undefined);
    const control = d.canRestore
      ? UI.Btn(ui.busy === rev.name ? 'Restoring…' : 'Restore…', { small: true, icon: 'fa-solid fa-clock-rotate-left', disabled: !!ui.busy,
        onclick: () => restore(rev, d) })
      : el('span', { class: 'set-msg', style: 'padding:0' }, 'Cannot be restored');
    return settingRow(d.title, control, { note: [el('span', {}, d.what), ' ', el('span', {}, d.saved)], key: 'pv:' + rev.name });
  }

  function card() {
    load();
    const list = ui.list;
    const rows = [];
    if (!list) {
      rows.push(el('div', { class: 'set-msg' }, 'Looking for earlier versions…'));
    } else if (ui.error === 'old-agent') {
      rows.push(el('div', { class: 'set-msg' }, 'The agent that is running is older than this window and does not keep a list yet. Restart Xenon-Edge to see earlier versions here.'));
    } else if (ui.error) {
      rows.push(el('div', { class: 'set-msg' }, 'Could not list earlier versions. ' + ui.error));
    } else if (!list.length) {
      rows.push(el('div', { class: 'set-msg' }, 'None yet. A copy is kept each time your pages change, and one for each day they changed.'));
    } else {
      const saves = list.filter((r) => r.kind === 'save');
      const days = list.filter((r) => r.kind === 'day');
      const damaged = list.filter((r) => r.kind === 'damaged');
      saves.forEach((r) => rows.push(row(r)));
      if (days.length) {
        rows.push(el('details', { class: 'pv-days', open: ui.daysOpen || null, ontoggle: (e) => { ui.daysOpen = e.target.open; } },
          el('summary', { class: 'set-msg' }, `Earlier days (${days.length})`),
          days.map(row)));
      }
      damaged.forEach((r) => rows.push(row(r)));
    }
    rows.push(el('div', { class: 'set-btns' },
      UI.Btn('Look again', { small: true, icon: 'fa-solid fa-rotate', onclick: () => { ui.list = null; load(true); redraw(); } }),
      UI.Btn('Open the settings folder', { small: true, icon: 'fa-solid fa-folder-open', onclick: () => root.edgeline.openConfigFolder() })));
    rows.push(el('div', { class: 'set-msg' }, 'Kept on this computer by the agent: the pages before each of the last three changes, and as they stood at the end of each of the last 14 days they changed. Restoring replaces every page and profile with that version; widget accounts and app settings are not touched.'));
    const count = list ? list.filter((r) => r.valid && r.kind !== 'damaged').length : 0;
    return setCard('fa-solid fa-clock-rotate-left', 'Earlier versions of your pages', list ? `${count} kept` : null, ...rows);
  }

  if (root.edgeline && root.edgeline.onEvent) {
    // Every save moves the copies along, so a list from before it is stale.
    root.edgeline.onEvent((msg) => {
      if (msg.event !== 'pages') return;
      ui.asked = false;
      if (typeof state !== 'undefined' && state.tab === 'settings') redraw();
    });
    root.edgeline.onStatus(() => { ui.asked = false; });
  }
  root.SettingsPageVersions = { card, describe, refresh: () => load(true) };
})(typeof window !== 'undefined' ? window : globalThis);
