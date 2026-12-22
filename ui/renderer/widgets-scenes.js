// Xenon-Edge widgets (widgets-scenes). SPDX-License-Identifier: GPL-3.0-or-later
//
// Living tiles you can play with. Rain on glass follows the real weather
// (rain, drizzle, snow that settles and melts, thunder, fog, a dry pane) and
// your finger wipes the glass. An aquarium whose fish come to eat where you
// tap, and dart away from a finger. A lava lamp whose wax you can drag and
// warm. Each keeps one canvas across the panel's redraws (persistent), runs
// at most 30 frames a second, slows to a crawl with Reduce motion, and stops
// while the dashboard is hidden or the tile is gone.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h } = K;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ------------------------------------------------------------ engine
  // make(canvas, props) -> { step(dt, t), draw(g, w, h), resize(w, h),
  //   down(x, y), move(x, y), up(), update(ctx) }; coordinates in CSS px.
  function mount(card, props, make, label) {
    const cv = document.createElement('canvas');
    cv.className = 'sc-canvas';
    // Sized by the card, never by its own pixels (no CSS needed for that).
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
    // The canvas is laid over the card, so the card must be positioned. A
    // tile's card already is (it fills its tile); only a bare host is not.
    if (typeof getComputedStyle === 'function' && card.isConnected && getComputedStyle(card).position === 'static') card.style.position = 'relative';
    card.style.overflow = 'hidden';
    card.append(cv);
    let tag = null;
    if (label) { tag = h('div', 'sc-tag'); card.append(tag); }
    const g = cv.getContext && cv.getContext('2d');
    if (!g) return { stop() {}, update() {}, tag };
    const sc = make(props);
    let w = 0, hh = 0, dpr = 1, raf = 0, last = 0, acc = 0, alive = true, gone = 0, held = false;
    function fit() {
      const r = cv.getBoundingClientRect();
      const nw = Math.min(4096, Math.max(1, Math.round(r.width))), nh = Math.min(2048, Math.max(1, Math.round(r.height)));
      dpr = Math.min(2, root.devicePixelRatio || 1);
      if (nw === w && nh === hh) return;
      w = nw; hh = nh;
      cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
      sc.resize(w, hh);
    }
    const slow = () => document.body.classList.contains('reduce-motion') || (root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    function frame(t) {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      if (!cv.isConnected) { if (++gone > 120) stop(); return; }
      gone = 0;
      if (document.hidden) { last = t; return; }
      const dt = Math.min(0.1, (t - (last || t)) / 1000);
      last = t;
      acc += dt;
      const every = slow() ? 0.25 : 1 / 30;
      if (acc < every) return;
      const step = Math.min(0.1, acc);
      acc = 0;
      fit();
      if (!w || !hh) return;
      sc.step(step, t / 1000);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      sc.draw(g, w, hh, t / 1000);
    }
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => { held = true; if (cv.setPointerCapture) try { cv.setPointerCapture(e.pointerId); } catch { /* fine */ } if (sc.down) sc.down(...pos(e)); e.stopPropagation(); });
    cv.addEventListener('pointermove', (e) => { if (held && sc.move) sc.move(...pos(e)); });
    const lift = () => { if (held && sc.up) sc.up(); held = false; };
    cv.addEventListener('pointerup', lift);
    cv.addEventListener('pointercancel', lift);
    cv.addEventListener('click', (e) => e.stopPropagation());
    function stop() { alive = false; cancelAnimationFrame(raf); }
    raf = requestAnimationFrame(frame);
    return { stop, update: (ctx) => sc.update && sc.update(ctx, tag), tag };
  }
  // A scene widget: one card and canvas per tile, rebuilt only when its
  // settings change.
  function scene(def, make) {
    const keyOf = (t) => JSON.stringify(t.props || {});
    W.define({
      ...def, category: 'tools', persistent: true,
      sync(el, raw, ctx) {
        const tile = W.resolveTile ? W.resolveTile(raw) : raw;
        const key = keyOf(tile);
        if (!el._scene || el._scene.key !== key) {
          if (el._unmount) el._unmount();
          const card = h('div', `card w-${def.id} sc-card`);
          if (def.icon) card.dataset.icon = def.icon;
          el.replaceChildren(card);
          const m = mount(card, W.propsOf(W.registry[def.id], tile.props), make, def.tag !== false);
          if (W.personalise) W.personalise(card, tile.props || {});
          el._plugin = def.id;
          el._scene = { key, m };
          el._unmount = () => { m.stop(); el._scene = null; el._unmount = null; };
        }
        el._scene.m.update(ctx);
      },
      render(c, ctx) {
        c.classList.add(`w-${def.id}`, 'sc-card');
        const m = mount(c, ctx.props, make, def.tag !== false);
        m.update(ctx);
      },
    });
  }

  // ------------------------------------------------------------ rain on glass
  const WX = (code) => {
    if (code == null) return 'rain';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
    if ([95, 96, 99].includes(code)) return 'storm';
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return code >= 65 && code !== 80 ? 'heavy' : 'rain';
    if ([51, 53, 55].includes(code)) return 'drizzle';
    if ([45, 48].includes(code)) return 'fog';
    return 'dry';
  };
  const WX_LABEL = { rain: 'Rain', heavy: 'Heavy rain', drizzle: 'Drizzle', snow: 'Snow', storm: 'Thunderstorm', fog: 'Fog', dry: 'Dry' };
  scene({
    id: 'scene-rain', family: 'scenes', name: 'Rain on glass', icon: 'fa-solid fa-cloud-rain',
    desc: 'A rainy window that follows your weather: drizzle, downpours, snow that settles and melts, thunder, fog. Wipe the glass with a finger.',
    size: { min: [2, 1], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'mode', label: 'Weather', type: 'select', default: 'live', options: [['live', 'Follow the real weather'], ['rain', 'Rain'], ['heavy', 'Heavy rain'], ['drizzle', 'Drizzle'], ['snow', 'Snow'], ['storm', 'Thunderstorm'], ['fog', 'Fog'], ['dry', 'Dry glass']] },
      { key: 'city', label: 'City (for the real weather)', type: 'text', default: '' },
      { key: 'night', label: 'Time of day', type: 'select', default: 'auto', options: [['auto', 'Follow the clock'], ['night', 'Always night'], ['day', 'Always day']] },
      { key: 'label', label: 'Show the weather in a corner', type: 'bool', default: true },
    ],
  }, (p) => {
    let w = 0, hh = 0, bg = null, kind = p.mode === 'live' ? 'rain' : p.mode;
    let still = [], rolling = [], flakes = [], snowH = [], flash = 0, wipe = [], fogX = 0, lastBg = '';
    // Drops are drawn for a 300 px tall pane and scale with it.
    const k = () => Math.max(1, hh / 300) * 1.6;
    const wiped = (x, y) => wipe.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r && Math.random() < p.a);
    const night = () => (p.night === 'night' ? true : p.night === 'day' ? false : (new Date().getHours() < 7 || new Date().getHours() >= 19));
    function paintBg() {
      bg = document.createElement('canvas');
      bg.width = w; bg.height = hh;
      const g = bg.getContext('2d');
      const n = night();
      lastBg = `${n}|${kind}`;
      const grd = g.createLinearGradient(0, 0, 0, hh);
      if (n) { grd.addColorStop(0, '#0b1020'); grd.addColorStop(0.6, '#1a1530'); grd.addColorStop(1, '#2a1a2e'); }
      else { grd.addColorStop(0, kind === 'snow' ? '#aeb8c4' : '#5f6f80'); grd.addColorStop(1, kind === 'snow' ? '#d6dbe0' : '#8b97a3'); }
      g.fillStyle = grd; g.fillRect(0, 0, w, hh);
      const lights = n ? ['#ffb347', '#ff6b6b', '#7fd1ff', '#ffe08a', '#c38bff'] : ['#ffffff', '#dfe8f0', '#fff3d6'];
      const count = Math.round((w * hh) / 9000);
      for (let i = 0; i < count; i++) {
        const r = rnd(6, Math.max(10, hh * 0.09));
        const x = rnd(0, w), y = rnd(hh * 0.25, hh);
        const c = lights[i % lights.length];
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, `${c}${n ? '66' : '33'}`); rg.addColorStop(1, `${c}00`);
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
    }
    function seed() {
      const dens = kind === 'heavy' || kind === 'storm' ? 1.6 : kind === 'drizzle' ? 0.8 : kind === 'dry' ? 0.12 : kind === 'snow' || kind === 'fog' ? 0.25 : 1;
      still = Array.from({ length: Math.round(((w * hh) / (700 * k() * k())) * dens) }, () => ({ x: rnd(0, w), y: rnd(0, hh), r: rnd(0.8, 3.2) * k() }));
      rolling = [];
      snowH = new Array(Math.ceil(w / 4) + 1).fill(0);
    }
    function lens(g, x, y, r) {
      const rg = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      rg.addColorStop(0, 'rgba(255,255,255,.55)'); rg.addColorStop(0.45, 'rgba(255,255,255,.08)'); rg.addColorStop(1, 'rgba(0,0,0,.28)');
      g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, r, r * 1.08, 0, 0, TAU); g.fill();
    }
    return {
      resize(nw, nh) { w = nw; hh = nh; paintBg(); seed(); },
      update(ctx, tag) {
        if (p.mode === 'live') {
          const wx = p.city && ctx.extra && ctx.extra.weather ? ctx.extra.weather(p.city, 'c') : null;
          const k = wx && wx.ok ? WX(wx.code) : 'rain';
          if (k !== kind) { kind = k; if (w) { paintBg(); seed(); } }
          if (tag) tag.textContent = p.label ? (wx && wx.ok ? `${WX_LABEL[kind]} · ${wx.place || p.city} ${Math.round(wx.temp)}°` : p.city ? `${p.city}…` : 'Add a city to follow the weather') : '';
        } else if (tag) tag.textContent = p.label ? WX_LABEL[kind] : '';
        if (w && `${night()}|${kind}` !== lastBg) paintBg();
      },
      step(dt) {
        const rain = kind === 'rain' || kind === 'heavy' || kind === 'storm' || kind === 'drizzle';
        const rate = { heavy: 3, storm: 3.4, rain: 1.6, drizzle: 0.6, dry: 0.03, fog: 0.1, snow: 0.04 }[kind] || 1;
        // New drops land on the glass; big ones start to roll.
        for (let i = 0; i < rate * (w / 400) * dt * 30; i++) {
          if (Math.random() < 0.4) { const x = rnd(0, w), y = rnd(0, hh); if (!wiped(x, y)) still.push({ x, y, r: rnd(0.8, rain ? 3.6 : 2.2) * k() }); }
        }
        const cap = Math.round((w * hh) / (300 * k() * k()));
        if (still.length > cap) still.splice(0, still.length - cap);
        if (rain && Math.random() < rate * dt * (w / 600)) rolling.push({ x: rnd(0, w), y: rnd(-20, hh * 0.6), r: rnd(3, 6.5) * k(), v: rnd(20, 60), trail: [] });
        for (const d of rolling) {
          d.v += rnd(-20, 40) * dt; d.v = clamp(d.v, 12, 220) ;
          d.y += d.v * dt; d.x += rnd(-8, 8) * dt;
          d.trail.push([d.x, d.y]); if (d.trail.length > 40) d.trail.shift();
          // A rolling drop swallows the small ones in its way.
          for (let i = still.length - 1; i >= 0; i--) { const s = still[i]; if (Math.abs(s.x - d.x) < d.r && Math.abs(s.y - d.y) < d.r) { still.splice(i, 1); d.r = Math.min(9 * k(), d.r + s.r * 0.08); } }
        }
        rolling = rolling.filter((d) => d.y < hh + 30).slice(-60);
        if (kind === 'snow') {
          if (Math.random() < dt * (w / 30)) flakes.push({ x: rnd(0, w), y: -5, r: rnd(1, 3.4), v: rnd(15, 40), ph: rnd(0, TAU) });
          for (const f of flakes) {
            f.y += f.v * dt; f.ph += dt; f.x += Math.sin(f.ph) * 12 * dt;
            const col = clamp(Math.round(f.x / 4), 0, snowH.length - 1);
            if (f.y >= hh - snowH[col]) { snowH[col] = Math.min(hh * 0.22, snowH[col] + f.r * 0.7); if (snowH[col - 1] !== undefined) snowH[col - 1] += f.r * 0.25; if (snowH[col + 1] !== undefined) snowH[col + 1] += f.r * 0.25; f.dead = true; }
          }
          flakes = flakes.filter((f) => !f.dead && f.y < hh + 10).slice(-500);
        } else flakes = [];
        // Settled snow melts slowly (faster when it is not snowing).
        for (let i = 0; i < snowH.length; i++) snowH[i] = Math.max(0, snowH[i] - dt * (kind === 'snow' ? 0.15 : 3));
        if (kind === 'storm' && Math.random() < dt / 9) flash = 1;
        flash = Math.max(0, flash - dt * 2.5);
        fogX += dt * 12;
        // A wiped streak stays clear for a few seconds, then rain finds it again.
        wipe = wipe.filter((x) => (x.a -= dt * 0.12) > 0).slice(-400);
      },
      draw(g) {
        if (!bg) return;
        g.drawImage(bg, 0, 0, w, hh);
        if (kind === 'fog' || kind === 'drizzle') {
          for (let i = 0; i < 3; i++) {
            const y = hh * (0.3 + i * 0.25);
            const fg = g.createLinearGradient(0, y - 60, 0, y + 60);
            fg.addColorStop(0, 'rgba(220,225,235,0)'); fg.addColorStop(0.5, `rgba(220,225,235,${kind === 'fog' ? 0.16 : 0.07})`); fg.addColorStop(1, 'rgba(220,225,235,0)');
            g.fillStyle = fg; g.fillRect(((fogX * (i + 1)) % (w * 2)) - w, y - 60, w * 2, 120);
          }
        }
        // Condensation, cleared where the glass was wiped.
        g.fillStyle = kind === 'snow' ? 'rgba(235,240,248,.10)' : 'rgba(200,210,225,.07)';
        g.fillRect(0, 0, w, hh);
        // Where a finger wiped, the mist is gone and the lights are sharp.
        if (wipe.length) {
          g.save();
          g.beginPath();
          for (const p of wipe) { g.moveTo(p.x + p.r, p.y); g.arc(p.x, p.y, p.r, 0, TAU); }
          g.clip();
          g.drawImage(bg, 0, 0, w, hh);
          g.fillStyle = 'rgba(255,255,255,.03)'; g.fillRect(0, 0, w, hh);
          g.restore();
        }
        for (const s of still) lens(g, s.x, s.y, s.r);
        for (const d of rolling) {
          if (d.trail.length > 1) {
            g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = d.r * 0.9; g.lineCap = 'round';
            g.beginPath(); g.moveTo(d.trail[0][0], d.trail[0][1]);
            for (const [x, y] of d.trail) g.lineTo(x, y);
            g.stroke();
          }
          lens(g, d.x, d.y, d.r);
        }
        if (flakes.length) {
          g.fillStyle = 'rgba(255,255,255,.9)';
          for (const f of flakes) { g.beginPath(); g.arc(f.x, f.y, f.r, 0, TAU); g.fill(); }
        }
        if (snowH.some((v) => v > 0.5)) {
          const sg = g.createLinearGradient(0, hh - hh * 0.22, 0, hh);
          sg.addColorStop(0, 'rgba(255,255,255,.95)'); sg.addColorStop(1, 'rgba(225,232,242,.95)');
          g.fillStyle = sg; g.beginPath(); g.moveTo(0, hh);
          snowH.forEach((v, i) => g.lineTo(i * 4, hh - v));
          g.lineTo(w, hh); g.closePath(); g.fill();
        }
        if (flash > 0) { g.fillStyle = `rgba(235,240,255,${flash * 0.55})`; g.fillRect(0, 0, w, hh); }
      },
      down(x, y) { this.move(x, y); },
      move(x, y) {
        const R = Math.max(18, hh * 0.08);
        wipe.push({ x, y, r: R, a: 1 });
        still = still.filter((s) => (s.x - x) ** 2 + (s.y - y) ** 2 > R * R);
        rolling = rolling.filter((d) => (d.x - x) ** 2 + (d.y - y) ** 2 > R * R);
        for (let i = 0; i < snowH.length; i++) if (Math.abs(i * 4 - x) < R && y > hh - snowH[i] - R) snowH[i] = Math.max(0, snowH[i] - 6);
      },
    };
  });

  // ------------------------------------------------------------ aquarium
  const FISH = [['#ff7a2f', '#fff1e6'], ['#ffd23f', '#ff6b35'], ['#f4f4f4', '#e63946'], ['#4cc9f0', '#3a0ca3'], ['#ff5d8f', '#ffd6e0'], ['#80ed99', '#22577a'], ['#f8961e', '#277da1']];
  scene({
    id: 'scene-aquarium', family: 'scenes', name: 'Aquarium', icon: 'fa-solid fa-fish',
    desc: 'Koi and tropical fish in a planted tank with light rays and bubbles. Tap to drop food and they come to eat; a finger makes them dart away.',
    size: { min: [2, 1], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'fish', label: 'Fish', type: 'number', default: 7, min: 1, max: 20 },
      { key: 'water', label: 'Water', type: 'select', default: 'reef', options: [['reef', 'Reef blue'], ['pond', 'Green pond'], ['night', 'Night tank']] },
      { key: 'plants', label: 'Plants', type: 'bool', default: true },
    ],
    tag: false,
  }, (p) => {
    let w = 0, hh = 0, fish = [], food = [], bubbles = [], plants = [], t0 = 0;
    const WATER = { reef: ['#0a4c6e', '#06283d', '#0b1b2b'], pond: ['#2f5d3a', '#1b3b2a', '#0f2418'], night: ['#0d1b3a', '#070f22', '#03070f'] }[p.water] || ['#0a4c6e', '#06283d', '#0b1b2b'];
    function spawn(i) {
      const [c1, c2] = FISH[i % FISH.length];
      const size = rnd(0.7, 1.3) * Math.max(10, hh * 0.07);
      return { x: rnd(size, w - size), y: rnd(hh * 0.15, hh * 0.75), vx: rnd(-30, 30) || 10, vy: 0, size, c1, c2, ph: rnd(0, TAU), tx: rnd(0, w), ty: rnd(hh * 0.15, hh * 0.75), face: 1, grow: 0, boost: 0 };
    }
    return {
      resize(nw, nh) {
        w = nw; hh = nh;
        fish = Array.from({ length: clamp(Math.round(p.fish), 1, 20) }, (_, i) => spawn(i));
        plants = p.plants ? Array.from({ length: Math.round(w / 70) + 2 }, () => ({ x: rnd(0, w), hgt: rnd(0.25, 0.6) * hh, ph: rnd(0, TAU), c: Math.random() < 0.5 ? '#2d6a4f' : '#40916c' })) : [];
      },
      step(dt, t) {
        t0 = t;
        for (const f of fish) {
          // Nearest food wins; otherwise wander to a new spot now and then.
          let tgt = null, best = Infinity;
          for (const fd of food) { const d = (fd.x - f.x) ** 2 + (fd.y - f.y) ** 2; if (d < best) { best = d; tgt = fd; } }
          if (tgt) { f.tx = tgt.x; f.ty = tgt.y; } else if (Math.hypot(f.tx - f.x, f.ty - f.y) < 20 || Math.random() < dt * 0.15) { f.tx = rnd(f.size, w - f.size); f.ty = rnd(hh * 0.12, hh * 0.78); }
          const dx = f.tx - f.x, dy = f.ty - f.y, d = Math.hypot(dx, dy) || 1;
          const speed = (tgt ? 90 : 35) * (1 + f.boost * 3) * (f.size / 20 + 0.6);
          f.vx += ((dx / d) * speed - f.vx) * dt * 1.6;
          f.vy += ((dy / d) * speed * 0.6 - f.vy) * dt * 1.6;
          f.x = clamp(f.x + f.vx * dt, f.size, w - f.size);
          f.y = clamp(f.y + f.vy * dt, f.size * 0.6, hh * 0.86);
          f.face += ((f.vx >= 0 ? 1 : -1) - f.face) * dt * 5;
          f.ph += dt * (4 + Math.abs(f.vx) / 12);
          f.boost = Math.max(0, f.boost - dt);
          f.grow = Math.max(0, f.grow - dt * 1.5);
          if (tgt && best < (f.size * 0.8) ** 2) { tgt.eaten = true; f.grow = 1; }
        }
        food = food.filter((fd) => !fd.eaten && (fd.y < hh * 0.88 || (fd.rest = (fd.rest || 0) + dt) < 12));
        for (const fd of food) if (fd.y < hh * 0.88) fd.y += 18 * dt;
        if (Math.random() < dt * 2) bubbles.push({ x: rnd(w * 0.05, w * 0.95), y: hh, r: rnd(1.5, 4), v: rnd(30, 70) });
        for (const b of bubbles) { b.y -= b.v * dt; b.x += Math.sin(b.y / 14) * 0.4; }
        bubbles = bubbles.filter((b) => b.y > -10).slice(-80);
      },
      draw(g) {
        const wg = g.createLinearGradient(0, 0, 0, hh);
        wg.addColorStop(0, WATER[0]); wg.addColorStop(0.6, WATER[1]); wg.addColorStop(1, WATER[2]);
        g.fillStyle = wg; g.fillRect(0, 0, w, hh);
        // Light rays from the surface.
        g.save(); g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) {
          const x = ((i + 0.5) / 5) * w + Math.sin(t0 * 0.3 + i) * w * 0.05;
          const rg = g.createLinearGradient(0, 0, 0, hh * 0.9);
          rg.addColorStop(0, 'rgba(180,230,255,.10)'); rg.addColorStop(1, 'rgba(180,230,255,0)');
          g.fillStyle = rg; g.beginPath(); g.moveTo(x - 20, 0); g.lineTo(x + 30, 0); g.lineTo(x + 110, hh); g.lineTo(x + 10, hh); g.fill();
        }
        g.restore();
        // Sand.
        g.fillStyle = p.water === 'pond' ? '#3b3122' : '#c2a878';
        g.beginPath(); g.moveTo(0, hh);
        for (let x = 0; x <= w; x += 20) g.lineTo(x, hh * 0.9 + Math.sin(x / 70) * hh * 0.025);
        g.lineTo(w, hh); g.fill();
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, hh * 0.93, w, hh * 0.07);
        for (const pl of plants) {
          g.strokeStyle = pl.c; g.lineWidth = Math.max(3, hh * 0.012); g.lineCap = 'round';
          for (let k = -1; k <= 1; k++) {
            g.beginPath(); g.moveTo(pl.x + k * 6, hh * 0.92);
            const sway = Math.sin(t0 * 0.9 + pl.ph + k) * 18;
            g.bezierCurveTo(pl.x + k * 6 + sway, hh * 0.92 - pl.hgt * 0.4, pl.x + k * 10 - sway, hh * 0.92 - pl.hgt * 0.7, pl.x + k * 14 + sway * 1.4, hh * 0.92 - pl.hgt * (1 - Math.abs(k) * 0.2));
            g.stroke();
          }
        }
        g.fillStyle = '#a7743a';
        for (const fd of food) { g.beginPath(); g.arc(fd.x, fd.y, 2.6, 0, TAU); g.fill(); }
        for (const f of fish) {
          const s = f.size * (1 + f.grow * 0.12);
          g.save(); g.translate(f.x, f.y); g.scale(f.face || 0.01, 1);
          const wag = Math.sin(f.ph) * 0.45;
          // Tail.
          g.fillStyle = f.c2;
          g.beginPath(); g.moveTo(-s * 0.8, 0); g.lineTo(-s * 1.55, -s * 0.55 + wag * s * 0.4); g.lineTo(-s * 1.35, wag * s * 0.2); g.lineTo(-s * 1.55, s * 0.55 + wag * s * 0.4); g.closePath(); g.fill();
          // Body.
          const bg2 = g.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
          bg2.addColorStop(0, f.c1); bg2.addColorStop(1, f.c2);
          g.fillStyle = bg2; g.beginPath(); g.ellipse(0, 0, s, s * 0.48, 0, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(s * 0.1, -s * 0.18, s * 0.6, s * 0.14, 0, 0, TAU); g.fill();
          // Fin and eye.
          g.fillStyle = f.c2; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(-s * 0.1, -s * 0.42); g.quadraticCurveTo(s * 0.1, -s * 0.95, s * 0.35, -s * 0.4); g.fill(); g.globalAlpha = 1;
          g.fillStyle = '#fff'; g.beginPath(); g.arc(s * 0.6, -s * 0.1, s * 0.12, 0, TAU); g.fill();
          g.fillStyle = '#111'; g.beginPath(); g.arc(s * 0.63, -s * 0.1, s * 0.065, 0, TAU); g.fill();
          g.restore();
        }
        g.strokeStyle = 'rgba(220,245,255,.6)'; g.lineWidth = 1;
        for (const b of bubbles) { g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.stroke(); }
      },
      down(x, y) {
        // A finger on a fish scares it; anywhere else drops food.
        const hit = fish.find((f) => (f.x - x) ** 2 + (f.y - y) ** 2 < (f.size * 1.2) ** 2);
        if (hit) { hit.boost = 1; hit.tx = clamp(hit.x + (hit.x > x ? 1 : -1) * w * 0.4, hit.size, w - hit.size); hit.ty = rnd(hh * 0.15, hh * 0.8); return; }
        for (let i = 0; i < 5; i++) food.push({ x: x + rnd(-14, 14), y: Math.max(4, y + rnd(-6, 6)) });
        food = food.slice(-40);
      },
    };
  });

  // ------------------------------------------------------------ lava lamp
  const WAX = { classic: ['#ff4e1a', '#ffb000', '#3a0a3f', '#12030f'], ocean: ['#16c2ff', '#7af0ff', '#06204a', '#020817'], lime: ['#9cff2e', '#f2ff7a', '#0d3a24', '#04140c'], pink: ['#ff3d8b', '#ffb3d1', '#2b0a3d', '#0d0414'], violet: ['#9b5cff', '#ffd1ff', '#120a33', '#05030f'] };
  scene({
    id: 'scene-lava', family: 'scenes', name: 'Lava lamp', icon: 'fa-solid fa-flask',
    desc: 'Warm wax rising, cooling and sinking, blobs merging and splitting. Drag a blob around; tap to warm one so it rises.',
    size: { min: [1, 1], def: [3, 3], max: [16, 6] },
    props: [
      { key: 'colors', label: 'Colours', type: 'select', default: 'classic', options: [['classic', 'Classic orange'], ['ocean', 'Ocean'], ['lime', 'Lime'], ['pink', 'Pink'], ['violet', 'Violet']] },
      { key: 'blobs', label: 'Blobs', type: 'number', default: 7, min: 3, max: 14 },
      { key: 'speed', label: 'Speed', type: 'select', default: '1', options: [['0.5', 'Slow'], ['1', 'Normal'], ['1.8', 'Lively']] },
    ],
    tag: false,
  }, (p) => {
    const [c1, c2, bgTop, bgBot] = WAX[p.colors] || WAX.classic;
    const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const A = parse(c1), B = parse(c2), D = parse(bgTop), E = parse(bgBot);
    const sp = Number(p.speed) || 1;
    let w = 0, hh = 0, blobs = [], field = null, fw = 0, fh = 0, img = null, drag = null;
    return {
      resize(nw, nh) {
        w = nw; hh = nh;
        const scale = Math.max(3, Math.round(Math.max(w, hh) / 320));
        fw = Math.max(16, Math.round(w / scale)); fh = Math.max(16, Math.round(hh / scale));
        field = document.createElement('canvas'); field.width = fw; field.height = fh;
        img = field.getContext('2d').createImageData(fw, fh);
        const base = Math.min(w, hh);
        blobs = Array.from({ length: clamp(Math.round(p.blobs), 3, 14) }, () => ({ x: rnd(0.2, 0.8) * w, y: rnd(0.2, 0.95) * hh, vx: 0, vy: 0, r: rnd(0.11, 0.2) * base, temp: Math.random() }));
      },
      step(dt) {
        for (const b of blobs) {
          if (drag && drag.b === b) { b.vx = (drag.x - b.x) * 6; b.vy = (drag.y - b.y) * 6; b.x += b.vx * dt; b.y += b.vy * dt; continue; }
          // Warm at the bottom, cool at the top; warm wax rises.
          const yf = b.y / hh;
          b.temp += ((yf > 0.85 ? 1 : yf < 0.18 ? -1 : -0.08) * 0.18) * dt * sp;
          b.temp = clamp(b.temp, 0, 1);
          b.vy += (-(b.temp - 0.5) * 60 * sp - b.vy * 0.6) * dt;
          b.vx += (rnd(-8, 8) - b.vx * 0.8) * dt;
          b.x = clamp(b.x + b.vx * dt, b.r * 0.6, w - b.r * 0.6);
          b.y = clamp(b.y + b.vy * dt, b.r * 0.4, hh - b.r * 0.3);
        }
      },
      draw(g) {
        const data = img.data;
        const sx = w / fw, sy = hh / fh;
        for (let j = 0; j < fh; j++) {
          const yy = (j + 0.5) * sy;
          const tb = j / fh;
          for (let i = 0; i < fw; i++) {
            const xx = (i + 0.5) * sx;
            let s = 0;
            for (const b of blobs) { const dx = xx - b.x, dy = yy - b.y; const q = (b.r * b.r) / (dx * dx + dy * dy + 1); s += q * q; }
            const o = (j * fw + i) * 4;
            // Inside the wax: hot in the core, a soft edge over a narrow band.
            const edge = clamp((s - 0.8) / 0.4, 0, 1);
            const core = clamp((s - 1) / 6, 0, 1);
            const wax = [A[0] + (B[0] - A[0]) * core, A[1] + (B[1] - A[1]) * core, A[2] + (B[2] - A[2]) * core];
            const glow = clamp(s / 0.8, 0, 1) * 0.28;
            const bgc = [D[0] + (E[0] - D[0]) * tb, D[1] + (E[1] - D[1]) * tb, D[2] + (E[2] - D[2]) * tb];
            const lit = [bgc[0] + (A[0] - bgc[0]) * glow, bgc[1] + (A[1] - bgc[1]) * glow, bgc[2] + (A[2] - bgc[2]) * glow];
            data[o] = lit[0] + (wax[0] - lit[0]) * edge; data[o + 1] = lit[1] + (wax[1] - lit[1]) * edge; data[o + 2] = lit[2] + (wax[2] - lit[2]) * edge;
            data[o + 3] = 255;
          }
        }
        field.getContext('2d').putImageData(img, 0, 0);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(field, 0, 0, w, hh);
        // The lamp's light from below.
        const lg = g.createRadialGradient(w / 2, hh * 1.1, 0, w / 2, hh * 1.1, hh * 0.9);
        lg.addColorStop(0, `rgba(${A.join(',')},.22)`); lg.addColorStop(1, `rgba(${A.join(',')},0)`);
        g.fillStyle = lg; g.fillRect(0, 0, w, hh);
      },
      down(x, y) {
        let best = null, bd = Infinity;
        for (const b of blobs) { const d = Math.hypot(b.x - x, b.y - y) - b.r; if (d < bd) { bd = d; best = b; } }
        if (best && bd < best.r * 1.5) { drag = { b: best, x, y, moved: false, sx: x, sy: y }; }
      },
      move(x, y) { if (drag) { drag.x = x; drag.y = y; if (Math.hypot(x - drag.sx, y - drag.sy) > 6) drag.moved = true; } },
      up() { if (drag && !drag.moved) { drag.b.temp = 1; drag.b.vy = -40; } drag = null; },
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);
