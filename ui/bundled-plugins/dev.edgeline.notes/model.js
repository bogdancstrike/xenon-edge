// Notes & Tasks: the notebook document and the operations on it. Pure: no
// DOM, so test/notes-model.test.js can run it under Node.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

(function (root) {
  const COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple'];
  const NOTE_COLORS = ['plain', ...COLORS];
  const LIST_COLORS = ['#4dabf7', '#ff922b', '#51cf66', '#cc5de8', '#ff6b6b', '#fcc419', '#20c997'];
  const MAX = { tasks: 2000, notes: 500, stickies: 120, lists: 24, text: 4000 };

  let seq = 0;
  const uid = () => Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 5);

  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
  const parseDay = (k) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(k || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

  function empty() {
    return { v: 1, lists: [{ id: 'inbox', name: 'Tasks', color: LIST_COLORS[0] }], tasks: [], notes: [], stickies: [] };
  }

  const str = (v, n = MAX.text) => (typeof v === 'string' ? v : '').slice(0, n);
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

  // Whatever storage hands back (nothing, an older shape, a hand-edited file)
  // becomes a valid notebook; bad entries are dropped, not repaired.
  function normalise(raw) {
    const d = empty();
    if (!raw || typeof raw !== 'object') return d;
    if (Array.isArray(raw.lists) && raw.lists.length) {
      d.lists = raw.lists.filter((l) => l && typeof l.id === 'string').slice(0, MAX.lists)
        .map((l, i) => ({ id: l.id, name: str(l.name, 40) || 'List', color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : LIST_COLORS[i % LIST_COLORS.length] }));
      if (!d.lists.length) d.lists = empty().lists;
    }
    const lists = new Set(d.lists.map((l) => l.id));
    if (Array.isArray(raw.tasks)) {
      d.tasks = raw.tasks.filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string').slice(0, MAX.tasks).map((t) => ({
        id: t.id, list: lists.has(t.list) ? t.list : d.lists[0].id, text: str(t.text, 500),
        done: !!t.done, doneAt: t.done ? (+t.doneAt || 0) : 0, pri: num(t.pri, 0, 3, 0) | 0,
        due: parseDay(t.due) ? t.due : null, order: num(t.order, -1e9, 1e9, 0), created: +t.created || 0,
      }));
    }
    if (Array.isArray(raw.notes)) {
      d.notes = raw.notes.filter((n) => n && typeof n.id === 'string').slice(0, MAX.notes).map((n) => ({
        id: n.id, title: str(n.title, 120), body: str(n.body), color: NOTE_COLORS.includes(n.color) ? n.color : 'plain',
        pinned: !!n.pinned, updated: +n.updated || 0,
      }));
    }
    if (Array.isArray(raw.stickies)) {
      d.stickies = raw.stickies.filter((s) => s && typeof s.id === 'string').slice(0, MAX.stickies).map((s) => ({
        id: s.id, text: str(s.text, 600), color: COLORS.includes(s.color) ? s.color : 'yellow',
        x: num(s.x, 0, 0.98, 0.05), y: num(s.y, 0, 0.98, 0.05), w: num(s.w, 0.05, 1, 0.22), h: num(s.h, 0.08, 1, 0.42),
        rot: num(s.rot, -6, 6, 0), z: num(s.z, 0, 1e6, 1) | 0, fs: num(s.fs, 14, 44, 22) | 0,
      }));
    }
    return d;
  }

  // ------------------------------------------------------------- tasks

  function addTask(doc, { list, text, pri = 0, due = null }, now = Date.now()) {
    const order = doc.tasks.reduce((m, t) => Math.max(m, t.order), 0) + 1;
    const t = { id: uid(), list: list || doc.lists[0].id, text: String(text).trim().slice(0, 500), done: false, doneAt: 0, pri, due, order, created: now };
    doc.tasks.push(t);
    return t;
  }

  function toggleTask(doc, id, now = Date.now()) {
    const t = doc.tasks.find((x) => x.id === id);
    if (!t) return null;
    t.done = !t.done;
    t.doneAt = t.done ? now : 0;
    return t;
  }

  // Open tasks first, in the chosen order; completed after, newest first.
  function sortTasks(tasks, mode) {
    const open = tasks.filter((t) => !t.done);
    const done = tasks.filter((t) => t.done).sort((a, b) => b.doneAt - a.doneAt);
    const byOrder = (a, b) => a.order - b.order;
    if (mode === 'priority') open.sort((a, b) => b.pri - a.pri || byOrder(a, b));
    else if (mode === 'due') open.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : byOrder(a, b));
    else open.sort(byOrder);
    return { open, done };
  }

  function dueInfo(due, today = new Date()) {
    const d = parseDay(due);
    if (!d) return null;
    const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const days = Math.round((d - t0) / 86400000);
    const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
    const md = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    if (days < -1) return { text: `Overdue · ${md}`, cls: 'late', days };
    if (days === -1) return { text: 'Yesterday', cls: 'late', days };
    if (days === 0) return { text: 'Today', cls: 'today', days };
    if (days === 1) return { text: 'Tomorrow', cls: '', days };
    if (days < 7) return { text: wd, cls: '', days };
    return { text: md, cls: '', days };
  }

  // ------------------------------------------------------ remove / undo

  const KINDS = ['tasks', 'notes', 'stickies', 'lists'];

  // Takes items out and returns what undo needs to put them back where
  // they were.
  function remove(doc, kind, pred) {
    if (!KINDS.includes(kind)) return [];
    const out = [];
    doc[kind] = doc[kind].filter((x, i) => { if (pred(x)) { out.push({ kind, item: x, index: i }); return false; } return true; });
    if (kind === 'lists') {
      const gone = new Set(out.map((r) => r.item.id));
      out.push(...remove(doc, 'tasks', (t) => gone.has(t.list)));
      if (!doc.lists.length) doc.lists = empty().lists;
    }
    return out;
  }

  function restore(doc, removed) {
    for (const r of [...removed].sort((a, b) => a.index - b.index)) {
      if (doc[r.kind].some((x) => x.id === r.item.id)) continue;
      doc[r.kind].splice(Math.min(r.index, doc[r.kind].length), 0, r.item);
    }
  }

  // ------------------------------------------------------------ stickies

  // A free place for a new note (fractions of the board), scanning a grid
  // for the cell its rectangle overlaps least.
  function freeSpot(stickies, w, h) {
    let best = { x: 0.03, y: 0.06, cost: Infinity };
    for (let gy = 0; gy <= 4; gy++) {
      for (let gx = 0; gx <= 10; gx++) {
        const x = 0.03 + gx * ((0.97 - w - 0.03) / 10), y = 0.06 + gy * ((0.94 - h - 0.06) / 4);
        let cost = 0;
        for (const s of stickies) {
          const ox = Math.max(0, Math.min(x + w, s.x + s.w) - Math.max(x, s.x));
          const oy = Math.max(0, Math.min(y + h, s.y + s.h) - Math.max(y, s.y));
          cost += ox * oy;
        }
        if (cost < best.cost - 1e-9) best = { x, y, cost };
      }
    }
    return { x: Math.max(0, best.x), y: Math.max(0, best.y) };
  }

  function addSticky(doc, { color, w = 0.2, h = 0.42 } = {}) {
    const n = doc.stickies.length;
    const c = COLORS.includes(color) ? color : COLORS[n % COLORS.length];
    const spot = freeSpot(doc.stickies, w, h);
    const z = doc.stickies.reduce((m, s) => Math.max(m, s.z), 0) + 1;
    const s = { id: uid(), text: '', color: c, x: spot.x, y: spot.y, w, h, rot: +(Math.random() * 5 - 2.5).toFixed(1), z, fs: 22 };
    doc.stickies.push(s);
    return s;
  }

  const api = { COLORS, NOTE_COLORS, LIST_COLORS, uid, dayKey, addDays, parseDay, empty, normalise, addTask, toggleTask, sortTasks, dueInfo, remove, restore, freeSpot, addSticky };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NotesModel = api;
}(typeof window !== 'undefined' ? window : globalThis));
