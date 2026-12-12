// Xenon-Edge widgets (widgets-voicenotes). SPDX-License-Identifier: GPL-3.0-or-later
//
// Voice notes: tap the microphone to record, tap again to keep it (or
// Cancel to throw it away); the notes are listed newest first, each with
// play and pause, a progress bar you can tap to seek, and delete. The
// recording itself is done by the main process (voice-notes.js) and only
// while you are recording.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h } = K;

  const shelf = { v: null, asked: false, tiles: new Set() };
  const api = () => (root.edgeline && root.edgeline.voice ? root.edgeline : null);
  function ask() {
    if (shelf.asked || !api()) return;
    shelf.asked = true;
    root.edgeline.onVoiceNotes((v) => { if (v && v.notes) shelf.v = v; for (const t of shelf.tiles) t(v); });
    root.edgeline.voice('get').then((v) => { shelf.v = v; for (const t of shelf.tiles) t(v); }).catch(() => { shelf.asked = false; });
  }
  const op = (name, args) => (api() ? root.edgeline.voice(name, args) : Promise.resolve({ ok: false }));

  const ICON = (cls) => { const i = h('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
  const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function when(at, nowMs = Date.now()) {
    const d = new Date(at), t = new Date(nowMs);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(t) - day(d)) / 86400000);
    if (diff === 0) return `Today ${hm}`;
    if (diff === 1) return `Yesterday ${hm}`;
    if (diff < 7) return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${hm}`;
    return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hm}`;
  }
  function demo() {
    const t = Date.now();
    return { ok: true, recording: null, notes: [
      { id: 'vdemo1', at: t - 12 * 60e3, ms: 42000, name: '' },
      { id: 'vdemo2', at: t - 3 * 3600e3, ms: 9000, name: 'Groceries' },
      { id: 'vdemo3', at: t - 26 * 3600e3, ms: 131000, name: 'Idea for the talk' },
      { id: 'vdemo4', at: t - 4 * 86400e3, ms: 27000, name: '' },
    ] };
  }

  function build(card, p, tile, ctx) {
    const still = !!(ctx && (ctx.still || ctx.preview));
    const audio = still ? null : new root.Audio();
    if (audio) audio.preload = 'metadata';
    let playing = '', listKey = '', bars = [], recEls = null, rows = new Map(), err = '';
    const hist = new Array(18).fill(0);

    function play(n) {
      if (!audio) return;
      if (playing === n.id && !audio.paused) { audio.pause(); return; }
      if (playing !== n.id) { audio.src = `edgeline-plugin://kit/voice/${n.id}.wav`; playing = n.id; }
      audio.play().catch(() => {});
    }
    if (audio) {
      for (const ev of ['play', 'pause', 'ended', 'timeupdate']) audio.addEventListener(ev, () => { if (ev === 'ended') audio.currentTime = 0; paintPlayback(); });
    }
    function paintPlayback() {
      for (const [id, r] of rows) {
        const on = id === playing && audio && !audio.paused;
        r.el.classList.toggle('on', on);
        r.btn.replaceChildren(ICON(on ? 'fa-solid fa-pause' : 'fa-solid fa-play'));
        r.btn.setAttribute('aria-label', on ? 'Pause' : 'Play');
        const dur = (audio && id === playing && audio.duration) || r.ms / 1000;
        const pos = audio && id === playing ? audio.currentTime : 0;
        r.fill.style.width = `${Math.min(100, (pos / Math.max(0.1, dur)) * 100)}%`;
        r.time.textContent = audio && id === playing && pos > 0 ? `${clock(pos * 1000)} / ${clock(r.ms)}` : clock(r.ms);
      }
    }
    function paintRec(v) {
      if (!recEls) return;
      const r = v && v.recording;
      card.classList.toggle('vn-rec', !!r);
      recEls.btn.replaceChildren(ICON(r ? 'fa-solid fa-stop' : 'fa-solid fa-microphone'));
      recEls.btn.setAttribute('aria-label', r ? 'Stop and keep the note' : 'Record a voice note');
      recEls.time.textContent = r ? clock(r.ms) : err || (still ? 'Tap to record' : 'Tap to record');
      recEls.cancel.style.visibility = r ? 'visible' : 'hidden';
      hist.shift(); hist.push(r ? r.level : 0);
      recEls.meter.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(0.08, hist[i])})`; });
      if (r && r.max) recEls.left.textContent = r.ms > r.max - 60000 ? `${clock(r.max - r.ms)} left` : '';
      else recEls.left.textContent = '';
    }

    function draw(v) {
      card.replaceChildren();
      card.classList.toggle('vn-short', (tile.h || 3) <= 2);
      card.classList.toggle('vn-narrow', (tile.w || 6) <= 3);
      rows = new Map();
      const recorder = h('div', 'vn-recorder');
      const btn = K.button('vn-mic', '', () => {
        if (still) return;
        err = '';
        const recording = shelf.v && shelf.v.recording;
        op(recording ? 'stop' : 'start').then((r) => { if (r && r.ok === false) { err = r.error || 'Could not record'; paintRec(shelf.v); } });
      });
      const meter = h('div', 'vn-meter');
      const mbars = hist.map(() => { const b = h('span'); meter.append(b); return b; });
      const time = h('div', 'vn-time');
      const left = h('div', 'vn-left');
      const cancel = K.button('vn-cancel', 'Cancel', () => op('cancel'));
      recorder.append(btn, meter, time, left, cancel);
      recEls = { btn, meter: mbars, time, left, cancel };
      card.append(recorder);

      const notes = (v && v.notes) || [];
      const list = h('div', 'vn-list');
      list.dataset.auditScroll = '1';
      if (!notes.length) list.append(h('div', 'vn-empty', 'No notes yet. Tap the microphone and speak; tap again to keep it.'));
      const head = h('div', 'vn-head');
      head.append(h('span', 'kicker', 'Voice notes'), h('span', 'vn-count', notes.length ? `${notes.length} · ${clock(notes.reduce((a, n) => a + n.ms, 0))}` : ''));
      const side = h('div', 'vn-side');
      side.append(head, list);
      card.append(side);
      for (const n of notes.slice(0, 50)) {
        const row = h('div', 'vn-note');
        const pb = K.button('vn-play', '', () => play(n));
        const info = h('div', 'vn-info');
        info.append(h('div', 'vn-name', n.name || when(n.at)), h('div', 'vn-sub', n.name ? when(n.at) : ''));
        const bar = h('div', 'vn-bar');
        const fill = h('div', 'vn-fill');
        bar.append(fill);
        bar.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!audio || still) return;
          const rr = bar.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rr.left) / Math.max(1, rr.width)));
          if (playing !== n.id) { audio.src = `edgeline-plugin://kit/voice/${n.id}.wav`; playing = n.id; }
          const seek = () => { audio.currentTime = frac * (audio.duration || n.ms / 1000); audio.play().catch(() => {}); };
          if (audio.readyState >= 1) seek(); else audio.addEventListener('loadedmetadata', seek, { once: true });
        });
        const tm = h('div', 'vn-dur');
        const del = K.confirmButton('vn-del', '', 'Delete?', st, `del:${n.id}`, () => { if (playing === n.id && audio) { audio.pause(); playing = ''; } op('delete', { id: n.id }); });
        del.setAttribute('aria-label', 'Delete this note');
        info.append(bar);
        row.append(pb, info, tm, del);
        list.append(row);
        rows.set(n.id, { el: row, btn: pb, fill, time: tm, ms: n.ms });
      }
      paintRec(v);
      paintPlayback();
    }

    const st = K.state(`vn:${tile.id || 'x'}`, {});
    function onUpdate(v) {
      const cur = still ? demo() : shelf.v;
      const key = cur ? JSON.stringify((cur.notes || []).map((n) => [n.id, n.name])) : '';
      if (key !== listKey || !recEls) { listKey = key; draw(cur); } else paintRec(v && v.recording !== undefined ? v : cur);
      if (v && v.ok === false && v.error) { err = v.error; paintRec(cur); }
    }
    shelf.tiles.add(onUpdate);
    if (!still) ask();
    onUpdate(null);
    return {
      stop() { shelf.tiles.delete(onUpdate); if (audio) { audio.pause(); audio.removeAttribute('src'); } },
    };
  }

  W.define({
    id: 'voice-notes', name: 'Voice notes', category: 'info', icon: 'fa-solid fa-microphone-lines', persistent: true,
    desc: 'Tap the microphone, say it, tap again to keep it. Your notes are listed newest first with play, a bar to seek and delete. Records only while you are recording, and keeps the notes on this PC.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [],
    sync(el, raw, ctx) {
      const tile = W.resolveTile ? W.resolveTile(raw) : raw;
      const k = JSON.stringify([tile.props || {}, tile.w, tile.h]);
      if (!el._media || el._media.key !== k) {
        if (el._unmount) el._unmount();
        const card = h('div', 'card w-voice-notes');
        card.dataset.icon = 'fa-solid fa-microphone-lines';
        el.replaceChildren(card);
        const m = build(card, W.propsOf(W.registry['voice-notes'], tile.props), tile, ctx) || {};
        if (W.personalise) W.personalise(card, tile.props || {});
        el._plugin = 'voice-notes';
        el._media = { key: k, m };
        el._unmount = () => { if (m.stop) m.stop(); el._media = null; el._unmount = null; };
      }
    },
    render(c, ctx) {
      c.classList.add('w-voice-notes');
      const m = build(c, ctx.props, ctx.tile || {}, { ...ctx, still: true });
      if (m && m.stop) m.stop();
    },
  });

  W._voice = { shelf, clock, when };
})(typeof window !== 'undefined' ? window : globalThis);
