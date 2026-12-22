// Xenon-Edge: live previews of a page, anywhere (Profiles, the page menu on
// the panel, Home). Each is a small dashboard.html?preview frame drawing the
// real page with the real readings, so what you pick is what you get.
// SPDX-License-Identifier: GPL-3.0-or-later
//
//   PagePreview.source(() => ({ pages, sensors, plugins, sample }))
//   PagePreview.get(key, page)  -> an element; key is unique per placement
//   PagePreview.feed()          -> push the newest state to every frame
//
// Frames (preview-host.js) are kept by key between redraws. Fed every 2 s while any
// is on screen, so clocks and graphs move.
'use strict';

(function (root) {
  const frames = new Map();
  let source = () => ({});
  let timer = 0;

  function post(t, force) {
    if (!t.wrap.isConnected) return;
    const s = source() || {};
    t.preview.update({
      page: t.page, pages: s.pages, sensors: s.sensors, sample: !!s.sample,
      plugins: s.plugins, ddc: s.ddc, system: s.system, notes: s.notes, activity: s.activity,
    }, { changed: !force });
  }

  // Only frames on screen get the newest readings: a page that is not showing
  // (Profiles while you are elsewhere) costs nothing.
  function feed() {
    let any = false;
    for (const t of frames.values()) {
      if (!t.wrap.isConnected) continue;
      any = true;
      if (t.wrap.checkVisibility && !t.wrap.checkVisibility({ visibilityProperty: true })) { t.stale = true; continue; }
      post(t, true);
      t.stale = false;
    }
    if (!any && timer) { clearInterval(timer); timer = 0; }
  }

  function get(key, page) {
    let t = frames.get(key);
    if (!t) {
      const preview = root.Previews.open({ class: 'live-prev-frame', hidden: true });
      const wrap = document.createElement('div');
      wrap.className = 'live-prev';
      wrap.append(preview.frame);
      t = { preview, wrap, page };
      frames.set(key, t);
    }
    t.page = page;
    const skins = root.EdgeWidgets && root.EdgeWidgets.SKINS;
    const skin = skins && (skins.find((s) => s.id === page.skin) || skins[0]);
    if (skin) t.wrap.style.background = skin.bg;
    if (!timer) timer = setInterval(feed, 2000);
    requestAnimationFrame(() => post(t, !!t.stale));
    // The panel's page menu has no patch(); there the frame itself goes back.
    return typeof root.liveNode === 'function' ? root.liveNode(t.wrap, `pv:${key}`) : t.wrap;
  }

  root.PagePreview = {
    get, feed,
    source(fn) { source = fn; },
    drop(prefix) { for (const k of [...frames.keys()]) if (k.startsWith(prefix)) frames.delete(k); },
  };
  // The control window: the pages being edited and the newest readings.
  if (typeof state !== 'undefined' && root.EdgeWidgets) {
    source = () => ({
      pages: (typeof ed !== 'undefined' && ed.doc) || null,
      sensors: state.sensors, plugins: root.EdgeWidgets.pluginFrames && root.EdgeWidgets.pluginFrames.list,
      ddc: state.ddcRaw || null,
    });
  }
})(window);
