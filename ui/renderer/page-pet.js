// EdgeLine: the Pet page. Pick one of six characters, dress and colour it,
// tune its personality and habits, choose where it lives, and play with it.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The page keeps a live preview pet (its own engine, in the stage card) and
// talks to the real one in the pet window over the Edge through main
// (petGet / petSet / petCommand / onPetStatus).
'use strict';

const petUi = {
  root: null, preview: null, cfg: null, running: false, status: null, loading: false,
  controls: null, bars: null, saveTimer: null,
};

const PET_SPECIALS = {
  photo: ['Photo shoot', 'he raises the camera: flash, flash, and a perfect shot'],
  runway: ['Runway', 'a catwalk across the screen, a turn and a pose at the end'],
  hotfix: ['Hotfix', 'laptop open, types like mad, bug fixed, ship it'],
  dancefloor: ['Dance floor', 'lights, music and her best moves'],
  yogaflow: ['Yoga flow', 'breathes in, stretches up, a calm warrior pose'],
  fitcheck: ['Fit check', 'turns for the camera to show off today\'s outfit'],
  wanderlust: ['Wanderlust', 'a little plane flies by and she waves it off'],
  glowup: ['Glow-up', 'a brush of make-up and a sparkle of glitter'],
  kpop: ['K-pop routine', 'a sharp, perfectly timed dance with a finger heart'],
  serenade: ['Serenade', 'a song with notes and hearts in the air'],
  clutch: ['Clutch play', 'a tense moment at the controller, then the winning shot'],
  chefkiss: ['Chef\'s kiss', 'tastes, nods, and kisses his fingertips'],
  kickflip: ['Kickflip', 'a board, a jump, a flip and a clean landing'],
  guitarsolo: ['Guitar solo', 'head down, eyes closed, a long solo'],
  pounce: ['Pounce', 'a huge leap across the screen'],
  superhop: ['Super hop', 'a sky-high jump in a ring of stars'],
  foxfire: ['Foxfire', 'blue spirit flames that dance around her'],
  slash: ['Iai slash', 'a lightning-fast katana draw'],
  vanish: ['Smoke vanish', 'disappears in smoke and pops up elsewhere'],
  fire: ['Fire breath', 'a little burst of dragon fire'],
  spell: ['Colour spell', 'a swirl of stars that turns her every colour of the night'],
  zoomies: ['Turbo zoomies', 'flat-out laps from one end of the screen to the other'],
  concert: ['Live concert', 'a spotlight, a song and a shower of notes'],
  disguise: ['Leaf disguise', 'turns into one of the other pets for a while, then laughs about it'],
  rainbow: ['Rainbow leap', 'paints a rainbow and leaps along it, then poses'],
  slide: ['Belly slide', 'a royal toboggan across the whole screen'],
  fly: ['Night flight', 'a loop through the air on leathery wings'],
  chomp: ['Big chomp', 'a snap of the jaws (balls are not safe)'],
  roll: ['Panda roll', 'curls up and rolls until she is dizzy'],
  tongue: ['Fly snack', 'a fly buzzes by, a tongue goes thwip'],
  catwalk: ['Catwalk', 'struts down the runway under camera flashes, flips her pompom and strikes a pose'],
  kiss: ['Killer kiss', 'blows a kiss that fills the panel with hearts, then winks'],
  blossom: ['Sakura storm', 'a whirl of cherry blossoms, two graceful spins and a bow'],
  transform: ['Magical transformation', 'a sparkling spin into idol form, finished with a peace sign'],
};
const PET_MOVES = {
  dentist: ['Dentist', 'fa-solid fa-tooth'], wink: ['Wink', 'fa-solid fa-face-grin-wink'], kiss: ['Blow a kiss', 'fa-solid fa-heart'], hairflip: ['Hair flip', 'fa-solid fa-wind'],
  twirl: ['Twirl', 'fa-solid fa-rotate'], peace: ['Peace sign', 'fa-solid fa-hand-peace'], bow: ['Bow', 'fa-solid fa-person-praying'],
  flex: ['Flex', 'fa-solid fa-dumbbell'], moonwalk: ['Moonwalk', 'fa-solid fa-moon'], shimmy: ['Shimmy', 'fa-solid fa-music'],
  salute: ['Salute', 'fa-solid fa-hand'], kick: ['Kick', 'fa-solid fa-shoe-prints'], sniff: ['Sniff around', 'fa-solid fa-magnifying-glass'],
  loaf: ['Loaf', 'fa-solid fa-bread-slice'], tailflick: ['Tail flick', 'fa-solid fa-feather'], pose: ['Pose', 'fa-solid fa-camera'],
  fly: ['Fly', 'fa-solid fa-dove'], shuriken: ['Shuriken', 'fa-solid fa-star'], firebreath: ['Breathe fire', 'fa-solid fa-fire'],
  leap: ['Leap', 'fa-solid fa-frog'], swordplay: ['Sword play', 'fa-solid fa-khanda'], magic: ['Magic', 'fa-solid fa-wand-sparkles'],
  snap: ['Snapshot', 'fa-solid fa-camera'], code: ['Ship it', 'fa-solid fa-laptop-code'], groove: ['Groove', 'fa-solid fa-music'],
  photo: ['Photo session', 'fa-solid fa-camera-retro'], coffee: ['Coffee', 'fa-solid fa-mug-hot'], debug: ['Rubber duck', 'fa-solid fa-bug'],
  selfie: ['Selfie', 'fa-solid fa-mobile-screen'], catwalk: ['Catwalk', 'fa-solid fa-person-walking'],
  drone: ['Fly the drone', 'fa-solid fa-helicopter'], deploy: ['Deploy', 'fa-solid fa-rocket'], standup: ['Back stretch', 'fa-solid fa-person-arrow-up-from-line'],
  pirouette: ['Pirouette', 'fa-solid fa-arrows-spin'], jete: ['Grand jeté', 'fa-solid fa-person-running'], smilecheck: ['Smile check', 'fa-solid fa-face-grin-beam'],
};
// What it has seen you do most, in the words of the Pet page.
const PET_LIKES = { hold: 'being held', headpat: 'head pats', tickle: 'tickles', carry: 'being carried', treat: 'treats', ball: 'the ball' };
const PET_GAITS = {
  trot: 'trots', prance: 'prances on light paws', march: 'marches in step', hop: 'hops', sneak: 'sneaks low and quiet', glide: 'glides',
  fly: 'flies when it walks', scurry: 'scurries', bounce: 'bounces', waddle: 'waddles', strut: 'struts with a hip sway, chin up',
  sway: 'sways slowly, tail curling', skip: 'skips', stomp: 'stomps',
};

// Imported pets (.edgepet files) live in the pet settings, so the panel's pet
// and this page load the same ones.
function petImport() {
  const input = el('input', { type: 'file', accept: '.edgepet,.json,application/json', style: 'display:none' });
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    input.remove();
    if (!f) return;
    try {
      if (f.size > 200000) throw new Error('the file is larger than 200 KB');
      const def = JSON.parse(await f.text());
      const { ch } = window.EdgePet.validate(def);
      const list = (petUi.cfg.customPets || []).filter((d) => String(d.id).toLowerCase() !== ch.id);
      list.push(def);
      window.EdgePet.registerAll(list);
      petSet({ customPets: list, combo: '', character: ch.id, palette: '', colors: null, accessory: 'auto', name: '', ...(ch.traits || {}) }, true);
      petUi.msg = ''; if (window.UI) UI.toast(`${ch.name} moved in.`);
    } catch (e) { petUi.msg = `Could not import that pet: ${e.message}.`; if (window.UI) UI.toast(petUi.msg, { kind: 'error' }); }
    petControls();
  });
  document.body.append(input);
  input.click();
}
function petRemove(id) {
  const list = (petUi.cfg.customPets || []).filter((d) => String(d.id).toLowerCase() !== id);
  window.EdgePet.registerAll(list);
  petSet({ customPets: list, ...(petUi.cfg.character === id ? { character: 'mochi', palette: '', colors: null } : {}) }, true);
  petUi.msg = ''; if (window.UI) UI.toast('Removed.');
  petControls();
}
function petExport(id) {
  const def = (petUi.cfg.customPets || []).find((d) => String(d.id).toLowerCase() === id);
  if (!def) return;
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(def, null, 2)], { type: 'application/json' })), download: `${id}.edgepet` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const PET_QUIRKS = { nocturnal: 'Night owl: naps in the afternoon, wide awake at night', glutton: 'Always hungry', hyper: 'Hyper: rarely tired, gets the zoomies', vain: 'Vain: poses a lot' };
// Friendship grows with everything you do together.
function petFriendship(s) {
  const days = Math.max(0, (Date.now() - (s.born || Date.now())) / 86400000);
  const score = (s.pets || 0) + (s.treats || 0) * 2 + (s.balls || 0) + (s.found || 0) * 3 + (s.tricks || 0) + days * 4;
  const steps = [0, 10, 30, 60, 100, 160, 250, 400, 600, 1000];
  let lvl = 0; while (lvl < steps.length - 1 && score >= steps[lvl + 1]) lvl++;
  const names = ['Strangers', 'Acquaintances', 'Buddies', 'Pals', 'Friends', 'Good friends', 'Close friends', 'Best friends', 'Soulmates', 'Inseparable'];
  return { level: lvl + 1, name: names[lvl], hearts: Math.round(((lvl + 1) / steps.length) * 5) };
}
const PET_ACCESSORY_LABELS = { auto: 'Signature', none: 'None', hat: 'Party hat', crown: 'Crown', bow: 'Bow', flower: 'Flower', glasses: 'Glasses', headphones: 'Headphones', scarf: 'Scarf' };

function petLoad() {
  if (petUi.loading) return;
  petUi.loading = true;
  api.petGet().then((r) => {
    petUi.loading = false;
    if (!r) return;
    petUi.cfg = { ...window.EdgePetEngine.DEFAULTS, ...r.config };
    if (window.EdgePet.registerAll) petUi.loadProblems = window.EdgePet.registerAll(petUi.cfg.customPets);
    petUi.running = !!r.running;
    if (r.status) petUi.status = r.status;
    petBuild();
  }).catch(() => { petUi.loading = false; });
}

// Change settings: the preview follows at once, the real pet after a short
// pause (sliders send many changes).
function petSet(patch, rebuildControls) {
  Object.assign(petUi.cfg, patch);
  if (petUi.preview) petUi.preview.setConfig(petPreviewCfg());
  clearTimeout(petUi.saveTimer);
  petUi.saveTimer = setTimeout(() => {
    api.petSet(petUi.cfg).then(() => api.petGet()).then((r) => { if (r) { petUi.running = !!r.running; petStatusLine(); } }).catch(notSaved);
  }, 250);
  if (rebuildControls) petControls();
}
// The previews here are small, in an ordinary window, and only on screen
// while you look at this page, so they are stepped twice as often as the pet
// on the panel (pet-engine.js, RATES), where every step redraws the whole panel.
const PET_PREVIEW_RATES = { breathe: 10, move: 30, fast: 30 };
function petPreviewCfg() { return { ...petUi.cfg, size: Math.min(Number(petUi.cfg.size) || 110, 150), nightSleep: false }; }

function petCommand(name, arg) {
  if (petUi.preview) petUi.preview.command(name, arg);
  if (petUi.running) api.petCommand(name, arg).catch(() => {});
}

// ---------------------------------------------------------------- pieces
function petPortrait(id, cfg) {
  const P = window.EdgePet;
  const ch = P.CHARACTERS[id];
  const acc = cfg && cfg.character === id ? (cfg.accessory === 'auto' ? ch.accessory : cfg.accessory) : ch.accessory;
  const box = el('div', { class: 'petp-portrait', html: P.svgFor(id, acc || 'none') });
  const pal = P.paletteFor(id, cfg && cfg.character === id ? cfg : null);
  const svg = box.firstElementChild;
  for (const k of ['c1', 'c2', 'c3']) svg.style.setProperty(`--${k}`, pal[k]);
  svg.dataset.mouth = 'smile'; svg.dataset.eyes = 'open';
  return box;
}

function petBar(label, key, colour, invert) {
  const fillEl = el('div', { class: 'petp-bar-fill', style: `background:${colour}` });
  const val = el('span', { class: 'petp-bar-val' }, '—');
  const row = el('div', { class: 'petp-bar' },
    el('div', { class: 'petp-bar-label' }, el('span', {}, label), val),
    el('div', { class: 'petp-bar-track' }, fillEl));
  row.update = (mood) => {
    const v = Math.round(mood[key]);
    fillEl.style.width = `${Math.max(2, v)}%`;
    val.textContent = invert ? (v > 60 ? 'cross' : v > 25 ? 'grumbly' : 'calm') : `${v}%`;
  };
  return row;
}

function petSlider(label, key, min, max, step, fmt, note) {
  const out = el('span', { class: 'petp-slider-val' }, fmt(petUi.cfg[key]));
  const input = el('input', {
    type: 'range', min, max, step, value: petUi.cfg[key],
    oninput: (e) => { out.textContent = fmt(Number(e.target.value)); petSet({ [key]: Number(e.target.value) }); },
  });
  input.dataset.default = window.EdgePetEngine.DEFAULTS[key];
  return el('div', { class: 'petp-slider' },
    el('div', { class: 'petp-slider-head' }, el('span', {}, label), out),
    input,
    note ? el('div', { class: 'petp-note' }, note) : null);
}

function petToggleRow(label, key, note, extra) {
  return settingRow(label,
    el('div', { style: 'display:flex;align-items:center;gap:10px' }, extra || null,
      toggle(!!petUi.cfg[key], () => petSet({ [key]: !petUi.cfg[key] }, true))),
    { note });
}

function petChips(options, value, onpick) {
  return el('div', { class: 'petp-chips' }, options.map(([v, label]) =>
    el('button', { class: `chip${v === value ? ' on' : ''}`, onclick: () => onpick(v) }, label)));
}

// ---------------------------------------------------------------- layout
function petBuild() {
  const P = window.EdgePet;
  const cfg = petUi.cfg;
  if (petUi.preview) { petUi.preview.destroy(); petUi.preview = null; }

  const stage = el('div', { class: 'petp-stage-inner' });
  const bars = ['energy', 'fullness', 'fun', 'temper'];
  petUi.bars = [
    petBar('Energy', 'energy', 'linear-gradient(90deg,#4FD1C5,#63B3ED)'),
    petBar('Tummy', 'fullness', 'linear-gradient(90deg,#F6AD55,#F6E05E)'),
    petBar('Fun', 'fun', 'linear-gradient(90deg,#F687B3,#B794F4)'),
    petBar('Temper', 'temper', 'linear-gradient(90deg,#FC8181,#E53E3E)', true),
  ];
  void bars;
  const act = (iconCls, label, name, title) => el('button', { class: 'petp-act', title: title || label, onclick: () => petCommand(name) },
    el('i', { class: iconCls }), el('span', {}, label));
  const feeling = el('div', { class: 'petp-feeling' }, '');
  const statsLine = el('div', { class: 'petp-stats' }, '');
  const friend = el('div', { class: 'petp-friend' }, '');
  const knows = el('div', { class: 'petp-knows' }, '');
  const where = el('div', { class: 'petp-where' }, '');

  petUi.root = el('div', { class: 'petp' },
    pageHeadBar('Pet', 'A COMPANION ON YOUR DASHBOARD', where,
      toggle(!!cfg.enabled, () => { petSet({ enabled: !petUi.cfg.enabled }); petBuild(); }, { lg: true })),
    el('div', { class: 'card flush petp-stage' },
      el('div', { class: 'petp-stage-sky' }, stage),
      el('div', { class: 'petp-stage-foot' },
        el('div', { class: 'petp-acts' },
          act('fa-solid fa-cookie-bite', 'Treat', 'treat'),
          act('fa-solid fa-baseball', 'Ball', 'ball'),
          act('fa-solid fa-hand-holding-heart', 'Pet', 'pet'),
          act('fa-solid fa-music', 'Dance', 'dance'),
          act('fa-solid fa-wand-magic-sparkles', 'Special', 'special', 'Its special move'),
          act('fa-solid fa-star', 'Trick', 'trick', 'A backflip, a pose, a spin or its special'),
          act('fa-solid fa-eye-slash', 'Hide & seek', 'hide', 'It hides half off the edge of the panel: tap it to find it'),
          act('fa-solid fa-bolt', 'Zoomies', 'zoomies'),
          act('fa-solid fa-microphone', 'Sing', 'sing'),
          act('fa-solid fa-hand', 'Say hi', 'hello'),
          act('fa-solid fa-moon', 'Sleep', 'sleep'),
          act('fa-solid fa-sun', 'Wake', 'wake')),
        el('div', { class: 'petp-mood' }, feeling, el('div', { class: 'petp-bars' }, petUi.bars), friend, knows, statsLine))),
    el('div', { id: 'petp-left' }),
    el('div', { id: 'petp-right' }));
  petUi.feelingEl = feeling; petUi.statsEl = statsLine; petUi.whereEl = where; petUi.friendEl = friend; petUi.knowsEl = knows;

  const host = document.getElementById('page-pet');
  fill(host, petUi.root);
  const calm = () => (window.EdgeA11y && window.EdgeA11y.reducedMotion ? window.EdgeA11y.reducedMotion() : document.body.classList.contains('reduce-motion'));
  petUi.preview = window.EdgePet.createCast(stage, petPreviewCfg(), {
    contained: true, directorGaps: { minGap: 6000, maxGap: 12000 }, calm: calm(), rates: PET_PREVIEW_RATES,
    onStatus: (st) => { if (!petUi.running) petShowStatus(st); },
  });
  // The preview runs only while this page is on screen: nothing while
  // another page is open or the window is hidden.
  if (petUi.watch) petUi.watch.disconnect();
  if (window.IntersectionObserver) {
    petUi.watch = new IntersectionObserver((es) => {
      petUi.seen = es.some((e) => e.isIntersecting);
      if (petUi.preview) { petUi.preview.pause(!petUi.seen || document.hidden); petUi.preview.setCalm(calm()); }
    });
    petUi.watch.observe(stage);
  }
  if (!petUi.hideHook) {
    petUi.hideHook = true;
    document.addEventListener('visibilitychange', () => { if (petUi.preview) petUi.preview.pause(document.hidden || petUi.seen === false); });
  }
  petControls();
  petStatusLine();
  if (petUi.status && petUi.running) petShowStatus(petUi.status);
  void P;
}

function petStatusLine() {
  if (!petUi.whereEl) return;
  const c = petUi.cfg;
  const txt = !c.enabled ? 'Off: only here on this page'
    : petUi.running ? `Living on the dashboard${state.app.panel && !state.app.panel.isEdge ? ` (${state.app.panel.label})` : ''}`
    : 'Asleep in its house: it comes out when the dashboard opens';
  fill(petUi.whereEl, el('span', { class: `home-dot ${petUi.running ? 'ok' : c.enabled ? 'warn' : ''}` }), txt);
}

function petShowStatus(st) {
  if (!st || !petUi.bars) return;
  for (const b of petUi.bars) b.update(st.mood);
  const P = window.EdgePet, combo = st.combo && P.COMBO_BY_ID[st.combo];
  const name = combo ? combo.cast.map((id) => P.CHARACTERS[id].name).join(' & ') : (petUi.cfg.name || P.CHARACTERS[petUi.cfg.character].name);
  petUi.feelingEl.textContent = combo ? `${name}: ${combo.name.toLowerCase()}` : `${name} is ${st.feeling.toLowerCase()}`;
  const s = st.stats;
  const days = Math.max(1, Math.round((Date.now() - (s.born || Date.now())) / 86400000));
  petUi.statsEl.textContent = `${s.pets} pets · ${s.treats} treats · ${s.balls} balls · ${s.naps} naps · ${s.throws} throws · found ${s.found || 0}× · together ${days} day${days === 1 ? '' : 's'}`;
  if (petUi.friendEl) {
    const f = petFriendship(s);
    fill(petUi.friendEl, el('span', { class: 'hearts' }, '♥'.repeat(f.hearts), el('span', { class: 'off' }, '♥'.repeat(5 - f.hearts))),
      `Friendship level ${f.level}: ${f.name}`);
  }
  // What the pet remembers (kept on this PC, in its saved state): how the
  // two of a duo get on, what you do with it most, when you usually come by.
  if (petUi.knowsEl) {
    const m = st.memory || {}, bits = [];
    if (combo && Number.isFinite(m.bond)) bits.push(el('span', {}, el('span', {}, 'Between them:'), ' ', el('b', {}, m.tiff ? 'Not speaking for now' : P.bondName(m.bond))));
    if (PET_LIKES[m.favourite]) bits.push(el('span', {}, el('span', {}, 'Likes most:'), ' ', el('b', {}, PET_LIKES[m.favourite])));
    if (m.usualStart >= 0) bits.push(el('span', {}, el('span', {}, 'You usually come by around'), ` ${String(m.usualStart).padStart(2, '0')}:00`));
    fill(petUi.knowsEl, ...bits);
  }
  if (petUi.drawTrophies) petUi.drawTrophies();
}

// ------------------------------------------------------------ the studio
// "Make it yours" preview: the pet alone on a turntable. Drag to turn it,
// pick a view, zoom, and try its moves, emotes and outfits without touching
// the pet on the panel.
function petStudio(cfg, ch, slot = 'studio') {
  const P = window.EdgePet;
  if (petUi[slot]) { petUi[slot].destroy(); petUi[slot] = null; }
  const st = petUi.studioView || (petUi.studioView = { angle: 0, zoom: 1, spin: false });
  const turn = el('div', { class: 'petp-turn' });
  const floor = el('div', { class: 'petp-turn-floor' });
  const box = el('div', { class: 'petp-studio-stage' }, floor, turn);
  const deg = el('span', { class: 'petp-studio-deg' });
  const apply = () => {
    const a = ((st.angle % 360) + 360) % 360;
    turn.style.transform = `rotateY(${a}deg) scale(${st.zoom})`;
    floor.style.transform = `translateX(-50%) scale(${st.zoom * (0.55 + 0.45 * Math.abs(Math.cos(a * Math.PI / 180)))}, ${st.zoom})`;
    box.classList.toggle('back', a > 90 && a < 270);
    deg.textContent = `${Math.round(a)}°`;
    for (const b of views.children) b.classList.toggle('on', Number(b.dataset.a) === Math.round(a));
  };
  // drag to rotate, with a little inertia
  let drag = null, vel = 0, raf = 0;
  const spinLoop = () => {
    if (!drag) { if (st.spin) st.angle += 0.6; else if (Math.abs(vel) > 0.05) { st.angle += vel; vel *= 0.94; } else vel = 0; apply(); }
    raf = (st.spin || Math.abs(vel) > 0.05 || drag) && box.isConnected ? requestAnimationFrame(spinLoop) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(spinLoop); };
  box.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, a: st.angle, t: performance.now() }; vel = 0; box.setPointerCapture(e.pointerId); box.classList.add('grab'); kick(); });
  box.addEventListener('pointermove', (e) => { if (!drag) return; const na = drag.a + (e.clientX - drag.x) * 0.6; vel = na - st.angle; st.angle = na; apply(); });
  const end = () => { if (!drag) return; drag = null; box.classList.remove('grab'); kick(); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = Math.min(1.6, Math.max(0.6, st.zoom - Math.sign(e.deltaY) * 0.08)); apply(); }, { passive: false });
  box.addEventListener('dblclick', () => { st.angle = 0; st.zoom = 1; vel = 0; apply(); });
  const views = el('div', { class: 'seg petp-studio-views' }, [[0, 'Front'], [35, '¾'], [90, 'Side'], [180, 'Back']].map(([a, l]) =>
    el('button', { class: 'seg-btn', 'data-a': a, onclick: () => { st.spin = false; vel = 0; st.angle = a; spinBtn.classList.remove('on'); apply(); } }, l)));
  const spinBtn = el('button', { class: `icon-btn${st.spin ? ' on' : ''}`, title: 'Turn slowly', 'aria-label': 'Turn slowly',
    onclick: () => { st.spin = !st.spin; spinBtn.classList.toggle('on', st.spin); kick(); } }, el('i', { class: 'fa-solid fa-rotate' }));
  const zoom = el('input', { type: 'range', min: 60, max: 160, value: Math.round(st.zoom * 100), 'aria-label': 'Zoom',
    oninput: (e) => { st.zoom = Number(e.target.value) / 100; apply(); } });
  const run = (name, arg) => petUi[slot] && petUi[slot].command(name, arg);
  const chip = (label, iconCls, fn, title) => el('button', { class: 'chip petp-move', title: title || label, onclick: fn }, el('i', { class: iconCls }), label);
  const moves = (ch.moves || []).map((m) => { const [l, i] = PET_MOVES[m] || [m, 'fa-solid fa-play']; return chip(l, i, () => run('move', m)); });
  const emotes = [['Happy', 'fa-regular fa-face-smile', 'happy'], ['Love', 'fa-solid fa-heart', 'love'], ['Angry', 'fa-regular fa-face-angry', 'angry'],
    ['Surprised', 'fa-regular fa-face-surprise', 'surprised'], ['Dance', 'fa-solid fa-music', 'dance'], ['Sing', 'fa-solid fa-microphone', 'sing'], ['Sit', 'fa-solid fa-chair', 'sit']]
    .map(([l, i, e]) => chip(l, i, () => run('emote', e)));
  const ward = (P.WARDROBES && P.WARDROBES[cfg.character]) || [];
  const outfits = ward.length ? el('select', { class: 'petp-input', 'aria-label': 'Try an outfit', onchange: (e) => run('outfit', e.target.value) },
    ward.map((id) => el('option', { value: id, selected: id === (cfg.outfit || ward[0]) }, (P.OUTFIT_BY_ID[id] || {}).label || id))) : null;
  const card = el('div', { class: 'card petp-card petp-studio' },
    el('div', { class: 'petp-studio-head' },
      el('div', { class: 'card-kicker' }, 'PREVIEW'),
      el('div', { class: 'petp-studio-name' }, cfg.name || ch.name, el('span', {}, ch.kind || '')),
      el('div', { class: 'ed-spacer' }), deg, views, spinBtn),
    el('div', { class: 'petp-studio-body' }, box, el('div', { class: 'petp-studio-side' },
    el('div', { class: 'petp-studio-tools' },
      el('label', { class: 'petp-studio-zoom' }, el('i', { class: 'fa-solid fa-magnifying-glass' }), zoom),
      chip('Special', 'fa-solid fa-wand-magic-sparkles', () => run('special'), 'Its special move'),
      chip('Wave', 'fa-solid fa-hand', () => run('hello')),
      outfits),
    el('div', { class: 'petp-label' }, 'Moves'), el('div', { class: 'petp-move-row' }, moves),
    el('div', { class: 'petp-label' }, 'Emotes'), el('div', { class: 'petp-move-row' }, emotes),
    el('div', { class: 'petp-hint' }, 'Drag to turn · scroll to zoom · double-click to reset. Trying things here does not change the pet on the panel.'))));
  setTimeout(() => {
    if (!turn.isConnected) return;
    petUi[slot] = P.createCast(turn, { ...cfg, combo: '', size: 210, enabled: true, nightSleep: false }, { contained: true, rates: PET_PREVIEW_RATES });
    const e = petUi[slot].engines()[0];
    if (e) { e.command('direct', true); setTimeout(() => e.command('walk', turn.clientWidth / 2), 50); }
    apply(); kick();
  }, 0);
  return card;
}

// A pet on its own turntable, in a window over the page (right-click › Preview).
function petPreviewModal(id, focus) {
  const P = window.EdgePet;
  const ch = P.CHARACTERS[id]; if (!ch) return;
  const cur = petUi.cfg.character === id;
  const cfg = cur ? petUi.cfg : { ...petUi.cfg, character: id, palette: '', colors: null, accessory: 'auto', name: '', outfit: '' };
  const close = () => { if (petUi.modalStudio) { petUi.modalStudio.destroy(); petUi.modalStudio = null; } box.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const studio = petStudio(cfg, ch, 'modalStudio');
  const box = el('div', { class: 'ed-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${ch.name} preview` },
    el('div', { class: 'ed-modal-box petp-modal' },
      el('div', { class: 'ed-modal-head' },
        el('div', { class: 'card-kicker' }, `${ch.name.toUpperCase()} · ${String(ch.kind || '').toUpperCase()}`),
        el('div', { class: 'ed-spacer' }),
        cur && !petUi.cfg.combo ? el('span', { class: 'petp-hint' }, 'On the panel now') : UI.Btn('Put on the panel', { small: true, primary: true, icon: 'fa-solid fa-check',
          onclick: () => { close(); petSet({ combo: '', character: id, palette: '', colors: null, accessory: 'auto', name: '', ...(ch.traits || {}) }, true); } }),
        el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: close }, el('i', { class: 'fa-solid fa-xmark' }))),
      el('div', { class: 'petp-modal-body' }, el('div', { class: 'petp-blurb' }, ch.blurb || ''), studio)));
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  if (focus === 'outfits') setTimeout(() => { const s = box.querySelector('.petp-studio-tools select'); if (s) s.focus(); }, 80);
}

// Right-click on a pet card.
const PET_SCENE_LABELS = { photo: 'Photo shoot', closeup: 'Close-up', selfie: 'Selfie', duel: 'Duel', bow: 'Bow', chase: 'Tag', talk: 'Chat', dance: 'Dance', highfive: 'High five', showoff: 'Show-off', concert: 'Concert', magic: 'Magic', twirl: 'Twirl together', fly: 'Fly together', snack: 'Snack fight', meditate: 'Meditate', rest: 'Rest', devday: 'Dev day', checkup: 'Dental check-up',
  slowdance: 'Slow dance', hideseek: 'Hide and seek', gift: 'A gift', quarrel: 'A quarrel', makeup: 'Making up', stargaze: 'Stargazing', headphones: 'Shared earbuds', comfort: 'Cooling down' };
function petCharMenu(e, id) {
  e.preventDefault();
  const P = window.EdgePet, ch = P.CHARACTERS[id], cfg = petUi.cfg;
  const onPanel = cfg.character === id && !cfg.combo;
  const choose = () => petSet({ combo: '', character: id, ...(cfg.character === id ? {} : { palette: '', colors: null, accessory: 'auto', name: '', ...(ch.traits || {}) }) }, true);
  const x = e.clientX, y = e.clientY;
  const moves = () => contextMenu(x, y, [
    { label: 'Back', icon: 'fa-solid fa-chevron-left', onclick: main },
    'sep',
    ...(ch.moves || []).map((m) => { const [l, i] = PET_MOVES[m] || [m, 'fa-solid fa-play']; return { label: l, icon: i, onclick: () => (onPanel ? petCommand('move', m) : petPreviewModal(id)) }; }),
    { label: (PET_SPECIALS[ch.special] || ['Special'])[0], icon: 'fa-solid fa-wand-magic-sparkles', hint: 'special', onclick: () => (onPanel ? petCommand('special') : petPreviewModal(id)) },
  ], { heading: onPanel ? `${ch.name}: play on the panel` : `${ch.name}: moves` });
  const ward = (P.WARDROBES && P.WARDROBES[id]) || [];
  const outfits = () => contextMenu(x, y, [
    { label: 'Back', icon: 'fa-solid fa-chevron-left', onclick: main }, 'sep',
    { label: 'Surprise me', icon: 'fa-solid fa-shuffle', checked: onPanel && !cfg.outfit, onclick: () => { if (!onPanel) choose(); petSet({ outfit: '' }, true); } },
    ...ward.slice(0, 18).map((o) => ({ label: (P.OUTFIT_BY_ID[o] || {}).label || o, checked: onPanel && cfg.outfit === o,
      onclick: () => { if (!onPanel) choose(); petSet({ outfit: o }, true); petCommand('outfit', o); } })),
    ward.length > 18 ? { label: `All ${ward.length} outfits…`, icon: 'fa-solid fa-shirt', onclick: () => petPreviewModal(id, 'outfits') } : null,
  ], { heading: `${ch.name}: outfits` });
  function main() {
    contextMenu(x, y, [
      onPanel ? { label: 'On the panel', icon: 'fa-solid fa-check', disabled: true } : { label: 'Put on the panel', icon: 'fa-solid fa-display', onclick: choose },
      { label: 'Preview…', icon: 'fa-regular fa-eye', hint: 'turn it, try moves', onclick: () => petPreviewModal(id) },
      { label: 'Moves', icon: 'fa-solid fa-person-running', hint: '›', onclick: moves },
      ward.length ? { label: 'Outfits', icon: 'fa-solid fa-shirt', hint: `${ward.length} ›`, onclick: outfits } : null,
      { label: 'Customize…', icon: 'fa-solid fa-sliders', onclick: () => { if (!onPanel) choose(); setTimeout(() => { const t = document.querySelector('.petp-studio'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); } },
      ch.built ? { label: 'Edit in the builder…', icon: 'fa-solid fa-user-pen', onclick: () => petBuilder(id, { edit: true }) } : null,
      P.BUILDER ? { label: ch.built ? 'Duplicate in the builder…' : 'Make my own from this…', icon: 'fa-solid fa-clone', onclick: () => petBuilder(id) } : null,
      'sep',
      ...(onPanel ? [
        { label: 'Say hi', icon: 'fa-solid fa-hand', onclick: () => petCommand('hello') },
        { label: 'Give a treat', icon: 'fa-solid fa-cookie-bite', onclick: () => petCommand('treat') },
        { label: 'Put to sleep', icon: 'fa-solid fa-moon', onclick: () => petCommand('sleep') }, 'sep'] : []),
      ch.custom ? { label: 'Export…', icon: 'fa-solid fa-file-export', onclick: () => petExport(id) } : null,
      ch.custom ? { label: 'Remove', icon: 'fa-solid fa-trash', danger: true, onclick: () => petRemove(id) } : null,
      ...P.COMBOS.filter((c) => c.cast.includes(id)).map((c) => ({ label: `With ${P.CHARACTERS[c.cast.find((x2) => x2 !== id)].name}: ${c.name}`, icon: c.icon, onclick: () => petSet({ combo: c.id }, true) })),
    ], { heading: `${ch.name} · ${ch.kind || ''}` });
  }
  main();
}

// Right-click on a duo card.
function petDuoMenu(e, combo) {
  e.preventDefault();
  const P = window.EdgePet, cfg = petUi.cfg, on = cfg.combo === combo.id;
  const x = e.clientX, y = e.clientY;
  const scenes = () => contextMenu(x, y, [
    { label: 'Back', icon: 'fa-solid fa-chevron-left', onclick: main }, 'sep',
    ...Object.keys(PET_SCENE_LABELS).map((k) => ({ label: PET_SCENE_LABELS[k], icon: combo.scenes[k] > 0 ? 'fa-solid fa-play' : 'fa-regular fa-circle-play',
      hint: combo.scenes[k] > 0 ? '' : 'extra', onclick: () => { if (!on) petSet({ combo: combo.id }, true); setTimeout(() => petCommand('scene', k), on ? 0 : 1800); } })),
  ], { heading: `${combo.name}: play a scene` });
  function main() {
    contextMenu(x, y, [
      on ? { label: 'On the panel', icon: 'fa-solid fa-check', disabled: true } : { label: 'Put on the panel', icon: 'fa-solid fa-display', onclick: () => petSet({ combo: combo.id }, true) },
      { label: 'Play a scene', icon: 'fa-solid fa-clapperboard', hint: '›', onclick: scenes },
      on ? { label: 'Surprise scene', icon: 'fa-solid fa-shuffle', onclick: () => petCommand('scene') } : null,
      'sep',
      ...combo.cast.map((id) => ({ label: `Preview ${P.CHARACTERS[id].name}…`, icon: 'fa-regular fa-eye', onclick: () => petPreviewModal(id) })),
      ...combo.cast.map((id) => ({ label: `Just ${P.CHARACTERS[id].name}`, icon: 'fa-solid fa-user', onclick: () => petSet({ combo: '', character: id }, true) })),
      on ? 'sep' : null,
      on ? { label: 'Back to one pet', icon: 'fa-solid fa-paw', onclick: () => petSet({ combo: '' }, true) } : null,
    ], { heading: `${combo.name} · ${combo.cast.map((id) => P.CHARACTERS[id].name).join(' & ')}` });
  }
  main();
}

function petControls() {
  const P = window.EdgePet;
  const cfg = petUi.cfg;
  const left = document.getElementById('petp-left');
  const right = document.getElementById('petp-right');
  if (!left || !right) return;
  const ch = P.CHARACTERS[cfg.character] || P.CHARACTERS.mochi;
  const sp = PET_SPECIALS[ch.special] || ['Special', ''];

  // Characters
  const gallery = el('div', { class: 'petp-gallery' }, P.ORDER.map((id) => {
    const c = P.CHARACTERS[id];
    const on = id === cfg.character;
    return el('button', {
      class: `petp-char${on && !cfg.combo ? ' on' : ''}`,
      title: `${c.blurb}\n\nRight-click for more`,
      oncontextmenu: (e) => petCharMenu(e, id),
      onclick: () => { if (!on || cfg.combo) petSet({ combo: '', character: id, ...(on ? {} : { palette: '', colors: null, accessory: 'auto', name: '', ...(c.traits || {}) }) }, true); },
    },
      petPortrait(id, cfg),
      el('div', { class: 'petp-char-name' }, c.name,
        el('span', { class: `petp-g ${c.gender}`, title: c.gender === 'f' ? 'Female' : 'Male' }, c.gender === 'f' ? '♀' : '♂'),
        c.custom ? el('span', { class: 'petp-custom', title: 'Imported' }, el('i', { class: 'fa-solid fa-file-import' })) : null),
      el('div', { class: 'petp-char-kind' }, c.kind));
  }));
  const chooseCard = el('div', { class: 'card petp-card petp-choose' },
    gallery,
    el('div', { class: 'petp-blurb' },
      el('div', {}, ch.blurb),
      el('div', { class: 'petp-traits' },
        ch.traits ? [['playful', 'Playful'], ['lazy', 'Lazy'], ['grumpy', 'Grumpy'], ['chatty', 'Chatty']].filter(([k]) => ch.traits[k] >= 60).map(([, l]) => el('span', { class: 'petp-trait' }, l)) : null,
        Object.keys(PET_QUIRKS).filter((k) => ch[k]).map((k) => el('span', { class: 'petp-trait', title: PET_QUIRKS[k] }, PET_QUIRKS[k].split(':')[0]))),
      el('div', { class: 'petp-special' }, el('i', { class: 'fa-solid fa-wand-magic-sparkles' }), el('b', {}, sp[0]), `: ${sp[1]}. Double-tap the pet, or press Special.`),
      el('div', { class: 'petp-special' }, el('i', { class: 'fa-solid fa-shoe-prints' }), el('b', {}, 'Walk'), `: ${ch.name} ${PET_GAITS[ch.gait] || 'trots'}.`),
      (ch.moves || []).length ? el('div', { class: 'petp-moves' },
        el('span', { class: 'petp-label' }, 'Signature moves'),
        el('div', { class: 'petp-move-row' }, ch.moves.map((m) => el('button', {
          class: 'chip petp-move', title: `Play it now (${ch.name} also does it on its own)`, onclick: () => petCommand('move', m),
        }, el('i', { class: (PET_MOVES[m] || [])[1] || 'fa-solid fa-star' }), (PET_MOVES[m] || [m])[0])))) : null,
      (ch.wardrobe && P.WARDROBES && P.WARDROBES[ch.id]) ? (() => {
        const ward = P.WARDROBES[ch.id], cur = cfg.outfit || '';
        const cats = [['signature', 'Signature'], ...P.OUTFIT_CATS].map(([c, l]) => [l, ward.filter((id) => P.OUTFIT_BY_ID[id].cat === c)]).filter(([, l]) => l.length);
        const chip = (id, label) => el('button', { class: `chip petp-move${cur === id ? ' on' : ''}`, title: id ? 'Wear this one' : 'She picks, now and then, sometimes behind a dressing screen',
          onclick: () => { petSet({ outfit: id }, true); if (id) petCommand('outfit', id); } }, label);
        return el('div', { class: 'petp-moves' },
          el('span', { class: 'petp-label' }, `Outfits (${ward.length})`),
          el('div', { class: 'petp-move-row' }, chip('', '✨ Surprise me')),
          cats.map(([l, ids]) => el('div', { class: 'petp-outfit-cat' }, el('span', { class: 'petp-outfit-l' }, l),
            el('div', { class: 'petp-move-row' }, ids.map((id) => chip(id, P.OUTFIT_BY_ID[id].label))))));
      })() : null,
      ch.custom ? el('div', { class: 'petp-custom-acts' },
        UI.Btn('Export', { small: true, icon: 'fa-solid fa-file-export', onclick: () => petExport(ch.id) }),
        UI.Btn('Remove', { small: true, danger: true, icon: 'fa-regular fa-trash-can', onclick: () => { if (confirm(`Remove ${ch.name}? You can import the file again later.`)) petRemove(ch.id); } })) : null,
      petUi.msg ? el('div', { class: 'petp-msg' }, petUi.msg) : null,
      (petUi.loadProblems || []).length ? el('div', { class: 'petp-msg warn' }, `Some imported pets could not load: ${petUi.loadProblems.join('; ')}`) : null));

  // Looks
  const pal = P.paletteFor(cfg.character, cfg);
  const swatches = el('div', { class: 'petp-swatches' }, ch.palettes.map((p, i) => {
    const on = !cfg.colors && (cfg.palette === p.id || (!cfg.palette && i === 0));
    return el('button', { class: `petp-swatch${on ? ' on' : ''}`, title: p.label, onclick: () => petSet({ palette: p.id, colors: null }, true) },
      el('span', { style: `background:${p.c1}` }), el('span', { style: `background:${p.c2}` }), el('span', { style: `background:${p.c3}` }),
      el('em', {}, p.label));
  }));
  const colourPick = (k, label) => el('label', { class: 'petp-colour' },
    el('input', {
      type: 'color', value: pal[k],
      oninput: (e) => petSet({ colors: { ...pal, ...(petUi.cfg.colors || {}), [k]: e.target.value } }),
      onchange: () => petControls(),
    }), label);
  const lookCard = el('div', { class: 'card petp-card' },
    el('div', { class: 'card-kicker' }, 'LOOKS'),
    el('div', { class: 'petp-field' }, el('div', { class: 'petp-label' }, 'Name'),
      el('input', {
        class: 'petp-input', type: 'text', maxlength: 24, placeholder: ch.name, value: cfg.name || '',
        oninput: (e) => petSet({ name: e.target.value.trim() }),
      })),
    el('div', { class: 'petp-field' }, el('div', { class: 'petp-label' }, 'Colours'), swatches),
    el('div', { class: 'petp-field' }, el('div', { class: 'petp-label' }, 'Custom colours'),
      el('div', { class: 'petp-colours' }, colourPick('c1', 'Main'), colourPick('c2', 'Belly'), colourPick('c3', 'Details'),
        cfg.colors ? el('button', { class: 'btn btn-small', onclick: () => petSet({ colors: null }, true) }, 'Reset') : null)),
    el('div', { class: 'petp-field' }, el('div', { class: 'petp-label' }, 'Accessory'),
      petChips(Object.keys(PET_ACCESSORY_LABELS).map((k) => [k, k === 'auto' ? `${PET_ACCESSORY_LABELS.auto} (${PET_ACCESSORY_LABELS[ch.accessory || 'none']})` : PET_ACCESSORY_LABELS[k]]),
        cfg.accessory, (v) => petSet({ accessory: v }, true))),
    petSlider('Size', 'size', 60, 220, 5, (v) => `${v} px`),
    petSlider('Speech bubble text', 'bubbleSize', 11, 24, 1, (v) => `${v} px`));

  // Personality
  const pct = (v) => `${v}%`;
  const persCard = el('div', { class: 'card petp-card' },
    el('div', { class: 'card-kicker' }, 'PERSONALITY'),
    petSlider('Playful', 'playful', 0, 100, 1, pct, 'Runs, dances, chases the cursor and plays ball more.'),
    petSlider('Lazy', 'lazy', 0, 100, 1, pct, 'Sits around and naps more.'),
    petSlider('Grumpy', 'grumpy', 0, 100, 1, pct, 'Loses patience with pokes sooner and sulks longer.'),
    petSlider('Chatty', 'chatty', 0, 100, 1, pct, 'How often it says something.'),
    petSlider('Walking speed', 'speed', 40, 250, 5, pct),
    el('div', { class: 'petp-presets' }, el('span', { class: 'petp-label' }, 'Quick moods'),
      [['Sleepy', { playful: 25, lazy: 85, grumpy: 25, chatty: 30, speed: 70 }],
        ['Hyper', { playful: 95, lazy: 10, grumpy: 15, chatty: 80, speed: 170 }],
        ['Tsundere', { playful: 55, lazy: 35, grumpy: 85, chatty: 65, speed: 110 }],
        ['Chill', { playful: 45, lazy: 55, grumpy: 10, chatty: 35, speed: 90 }],
        ['Default', { playful: 60, lazy: 40, grumpy: 30, chatty: 55, speed: 100 }],
      ].map(([label, v]) => el('button', { class: 'chip', onclick: () => petSet(v, true) }, label)),
      ch.traits ? el('button', { class: 'chip', title: `${ch.name}'s own personality`, onclick: () => petSet(ch.traits, true) }, `${ch.name}’s own`) : null));

  // Behaviour
  const timeInput = (key) => el('input', {
    class: 'petp-input petp-time', type: 'text', maxlength: 5, value: cfg[key], placeholder: 'hh:mm',
    onchange: (e) => { const m = /^(\d{1,2}):(\d{2})$/.exec(e.target.value.trim()); if (m && +m[1] < 24 && +m[2] < 60) petSet({ [key]: `${m[1].padStart(2, '0')}:${m[2]}` }); else e.target.value = petUi.cfg[key]; },
  });
  const behCard = el('div', { class: 'card petp-card petp-list' },
    el('div', { class: 'card-kicker' }, 'BEHAVIOUR'),
    petToggleRow('Speech bubbles', 'bubbles', 'Little lines when it wakes, gets poked, eats, gets bored…'),
    petToggleRow('Effects', 'effects', 'Hearts, notes, z’s, steam, crumbs and stars.'),
    petToggleRow('Follows the cursor', 'followCursor', 'Watches the mouse with its eyes and sometimes walks over to it.'),
    petToggleRow('Can be picked up', 'throwable', 'Lift it or pull it away to carry it around; let go fast to throw it.'),
    petToggleRow('Special moves', 'specials', 'Does its special move now and then, and on a double tap.'),
    petToggleRow('Dances to music', 'reactMusic', 'Starts dancing when a player starts playing.'),
    petToggleRow('Feels the heat', 'reactHeat', 'Sweats and fans itself when the CPU runs hot.',
      cfg.reactHeat ? el('span', { class: 'petp-inline' }, 'above',
        el('input', { class: 'petp-input petp-num', type: 'number', min: 50, max: 105, value: cfg.heatC, onchange: (e) => petSet({ heatC: Math.max(50, Math.min(105, Number(e.target.value) || 85)) }) }), '°C') : null),
    petToggleRow('Bedtime', 'nightSleep', 'Off by default: it naps whenever it likes, and sleeps two or three minutes when it gets too bored. On: it also goes to bed in these hours. Play with it to wake it.',
      cfg.nightSleep ? el('span', { class: 'petp-inline' }, timeInput('sleepFrom'), 'to', timeInput('sleepTo')) : null));

  // Where
  const whereCard = el('div', { class: 'card petp-card' },
    el('div', { class: 'card-kicker' }, 'WHERE IT LIVES'),
    el('div', { class: 'petp-note' }, 'On the dashboard only. It comes out when the dashboard opens (Alt+` or the Dashboard page) and goes home when the panel goes back to Desktop mode, so it never gets in the way of your desktop. It walks along the bottom of the panel; a tap on the pet goes to the pet, not to the tile underneath.'),
    el('div', { class: 'petp-howto' },
      ['Tap: poke (too many pokes and it gets cross)', 'Double tap: special move', 'Hold: it leans into your finger', 'Rub its head: a pat · rub lower down: a tickle',
        'Lift or pull: pick it up · put it down gently, or fling it', 'Treat and Ball: feed it and play', 'It remembers what you do with it and when you come by. That stays on this PC.'].map((t) => el('div', {}, t))));

  fill(left, sectionHead('Choose a pet', { count: P.ORDER.length, note: 'Each has its own walk, signature moves, special and temper.',
    actions: [UI.Btn('Create your own', { small: true, primary: true, icon: 'fa-solid fa-user-pen', onclick: () => petBuilder(), title: 'Build a person: hair, face, outfit, moves, personality' }),
      UI.Btn('Import pet…', { small: true, icon: 'fa-solid fa-file-import', onclick: petImport, title: 'Load a .edgepet file (see Documentation › Pets)' })] }), chooseCard);
  // Duos: two pets that live on the panel together and act out scenes.
  const combo = cfg.combo && P.COMBO_BY_ID[cfg.combo];
  const duoCards = P.COMBOS.map((c) => {
    const on = combo && combo.id === c.id;
    return el('button', { class: `petp-duo${on ? ' on' : ''}`, title: `${c.blurb}\n\nRight-click for scenes and more`, oncontextmenu: (e) => petDuoMenu(e, c), onclick: () => { if (!on) petSet({ combo: c.id }, true); } },
      el('div', { class: 'petp-duo-pics' }, ...c.cast.map((id) => petPortrait(id, null))),
      el('div', { class: 'petp-duo-name' }, el('i', { class: c.icon }), c.name),
      el('div', { class: 'petp-char-kind' }, c.cast.map((id) => P.CHARACTERS[id].name).join(' & ')));
  });
  const duoCard = el('div', { class: 'card petp-card' },
    el('div', { class: 'petp-duos' }, duoCards),
    combo ? el('div', { class: 'petp-blurb' },
      el('div', {}, combo.blurb),
      (() => {
        const mine = Object.keys(combo.scenes).filter((k) => combo.scenes[k] > 0);
        const more = Object.keys(PET_SCENE_LABELS).filter((k) => !mine.includes(k));
        const chip = (k) => el('button', { class: 'chip petp-move', title: 'Play it now, on the panel and here', onclick: () => petCommand('scene', k) }, el('i', { class: 'fa-solid fa-play' }), PET_SCENE_LABELS[k] || k);
        return el('div', { class: 'petp-moves' },
          el('span', { class: 'petp-label' }, `Their scenes (${mine.length}): they play these on their own; tap one to play it now`),
          el('div', { class: 'petp-move-row' }, mine.map(chip)),
          el('span', { class: 'petp-label', style: 'margin-top:8px' }, `More scenes (${more.length}): any duo can act these out when you ask`),
          el('div', { class: 'petp-move-row' }, more.map(chip)));
      })(),
      el('div', { class: 'petp-custom-acts' }, UI.Btn('Back to one pet', { small: true, icon: 'fa-solid fa-paw', onclick: () => petSet({ combo: '' }, true) }))) : null);
  left.append(sectionHead('Duos', { count: P.COMBOS.length, note: combo ? `${combo.name} is on the panel. Choose any single pet above to go back to one.` : 'Two pets together on the panel, each living its own life, now and then acting out a scene.' }), duoCard);
  if (typeof petLifeSection === 'function') left.append(...petLifeSection());

  fill(right, sectionHead('Make it yours', { note: 'Looks, personality and what it reacts to. Changes apply at once.' }),
    petStudio(cfg, ch),
    el('div', { class: 'petp-grid' }, lookCard, persCard, el('div', { class: 'petp-col' }, behCard, whereCard)));
}

PAGES.pet = (host) => {
  if (!petUi.cfg) { if (!host.firstChild) fill(host, el('div', { class: 'card-sub', style: 'padding:24px' }, 'Loading…')); petLoad(); return; }
  if (!petUi.root || !host.contains(petUi.root)) petBuild();
  else petStatusLine();
};
PAGES.pet.selfGuarded = true;

if (typeof api !== 'undefined' && api.onPetStatus) {
  api.onPetStatus((st) => {
    petUi.status = st;
    if (!petUi.running) { petUi.running = true; petStatusLine(); }
    petShowStatus(st);
  });
}
