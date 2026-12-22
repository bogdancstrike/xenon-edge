// Xenon-Edge: what the Dashboard editor is working on.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Which page is open and in which orientation, which tile is selected, and
// the draft: a widget picked in the list that is not on the page yet, whose
// settings can be read and set before it is added. The fields are read-only;
// they change through the actions, and onChange is told once per action, with
// 'draft' when only the draft changed. Saving and undo are pages-doc.js's.
//
// Actions that save answer as pages-doc.js does: { ok } or { ok, error }, and
// declined with the error when it was not the agent that refused.
// No DOM; the agent call and the widget list are passed in.
(function (root) {
  'use strict';
  const DRAFT = '~draft';
  const NO_ROOM = {
    add: 'No room for that on this page: make space, shrink a tile, or use a finer grid.',
    copy: 'No free space the same size for a copy.',
    landscape: 'There is no room for that widget on the landscape layout of this page.',
  };
  const no = (error) => Promise.resolve({ ok: false, declined: true, error });

  function create({ EW, call, onChange = () => {}, onWrite = () => {} }) {
    let editId = '';
    let sel = '';
    let draft = null;
    let portrait = false;
    let byHand = false;    // the view was picked: stop following the panel
    let arriving = '';     // a tile to select once it has been saved
    let connection = 0;    // counts connections to the agent
    let loading = false;

    const pages = root.PagesDoc.create({
      call,
      onWrite(w) {
        onWrite(w);
        if (w.phase === 'end' && w.ok) changed();
      },
    });

    // The page as stored (always landscape). It need not be the one on the
    // panel: pages are edited in place and put there with "Show on panel".
    function stored() {
      const { doc } = pages;
      if (!doc) return null;
      return doc.pages.find((p) => p.id === editId) || doc.pages.find((p) => p.id === doc.active) || doc.pages[0] || null;
    }
    // The page as edited: in the Portrait view, its portrait layout.
    function page() {
      const p = stored();
      return p && portrait ? EW.portraitView(p) : p;
    }
    const find = (id) => { const p = page(); return (p && p.tiles.find((t) => t.id === id)) || null; };

    function changed(what) {
      if (arriving && find(arriving)) { sel = arriving; draft = null; arriving = ''; }
      if (sel && pages.doc && !find(sel)) sel = '';
      onChange(what);
    }

    // fn(page, doc) changes the page in place, or returns false to leave it.
    // select: a tile to select once this is saved.
    async function editPage(fn, { select = '' } = {}) {
      let error = '';
      const saving = pages.change((doc) => {
        const now = stored();
        const p = doc.pages.find((x) => x.id === (now ? now.id : doc.active));
        if (!p) return false;
        if (!portrait) return fn(p, doc);
        // Portrait view: the change is made to the turned layout, then written
        // back (places into page.portrait, settings into the tiles).
        const view = EW.portraitView(p);
        const r = fn(view, doc);
        if (r === false) return false;
        for (const k of Object.keys(view)) {
          if (!['grid', 'tiles', 'hidden', '_portrait', 'portrait'].includes(k)) p[k] = view[k];
        }
        if (EW.writePortrait(p, view)) return r;
        error = NO_ROOM.landscape;
        return false;
      });
      if (select) arriving = select;
      const r = await saving;
      if (!r.ok && arriving === select) arriving = '';
      return error ? { ...r, error } : r;
    }

    // fn(tile, page). The draft is not on any page: nothing is saved.
    function editTile(id, fn, opts) {
      if (id === DRAFT) {
        if (draft) { fn(draft, page()); changed('draft'); }
        return Promise.resolve({ ok: true });
      }
      return editPage((p) => {
        const t = p.tiles.find((x) => x.id === id);
        return t ? fn(t, p) : false;
      }, opts);
    }

    function newId(p, plugin) {
      let n = 1;
      while (p.tiles.some((t) => t.id === `${plugin}-${n}`)) n++;
      return `${plugin}-${n}`;
    }
    function place(tile) {
      const id = newId(page(), tile.plugin);
      return editPage((p) => { p.tiles.push({ ...structuredClone(tile), id }); }, { select: id });
    }

    return {
      pages, stored, page,
      get tile() { return find(sel); },
      get sel() { return sel; },
      get draft() { return draft; },
      get portrait() { return portrait; },
      get editId() { return editId; },
      // Compare before and after a wait: another number means the agent was lost.
      get connection() { return connection; },

      select(id) {
        if (id === sel) return;
        sel = id;
        if (id) draft = null;
        changed();
      },
      openPage(id) {
        if (!pages.doc || !pages.doc.pages.some((p) => p.id === id)) return false;
        editId = id;
        sel = '';
        changed();
        return true;
      },
      // A widget in the list: one already on this page is selected, and again
      // moves to the next one; one that is not becomes the draft.
      openWidget(plugin) {
        const p = page();
        const mine = ((p && p.tiles) || []).filter((t) => t.plugin === plugin);
        if (mine.length) {
          sel = mine[(mine.findIndex((t) => t.id === sel) + 1) % mine.length].id;
          draft = null;
        } else {
          sel = '';
          if (!draft || draft.plugin !== plugin) draft = { id: DRAFT, plugin, props: {} };
        }
        changed();
      },
      closeDraft() { if (draft) { draft = null; changed('draft'); } },
      // The view picked in the editor, which then stays, or the panel's own.
      view(upright, { following = false } = {}) {
        if (following && byHand) return;
        if (!following) byHand = true;
        if (portrait === upright) return;
        portrait = upright;
        sel = '';
        changed();
      },

      editPage, editTile,
      // At a place when it is free, else the first free spot, at the widget's
      // default size, else its smallest. A draft's settings go with it.
      add(plugin, at, props) {
        const p = page();
        if (!p) return Promise.resolve({ ok: false });
        const own = props || (draft && draft.plugin === plugin ? draft.props : {});
        const { def, min } = EW.sizeLimits(p, plugin);
        const spots = [def, min].map(([w, h]) => {
          const there = at && { id: '', x: Math.max(0, Math.min(at.x, p.grid.cols - w)), y: Math.max(0, Math.min(at.y, p.grid.rows - h)), w, h };
          return { w, h, there: there && !EW.overlaps(p, there) ? there : null, free: () => EW.findSpot(p, w, h) };
        });
        const hit = spots.find((s) => s.there);
        const spot = hit ? hit.there : spots.reduce((got, s) => {
          const f = got || s.free();
          return got || (f && { x: f.x, y: f.y, w: s.w, h: s.h });
        }, null);
        if (!spot) return no(NO_ROOM.add);
        return place({ plugin, x: spot.x, y: spot.y, w: spot.w, h: spot.h, props: own });
      },
      duplicate(id) {
        const p = page();
        const t = find(id);
        if (!t) return Promise.resolve({ ok: false });
        const spot = EW.isCanvas(p)
          ? { x: Math.min(p.grid.cols - t.w, t.x + 3), y: Math.min(p.grid.rows - t.h, t.y + 3) }
          : EW.findSpot(p, t.w, t.h);
        return spot ? place({ ...t, x: spot.x, y: spot.y }) : no(NO_ROOM.copy);
      },
      remove(id) {
        if (sel === id) sel = '';
        return editPage((p) => { p.tiles = p.tiles.filter((t) => t.id !== id); });
      },

      // A document from the agent: an answer, or news of someone else's edit.
      accept(snapshot) { if (pages.accept(snapshot)) changed(); },
      async load() {
        if (loading) return false;
        const mine = connection;
        loading = true;
        const d = await call('pages.get').catch(() => null);   // not up yet: ask again later
        if (mine !== connection) return false;
        loading = false;
        if (!d || !pages.accept(d)) return false;
        changed();
        return true;
      },
      // The agent is gone: its revisions, its answers still on their way and
      // the undo steps with it. The page and tile picked are kept.
      reset() {
        connection++;
        loading = false;
        arriving = '';
        pages.forget();
        changed();
      },
    };
  }

  const EditorSession = { create, DRAFT };
  if (typeof module !== 'undefined' && module.exports) module.exports = EditorSession;
  root.EditorSession = EditorSession;
})(typeof window !== 'undefined' ? window : globalThis);
