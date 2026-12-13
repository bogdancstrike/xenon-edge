// Xenon-Edge: Settings › Pages by app. Rules that move the panel to a page
// when an app comes to the front (and back when it leaves). The rules are
// app prefs; the main process applies them (page-rules.js).
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';

  const ui = { pages: null, apps: [], asked: false, status: null, edits: {} };
  const redraw = () => { if (typeof render === 'function') render(); };
  function load(force) {
    if ((ui.asked && !force) || !root.edgeline) return;
    ui.asked = true;
    root.edgeline.call('pages.get').then((d) => { ui.pages = (d.pages || []).map((p) => ({ id: p.id, name: p.name || p.id })); redraw(); }).catch(() => { ui.pages = []; redraw(); });
    // The apps used this week, most used first, to pick from.
    root.edgeline.call('activity.get', { days: 7 }).then((a) => {
      const time = new Map();
      for (const d of a.days || []) for (const x of d.apps || []) {
        const k = x.wmClass || x.key;
        if (!k || /edgeline|xenon/i.test(k)) continue;   // not this app
        const t = time.get(k) || { name: x.name || k, s: 0 };
        t.s += x.seconds || 0; time.set(k, t);
      }
      ui.apps = [...time.entries()].sort((p, q) => q[1].s - p[1].s).slice(0, 40).map(([k, v]) => ({ key: k, name: v.name }));
      redraw();
    }).catch(() => {});
    if (root.edgeline.pageRulesStatus) root.edgeline.pageRulesStatus().then((s) => { ui.status = s; redraw(); }).catch(() => {});
  }
  const rules = () => (prefs().pageRules || []).map((r) => ({ ...r }));
  const save = (list) => setPref({ pageRules: list });
  const pageName = (id) => { const p = (ui.pages || []).find((x) => x.id === id); return p ? p.name : id; };

  function ruleRow(r, i, list) {
    const edit = ui.edits[i];
    const app = el('input', {
      class: 'set-select pr-app', type: 'text', spellcheck: 'false', list: 'pr-apps', placeholder: 'App, e.g. steam',
      'aria-label': `Rule ${i + 1}: app`, value: edit !== undefined ? edit : r.app,
      oninput: (e) => { ui.edits[i] = e.target.value; },
      onchange: (e) => { delete ui.edits[i]; list[i].app = e.target.value; save(list); },
    });
    const pages = ui.pages || [];
    const page = el('select', { class: 'set-select pr-page', 'aria-label': `Rule ${i + 1}: page`, onchange: (e) => { list[i].page = e.target.value; save(list); } },
      [!r.page || !pages.some((p) => p.id === r.page) ? el('option', { value: r.page || '', selected: true }, r.page ? `${r.page} (gone)` : 'Choose a page') : null,
        ...pages.map((p) => el('option', { value: p.id, selected: p.id === r.page || null }, p.name))]);
    const on = toggle(r.on !== false, () => { list[i].on = r.on === false; save(list); }, { label: `Rule ${i + 1} on` });
    const up = el('button', { class: 'icon-btn', disabled: i === 0 || null, 'aria-label': 'Raise rule priority', title: 'Move up', onclick: () => {
      ui.edits = {};
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      save(list);
    } }, el('i', { class: 'fa-solid fa-arrow-up' }));
    const del = el('button', { class: 'icon-btn pr-del', title: 'Remove this rule', 'aria-label': `Remove rule ${i + 1}`, onclick: () => { ui.edits = {}; list.splice(i, 1); save(list); } },
      el('i', { class: 'fa-regular fa-trash-can' }));
    return el('div', { class: 'set-row pr-rule' }, el('span', { class: 'pr-when' }, 'When'), app, el('span', { class: 'pr-arrow' }, 'is in front, show'), page, on, up, del);
  }

  function card() {
    load();
    const p = prefs();
    const list = rules();
    const st = ui.status;
    let now = '';
    if (p.pageRulesOn && st) {
      if (st.manual) now = 'Manual page until the foreground app changes.';
      else if (st.held) now = `Now showing ${pageName(st.held.page)} for ${st.held.app || 'an app'}${p.pageRulesBack && st.held.before ? `; back to ${pageName(st.held.before)} after` : ''}.`;
      else if (st.last && st.last.app) now = `In front: ${st.last.app}, no rule for it.`;
    }
    const rows = [
      settingRow('Switch pages by app', toggle(!!p.pageRulesOn, () => setPref({ pageRulesOn: !p.pageRulesOn }), { label: 'Switch pages by app' }),
        { note: p.pageRulesOn
          ? (now || 'The panel moves to a rule’s page when that app comes to the front. First matching rule wins. Pick a page by hand and the rule lets go.')
          : 'Off. Turn it on to have the panel show your Gaming page when Steam is in front, the Coding page with your editor, and so on.' }),
    ];
    if (p.pageRulesOn) {
      rows.push(settingRow('Go back when the app leaves', toggle(p.pageRulesBack !== false, () => setPref({ pageRulesBack: p.pageRulesBack === false }), { label: 'Go back when the app leaves' }),
        { note: 'Return to the page you were on before, when no rule matches the app in front.' }));
      const paused = p.pageRulesPauseUntil > Date.now();
      rows.push(settingRow('Automatic switching', UI.Btn(paused ? 'Resume' : 'Pause for 1 hour', { small: true,
        onclick: () => setPref({ pageRulesPauseUntil: paused ? 0 : Date.now() + 3600000 }) }),
        { note: paused ? 'Paused until ' + new Date(p.pageRulesPauseUntil).toLocaleTimeString() : 'App rules take priority over timed rotation.' }));
      if (st && st.events && st.events.length) rows.push(el('details', { class: 'set-msg', open: ui.logOpen, ontoggle: (e) => { ui.logOpen = e.target.open; } }, el('summary', {}, 'Recent page changes'),
        ...st.events.map(x => el('div', {}, new Date(x.at).toLocaleTimeString() + ' · ' + x.reason + ' · ' + pageName(x.page)))));
      rows.push(el('datalist', { id: 'pr-apps' }, ui.apps.map((a) => el('option', { value: a.key }, a.name))));
      list.forEach((r, i) => rows.push(ruleRow(r, i, list)));
      const firstPage = (ui.pages && ui.pages[0] && ui.pages[0].id) || '';
      rows.push(settingRow(list.length ? 'Add a rule' : 'No rules yet', UI.Btn('Add a rule', { small: true, icon: 'fa-solid fa-plus', onclick: () => { list.push({ app: '', page: firstPage, on: true }); save(list); } }),
        { note: ui.apps.length ? `The app box suggests what you used this week (${ui.apps.slice(0, 3).map((a) => a.name).join(', ')}…). Any part of the app’s name or window class works.` : 'Type any part of the app’s name or window class, e.g. firefox, code, steam.', last: true }));
    }
    return setCard('fa-solid fa-shuffle', 'Pages by app', p.pageRulesOn ? `${list.filter((r) => r.on !== false && r.app && r.page).length} on` : 'off', ...rows);
  }

  if (root.edgeline && root.edgeline.onEvent) {
    root.edgeline.onEvent((msg) => {
      if (msg.event === 'pages' || msg.event === 'activity') {
        ui.asked = false;
        if (state.tab === 'settings') redraw();
      }
    });
    root.edgeline.onStatus(() => { ui.asked = false; });
    root.edgeline.onAppPrefs(() => { ui.asked = false; });
  }
  root.SettingsPageRules = { card, refresh: () => load(true) };
})(window);
