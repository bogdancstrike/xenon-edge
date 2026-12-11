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
    bubbles: true, bubbleSize: 15, nightSleep: true, sleepFrom: '23:00', sleepTo: '07:00',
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
    let svg = null;
    let W = 0, H = 0, ground = 0;
    let destroyed = false;
    let raf = 0, last = 0;

    // Body
    const b = { x: 0, y: 0, vx: 0, vy: 0, facing: 1, airborne: false, hidden: false, size: 110 };
    // Mind: 0..100
    const mood = { energy: 80, fullness: 70, fun: 65, temper: 0 };
    const stats = { pets: 0, pokes: 0, treats: 0, throws: 0, naps: 0, balls: 0, specials: 0, born: Date.now() };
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

    function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }

    // ---------------------------------------------------------------- looks
    function charId() { return P.CHARACTERS[cfg.character] ? cfg.character : 'mochi'; }
    function rebuild() {
      const id = charId();
      const ch = P.CHARACTERS[id];
      const accessory = cfg.accessory === 'auto' ? (ch.accessory || 'none') : cfg.accessory;
      flip.innerHTML = P.svgFor(id, accessory);
      svg = flip.firstElementChild;
      const pal = P.paletteFor(id, cfg);
      for (const k of ['c1', 'c2', 'c3']) svg.style.setProperty(`--${k}`, pal[k]);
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
      const id = charId();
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
      const voice = P.CHARACTERS[charId()].voice || '';
      bubble.textContent = pick(pool).replace('{voice}', voice).replace('{name}', cfg.name || P.CHARACTERS[charId()].name);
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
        const p = el('div', `pfx pfx-${kind}`);
        p.textContent = { z: 'z', heart: '♥', note: pick(['♪', '♫']), spark: '✦', bang: '!', q: '?', star: '★', fire: '', flame: '', slash: '' }[kind] || '';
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
      const a = m(cfg.sleepFrom), z = m(cfg.sleepTo);
      return a <= z ? t >= a && t < z : t >= a || t < z;
    }
    function walkTarget() {
      const margin = b.size * 0.6;
      let x = rand(margin, W - margin);
      if (Math.abs(x - b.x) < b.size) x = clamp(b.x + (Math.random() < 0.5 ? -1 : 1) * rand(b.size, b.size * 3), margin, W - margin);
      return x;
    }
    function choose() {
      const t = now();
      // Needs first.
      if (inNight() && mood.energy < 85 && chance(70)) return start('yawn', 1600, () => start('sleep', rand(60000, 240000)));
      if (mood.energy < 18) return start('yawn', 1600, () => start('sleep', rand(40000, 120000)));
      if (mood.temper > 60) return chance(50) ? start('sulk', 0, null, { target: walkTarget() }) : start('angry', 2200);
      if (signals.hot && cfg.reactHeat && chance(45)) { say('hot'); return start('sweat', 5000); }
      if (signals.playing && cfg.reactMusic && t > musicDanceAt && chance(35 + cfg.playful * 0.3)) { musicDanceAt = t + 25000; say('dance'); return start('dance', rand(5000, 12000)); }
      if (mood.fullness < 22 && chance(40)) { say('hungry', { force: true }); return start('sit', 3500, null, { mood: { mouth: 'frown', brow: 'sad' } }); }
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
        case 'chat': say(chance(50) ? 'idle' : mood.fun > 60 ? 'love' : 'idle'); return start('idle', rand(2000, 4000));
        default: return start('idle', rand(2000, 5000));
      }
    }
    function start(name, ms, then, data) {
      act = { name, until: ms ? now() + ms : 0, then: then || null, data: data || {}, began: now() };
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
      const id = charId();
      const kind = P.CHARACTERS[id].special;
      if (chance(60)) say('special', { force: true });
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
      return start('happy', 1500);
    }
    function jump(vx, vy) { b.vx = vx; b.vy = vy; b.airborne = true; }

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
    function place() {
      wrap.style.transform = `translate(${(b.x - b.size / 2).toFixed(1)}px, ${petTop().toFixed(1)}px)`;
      flip.classList.toggle('left', b.facing < 0);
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
      mood.energy = clamp(mood.energy + dt * (asleep ? 1.1 : -(0.045 + (['runTo', 'chase', 'dance'].includes(act.name) ? 0.25 : 0))), 0, 100);
      mood.fullness = clamp(mood.fullness - dt * 0.025, 0, 100);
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
      if (b.airborne || b.y > 0) {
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
        if (moveToward(tgt, speedFor(a.name), dt)) {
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
      } else if (a.until && t >= a.until) finish();
      else if (!a.until && a.name === 'idle') finish();

      // Little things.
      if (a.name === 'sleep' && chance(dt * 45)) puff('z', 1);
      if (a.name === 'dance' && chance(dt * 140)) puff('note', 1);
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
      const n = treat.el; treat = null;
      setTimeout(() => n.remove(), 2200);
      n.style.transition = 'opacity 2s'; n.style.opacity = '0';
      mood.fullness = clamp(mood.fullness + 35, 0, 100); mood.fun = clamp(mood.fun + 6, 0, 100); mood.temper = clamp(mood.temper - 20, 0, 100);
      start('eat', 2400, () => { say('treat', { force: true }); puff('heart', 2); start('happy', 1200); });
    }

    function positionBubble() {
      const bw = bubble.offsetWidth || 80, bh = bubble.offsetHeight || 30;
      const bx = clamp(b.x - bw / 2, 4, W - bw - 4);
      const by = Math.max(4, petTop() - bh - 6);
      const tr = `translate(${bx.toFixed(0)}px, ${by.toFixed(0)}px)`;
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
      opts.onStatus({ mood: { ...mood }, stats: { ...stats }, action: act.name, feeling: feeling(), asleep: act.name === 'sleep' });
    }
    function feeling() {
      if (act.name === 'sleep') return 'Sleeping';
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
      b.x = clamp(b.x || W * 0.5, b.size / 2, Math.max(b.size / 2, W - b.size / 2));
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
        if (old.character !== cfg.character || old.palette !== cfg.palette || old.accessory !== cfg.accessory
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
          case 'sleep': say('sleep', { force: true }); return start('yawn', 1600, () => start('sleep', 120000));
          case 'wake': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1500); } return undefined;
          case 'hello': if (!wakeUp(false)) { say('hello', { force: true }); start('wave', 1800); } return undefined;
          case 'come': if (!wakeUp(false)) start('runTo', 0, null, { target: arg != null ? arg : W / 2 }); return undefined;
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
      resize,
      destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); stage.replaceChildren(); },
    };
  }

  root.EdgePetEngine = { create, DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
