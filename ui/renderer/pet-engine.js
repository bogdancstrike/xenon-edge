// EdgeLine Pet: the brain and the body. Mood, a personality-weighted choice of
// what to do next, walking and jumping physics, cursor tracking, pokes,
// petting, drag and throw, treats, the ball, special moves, speech bubbles and
// effects. Rendering is the SVG from pet-characters.js, animated by pet.css.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Used by the pet window over the Edge (pet.html) and by the Pet page's live
// preview. The host gives a stage element and gets back the rectangles that
// should take input (onShape) and a status for the Pet page (onStatus).
//
// Cost: the panel is always on, so the engine only asks for frames while it
// is moving something itself (a walk, a jump, a toy, a drag). The rest of the
// time one timer waits for the next thing that is due. See "loop" below.
(function (root) {
  'use strict';
  const P = root.EdgePet;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const now = () => performance.now();

  // ------------------------------------------------------------------ clock
  // One clock for everything a pet stage animates.
  //
  // The pet window is transparent, always on top and as large as the whole
  // panel, so each frame a pet produces has the whole window composed again:
  // the cost is the number of frames, not the size of the sprite. Left to
  // the browser, one endless CSS animation (breathing) makes 60 of them a
  // second. So nothing here runs free: every CSS animation and transition
  // under the stage is held with pause() and its currentTime is moved on
  // from this one timer, together with the engine's own motion, a few steps
  // a second. Nothing to animate and nobody moving: the timer stops.
  //
  // Steps per second (test/pet-clock.test.js pins them):
  //   breathe  a pet that stands, sits or sleeps: breathing, tail, hair, z's
  //   move     walking, a pose, a move, a scene, the small effects
  //   fast     in the air, in your hand, a thrown toy, a spin
  const RATES = { breathe: 5, move: 15, fast: 24 };
  function createClock(el, env, rates) {
    const c = env || { now: () => performance.now(), set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) };
    const R = { ...RATES, ...(rates || {}) };
    const GAP = 1000 / Math.max(R.fast, R.move, R.breathe);   // never two steps closer than this
    const clients = new Set();
    let held = [];            // [{ a: Animation, end: ms or Infinity }]
    const mine = new WeakSet();
    let id = 0, gen = 0, last = 0, tickedAt = -Infinity, looked = -Infinity, dirty = true, off = false, rate = 0, steps = 0, frames = 0, mo = null;
    // One timer at a time; a timer that was replaced does nothing if it fires anyway.
    const set = (ms) => { if (id) c.clear(id); const g = ++gen; id = c.set(() => { if (g === gen) tick(); }, ms); };
    const unset = () => { if (id) c.clear(id); id = 0; gen++; };

    // Take over what has started since the last look. CSS animations under
    // the stage are born paused (pet.css, .pet-clocked), so the browser never
    // runs one and still cancels it when its class goes; only their time is
    // set from here. A transition cannot be held by a stylesheet: it is
    // paused here, and finished at its end.
    function adopt(t) {
      looked = t; dirty = false;
      if (typeof el.getAnimations !== 'function') return;
      let live;
      try { live = el.getAnimations({ subtree: true }); } catch (e) { return; }
      const alive = new Set(live);
      held = held.filter((h) => alive.has(h.a) && !orphan(h));
      for (const a of live) {
        if (mine.has(a)) continue;
        const css = typeof a.animationName === 'string';
        const st = a.playState;
        if (st !== 'running' && !(css && st === 'paused')) continue;
        let end = Infinity, scripted = false;
        try {
          if (st === 'running') { a.pause(); scripted = css; }
          const tm = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
          if (tm && Number.isFinite(Number(tm.endTime))) end = Number(tm.endTime);
        } catch (e) { continue; }
        mine.add(a);
        held.push({ a, end, css, scripted });
      }
      if (mo) mo.takeRecords();   // what this step changed has just been looked at
    }
    // A CSS animation that had to be paused from script (the stylesheet rule
    // was not there) is no longer cancelled by the browser when its class
    // goes: do that here, or it would stay on the pet for good.
    function orphan(h) {
      if (!h.scripted) return false;
      try {
        const target = h.a.effect && h.a.effect.target;
        if (!target || typeof getComputedStyle !== 'function') return false;
        const names = getComputedStyle(target, h.a.effect.pseudoElement || null).animationName.split(',').map((x) => x.trim());
        if (names.includes(h.a.animationName)) return false;
        h.a.cancel();
      } catch (e) { return false; }
      return true;
    }
    function tick() {
      id = 0;
      if (off) return;
      const t = c.now();
      const dt = last ? Math.min(400, Math.max(0, t - last)) : 0;   // a stall does not make it jump
      last = t; tickedAt = t; steps++;
      for (const k of clients) if (k.moving()) { frames++; k.frame(t); }
      if (dt > 0 && held.length) {
        const keep = [];
        for (const h of held) {
          // Its class went away and the browser cancelled it: let it go. (A
          // write to currentTime now would bring it back to life.)
          if (h.a.playState !== 'paused') { mine.delete(h.a); continue; }
          const at = (Number(h.a.currentTime) || 0) + dt;
          try {
            if (at < h.end) { h.a.currentTime = at; keep.push(h); }
            else if (h.css) h.a.currentTime = h.end;   // a one-off is over: it stays on its last frame
            else h.a.finish();                         // a transition ends as it would have
          } catch (e) { /* gone with its element */ }
        }
        held = keep;
      }
      if (dirty || t - looked >= 500) adopt(t);
      arm(t);
    }
    // How fast it has to go now; 0 stops it.
    function want() {
      let r = 0, pace = '';
      for (const k of clients) {
        r = Math.max(r, k.rate() || 0);
        const p = k.pace();
        if (p && (!pace || R[p] > R[pace])) pace = p;
      }
      if (held.length && pace) r = Math.max(r, R[pace]);
      return r;
    }
    function arm(t) {
      rate = want();
      if (rate > 0) set(Math.max(1, 1000 / rate - (c.now() - t)));
      else { unset(); last = 0; }
    }
    // Something may have started: step soon, and look for new animations.
    function wake(look) {
      if (look) dirty = true;
      if (off) return;
      const t = c.now();
      if (id && rate > 0 && 1000 / rate <= GAP + 1) return;   // the next step is close enough
      set(Math.max(0, tickedAt + GAP - t));
    }
    if (el && el.classList) el.classList.add('pet-clocked');
    if (typeof MutationObserver === 'function' && el && el.nodeType === 1) {
      mo = new MutationObserver(() => wake(true));
      mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    }
    return {
      rates: R,
      add(k) { clients.add(k); wake(true); },
      remove(k) { clients.delete(k); },
      wake: () => wake(false),
      poke: () => wake(true),
      watching: () => !!mo,
      // Hidden window, panel off: not one step.
      stop() { off = true; unset(); last = 0; rate = 0; },
      start() { if (!off) return; off = false; wake(true); },
      dispose() { off = true; unset(); if (mo) mo.disconnect(); mo = null; clients.clear(); held = []; if (el && el.classList) el.classList.remove('pet-clocked'); },
      get rate() { return rate; },
      get held() { return held.length; },
      get steps() { return steps; },     // timer steps taken
      get frames() { return frames; },   // steps in which a pet moved itself
      tick,
    };
  }

  const DEFAULTS = {
    character: 'mochi', name: '', palette: '', colors: null, accessory: 'auto', size: 110, speed: 100,
    playful: 60, lazy: 40, grumpy: 30, chatty: 55,
    bubbles: true, bubbleSize: 15, nightSleep: false, sleepFrom: '23:00', sleepTo: '07:00',
    reactMusic: true, reactHeat: true, heatC: 85, followCursor: true, throwable: true, specials: true, effects: true,
  };

  // Lines that pet-characters.js does not carry.
  const EXTRA = {
    hungry: ['I’m hungry…', 'Snack time?', '*tummy rumbles*', 'Got a treat?'],
    pet: ['Hehe', 'That’s nice…', 'More!', '♥'],
    ignore: ['…', 'Hmph.', '*looks away*'],
    special: ['Watch this!', 'Ta-da!', 'Hah!', '✨'],
    look: ['Ooh, what’s that?', 'Hm?', 'Whatcha doing?'],
    held: ['That was nice.', 'Warm.', 'Stay a bit longer next time.', '…mm.'],
    headpat: ['Hehe', 'Right there.', 'More.', '♥'],
    tickle: ['Hihi!', 'That tickles!', 'Stop, stop!', 'Hahaha!'],
    tickled: ['Okay, okay, enough!', 'I can’t breathe!', 'Truce!'],
    brace: ['Gently this time?', 'No flying today, okay?', 'Not the ceiling again…'],
    landed: ['Stuck the landing.', 'Ta-da!', 'Again!'],
    setdown: ['Thanks for the lift.', 'Nice view from up there.', 'Soft landing.'],
    waiting: ['Around this time you usually stop by.', 'Anyone coming?', '…'],
    wantTreat: ['Did you bring a snack?', 'Snack? You usually bring one.'],
    wantBall: ['Ball?', 'Did you bring the ball?'],
    wantPat: ['Pat?', '*leans in*'],
    wantLift: ['Lift me up?', 'Up?'],
    busy: ['Busy in there.', 'The fans are working hard.'],
    song: ['Ooh, this one.', 'New song!', '♪'],
  };
  // Lines that belong to one character.
  const OWN_EXTRA = {
    bog: { held: ['Okay. Break accepted.', 'Five minutes off. Approved.'], tickle: ['Hey, I’m holding a camera!', 'Haha, stop!'], brace: ['Careful, the lens!', 'Gently. The camera is not insured.'], landed: ['Nailed it. Did anyone film that?'], busy: ['Is that my build?', 'Somebody is compiling.'], waiting: ['Around this time you usually stop by.', 'I’ll get one more commit in.'] },
    mia: { held: ['Aww. Stay.', 'You have warm hands.'], headpat: ['Careful with the hair~', 'Hihi ♥'], tickle: ['Hihi, stop~', 'Not the ribs!'], brace: ['Gently, please!', 'My hair just got done…'], landed: ['And she sticks the landing!', 'Ten from the judges.'], waiting: ['Around this time you usually stop by.', 'I’ll practise my turns.'] },
  };

  // Faces for the newer actions (the older ones are set in start()).
  const NEW_FACES = {
    trip: { mouth: 'o', eyes: 'wide', brow: 'up' },
    sneeze: { mouth: 'open', eyes: 'half', brow: 'up' },
    hiccup: { mouth: 'o', eyes: 'wide' },
    sing: { mouth: 'open', eyes: 'happy' },
    meditate: { mouth: 'smile', eyes: 'closed' },
    flip: { mouth: 'grin', eyes: 'happy' },
    scratch: { mouth: 'flat', eyes: 'half' },
    tantrum: { mouth: 'open', eyes: 'closed', brow: 'angry', blush: 'red' },
    pose: { mouth: 'grin', eyes: 'happy', blush: 'love' },
    hiding: { mouth: 'smile' },
    peek: { mouth: 'o', eyes: 'wide' },
    slide: { mouth: 'grin', eyes: 'happy' },
    roll: { mouth: 'o', eyes: 'closed' },
    fly: { mouth: 'grin' },
    chomp: { mouth: 'open', brow: 'angry' },
    spell: { mouth: 'grin', eyes: 'happy' },
    nuzzle: { mouth: 'smile', eyes: 'closed', blush: 'love' },
    headpat: { mouth: 'smile', eyes: 'happy', blush: 'love' },
    tickle: { mouth: 'grin', eyes: 'happy' },
    tumble: { mouth: 'open', eyes: 'wide', brow: 'up' },
    pilot: { mouth: 'flat', eyes: 'open' },
    cheer: { mouth: 'grin', eyes: 'happy' },
    facepalm: { mouth: 'flat', eyes: 'closed', brow: 'sad' },
    backstretch: { mouth: 'open', eyes: 'closed' },
    pirouette: { mouth: 'smile', eyes: 'closed' },
    arabesque: { mouth: 'smile', eyes: 'half' },
    jete: { mouth: 'grin', eyes: 'happy' },
    mirror: { mouth: 'grin', eyes: 'open' },
    highfive: { mouth: 'grin', eyes: 'happy' },
    hug: { mouth: 'smile', eyes: 'closed', blush: 'love' },
    lean: { mouth: 'smile', eyes: 'closed', blush: 'love' },
    stargaze: { mouth: 'smile', eyes: 'wide' },
    nod: { mouth: 'smile', eyes: 'happy' },
    fan: { mouth: 'o', brow: 'sad' },
    huff: { mouth: 'frown', eyes: 'closed', brow: 'angry' },
    count: { mouth: 'grin', eyes: 'closed' },
    give: { mouth: 'grin', eyes: 'happy', blush: 'love' },
    dip: { mouth: 'grin', eyes: 'happy', blush: 'love' },
    hold: { mouth: 'smile', eyes: 'happy' },
    slowdance: { mouth: 'smile', eyes: 'half', blush: 'love' },
    slowdance2: { mouth: 'smile', eyes: 'half', blush: 'love' },
  };
  // Poses a director (or the Pet page) may ask for by name with the "act" command.
  const POSES = new Set(['highfive', 'hug', 'lean', 'stargaze', 'nod', 'fan', 'huff', 'count', 'give', 'dip', 'hold', 'slowdance', 'slowdance2', 'cheer', 'facepalm',
    'sit', 'look', 'happy', 'love', 'angry', 'surprised', 'dizzy', 'dance', 'sing', 'pose', 'crouch', 'sweat', 'bored', 'wave', 'stretch', 'yawn', 'hiding', 'peek', 'twirl', 'idle', 'bow', 'wink']);
  // Standing about: nothing here moves by itself, so when nobody is around the
  // small idle loops (breathing, tail, hair) may rest between breaths.
  const QUIET = new Set(['idle', 'sit', 'sleep', 'loaf', 'bored', 'look', 'hiding', 'stargaze', 'lean', 'huff']);
  // Acts that throw off little effects while they last: the timer ticks faster.
  const LIVELY = new Set(['dance', 'sing', 'eat', 'sweat', 'angry', 'tantrum', 'spell', 'dizzy', 'nuzzle', 'tickle', 'nod', 'fan', 'slowdance', 'slowdance2']);
  const HOLD_MS = 600;

  function create(opts) {
    const stage = opts.stage;
    const contained = !!opts.contained;
    stage.classList.add('pet-stage');
    if (contained) stage.classList.add('contained');
    const fx = el('div', 'pet-fx');
    const shade = el('div', 'pet-ground');   // the shadow left on the floor while it is in the air
    const wrap = el('div', 'pet-wrap');
    const flip = el('div', 'pet-flip');
    const bubble = el('div', 'pet-bubble');
    wrap.append(flip);
    stage.append(fx, shade, wrap, bubble);

    let cfg = { ...DEFAULTS, ...(opts.config || {}) };
    let directed = false;   // a combo scene is moving this pet
    let outfit = (opts.config && opts.config.outfit) || '';   // characters with a wardrobe
    if (P.registerAll) P.registerAll(cfg.customPets);
    let svg = null;
    let W = 0, H = 0, ground = 0;
    let destroyed = false;
    let last = 0, lazyGen = 0, paused = false, framing = false;
    // The clock that steps this pet: the stage's own, or one shared by a duo.
    const ownClock = !opts.clock;
    const clock = opts.clock || createClock(opts.stage, null, opts.rates);
    let calm = !!opts.calm;      // reduced motion: poses and lines, no decoration
    let partner = null;          // () => where() of the other pet in a duo
    let gaze = null;             // { x, until }: a glance at something for a moment
    let breathAt = 0, breathUntil = 0, resting = false, breathing = false;
    let lastWait = 0, greetedAt = 0;

    // Body
    const b = { x: 0, y: 0, vx: 0, vy: 0, facing: 1, airborne: false, hidden: false, size: 110 };
    // Mind: 0..100
    const mood = { energy: 80, fullness: 70, fun: 65, temper: 0 };
    const stats = { pets: 0, pokes: 0, treats: 0, throws: 0, naps: 0, balls: 0, specials: 0, found: 0, tricks: 0, born: Date.now() };
    if (opts.state) { Object.assign(mood, opts.state.mood || {}); Object.assign(stats, opts.state.stats || {}); }
    // What it remembers of you (pet-memory.js). A duo shares one memory.
    const mem = opts.memory || P.createMemory(stats.mem);
    delete stats.mem;
    // What it is doing
    let act = { name: 'idle', until: 0, target: null, then: null, data: {} };
    let face = { mouth: 'smile', eyes: 'open', brow: '', blush: '' };
    let faceUntil = 0;
    let nextBlink = now() + rand(1500, 4000);
    let lastTouch = now();
    let lastSeen = now();       // you were at the panel: a touch anywhere, the cursor over it
    let lastChat = 0;
    let pokes = [];
    let petDist = 0, petAt = 0;
    let cursor = null;          // {x, y, t} in stage px, or null when unknown
    let lastCursorSeen = 0;
    let drag = null;
    let ball = null, treat = null;
    let bubbleUntil = 0, bubbleWH = [80, 30], bubbleAt = '';   // its size is measured when the words are set
    let shapeKey = '';
    let statusAt = 0;
    let signals = { playing: false, hot: false };
    let specialCooldown = now() + 20000;
    let musicDanceAt = 0;
    let disguise = null;        // Taro's leaf: drawn as another pet for a while
    let lastAte = 0;
    let timers = [];
    const later = (ms, fn) => { const id = setTimeout(() => { timers = timers.filter((x) => x !== id); if (!destroyed) { fn(); kick(); } }, ms); timers.push(id); };

    function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }

    // ---------------------------------------------------------------- looks
    function realId() { return P.CHARACTERS[cfg.character] ? cfg.character : 'mochi'; }
    // What it looks like right now (Taro in disguise looks like someone else).
    function charId() { return disguise && P.CHARACTERS[disguise] ? disguise : realId(); }
    function trait(k) { return !!P.CHARACTERS[realId()][k]; }
    function rebuild() {
      const id = charId();
      const ch = P.CHARACTERS[id];
      const accessory = cfg.accessory === 'auto' ? (ch.accessory || 'none') : cfg.accessory;
      const ward = (P.WARDROBES && P.WARDROBES[id]) || [];
      if (ch.wardrobe && !ward.includes(outfit)) outfit = ward.includes(cfg.outfit) ? cfg.outfit : ward[0];
      flip.innerHTML = P.svgFor(id, accessory, outfit);
      svg = flip.firstElementChild;
      svg.classList.add(`g-${ch.gait || 'trot'}`); if (ch.hair) svg.classList.add(`hair-${ch.hair}`); if (ch.human) svg.classList.add('human');
      const pal = P.paletteFor(id, disguise ? {} : cfg);
      for (const k of ['c1', 'c2', 'c3']) svg.style.setProperty(`--${k}`, pal[k]);
      svg.style.setProperty('--iris', ch.iris || '');
      b.size = clamp(Number(cfg.size) || 110, 50, 260);
      wrap.style.width = wrap.style.height = `${b.size}px`;
      stage.style.setProperty('--pet-font', `${clamp(Number(cfg.bubbleSize) || 15, 11, 26)}px`);
      stage.style.setProperty('--pet-fx', `${Math.round(b.size * 0.17)}px`);
      stage.style.setProperty('--pet-rise', `${Math.round(b.size * 0.7)}px`);
      stage.style.setProperty('--pet-treat', `${Math.round(b.size * 0.26)}px`);
      shade.style.width = `${Math.round(b.size * 0.54)}px`; shade.style.height = `${Math.round(b.size * 0.075)}px`;
      lookKey = '';
      if (resting) svg.classList.add('rest');
      if (breathing) svg.classList.add('breath');
      if (inAir) svg.classList.add('air');
      applyFace();
      setAction(act.name, true);
    }
    function applyFace() {
      if (!svg) return;
      svg.dataset.mouth = face.mouth;
      svg.dataset.eyes = face.eyes;
      if (face.brow) svg.dataset.brow = face.brow; else delete svg.dataset.brow;
      if (face.blush) svg.dataset.blush = face.blush; else delete svg.dataset.blush;
    }
    function setFace(f, ms) {
      face = { mouth: 'smile', eyes: 'open', brow: '', blush: '', ...f };
      faceUntil = ms ? now() + ms : 0;
      applyFace();
    }
    // The resting face follows the mood.
    function moodFace() {
      if (mood.temper > 55) return { mouth: 'flat', brow: 'angry' };
      if (mood.energy < 22) return { mouth: 'flat', eyes: 'half' };
      if (mood.fun < 25 || mood.fullness < 20) return { mouth: 'frown', brow: 'sad' };
      if (mood.fun > 75) return { mouth: 'grin' };
      return { mouth: 'smile' };
    }
    function setAction(name, force) {
      if (!svg) return;
      if (!force && svg.dataset.act === name) return;
      for (const c of [...svg.classList]) if (c.startsWith('a-')) svg.classList.remove(c);
      const cls = { idle: '', walkTo: 'a-walk', runTo: 'a-run', chase: 'a-play', fetch: 'a-run', sulk: 'a-sulk' }[name];
      const real = cls !== undefined ? cls : `a-${name}`;
      if (real) svg.classList.add(real);
      svg.dataset.act = name;
    }

    // --------------------------------------------------------------- speech
    function lines(kind) {
      const id = realId();
      const own = (P.CHAR_LINES[id] || {})[kind] || (OWN_EXTRA[id] || {})[kind];
      const base = P.LINES[kind] || EXTRA[kind] || [];
      const pool = own && Math.random() < 0.6 ? own : base;
      return pool.length ? pool : base;
    }
    function say(kind, opts2 = {}) {
      if (!cfg.bubbles || b.hidden) return;
      const t = now();
      // Chatty pets talk more; quiet ones only when it matters.
      if (!opts2.force && t - lastChat < 4000 + (100 - cfg.chatty) * 120) return;
      const pool = lines(kind);
      if (!pool.length) return;
      lastChat = t;
      const voice = P.CHARACTERS[realId()].voice || '';
      // Not the line it said last, if there is another.
      let text = pick(pool);
      if (pool.length > 1 && text === lastLine) text = pool[(pool.indexOf(text) + 1) % pool.length];
      speak(text.replace('{voice}', voice).replace('{name}', cfg.name || P.CHARACTERS[realId()].name), opts2.ms || 2400, kind === 'angry');
    }
    // Show these words in the bubble (always, whatever the chattiness).
    let lastLine = '';
    function speak(text, ms = 2400, angry = false) {
      if (!cfg.bubbles) return;
      lastLine = text;
      bubble.textContent = String(text).slice(0, 80);
      bubble.classList.toggle('angry', !!angry);
      bubble.classList.remove('show'); bubbleWH = [bubble.offsetWidth || 80, bubble.offsetHeight || 30]; bubble.classList.add('show');
      bubbleUntil = now() + ms;
      positionBubble();
      tell('say', '');
    }
    function chance(pct) { return Math.random() * 100 < pct; }

    // -------------------------------------------------------------- effects
    function puff(kind, n = 1, opts2 = {}) {
      if ((!cfg.effects && !opts2.always) || calm || paused) return;
      const top = petTop();
      for (let i = 0; i < n; i++) {
        const emo = kind.startsWith('e:') ? kind.slice(2) : '';
        const p = el('div', `pfx pfx-${emo ? 'emoji' : kind}`);
        p.textContent = { z: 'z', heart: '♥', bigheart: '♥', note: pick(['♪', '♫']), spark: '✦', bang: '!', q: '?', star: '★', hic: 'hic!', emoji: '', tooth: '🦷', brush: '🪥', coffee: '☕', duck: '🦆', phone: '📱', bug: '🐞', check: '✅', cam: '📸' }[kind] || emo;
        const ox = opts2.x != null ? opts2.x : b.x + rand(-b.size * 0.25, b.size * 0.25) + (kind === 'z' ? b.size * 0.22 * b.facing : 0);
        const oy = opts2.y != null ? opts2.y : top + b.size * (kind === 'sweat' ? 0.3 : kind === 'crumb' ? 0.55 : 0.12) + rand(-6, 6);
        p.style.left = `${ox}px`; p.style.top = `${oy}px`;
        p.style.setProperty('--dx', `${opts2.dx != null ? opts2.dx : rand(-18, 18)}px`);
        if (opts2.orbit) p.style.setProperty('--orbit', `${opts2.orbit}px`);
        p.style.animationDelay = `${i * (opts2.gap || 120)}ms`;
        fx.append(p);
        setTimeout(() => p.remove(), 2800 + i * (opts2.gap || 120));
      }
    }

    // --------------------------------------------------------------- choice
    function inNight() {
      if (!cfg.nightSleep) return false;
      const m = (s) => { const [h, mi] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (mi || 0); };
      const d = new Date(); const t = d.getHours() * 60 + d.getMinutes();
      // Night creatures stay up at night and take an afternoon nap instead.
      const a = trait('nocturnal') ? 13 * 60 : m(cfg.sleepFrom), z = trait('nocturnal') ? 16 * 60 : m(cfg.sleepTo);
      return a <= z ? t >= a && t < z : t >= a || t < z;
    }
    function walkTarget() {
      const margin = b.size * 0.6;
      let x = rand(margin, W - margin);
      if (Math.abs(x - b.x) < b.size) x = clamp(b.x + (Math.random() < 0.5 ? -1 : 1) * rand(b.size, b.size * 3), margin, W - margin);
      // In a duo: the closer the two are, the more often a stroll ends near
      // the other one; after a tiff it ends well away.
      const o = partner && partner();
      if (o && !o.hidden) {
        const pull = opts.bond ? opts.bond() : null;   // { bond, tiff }
        if (pull && pull.tiff) { if (Math.abs(x - o.x) < b.size * 3) x = clamp(o.x + (b.x < o.x ? -1 : 1) * rand(b.size * 3, b.size * 6), margin, W - margin); }
        else if (pull && chance(pull.bond * 0.45)) x = clamp(o.x + (b.x < o.x ? -1 : 1) * rand(b.size * 1.3, b.size * 2.6), margin, W - margin);
      }
      return x;
    }
    // Nobody at the panel for a while.
    function awayFor() { return now() - Math.max(lastTouch, lastSeen); }
    // A new look: a spin in a puff of sparkles, then the new outfit.
    // What this pet is doing, for whoever listens (a duo partner reacts).
    function tell(kind, what) { if (opts.onAct) { try { opts.onAct(kind, what, outfit); } catch (e) { /* a listener must never break the pet */ } } }

    let dressedAt = -1e9, dressing = 0;
    function changeOutfit(to) {
      const ward = (P.WARDROBES && P.WARDROBES[charId()]) || [];
      if (!ward.length) return start('happy', 600);
      dressedAt = now();
      const mine = ++dressing;   // a newer change of clothes wins over one still behind the screen
      const next = ward.includes(to) ? to : pick(ward.filter((o) => o !== outfit));
      const announce = () => {
        const o = P.OUTFIT_BY_ID[next];
        speak(pick([`${o.label}!`, `New look: ${o.label.toLowerCase()} ✨`, `How about ${o.label.toLowerCase()}?`]));
      };
      if (!to && chance(45)) {
        // Behind a folding screen: it appears, she disappears behind it, the
        // screen wobbles, clothes fly over the top, and out she comes.
        const scr = el('div', 'pfx-dressing');
        scr.style.left = `${b.x - b.size * 0.55}px`; scr.style.width = `${b.size * 1.1}px`; scr.style.height = `${b.size * 0.9}px`;
        scr.style.bottom = `${H - ground}px`;
        stage.append(scr);
        later(500, () => { wrap.style.visibility = 'hidden'; scr.classList.add('busy'); });
        for (let i = 0; i < 3; i++) later(800 + i * 380, () => puff('spark', 1, { x: b.x + rand(-b.size * 0.3, b.size * 0.3), y: ground - b.size * 0.95, always: true }));
        later(2300, () => { wrap.style.visibility = ''; scr.classList.remove('busy'); scr.classList.add('gone'); if (mine !== dressing) return; outfit = next; rebuild(); tell('outfit', next); announce(); status(); });
        later(2900, () => scr.remove());
        return start('idle', 2600, () => start('pose', 1300));
      }
      puff('spark', 6, { orbit: b.size * 0.5, gap: 50, always: true });
      puff('smoke', 4, { gap: 40, always: true });
      later(420, () => { if (mine !== dressing) return; outfit = next; rebuild(); announce(); status(); tell('outfit', next); });
      return start('twirl', 1300, () => start('pose', 1300));
    }

    function choose() {
      const t = now();
      if (directed) return start('idle', 1500);
      // A change of clothes now and then, never straight after the last one.
      if (P.CHARACTERS[charId()].wardrobe && !cfg.outfit && now() - dressedAt > 240000 && chance((P.WARDROBE_RATE || {})[charId()] || 4)) return changeOutfit();
      // Needs first.
      if (inNight() && mood.energy < 85 && chance(70)) return start('yawn', 1600, () => start('sleep', rand(60000, 240000)));
      if (mood.energy < 18) return start('yawn', 1600, () => start('sleep', rand(40000, 120000)));
      if (mood.temper > 82 && chance(45)) { say('tantrum', { force: true }); puff('steam', 4, { gap: 120 }); return start('tantrum', 2800, () => start('sulk', 0, null, { target: walkTarget() })); }
      if (mood.temper > 60) return chance(50) ? start('sulk', 0, null, { target: walkTarget() }) : start('angry', 2200);
      if (signals.hot && cfg.reactHeat && chance(45)) { say('hot'); return start('sweat', 5000); }
      if (signals.playing && cfg.reactMusic && t > musicDanceAt && chance(35 + cfg.playful * 0.3)) { musicDanceAt = t + 25000; say('dance'); return start('dance', rand(5000, 12000)); }
      if (mood.fullness < 22 && chance(40)) { say('hungry', { force: true }); return start('sit', 3500, null, { mood: { mouth: 'frown', brow: 'sad' } }); }
      const hour = new Date().getHours();
      if (hour === 12 && mood.fullness < 70 && chance(12)) { say('lunch', { force: true }); return start('look', 2200); }
      if (t - lastAte < 60000 && chance(10)) { lastAte = 0; return start('hiccup', 3600); }
      // Bored for too long: it gives up and sleeps for two or three minutes
      // (playing with it wakes it, like any sleep).
      if (t - lastTouch > 150000 && mood.fun < 25 && chance(40)) { say('bored', { force: true }); return start('bored', 3500, () => start('yawn', 1600, () => start('sleep', rand(120000, 180000)))); }
      if (t - lastTouch > 90000 && mood.fun < 40 && chance(50)) { say('bored'); return start('bored', rand(6000, 12000)); }
      if (ball && chance(70)) return start('chase', 0);
      if (cfg.followCursor && cursor && t - cursor.t < 3000 && chance(30 + cfg.playful * 0.3)) return start('walkTo', 0, null, { target: clamp(cursor.x, b.size * 0.6, W - b.size * 0.6), follow: true });
      // What it remembers of your hours: nobody here for ten minutes and this
      // is an hour you are rarely around, so it takes things slowly and naps;
      // an hour you usually come by, and it keeps an eye out for you.
      const away = awayFor() > 600000;
      const usual = mem.expected(hour);
      const slow = away ? (usual !== null && usual < 0.15 ? 2.6 : 1.7) : 1;
      if (away && usual !== null && usual >= 0.5 && t - lastWait > 1800000 && chance(8)) { lastWait = t; say('waiting', { force: true }); return start('look', 2600); }
      // Otherwise, by personality.
      const w = [
        ['idle', (18 + cfg.lazy * 0.25) * slow],
        ['walk', 26 + cfg.playful * 0.15 - cfg.lazy * 0.1],
        ['run', 2 + cfg.playful * 0.12],
        ['sit', (8 + cfg.lazy * 0.25) * slow],
        ['nap', mood.energy < 50 ? 4 + cfg.lazy * 0.15 : slow > 2 && mood.energy < 90 ? 6 : 0],
        ['look', 8],
        ['stretch', 4],
        ['dance', cfg.playful * 0.08],
        ['wave', cursor && t - cursor.t < 5000 ? 6 : 1],
        ['special', cfg.specials && t > specialCooldown ? 2 + cfg.playful * 0.05 : 0],
        ['chat', cfg.chatty * 0.06],
        ['zoomies', mood.energy > 50 ? Math.max(0, cfg.playful - 60) * 0.05 + (trait('hyper') ? 3 : 0) : 0],
        ['trip', 1.2],
        ['sneeze', 0.8],
        ['peek', 1.4],
        ['sing', cfg.chatty * 0.025 + (realId() === 'boba' ? 4 : 0)],
        ['meditate', mood.energy > 35 ? (100 - cfg.playful) * 0.02 + (100 - cfg.grumpy) * 0.01 : 0],
        ['flip', mood.fun > 70 ? 1 + cfg.playful * 0.02 : 0],
        ['scratch', 2],
        ['pose', trait('vain') ? 6 : 0.6],
        ['signature', (P.CHARACTERS[realId()].moves || []).length ? 4 + cfg.playful * 0.05 + (trait('vain') ? 3 : 0) : 0],
      ];
      // Not the thing it did a moment ago: recent picks weigh less (walking
      // and standing about are not "moves" and may repeat).
      const PLAIN = new Set(['idle', 'walk', 'sit', 'look']);
      const choice = P.pickWeighted(w.map(([k, v]) => [k, PLAIN.has(k) ? Math.max(0, v) : mem.damp(`act:${k}`, Math.max(0, v))])) || 'idle';
      if (!PLAIN.has(choice)) mem.played(`act:${choice}`);
      switch (choice) {
        case 'walk': return start('walkTo', 0, null, { target: walkTarget() });
        case 'run': return start('runTo', 0, null, { target: walkTarget() });
        case 'sit': return start('sit', rand(3000, 8000) * slow);
        case 'nap': return start('yawn', 1600, () => start('sleep', rand(15000, 45000) * slow));
        case 'look': if (chance(30)) say('look'); return start('look', rand(1800, 3500));
        case 'stretch': return start('stretch', 1400);
        case 'dance': say('dance'); return start('dance', rand(3500, 7000));
        case 'wave': say('hello'); return start('wave', 1800);
        case 'special': return special();
        case 'signature': return signature();
        case 'chat': say(chance(50) ? 'idle' : mood.fun > 60 ? 'love' : 'idle'); return start('idle', rand(2000, 4000));
        case 'zoomies': say('zoomies'); return zoomies(4 + Math.round(Math.random() * 2));
        case 'trip': return start('walkTo', 0, null, { target: walkTarget(), trip: true, from: b.x });
        case 'sneeze': return sneeze();
        case 'peek': return peek();
        case 'sing': say('sing'); return start('sing', rand(4000, 7000));
        case 'meditate': say('meditate'); return start('meditate', rand(5000, 9000));
        case 'flip': return backflip();
        case 'scratch': if (chance(40)) say('scratch'); return start('scratch', 1800);
        case 'pose': say('pose'); puff('spark', 4, { gap: 100 }); return start('pose', 2200);
        default: return start('idle', rand(2000, 5000) * slow);
      }
    }
    function start(name, ms, then, data) {
      act = { name, until: ms ? now() + ms : 0, then: then || null, data: data || {}, began: now() };
      tell('act', name);
      if (name === 'sleep') { stats.naps++; setFace({ eyes: 'closed', mouth: 'flat' }); }
      else if (name === 'angry') setFace({ mouth: 'angry', brow: 'angry', blush: 'red' }, ms);
      else if (name === 'sulk') setFace({ mouth: 'frown', brow: 'angry', eyes: 'half' });
      else if (name === 'dance') setFace({ mouth: 'grin', eyes: 'happy' }, ms);
      else if (name === 'yawn') setFace({ mouth: 'open', eyes: 'half' }, ms);
      else if (name === 'bored') setFace({ mouth: 'flat', eyes: 'half', brow: 'sad' });
      else if (name === 'sweat') setFace({ mouth: 'open', brow: 'sad' }, ms);
      else if (name === 'eat') setFace({ mouth: 'munch', eyes: 'happy' }, ms);
      else if (name === 'love') setFace({ mouth: 'grin', eyes: 'love', blush: 'love' }, ms);
      else if (name === 'happy') setFace({ mouth: 'grin', eyes: 'happy' }, ms);
      else if (name === 'surprised') setFace({ mouth: 'o', eyes: 'wide', brow: 'up' }, ms);
      else if (name === 'dizzy') setFace({ mouth: 'frown', eyes: 'dizzy' }, ms);
      else if (name === 'dangle') setFace({ mouth: 'open', eyes: 'wide', brow: 'up' });
      else if (name === 'wave') setFace({ mouth: 'grin' }, ms);
      else if (NEW_FACES[name]) setFace(NEW_FACES[name], ms);
      else if (data && data.mood) setFace(data.mood, ms);
      else if (!faceUntil) setFace(moodFace());
      setAction(name);
    }
    function finish() {
      const then = act.then;
      act = { name: 'idle', until: 0, data: {} };
      if (then) then(); else choose();
    }

    // --------------------------------------------------------------- moves
    function special() {
      specialCooldown = now() + 45000;
      stats.specials++;
      const id = realId();
      const kind = P.CHARACTERS[id].special;
      tell('special', kind);
      if (chance(60)) say('special', { force: true });
      // Scripted specials (the people): a list of acts and timed effects and lines.
      const sc = P.SCRIPTED && P.SCRIPTED[kind];
      if (sc) {
        for (const st of sc.fx || []) later(st[0], () => puff(st[1], st[2] || 1, { x: b.x + b.facing * b.size * (st[3] || 0), y: petTop() + b.size * (st[4] != null ? st[4] : 0.3), gap: st[5] || 90, dx: st[6] ? b.facing * b.size * st[6] : undefined, always: true }));
        for (const [t, text] of sc.lines || []) later(t, () => speak(Array.isArray(text) ? pick(text) : text, 1700));
        if (sc.face) setFace(sc.face, sc.acts.reduce((n, a) => n + a[1], 0));
        if (sc.jump) later(sc.jump[0], () => { jump(b.facing * b.size * sc.jump[1], -b.size * sc.jump[2]); start('fall', 0); });
        const chain = (i) => (i >= sc.acts.length ? start('happy', 800) : start(sc.acts[i][0], sc.acts[i][1], () => chain(i + 1)));
        return chain(0);
      }
      if (kind === 'pounce') {
        return start('sit', 500, () => { jump(b.facing * b.size * 3.2, -b.size * 4.6); puff('spark', 3); start('fall', 0); });
      }
      if (kind === 'superhop') {
        return start('stretch', 500, () => { jump(0, -b.size * 7.2); puff('star', 5, { orbit: b.size * 0.4, gap: 90 }); start('fall', 0); });
      }
      if (kind === 'foxfire') {
        start('happy', 2600);
        for (let i = 0; i < 3; i++) setTimeout(() => puff('fire', 1, { x: b.x + rand(-b.size * 0.7, b.size * 0.7), y: petTop() + rand(0, b.size * 0.5), dx: rand(-30, 30), always: true }), i * 280);
        return;
      }
      if (kind === 'slash') {
        start('slash', 1100);
        later(280, () => { puff('slash', 1, { x: b.x + b.facing * b.size * 0.45, y: petTop() + b.size * 0.3, always: true }); b.vx = b.facing * b.size * 4; });
        return;
      }
      if (kind === 'vanish') {
        puff('smoke', 6, { gap: 30, always: true });
        b.hidden = true; wrap.style.opacity = '0';
        start('idle', 900, () => {
          b.x = walkTarget(); b.facing = Math.random() < 0.5 ? -1 : 1;
          place(); puff('smoke', 5, { gap: 30, always: true });
          b.hidden = false; wrap.style.opacity = '';
          if (chance(50)) say('hello', { force: true });
          start('wave', 1400);
        });
        return;
      }
      if (kind === 'fire') {
        start('fire', 1600);
        for (let i = 0; i < 9; i++) setTimeout(() => puff('flame', 1, { x: b.x + b.facing * b.size * (0.42 + i * 0.06), y: petTop() + b.size * 0.5 + rand(-6, 6), dx: b.facing * rand(40, 90), always: true }), 200 + i * 70);
        return;
      }
      if (kind === 'spell') {
        start('spell', 2400);
        puff('star', 6, { orbit: b.size * 0.55, gap: 110, always: true });
        wrap.classList.remove('spellbound'); void wrap.offsetWidth; wrap.classList.add('spellbound');
        later(6500, () => wrap.classList.remove('spellbound'));
        for (let i = 0; i < 8; i++) later(200 + i * 160, () => puff('spark', 1, { x: b.x + rand(-b.size, b.size), y: petTop() + rand(-b.size * 0.4, b.size * 0.6), always: true }));
        return undefined;
      }
      if (kind === 'zoomies') return zoomies(6);
      if (kind === 'concert') {
        const spot = el('div', 'pfx-spot');
        spot.style.left = `${b.x - b.size * 0.9}px`; spot.style.width = `${b.size * 1.8}px`; spot.style.height = `${ground}px`;
        fx.append(spot); later(6400, () => spot.remove());
        puff('note', 10, { gap: 380, always: true });
        return start('sing', 6000, () => { say('love', { force: true }); start('wave', 1600); });
      }
      if (kind === 'disguise') {
        puff('smoke', 7, { gap: 30, always: true });
        disguise = pick(P.ORDER.filter((x) => x !== id));
        rebuild();
        start('wave', 1500);
        later(8000, () => {
          if (!disguise) return;
          puff('smoke', 7, { gap: 30, always: true });
          disguise = null; rebuild();
          say('special', { force: true });
          start('happy', 1400);
        });
        return undefined;
      }
      if (kind === 'rainbow') {
        const arc = el('div', 'pfx-rainbow');
        const w = b.size * 3.2;
        const dir = b.x + b.facing * w > W ? -1 : b.x + b.facing * w < 0 ? 1 : b.facing;
        b.facing = dir;
        arc.style.left = `${dir > 0 ? b.x : b.x - w}px`; arc.style.top = `${ground - w / 2 - b.size * 0.2}px`;
        arc.style.width = `${w}px`; arc.style.height = `${w / 2}px`;
        fx.append(arc); later(3200, () => arc.remove());
        puff('spark', 6, { gap: 90, always: true });
        jump(dir * w * 0.95, -b.size * 4.4);
        return start('fall', 0, () => { say('pose'); start('pose', 2200); });
      }
      if (kind === 'slide') return start('slide', 1900, () => start('stretch', 1100), { vx: b.facing * b.size * 5.5 });
      if (kind === 'roll') return start('roll', 2400, () => { say('dizzy'); start('dizzy', 1600); }, { vx: b.facing * b.size * 4.2 });
      if (kind === 'fly') return start('fly', 3400, () => start('happy', 900), { vx: b.facing * b.size * 2.4 });
      if (kind === 'chomp') {
        start('chomp', 1100);
        later(280, () => {
          const bite = el('div', 'pfx-bite');
          bite.innerHTML = '<i></i><i></i>';
          bite.style.left = `${b.x + b.facing * b.size * 0.75 - b.size * 0.25}px`; bite.style.top = `${petTop() + b.size * 0.3}px`;
          bite.style.width = bite.style.height = `${b.size * 0.5}px`;
          fx.append(bite); later(700, () => bite.remove());
          b.vx = b.facing * b.size * 3;
          if (ball && Math.abs(ball.x + ball.r - b.x) < b.size * 1.3) { const n = ball.el; ball = null; n.remove(); mood.fullness = clamp(mood.fullness + 10, 0, 100); say('treat', { force: true }); }
        });
        return undefined;
      }
      if (kind === 'tongue') {
        const bug = el('div', 'pet-bug');
        const bx = clamp(b.x + b.facing * b.size * 1.4, 20, W - 20), by = petTop() + b.size * 0.15;
        bug.style.left = `${bx}px`; bug.style.top = `${by}px`;
        fx.append(bug);
        b.facing = bx < b.x ? -1 : 1; place();
        start('look', 1300);
        later(1250, () => {
          const mx = b.x + b.facing * b.size * 0.08, my = petTop() + b.size * 0.53;
          const tongue = el('div', 'pfx-tongue');
          const dx = bx - mx, dy = by + 4 - my;
          tongue.style.left = `${mx}px`; tongue.style.top = `${my}px`;
          tongue.style.width = `${Math.hypot(dx, dy)}px`; tongue.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
          fx.append(tongue);
          later(170, () => bug.remove());
          later(420, () => tongue.remove());
          later(380, () => { mood.fullness = clamp(mood.fullness + 6, 0, 100); start('eat', 1500, () => { say('special', { force: true }); start('happy', 900); }); });
        });
        return undefined;
      }
      if (kind === 'photo') {
        say('special', { force: true });
        for (let i = 0; i < 4; i++) later(300 + i * 380, () => puff('flash', 1, { x: b.x + b.facing * b.size * 0.3, y: petTop() + b.size * 0.36, always: true }));
        return start('snap', 1900, () => start('happy', 900));
      }
      if (kind === 'hotfix') {
        // The whole dev routine, then a fireworks of sparks for a fix in prod.
        say('special', { force: true });
        signature('code');
        later(6600, () => { puff('star', 6, { orbit: b.size * 0.6, gap: 80, always: true }); puff('spark', 6, { gap: 90, always: true }); });
        return undefined;
      }
      if (kind === 'dancefloor') {
        say('special', { force: true });
        const spot = el('div', 'pfx-spot');
        spot.style.left = `${b.x - b.size * 0.9}px`; spot.style.width = `${b.size * 1.8}px`; spot.style.height = `${ground}px`;
        fx.append(spot); later(7000, () => spot.remove());
        puff('note', 10, { gap: 380, always: true });
        signature('groove');
        later(3400, () => signature('twirl'));
        later(5000, () => signature('groove'));
        return undefined;
      }
      if (kind === 'runway') {
        // A spotlight follows her down the runway, flashes on both sides,
        // then a pose, a hair flip and a kiss at the end.
        say('special', { force: true });
        const end = b.x < W / 2 ? W * 0.8 : W * 0.2;
        const spot = el('div', 'pfx-spot');
        spot.style.width = `${b.size * 1.8}px`; spot.style.height = `${ground}px`; fx.append(spot);
        for (let i = 0; i <= 90; i++) later(i * 60, () => { spot.style.left = `${b.x - b.size * 0.9}px`; });
        later(5600, () => spot.remove());
        for (let i = 0; i < 6; i++) later(350 + i * 420, () => puff('flash', 1, { x: b.x + (i % 2 ? 1 : -1) * b.size * 0.8, y: petTop() + b.size * 0.25, always: true }));
        return start('walkTo', 0, () => { signature('hairflip'); later(1300, () => { signature('kiss'); }); }, { target: end, catwalk: true });
      }
      if (kind === 'catwalk') {
        // Down the runway (as far as the panel allows), cameras flashing, then
        // the hair and the pose.
        const far = clamp(b.x + b.facing * b.size * 3.4, b.size * 0.6, W - b.size * 0.6);
        const tgt = Math.abs(far - b.x) < b.size * 1.5 ? clamp(b.x - b.facing * b.size * 3.4, b.size * 0.6, W - b.size * 0.6) : far;
        return start('walkTo', 0, () => { say('pose', { force: true }); start('hairflip', 1200, () => { puff('spark', 5, { gap: 90, always: true }); start('pose', 2200); }); }, { target: tgt, catwalk: true });
      }
      if (kind === 'kiss') {
        setFace({ mouth: 'o', eyes: 'happy', blush: 'love' }, 2000);
        later(650, () => {
          for (let i = 0; i < 9; i++) later(i * 90, () => puff('bigheart', 1, { x: b.x + b.facing * b.size * 0.4, y: petTop() + b.size * 0.4, dx: b.facing * rand(60, 240), always: true }));
        });
        return start('kiss', 1800, () => { setFace({ mouth: 'smile', blush: 'love' }, 1400); start('wink', 1400); });
      }
      if (kind === 'blossom') {
        for (let i = 0; i < 16; i++) later(i * 110, () => puff('petal', 1, { x: b.x + rand(-b.size * 1.6, b.size * 1.6), y: petTop() - b.size * rand(0.2, 0.8), dx: rand(-40, 40), always: true }));
        setFace({ mouth: 'grin', eyes: 'happy' }, 3200);
        return start('twirl', 1300, () => start('twirl', 1300, () => start('bow', 1500)));
      }
      if (kind === 'transform') {
        puff('star', 8, { orbit: b.size * 0.6, gap: 90, always: true });
        for (let i = 0; i < 10; i++) later(150 + i * 170, () => puff('spark', 1, { x: b.x + rand(-b.size, b.size), y: petTop() + rand(-b.size * 0.4, b.size * 0.7), always: true }));
        setFace({ mouth: 'grin', eyes: 'happy' }, 2600);
        return start('transform', 2400, () => { say('peace', { force: true }); setFace({ mouth: 'grin', eyes: 'happy' }, 1800); start('peace', 1800); });
      }
      return start('happy', 1500);
    }
    // Off the ground. g below 1 is a floatier jump (a dancer's leap, a high five).
    function jump(vx, vy, g) { b.vx = vx; b.vy = vy; b.g = g || 1; b.airborne = true; }
    // A jump described by where it goes, whatever the panel's height: dx pet
    // sizes sideways, h sizes high, `air` seconds off the ground.
    function leap(dx, h, air) {
      const g = (8 * h * b.size) / (air * air);
      jump((dx * b.size) / air, -(4 * h * b.size) / air, g / Math.max(1650, H * 5.2));
    }

    // A pet's own moves (P.CHARACTERS[id].moves), one picked at random now and
    // then, or by name from the Pet page.
    function signature(name) {
      const id = realId();
      const moves = P.CHARACTERS[id].moves || [];
      // Its own pick leans away from the moves it played last.
      const m = name || P.pickWeighted(moves.map((x) => [x, mem.damp(`move:${x}`, 1)]));
      tell('move', m);
      if (!m) return start('happy', 900);
      mem.played(`move:${m}`);
      const talk = (kind, p = 55) => { if (chance(p)) say(kind, { force: true }); };
      const at = (fx, fy) => ({ x: b.x + b.facing * b.size * fx, y: petTop() + b.size * fy });
      switch (m) {
        case 'code': {
          // The dev-guru routine: code, ship to prod, an error, rage, a fix, joy.
          const line = (t) => speak(t, 1900);
          setFace({ mouth: 'flat', eyes: 'half' }, 2600); line(pick(['git commit -m "fix"', 'Just one small change…', 'npm run ship']));
          later(1500, () => line(pick(['Tests? In prod. 😎', 'git push --force', 'Deploying on a Friday…'])));
          later(2900, () => { puff('bang', 1, { ...at(0.2, 0.1), always: true }); setFace({ mouth: 'open', brow: 'angry' }, 2200); speak(pick(['500?! WHO DID THIS', 'NullPointerException?!', 'It worked on my machine!']), 1900, true); puff('steam', 3, { gap: 140, always: true }); });
          later(5000, () => { setFace({ mouth: 'flat', brow: 'angry' }, 1400); line('*furious typing*'); });
          later(6400, () => { setFace({ mouth: 'grin', eyes: 'happy' }, 1800); line(pick(['Fixed it. I am a genius.', 'All green ✅', 'Ship it! 🚀'])); puff('spark', 5, { orbit: b.size * 0.5, gap: 70, always: true }); });
          return start('code', 6200, () => start('happy', 1600));
        }
        case 'groove':
          setFace({ mouth: 'grin', eyes: 'happy' }, 3200); talk('groove', 60);
          puff('note', 4, { gap: 420, always: true });
          return start('groove', 3200, () => start('pose', 1000));
        case 'wink':
          setFace({ mouth: 'smile', blush: 'love' }, 1400); talk('wink');
          later(350, () => puff('spark', 1, { ...at(0.12, 0.28), always: true }));
          return start('wink', 1400);
        case 'kiss':
          setFace({ mouth: 'o', eyes: 'happy', blush: 'love' }, 1600); talk('kiss', 70);
          later(700, () => puff('heart', 3, { ...at(0.4, 0.42), dx: b.facing * 80, gap: 150, always: true }));
          return start('kiss', 1600, () => start('love', 900));
        case 'hairflip':
          talk('hairflip'); later(260, () => puff('spark', 2, { gap: 90, always: true }));
          return start('hairflip', 1200, () => { setFace({ mouth: 'smile', eyes: 'half' }, 1400); start('pose', 1400); });
        case 'twirl':
          setFace({ mouth: 'grin', eyes: 'happy' }, 1500); puff('spark', 3, { orbit: b.size * 0.45, gap: 100, always: true });
          return start('twirl', 1300, () => start('happy', 700));
        case 'peace':
          setFace({ mouth: 'grin', eyes: 'happy' }, 1800); talk('peace'); puff('star', 2, { orbit: b.size * 0.35, always: true });
          return start('peace', 1800);
        case 'bow': talk('bow', 45); return start('bow', 1700);
        case 'flex': setFace({ mouth: 'grin', brow: 'angry' }, 1800); talk('flex'); return start('flex', 1800);
        case 'moonwalk': talk('moonwalk', 40); return start('moonwalk', 2400, () => start('pose', 1200), { vx: -b.facing * b.size * 1.1, face: b.facing });
        case 'shimmy': setFace({ mouth: 'grin', eyes: 'happy' }, 1700); talk('shimmy', 35); return start('shimmy', 1700);
        case 'salute': talk('salute', 45); return start('salute', 1500);
        case 'kick':
          setFace({ mouth: 'open', brow: 'angry' }, 900); talk('kick', 45);
          later(260, () => puff('bang', 1, { ...at(0.6, 0.72), always: true }));
          return start('kick', 900);
        case 'sniff': talk('sniff', 35); return start('sniff', 1900);
        case 'loaf': setFace({ eyes: 'half', mouth: 'smile' }); return start('loaf', rand(4000, 8000));
        case 'tailflick': setFace({ eyes: 'half', mouth: 'smile' }, 1600); return start('tailflick', 1600);
        case 'pose': say('pose'); puff('spark', 4, { gap: 100 }); return start('pose', 2200);
        case 'fly': return start('fly', 3400, () => start('happy', 900), { vx: b.facing * b.size * 2.4 });
        case 'shuriken':
          // Three stars, thrown one after another, spinning across the panel.
          setFace({ mouth: 'flat', brow: 'angry' }, 1500); talk('shuriken', 40);
          for (let i = 0; i < 3; i++) later(250 + i * 260, () => puff('shuriken', 1, { ...at(0.4, 0.4 + i * 0.05), dx: b.facing * Math.min(W * 0.4, b.size * 5), always: true }));
          return start('throw', 1500);
        case 'firebreath':
          setFace({ mouth: 'open', brow: 'angry' }, 1400);
          for (let i = 0; i < 7; i++) later(180 + i * 80, () => puff('flame', 1, { ...at(0.45 + i * 0.05, 0.48), dx: b.facing * rand(50, 100), always: true }));
          return start('fire', 1400);
        case 'leap':
          // A real frog jump: crouch, then a long arc forward.
          talk('leap', 35);
          return start('crouch', 450, () => { jump(b.facing * b.size * 4.2, -b.size * 5.2); puff('dash', 2, { gap: 60, always: true }); start('fall', 0); });
        case 'swordplay':
          setFace({ mouth: 'grin', brow: 'angry' }, 2400); talk('swordplay', 45);
          later(700, () => puff('slash', 1, { ...at(0.4, 0.3), always: true }));
          later(1500, () => puff('slash', 1, { ...at(0.45, 0.45), always: true }));
          return start('swordplay', 2400);
        case 'magic':
          setFace({ mouth: 'grin', eyes: 'happy' }, 2000); talk('magic', 45);
          puff('star', 5, { orbit: b.size * 0.5, gap: 110, always: true });
          for (let i = 0; i < 8; i++) later(200 + i * 140, () => puff(i % 2 ? 'spark' : 'heart', 1, { ...at(0.55 + rand(-0.2, 0.6), rand(-0.3, 0.4)), always: true }));
          return start('magic', 2000);
        case 'photo': {
          // The pro shot: down on one knee, a burst of three frames, a look at the screen.
          const say2 = (t, ms) => speak(t, ms);
          setFace({ mouth: 'flat', eyes: 'half' }, 1800); say2(pick(['Hold it… hold it…', 'Chin up a little…', 'Golden hour, go!']), 1400);
          for (let i = 0; i < 3; i++) later(900 + i * 260, () => puff('flash', 1, { ...at(0.3, 0.42), always: true }));
          later(2000, () => { setFace({ mouth: 'grin', eyes: 'happy' }, 1500); say2(pick(['📸 Perfect!', 'That\'s the one.', 'Cover shot!']), 1600); puff('cam', 1, { ...at(0.1, 0.1), always: true }); });
          return start('crouch', 800, () => start('snap', 1400, () => start('happy', 1200)));
        }
        case 'coffee':
          // Fuel: a cup, a slow sip, steam, then the eyes open properly.
          setFace({ mouth: 'flat', eyes: 'half' }, 1600); talk('coffee', 60);
          puff('coffee', 1, { ...at(0.35, 0.55), always: true });
          for (let i = 0; i < 3; i++) later(300 + i * 350, () => puff('smoke', 1, { ...at(0.35, 0.45), always: true }));
          later(1700, () => { setFace({ mouth: 'grin', eyes: 'happy' }, 1200); puff('spark', 2, { gap: 80, always: true }); });
          return start('sit', 2900);
        case 'debug': {
          // Rubber-duck debugging: explain the bug to a duck until the duck solves it.
          const say2 = (t, ms, angry) => speak(t, ms, angry);
          puff('duck', 1, { ...at(0.55, 0.75), always: true });
          setFace({ mouth: 'flat', brow: 'angry' }, 1500); say2(pick(['So, duck. This loop…', 'Why is it undefined?!', 'It works on my machine…']), 1500, true);
          later(800, () => puff('bug', 1, { ...at(0.2, 0.2), always: true }));
          later(1500, () => { puff('q', 1, { always: true }); });
          later(2300, () => { setFace({ mouth: 'open', eyes: 'wide' }, 900); puff('bang', 1, { always: true }); say2(pick(['OH. Off by one.', 'A missing await!', 'Thanks, duck.']), 1500); });
          later(3100, () => { setFace({ mouth: 'grin', eyes: 'happy' }, 1200); puff('check', 1, { ...at(0, 0.1), always: true }); });
          return start('idle', 2300, () => start('happy', 1300));
        }
        case 'dentist': {
          // Dr. Mia: a giant toothbrush, a sparkling tooth, a floss lecture, a gold star.
          const say2 = (t, ms) => speak(t, ms);
          setFace({ mouth: 'grin', eyes: 'happy' }, 3600);
          say2(pick(['Open wide! 🦷', 'Say "aaah"…', 'Time for your check-up!']), 1500);
          puff('tooth', 1, { ...at(0.5, 0.25), always: true });
          for (let i = 0; i < 4; i++) later(500 + i * 260, () => puff('brush', 1, { ...at(0.45 + (i % 2) * 0.12, 0.3), always: true }));
          later(1600, () => { puff('spark', 5, { ...at(0.5, 0.25), gap: 70, always: true }); say2(pick(['Sparkly clean ✨', 'Floss. Every. Day.', 'Twice a day, two minutes!']), 1600); });
          later(3000, () => { puff('star', 2, { orbit: b.size * 0.35, always: true }); say2(pick(['No cavities! ⭐', 'Perfect smile 😁', 'See you in six months!']), 1500); });
          return start('magic', 1500, () => start('peace', 1500, () => start('happy', 900)));
        }
        case 'selfie': {
          // Phone up at arm's length, a peace sign, a flash, a quick check.
          setFace({ mouth: 'grin', eyes: 'happy', blush: 'love' }, 2200); talk('selfie', 70);
          puff('phone', 1, { ...at(0.55, 0.15), always: true });
          later(700, () => puff('flash', 1, { ...at(0.55, 0.2), always: true }));
          later(1300, () => puff('heart', 2, { gap: 120, always: true }));
          return start('peace', 1800, () => start('pose', 1000));
        }
        case 'catwalk': {
          // Down the runway and back: a confident strut, a turn, a pose at the end.
          const far = clamp(b.x + b.facing * b.size * 2.2, b.size * 0.6, W - b.size * 0.6);
          const home = b.x;
          setFace({ mouth: 'smile', eyes: 'half' }, 3000); talk('catwalk', 50);
          return start('walkTo', 0, () => { puff('spark', 2, { gap: 80, always: true }); start('hairflip', 1100, () => start('walkTo', 0, () => start('pose', 1400), { target: home })); }, { target: far });
        }
        case 'drone': {
          // He flies his drone: a toss, a slow orbit overhead while he steers
          // and watches it, a photo from above, and it comes back to his hand.
          speak(pick(['Drone up.', 'Aerial shot, hold on.', 'Checking the wind…']), 1500);
          return start('crouch', 380, () => {
            const r = clamp(petTop() + b.size * 0.4, b.size * 0.5, b.size * 1.5) / 1.3;
            prop('pfx-drone', b.x, petTop() + b.size * 0.84, 3500, '', { '--r': `${r.toFixed(0)}px` });
            gazeUp(3200);
            later(1900, () => puff('flash', 1, { x: b.x, y: petTop() + b.size * 0.5 - r, always: true }));
            later(3300, () => { speak(pick(['Got it from above.', 'That’s the establishing shot.', 'Smooth landing.']), 1800); puff('cam', 1, { ...at(0.1, 0.1), always: true }); });
            start('pilot', 3400, () => start('happy', 900));
          });
        }
        case 'deploy': {
          // Types, salutes the rocket as it leaves the laptop. Most days it
          // flies. Some days it comes back down and he fixes it forward.
          const ok = !chance(30);
          setFace({ mouth: 'flat', eyes: 'half' }, 1500);
          speak(pick(['Deploying…', 'One click to prod.', 'Pipeline is green. Going.']), 1400);
          return start('code', 1500, () => {
            const r = clamp(petTop() + b.size * 0.4, b.size * 0.6, b.size * 2.2);
            prop(ok ? 'pfx-rocket' : 'pfx-rocket fail', b.x + b.facing * b.size * 0.42, petTop() + b.size * 0.86, 2300, '🚀', { '--r': `${r.toFixed(0)}px` });
            puff('smoke', 3, { ...at(0.42, 0.8), gap: 70, always: true });
            gazeUp(1500);
            if (ok) {
              later(1300, () => { speak(pick(['Shipped.', 'It’s live!', 'Zero errors. Suspicious.']), 1800); puff('star', 5, { orbit: b.size * 0.5, gap: 80, always: true }); });
              return start('salute', 1300, () => start('cheer', 1300, () => start('happy', 700)));
            }
            later(1500, () => { puff('bang', 1, { ...at(0, 0.1), always: true }); puff('smoke', 4, { ...at(0, 0.5), gap: 60, always: true }); speak(pick(['…Rollback.', 'Who approved this? Oh. Me.', 'It worked in staging.']), 1900, true); });
            return start('salute', 1500, () => start('facepalm', 1700, () => start('code', 1100, () => { speak(pick(['Fixed forward.', 'Second try. Green.']), 1500); start('happy', 900); })));
          });
        }
        case 'standup':
          // Too long at the keyboard: hands on hips, a long lean back, a crack.
          speak(pick(['Too long in that chair.', 'My back…', 'Stand-up. The literal kind.']), 1600);
          later(950, () => puff('bang', 1, { ...at(-0.1, 0.5), always: true }));
          later(1700, () => speak(pick(['*crack* …better.', 'Okay. Human again.']), 1600));
          return start('backstretch', 1900, () => start('stretch', 1300, () => start('happy', 700)));
        case 'pirouette':
          // Ballet: a plié, up on her toes, three turns with her arms
          // overhead, an arabesque she holds, a small bow.
          speak(pick(['And… turn.', 'Spot the wall, spot the wall…', 'Five, six, seven, eight.']), 1300);
          return start('crouch', 380, () => {
            puff('spark', 5, { orbit: b.size * 0.5, gap: 110, always: true });
            start('pirouette', 1800, () => start('arabesque', 1500, () => { speak(pick(['Triple. Clean.', 'Still got it.', 'Did you see that?']), 1600); start('bow', 1300); }));
          });
        case 'jete': {
          // A grand jeté: two quick steps, a dip, a long split leap that
          // hangs in the air, and a landing she holds.
          speak(pick(['Clear the floor!', 'Watch the leap~']), 1200);
          const room = (dir) => (dir > 0 ? W - b.size * 0.6 - b.x : b.x - b.size * 0.6);
          const dir = room(b.facing) >= b.size * 3.8 || room(b.facing) >= room(-b.facing) ? b.facing : -b.facing;
          const far = clamp((room(dir) - b.size * 1.2) / b.size, 0.5, 2.3);   // a shorter leap near an edge
          return start('runTo', 0, () => start('crouch', 170, () => {
            b.facing = dir;
            leap(dir * far, 0.5, 0.62);
            puff('spark', 3, { gap: 80, always: true });
            start('jete', 0, () => { speak(pick(['Grand jeté!', 'And hold.', 'Ta-da~']), 1500); puff('star', 3, { orbit: b.size * 0.4, gap: 90, always: true }); start('arabesque', 1300, () => start('happy', 700)); }, { air: true });
          }), { target: clamp(b.x + dir * b.size * 1.1, b.size * 0.6, W - b.size * 0.6) });
        }
        case 'smilecheck':
          // The dentist checks her own smile in a hand mirror: a wide grin, a
          // sparkle on the teeth, a wink.
          speak(pick(['Smile check…', 'Mirror, mirror…', 'Let me see…']), 1300);
          later(260, () => { if (act.name !== 'mirror') return; const h = hand(); prop('pfx-mirror', h.x + b.facing * b.size * 0.02, h.y - b.size * 0.06, 2100); });
          later(1100, () => puff('spark', 2, { ...at(0.03, 0.5), gap: 120, always: true }));
          later(1500, () => speak(pick(['Sparkling.', 'No spinach. Good.', 'Flossing pays off.']), 1500));
          return start('mirror', 2400, () => { setFace({ mouth: 'smile', blush: 'love' }, 1200); start('wink', 1200); });
        case 'snap':
          // A photo: camera up, a flash at the lens.
          later(500, () => puff('flash', 1, { ...at(0.3, 0.36), always: true }));
          return start('snap', 1100);
        default: return start('happy', 900);
      }
    }

    // Back and forth across the screen, flat out.
    function zoomies(n) {
      if (n <= 0) { say('flip'); return start('sit', 1800, null, { mood: { mouth: 'open', eyes: 'happy' } }); }
      const tgt = b.x < W / 2 ? W - b.size * 0.6 : b.size * 0.6;
      return start('runTo', 0, () => zoomies(n - 1), { target: tgt, fast: 1.9, zoom: true });
    }
    function sneeze() {
      start('sneeze', 1500);
      later(1050, () => {
        if (act.name !== 'sneeze') return;
        say('sneeze', { force: true });
        puff('spark', 3, { x: b.x + b.facing * b.size * 0.45, y: petTop() + b.size * 0.45, always: true });
        jump(-b.facing * b.size * 1.4, -b.size * 2.4);
      });
    }
    // Walks off the edge of the screen, then looks back in.
    function peek() {
      const side = b.x < W / 2 ? -1 : 1;
      const target = side < 0 ? -b.size * 0.18 : W + b.size * 0.18;
      return start('walkTo', 0, () => {
        b.facing = -side; place();
        start('peek', 2600, () => { say('peek'); start('walkTo', 0, null, { target: walkTarget() }); });
      }, { target });
    }
    function backflip() {
      if (chance(60)) say('flip');
      jump(0, -b.size * 3.6);
      return start('flip', 900, () => { puff('spark', 3); start('happy', 900); });
    }
    // Hide and seek: it hides half off the edge; a tap finds it.
    function hideSeek() {
      say('hide', { force: true });
      puff('smoke', 6, { gap: 30, always: true });
      b.hidden = true; wrap.style.opacity = '0';
      start('idle', 900, () => {
        const side = Math.random() < 0.5 ? -1 : 1;
        b.x = side < 0 ? -b.size * 0.22 : W + b.size * 0.22; b.facing = -side; place();
        b.hidden = false; wrap.style.opacity = '';
        start('hiding', 45000, () => { say('hidden', { force: true }); start('walkTo', 0, null, { target: walkTarget() }); });
      });
    }

    // ------------------------------------------------------------- reactions
    function touched() { lastTouch = now(); }
    // You are here (a touch, the cursor over the panel): it stops resting.
    function seen() { lastSeen = now(); if (resting && !calm) setRest(false, false); }
    // Something you did goes into the memory. The first touch after a while
    // is a visit: it greets you by what it knows of your hours, then guesses
    // what you came for from what you do most.
    function noted(kind) {
      const r = mem.note(kind);
      seen();
      tell('touch', kind);
      if (r.visit && r.greeting && act.name !== 'sleep' && !directed) {
        greetedAt = now();
        later(900, () => { if (act.name !== 'sleep' && !(drag && drag.active)) speak(pick(r.greeting.lines), 2600); });
        const fav = mem.favourite();
        const want = { treat: 'wantTreat', ball: 'wantBall', headpat: 'wantPat', hold: 'wantPat', carry: 'wantLift' }[fav];
        if (want && fav !== kind) later(3800, () => {
          if (act.name === 'sleep' || directed || (drag && drag.active) || b.airborne || b.hidden) return;
          say(want, { force: true }); start(fav === 'carry' ? 'cheer' : fav === 'ball' ? 'happy' : 'look', 1500);
        });
      }
      return r;
    }
    function wakeUp(rude) {
      if (act.name !== 'sleep') return false;
      say('wake', { force: true });
      if (rude && cfg.grumpy > 45) { mood.temper = clamp(mood.temper + 25, 0, 100); start('angry', 1500); }
      else start('surprised', 700, () => start('stretch', 1400));
      return true;
    }
    function poke(x, y) {
      touched();
      if (act.name === 'hiding') {
        stats.found++;
        say('found', { force: true }); puff('heart', 3, { gap: 120 });
        mood.fun = clamp(mood.fun + 15, 0, 100);
        return start('runTo', 0, () => start('happy', 1400), { target: b.x < W / 2 ? b.size * 1.4 : W - b.size * 1.4 });
      }
      stats.pokes++;
      if (wakeUp(true)) return;
      const t = now();
      pokes = pokes.filter((p) => t - p < 6000); pokes.push(t);
      mood.temper = clamp(mood.temper + 8 + cfg.grumpy * 0.12, 0, 100);
      if (act.name === 'sulk' || act.name === 'angry') {
        if (pokes.length > 6 && chance(50)) { say('angry', { force: true }); puff('steam', 3); return start('angry', 2000); }
        say('ignore'); return undefined;
      }
      if (pokes.length >= 5 - Math.round(cfg.grumpy / 40)) {
        say('angry', { force: true }); puff('bang', 1); puff('steam', 4, { gap: 90 });
        return start('angry', 2400, () => start('sulk', 0, null, { target: b.x < W / 2 ? W - b.size : b.size }));
      }
      if (x != null) b.facing = x < b.x ? -1 : 1;
      say('poke');
      puff(chance(50) ? 'bang' : 'q', 1);
      return start('surprised', 600, () => start('happy', 900));
    }
    // Rubbing back and forth. Over the head it is a pat: eyes shut, it leans
    // in. Lower down it tickles: giggles, and after enough of it, it hops away.
    const zoneAt = (y) => (y < petTop() + b.size * 0.47 ? 'head' : 'body');
    let tickles = 0;
    function stroke(dist, zone) {
      touched(); seen();
      if (act.name === 'sleep') { if (chance(4)) puff('z', 1); return; }   // asleep: let it sleep
      const t = now();
      if (t - petAt > 900) petDist = 0;
      petDist += dist; petAt = t;
      if (petDist <= b.size * 2.2) return;
      petDist = 0; stats.pets++;
      const head = zone !== 'body';
      noted(head ? 'headpat' : 'tickle');
      mood.fun = clamp(mood.fun + (head ? 6 : 8), 0, 100); mood.temper = clamp(mood.temper - (head ? 14 : 8), 0, 100);
      if (act.name === 'sulk' && mood.temper < 35) { say('calm', { force: true }); puff('heart', 2, { gap: 160 }); start('love', 2000); return; }
      if (act.name === 'hiding' || b.airborne || directed) return;
      if (head) {
        puff('heart', 2, { gap: 160 });
        if (act.name !== 'headpat') { say(chance(50) ? 'love' : 'headpat'); start('headpat', 2200); }
        else act.until = now() + 1600;
        return;
      }
      tickles = act.name === 'tickle' ? tickles + 1 : 1;
      if (tickles >= 4) {
        tickles = 0;
        say('tickled', { force: true });
        jump(-b.facing * b.size * 1.6, -b.size * 2.6);
        start('fall', 0, () => start('happy', 900));
        return;
      }
      puff('spark', 1);
      if (act.name !== 'tickle') { say('tickle'); start('tickle', 1800); }
      else act.until = now() + 1400;
    }
    // A finger resting on it: it leans into the hand and stays there until
    // you let go. Asleep, it is tucked in and sleeps on.
    function hold(d) {
      d.held = true; touched(); noted('hold');
      if (act.name === 'sleep') { puff('heart', 1); return; }
      if (act.name === 'hiding' || b.airborne) return;
      mood.temper = clamp(mood.temper - 15, 0, 100);
      start('nuzzle', 15000);
    }
    // Where the eyes point (--lx, --ly) and how far the head has turned with
    // them (--tx, --ty: the face slides across the head, the hair the other
    // way, so the head reads as round). Local to the sprite: +x is "ahead".
    let lookKey = '';
    function look(lx, ly, tx, ty) {
      if (!svg) return;
      const key = `${lx.toFixed(1)},${ly.toFixed(1)},${tx.toFixed(1)},${ty.toFixed(1)}`;
      if (key === lookKey) return;
      lookKey = key;
      svg.style.setProperty('--lx', lx.toFixed(1)); svg.style.setProperty('--ly', ly.toFixed(1));
      svg.style.setProperty('--tx', tx.toFixed(1)); svg.style.setProperty('--ty', ty.toFixed(1));
    }
    function lookAt(x, y) {
      const cx = b.x, cy = petTop() + b.size * 0.42;
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / (b.size * 1.5));
      const ux = (dx / d) * k * b.facing, uy = (dy / d) * k;
      look(ux * 1.7, uy * 1.3, ux, uy);
    }
    // A glance: at the other pet when it does something, up at a drone.
    function glance(x, ms = 1600) {
      if (act.name === 'sleep') return;
      const ahead = (x - b.x) * b.facing >= 0;
      look(ahead ? 1.5 : -1.6, 0, ahead ? 0.8 : -1, 0);
      gaze = { until: now() + ms };
    }
    function gazeUp(ms) { look(0, -1.3, 0, -1); gaze = { until: now() + ms }; }
    // Where its leading hand is now, in stage px (from the drawing when it
    // can be measured, else a fair guess for an arm held out ahead).
    function hand() {
      const arm = svg && svg.querySelector && svg.querySelector('.pet-armR');
      const r = arm && arm.getBoundingClientRect && arm.getBoundingClientRect(), s0 = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
      if (r && s0 && r.width > 0) return { x: (b.facing > 0 ? r.right : r.left) - s0.left, y: r.top - s0.top };
      return { x: b.x + b.facing * b.size * 0.24, y: petTop() + b.size * 0.62 };
    }
    // A drawn thing that is not the pet: a drone, a rocket, a mirror, a gift.
    function prop(cls, x, y, ms, text, vars) {
      const n = el('div', `pfx-prop ${cls}`);
      if (text) n.textContent = text;
      n.style.left = `${Math.round(x)}px`; n.style.top = `${Math.round(y)}px`;
      n.style.setProperty('--u', `${(b.size / 110).toFixed(3)}`);
      for (const [k, v] of Object.entries(vars || {})) n.style.setProperty(k, String(v));
      fx.append(n);
      if (ms) setTimeout(() => n.remove(), ms);
      return n;
    }

    // ------------------------------------------------------------- treats, toys
    function giveTreat(x) {
      touched();
      if (treat) return;
      const tx = clamp(x != null ? x : rand(b.size, W - b.size), 20, W - 20);
      const n = el('div', 'pet-treat');
      n.textContent = pick(['🍙', '🍡', '🍪', '🐟', '🍓', '🥕', '🍩']);
      stage.append(n);
      treat = { el: n, x: tx, y: -40, vy: 0, landed: false };
      if (act.name === 'sleep') { if (chance(60)) wakeUp(false); }
      say('look');
    }
    function throwBall(x) {
      touched();
      if (ball) { ball.vx = rand(-300, 300); ball.vy = -rand(300, 500); return; }
      const n = el('div', 'pet-ball');
      const r = Math.round(b.size * 0.16);
      n.style.width = n.style.height = `${r * 2}px`;
      stage.append(n);
      ball = { el: n, r, x: x != null ? x : (b.x < W / 2 ? W * 0.75 : W * 0.25), y: ground - b.size * 2, vx: rand(-160, 160), vy: -200, born: now() };
      stats.balls++;
      if (act.name === 'sleep') wakeUp(false);
      say('play', { force: true });
      start('chase', 0);
    }

    // ------------------------------------------------------------- physics
    function petTop() { return ground - b.y - b.size; }
    let shownFacing = 0, turnTimer = null, inAir = false;
    function place() {
      wrap.style.transform = `translate(${(b.x - b.size / 2).toFixed(1)}px, ${petTop().toFixed(1)}px)`;
      flip.classList.toggle('left', b.facing < 0);
      // Off the floor: its shadow stays down there, smaller and fainter the
      // higher it goes (the sprite's own shadow is hidden meanwhile).
      const up = b.y > 2;
      if (up !== inAir) { inAir = up; shade.classList.toggle('show', up); if (svg) svg.classList.toggle('air', up); }
      if (up) {
        const k = 1 - 0.55 * Math.min(1, b.y / (b.size * 2.2));
        shade.style.transform = `translate(${(b.x - b.size * 0.27).toFixed(1)}px, ${(ground - b.size * 0.05).toFixed(1)}px) scale(${k.toFixed(2)})`;
        shade.style.opacity = (0.25 + 0.75 * k).toFixed(2);
      }
      // A turn: the head leads, the hair and tail lag, the shadow narrows.
      if (shownFacing && shownFacing !== b.facing && svg) {
        svg.classList.remove('turning'); if (svg.getBoundingClientRect) svg.getBoundingClientRect(); svg.classList.add('turning');
        clearTimeout(turnTimer); turnTimer = setTimeout(() => svg && svg.classList.remove('turning'), 520);
      }
      shownFacing = b.facing;
    }
    function moveToward(target, speed, dt) {
      const dx = target - b.x;
      if (Math.abs(dx) < 4) return true;
      b.facing = dx < 0 ? -1 : 1;
      b.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      return false;
    }
    function speedFor(name) {
      const base = (b.size * 0.75) * (clamp(Number(cfg.speed) || 100, 30, 300) / 100);
      return name === 'runTo' || name === 'chase' || name === 'fetch' ? base * 2.6 : name === 'sulk' ? base * 0.6 : base;
    }

    function step(dt) {
      const t = now();
      // Mood drifts with time.
      const asleep = act.name === 'sleep';
      mood.energy = clamp(mood.energy + dt * (asleep ? 1.1 : -((trait('hyper') ? 0.025 : 0.045) + (['runTo', 'chase', 'dance', 'roll', 'fly'].includes(act.name) ? 0.25 : 0))), 0, 100);
      mood.fullness = clamp(mood.fullness - dt * (trait('glutton') ? 0.065 : 0.025), 0, 100);
      mood.fun = clamp(mood.fun - dt * (t - lastTouch > 60000 ? 0.06 : 0.015) + (act.name === 'chase' || act.name === 'dance' ? dt * 0.4 : 0), 0, 100);
      mood.temper = clamp(mood.temper - dt * (1.2 - cfg.grumpy * 0.008), 0, 100);

      // Dragged: it dangles under the pointer.
      if (drag && drag.active) {
        b.y = clamp(ground - drag.y + b.size * 0.18 - b.size, 0, H);
        b.x = clamp(drag.x, b.size * 0.3, W - b.size * 0.3);
        place();
        return;
      }

      // Gravity and bounces.
      if ((b.airborne || b.y > 0) && act.name !== 'fly') {
        // Gravity scaled to the screen, so a throw arcs within it.
        // (Exact for any step length, so a jump is as high at 15 steps a second as at 60.)
        const g = Math.max(1650, H * 5.2) * (b.g || 1);
        b.y -= b.vy * dt + 0.5 * g * dt * dt;
        b.vy += g * dt;
        b.x += b.vx * dt;
        // The top of the screen is a ceiling: bonk.
        const top = Math.max(0, ground - b.size);
        if (b.y > top) { b.y = top; if (b.vy < 0) { b.vy = -b.vy * 0.35; if (act.data.thrown) puff('star', 2, { orbit: b.size * 0.3 }); } }
        if (b.x < b.size / 2) { b.x = b.size / 2; b.vx = Math.abs(b.vx) * 0.5; }
        if (b.x > W - b.size / 2) { b.x = W - b.size / 2; b.vx = -Math.abs(b.vx) * 0.5; }
        if (b.y <= 0 && b.vy < 0) b.y = 0;   // still on its way up: not a landing
        else if (b.y <= 0) {
          b.y = 0;
          const impact = b.vy;
          if (impact > b.size * 9 && act.data.thrown) { b.vy = -impact * 0.35; b.vx *= 0.6; puff('star', 3, { orbit: b.size * 0.3 }); }
          else {
            b.vy = 0; b.vx = 0; b.airborne = false; b.g = 1;
            // The harder the landing, the deeper the squash; a hard one kicks up dust.
            const hit = clamp(impact / (b.size * 22), 0.08, 0.3);
            wrap.style.setProperty('--land', hit.toFixed(2));
            wrap.classList.remove('squash'); void wrap.offsetWidth; wrap.classList.add('squash');
            if (hit > 0.17) for (const side of [-1, 1]) puff('dust', 1, { x: b.x + side * b.size * 0.28, y: ground - b.size * 0.1, dx: side * b.size * 0.4 });
            if (act.data.thrown) {
              const up = act.data.style === 'up';
              act.data.thrown = false;
              if ((cfg.grumpy > 60 && chance(40)) || (mem.roughHandled() && chance(30))) { say('angry', { force: true }); mood.temper = clamp(mood.temper + 20, 0, 100); start('angry', 1800); }
              else if (up && chance(65)) { say('landed', { force: true }); puff('spark', 4, { gap: 90 }); start('pose', 1700); }
              else { say('dizzy'); start('dizzy', 2200); }
            } else if (act.data.set) {
              act.data.set = false;
              if (chance(45)) say('setdown', { force: true });
              start('stretch', 1100);
            } else if (act.name === 'fall' || act.data.air) finish();
          }
        }
        place();
      } else if (Math.abs(b.vx) > 1) {
        // A slide (after a slash): friction.
        b.x = clamp(b.x + b.vx * dt, b.size / 2, W - b.size / 2);
        b.vx *= Math.pow(0.02, dt);
        place();
      }

      // Toys.
      if (treat) {
        if (!treat.landed) {
          treat.vy += 1400 * dt; treat.y += treat.vy * dt;
          const fl = ground - b.size * 0.26;
          if (treat.y >= fl) { treat.y = fl; treat.landed = true; if (act.name !== 'sleep') start('runTo', 0, null, { target: treat.x, treat: true }); }
        }
        treat.el.style.transform = `translate(${treat.x - b.size * 0.13}px, ${treat.y}px)`;
      }
      if (ball) {
        ball.vy += 1500 * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt;
        const fl = ground - ball.r * 2;
        if (ball.y > fl) { ball.y = fl; ball.vy = -Math.abs(ball.vy) * 0.62; ball.vx *= 0.82; if (Math.abs(ball.vy) < 60) ball.vy = 0; }
        if (ball.x < 0) { ball.x = 0; ball.vx = Math.abs(ball.vx) * 0.8; }
        if (ball.x > W - ball.r * 2) { ball.x = W - ball.r * 2; ball.vx = -Math.abs(ball.vx) * 0.8; }
        ball.vx *= Math.pow(0.6, dt);
        ball.el.style.transform = `translate(${ball.x}px, ${ball.y}px) rotate(${(ball.x / ball.r) * 57}deg)`;
        if (t - ball.born > 25000 && act.name !== 'chase') { ball.el.style.opacity = '0'; const n = ball.el; setTimeout(() => n.remove(), 400); ball = null; }
      }

      // The current action.
      const a = act;
      if (b.airborne) { /* in the air: nothing else */ }
      else if (a.name === 'walkTo' || a.name === 'runTo' || a.name === 'sulk') {
        if (a.data.follow && cursor && t - cursor.t < 3000) a.data.target = clamp(cursor.x, b.size * 0.6, W - b.size * 0.6);
        const tgt = a.data.target != null ? a.data.target : b.x;
        if (a.data.zoom && chance(dt * 45)) puff('dash', 1, { x: b.x - b.facing * b.size * 0.45, y: petTop() + b.size * rand(0.35, 0.8), dx: -b.facing * 30, always: true });
        if (a.data.sleepwalk && chance(dt * 30)) puff('z', 1);
        if (a.data.catwalk && chance(dt * 7)) puff('flash', 1, { x: b.x + rand(-b.size * 1.8, b.size * 1.8), y: petTop() + rand(-b.size * 0.4, b.size * 0.5), always: true });
        if (a.data.trip && Math.abs(b.x - a.data.from) > Math.abs(tgt - a.data.from) * 0.5) {
          a.data.trip = false;
          say('trip', { force: true }); puff('bang', 1);
          start('trip', 1400, () => { puff('star', 3, { orbit: b.size * 0.3 }); start('dizzy', 1400, () => start('stretch', 1200)); });
        } else if (moveToward(tgt, speedFor(a.name) * (a.data.fast || 1) * (a.data.sleepwalk ? 0.45 : 1), dt)) {
          if (a.data.treat && treat) { eat(); }
          else if (a.name === 'sulk') { b.facing = tgt < W / 2 ? 1 : -1; say('sulk'); start('sit', rand(5000, 9000), null, { mood: { mouth: 'frown', brow: 'angry' } }); }
          else if (a.data.follow) { say('look'); start('look', 1800); }
          else finish();
        }
        place();
      } else if (a.name === 'chase') {
        if (!ball) finish();
        else {
          const bx = ball.x + ball.r;
          if (moveToward(bx, speedFor('chase'), dt) || Math.abs(bx - b.x) < b.size * 0.4) {
            if (ball.y > ground - ball.r * 2 - b.size * 0.5) {
              ball.vx = b.facing * rand(380, 620); ball.vy = -rand(250, 520);
              mood.fun = clamp(mood.fun + 5, 0, 100);
              if (chance(25)) say('play');
            }
          }
          place();
        }
      } else if (a.name === 'slide' || a.name === 'roll') {
        b.x += a.data.vx * dt;
        if (b.x < b.size / 2) { b.x = b.size / 2; a.data.vx = Math.abs(a.data.vx); if (a.name === 'roll') puff('star', 1, { orbit: b.size * 0.3 }); }
        if (b.x > W - b.size / 2) { b.x = W - b.size / 2; a.data.vx = -Math.abs(a.data.vx); if (a.name === 'roll') puff('star', 1, { orbit: b.size * 0.3 }); }
        b.facing = a.data.vx < 0 ? -1 : 1;
        a.data.vx *= Math.pow(a.name === 'slide' ? 0.5 : 0.75, dt);
        if (a.name === 'slide' && chance(dt * 50)) puff('spark', 1, { y: ground - b.size * 0.15, always: true });
        place();
        if (t >= a.until) finish();
      } else if (a.name === 'moonwalk') {
        b.x += a.data.vx * dt;
        if (b.x < b.size / 2 || b.x > W - b.size / 2) { b.x = clamp(b.x, b.size / 2, W - b.size / 2); a.data.vx = 0; }
        b.facing = a.data.face || b.facing;
        place();
        if (t >= a.until) finish();
      } else if (a.name === 'fly') {
        const p = clamp((t - a.began) / 3400, 0, 1);
        const lift = Math.min(Math.max(0, H - b.size - 8), b.size * 2.4);
        b.y = Math.sin(p * Math.PI) * lift + Math.sin(p * Math.PI * 7) * b.size * 0.06 * (p < 0.95 ? 1 : 0);
        b.x += a.data.vx * dt;
        if (b.x < b.size / 2) { b.x = b.size / 2; a.data.vx = Math.abs(a.data.vx); }
        if (b.x > W - b.size / 2) { b.x = W - b.size / 2; a.data.vx = -Math.abs(a.data.vx); }
        b.facing = a.data.vx < 0 ? -1 : 1;
        if (chance(dt * 25)) puff('spark', 1, { x: b.x - b.facing * b.size * 0.3, always: true });
        place();
        if (p >= 1) { b.y = 0; place(); finish(); }
      } else if (a.name === 'hiccup' && t > (a.data.next || 0) && t < a.until - 300) {
        a.data.next = t + rand(650, 1050);
        puff('hic', 1, { always: true });
        jump(0, -b.size * 1.7);
      } else if (a.name === 'sleep' && !drag && chance(dt * 0.25)) {
        // Now and then it sleepwalks a few steps, then sleeps on.
        say('sleepwalk');
        start('walkTo', 0, () => start('sleep', rand(20000, 60000)), { target: walkTarget(), sleepwalk: true, mood: { eyes: 'closed', mouth: 'flat' } });
      } else if (a.until && t >= a.until) finish();
      else if (!a.until && (a.name === 'idle' || (a.data.air && !b.airborne))) finish();

      // Nobody around and nothing going on: the small idle loops (breathing,
      // tail, hair) rest between breaths, so the panel has nothing to redraw.
      // With reduced motion they rest all the time, without the breaths.
      const quiet = QUIET.has(act.name) && !b.airborne && (calm || (!directed && t - lastSeen > 45000));
      if (quiet && !calm && t >= breathAt) {
        breathUntil = t + 3400; breathAt = breathUntil + rand(7000, 12000);
        if (act.name === 'sleep') puff('z', 1);
      }
      setRest(quiet, quiet && !calm && t < breathUntil);

      // Little things.
      if (a.name === 'sleep' && !resting && chance(dt * 45)) puff('z', 1);
      if (a.name === 'nuzzle' && chance(dt * 110)) puff('heart', 1);
      if (a.name === 'nod' && chance(dt * 90)) puff('note', 1);
      if ((a.name === 'slowdance' || a.name === 'slowdance2') && chance(dt * 45)) puff('note', 1);
      if (a.name === 'fan' && chance(dt * 110)) puff('e:💨', 1, { x: b.x + b.facing * b.size * 0.5, y: petTop() + b.size * 0.4, dx: b.facing * b.size * 0.5 });
      if (a.name === 'dance' && chance(dt * 140)) puff('note', 1);
      if (a.name === 'sing' && chance(dt * 110)) puff('note', 1, { x: b.x + b.facing * b.size * 0.3 });
      if (a.name === 'meditate' && chance(dt * 30)) puff('spark', 1);
      if (a.name === 'tantrum' && chance(dt * 120)) puff('steam', 1);
      if (a.name === 'spell' && chance(dt * 90)) puff('spark', 1, { always: true });
      if (a.name === 'angry' && chance(dt * 120)) puff('steam', 1);
      if (a.name === 'sweat' && chance(dt * 90)) puff('sweat', 1);
      if (a.name === 'eat' && chance(dt * 160)) puff('crumb', 1);
      if (a.name === 'dizzy' && chance(dt * 60)) puff('star', 1, { orbit: b.size * 0.3 });
      if (svg && a.name !== 'sleep' && t > nextBlink) {
        svg.classList.add('blink'); setTimeout(() => svg && svg.classList.remove('blink'), 140);
        nextBlink = t + rand(2200, 5200) * (mood.energy < 30 ? 0.6 : 1) * (resting ? 2.5 : 1);
      }
      if (faceUntil && t > faceUntil) { faceUntil = 0; setFace(moodFace()); }
      // Eyes and head: the cursor or finger when it is near, else a glance in
      // progress, else straight ahead (a little to the side while looking about).
      if (cursor && t - cursor.t < 4000 && act.name !== 'sleep') lookAt(cursor.x, cursor.y);
      else if (gaze && t < gaze.until) { /* set when the glance began */ }
      else {
        gaze = null;
        const side = act.name === 'look' || act.name === 'peek', up = act.name === 'stargaze';
        look(side ? 1.3 : up ? 0.5 : 0, up ? -1.3 : 0, side ? 0.7 : up ? 0.3 : 0, up ? -1 : 0);
      }
      if (bubbleUntil && t > bubbleUntil) { bubble.classList.remove('show'); bubbleUntil = 0; }
      if (bubbleUntil) positionBubble();
    }
    function setRest(on, breath) {
      if (on === resting && breath === breathing) return;
      resting = on; breathing = breath;
      if (svg) { svg.classList.toggle('rest', on); svg.classList.toggle('breath', breath); }
    }

    function eat() {
      if (!treat) return;
      stats.treats++;
      lastAte = now();
      const n = treat.el; treat = null;
      setTimeout(() => n.remove(), 2200);
      n.style.transition = 'opacity 2s'; n.style.opacity = '0';
      mood.fullness = clamp(mood.fullness + 35, 0, 100); mood.fun = clamp(mood.fun + 6, 0, 100); mood.temper = clamp(mood.temper - 20, 0, 100);
      start('eat', 2400, () => { say('treat', { force: true }); puff('heart', 2); start('happy', 1200); });
    }

    let nudge = { dx: 0, dy: 0 };   // set by a duo so two bubbles never overlap
    function bubbleBox() {
      const [bw, bh] = bubbleWH;
      return { x: clamp(b.x - bw / 2, 4, W - bw - 4), y: Math.max(4, petTop() - bh - 6), w: bw, h: bh, shown: bubble.classList.contains('show'), W };
    }
    function positionBubble() {
      const [bw, bh] = bubbleWH;
      const bx = clamp(b.x - bw / 2 + nudge.dx, 4, W - bw - 4);
      const by = Math.max(4, petTop() - bh - 6 + nudge.dy);
      const tr = `translate(${bx.toFixed(0)}px, ${by.toFixed(0)}px)`;
      // The tail keeps pointing at the pet when the bubble is pushed aside.
      const tail = `${clamp(b.x - bx, 12, bw - 12).toFixed(0)}px`;
      if (tr + tail === bubbleAt) return;   // where it already is
      bubbleAt = tr + tail;
      bubble.style.setProperty('--tail-x', tail);
      bubble.style.setProperty('--bt', tr);
      bubble.style.transform = tr;
    }

    // ------------------------------------------------------------- input shape
    function shape() {
      if (!opts.onShape) return;
      const rects = [];
      if (drag && drag.active) rects.push([0, 0, W, H]);
      else if (!b.hidden) rects.push([b.x - b.size / 2 - 4, petTop() - 4, b.size + 8, b.size + 8]);
      const key = rects.map((r) => r.map((v) => Math.round(v / 4)).join(',')).join('|');
      if (key !== shapeKey) { shapeKey = key; opts.onShape(rects.map((r) => r.map(Math.round))); }
    }
    // For the Pet page. Sent when something it shows has changed (at most
    // once a second), not on a clock: mood moves slowly.
    let statusKey = '';
    function status() {
      if (!opts.onStatus) return;
      const t = now();
      if (t - statusAt < 1000) return;
      const st = { mood: { ...mood }, stats: { ...stats }, action: act.name, feeling: feeling(), asleep: act.name === 'sleep', outfit,
        memory: { favourite: mem.favourite(), usualStart: mem.usualStart(), visits: mem.dump().visits, days: mem.dump().days, bond: opts.bond ? opts.bond().bond : null, tiff: opts.bond ? opts.bond().tiff : false } };
      const key = [Math.round(mood.energy), Math.round(mood.fullness), Math.round(mood.fun), Math.round(mood.temper), st.feeling, outfit, JSON.stringify(stats), JSON.stringify(st.memory)].join('|');
      if (key === statusKey && t - statusAt < 60000) return;
      statusKey = key; statusAt = t;
      opts.onStatus(st);
    }
    function feeling() {
      if (act.name === 'sleep') return 'Sleeping';
      if (act.data && act.data.sleepwalk) return 'Sleepwalking';
      if (act.name === 'hiding') return 'Hiding';
      if (act.name === 'sing') return 'Singing';
      if (act.name === 'meditate') return 'Meditating';
      if (act.name === 'tantrum') return 'Throwing a tantrum';
      if (act.data && act.data.zoom) return 'Zoomies!';
      if (disguise) return 'In disguise';
      if (act.name === 'angry' || mood.temper > 60) return 'Grumpy';
      if (act.name === 'sulk') return 'Sulking';
      if (act.name === 'dance') return 'Dancing';
      if (act.name === 'eat') return 'Eating';
      if (act.name === 'chase') return 'Playing';
      if (mood.energy < 22) return 'Sleepy';
      if (mood.fullness < 22) return 'Hungry';
      if (mood.fun < 25) return 'Bored';
      if (mood.fun > 75) return 'Happy';
      return 'Content';
    }

    // ---------------------------------------------------------------- input
    // Pointer on the pet: tap to poke, move across to pet, drag to carry,
    // fling to throw, double tap for its special move.
    // Each does something different:
    //   tap           a poke (too many and it gets cross); on a hiding pet, found
    //   double tap    its special move
    //   hold          it leans into the finger and stays until you let go
    //   rub the head  a head pat; rub lower down and it tickles
    //   pull          picks it up; put it down gently, or
    //   fling         throws it: sideways it tumbles, straight up it may land a pose
    let lastTap = 0;
    // Shared by the mouse (pointer events) and the panel's touch stream.
    function down(x, y) {
      const d = { sx: x, sy: y, x, y, active: false, rub: false, held: false, path: 0, trail: [{ x, y, t: now() }], t: now() };
      drag = d; seen();
      later(HOLD_MS, () => { if (drag === d && !d.active && !d.rub && Math.hypot(d.x - d.sx, d.y - d.sy) < 10) hold(d); });
    }
    function pickUp() {
      drag.active = true; touched(); noted('carry');
      wrap.classList.add('dragging');
      if (act.name === 'sleep') say('wake', { force: true });
      b.airborne = false; b.vx = b.vy = 0;
      start('dangle', 0);
      // Thrown about a lot before: it asks you to go easy this time.
      if (mem.roughHandled() && chance(60)) say('brace', { force: true }); else say('thrown');
      shape();
    }
    function move(x, y, mx, my) {
      cursor = { x, y, t: now() }; lastCursorSeen = cursor.t; seen();
      const dist = Math.hypot(mx || 0, my || 0);
      if (!drag) { stroke(dist, zoneAt(y)); return; }
      const d = drag;
      d.x = x; d.y = y;
      d.trail.push({ x, y, t: now() }); if (d.trail.length > 6) d.trail.shift();
      if (d.active) return;
      // Lifting it (upward) or a long straight pull picks it up; back and
      // forth over it is petting, and once it is petting it stays petting.
      d.path += dist;
      const net = Math.hypot(x - d.sx, y - d.sy);
      const sx = Math.sign(mx || 0);
      if (sx && sx !== d.dir) { if (d.dir && d.runX > b.size * 0.08) d.rub = true; d.dir = sx; d.runX = 0; }
      d.runX = (d.runX || 0) + Math.abs(mx || 0);
      const straight = d.path < net * 1.5;
      if (!d.rub && !d.held && cfg.throwable && straight && (net > b.size * 0.6 || d.sy - y > Math.max(14, b.size * 0.28))) { pickUp(); return; }
      if (!d.held) stroke(dist, zoneAt(y));
    }
    const release = () => {
      if (!drag) return;
      const d = drag; drag = null;
      wrap.classList.remove('dragging');
      if (!d.active) {
        if (d.held) {
          if (act.name === 'nuzzle') { stats.pets++; mood.fun = clamp(mood.fun + 8, 0, 100); say('held', { force: true }); puff('heart', 2, { gap: 160 }); start('love', 1400); }
          return;
        }
        if (d.rub) return;
        const t = now();
        if (t - lastTap < 320 && cfg.specials) { lastTap = 0; touched(); noted('double'); if (!wakeUp(false)) special(); }
        else { lastTap = t; noted('tap'); poke(d.x, d.y); }
        return;
      }
      // Let go: thrown with the pointer's last velocity, or just put down.
      const tr = d.trail;
      let vx = 0, vy = 0;
      if (tr.length > 1) { const a = tr[0], z = tr[tr.length - 1], dt = Math.max(0.016, (z.t - a.t) / 1000); vx = (z.x - a.x) / dt; vy = (z.y - a.y) / dt; }
      const fast = Math.hypot(vx, vy) > 900;
      const up = fast && vy < -700 && Math.abs(vx) < Math.abs(vy);
      b.vx = clamp(vx, -2600, 2600); b.vy = clamp(vy, -2600, 2600); b.airborne = true; b.g = 1;
      if (fast) { stats.throws++; noted('fling'); }
      act = { name: 'fall', until: 0, data: { thrown: fast, style: up ? 'up' : 'side', set: !fast && b.y > b.size * 0.3 }, then: null };
      tell('act', 'fall');
      setAction(fast ? 'tumble' : 'fall');
      setFace(fast ? { mouth: 'open', eyes: 'wide', brow: 'up' } : { mouth: 'o', eyes: 'wide' });
    };
    const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    wrap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { wrap.setPointerCapture(e.pointerId); } catch { /* fine */ }
      down(...local(e)); kick();
    });
    wrap.addEventListener('pointermove', (e) => { move(...local(e), e.movementX, e.movementY); kick(); });
    wrap.addEventListener('pointerup', () => { release(); kick(); });
    wrap.addEventListener('pointercancel', () => { release(); kick(); });
    wrap.addEventListener('pointerleave', () => { if (!drag) petDist = 0; });

    // ---------------------------------------------------------------- loop
    // Frames only while the engine itself is moving something: a walk, a
    // jump, a fall, a toy in flight, a pet in your hand. Otherwise nothing
    // runs but one timer, set for the next thing that is due (the action
    // ends, a blink, the bubble goes away). Paused (the window is hidden,
    // the panel is off): nothing at all.
    const FRAME_ACTS = new Set(['walkTo', 'runTo', 'sulk', 'chase', 'slide', 'roll', 'moonwalk', 'fly', 'hiccup']);
    let lazyId = 0;
    function moving() {
      if (drag && drag.active) return true;
      if (b.airborne || b.y > 0 || Math.abs(b.vx) > 1) return true;
      if (treat && !treat.landed) return true;
      if (ball && (ball.vy !== 0 || Math.abs(ball.vx) > 4 || ball.y < ground - ball.r * 2 - 1)) return true;
      return FRAME_ACTS.has(act.name);
    }
    // One step of the clock while it moves.
    function frame() {
      if (destroyed || paused) return;
      const t = now();
      const dt = last ? Math.min(0.1, Math.max(0, (t - last) / 1000)) : 1 / clock.rates.move;
      last = t;
      if (W > 0) { step(dt); shape(); status(); }
      schedule();
    }
    function lazyTick() {
      if (destroyed || paused) return;
      const t = now();
      const dt = last ? clamp((t - last) / 1000, 0, 2.5) : 1 / 60;
      last = t;
      if (W > 0) { step(dt); shape(); status(); }
      schedule();
      clock.poke();   // in case something started that nothing reported
    }
    function schedule() {
      if (destroyed || paused) return;
      const go = moving();
      if (go !== framing) { framing = go; wrap.classList.toggle('moving', go); if (go) clock.wake(); }
      clearTimeout(lazyId); lazyGen++;
      if (go) return;   // the clock steps it, and calls this again
      const t = now();
      let due = t + (LIVELY.has(act.name) ? 250 : act.name === 'sleep' ? 1500 : 2000);
      const sooner = (x) => { if (x && x < due) due = x; };
      if (!act.until && (act.name === 'idle' || (act.data.air && !b.airborne))) due = t;
      sooner(act.until); sooner(faceUntil); sooner(bubbleUntil);
      if (act.name !== 'sleep') sooner(nextBlink);
      if (gaze) sooner(gaze.until);
      if (cursor && cursor.t + 4000 > t) sooner(cursor.t + 4050);
      if (resting && !calm) sooner(breathing ? breathUntil : breathAt);
      const g = lazyGen;
      lazyId = setTimeout(() => { if (g === lazyGen) lazyTick(); }, Math.max(16, due - t));
    }
    // Something may have changed from outside (a command, a touch, a signal).
    function kick() { if (destroyed || paused) return; schedule(); if (!clock.watching()) clock.poke(); }
    // What the clock asks: is it moving by itself (then how fast), and how
    // fast do the CSS animations on it have to be stepped.
    const SWIFT = new Set(['pirouette', 'tumble', 'twirl', 'flip', 'slide', 'roll']);
    const flying = () => (drag && drag.active) || b.airborne || b.y > 0 || (treat && !treat.landed) || (ball && (ball.vy !== 0 || Math.abs(ball.vx) > 4));
    const client = {
      moving: () => !destroyed && !paused && framing,
      frame,
      rate: () => (destroyed || paused || !framing ? 0 : flying() || SWIFT.has(act.name) ? clock.rates.fast : clock.rates.move),
      pace: () => (destroyed || paused ? '' : flying() || SWIFT.has(act.name) ? 'fast' : QUIET.has(act.name) ? 'breathe' : 'move'),
    };
    clock.add(client);
    function resize() {
      const r = stage.getBoundingClientRect();
      W = r.width; H = r.height;
      ground = H - Math.max(4, H * 0.02);
      b.x = clamp(b.x || W * (cfg._seat === 1 ? 0.62 : cfg._seat === 0 ? 0.38 : 0.5), b.size / 2, Math.max(b.size / 2, W - b.size / 2));
      place();
    }
    const ro = new ResizeObserver(() => { resize(); kick(); });
    ro.observe(stage);

    rebuild();
    resize();
    b.x = W * (0.3 + Math.random() * 0.4);
    place();
    if (calm) stage.classList.add('calm');
    later(500, () => { say('hello', { force: true }); start('wave', 1800); });
    schedule();

    const api = {
      setConfig(next) {
        const old = cfg;
        cfg = { ...DEFAULTS, ...(next || {}) };
        const petsChanged = JSON.stringify(old.customPets || []) !== JSON.stringify(cfg.customPets || []);
        if (petsChanged && P.registerAll) P.registerAll(cfg.customPets);
        if (old.character !== cfg.character) disguise = null;
        if (old.character !== cfg.character) outfit = cfg.outfit || '';
        else if ((old.outfit || '') !== (cfg.outfit || '') && cfg.outfit) { changeOutfit(cfg.outfit); }
        if (petsChanged || old.character !== cfg.character || old.palette !== cfg.palette || old.accessory !== cfg.accessory
          || JSON.stringify(old.colors) !== JSON.stringify(cfg.colors) || old.size !== cfg.size || old.bubbleSize !== cfg.bubbleSize) {
          rebuild(); resize();
          if (old.character !== cfg.character) { say('hello', { force: true }); start('wave', 1600); }
        }
      },
      // A cursor position from outside (the dashboard window), in stage px, or null.
      pointer(x, y) {
        if (x == null) { cursor = null; return; }
        const t = now();
        const prev = cursor;
        cursor = { x, y, t }; lastCursorSeen = t; seen();
        if (act.name !== 'sleep') lookAt(x, y);
        // Came at it fast: startled.
        if (prev && t - prev.t < 120 && act.name !== 'sleep') {
          const v = Math.hypot(x - prev.x, y - prev.y) / Math.max(0.016, (t - prev.t) / 1000);
          const near = Math.hypot(x - b.x, y - (petTop() + b.size / 2)) < b.size * 0.9;
          if (near && v > 2500 && !['surprised', 'angry', 'dangle', 'fall'].includes(act.name)) { puff('bang', 1); say('poke'); start('surprised', 700, () => start('look', 1500)); }
        }
        // Moving across the pet without a button: petting.
        const over = Math.abs(x - b.x) < b.size * 0.45 && y > petTop() && y < petTop() + b.size;
        if (over && prev && t - prev.t < 200) stroke(Math.hypot(x - prev.x, y - prev.y), zoneAt(y));
        // Back after a long absence: a wave.
        if (prev == null || t - prev.t > 60000) { if (act.name !== 'sleep' && chance(60)) { say('hello'); start('wave', 1500); } }
      },
      // Touch from the panel's stream, in stage px. touchStart returns whether
      // the contact landed on the pet (and so belongs to it until it ends).
      touchStart(x, y) { if (!api.hitTest(x, y)) return false; down(x, y); return true; },
      touchMove(x, y, dx, dy) { move(x, y, dx, dy); },
      touchEnd() { release(); },
      hitTest(x, y) { return !b.hidden && Math.abs(x - b.x) < b.size * 0.5 && y > petTop() - 4 && y < petTop() + b.size + 4; },
      // `who` is 'you' when it comes from the person (the Pet page, a menu),
      // empty when a scene's director or the desk buddy moves the pet.
      command(name, arg, who) {
        touched();
        if (who === 'you') { seen(); if (name === 'treat' || name === 'ball') noted(name); else if (name === 'pet') noted('headpat'); }
        switch (name) {
          case 'treat': return giveTreat(arg);
          case 'ball': return throwBall(arg);
          case 'pet': stats.pets++; mood.fun = clamp(mood.fun + 10, 0, 100); mood.temper = clamp(mood.temper - 25, 0, 100); puff('heart', 3, { gap: 140 }); say('love', { force: true }); if (!wakeUp(false)) start('love', 2400); return undefined;
          case 'dance': if (!wakeUp(false)) { say('dance', { force: true }); start('dance', 8000); } return undefined;
          case 'special': if (!wakeUp(false)) special(); return undefined;
          case 'move': if (!wakeUp(false)) signature(arg); return undefined;
          case 'outfit': if (!wakeUp(false)) changeOutfit(arg); return undefined;
          // For a combo's director (two pets acting together).
          case 'direct': directed = !!arg; if (directed && !calm) setRest(false, false); else if (!directed && act.name === 'idle') act.until = 1; return undefined;
          case 'walk': if (!wakeUp(false)) start('walkTo', 0, null, { target: clamp(Number(arg), b.size * 0.6, W - b.size * 0.6) }); return undefined;
          case 'run': if (!wakeUp(false)) start('runTo', 0, null, { target: clamp(Number(arg), b.size * 0.6, W - b.size * 0.6) }); return undefined;
          case 'face': b.facing = Number(arg) < b.x ? -1 : 1; place(); return undefined;
          // A pose by name, for as long as asked: { name, ms, face }.
          case 'act': {
            if (!arg || !POSES.has(arg.name) || wakeUp(false)) return undefined;
            start(arg.name, clamp(Number(arg.ms) || 1500, 200, 30000));
            if (arg.face) setFace(arg.face, Number(arg.ms) || 1500);
            return undefined;
          }
          // A jump: { dx, h, air } (sizes sideways, sizes high, seconds), the pose in the air and after.
          case 'jump': {
            if (!arg || wakeUp(false) || b.airborne) return undefined;
            leap(clamp(Number(arg.dx) || 0, -4, 4), clamp(Number(arg.h) || 0.5, 0.1, 2), clamp(Number(arg.air) || 0.6, 0.2, 1.5));
            start(POSES.has(arg.pose) ? arg.pose : 'fall', 0, () => start(POSES.has(arg.then) ? arg.then : 'happy', 900), { air: true });
            return undefined;
          }
          case 'glance': glance(Number(arg)); return undefined;
          // Run to an edge of the panel and hide half off it: { side, ms }.
          case 'edge': {
            if (!arg || wakeUp(false)) return undefined;
            const side = Number(arg.side) < 0 ? -1 : 1;
            return start('runTo', 0, () => { b.facing = -side; place(); start('hiding', clamp(Number(arg.ms) || 8000, 1000, 45000), () => start('walkTo', 0, null, { target: walkTarget() })); }, { target: side < 0 ? -b.size * 0.22 : W + b.size * 0.22 });
          }
          // Something drawn on the floor or in the air: { cls, x, fy, ms, text, vars }.
          case 'prop': if (arg && /^[a-z0-9 -]{1,40}$/.test(String(arg.cls))) return prop(`pfx-${arg.cls}`, arg.x != null ? Number(arg.x) : b.x, arg.y != null ? ground - Number(arg.y) * b.size : petTop() + b.size * (arg.fy != null ? Number(arg.fy) : 0.3), Number(arg.ms) || 3000, arg.text ? String(arg.text).slice(0, 8) : '', arg.vars); return undefined;
          case 'emote': {
            if (wakeUp(false)) return undefined;
            const ms = { love: 2400, happy: 1200, angry: 1800, surprised: 900, dizzy: 1600, sit: 3000, look: 1500, dance: 5000, sing: 5000, pose: 2000 }[arg] || 1200;
            if (arg === 'love') puff('heart', 3, { gap: 140, always: true });
            if (arg === 'dance' || arg === 'sing') puff('note', 4, { gap: 300, always: true });
            return start(arg in { love: 1, happy: 1, angry: 1, surprised: 1, dizzy: 1, sit: 1, look: 1, dance: 1, sing: 1, pose: 1 } ? arg : 'happy', ms);
          }
          case 'fx': if (arg && arg.kind) puff(arg.kind, arg.n || 1, { x: arg.x != null ? arg.x : b.x, y: petTop() + b.size * (arg.fy != null ? arg.fy : 0.3), dx: arg.dx, gap: arg.gap, always: true }); return undefined;
          case 'line': if (arg) speak(arg, 3200); return undefined;
          case 'sleep': say('sleep', { force: true }); return start('yawn', 1600, () => start('sleep', 120000));
          case 'wake': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1500); } return undefined;
          case 'hello': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1800); } return undefined;
          case 'come': if (!wakeUp(false)) start('runTo', 0, null, { target: arg != null ? arg : W / 2 }); return undefined;
          case 'trick': if (!wakeUp(false)) { stats.tricks++; const k = pick(['flip', 'pose', 'spin', 'special']); if (k === 'flip') backflip(); else if (k === 'pose') { say('pose', { force: true }); puff('spark', 4, { gap: 100 }); start('pose', 2200); } else if (k === 'spin') start('roll', 1400, () => start('happy', 900), { vx: 0 }); else special(); } return undefined;
          case 'hide': if (!wakeUp(false)) hideSeek(); return undefined;
          case 'zoomies': if (!wakeUp(false)) { say('zoomies', { force: true }); zoomies(5); } return undefined;
          case 'sing': if (!wakeUp(false)) { say('sing', { force: true }); start('sing', 6000); } return undefined;
          case 'say': speak(arg || '', 3000); return undefined;
          default: return undefined;
        }
      },
      // What the app knows: music (on or off, and the track), heat, a
      // notification, a busy CPU.
      signal(kind, data) {
        const awake = act.name !== 'sleep' && !directed && !b.airborne && !(drag && drag.active);
        if (kind === 'playing') { const was = signals.playing; signals.playing = !!data; if (!was && data && cfg.reactMusic && awake && chance(60)) { say('dance'); start('dance', rand(6000, 12000)); } }
        if (kind === 'track') {
          const title = String(data || '').slice(0, 60), was = signals.title;
          signals.title = title;
          if (title && was && title !== was && signals.playing && cfg.reactMusic && awake && chance(40)) { say('song', { force: true }); start('nod', 2600); }
        }
        if (kind === 'temp') { const hot = Number(data) >= (Number(cfg.heatC) || 85); if (hot && !signals.hot && cfg.reactHeat && act.name !== 'sleep') { say('hot', { force: true }); start('sweat', 5000); } signals.hot = hot; }
        if (kind === 'notify' && awake) { say('notify'); start('surprised', 700, () => start('look', 1400)); }
        if (kind === 'load') {
          signals.busy = Number(data) >= 90 ? (signals.busy || 0) + 1 : 0;
          if (signals.busy === 5 && awake && now() - (signals.busyAt || -1e9) > 900000) { signals.busyAt = now(); say('busy', { force: true }); start('look', 1800); }
        }
      },
      state() { return { mood: { ...mood }, stats: { ...stats, mem: mem.dump() } }; },
      memory: () => mem,
      bubbleBox,
      setBubbleNudge(dx, dy) { nudge = { dx: dx || 0, dy: dy || 0 }; if (bubbleUntil) positionBubble(); },
      where() {
        return { x: b.x, y: b.y, size: b.size, facing: b.facing, act: act.name, asleep: act.name === 'sleep', hidden: !!b.hidden, airborne: !!b.airborne, held: act.name === 'dangle',
          directed, outfit, W, fun: mood.fun, temper: mood.temper, energy: mood.energy, playing: !!signals.playing, hot: !!signals.hot, title: signals.title || '', resting, framing };
      },
      // The other pet of a duo: where it is, for glances and for strolling over.
      setPartner(fn) { partner = fn; },
      // You are at the panel (a touch anywhere on it).
      presence() { seen(); },
      // Reduced motion: poses and lines stay, decoration goes.
      setCalm(on) { calm = !!on; stage.classList.toggle('calm', calm); },
      // Nothing runs while paused (the window is hidden, the panel is off).
      pause(on) {
        if (!!on === paused) return;
        paused = !!on;
        stage.classList.toggle('paused', paused);
        if (paused) { clearTimeout(lazyId); lazyGen++; framing = false; wrap.classList.remove('moving'); }
        else { last = 0; clock.poke(); }
      },
      paused: () => paused,
      resize,
      clock: () => clock,
      destroy() { destroyed = true; timers.forEach(clearTimeout); clearTimeout(lazyId); clock.remove(client); if (ownClock) clock.dispose(); ro.disconnect(); stage.replaceChildren(); },
    };
    // Every call from outside may start something, so each one re-arms the loop.
    for (const k of ['setConfig', 'pointer', 'touchStart', 'touchMove', 'touchEnd', 'command', 'signal', 'presence', 'setCalm', 'pause', 'resize']) {
      const fn = api[k];
      api[k] = (...a) => { const r = fn(...a); kick(); return r; };
    }
    return api;
  }

  root.EdgePetEngine = { create, DEFAULTS, createClock, RATES };
})(typeof window !== 'undefined' ? window : globalThis);
