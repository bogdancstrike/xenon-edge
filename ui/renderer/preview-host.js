// Xenon-Edge: the frames that draw a page live, and what they ask for.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A preview is dashboard.html?preview in a frame: the real panel code drawing
// a page it is given. It has no agent and no network of its own, so it asks
// the window around it for web data, icons and plugin requests. This module
// is that window's side, for the control window and the panel alike:
//
//   const p = Previews.open({ class: 'ed-frame', title: 'Panel preview' });
//   p.frame                    the element to place
//   p.update({ page, … })      the state to draw; kept until the frame is
//                              ready, sent once then, and again if the frame
//                              has to load anew (it was moved in the document)
//   p.update(state, { changed: true })   only when the page itself changed
//
// Only frames opened here are answered. A plugin's frame nested in a preview
// can post to this window too, and must not speak for other plugins.
(function (root) {
  'use strict';

  // api: feed, launcherIcon and pluginRpc, as in preload.js.
  function create({ api, document, listen }) {
    // Held weakly: when the last user of a frame lets go, it is gone here too.
    const refs = new Set();
    const byFrame = new WeakMap();
    const all = function* () {
      for (const ref of refs) {
        const frame = ref.deref();
        if (frame) yield byFrame.get(frame); else refs.delete(ref);
      }
    };

    function open({ class: cls = '', title = '', hidden = false } = {}) {
      const frame = document.createElement('iframe');
      frame.className = cls;
      frame.src = 'dashboard.html?preview';
      frame.tabIndex = -1;
      if (title) frame.title = title;
      if (hidden) frame.setAttribute('aria-hidden', 'true');
      let last = null;     // everything it was told, for a frame that loads again
      let drawn = '';      // the page it shows
      const p = {
        frame, ready: false,
        post(message) { if (p.ready && frame.contentWindow) frame.contentWindow.postMessage(message, '*'); },
        update(state, { changed = false } = {}) {
          last = { ...last, ...state };
          const page = 'page' in state ? JSON.stringify(state.page) : drawn;
          if (!p.ready || (changed && page === drawn)) return;
          drawn = page;
          p.post({ type: 'state', ...state });
        },
        loaded() {
          p.ready = true;
          drawn = last && 'page' in last ? JSON.stringify(last.page) : '';
          if (last) p.post({ type: 'state', ...last });
        },
      };
      byFrame.set(frame, p);
      refs.add(new WeakRef(frame));
      return p;
    }

    const answers = {
      'preview-ready': (p) => p.loaded(),
      'need-feed': async (p, m) => p.post({ type: 'state', feeds: { [m.key]: await api.feed(String(m.name || ''), m.params || {}, { fresh: !!m.fresh }) } }),
      async 'need-icon'(p, m) {
        const data = await api.launcherIcon(String(m.key || ''));
        if (data) p.post({ type: 'state', icons: { [m.key]: data } });
      },
      async 'plugin-rpc'(p, m) {
        const result = await api.pluginRpc(String(m.id || ''), String(m.tile || ''), String(m.op || ''), m.args || {})
          .catch((err) => ({ ok: false, error: err.message }));
        p.post({ type: 'plugin-reply', rid: m.rid, result });
      },
    };
    listen((e) => {
      const m = e.data || {};
      if (!e.source || !Object.hasOwn(answers, m.type)) return;
      for (const p of all()) {
        if (p.frame.contentWindow !== e.source) continue;
        Promise.resolve(answers[m.type](p, m)).catch(() => { /* the tile keeps saying it is loading */ });
        return;
      }
    });
    return { open };
  }

  const PreviewHost = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = PreviewHost;
  else root.Previews = create({ api: root.edgeline, document: root.document, listen: (fn) => root.addEventListener('message', fn) });
})(typeof window !== 'undefined' ? window : globalThis);
