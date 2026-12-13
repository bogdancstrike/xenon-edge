// Notes & Tasks: to-do lists, notes and a sticky-note board on the panel.
// One notebook (a storage key) can be shown by several tiles at once; every
// change is written through storage and the other tiles redraw from it.
// The same page draws the plugin's single widgets too: props.view names one
// of WIDGETS (checklist, today, sticky, capture); anything else is the
// original tile, whose own "view" setting picks tasks, notes or board.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

(function () {
  const E = window.edgeline;
  const M = window.NotesModel;
  const app = document.getElementById('app');

  let props = {};
  let doc = M.empty();
  let lastJson = '';
  let key = 'nb:main';
  let tab = 'tasks';         // tasks | notes | board  (view "all")
  let listId = null;          // the task list shown
  let sheet = null;           // the open editor, if any
  let toastEl = null;
  const WIDGETS = ['checklist', 'today', 'sticky', 'capture'];
  const VIEW = () => (WIDGETS.includes(props.view) ? props.view : 'full');
  // This tile's own choices (the list, the sticky note shown), kept in the
  // shared store under a key of its own so they survive a restart.
  let picks = {};
  const pickKey = () => 'pick:' + String(E.tile || 'tile').slice(0, 60);

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const I = {
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7',
    tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
    note: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h5',
    board: 'M4 4h7v7H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 13h7v7H4z',
    flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
    pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v8',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    kbd: 'M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10',
    minus: 'M5 12h14',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  };

  // ------------------------------------------------------------- storage

  const nbKey = () => 'nb:' + (String(props.notebook || 'Main').trim().toLowerCase().slice(0, 40) || 'main');

  async function load() {
    let raw = null;
    try { raw = await E.storage.get(key); } catch { /* a first run */ }
    const fresh = M.normalise(raw);
    const json = JSON.stringify(fresh);
    if (json === lastJson) return;
    lastJson = json;
    doc = fresh;
    render();
  }

  // Every change starts from what is stored now, so two tiles editing the
  // same notebook keep each other's changes.
  let chain = Promise.resolve();
  function mutate(fn) {
    chain = chain.then(async () => {
      let raw = null;
      try { raw = await E.storage.get(key); } catch (e) {
        E.toast('Could not read notes. Changes were not saved.');
        render();
        return null;
      }
      const fresh = M.normalise(raw);
      const result = fn(fresh);
      try { await E.storage.set(key, fresh); } catch (e) {
        E.toast('Could not save: ' + (e.message || e));
        render();
        return null;
      }
      doc = fresh;
      lastJson = JSON.stringify(fresh);
      render();
      return result;
    });
    return chain;
  }

  // ------------------------------------------------------------- layout

  const W = () => innerWidth, H = () => innerHeight;
  const views = () => (props.view === 'tasks' || props.view === 'notes' || props.view === 'board') ? [props.view] : ['tasks', 'notes', 'board'];
  const current = () => (views().length === 1 ? views()[0] : tab);

  function applyLook() {
    const root = document.documentElement;
    root.classList.toggle('compact', W() < 640 || H() < 330);
    root.classList.toggle('tiny', W() < 420 || H() < 250);
    root.style.setProperty('--k', String((+props.textSize || 100) / 100));
    if (props.accent) root.style.setProperty('--acc', props.accent); else root.style.removeProperty('--acc');
  }

  function render() {
    applyLook();
    const wv = VIEW();
    document.documentElement.dataset.view = wv;
    if (wv !== 'full') { renderWidget(wv); return; }
    const view = current();
    const scrollKeep = app.querySelector('.scroll');
    const top = scrollKeep ? scrollKeep.scrollTop : 0;
    app.innerHTML = header(view) + (view === 'tasks' ? tasksView() : view === 'notes' ? notesView() : boardView());
    const sc = app.querySelector('.scroll');
    if (sc) { sc.scrollTop = top; dragScroll(sc); }
    if (view === 'board') wireBoard();
  }

  function header(view) {
    const vs = views();
    const open = doc.tasks.filter((t) => !t.done).length;
    const counts = { tasks: open, notes: doc.notes.length, board: doc.stickies.length };
    const names = { tasks: 'Tasks', notes: 'Notes', board: 'Board' };
    const icons = { tasks: I.tasks, notes: I.note, board: I.board };
    let left;
    if (vs.length > 1) {
      left = `<div class="tabs">${vs.map((v) => `<button class="tab${v === view ? ' on' : ''}" data-tab="${v}">${svg(icons[v])}<span class="lbl">${names[v]}</span><span class="n">${counts[v]}</span></button>`).join('')}</div>`;
      if (props.title) left = `<div class="title">${esc(props.title)}</div>` + left;
    } else {
      left = `<div class="title">${esc(props.title || names[view])}${vs[0] === 'tasks' ? ` · ${open} open` : ''}</div>`;
    }
    const addLabel = { tasks: 'Add a task', notes: 'Add a note', board: 'Add a sticky note' }[view];
    return `<div class="hdr">${left}<div class="sp"></div><button class="add" data-act="add" aria-label="${addLabel}">${svg(I.plus)}</button></div>`;
  }

  // ------------------------------------------------------------- tasks

  function activeList() {
    if (!doc.lists.some((l) => l.id === listId)) listId = doc.lists[0].id;
    return doc.lists.find((l) => l.id === listId);
  }

  function tasksView() {
    const list = activeList();
    const mine = doc.tasks.filter((t) => t.list === list.id);
    const { open, done } = M.sortTasks(mine, props.sort);
    const total = mine.length;
    let chips = '';
    if (H() >= 300) {
      chips = `<div class="lists">${doc.lists.map((l) => {
        const n = doc.tasks.filter((t) => t.list === l.id && !t.done).length;
        return `<button class="chip${l.id === list.id ? ' on' : ''}" data-list="${l.id}"><i class="dot" style="background:${l.color}"></i>${esc(l.name)}${n ? ` <span class="el-muted">${n}</span>` : ''}${l.id === list.id ? svg(I.edit, 'i sm') : ''}</button>`;
      }).join('')}<button class="chip" data-act="new-list" aria-label="New list">${svg(I.plus)}</button></div>`;
    }
    const pct = total ? Math.round((done.length / total) * 100) : 0;
    const progress = total && H() >= 260 ? `<div class="progress"><span>${done.length} of ${total} done</span><div class="bar"><i style="width:${pct}%"></i></div></div>` : '';
    let body;
    if (!total) {
      body = `<button class="task addrow" data-act="add">${svg(I.plus)}<span>Add a task</span></button><div class="empty small"><div class="big">${svg(I.check)}</div><div>Nothing to do in ${esc(list.name)}.</div></div>`;
    } else {
      const addRow = `<button class="task addrow" data-act="add">${svg(I.plus)}<span>Add a task</span></button>`;
      body = open.length ? open.map(taskRow).join('') + addRow : `<div class="empty small"><div class="big">🎉</div><div>All done!</div></div>` + addRow;
      if (done.length && props.showDone !== false) {
        body += `<div class="sect">Completed · ${done.length}<button data-act="clear-done">Clear</button></div>` + done.map(taskRow).join('');
      }
    }
    return chips + progress + `<div class="scroll">${body}</div>`;
  }

  function taskRow(t) { return rowHtml(t, {}); }

  // o.list: show the task's list; o.noDue: leave the due day out (a heading says it).
  function rowHtml(t, o) {
    const due = o.noDue ? null : M.dueInfo(t.due);
    const meta = [];
    if (o.list) { const l = doc.lists.find((x) => x.id === t.list); if (l) meta.push(`<span class="lst"><i class="dot" style="background:${l.color}"></i>${esc(l.name)}</span>`); }
    if (due) meta.push(`<span class="due ${due.cls}">${due.text}</span>`);
    if (t.pri) meta.push(`<span class="flag p${t.pri}">${svg(I.flag)}</span>`);
    return `<div class="task${t.done ? ' done' : ''}" data-task="${t.id}">
      <button class="check p${t.pri}" data-act="toggle" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${svg(I.check)}</button>
      <div class="body" data-act="edit-task"><div class="txt">${esc(t.text)}</div>${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}</div>
      ${props.rowDelete === false ? '' : `<button class="del" data-act="del-task" aria-label="Delete task">${svg(I.minus)}</button>`}
    </div>`;
  }

  // ------------------------------------------------------------- notes

  function notesView() {
    if (!doc.notes.length) {
      return `<div class="scroll"><div class="empty"><div class="big">${svg(I.note)}</div><div>No notes yet.</div><div class="hint">Tap + to write one.</div></div></div>`;
    }
    const cols = Math.max(1, Math.min(5, Math.floor(W() / 300)));
    const notes = [...doc.notes].sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
    const when = (t) => {
      if (!t) return '';
      const d = new Date(t), now = new Date();
      return M.dayKey(d) === M.dayKey(now) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    };
    return `<div class="scroll"><div class="grid" style="--cols:${cols}">${notes.map((n) => `
      <div class="note ${n.color === 'plain' ? 'dark' : ''}" data-note="${n.id}" ${n.color !== 'plain' ? `style="background:var(--sticky-${n.color})"` : ''}>
        ${n.pinned ? `<span class="pin">${svg(I.pin)}</span>` : ''}
        ${n.title ? `<h3>${esc(n.title)}</h3>` : ''}
        ${n.body ? `<p>${esc(n.body)}</p>` : (!n.title ? '<p class="el-muted">Empty note</p>' : '')}
        <div class="when">${when(n.updated)}</div>
      </div>`).join('')}</div></div>`;
  }


  // ------------------------------------------------------------- single widgets

  function renderWidget(v) {
    const keep = app.querySelector('.scroll');
    const top = keep ? keep.scrollTop : 0;
    app.innerHTML = v === 'checklist' ? checklistView() : v === 'today' ? todayView() : v === 'sticky' ? stickyView() : captureView();
    const sc = app.querySelector('.scroll');
    if (sc) { sc.scrollTop = top; dragScroll(sc); }
    if (v === 'sticky') fitSticky();
  }

  function savePicks() { E.storage.set(pickKey(), picks).catch(() => {}); }
  async function loadPicks() {
    try { const p = await E.storage.get(pickKey()); picks = p && typeof p === 'object' ? p : {}; } catch { picks = {}; }
  }

  // A ring of done / all; the label sits inside.
  function ring(frac, label, cls = '') {
    const C = 2 * Math.PI * 16;
    const f = Math.max(0, Math.min(1, frac || 0));
    return `<div class="ring${cls ? ' ' + cls : ''}"><svg viewBox="0 0 40 40"><circle class="rt" cx="20" cy="20" r="16"/>`
      + (f > 0 ? `<circle class="ra" cx="20" cy="20" r="16" stroke-dasharray="${(C * f).toFixed(2)} ${C.toFixed(2)}"/>` : '') + `</svg><span>${label}</span></div>`;
  }
  const ago = (t) => {
    const s = Math.max(0, (Date.now() - t) / 1000);
    return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
  };
  const addRow = (label) => `<button class="task addrow" data-act="add">${svg(I.plus)}<span>${label}</span></button>`;

  // The list a checklist shows: the one named in its settings, else the one
  // picked on the widget, else the first.
  function namedList() {
    const n = String(props.listName || '').trim().toLowerCase();
    return n ? doc.lists.find((l) => l.name.trim().toLowerCase() === n) : null;
  }
  const checklistList = () => namedList() || doc.lists.find((l) => l.id === picks.list) || doc.lists[0];

  function checklistView() {
    const list = checklistList();
    listId = list.id;
    const mine = doc.tasks.filter((t) => t.list === list.id);
    const { open, done } = M.sortTasks(mine, props.sort);
    const total = mine.length;
    const canSwitch = !namedList() && doc.lists.length > 1;
    const head = `<div class="whd">${ring(total ? done.length / total : 0, total ? `${done.length}/${total}` : '0', total && !open.length ? 'full' : '')}
      <button class="wtitle" data-act="${canSwitch ? 'cl-next' : 'noop'}" ${canSwitch ? 'aria-label="Next list"' : ''}>
        <b><i class="dot" style="background:${list.color}"></i><span>${esc(props.title || list.name)}</span>${canSwitch ? svg(I.right, 'i sm') : ''}</b>
        <small>${open.length ? `${open.length} to do` : total ? 'All done' : 'No tasks yet'}${done.length ? ` · ${done.length} done` : ''}</small></button>
      <button class="add" data-act="add" aria-label="Add a task">${svg(I.plus)}</button></div>`;
    let body = open.map(taskRow).join('');
    if (!open.length) body = total ? `<div class="empty small"><div class="big">🎉</div><div>All done!</div></div>` : `<div class="empty small"><div class="big">${svg(I.check)}</div><div>Nothing to do in ${esc(list.name)}.</div></div>`;
    body += addRow('Add a task');
    if (done.length && props.showDone !== false) body += `<div class="sect">Completed · ${done.length}<button data-act="clear-done">Clear</button></div>` + done.map(taskRow).join('');
    return head + `<div class="scroll">${body}</div>`;
  }

  function todayView() {
    const win = Math.max(0, Math.min(7, parseInt(props.dueWindow == null ? '1' : props.dueWindow, 10) || 0));
    const now = new Date();
    const tk = M.dayKey(now), lastK = M.dayKey(M.addDays(now, win));
    const inScope = (t) => t.due && t.due <= lastK;
    const open = doc.tasks.filter((t) => !t.done && inScope(t));
    const doneToday = doc.tasks.filter((t) => t.done && inScope(t) && t.doneAt && M.dayKey(new Date(t.doneAt)) === tk);
    const all = open.length + doneToday.length;
    const byPri = (a, b) => b.pri - a.pri || a.order - b.order;
    const groups = [];
    const late = open.filter((t) => t.due < tk).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : byPri(a, b)));
    if (late.length) groups.push({ h: 'Overdue', cls: 'late', items: late, due: true });
    for (let d = 0; d <= win; d++) {
      const k = M.dayKey(M.addDays(now, d));
      const items = open.filter((t) => t.due === k).sort(byPri);
      if (items.length) groups.push({ h: d === 0 ? 'Today' : M.dueInfo(k, now).text, cls: d === 0 ? 'today' : '', items });
    }
    const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const head = `<div class="whd">${ring(all ? doneToday.length / all : 0, all ? `${doneToday.length}/${all}` : svg(I.cal), all && !open.length ? 'full' : '')}
      <div class="wtitle"><b><span>${win ? 'Due soon' : 'Today'}</span></b><small>${date} · ${open.length ? `${open.length} to do` : 'all clear'}</small></div>
      <button class="add" data-act="add" aria-label="Add a task for today">${svg(I.plus)}</button></div>`;
    let body = groups.map((g) => `<div class="sect ${g.cls}">${g.h} · ${g.items.length}</div>` + g.items.map((t) => rowHtml(t, { list: doc.lists.length > 1, noDue: !g.due })).join('')).join('');
    if (!open.length) {
      body = `<div class="empty small"><div class="big">${doneToday.length ? '🎉' : svg(I.cal)}</div><div>${doneToday.length ? 'All done for today!' : 'Nothing due.'}</div>`
        + `${doneToday.length ? '' : '<div class="hint">Tasks with a due day show up here.</div>'}</div>`;
    }
    body += addRow('Add a task for today');
    if (doneToday.length && props.showDone !== false) body += `<div class="sect">Done today · ${doneToday.length}</div>` + doneToday.map((t) => rowHtml(t, { list: doc.lists.length > 1 })).join('');
    return head + `<div class="scroll">${body}</div>`;
  }

  // Sticky notes in the order they were made (their ids start with the time).
  function stickyPicked() {
    const list = [...doc.stickies].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (!list.length) return { list, s: null, i: -1 };
    const mode = props.stickyShow || 'pick';
    let s;
    if (mode === 'top') s = list.reduce((m, x) => (x.z > m.z ? x : m));
    else if (mode === 'newest') s = list[list.length - 1];
    else s = list.find((x) => x.id === picks.sticky) || list.reduce((m, x) => (x.z > m.z ? x : m));
    return { list, s, i: list.indexOf(s) };
  }

  function stickyView() {
    const { list, s, i } = stickyPicked();
    if (!s) {
      return `<div class="one-wrap"><button class="one-sticky blank" data-act="st-add"><span class="big">${svg(I.plus)}</span><span>Add a sticky note</span></button></div>`;
    }
    const tilt = props.tilt !== false ? Math.max(-2.5, Math.min(2.5, s.rot)) : 0;
    const nav = (props.stickyShow || 'pick') === 'pick' && list.length > 1;
    const dots = list.length <= 12 ? list.map((x, j) => `<i class="${j === i ? 'on' : ''}" style="background:var(--sticky-${x.color})"></i>`).join('') : `<em>${i + 1}/${list.length}</em>`;
    return `<div class="one-wrap"><div class="one-sticky" data-act="st-open" style="background:var(--sticky-${s.color});transform:rotate(${tilt}deg)">
        <div class="ost${s.text ? '' : ' ph'}">${s.text ? esc(s.text) : 'Tap to write'}</div></div>
      <div class="ost-bar">${nav ? `<button data-act="st-prev" aria-label="Previous sticky note">${svg(I.left)}</button><span class="dots">${dots}</span><button data-act="st-next" aria-label="Next sticky note">${svg(I.right)}</button>` : ''}
        <button class="plus" data-act="st-add" aria-label="Add a sticky note">${svg(I.plus)}</button></div></div>`;
  }

  // The biggest text that fits the note.
  function fitSticky() {
    const el = app.querySelector('.ost');
    if (!el || el.classList.contains('ph')) return;
    const k = (+props.textSize || 100) / 100;
    let lo = 12, hi = Math.round(Math.max(16, Math.min(110, H() * 0.24)) * k);
    el.style.fontSize = hi + 'px';
    if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      el.style.fontSize = mid + 'px';
      if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) lo = mid; else hi = mid;
    }
    el.style.fontSize = lo + 'px';
  }

  const captureListId = () => (namedList() || doc.lists[0]).id;
  const CAP = {
    task: { icon: I.tasks, label: 'Task', sub: () => `to ${esc((namedList() || doc.lists[0]).name)}` },
    note: { icon: I.note, label: 'Note', sub: () => `${doc.notes.length} in notes` },
    sticky: { icon: I.board, label: 'Sticky', sub: () => `${doc.stickies.length} on the board` },
  };

  function recentItems(n) {
    const stamp = (id) => { const t = parseInt(String(id).slice(0, 8), 36); return t > 1.5e12 && t < 4e12 ? t : 0; };
    return [
      ...doc.tasks.map((t) => ({ kind: 'task', id: t.id, text: t.text, at: t.created || stamp(t.id), done: t.done })),
      ...doc.notes.map((x) => ({ kind: 'note', id: x.id, text: x.title || x.body.split('\n')[0], at: x.updated || stamp(x.id) })),
      ...doc.stickies.map((x) => ({ kind: 'sticky', id: x.id, text: x.text.split('\n')[0], at: stamp(x.id), color: x.color })),
    ].filter((x) => x.at && x.text).sort((a, b) => b.at - a.at).slice(0, n);
  }

  function captureView() {
    const to = ['task', 'note', 'sticky'].includes(props.captureTo) ? props.captureTo : 'ask';
    const kinds = to === 'ask' ? ['task', 'note', 'sticky'] : [to];
    const wide = W() > H() * 1.7;
    const tight = H() < 200 || W() < 360;
    const btns = `<div class="cap-btns n${kinds.length}">${kinds.map((k) => `<button class="cap cap-${k}" data-act="cap" data-to="${k}">
        <span class="capi">${svg(I.plus)}</span><span class="capt"><b>${kinds.length === 1 ? `New ${CAP[k].label.toLowerCase()}` : CAP[k].label}</b>${tight ? '' : `<small>${CAP[k].sub()}</small>`}</span></button>`).join('')}</div>`;
    const room = wide ? W() >= 560 : H() >= 330;
    if (props.showRecent === false || !room) return `<div class="capw">${btns}</div>`;
    const items = recentItems(wide ? Math.max(3, Math.floor((H() - 60) / 52)) : Math.max(2, Math.floor((H() - 220) / 52)));
    const icon = { task: I.tasks, note: I.note, sticky: I.board };
    const rows = items.length ? items.map((x) => `<button class="rec${x.done ? ' done' : ''}" data-act="rec" data-kind="${x.kind}" data-id="${x.id}">
        <span class="reci"${x.color ? ` style="color:var(--sticky-${x.color})"` : ''}>${svg(icon[x.kind])}</span><span class="rect">${esc(x.text)}</span><span class="reca">${ago(x.at)}</span></button>`).join('')
      : '<div class="hint">What you add shows up here.</div>';
    return `<div class="capw ${wide ? 'row' : 'col'}">${btns}<div class="recent"><div class="sect">Added lately</div>${rows}</div></div>`;
  }

  function added(kind, item) {
    if (!item) return;
    const where = { tasks: 'Tasks', notes: 'Notes', stickies: 'the board' }[kind];
    toast(`Added to ${where}`, () => mutate((d) => M.remove(d, kind, (x) => x.id === item.id)));
  }

  function widgetClick(t) {
    switch (t.dataset.act) {
      case 'add':
        if (VIEW() === 'checklist') openTask(null, { list: checklistList().id });
        else if (VIEW() === 'today') openTask(null, { due: M.dayKey(new Date()), list: activeList().id });
        return true;
      case 'cl-next': {
        const i = doc.lists.findIndex((l) => l.id === checklistList().id);
        picks.list = doc.lists[(i + 1) % doc.lists.length].id;
        savePicks();
        render();
        return true;
      }
      case 'st-prev': case 'st-next': {
        const { list, i } = stickyPicked();
        if (list.length) { picks.sticky = list[(i + (t.dataset.act === 'st-next' ? 1 : -1) + list.length) % list.length].id; savePicks(); render(); }
        return true;
      }
      case 'st-open': { const { s } = stickyPicked(); if (s) openSticky(s.id); return true; }
      case 'st-add': openSticky(null, true, { onAdded: (s) => { if ((props.stickyShow || 'pick') === 'pick') { picks.sticky = s.id; savePicks(); render(); } } }); return true;
      case 'cap': {
        const k = t.dataset.to;
        if (k === 'task') openTask(null, { list: captureListId(), onAdded: (x) => added('tasks', x) });
        else if (k === 'note') openNote(null, { onAdded: (x) => added('notes', x) });
        else openSticky(null, true, { onAdded: (x) => added('stickies', x) });
        return true;
      }
      case 'rec': {
        const id = t.dataset.id;
        if (t.dataset.kind === 'task') openTask(id); else if (t.dataset.kind === 'note') openNote(id); else openSticky(id);
        return true;
      }
      case 'noop': return true;
      default: return false;
    }
  }

  // ------------------------------------------------------------- board

  function boardView() {
    const tilt = props.tilt !== false;
    const items = doc.stickies.map((s) => `
      <div class="sticky" data-sticky="${s.id}" style="left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%;width:${(s.w * 100).toFixed(2)}%;height:${(s.h * 100).toFixed(2)}%;z-index:${s.z};background:var(--sticky-${s.color});--fs:${Math.round(s.fs * (+props.textSize || 100) / 100)}px;transform:rotate(${tilt ? s.rot : 0}deg)">
        <div class="st${s.text ? '' : ' ph'}">${s.text ? esc(s.text) : 'Tap to write'}</div><div class="grip" data-grip></div>
      </div>`).join('');
    const empty = doc.stickies.length ? '' : `<div class="empty"><div class="big">${svg(I.board)}</div><div>An empty board.</div><div class="hint">Tap + for a sticky note, then drag it anywhere.</div></div>`;
    return `<div class="board">${items}${empty}<div class="trash">${svg(I.trash)}</div></div>`;
  }

  // Sticky notes move and resize by drag; a tap (no movement) opens one.
  function wireBoard() {
    const board = app.querySelector('.board');
    const trash = board.querySelector('.trash');
    for (const el of board.querySelectorAll('.sticky')) {
      el.addEventListener('pointerdown', (e) => {
        const id = el.dataset.sticky;
        const s = doc.stickies.find((x) => x.id === id);
        if (!s) return;
        const resize = !!e.target.closest('[data-grip]');
        const br = board.getBoundingClientRect();
        const start = { x: e.clientX, y: e.clientY, sx: s.x, sy: s.y, sw: s.w, sh: s.h };
        let moved = false;
        try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
        const overTrash = (ev) => { const r = trash.getBoundingClientRect(); return ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 20 && ev.clientY <= r.bottom + 20; };
        const move = (ev) => {
          const dx = (ev.clientX - start.x) / br.width, dy = (ev.clientY - start.y) / br.height;
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
          if (!moved) { moved = true; el.classList.add('lift'); if (!resize) trash.classList.add('show'); }
          if (resize) {
            s.w = Math.max(110 / br.width, Math.min(1 - s.x, start.sw + dx));
            s.h = Math.max(90 / br.height, Math.min(1 - s.y, start.sh + dy));
            el.style.width = (s.w * 100) + '%'; el.style.height = (s.h * 100) + '%';
          } else {
            s.x = Math.max(-s.w * 0.4, Math.min(1 - s.w * 0.6, start.sx + dx));
            s.y = Math.max(0, Math.min(1 - s.h * 0.5, start.sy + dy));
            el.style.left = (s.x * 100) + '%'; el.style.top = (s.y * 100) + '%';
            trash.classList.toggle('hot', overTrash(ev));
          }
        };
        const up = (ev) => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          trash.classList.remove('show', 'hot');
          el.classList.remove('lift');
          if (!moved) { openSticky(id); return; }
          if (!resize && overTrash(ev)) {
            el.style.transition = 'transform .25s, opacity .25s';
            el.style.transform = 'scale(.2)'; el.style.opacity = '0';
            setTimeout(() => removeWithUndo('stickies', id, 'Sticky note deleted'), 200);
            return;
          }
          const geo = { x: s.x, y: s.y, w: s.w, h: s.h };
          mutate((d) => {
            const t = d.stickies.find((x) => x.id === id);
            if (!t) return;
            Object.assign(t, geo);
            t.x = Math.max(0, Math.min(0.98, t.x));
            t.z = d.stickies.reduce((m, x) => Math.max(m, x.z), 0) + 1;
          });
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
    }
  }

  // A list that scrolls by dragging (touch on the panel arrives as a mouse
  // drag). A drag that scrolled does not also tap what it started on.
  function dragScroll(el) {
    let start = null, scrolled = false;
    el.addEventListener('pointerdown', (e) => { start = { y: e.clientY, top: el.scrollTop }; scrolled = false; });
    el.addEventListener('pointermove', (e) => {
      if (!start || !(e.buttons & 1)) return;
      const dy = e.clientY - start.y;
      if (!scrolled && Math.abs(dy) > 10) scrolled = true;
      if (scrolled) el.scrollTop = start.top - dy;
    });
    const end = () => { start = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => { if (scrolled) { e.stopPropagation(); e.preventDefault(); scrolled = false; } }, true);
  }

  // ------------------------------------------------------------- actions

  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-act],[data-list],[data-note]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    if (t.dataset.list) {
      if (t.dataset.list === listId) openList(listId); else { listId = t.dataset.list; render(); }
      return;
    }
    if (t.dataset.note) { openNote(t.dataset.note); return; }
    if (VIEW() !== 'full' && widgetClick(t)) return;
    const row = t.closest('[data-task]');
    switch (t.dataset.act) {
      case 'add': {
        const v = current();
        if (v === 'tasks') openTask(null);
        else if (v === 'notes') openNote(null);
        else addStickyNow();
        break;
      }
      case 'toggle': {
        const id = row.dataset.task;
        const was = doc.tasks.find((x) => x.id === id);
        if (was && !was.done) burst(t);
        row.classList.toggle('done');
        const done = !was?.done;
        setTimeout(() => mutate((d) => {
          const task = d.tasks.find((x) => x.id === id);
          if (!task || task.done === done) return null;
          return M.toggleTask(d, id);
        }).then((task) => {
          if (!task?.done) return;
          const stamp = task.doneAt;
          toast('Task completed', () => mutate((d) => {
            const current = d.tasks.find((x) => x.id === id);
            if (current?.done && current.doneAt === stamp) M.toggleTask(d, id);
          }));
        }), done ? 380 : 0);
        break;
      }
      case 'edit-task': openTask(row.dataset.task); break;
      case 'del-task': {
        row.classList.add('gone');
        const id = row.dataset.task;
        setTimeout(() => removeWithUndo('tasks', id, 'Task deleted'), 220);
        break;
      }
      case 'new-list': openList(null); break;
      case 'clear-done': {
        const n = doc.tasks.filter((x) => x.list === listId && x.done).length;
        if (props.confirmClear !== false && !t.dataset.sure) {
          t.dataset.sure = '1'; t.textContent = `Clear ${n}?`;
          setTimeout(() => { if (t.isConnected) { delete t.dataset.sure; t.textContent = 'Clear'; } }, 3000);
          break;
        }
        const lid = listId;
        mutate((d) => M.remove(d, 'tasks', (x) => x.list === lid && x.done)).then((removed) => undoToast(`${n} completed task${n === 1 ? '' : 's'} cleared`, removed));
        break;
      }
      default: break;
    }
  });

  function burst(btn) {
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const colors = [getComputedStyle(document.documentElement).getPropertyValue('--acc') || '#ff5b1e', '#ffd43b', '#69db7c', '#74c0fc'];
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('i');
      p.className = 'burst';
      const a = (i / 10) * Math.PI * 2;
      p.style.cssText = `left:${cx - 4}px;top:${cy - 4}px;background:${colors[i % colors.length]};--dx:${Math.cos(a) * 46}px;--dy:${Math.sin(a) * 46}px`;
      document.body.append(p);
      setTimeout(() => p.remove(), 650);
    }
    btn.classList.add('pop');
  }

  function addStickyNow() {
    const n = doc.stickies.length;
    const color = props.stickyColor && props.stickyColor !== 'cycle' ? props.stickyColor : M.COLORS[n % M.COLORS.length];
    const br = app.querySelector('.board');
    const w = br ? Math.min(0.5, Math.max(0.14, 260 / br.clientWidth)) : 0.2;
    const h = br ? Math.min(0.9, Math.max(0.3, 220 / br.clientHeight)) : 0.42;
    mutate((d) => M.addSticky(d, { color, w, h })).then((s) => s && openSticky(s.id, true));
  }

  function removeWithUndo(kind, id, msg) {
    mutate((d) => M.remove(d, kind, (x) => x.id === id)).then((removed) => undoToast(msg, removed));
  }

  function undoToast(msg, removed) {
    if (!removed || !removed.length) return;
    toast(msg, () => mutate((d) => M.restore(d, removed)));
  }

  function toast(msg, undo) {
    if (toastEl) toastEl.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}<div class="t"><i></i></div>`;
    if (undo) el.querySelector('button').addEventListener('click', () => { el.remove(); undo(); });
    document.body.append(el);
    toastEl = el;
    setTimeout(() => { if (toastEl === el) { el.remove(); toastEl = null; } }, 5000);
  }

  // ------------------------------------------------------------- editors

  // A text field drawn by hand: the panel window never takes keyboard
  // focus, so there is no native input to type into. The touch keyboard
  // and a physical keyboard both feed key() on the active field.
  function makeField({ value = '', placeholder = '', multiline = false, max = 500 }) {
    const el = document.createElement('div');
    el.className = 'field' + (multiline ? ' body' : '');
    const f = { el, text: value, caret: value.length, multiline };
    let before = null, after = null;
    f.draw = () => {
      el.textContent = '';
      before = document.createTextNode(f.text.slice(0, f.caret));
      after = document.createTextNode(f.text.slice(f.caret));
      const caret = document.createElement('span');
      caret.className = 'caret';
      el.append(before, caret, after);
      if (!f.text) { const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = placeholder; el.append(ph); }
      if (el.classList.contains('on')) caret.scrollIntoView({ block: 'nearest' });
    };
    f.atStart = () => f.caret === 0 || /(^|[.!?]\s|\n)$/.test(f.text.slice(0, f.caret));
    f.key = (k) => {
      const t = f.text, c = f.caret;
      const insert = (s) => { if (t.length + s.length <= max) { f.text = t.slice(0, c) + s + t.slice(c); f.caret = c + s.length; } };
      if (k === 'Backspace') { if (c > 0) { const step = /[\uDC00-\uDFFF]/.test(t[c - 1] || '') ? 2 : 1; f.text = t.slice(0, c - step) + t.slice(c); f.caret = c - step; } }
      else if (k === 'Delete') f.text = t.slice(0, c) + t.slice(c + 1);
      else if (k === 'ArrowLeft') f.caret = Math.max(0, c - 1);
      else if (k === 'ArrowRight') f.caret = Math.min(t.length, c + 1);
      else if (k === 'Home') f.caret = multiline ? t.lastIndexOf('\n', c - 1) + 1 : 0;
      else if (k === 'End') { const n = t.indexOf('\n', c); f.caret = multiline && n >= 0 ? n : t.length; }
      else if (k === 'Enter') { if (!multiline) return 'submit'; insert('\n'); }
      else if ([...k].length === 1) insert(k);
      f.draw();
      return null;
    };
    // A tap puts the caret where it landed.
    el.addEventListener('click', (e) => {
      if (sheet && sheet.active !== f) sheet.activate(f);
      const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      if (r && r.startContainer === before) f.caret = r.startOffset;
      else if (r && r.startContainer === after) f.caret = before.length + r.startOffset;
      else f.caret = f.text.length;
      f.draw();
      if (sheet) sheet.shiftCheck();
    });
    f.draw();
    return f;
  }

  // The editor sheet: a bar (title, Cancel, Save), fields, options, and the
  // touch keyboard while a field is being typed in.
  function openSheet({ title, fields, options, onSave, onDelete, deleteLabel }) {
    closeSheet();
    const el = document.createElement('div');
    el.className = 'sheet';
    el.innerHTML = `<div class="bar"><div class="h">${esc(title)}</div><div class="sp"></div>
      ${onDelete ? `<button class="btn warn" data-s="del" aria-label="Delete">${svg(I.trash)}</button>` : ''}
      <button class="ibtn" data-s="kbd" aria-label="Keyboard">${svg(I.kbd)}</button>
      <button class="btn" data-s="cancel">Cancel</button><button class="btn pri" data-s="save">Save</button></div>`;
    if (options && options.dataset && options.dataset.preview) { el.style.setProperty('--pick', options.dataset.preview); el.classList.add('preview'); }
    const flds = document.createElement('div');
    flds.className = 'flds';
    for (const f of fields) flds.append(f.el);
    el.append(flds);
    const opts = document.createElement('div');
    opts.className = 'opts-wrap';
    if (options) opts.append(options);
    el.append(opts);
    const kb = window.TouchKeys.create({
      layout: props.keyboard || 'qwerty', sound: !!props.keySound,
      onKey: (k) => type(k),
      onDone: () => s.activate(null),
    });
    const kh = Math.round(Math.max(30, Math.min(58, (H() * 0.5 - 40) / 4)));
    kb.el.style.setProperty('--kh', kh + 'px');
    el.append(kb.el);
    document.body.append(el);

    let showKbd = !E.isPreview();
    const s = {
      el, active: null, fields,
      activate(f) {
        s.active = f;
        for (const x of fields) x.el.classList.toggle('on', x === f);
        if (f) f.draw();
        s.layout();
        s.shiftCheck();
      },
      shiftCheck() { if (s.active) kb.autoShift(s.active.atStart()); },
      layout() {
        const typing = !!s.active && showKbd;
        kb.el.style.display = typing ? '' : 'none';
        // On a short tile the options give way to the keyboard while typing.
        opts.style.display = typing && H() < 560 ? 'none' : '';
        el.classList.toggle('typing', typing);
      },
      save() { const r = onSave(); if (r !== false) closeSheet(); },
    };
    function type(k) {
      if (!s.active) return;
      if (s.active.key(k) === 'submit') {
        const i = fields.indexOf(s.active);
        if (i < fields.length - 1) s.activate(fields[i + 1]); else s.save();
        return;
      }
      s.shiftCheck();
    }
    s.type = type;
    el.querySelector('[data-s="save"]').addEventListener('click', () => s.save());
    el.querySelector('[data-s="cancel"]').addEventListener('click', closeSheet);
    el.querySelector('[data-s="kbd"]').addEventListener('click', () => { showKbd = !showKbd; if (showKbd && !s.active) s.activate(fields[0]); else s.layout(); });
    if (onDelete) {
      const del = el.querySelector('[data-s="del"]');
      del.title = deleteLabel || 'Delete';
      del.addEventListener('click', () => { closeSheet(); onDelete(); });
    }
    sheet = s;
    s.activate(fields[0]);
    return s;
  }

  function closeSheet() {
    if (!sheet) return;
    sheet.el.remove();
    sheet = null;
    document.querySelectorAll('.kbd-alts').forEach((p) => p.remove());
  }

  // A physical keyboard (the editor's preview, a keyboard plugged in).
  document.addEventListener('keydown', (e) => {
    if (!sheet) return;
    if (e.key === 'Escape') { closeSheet(); e.preventDefault(); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { sheet.save(); e.preventDefault(); return; }
    if (e.key === 'Tab') {
      const i = sheet.fields.indexOf(sheet.active);
      sheet.activate(sheet.fields[(i + (e.shiftKey ? -1 : 1) + sheet.fields.length) % sheet.fields.length]);
      e.preventDefault(); return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!sheet.active) sheet.activate(sheet.fields[0]);
    if ([...e.key].length === 1 || ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) {
      sheet.type(e.key);
      e.preventDefault();
    }
  });

  function choice(label, items, value, onPick) {
    const row = document.createElement('div');
    row.className = 'opts';
    if (label) row.innerHTML = `<span class="lab">${esc(label)}</span>`;
    for (const it of items) {
      const b = document.createElement('button');
      b.className = it.swatch ? 'sw' + (it.value === value ? ' on' : '') : 'chip' + (it.value === value ? ' on' : '');
      if (it.swatch) { b.style.background = it.swatch; b.title = it.label; b.setAttribute('aria-label', it.label); b.innerHTML = svg(I.check, 'i swc'); } else b.innerHTML = it.html || esc(it.label);
      b.setAttribute('aria-pressed', it.value === value ? 'true' : 'false');
      b.addEventListener('click', () => {
        if (onPick(it.value) === 'self') return;
        for (const x of row.querySelectorAll('.sw,.chip')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }
        // The choice is seen at once: a pop on the swatch, and the sheet shows the colour.
        b.classList.remove('picked'); void b.offsetWidth; b.classList.add('picked');
        if (it.swatch) { const sh = row.closest('.sheet'); if (sh) { sh.style.setProperty('--pick', it.swatch); sh.classList.toggle('preview', it.value !== 'plain' && !!sh.querySelector('.field.body')); } }
      });
      row.append(b);
    }
    return row;
  }

  function optsBox(...rows) {
    const box = document.createElement('div');
    box.className = 'optbox';
    box.append(...rows.filter(Boolean));
    return box;
  }

  // pre: for a new task, its list and due day, and onAdded(task) once saved.
  function openTask(id, pre = {}) {
    const t = id ? doc.tasks.find((x) => x.id === id) : null;
    if (id && !t) return;
    const st = { pri: t ? t.pri : 0, due: t ? t.due : (pre.due || null), list: t ? t.list : (pre.list || activeList().id) };
    const text = makeField({ value: t ? t.text : '', placeholder: 'What needs doing?' });
    const today = new Date();
    const dk = (n) => M.dayKey(M.addDays(today, n));
    const dues = [{ value: null, label: 'No date' }, { value: dk(0), label: 'Today' }, { value: dk(1), label: 'Tomorrow' }, { value: dk(7 - ((today.getDay() + 6) % 7)), label: 'Next week' }];
    if (st.due && !dues.some((d) => d.value === st.due)) dues.push({ value: st.due, label: M.dueInfo(st.due).text });
    const pris = [0, 1, 2, 3].map((p) => ({ value: p, html: p ? `<span class="flag p${p}">${svg(I.flag)}</span>${['', 'Low', 'Medium', 'High'][p]}` : 'None' }));
    const box = optsBox(
      choice('Priority', pris, st.pri, (v) => { st.pri = v; }),
      choice('Due', dues, st.due, (v) => { st.due = v; }),
      doc.lists.length > 1 ? choice('List', doc.lists.map((l) => ({ value: l.id, html: `<i class="dot" style="background:${l.color}"></i>${esc(l.name)}` })), st.list, (v) => { st.list = v; }) : null,
    );
    openSheet({
      title: t ? 'Edit task' : 'New task', fields: [text], options: box,
      onSave: () => {
        const v = text.text.trim();
        if (!v) { if (t) removeWithUndo('tasks', t.id, 'Task deleted'); return true; }
        if (t) mutate((d) => { const x = d.tasks.find((y) => y.id === t.id); if (x) Object.assign(x, { text: v.slice(0, 500), pri: st.pri, due: st.due, list: st.list }); });
        else {
          listId = st.list;
          mutate((d) => M.addTask(d, { list: st.list, text: v, pri: st.pri, due: st.due })).then((x) => { if (pre.onAdded) pre.onAdded(x); });
        }
        return true;
      },
      onDelete: t ? () => removeWithUndo('tasks', t.id, 'Task deleted') : null,
    });
  }

  function openList(id) {
    const l = id ? doc.lists.find((x) => x.id === id) : null;
    const st = { color: l ? l.color : M.LIST_COLORS[doc.lists.length % M.LIST_COLORS.length] };
    const name = makeField({ value: l ? l.name : '', placeholder: 'List name', max: 40 });
    const box = optsBox(choice('Colour', M.LIST_COLORS.map((c) => ({ value: c, swatch: c, label: c })), st.color, (v) => { st.color = v; }));
    openSheet({
      title: l ? 'Edit list' : 'New list', fields: [name], options: box,
      onSave: () => {
        const v = name.text.trim() || (l ? l.name : 'List');
        if (l) mutate((d) => { const x = d.lists.find((y) => y.id === l.id); if (x) Object.assign(x, { name: v, color: st.color }); });
        else {
          const nid = M.uid();
          listId = nid;
          mutate((d) => { if (d.lists.length < 24) d.lists.push({ id: nid, name: v, color: st.color }); });
        }
        return true;
      },
      onDelete: l && doc.lists.length > 1 ? () => {
        const n = doc.tasks.filter((t) => t.list === l.id).length;
        removeWithUndo('lists', l.id, `List "${l.name}" deleted${n ? ` with ${n} task${n === 1 ? '' : 's'}` : ''}`);
      } : null,
      deleteLabel: 'Delete list',
    });
  }

  const noteSwatches = () => M.NOTE_COLORS.map((c) => ({ value: c, swatch: c === 'plain' ? 'var(--edgeline-card, #16181d)' : `var(--sticky-${c})`, label: c }));

  function openNote(id, pre = {}) {
    const n = id ? doc.notes.find((x) => x.id === id) : null;
    if (id && !n) return;
    const st = { color: n ? n.color : 'plain', pinned: n ? n.pinned : false };
    const title = makeField({ value: n ? n.title : '', placeholder: 'Title', max: 120 });
    const body = makeField({ value: n ? n.body : '', placeholder: 'Write something…', multiline: true, max: 4000 });
    const pin = choice('', [{ value: true, html: `${svg(I.pin)} Pinned` }], st.pinned, () => {
      st.pinned = !st.pinned;
      pin.querySelector('.chip').classList.toggle('on', st.pinned);
      return 'self';
    });
    const box = optsBox(choice('Colour', noteSwatches(), st.color, (v) => { st.color = v; }), pin);
    if (st.color !== 'plain') box.dataset.preview = `var(--sticky-${st.color})`;
    openSheet({
      title: n ? 'Edit note' : 'New note', fields: [title, body], options: box,
      onSave: () => {
        const tv = title.text.trim(), bv = body.text.replace(/\s+$/, '');
        if (!tv && !bv) { if (n) removeWithUndo('notes', n.id, 'Note deleted'); return true; }
        const rec = { title: tv, body: bv, color: st.color, pinned: st.pinned, updated: Date.now() };
        if (n) mutate((d) => { const x = d.notes.find((y) => y.id === n.id); if (x) Object.assign(x, rec); });
        else {
          mutate((d) => { if (d.notes.length >= 500) return null; const x = { id: M.uid(), ...rec }; d.notes.push(x); return x; })
            .then((x) => { if (x && pre.onAdded) pre.onAdded(x); });
        }
        return true;
      },
      onDelete: n ? () => removeWithUndo('notes', n.id, 'Note deleted') : null,
    });
  }

  // With no id: a new sticky note, made only when saved with some text
  // (the single widgets use this; the board makes its note first).
  function openSticky(id, fresh, pre = {}) {
    const fill = props.stickyColor && props.stickyColor !== 'cycle' ? props.stickyColor : M.COLORS[doc.stickies.length % M.COLORS.length];
    const s = id ? doc.stickies.find((x) => x.id === id) : { text: '', color: fill, fs: 22 };
    if (!s) return;
    const st = { color: s.color, fs: s.fs };
    const text = makeField({ value: s.text, placeholder: 'Write on the sticky note…', multiline: true, max: 600 });
    const size = document.createElement('div');
    size.className = 'opts';
    size.innerHTML = `<span class="lab">Text</span><button class="chip" data-d="-1" aria-label="Smaller">${svg(I.minus)}</button><span class="fsv">${st.fs}</span><button class="chip" data-d="1" aria-label="Bigger">${svg(I.plus)}</button>`;
    size.addEventListener('click', (e) => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      st.fs = Math.max(14, Math.min(44, st.fs + 2 * +b.dataset.d));
      size.querySelector('.fsv').textContent = st.fs;
    });
    const box = optsBox(choice('Colour', M.COLORS.map((c) => ({ value: c, swatch: `var(--sticky-${c})`, label: c })), st.color, (v) => { st.color = v; }), size);
    box.dataset.preview = `var(--sticky-${st.color})`;
    openSheet({
      title: fresh ? 'New sticky note' : 'Sticky note', fields: [text], options: box,
      onSave: () => {
        const v = text.text.replace(/\s+$/, '');
        if (!id) {
          if (v) mutate((d) => { if (d.stickies.length >= 120) return null; const x = M.addSticky(d, { color: st.color }); Object.assign(x, { text: v, fs: st.fs }); return x; })
            .then((x) => { if (x && pre.onAdded) pre.onAdded(x); });
          return true;
        }
        mutate((d) => { const x = d.stickies.find((y) => y.id === id); if (x) Object.assign(x, { text: v, color: st.color, fs: st.fs }); });
        return true;
      },
      onDelete: id ? () => removeWithUndo('stickies', id, 'Sticky note deleted') : null,
    });
  }

  // ------------------------------------------------------------- start

  E.ready(async () => {
    props = E.props() || {};
    key = nbKey();
    E.onProps((p) => {
      props = p || {};
      if (!views().includes(tab)) tab = views()[0];
      const k = nbKey();
      if (k !== key) { key = k; lastJson = ''; load(); } else render();
    });
    E.onSlot(() => render());
    E.storage.onChange((m) => {
      if (m && m.key === pickKey()) { loadPicks().then(render); return; }
      if (!m || m.key === null || m.key === key) load();
    });
    addEventListener('resize', () => render());
    // Due labels follow the day.
    let day = M.dayKey(new Date());
    setInterval(() => { const d = M.dayKey(new Date()); if (d !== day) { day = d; render(); } }, 60000);
    tab = views()[0];
    render();
    await loadPicks();
    await load();
  });
}());
