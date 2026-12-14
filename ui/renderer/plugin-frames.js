// EdgeLine: plugin tiles on the stage (host side of the bridge).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every installed plugin becomes a widget in the palette. On the stage its
// tile is a sandboxed iframe (opaque origin, no network) that is kept alive
// across the once-a-second redraws, and talks to this file over a private
// MessagePort. Requests are checked against the plugin's grants here for a
// fast answer, and again in the main process, which is the authority.
(function (root) {
  'use strict';

  const W = root.EdgeWidgets;
  const PF = W.pluginFrames = W.pluginFrames || {};
  if (!W.CATEGORIES.some((c) => c.id === 'plugins')) {
    W.CATEGORIES.push({ id: 'plugins', label: 'Plugins', icon: 'fa-solid fa-puzzle-piece' });
  }
  PF.list = [];
  PF.providerTopics = ['discord', 'codenotch', 'spotify', 'slack', 'youtube', 'docker'];
  PF.records = new Set();
  // Set by the page that hosts the stage: (id, tile, op, args) => Promise.
  PF.hostRpc = null;
  PF.disable = null;
  let data = { sensors: {}, pages: null, ddc: null };

  const ACTIONS = {
    // A plain action string for the panel's own buttons; an object when a
    // plugin aims at one player (player: short name, bus name or a site such
    // as "music.youtube.com") or sends a value (seek, position, volume, ...).
    'media.control': (act, p) => act('media', (p.player || p.value !== undefined || p.text)
      ? { action: String(p.action || 'playpause'), player: String(p.player || ''), value: Number(p.value) || 0, text: String(p.text || '') }
      : String(p.action || 'playpause')),
    'pages.activate': (act, p) => (p.step ? act('page-step', Math.sign(Number(p.step)) || 1) : act('page', String(p.id || ''))),
    'ddc.set': (act, p) => act('ddc', { code: Number(p.code), value: Number(p.value) }),
    'notifications.clear': (act) => act('notifications-clear'),
    'profiles.apply': (act, p) => act('profile', String(p.name || '')),
    'mode.toggle': (act, p) => act('mode', String(p.mode || 'toggle')),
  };

  function topicData(topic) {
    const s = data.sensors || {};
    switch (topic) {
      case 'sensors': {
        const { topProcs, notifications, nowPlaying, players, ...rest } = s;
        return rest;
      }
      case 'media': return { ...(s.nowPlaying || {}), players: s.players || [] };
      case 'notifications': return s.notifications || [];
      case 'processes': return s.topProcs || [];
      case 'pages': {
        const d = data.pages || {};
        return { active: d.active || '', pages: (d.pages || []).map((p) => ({ id: p.id, name: p.name })) };
      }
      case 'display': return (data.ddc && data.ddc.values) || {};
      default:
        if (topic.startsWith('system.')) return (data.system || {})[topic.slice(7)];
        return (data.providers || {})[topic];
    }
  }

  const editorType = (p) => {
    const out = { ...p };
    if (p.type === 'sensor') out.type = 'sensor';
    return out;
  };

  // Replaces the plugin widgets with the given list (from the main process).
  PF.setList = function setList(list) {
    PF.list = Array.isArray(list) ? list : [];
    const keep = new Set();
    for (const m of PF.list) {
      if (!m.enabled) continue;
      const wid = `plugin:${m.id}`;
      keep.add(wid);
      W.define({
        id: wid, name: m.name, desc: m.description || `${m.kind === 'icue' ? 'iCUE widget' : 'Plugin'} by ${m.author || 'unknown'}`,
        category: 'plugins', icon: 'fa-solid fa-puzzle-piece', iconUrl: m.iconUrl || '',
        size: m.size, props: (m.props || []).map(editorType), persistent: true, plugin: m,
        sync: (el, tile, ctx) => sync(m, el, tile, ctx),
      });
      // The plugin's other widgets: views of the same page ("plugin:id#view").
      for (const w of m.widgets || []) {
        const vid = `${wid}#${w.id}`;
        keep.add(vid);
        const shown = Array.isArray(w.props) ? (m.props || []).filter((p) => w.props.includes(p.key)) : (m.props || []);
        const defaults = w.defaults || {};
        W.define({
          id: vid, name: w.name, desc: w.description || m.description || '', view: w.id,
          category: 'plugins', icon: w.icon || 'fa-solid fa-puzzle-piece', iconUrl: m.iconUrl || '',
          size: w.size || m.size, props: shown.map((p) => editorType(p.key in defaults ? { ...p, default: defaults[p.key] } : p)),
          persistent: true, plugin: m, sync: (el, tile, ctx) => sync(m, el, tile, ctx),
        });
      }
    }
    for (const id of Object.keys(W.registry)) {
      if (id.startsWith('plugin:') && !keep.has(id)) {
        delete W.registry[id];
        const i = W.order.indexOf(id);
        if (i >= 0) W.order.splice(i, 1);
      }
    }
    // Running tiles of a plugin that changed (grants, version) start over.
    for (const rec of [...PF.records]) {
      const m = PF.list.find((x) => x.id === rec.id);
      const sig = m ? `${m.version}|${m.rev}|${JSON.stringify(m.grants)}|${m.enabled}` : '';
      if (sig !== rec.sig) rec.reload = true;
    }
  };

  // Sensor choices for iCUE "sensors-combobox" settings in the editor.
  W.sensorOptions = function sensorOptions(s) {
    const out = [['auto', 'Automatic']];
    if (!s) return out;
    const add = (id, label, v) => { if (v !== undefined && v !== null && v >= 0) out.push([id, label]); };
    add('cpu.temp', 'CPU package temperature', s.cpuTempC);
    add('cpu.load', 'CPU load', s.cpuLoadPct);
    add('cpu.power', 'CPU package power', s.packageWatts);
    add('ram.load', 'Memory load', s.ramPct);
    add('disk.load', 'Disk used', s.diskUsedPct);
    if (s.fanRpm > 0) add('fan.0', 'Fan', s.fanRpm);
    (s.gpus || []).forEach((g, i) => {
      const n = g.name || `GPU ${i + 1}`;
      add(`gpu.${i}.temp`, `${n} temperature`, g.tempC);
      add(`gpu.${i}.load`, `${n} load`, g.utilPct);
      add(`gpu.${i}.power`, `${n} power`, g.powerW);
      add(`gpu.${i}.clock`, `${n} core clock`, g.clockMHz);
      add(`gpu.${i}.fan`, `${n} fan`, g.fanPct);
    });
    return out;
  };

  // New sensor readings (and the rest of the stage's data).
  PF.push = function push(next) {
    if (next.providers) next = { ...next, providers: { ...(data.providers || {}), ...next.providers } };
    if (next.system) next = { ...next, system: { ...(data.system || {}), ...next.system } };
    data = { ...data, ...next };
    // Only the topics this update touches are re-sent.
    const touched = new Set();
    if (next.sensors) ['sensors', 'media', 'notifications', 'processes'].forEach((t) => touched.add(t));
    if (next.pages) touched.add('pages');
    if (next.ddc) touched.add('display');
    if (next.providers) Object.keys(next.providers).forEach((t) => touched.add(t));
    if (next.system) Object.keys(next.system).forEach((d) => touched.add(`system.${d}`));
    for (const rec of PF.records) {
      for (const topic of rec.subs) {
        if (!touched.has(topic)) continue;
        const d = topicData(topic);
        if (d !== undefined) send(rec, { t: 'topic', topic, data: d });
      }
    }
  };

  function send(rec, m) {
    if (!rec.port) return;
    try { rec.port.postMessage(m); } catch { /* frame went away */ }
  }

  function cleanProps(def, tile) {
    const p = W.propsOf(def, tile.props);
    for (const k of Object.keys(p)) if (k.startsWith('_')) delete p[k];
    if (def.view) p.view = def.view;
    return p;
  }

  function themeOf(card) {
    const cs = getComputedStyle(card);
    const v = (n) => cs.getPropertyValue(n).trim();
    const cardColor = v('--card');
    const P = root.EdgePalette;
    // Light or dark, so form controls and scrollbars match; the frame element
    // gets the same scheme, or the browser paints the frame opaque.
    const scheme = P && /^#[0-9a-f]{6}$/i.test(cardColor) && P.isLight(cardColor) ? 'light' : 'dark';
    // Settings › Accessibility, for the plugin kit (plugin-kit/bridge.js puts
    // them on the plugin page's root element).
    const a = (root.EdgeA11y && root.EdgeA11y.now) || {};
    return {
      bg: v('--bg'), card: cardColor, text: v('--text'), text2: v('--text2'), accent: v('--accent'),
      line: v('--line'), muted: v('--kicker'), track: v('--track'), font: cs.fontFamily, scheme,
      motion: a.reduceMotion ? 'reduce' : 'full', targets: a.largeTargets ? 'large' : 'normal',
      contrast: a.highContrast ? 'more' : 'normal', 'min-text': `${a.minTextPx || 0}px`,
    };
  }

  // The tile's size for the plugin: pixels, landscape-grid cells (on a canvas
  // or a turned panel, the equivalent of its pixels), a size class, and its
  // shape. panel says whether the whole panel is turned.
  function slotOf(tile, page) {
    const info = page && W.tileInfo ? W.tileInfo(tile, page) : { w: tile.w, h: tile.h, px: null };
    const r = info.px;
    const w = r ? Math.round(r.width) : 0;
    const hh = r ? Math.round(r.height) : 0;
    const area = info.w * info.h;
    const size = area <= 8 ? 'S' : area <= 24 ? 'M' : area <= 48 ? 'L' : 'XL';
    return {
      w, h: hh, cols: info.w, rows: info.h, size,
      orientation: w >= hh ? 'landscape' : 'portrait',
      panel: page && page._portrait ? 'portrait' : 'landscape',
    };
  }

  function granted(m, key) { return !!(m.grants && m.grants[key]); }

  function rpc(rec, op, args) {
    if (!PF.hostRpc) return Promise.reject(new Error('no host'));
    return PF.hostRpc(rec.id, rec.tile, op, args).then((r) => {
      if (!r || !r.ok) throw new Error((r && r.error) || 'failed');
      return r.value;
    });
  }

  function toast(rec, msg, ms) {
    const t = document.createElement('div');
    t.className = 'pf-toast';
    t.textContent = msg;
    rec.card.append(t);
    setTimeout(() => t.remove(), Math.max(1000, Math.min(10000, ms || 3000)));
  }

  function onMessage(rec, m) {
    if (!m || typeof m !== 'object') return;
    if (rec.starting) started(rec);
    const manifest = rec.manifest;
    const reply = (id, ok, value, error) => send(rec, { t: 'reply', id, ok, value, error });
    // At most 50 requests a second per tile; the rest are dropped and logged once.
    const now = Date.now();
    if (now - rec.window > 1000) { rec.window = now; rec.count = 0; rec.warned = false; }
    if (++rec.count > 50 && m.t !== 'beat') {
      if (!rec.warned) { rec.warned = true; rpc(rec, 'violation', { msg: 'more than 50 requests a second; extra ones dropped' }).catch(() => {}); }
      if (m.id) reply(m.id, false, null, 'too many requests');
      return;
    }
    switch (m.t) {
      case 'sub': {
        const topic = String(m.topic || '');
        if (!granted(manifest, `topic:${topic}`)) {
          rpc(rec, 'violation', { msg: `subscription to "${topic}" refused (not allowed)` }).catch(() => {});
          return;
        }
        rec.subs.add(topic);
        const d = topicData(topic);
        if (d !== undefined) send(rec, { t: 'topic', topic, data: d });
        return;
      }
      case 'unsub': rec.subs.delete(String(m.topic || '')); return;
      case 'call': {
        const action = String(m.action || '');
        const run = ACTIONS[action];
        const ns = action.split('.')[0];
        // Actions of a provider (Discord, ...) are answered by the main process,
        // which checks the grant again.
        if (!run && PF.providerTopics.includes(ns)
          && (granted(manifest, `action:${ns}.control`) || granted(manifest, `topic:${ns}`))) {
          rpc(rec, 'provider', { action, params: m.params || {} })
            .then((v) => reply(m.id, true, v === undefined ? true : v), (e) => reply(m.id, false, null, e.message));
          return;
        }
        if (!run || !granted(manifest, `action:${action}`)) {
          rpc(rec, 'violation', { msg: `action "${action}" refused (not allowed)` }).catch(() => {});
          reply(m.id, false, null, `not allowed to run ${action}`);
          return;
        }
        Promise.resolve(run(rec.act, m.params || {})).then((v) => reply(m.id, true, v === undefined ? true : v),
          (e) => reply(m.id, false, null, e.message));
        return;
      }
      case 'rpc': {
        const op = String(m.op || '');
        if (!['storage', 'fetch', 'secret', 'open', 'system'].includes(op)) { reply(m.id, false, null, 'unknown request'); return; }
        if (op === 'system') {
          const a = m.args || {};
          const key = (a.action || 'getStatus') === 'getStatus' ? `topic:system.${a.domain}` : `action:system.${a.domain}.control`;
          if (!granted(manifest, key)) {
            rpc(rec, 'violation', { msg: `system.${a.domain}.${a.action || 'getStatus'} refused (not allowed)` }).catch(() => {});
            reply(m.id, false, null, `not allowed to run system.${a.domain}.${a.action || 'getStatus'}`);
            return;
          }
        }
        rpc(rec, op, m.args || {}).then((v) => reply(m.id, true, v), (e) => reply(m.id, false, null, e.message));
        return;
      }
      case 'toast': toast(rec, String(m.msg || ''), m.timeoutMs); return;
      // A tap on plain ground inside the plugin: the tile opens full screen.
      case 'tap': if (!rec.preview && root.EdgeFocus) root.EdgeFocus.tap(rec.tile); return;
      case 'log': rpc(rec, 'log', { level: m.level, msg: m.msg }).catch(() => {}); return;
      case 'violation': rpc(rec, 'violation', { msg: m.msg }).catch(() => {}); return;
      case 'beat': rec.beat = now; if (rec.busy) clearBusy(rec); return;
      case 'long': rec.longMs = (rec.longMs || 0) + Number(m.ms || 0); return;
      default:
    }
  }

  function connect(rec) {
    const ch = new MessageChannel();
    rec.port = ch.port1;
    rec.subs = new Set();
    rec.beat = Date.now();
    ch.port1.onmessage = (e) => onMessage(rec, e.data);
    rec.frame.contentWindow.postMessage({ type: 'edgeline-connect' }, '*', [ch.port2]);
    rec.themeKey = JSON.stringify(themeOf(rec.card));
    rec.frame.style.colorScheme = themeOf(rec.card).scheme;
    send(rec, { t: 'init', props: rec.props, theme: themeOf(rec.card), slot: rec.slot, visible: true, preview: rec.preview });
  }

  function frameUrl(m, tile, props, preview) {
    const q = new URLSearchParams({ tile: tile.id, preview: preview ? '1' : '0', p: JSON.stringify(props) });
    return `edgeline-plugin://${m.id}/${m.entry}?${q}`;
  }

  function mount(m, el, tile, ctx) {
    const def = W.registry[tile.plugin] || W.registry[`plugin:${m.id}`]; // the tile's widget: the plugin or one of its views
    const card = document.createElement('div');
    card.className = 'card plugin-card';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('title', m.name);
    frame.className = 'pf-frame';
    const props = cleanProps(def, tile);
    const rec = {
      id: m.id, tile: tile.id, manifest: m, el, card, frame, props, preview: !!ctx.preview,
      slot: slotOf(tile, ctx.page), propsKey: JSON.stringify(props), subs: new Set(), port: null,
      sig: `${m.version}|${m.rev}|${JSON.stringify(m.grants)}|${m.enabled}`, window: 0, count: 0,
      act: (kind, payload) => ctx.act(kind, payload, tile),
    };
    frame.addEventListener('load', () => connect(rec));
    frame.src = frameUrl(m, tile, props, ctx.preview);
    card.append(frame);
    starting(rec);
    W.personalise(card, tile.props || {});
    el.replaceChildren(card);
    el._pf = rec;
    el._unmount = () => { PF.records.delete(rec); if (rec.port) rec.port.close(); el._pf = null; el._unmount = null; };
    PF.records.add(rec);
    return rec;
  }

  function sync(m, el, tile, ctx) {
    let rec = el._pf;
    if (rec && (rec.id !== m.id || rec.reload || rec.preview !== !!ctx.preview)) { el._unmount(); rec = null; }
    if (!rec) { mount(m, el, tile, ctx); return; }
    const def = W.registry[tile.plugin] || W.registry[`plugin:${m.id}`]; // the tile's widget: the plugin or one of its views
    rec.manifest = m;
    rec.act = (kind, payload) => ctx.act(kind, payload, tile);
    const props = cleanProps(def, tile);
    const key = JSON.stringify(props);
    if (key !== rec.propsKey) { rec.props = props; rec.propsKey = key; send(rec, { t: 'props', props }); }
    const slot = slotOf(tile, ctx.page);
    if (JSON.stringify(slot) !== JSON.stringify(rec.slot)) { rec.slot = slot; send(rec, { t: 'slot', slot }); }
    const looks = JSON.stringify(Object.fromEntries(Object.entries(tile.props || {}).filter(([k]) => k.startsWith('_'))));
    if (looks !== rec.looks) {
      rec.looks = looks;
      rec.card.removeAttribute('style');
      W.personalise(rec.card, tile.props || {});
    }
    // The page's skin (or the tile's own look) changed the colours: tell the
    // plugin, so it repaints in the new skin without a reload.
    if (rec.port) {
      const theme = themeOf(rec.card);
      const themeKey = JSON.stringify(theme);
      if (themeKey !== rec.themeKey) { rec.themeKey = themeKey; rec.frame.style.colorScheme = theme.scheme; send(rec, { t: 'theme', theme }); }
    }
  }

  // ------------------------------------------------------------ starting up
  // Until the plugin first speaks, its tile shows the same skeleton as any
  // tile waiting for data; if it never does, a plain "did not start" with
  // Try again (which reloads just that frame) instead of a blank card.
  function starting(rec) {
    const K = W.kit;
    const cover = document.createElement('div');
    cover.className = 'pf-starting';
    K.skeleton(cover, 2);
    rec.card.append(cover);
    rec.starting = cover;
    clearTimeout(rec.startTimer);
    rec.startTimer = setTimeout(() => {
      if (rec.starting !== cover) return;
      cover.replaceChildren();
      cover.classList.add('failed');
      K.failed(cover, `${rec.manifest.name} did not start`, 'It may be busy or broken. Its log on the Plugins page has details.', () => {
        cover.remove();
        rec.starting = null;
        clearBusy(rec);
        rec.beat = Date.now();
        rec.frame.src = rec.frame.src;
        starting(rec);
      });
    }, 10000);
  }
  function started(rec) {
    clearTimeout(rec.startTimer);
    const c = rec.starting;
    rec.starting = null;
    if (!c) return;
    c.classList.add('done');
    setTimeout(() => c.remove(), 260);
  }

  // ---------------------------------------------------------------- busy tiles

  function clearBusy(rec) {
    rec.busy = false;
    const b = rec.card.querySelector('.pf-busy');
    if (b) b.remove();
  }

  function markBusy(rec) {
    rec.busy = true;
    rpc(rec, 'log', { level: 'error', msg: 'stopped responding (no heartbeat for 5 s)' }).catch(() => {});
    const b = document.createElement('div');
    b.className = 'pf-busy';
    const txt = document.createElement('span');
    txt.textContent = `${rec.manifest.name} is not responding`;
    const reload = document.createElement('button');
    reload.textContent = 'Reload';
    reload.onclick = () => { rec.reload = true; clearBusy(rec); rec.frame.src = rec.frame.src; rec.beat = Date.now(); };
    const off = document.createElement('button');
    off.textContent = 'Turn off plugin';
    off.onclick = () => { if (PF.disable) PF.disable(rec.id); };
    b.append(txt, reload, off);
    rec.card.append(b);
  }

  setInterval(() => {
    const now = Date.now();
    for (const rec of PF.records) {
      if (!rec.port || rec.busy || rec.starting || document.hidden) continue;
      if (now - rec.beat > 5000) markBusy(rec);
    }
  }, 1000);

  // Another window (or this one) wrote a tile's storage: tell that tile's
  // frames, so the editor's preview and the panel show the same data.
  // The control window calls its preload API "api", the dashboard "edgeline".
  const host = window.api || window.edgeline;
  if (host && host.onPluginStorage) {
    host.onPluginStorage((m) => {
      if (!m) return;
      for (const rec of PF.records) if (rec.id === m.id && (m.tile === '*' || String(rec.tile) === m.tile)) send(rec, { t: 'storage', key: m.key });
    });
  }
}(window));
