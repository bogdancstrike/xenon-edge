// EdgeLine Pet: the pet window over the Edge. Wires the engine to main:
// config, commands, the input shape, status, and outside signals (the
// dashboard's cursor and taps, music and its track, CPU and GPU heat, a
// busy CPU, a new notification when the agent is watching them).
//
// Nothing runs while the window is hidden or the panel is switched off, and
// the app's "Reduce motion" setting (or the system's) calms the pet down.
// SPDX-License-Identifier: GPL-3.0-or-later
(async function () {
  'use strict';
  const api = window.edgeline;
  const boot = await api.petBoot();
  const still = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let motion = 'system', panelOff = false;
  const engine = window.EdgePet.createCast(document.getElementById('stage'), boot.config, {
    state: boot.state,
    calm: !!(still && still.matches),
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
  // Hidden window, or the panel's backlight is off: stop everything.
  const pauseNow = () => engine.pause(document.hidden || panelOff);
  document.addEventListener('visibilitychange', pauseNow);
  pauseNow();
  // Reduced motion: the app's setting (Settings, Accessibility) is On, or it
  // is left to the system and the desktop asks for it.
  const calmNow = () => engine.setCalm(motion === 'on' || (motion === 'system' && !!(still && still.matches)));
  const setMotion = (p) => { const v = p && p.reduceMotion; motion = v === true || v === 'on' ? 'on' : v === 'off' ? 'off' : 'system'; calmNow(); };
  if (still && still.addEventListener) still.addEventListener('change', calmNow);
  if (api.onAppPrefs) api.onAppPrefs(setMotion);
  if (api.appPrefsGet) api.appPrefsGet().then(setMotion).catch(() => {});
  // Touch on the panel (Theme mode: the agent owns the digitizer and sends
  // contacts to every window). A contact that starts on the pet is the pet's;
  // the dashboard leaves contacts inside the pet's box alone.
  const mine = new Map();
  // A notification newer than any seen so far: the pet looks up. It never
  // reads or shows what the notification says.
  let newest = -1;
  function newNote(list) {
    if (!Array.isArray(list)) return;
    const t = list.reduce((m, n) => Math.max(m, Number(n && n.whenMs) || 0), 0);
    if (newest >= 0 && t > newest) engine.signal('notify');
    newest = Math.max(newest, t);
  }
  api.onEvent((msg) => {
    if (msg.event === 'touch.point' && msg.data && !msg.data.locked) {
      const d = msg.data, x = d.nx * innerWidth, y = d.ny * innerHeight;
      if (d.phase === 'begin') engine.presence();   // a finger anywhere on the panel: you are here
      if (d.phase === 'begin') { const e = engine.engines().slice().reverse().find((p) => p.touchStart(x, y)); if (e) mine.set(d.id, { x, y, e }); }
      else if (mine.has(d.id)) {
        const p = mine.get(d.id);
        if (d.phase === 'end') { mine.delete(d.id); p.e.touchEnd(); }
        else { p.e.touchMove(x, y, x - p.x, y - p.y); mine.set(d.id, { x, y, e: p.e }); }
      }
      return;
    }
    // The panel's power state, when the agent reports it (DDC code D6: 1 is on).
    if (msg.event === 'ddc' && msg.data && msg.data.values && msg.data.values.d6) {
      panelOff = Number(msg.data.values.d6.value) > 1;
      pauseNow();
      return;
    }
    if (msg.event === 'notifications' && msg.data) { newNote(msg.data.notifications); return; }
    if (msg.event !== 'sensors' || !msg.data) return;
    const s = msg.data;
    newNote(s.notifications);
    if (s.nowPlaying) {
      const on = !!s.nowPlaying.valid && s.nowPlaying.status === 'Playing';
      engine.signal('playing', on);
      if (on && s.nowPlaying.title) engine.signal('track', String(s.nowPlaying.title));
    }
    // Heat: the hotter of the CPU and the graphics card.
    const temps = [s.cpuTempC, s.gpuTempC, ...(Array.isArray(s.gpus) ? s.gpus.map((g) => g && g.tempC) : [])].filter((v) => Number.isFinite(v) && v > 0);
    if (temps.length) engine.signal('temp', Math.max(...temps));
    if (Number.isFinite(s.cpuLoadPct)) engine.signal('load', s.cpuLoadPct);
  });
  // Mood and counters outlive restarts.
  setInterval(() => api.petSave(engine.state()), 30000);
  window.addEventListener('beforeunload', () => api.petSave(engine.state()));
})();
