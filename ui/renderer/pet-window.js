// EdgeLine Pet: the pet window over the Edge. Wires the engine to main:
// config, commands, the input shape, status, and outside signals (the
// dashboard's cursor and taps, music, CPU heat).
// SPDX-License-Identifier: GPL-3.0-or-later
(async function () {
  'use strict';
  const api = window.edgeline;
  const boot = await api.petBoot();
  const engine = window.EdgePet.createCast(document.getElementById('stage'), boot.config, {
    state: boot.state,
    onShape: (rects) => api.petShape(rects),
    onStatus: (st) => api.petStatus(st),
  });
  window.petEngine = engine;   // for the developer tools and tests
  let cfgNow = boot.config;
  const life = window.EdgePet.createLife(engine, () => cfgNow);
  window.petLife = life;
  // A pet or duo this window has never heard of means the app's files were
  // updated under it: reload once to pick up the new cast instead of showing
  // a stand-in.
  const knows = (cfg) => {
    const P = window.EdgePet, custom = (cfg.customPets || []).map((d) => String(d.id || '').toLowerCase());
    return (!cfg.character || P.CHARACTERS[cfg.character] || custom.includes(cfg.character)) && (!cfg.combo || P.COMBO_BY_ID[cfg.combo]);
  };
  api.onPetConfig((cfg) => {
    if (!knows(cfg) && !sessionStorage.getItem('pet-reloaded')) { sessionStorage.setItem('pet-reloaded', '1'); location.reload(); return; }
    cfgNow = cfg; engine.setConfig(cfg); life.configure();
  });
  setTimeout(() => sessionStorage.removeItem('pet-reloaded'), 30000);
  api.onPetCommand((c) => {
    if (c.name === 'buddy') return life.test(String(c.arg || 'water'));
    if (c.name === 'photo') {   // the photo booth: everyone looks at the camera and poses
      engine.engines().forEach((e, i) => { if (e.where().asleep) e.command('wake'); setTimeout(() => { e.command('emote', 'pose'); e.command('line', ['Cheese! 📸', 'Say cheese!', '✌️ Peace!', 'Is my hair okay?'][Math.floor(Math.random() * 4)]); }, 200 + i * 150); });
      return undefined;
    }
    return engine.command(c.name, c.arg);
  });
  api.onPetPointer((p) => { window.lastPointer = p; engine.pointer(p && p.inside ? p.x : null, p && p.inside ? p.y : null); });
  // Touch on the panel (Theme mode: the agent owns the digitizer and sends
  // contacts to every window). A contact that starts on the pet is the pet's;
  // the dashboard leaves contacts inside the pet's box alone.
  const mine = new Map();
  api.onEvent((msg) => {
    if (msg.event === 'touch.point' && msg.data && !msg.data.locked) {
      const d = msg.data, x = d.nx * innerWidth, y = d.ny * innerHeight;
      if (d.phase === 'begin') { const e = engine.engines().slice().reverse().find((p) => p.touchStart(x, y)); if (e) mine.set(d.id, { x, y, e }); }
      else if (mine.has(d.id)) {
        const p = mine.get(d.id);
        if (d.phase === 'end') { mine.delete(d.id); p.e.touchEnd(); }
        else { p.e.touchMove(x, y, x - p.x, y - p.y); mine.set(d.id, { x, y, e: p.e }); }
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
