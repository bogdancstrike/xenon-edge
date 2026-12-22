// Xenon-Edge: the one writer of the pages document in this window.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The agent owns pages.json and takes whole documents, each naming the
// revision it was made from. Callers here say only what to change. This module
// applies it to the newest document, applies it again when another writer was
// faster, sends one write at a time in the order they were asked for, keeps
// undo and redo, and gives every other error back to the caller.
//
// Every action answers { ok: true, doc } or { ok: false, error } and never
// throws. { ok: false } without an error means there was nothing to do.
// No DOM; the agent call is passed in, so a Node test can stand in for it.
(function (root) {
  'use strict';
  const TRIES = 3;
  const UNDO_MAX = 60;
  const conflict = (err) => /conflict/i.test((err && err.message) || '');
  const split = ({ rev, ...doc }) => ({ rev, doc });

  // onWrite: told { phase: 'begin' }, then { phase: 'end', ok, error, again },
  // for each write; again() sends a refused one once more.
  function create({ call, onWrite = () => {} }) {
    let doc = null;      // the newest document this window has accepted
    let rev = 0;
    let epoch = 0;       // one connection to the agent
    let undone = [];
    let done = [];
    let queue = Promise.resolve();

    function accept(snapshot) {
      if (snapshot.rev < rev) return false;
      ({ rev, doc } = split(snapshot));
      return true;
    }

    // Runs step(newest document) → the document to save, or false, until the
    // agent takes it. known: start from the accepted document, not a read.
    async function write(step, known, mine) {
      for (let i = 1; ; i++) {
        const from = known && doc && i === 1 ? { rev, doc } : split(await call('pages.get'));
        if (mine !== epoch) return { ok: false };
        const next = step(from.doc);
        if (next === false) return { ok: false, declined: true };
        try {
          const saved = await call('pages.set', { doc: next, baseRev: from.rev });
          if (mine !== epoch) return { ok: false };
          if (doc && saved && saved.pages) accept(saved);
          return { ok: true, doc: saved, before: from.doc };
        } catch (err) {
          if (mine !== epoch) return { ok: false };
          if (i >= TRIES || !conflict(err)) throw err;
        }
      }
    }

    // One at a time. run() is called when its turn comes.
    function enqueue(run) {
      const mine = epoch;
      onWrite({ phase: 'begin' });
      const turn = async () => {
        let r = { ok: false };
        try { if (mine === epoch) r = await run(mine); } catch (err) { r = { ok: false, error: (err && err.message) || String(err) }; }
        const { before, ...answer } = r;
        onWrite({ phase: 'end', ok: answer.ok, error: answer.error || '', again: () => enqueue(run) });
        return answer;
      };
      queue = queue.then(turn, turn);
      return queue;
    }

    // mutate(copy of the newest document): change it in place; return false to
    // leave it, throw to say why it cannot be done. May run more than once.
    function edit(mutate) {
      return enqueue((mine) => write((from) => {
        const next = structuredClone(from);
        return mutate(next) === false ? false : next;
      }, false, mine));
    }

    // The same for a window that shows the document (accept() feeds it): the
    // change is taken now, from what is on screen, and can be undone.
    function change(mutate, { noUndo = false } = {}) {
      if (!doc) return Promise.resolve({ ok: false });
      const next = structuredClone(doc);
      if (mutate(next) === false) return Promise.resolve({ ok: false, declined: true });
      const delta = root.PageHistory.delta(doc, next);
      if (!delta) return Promise.resolve({ ok: true });
      return enqueue(async (mine) => {
        const r = await write((from) => root.PageHistory.apply(from, delta), true, mine);
        const actual = r.ok && !noUndo && root.PageHistory.delta(r.before, split(r.doc).doc);
        if (actual) { done.push(actual); if (done.length > UNDO_MAX) done.shift(); undone = []; }
        return r;
      });
    }

    // The entry is looked up when its turn comes, so two quick undos take two.
    const travel = (back) => enqueue(async (mine) => {
      const [from, to] = back ? [done, undone] : [undone, done];
      const delta = from.at(-1);
      if (!delta) return { ok: false };
      const r = await write((d) => root.PageHistory.apply(d, delta, back), true, mine);
      if (r.ok) { from.pop(); to.push(delta); }
      return r;
    });

    return {
      get doc() { return doc; },
      get rev() { return rev; },
      get canUndo() { return done.length > 0; },
      get canRedo() { return undone.length > 0; },
      accept, edit, change,
      undo: () => travel(true),
      redo: () => travel(false),
      // The agent is gone. A restarted one counts revisions from the start,
      // and what was still on its way belongs to the old one.
      forget() { epoch++; doc = null; rev = 0; done = []; undone = []; },

      setTileProps: (pageId, tile, patch) => edit((d) => {
        const page = d.pages.find((p) => p.id === pageId);
        const t = page && page.tiles.find((x) => tile && x.id === tile.id && x.plugin === tile.plugin);
        if (!t) throw new Error('Cannot save changes. The widget moved or was removed.');
        t.props = { ...t.props, ...patch };
      }),
      setInputLock: (on) => edit((d) => { d.defaults = { ...(d.defaults || {}), inputLock: !!on }; }),
      // Runs a profile: its pages, one of them on show, and its picture.
      async runProfile(id) {
        let picture = '';
        const r = await edit((d) => {
          const pr = (d.profiles || []).find((p) => p.id === id);
          if (!pr) return false;
          picture = pr.picture;
          d.profile = id;
          if (pr.pages.length && !pr.pages.includes(d.active)) d.active = pr.pages[0];
        });
        if (r.ok && picture) call('profiles.apply', { name: picture }).catch(() => {});
        return r;
      },
    };
  }

  const PagesDoc = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = PagesDoc;
  root.PagesDoc = PagesDoc;
})(typeof window !== 'undefined' ? window : globalThis);
