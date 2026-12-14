// Xenon-Edge: the Diagnostics page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One place that says what works, what does not and what to do about it:
// the app and its agent, the panel's three links (USB, display, picture
// control), touch, the desktop around it, and which readings this machine
// has. The checks are made in the main process (ui/diagnostics.js); this
// page only shows them.
//
// It looks when you open the page or press Check again, and then stands
// still: nothing here polls.
'use strict';

const diagUi = { result: null, running: false, error: '' };

// Every state has a word and a shape of its own, so none is told by colour alone.
const DIAG = {
  problem: { word: 'Problem', icon: 'fa-solid fa-circle-xmark' },
  warn: { word: 'Note', icon: 'fa-solid fa-triangle-exclamation' },
  unknown: { word: 'Not known', icon: 'fa-solid fa-circle-question' },
  ok: { word: 'Fine', icon: 'fa-solid fa-circle-check' },
  off: { word: 'Off', icon: 'fa-regular fa-circle' },
};

function diagRun() {
  if (diagUi.running) return;
  diagUi.running = true;
  diagUi.error = '';
  render();
  api.diagnosticsRun()
    .then((r) => { if (r) diagUi.result = r; else diagUi.error = 'The checks could not be run.'; })
    .catch((e) => { diagUi.error = `The checks could not be run. ${e.message || e}`; })
    .finally(() => { diagUi.running = false; render(); });
}

// "2 problems · 1 note · 3 not known · 14 fine". Zero counts are left out,
// except that "fine" always shows.
function diagCounts(c) {
  const part = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : '');
  return [part(c.problem, 'problem', 'problems'), part(c.warn, 'note', 'notes'), part(c.unknown, 'not known', 'not known'), `${c.ok} fine`]
    .filter(Boolean).join(' · ');
}

// The one sentence at the top. "Nothing wrong" is only said of what could be
// looked at: things that could not be checked are named beside it.
function diagVerdict(c) {
  if (c.problem) return { status: 'problem', text: c.problem === 1 ? 'One thing does not work.' : `${c.problem} things do not work.` };
  if (c.warn) return { status: 'warn', text: c.warn === 1 ? 'Everything works. One thing is worth knowing.' : `Everything works. ${c.warn} things are worth knowing.` };
  if (c.unknown) return { status: 'unknown', text: c.unknown === 1 ? 'Nothing wrong in what could be checked. One thing could not be checked.' : `Nothing wrong in what could be checked. ${c.unknown} things could not be checked.` };
  return { status: 'ok', text: 'Everything that was checked is fine.' };
}

function diagRow(c) {
  const d = DIAG[c.status] || DIAG.unknown;
  return el('div', { class: `diag-row diag-${c.status}`, 'data-key': c.id },
    el('i', { class: `${d.icon} diag-icon`, 'aria-hidden': 'true' }),
    el('div', { class: 'diag-body' },
      el('div', { class: 'diag-line' }, el('span', {}, el('b', {}, c.title), c.where ? el('span', { class: 'diag-where' }, c.where) : null), el('span', { class: 'diag-word' }, d.word)),
      c.detail ? el('div', { class: 'diag-detail' }, c.detail) : null,
      c.fix && c.status !== 'ok' ? el('div', { class: 'diag-fix' }, el('b', {}, 'What to do'), el('span', {}, c.fix)) : null));
}

function diagGroup(g) {
  const worst = ['problem', 'warn', 'unknown', 'ok', 'off'].find((s) => g.checks.some((c) => c.status === s)) || 'ok';
  const n = (s) => g.checks.filter((c) => c.status === s).length;
  const note = n('problem') ? `${n('problem')} not working` : n('warn') ? `${n('warn')} to know` : n('unknown') ? `${n('unknown')} not known` : 'fine';
  return el('div', { class: `card set-card diag-group diag-is-${worst}`, 'data-key': `group:${g.id}` },
    el('div', { class: 'set-card-head' }, el('i', { class: DIAG[worst].icon, 'aria-hidden': 'true' }), el('b', {}, g.title), el('span', {}, note)),
    g.checks.map(diagRow));
}

PAGES.diagnostics = (host) => {
  if (!diagUi.result && !diagUi.running && !diagUi.error) diagRun();
  const r = diagUi.result;
  const say = (m, bad) => { if (window.UI) UI.toast(m, { kind: bad ? 'error' : 'ok' }); };
  const actions = [
    el('button', { class: 'btn btn-small', disabled: !r || null, onclick: () => api.diagnosticsCopy().then((ok) => say(ok ? 'Report copied. Your home folder, user name and computer name are not in it.' : 'Nothing to copy yet.', !ok)).catch((e) => say(`Not copied. ${e.message || e}`, true)) },
      icon('fa-regular fa-copy', 'margin-right:7px'), 'Copy report'),
    el('button', { class: 'btn btn-small', disabled: !r || null, onclick: () => api.diagnosticsSave().then((res) => { if (res && res.ok) say(`Report saved to ${res.path}`); }).catch((e) => say(`Not saved. ${e.message || e}`, true)) },
      icon('fa-solid fa-file-arrow-down', 'margin-right:7px'), 'Save report…'),
    el('button', { class: 'btn btn-small btn-accent', disabled: diagUi.running || null, onclick: diagRun },
      icon(`fa-solid fa-rotate${diagUi.running ? ' fa-spin' : ''}`, 'margin-right:7px'), diagUi.running ? 'Checking…' : 'Check again'),
  ];
  const verdict = r ? diagVerdict(r.counts) : null;
  const attention = r ? r.groups.flatMap((g) => g.checks.filter((c) => c.status === 'problem' || c.status === 'warn').map((c) => ({ ...c, id: `top:${c.id}`, where: g.title }))) : [];
  attention.sort((a, b) => (a.status === b.status ? 0 : a.status === 'problem' ? -1 : 1));
  patch(host,
    el('div', { class: 'diag' },
      pageHeadBar('Diagnostics', 'what works, what does not, what to do', ...actions),
      diagUi.error ? el('div', { class: 'card diag-summary diag-is-problem' }, el('i', { class: `${DIAG.problem.icon} diag-icon`, 'aria-hidden': 'true' }), el('div', {}, el('b', {}, diagUi.error))) : null,
      !r && !diagUi.error ? el('div', { class: 'card diag-summary' }, el('i', { class: 'fa-solid fa-rotate fa-spin diag-icon', 'aria-hidden': 'true' }), el('div', {}, el('b', {}, 'Looking…'))) : null,
      r ? el('div', { class: `card diag-summary diag-is-${verdict.status}`, role: 'status' },
        el('i', { class: `${DIAG[verdict.status].icon} diag-icon`, 'aria-hidden': 'true' }),
        el('div', {},
          el('b', {}, verdict.text),
          el('div', { class: 'diag-detail' }, `${diagCounts(r.counts)}${r.at ? ` · checked ${r.at}` : ''}`))) : null,
      attention.length ? el('div', { class: 'card set-card diag-group diag-attention', 'data-key': 'attention' },
        el('div', { class: 'set-card-head' }, el('i', { class: 'fa-solid fa-list-check', 'aria-hidden': 'true' }), el('b', {}, 'Needs a look'), el('span', {}, 'what does not work first')),
        attention.map(diagRow)) : null,
      r ? el('div', { class: 'diag-groups' }, r.groups.map(diagGroup)) : null,
      el('div', { class: 'set-msg' }, 'Nothing on this page is sent anywhere. Copy report and Save report… give you the same list as text, to paste into an issue; your home folder, user name, computer name and network card addresses are taken out, and the panel’s serial number is cut to its last four characters.')));
};

// Coming back to the page looks again: what it showed may be hours old.
{
  const nav = document.querySelector('.nav-item[data-tab="diagnostics"]');
  if (nav) nav.addEventListener('click', () => { if (diagUi.result) diagRun(); });
}
