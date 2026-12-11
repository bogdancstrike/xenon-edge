// EdgeLine Pet: the brain and the body. Mood, a personality-weighted choice of
// what to do next, walking and jumping physics, cursor tracking, pokes,
// petting, drag and throw, treats, the ball, special moves, speech bubbles and
// effects. Rendering is the SVG from pet-characters.js, animated by pet.css.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Used by the pet window over the Edge (pet.html) and by the Pet page's live
// preview. The host gives a stage element and gets back the rectangles that
// should take input (onShape) and a status for the Pet page (onStatus).
(function (root) {
  'use strict';
  const P = root.EdgePet;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const now = () => performance.now();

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
  };

  function create(opts) {
    const stage = opts.stage;
    const contained = !!opts.contained;
    stage.classList.add('pet-stage');
    if (contained) stage.classList.add('contained');
    const fx = el('div', 'pet-fx');
    const wrap = el('div', 'pet-wrap');
    const flip = el('div', 'pet-flip');
    const bubble = el('div', 'pet-bubble');
    wrap.append(flip);
    stage.append(fx, wrap, bubble);

    let cfg = { ...DEFAULTS, ...(opts.config || {}) };
    let directed = false;   // a combo scene is moving this pet
    let outfit = (opts.config && opts.config.outfit) || '';   // characters with a wardrobe
    if (P.registerAll) P.registerAll(cfg.customPets);
    let svg = null;
    let W = 0, H = 0, ground = 0;
    let destroyed = false;
    let raf = 0, last = 0;

    // Body
    const b = { x: 0, y: 0, vx: 0, vy: 0, facing: 1, airborne: false, hidden: false, size: 110 };
    // Mind: 0..100
    const mood = { energy: 80, fullness: 70, fun: 65, temper: 0 };
    const stats = { pets: 0, pokes: 0, treats: 0, throws: 0, naps: 0, balls: 0, specials: 0, found: 0, tricks: 0, born: Date.now() };
    if (opts.state) { Object.assign(mood, opts.state.mood || {}); Object.assign(stats, opts.state.stats || {}); }
    // What it is doing
    let act = { name: 'idle', until: 0, target: null, then: null, data: {} };
    let face = { mouth: 'smile', eyes: 'open', brow: '', blush: '' };
    let faceUntil = 0;
    let nextBlink = now() + rand(1500, 4000);
    let lastTouch = now();
    let lastChat = 0;
    let pokes = [];
    let petDist = 0, petAt = 0;
    let cursor = null;          // {x, y, t} in stage px, or null when unknown
    let lastCursorSeen = 0;
    let drag = null;
    let ball = null, treat = null;
    let bubbleUntil = 0;
    let shapeKey = '';
    let statusAt = 0;
    let signals = { playing: false, hot: false };
    let specialCooldown = now() + 20000;
    let musicDanceAt = 0;
    let disguise = null;        // Taro's leaf: drawn as another pet for a while
    let lastAte = 0;
    let timers = [];
    const later = (ms, fn) => { const id = setTimeout(() => { timers = timers.filter((x) => x !== id); if (!destroyed) fn(); }, ms); timers.push(id); };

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
      const own = (P.CHAR_LINES[id] || {})[kind];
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
      bubble.textContent = pick(pool).replace('{voice}', voice).replace('{name}', cfg.name || P.CHARACTERS[realId()].name);
      bubble.classList.toggle('angry', kind === 'angry');
      bubble.classList.remove('show'); void bubble.offsetWidth; bubble.classList.add('show');
      bubbleUntil = t + (opts2.ms || 2400);
    }
    function chance(pct) { return Math.random() * 100 < pct; }

    // -------------------------------------------------------------- effects
    function puff(kind, n = 1, opts2 = {}) {
      if (!cfg.effects && !opts2.always) return;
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
      return x;
    }
    // A new look: a spin in a puff of sparkles, then the new outfit.
    // What this pet is doing, for whoever listens (a duo partner reacts).
    function tell(kind, what) { if (opts.onAct) { try { opts.onAct(kind, what, outfit); } catch (e) { /* a listener must never break the pet */ } } }

    function changeOutfit(to) {
      const ward = (P.WARDROBES && P.WARDROBES[charId()]) || [];
      if (!ward.length) return start('happy', 600);
      const next = ward.includes(to) ? to : pick(ward.filter((o) => o !== outfit));
      const announce = () => {
        const o = P.OUTFIT_BY_ID[next];
        bubble.textContent = pick([`${o.label}!`, `New look: ${o.label.toLowerCase()} ✨`, `How about ${o.label.toLowerCase()}?`]);
        bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + 2400;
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
        later(2300, () => { outfit = next; rebuild(); tell('outfit', next); wrap.style.visibility = ''; scr.classList.remove('busy'); scr.classList.add('gone'); announce(); status(); });
        later(2900, () => scr.remove());
        return start('idle', 2600, () => start('pose', 1300));
      }
      puff('spark', 6, { orbit: b.size * 0.5, gap: 50, always: true });
      puff('smoke', 4, { gap: 40, always: true });
      later(420, () => { outfit = next; rebuild(); announce(); status(); tell('outfit', next); });
      return start('twirl', 1300, () => start('pose', 1300));
    }

    function choose() {
      const t = now();
      if (directed) return start('idle', 300);
      if (P.CHARACTERS[charId()].wardrobe && !cfg.outfit && chance((P.WARDROBE_RATE || {})[charId()] || 4)) return changeOutfit();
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
      // Otherwise, by personality.
      const w = [
        ['idle', 18 + cfg.lazy * 0.25],
        ['walk', 26 + cfg.playful * 0.15 - cfg.lazy * 0.1],
        ['run', 2 + cfg.playful * 0.12],
        ['sit', 8 + cfg.lazy * 0.25],
        ['nap', mood.energy < 50 ? 4 + cfg.lazy * 0.15 : 0],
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
      let sum = w.reduce((s, x) => s + Math.max(0, x[1]), 0), r = Math.random() * sum;
      let choice = 'idle';
      for (const [k, v] of w) { r -= Math.max(0, v); if (r <= 0) { choice = k; break; } }
      switch (choice) {
        case 'walk': return start('walkTo', 0, null, { target: walkTarget() });
        case 'run': return start('runTo', 0, null, { target: walkTarget() });
        case 'sit': return start('sit', rand(3000, 8000));
        case 'nap': return start('yawn', 1600, () => start('sleep', rand(15000, 45000)));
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
        default: return start('idle', rand(2000, 5000));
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
        for (const [t, text] of sc.lines || []) later(t, () => { bubble.textContent = Array.isArray(text) ? pick(text) : text; bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + 1700; });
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
        setTimeout(() => { puff('slash', 1, { x: b.x + b.facing * b.size * 0.45, y: petTop() + b.size * 0.3, always: true }); b.vx = b.facing * b.size * 4; }, 280);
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
    function jump(vx, vy) { b.vx = vx; b.vy = vy; b.airborne = true; }

    // A pet's own moves (P.CHARACTERS[id].moves), one picked at random now and
    // then, or by name from the Pet page.
    function signature(name) {
      const id = realId();
      const moves = P.CHARACTERS[id].moves || [];
      const m = name || pick(moves);
      tell('move', m);
      if (!m) return start('happy', 900);
      const talk = (kind, p = 55) => { if (chance(p)) say(kind, { force: true }); };
      const at = (fx, fy) => ({ x: b.x + b.facing * b.size * fx, y: petTop() + b.size * fy });
      switch (m) {
        case 'code': {
          // The dev-guru routine: code, ship to prod, an error, rage, a fix, joy.
          const line = (t) => { bubble.textContent = t; bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + 1900; };
          setFace({ mouth: 'flat', eyes: 'half' }, 2600); line(pick(['git commit -m "fix"', 'Just one small change…', 'npm run ship']));
          later(1500, () => line(pick(['Tests? In prod. 😎', 'git push --force', 'Deploying on a Friday…'])));
          later(2900, () => { puff('bang', 1, { ...at(0.2, 0.1), always: true }); setFace({ mouth: 'open', brow: 'angry' }, 2200); line(pick(['500?! WHO DID THIS', 'NullPointerException?!', 'It worked on my machine!'])); bubble.classList.add('angry'); puff('steam', 3, { gap: 140, always: true }); });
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
          const say2 = (t, ms) => { bubble.textContent = t; bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + ms; };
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
          const say2 = (t, ms, angry) => { bubble.textContent = t; bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); if (angry) bubble.classList.add('angry'); bubbleUntil = now() + ms; };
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
          const say2 = (t, ms) => { bubble.textContent = t; bubble.classList.remove('show', 'angry'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + ms; };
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
    function stroke(dist) {
      touched();
      if (act.name === 'sleep') { if (chance(4)) puff('z', 1); return; }   // asleep: let it sleep
      const t = now();
      if (t - petAt > 900) petDist = 0;
      petDist += dist; petAt = t;
      if (petDist > b.size * 2.2) {
        petDist = 0; stats.pets++;
        mood.fun = clamp(mood.fun + 6, 0, 100); mood.temper = clamp(mood.temper - 12, 0, 100);
        puff('heart', 2, { gap: 160 });
        if (act.name === 'sulk' && mood.temper < 35) { say('calm', { force: true }); return start('love', 2000); }
        if (act.name !== 'love') { say(chance(50) ? 'love' : 'pet'); start('love', 2200); }
        else act.until = now() + 1600;
      }
    }
    function lookAt(x, y) {
      if (!svg) return;
      const cx = b.x, cy = petTop() + b.size * 0.42;
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / (b.size * 1.5));
      svg.style.setProperty('--lx', ((dx / d) * 1.7 * k).toFixed(2));
      svg.style.setProperty('--ly', ((dy / d) * 1.3 * k).toFixed(2));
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
    let shownFacing = 0, turnTimer = null;
    function place() {
      wrap.style.transform = `translate(${(b.x - b.size / 2).toFixed(1)}px, ${petTop().toFixed(1)}px)`;
      flip.classList.toggle('left', b.facing < 0);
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
        b.vy += Math.max(1650, H * 5.2) * dt;
        b.y -= b.vy * dt;
        b.x += b.vx * dt;
        // The top of the screen is a ceiling: bonk.
        const top = Math.max(0, ground - b.size);
        if (b.y > top) { b.y = top; if (b.vy < 0) { b.vy = -b.vy * 0.35; if (act.data.thrown) puff('star', 2, { orbit: b.size * 0.3 }); } }
        if (b.x < b.size / 2) { b.x = b.size / 2; b.vx = Math.abs(b.vx) * 0.5; }
        if (b.x > W - b.size / 2) { b.x = W - b.size / 2; b.vx = -Math.abs(b.vx) * 0.5; }
        if (b.y <= 0) {
          b.y = 0;
          const impact = b.vy;
          if (impact > b.size * 9 && act.data.thrown) { b.vy = -impact * 0.35; b.vx *= 0.6; puff('star', 3, { orbit: b.size * 0.3 }); }
          else {
            b.vy = 0; b.vx = 0; b.airborne = false;
            wrap.classList.remove('squash'); void wrap.offsetWidth; wrap.classList.add('squash');
            if (act.data.thrown) {
              act.data.thrown = false;
              if (cfg.grumpy > 60 && chance(40)) { say('angry', { force: true }); mood.temper += 20; start('angry', 1800); }
              else { say('dizzy'); start('dizzy', 2200); }
            } else if (act.name === 'fall') finish();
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
      else if (!a.until && a.name === 'idle') finish();

      // Little things.
      if (a.name === 'sleep' && chance(dt * 45)) puff('z', 1);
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
        nextBlink = t + rand(2200, 5200) * (mood.energy < 30 ? 0.6 : 1);
      }
      if (faceUntil && t > faceUntil) { faceUntil = 0; setFace(moodFace()); }
      if (cursor && t - cursor.t < 4000 && a.name !== 'sleep') lookAt(cursor.x, cursor.y);
      else if (svg && t - lastCursorSeen > 4000) { svg.style.setProperty('--lx', a.name === 'look' ? (b.facing * 1.3).toFixed(1) : '0'); svg.style.setProperty('--ly', '0'); }
      if (bubbleUntil && t > bubbleUntil) { bubble.classList.remove('show'); bubbleUntil = 0; }
      if (bubbleUntil) positionBubble();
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
      const bw = bubble.offsetWidth || 80, bh = bubble.offsetHeight || 30;
      return { x: clamp(b.x - bw / 2, 4, W - bw - 4), y: Math.max(4, petTop() - bh - 6), w: bw, h: bh, shown: bubble.classList.contains('show'), W };
    }
    function positionBubble() {
      const bw = bubble.offsetWidth || 80, bh = bubble.offsetHeight || 30;
      const bx = clamp(b.x - bw / 2 + nudge.dx, 4, W - bw - 4);
      const by = Math.max(4, petTop() - bh - 6 + nudge.dy);
      const tr = `translate(${bx.toFixed(0)}px, ${by.toFixed(0)}px)`;
      // The tail keeps pointing at the pet when the bubble is pushed aside.
      bubble.style.setProperty('--tail-x', `${clamp(b.x - bx, 12, bw - 12).toFixed(0)}px`);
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
    function status() {
      if (!opts.onStatus) return;
      const t = now();
      if (t - statusAt < 1000) return;
      statusAt = t;
      opts.onStatus({ mood: { ...mood }, stats: { ...stats }, action: act.name, feeling: feeling(), asleep: act.name === 'sleep', outfit });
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
    let lastTap = 0;
    // Shared by the mouse (pointer events) and the panel's touch stream.
    function down(x, y) { drag = { sx: x, sy: y, x, y, active: false, trail: [{ x, y, t: now() }], t: now() }; }
    function move(x, y, mx, my) {
      cursor = { x, y, t: now() }; lastCursorSeen = cursor.t;
      if (!drag) { stroke(Math.hypot(mx || 0, my || 0)); return; }
      drag.x = x; drag.y = y;
      drag.trail.push({ x, y, t: now() }); if (drag.trail.length > 6) drag.trail.shift();
      // A finger held still and moved a little over the pet is petting, not a drag.
      if (!drag.active && !cfg.throwable) { stroke(Math.hypot(mx || 0, my || 0)); return; }
      if (!drag.active && cfg.throwable && Math.hypot(x - drag.sx, y - drag.sy) > 8) {
        drag.active = true; touched();
        wrap.classList.add('dragging');
        if (act.name === 'sleep') say('wake', { force: true });
        b.airborne = false; b.vx = b.vy = 0;
        start('dangle', 0); say('thrown');
        shape();
      }
    }
    const release = () => {
      if (!drag) return;
      const d = drag; drag = null;
      wrap.classList.remove('dragging');
      if (!d.active) {
        const t = now();
        if (t - lastTap < 320 && cfg.specials) { lastTap = 0; touched(); if (!wakeUp(false)) special(); }
        else { lastTap = t; poke(d.x, d.y); }
        return;
      }
      // Throw with the pointer's last velocity.
      const tr = d.trail;
      let vx = 0, vy = 0;
      if (tr.length > 1) { const a = tr[0], z = tr[tr.length - 1], dt = Math.max(0.016, (z.t - a.t) / 1000); vx = (z.x - a.x) / dt; vy = (z.y - a.y) / dt; }
      const fast = Math.hypot(vx, vy) > 900;
      b.vx = clamp(vx, -2600, 2600); b.vy = clamp(vy, -2600, 2600); b.airborne = true;
      if (fast) stats.throws++;
      act = { name: 'fall', until: 0, data: { thrown: fast }, then: null };
      setAction('fall');
      setFace(fast ? { mouth: 'open', eyes: 'wide', brow: 'up' } : { mouth: 'o', eyes: 'wide' });
    };
    const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    wrap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { wrap.setPointerCapture(e.pointerId); } catch { /* fine */ }
      down(...local(e));
    });
    wrap.addEventListener('pointermove', (e) => move(...local(e), e.movementX, e.movementY));
    wrap.addEventListener('pointerup', release);
    wrap.addEventListener('pointercancel', release);
    wrap.addEventListener('pointerleave', () => { if (!drag) petDist = 0; });

    // ---------------------------------------------------------------- loop
    function frame(t) {
      raf = 0;
      if (destroyed) return;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60;
      last = t;
      if (W > 0) { step(dt); shape(); status(); }
      raf = requestAnimationFrame(frame);
    }
    function resize() {
      const r = stage.getBoundingClientRect();
      W = r.width; H = r.height;
      ground = H - Math.max(4, H * 0.02);
      b.x = clamp(b.x || W * (cfg._seat === 1 ? 0.62 : cfg._seat === 0 ? 0.38 : 0.5), b.size / 2, Math.max(b.size / 2, W - b.size / 2));
      place();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    rebuild();
    resize();
    b.x = W * (0.3 + Math.random() * 0.4);
    place();
    setTimeout(() => { if (!destroyed) { say('hello', { force: true }); start('wave', 1800); } }, 500);
    raf = requestAnimationFrame(frame);

    return {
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
        cursor = { x, y, t }; lastCursorSeen = t;
        // Came at it fast: startled.
        if (prev && t - prev.t < 120 && act.name !== 'sleep') {
          const v = Math.hypot(x - prev.x, y - prev.y) / Math.max(0.016, (t - prev.t) / 1000);
          const near = Math.hypot(x - b.x, y - (petTop() + b.size / 2)) < b.size * 0.9;
          if (near && v > 2500 && !['surprised', 'angry', 'dangle', 'fall'].includes(act.name)) { puff('bang', 1); say('poke'); start('surprised', 700, () => start('look', 1500)); }
        }
        // Moving across the pet without a button: petting.
        const over = Math.abs(x - b.x) < b.size * 0.45 && y > petTop() && y < petTop() + b.size;
        if (over && prev && t - prev.t < 200) stroke(Math.hypot(x - prev.x, y - prev.y));
        // Back after a long absence: a wave.
        if (prev == null || t - prev.t > 60000) { if (act.name !== 'sleep' && chance(60)) { say('hello'); start('wave', 1500); } }
      },
      // Touch from the panel's stream, in stage px. touchStart returns whether
      // the contact landed on the pet (and so belongs to it until it ends).
      touchStart(x, y) { if (!this.hitTest(x, y)) return false; down(x, y); return true; },
      touchMove(x, y, dx, dy) { move(x, y, dx, dy); },
      touchEnd() { release(); },
      hitTest(x, y) { return !b.hidden && Math.abs(x - b.x) < b.size * 0.5 && y > petTop() - 4 && y < petTop() + b.size + 4; },
      command(name, arg) {
        touched();
        switch (name) {
          case 'treat': return giveTreat(arg);
          case 'ball': return throwBall(arg);
          case 'pet': stats.pets++; mood.fun = clamp(mood.fun + 10, 0, 100); mood.temper = clamp(mood.temper - 25, 0, 100); puff('heart', 3, { gap: 140 }); say('love', { force: true }); if (!wakeUp(false)) start('love', 2400); return undefined;
          case 'dance': if (!wakeUp(false)) { say('dance', { force: true }); start('dance', 8000); } return undefined;
          case 'special': if (!wakeUp(false)) special(); return undefined;
          case 'move': if (!wakeUp(false)) signature(arg); return undefined;
          case 'outfit': if (!wakeUp(false)) changeOutfit(arg); return undefined;
          // For a combo's director (two pets acting together).
          case 'direct': directed = !!arg; if (!directed && act.name === 'idle') act.until = 1; return undefined;
          case 'walk': if (!wakeUp(false)) start('walkTo', 0, null, { target: clamp(Number(arg), b.size * 0.6, W - b.size * 0.6) }); return undefined;
          case 'run': if (!wakeUp(false)) start('runTo', 0, null, { target: clamp(Number(arg), b.size * 0.6, W - b.size * 0.6) }); return undefined;
          case 'face': b.facing = Number(arg) < b.x ? -1 : 1; place(); return undefined;
          case 'emote': {
            if (wakeUp(false)) return undefined;
            const ms = { love: 2400, happy: 1200, angry: 1800, surprised: 900, dizzy: 1600, sit: 3000, look: 1500, dance: 5000, sing: 5000, pose: 2000 }[arg] || 1200;
            if (arg === 'love') puff('heart', 3, { gap: 140, always: true });
            if (arg === 'dance' || arg === 'sing') puff('note', 4, { gap: 300, always: true });
            return start(arg in { love: 1, happy: 1, angry: 1, surprised: 1, dizzy: 1, sit: 1, look: 1, dance: 1, sing: 1, pose: 1 } ? arg : 'happy', ms);
          }
          case 'fx': if (arg && arg.kind) puff(arg.kind, arg.n || 1, { x: arg.x != null ? arg.x : b.x, y: petTop() + b.size * (arg.fy != null ? arg.fy : 0.3), dx: arg.dx, gap: arg.gap, always: true }); return undefined;
          case 'line': if (arg) { bubble.textContent = String(arg).slice(0, 80); bubble.classList.toggle('angry', false); bubble.classList.remove('show'); void bubble.offsetWidth; bubble.classList.add('show'); bubbleUntil = now() + 3200; } return undefined;          case 'sleep': say('sleep', { force: true }); return start('yawn', 1600, () => start('sleep', 120000));
          case 'wake': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1500); } return undefined;
          case 'hello': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1800); } return undefined;
          case 'come': if (!wakeUp(false)) start('runTo', 0, null, { target: arg != null ? arg : W / 2 }); return undefined;
          case 'trick': if (!wakeUp(false)) { stats.tricks++; const k = pick(['flip', 'pose', 'spin', 'special']); if (k === 'flip') backflip(); else if (k === 'pose') { say('pose', { force: true }); puff('spark', 4, { gap: 100 }); start('pose', 2200); } else if (k === 'spin') start('roll', 1400, () => start('happy', 900), { vx: 0 }); else special(); } return undefined;
          case 'hide': if (!wakeUp(false)) hideSeek(); return undefined;
          case 'zoomies': if (!wakeUp(false)) { say('zoomies', { force: true }); zoomies(5); } return undefined;
          case 'sing': if (!wakeUp(false)) { say('sing', { force: true }); start('sing', 6000); } return undefined;
          case 'say': bubble.textContent = String(arg || '').slice(0, 80); bubble.classList.add('show'); bubbleUntil = now() + 3000; return undefined;
          default: return undefined;
        }
      },
      signal(kind, data) {
        if (kind === 'playing') { const was = signals.playing; signals.playing = !!data; if (!was && data && cfg.reactMusic && act.name !== 'sleep' && chance(60)) { say('dance'); start('dance', rand(6000, 12000)); } }
        if (kind === 'temp') { const hot = Number(data) >= (Number(cfg.heatC) || 85); if (hot && !signals.hot && cfg.reactHeat && act.name !== 'sleep') { say('hot', { force: true }); start('sweat', 5000); } signals.hot = hot; }
        if (kind === 'notify' && act.name !== 'sleep') { say('notify'); start('surprised', 700, () => start('look', 1400)); }
      },
      state() { return { mood: { ...mood }, stats: { ...stats } }; },
      bubbleBox,
      setBubbleNudge(dx, dy) { nudge = { dx: dx || 0, dy: dy || 0 }; },
      where() { return { x: b.x, size: b.size, facing: b.facing, act: act.name, asleep: act.name === 'sleep', hidden: !!b.hidden, airborne: !!b.airborne, held: act.name === 'dangle', directed, outfit, W }; },
      resize,
      destroy() { destroyed = true; timers.forEach(clearTimeout); cancelAnimationFrame(raf); ro.disconnect(); stage.replaceChildren(); },
    };
  }

  root.EdgePetEngine = { create, DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
