// Xenon-Edge Pet page: "Life together": the desk buddy, the photo booth and
// trophies.
// SPDX-License-Identifier: GPL-3.0-or-later

const PET_TROPHIES = [
  ['first-treat', 'First snack', 'fa-solid fa-cookie-bite', (s) => s.treats, 1],
  ['foodie', 'Foodie', 'fa-solid fa-burger', (s) => s.treats, 25],
  ['gourmet', 'Gourmet', 'fa-solid fa-utensils', (s) => s.treats, 100],
  ['first-pet', 'Hello friend', 'fa-solid fa-hand-holding-heart', (s) => s.pets, 1],
  ['cuddly', 'Cuddle buddy', 'fa-solid fa-heart', (s) => s.pets, 50],
  ['soulmate', 'Soulmates', 'fa-solid fa-heart-circle-check', (s) => s.pets, 300],
  ['fetch', 'Good catch', 'fa-solid fa-baseball', (s) => s.balls, 10],
  ['flyer', 'Frequent flyer', 'fa-solid fa-plane', (s) => s.throws, 10],
  ['detective', 'Detective', 'fa-solid fa-magnifying-glass', (s) => s.found, 5],
  ['sleepy', 'Sleepyhead', 'fa-solid fa-bed', (s) => s.naps, 25],
  ['show', 'Showstopper', 'fa-solid fa-wand-magic-sparkles', (s) => s.specials, 20],
  ['tricks', 'Trickster', 'fa-solid fa-star', (s) => s.tricks, 10],
  ['poker', 'Annoying!', 'fa-solid fa-hand-point-up', (s) => s.pokes, 50],
  ['week', 'One week', 'fa-solid fa-calendar-week', (s) => (Date.now() - (s.born || Date.now())) / 86400000, 7],
  ['month', 'One month', 'fa-solid fa-calendar', (s) => (Date.now() - (s.born || Date.now())) / 86400000, 30],
  ['year', 'One year', 'fa-solid fa-cake-candles', (s) => (Date.now() - (s.born || Date.now())) / 86400000, 365],
];

function petTrophies(s) {
  return PET_TROPHIES.map(([id, name, icon, val, goal]) => ({ id, name, icon, goal, have: Math.min(goal, Math.floor(Number(val(s || {})) || 0)) }));
}

function petTrophyCard() {
  const grid = el('div', { class: 'petp-trophies' });
  const head = el('span', { class: 'petp-label' }, 'Trophies');
  const draw = () => {
    const s = (petUi.status && petUi.status.stats) || {};
    const list = petTrophies(s), won = list.filter((t) => t.have >= t.goal).length;
    const key = list.map((t) => t.have).join(',');
    if (grid.dataset.key === key) return;
    grid.dataset.key = key;
    head.textContent = `Trophies · ${won} of ${list.length}`;
    grid.replaceChildren(...list.map((t) => {
      const ok = t.have >= t.goal;
      return el('div', { class: `petp-trophy${ok ? ' won' : ''}`, title: ok ? `${t.name}: won` : `${t.name}: ${t.have} of ${t.goal}` },
        el('i', { class: t.icon }), el('b', {}, t.name),
        el('div', { class: 'petp-trophy-bar' }, el('span', { style: `width:${Math.round((t.have / t.goal) * 100)}%` })),
        el('small', {}, ok ? 'Won' : `${t.have}/${t.goal}`));
    }));
  };
  petUi.drawTrophies = draw;
  draw();
  return el('div', { class: 'card petp-card' }, el('div', { class: 'card-kicker' }, 'TROPHIES'), head, grid,
    el('div', { class: 'petp-hint' }, 'Earned by playing together: treats, petting, catching, throwing, hide and seek, and time.'));
}

function petBuddyCard() {
  const P = window.EdgePet;
  const b = { ...P.BUDDY_DEFAULTS, ...(petUi.cfg.buddy || {}) };
  const setB = (patch) => { petSet({ buddy: { ...b, ...patch } }); Object.assign(b, patch); };
  const every = (label, key, opts, iconCls, kind) => el('div', { class: 'petp-buddy-row' },
    el('i', { class: iconCls }), el('span', { class: 'petp-buddy-l' }, label),
    el('select', { class: 'petp-input', 'aria-label': label, onchange: (e) => setB({ [key]: Number(e.target.value) }) },
      opts.map((m) => el('option', { value: m, selected: Number(b[key]) === m }, m ? `every ${m} min` : 'off'))),
    el('button', { class: 'icon-btn', title: 'Try it now', 'aria-label': `Try ${label}`, onclick: () => petCommand('buddy', kind) }, el('i', { class: 'fa-solid fa-play' })));
  const pomo = el('div', { class: 'petp-buddy-row' },
    el('i', { class: 'fa-solid fa-stopwatch' }), el('span', { class: 'petp-buddy-l' }, 'Pomodoro'),
    el('select', { class: 'petp-input', 'aria-label': 'Pomodoro length', onchange: (e) => { const [w, r] = e.target.value.split('/').map(Number); setB({ work: w, rest: r }); } },
      [[25, 5], [50, 10], [45, 15], [90, 20]].map(([w, r]) => el('option', { value: `${w}/${r}`, selected: b.work === w && b.rest === r }, `${w} min work · ${r} min break`))),
    toggle(!!b.pomodoro, () => { setB({ pomodoro: !b.pomodoro }); petControls(); }));
  return el('div', { class: 'card petp-card' },
    el('div', { class: 'card-kicker' }, 'DESK BUDDY'),
    el('div', { class: 'petp-hint' }, 'Your pet reminds you to look after yourself, and keeps you company through focus sessions.'),
    every('Drink water', 'water', [0, 30, 45, 60, 90, 120], 'fa-solid fa-glass-water', 'water'),
    every('Stretch & posture', 'stretch', [0, 30, 45, 60, 90], 'fa-solid fa-person-walking', 'stretch'),
    every('Rest your eyes', 'eyes', [0, 20, 30, 45, 60], 'fa-regular fa-eye', 'eyes'),
    pomo,
    el('div', { class: 'petp-buddy-row' }, el('i', { class: 'fa-solid fa-calendar-day' }), el('span', { class: 'petp-buddy-l' }, 'Moments', el('small', {}, 'Greetings, weekends, holidays, its birthday')),
      el('div', { class: 'ed-spacer' }), toggle(b.moments !== false, () => { setB({ moments: !(b.moments !== false) }); petControls(); })),
    el('div', { class: 'petp-buddy-row' }, el('i', { class: 'fa-solid fa-moon' }), el('span', { class: 'petp-buddy-l' }, 'Quiet hours'),
      el('select', { class: 'petp-input', 'aria-label': 'Quiet from', onchange: (e) => setB({ quietStart: Number(e.target.value) }) }, Array.from({ length: 24 }, (_, h) => el('option', { value: h, selected: b.quietStart === h }, `${String(h).padStart(2, '0')}:00`))),
      el('span', { class: 'petp-hint' }, 'to'),
      el('select', { class: 'petp-input', 'aria-label': 'Quiet until', onchange: (e) => setB({ quietEnd: Number(e.target.value) }) }, Array.from({ length: 24 }, (_, h) => el('option', { value: h, selected: b.quietEnd === h }, `${String(h).padStart(2, '0')}:00`)))));
}

function petPhotoCard() {
  const shots = petUi.photos || (petUi.photos = []);
  const strip = el('div', { class: 'petp-photos' });
  const msg = el('div', { class: 'petp-hint' }, 'Everyone on the panel looks at the camera and poses; the photo goes to Pictures › Xenon-Edge.');
  const drawStrip = () => strip.replaceChildren(...shots.slice(-6).reverse().map((p) => el('button', { class: 'petp-photo', title: 'Show in folder', onclick: () => api.petPhotoShow(p.file) }, el('img', { src: p.thumb, alt: 'Pet photo' }))));
  const take = async () => {
    btn.disabled = true; msg.textContent = '3… 2… 1…';
    try {
      const r = await api.petPhoto();
      if (!r || r.error) throw new Error((r && r.error) || 'Could not take the photo.');
      const load = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
      const [bg, fg] = await Promise.all([load(r.bg), load(r.fg)]);
      const base = bg || fg; if (!base) throw new Error('Nothing to capture.');
      const pad = Math.round(base.width * 0.012), foot = Math.round(base.height * 0.11);
      const c = document.createElement('canvas'); c.width = base.width + pad * 2; c.height = base.height + pad * 2 + foot;
      const g = c.getContext('2d');
      g.fillStyle = '#F7F4EE'; g.fillRect(0, 0, c.width, c.height);
      if (bg) g.drawImage(bg, pad, pad); else { const gr = g.createLinearGradient(0, pad, 0, pad + base.height); gr.addColorStop(0, '#1B1F2A'); gr.addColorStop(1, '#0D0F14'); g.fillStyle = gr; g.fillRect(pad, pad, base.width, base.height); }
      if (fg) g.drawImage(fg, pad, pad, base.width, base.height);
      g.fillStyle = '#3A3530'; g.font = `600 ${Math.round(foot * 0.38)}px 'IBM Plex Sans', sans-serif`; g.textBaseline = 'middle';
      const P = window.EdgePet, cfg = petUi.cfg, combo = cfg.combo && P.COMBO_BY_ID[cfg.combo];
      const who = combo ? combo.cast.map((id) => P.CHARACTERS[id].name).join(' & ') : (cfg.name || (P.CHARACTERS[cfg.character] || {}).name || 'My pet');
      g.fillText(who, pad * 2, pad * 2 + base.height + foot / 2);
      g.textAlign = 'right'; g.fillStyle = '#8A8178'; g.font = `500 ${Math.round(foot * 0.28)}px 'IBM Plex Sans', sans-serif`;
      g.fillText(`Xenon-Edge · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`, c.width - pad * 2, pad * 2 + base.height + foot / 2);
      const url = c.toDataURL('image/png');
      const saved = await api.petPhotoSave(url);
      if (!saved || !saved.file) throw new Error('Could not save the photo.');
      const t = document.createElement('canvas'); t.width = 320; t.height = Math.round(320 * c.height / c.width); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
      shots.push({ file: saved.file, thumb: t.toDataURL('image/jpeg', 0.8) });
      msg.textContent = `Saved: ${saved.file.split('/').slice(-2).join('/')}`;
      drawStrip();
    } catch (e) { msg.textContent = e.message; }
    btn.disabled = false;
  };
  const btn = UI.Btn('Take a photo', { primary: true, icon: 'fa-solid fa-camera', onclick: take });
  drawStrip();
  return el('div', { class: 'card petp-card' }, el('div', { class: 'card-kicker' }, 'PHOTO BOOTH'), el('div', { class: 'petp-photo-head' }, btn), msg, strip);
}

function petLifeSection() {
  return [sectionHead('Life together', { note: 'Reminders, photos and trophies.' }),
    el('div', { class: 'petp-life' }, petBuddyCard(), el('div', { class: 'petp-col' }, petPhotoCard(), petTrophyCard()))];
}
