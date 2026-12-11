// EdgeLine Pet: the pet window over the Edge. Wires the engine to main:
// config, commands, the input shape, status, and outside signals (the
// dashboard's cursor and taps, music, CPU heat).
// SPDX-License-Identifier: GPL-3.0-or-later
(async function () {
  'use strict';
  const api = window.edgeline;
  const boot = await api.petBoot();
  const engine = window.EdgePetEngine.create({
    stage: document.getElementById('stage'),
    config: boot.config,
    state: boot.state,
    onShape: (rects) => api.petShape(rects),
    onStatus: (st) => api.petStatus(st),
  });
  window.petEngine = engine;   // for the developer tools and tests
  api.onPetConfig((cfg) => engine.setConfig(cfg));
  api.onPetCommand((c) => engine.command(c.name, c.arg));
  api.onPetPointer((p) => { window.lastPointer = p; engine.pointer(p && p.inside ? p.x : null, p && p.inside ? p.y : null); });
  // Touch on the panel (Theme mode: the agent owns the digitizer and sends
  // contacts to every window). A contact that starts on the pet is the pet's;
  // the dashboard leaves contacts inside the pet's box alone.
  const mine = new Map();
  api.onEvent((msg) => {
    if (msg.event === 'touch.point' && msg.data && !msg.data.locked) {
      const d = msg.data, x = d.nx * innerWidth, y = d.ny * innerHeight;
      if (d.phase === 'begin') { if (engine.touchStart(x, y)) mine.set(d.id, { x, y }); }
      else if (mine.has(d.id)) {
        const p = mine.get(d.id);
        if (d.phase === 'end') { mine.delete(d.id); engine.touchEnd(); }
        else { engine.touchMove(x, y, x - p.x, y - p.y); mine.set(d.id, { x, y }); }
      }
      return;
    }
    if (msg.event !== 'sensors' || !msg.data) return;
    const s = msg.data;
    if (s.nowPlaying) engine.signal('playing', s.nowPlaying.valid && s.nowPlaying.status === 'Playing');
    if (Number.isFinite(s.cpuTempC) && s.cpuTempC > 0) engine.signal('temp', s.cpuTempC);
  });
  // Mood and counters outlive restarts.
  setInterval(() => api.petSave(engine.state()), 30000);
  window.addEventListener('beforeunload', () => api.petSave(engine.state()));
})();
