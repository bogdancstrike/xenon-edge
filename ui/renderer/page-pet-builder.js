// Xenon-Edge Pet: the pet builder. Make your own person from parts: hair,
// face, skin, outfit, moves, special, walk, personality and lines. Saved
// pets live with the imported ones (customPets) and export as .edgepet.
// SPDX-License-Identifier: GPL-3.0-or-later

const PB_TABS = [
  ['basics', 'Basics', 'fa-solid fa-id-card'], ['hair', 'Hair', 'fa-solid fa-scissors'], ['face', 'Face', 'fa-regular fa-face-smile'],
  ['body', 'Skin & colours', 'fa-solid fa-palette'], ['outfit', 'Outfit', 'fa-solid fa-shirt'], ['moves', 'Moves', 'fa-solid fa-person-running'],
  ['person', 'Personality', 'fa-solid fa-masks-theater'], ['voice', 'Voice', 'fa-solid fa-comment-dots'],
];
const PB_HAIR_F = { long: 'Long', wavy: 'Waves', pony: 'Ponytail', bob: 'Bob', straight: 'Sleek straight', curly: 'Curls' };
const PB_FRINGE = { centre: 'Centre part', side: 'Side part', bangs: 'Bangs', sleek: 'Slicked back', curly: 'Curly' };
const PB_EARRINGS = { hoop: 'Hoops', big: 'Big hoops', pearl: 'Pearls', drop: 'Drops', none: 'None' };
const PB_HAIR_M = { swept: 'Swept', messy: 'Messy', curly: 'Curly', bun: 'Man bun', buzz: 'Buzz cut' };
const PB_BEARD = { none: 'Clean', stubble: 'Stubble', goatee: 'Goatee', full: 'Full beard' };
const PB_GAITS = { trot: 'Easy walk', strut: 'Strut', sway: 'Sway', glide: 'Glide', bounce: 'Bouncy', skip: 'Skip', march: 'March', sneak: 'Sneak', stomp: 'Stomp', prance: 'Prance', hop: 'Hop' };

function pbBlank(gender) {
  const f = gender !== 'm';
  return {
    format: 'xenon-edge-pet', built: true, version: 1, id: '', name: f ? 'Nova' : 'Max', kind: f ? 'Friend' : 'Buddy', gender: f ? 'f' : 'm',
    blurb: '', look: f ? { hair: 'long', fringe: 'side', earrings: 'hoop', lips: '', freckles: false, mole: false, necklace: true } : { hair: 'swept', beard: 'none', glasses: '', earring: false },
    colors: { hair: f ? '#6B4A33' : '#3A2419', skin: '#F4D6C4', accent: '#2B3242' }, iris: '#6B4A2A',
    outfit: '', moves: f ? ['wink', 'twirl', 'pose', 'peace', 'kiss', 'hairflip'] : ['peace', 'flex', 'salute', 'bow', 'wink', 'moonwalk'],
    special: f ? 'catwalk' : 'superhop', gait: f ? 'sway' : 'trot', wardrobeRate: f ? 4 : 2,
    traits: { playful: 60, lazy: 30, grumpy: 20, chatty: 60, speed: 100 },
    lines: { hello: [], special: [], pet: [], bored: [] },
  };
}

// A starting point from any pet: people keep their whole look, others lend
// their moves, special, walk and personality.
function pbFrom(id) {
  const P = window.EdgePet, ch = P.CHARACTERS[id];
  if (!ch) return pbBlank('f');
  if (ch.built) { const d = (petUi.cfg.customPets || []).find((x) => String(x.id).toLowerCase() === id); if (d) return JSON.parse(JSON.stringify(d)); }
  const d = pbBlank(ch.gender);
  const pl = P.PEOPLE_LOOKS && P.PEOPLE_LOOKS[id];
  if (pl) { Object.assign(d.look, pl.look); d.colors = { ...pl.colors }; d.iris = pl.iris; d.outfit = pl.outfit; delete d.look.outfit; }
  d.name = `${ch.name} 2`; d.kind = ch.kind || d.kind;
  d.moves = (ch.moves || []).filter((m) => P.MOVES.includes(m)).slice(0, 10);
  if (P.SPECIALS.includes(ch.special)) d.special = ch.special;
  if (P.GAITS.includes(ch.gait)) d.gait = ch.gait;
  d.traits = { ...d.traits, ...(ch.traits || {}) };
  return d;
}

function pbRandom(gender) {
  const P = window.EdgePet, FP = P.FIGURE_PARTS;
  const r = (a) => a[Math.floor(Math.random() * a.length)];
  const d = pbBlank(gender || r(['f', 'm']));
  const f = d.gender === 'f';
  if (f) d.look = { hair: r(FP.f.hair), fringe: r(FP.f.fringe), earrings: r(FP.f.earrings), lips: r(FP.lipColors)[0], freckles: Math.random() < 0.25, mole: Math.random() < 0.15, necklace: Math.random() < 0.7 };
  else d.look = { hair: r(FP.m.hair), beard: r(FP.m.beard), glasses: Math.random() < 0.35 ? r(FP.glassColors.slice(1))[0] : '', earring: Math.random() < 0.2 };
  d.colors = { hair: r(FP.hairColors)[0], skin: r(FP.skinTones)[0], accent: r(['#2B3242', '#C0392B', '#2F7FD8', '#6B5BD6', '#2F6B4F', '#D4AF37', '#E07A9C']) };
  d.iris = r(FP.eyeColors)[0];
  d.outfit = r(P.BUILT_OUTFITS[d.gender]);
  const names = f ? ['Luna', 'Mila', 'Zoe', 'Ivy', 'Nora', 'Lia', 'Skye', 'Aria', 'Daria', 'Ilinca'] : ['Kai', 'Theo', 'Rafa', 'Milo', 'Ezra', 'Andrei', 'Jax', 'Luca', 'Finn', 'Radu'];
  const jobs = ['Barista', 'Gamer', 'Architect', 'DJ', 'Surfer', 'Nurse', 'Pilot', 'Painter', 'Chef', 'Streamer', 'Florist', 'Engineer'];
  d.name = r(names); d.kind = r(jobs);
  const pool = P.MOVES.filter((m) => !['loaf', 'sniff', 'tailflick', 'firebreath', 'fly', 'shuriken', 'dentist'].includes(m));
  d.moves = pool.sort(() => Math.random() - 0.5).slice(0, 4 + Math.floor(Math.random() * 7));
  d.special = r(P.SPECIALS); d.gait = r(Object.keys(PB_GAITS));
  for (const k of ['playful', 'lazy', 'grumpy', 'chatty']) d.traits[k] = Math.round(Math.random() * 100);
  d.traits.speed = 70 + Math.round(Math.random() * 80);
  return d;
}

function petBuilder(fromId, opts = {}) {
  const P = window.EdgePet, FP = P.FIGURE_PARTS;
  if (!FP) return;
  const editing = opts.edit ? String(fromId) : '';
  let d = fromId ? pbFrom(fromId) : pbBlank(opts.gender || 'f');
  if (!d.outfit) d.outfit = P.BUILT_OUTFITS[d.gender][0];
  let tab = 'basics', dirty = false;
  const DRAFT = 'zz-builder-draft';
  const stageHost = el('div', { class: 'pb-stage' });
  const panel = el('div', { class: 'pb-panel' });
  const tabs = el('div', { class: 'pb-tabs', role: 'tablist' });
  const err = el('div', { class: 'pb-err', role: 'alert' });

  // Live preview: the draft is registered under a private id, never listed.
  let t = 0;
  const redraw = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      try {
        const { ch, lines } = P.validateBuilt(d, DRAFT);
        P.CHARACTERS[DRAFT] = ch; if (P.CHAR_LINES) P.CHAR_LINES[DRAFT] = lines;
        err.textContent = '';
        const studio = petStudio({ ...petUi.cfg, character: DRAFT, palette: '', colors: null, accessory: 'none', name: d.name, outfit: d.outfit, ...d.traits }, ch, 'builderStudio');
        stageHost.replaceChildren(studio);
      } catch (e) { err.textContent = e.message; }
    }, 120);
  };
  const set = (patch, redrawPanel) => { Object.assign(d, patch); dirty = true; redraw(); if (redrawPanel) drawPanel(); };
  const setLook = (patch, redrawPanel) => { d.look = { ...d.look, ...patch }; dirty = true; redraw(); if (redrawPanel) drawPanel(); };

  const seg = (label, map, cur, on) => el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, label),
    el('div', { class: 'pb-chips' }, Object.entries(map).map(([k, l]) => el('button', { class: `chip${cur === k ? ' on' : ''}`, 'aria-pressed': cur === k ? 'true' : 'false', onclick: () => on(k) }, l))));
  const swatches = (label, list, cur, on, custom = true) => el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, label),
    el('div', { class: 'pb-swatches' },
      list.map(([c, l]) => el('button', { class: `pb-sw${(cur || '') === c ? ' on' : ''}${c ? '' : ' none'}`, title: l, 'aria-label': l, style: c ? `--sw:${c}` : '', onclick: () => on(c) }, c ? '' : el('i', { class: 'fa-solid fa-ban' }))),
      custom ? el('label', { class: 'pb-sw custom', title: 'Any colour' }, el('i', { class: 'fa-solid fa-eye-dropper' }),
        el('input', { type: 'color', value: cur || '#888888', oninput: (e) => on(e.target.value) })) : null));
  const text = (label, val, on, o = {}) => el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, label),
    el(o.area ? 'textarea' : 'input', { class: 'petp-input', type: 'text', maxlength: o.max || 24, placeholder: o.ph || '', value: val || '', rows: o.area ? 3 : null, oninput: (e) => on(e.target.value) }, o.area ? (val || '') : null));
  const slider = (label, k, min, max, hint) => el('div', { class: 'pb-field' },
    el('div', { class: 'pb-slider-head' }, el('span', { class: 'petp-label' }, label), el('span', { class: 'pb-val' }, String(d.traits[k]))),
    el('input', { type: 'range', min, max, value: d.traits[k], oninput: (e) => { d.traits[k] = Number(e.target.value); e.target.previousSibling.lastChild.textContent = e.target.value; dirty = true; redraw(); } }),
    hint ? el('div', { class: 'petp-hint' }, hint) : null);
  const toggleRow = (label, on, fn) => el('label', { class: 'pb-check' }, el('input', { type: 'checkbox', checked: !!on, onchange: (e) => fn(e.target.checked) }), label);

  function drawPanel() {
    tabs.replaceChildren(...PB_TABS.map(([id, l, ic]) => el('button', { class: `pb-tab${tab === id ? ' on' : ''}`, role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', onclick: () => { tab = id; drawPanel(); } }, el('i', { class: ic }), l)));
    const f = d.gender === 'f';
    let body = [];
    if (tab === 'basics') {
      body = [
        el('div', { class: 'pb-row2' }, text('Name', d.name, (v) => set({ name: v })), text('Who they are', d.kind, (v) => set({ kind: v }), { max: 32, ph: 'Barista, gamer, nurse…' })),
        seg('Body', { f: 'Female', m: 'Male' }, d.gender, (g) => { if (g === d.gender) return; const n = pbBlank(g); d = { ...n, id: d.id, name: d.name, kind: d.kind, blurb: d.blurb, moves: d.moves, traits: d.traits, lines: d.lines, special: d.special, colors: { ...n.colors, skin: d.colors.skin }, iris: d.iris }; d.outfit = P.BUILT_OUTFITS[g][0]; dirty = true; redraw(); drawPanel(); }),
        text('About them', d.blurb, (v) => set({ blurb: v }), { area: true, max: 240, ph: 'A line or two: shown on their card and in the preview.' }),
        el('div', { class: 'pb-row2' },
          el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, 'Special move'),
            el('select', { class: 'petp-input', onchange: (e) => set({ special: e.target.value }) }, P.SPECIALS.map((k) => el('option', { value: k, selected: k === d.special }, (PET_SPECIALS[k] || [k])[0])))),
          el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, 'Walk'),
            el('select', { class: 'petp-input', onchange: (e) => set({ gait: e.target.value }) }, Object.entries(PB_GAITS).map(([k, l]) => el('option', { value: k, selected: k === d.gait }, l))))),
        el('div', { class: 'petp-hint' }, (PET_SPECIALS[d.special] || ['', ''])[1] ? `Special: ${(PET_SPECIALS[d.special] || ['', ''])[1]}.` : ''),
      ];
    } else if (tab === 'hair') {
      body = f ? [
        seg('Style', PB_HAIR_F, d.look.hair, (v) => setLook({ hair: v }, true)),
        seg('Fringe', PB_FRINGE, d.look.fringe, (v) => setLook({ fringe: v }, true)),
        swatches('Colour', FP.hairColors, d.colors.hair, (c) => set({ colors: { ...d.colors, hair: c } }, true)),
      ] : [
        seg('Style', PB_HAIR_M, d.look.hair, (v) => setLook({ hair: v }, true)),
        seg('Beard', PB_BEARD, d.look.beard, (v) => setLook({ beard: v }, true)),
        swatches('Colour (hair and beard)', FP.hairColors, d.colors.hair, (c) => set({ colors: { ...d.colors, hair: c } }, true)),
      ];
    } else if (tab === 'face') {
      body = [
        swatches('Eyes', FP.eyeColors, d.iris, (c) => set({ iris: c }, true)),
        ...(f ? [
          swatches('Lips', FP.lipColors, d.look.lips, (c) => setLook({ lips: c }, true)),
          seg('Earrings', PB_EARRINGS, d.look.earrings, (v) => setLook({ earrings: v }, true)),
          el('div', { class: 'pb-checks' }, toggleRow('Freckles', d.look.freckles, (v) => setLook({ freckles: v })), toggleRow('Beauty mark', d.look.mole, (v) => setLook({ mole: v })), toggleRow('Gold necklace', d.look.necklace, (v) => setLook({ necklace: v }))),
        ] : [
          swatches('Glasses', FP.glassColors, d.look.glasses, (c) => setLook({ glasses: c }, true)),
          el('div', { class: 'pb-checks' }, toggleRow('Earring', d.look.earring, (v) => setLook({ earring: v }))),
        ]),
      ];
    } else if (tab === 'body') {
      body = [
        swatches('Skin', FP.skinTones, d.colors.skin, (c) => set({ colors: { ...d.colors, skin: c } }, true)),
        swatches('Accent (details, some outfits)', [['#2B3242', 'Navy'], ['#C0392B', 'Red'], ['#2F7FD8', 'Blue'], ['#6B5BD6', 'Violet'], ['#2F6B4F', 'Green'], ['#D4AF37', 'Gold'], ['#E07A9C', 'Pink'], ['#1E1B24', 'Black']], d.colors.accent, (c) => set({ colors: { ...d.colors, accent: c } }, true)),
      ];
    } else if (tab === 'outfit') {
      const list = P.BUILT_OUTFITS[d.gender];
      const cats = [['signature', 'Signature'], ...P.OUTFIT_CATS].map(([c, l]) => [l, list.filter((id) => (P.OUTFIT_BY_ID[id] || {}).cat === c)]).filter(([, l]) => l.length);
      body = [
        el('div', { class: 'petp-hint' }, `What they wear first. They change now and then into any of the other ${list.length - 1}.`),
        ...cats.map(([l, ids]) => el('div', { class: 'pb-field' }, el('div', { class: 'petp-label' }, l),
          el('div', { class: 'pb-chips' }, ids.map((id) => el('button', { class: `chip${d.outfit === id ? ' on' : ''}`, onclick: () => set({ outfit: id }, true) }, (P.OUTFIT_BY_ID[id] || {}).label || id))))),
        el('div', { class: 'pb-slider-head' }, el('span', { class: 'petp-label' }, 'Changes outfit'), el('span', { class: 'pb-val' }, ['never', 'rarely', 'rarely', 'sometimes', 'sometimes', 'often', 'often', 'very often', 'very often', 'all the time', 'all the time'][d.wardrobeRate || 0])),
        el('input', { type: 'range', min: 0, max: 10, value: d.wardrobeRate || 0, oninput: (e) => { d.wardrobeRate = Number(e.target.value); dirty = true; drawPanel(); } }),
      ];
    } else if (tab === 'moves') {
      const pool = P.MOVES;
      body = [
        el('div', { class: 'petp-hint' }, `Signature moves they do on their own: pick 3 to 10 (${d.moves.length} chosen). Try any of them in the preview.`),
        el('div', { class: 'pb-chips' }, pool.map((m) => {
          const on = d.moves.includes(m); const [l, ic] = PET_MOVES[m] || [m, 'fa-solid fa-play'];
          return el('button', { class: `chip${on ? ' on' : ''}`, 'aria-pressed': on ? 'true' : 'false', disabled: !on && d.moves.length >= 10 ? true : null,
            onclick: () => { d.moves = on ? d.moves.filter((x) => x !== m) : [...d.moves, m]; dirty = true; redraw(); drawPanel(); } }, el('i', { class: ic }), l);
        })),
      ];
    } else if (tab === 'person') {
      body = [
        slider('Playful', 'playful', 0, 100, 'Runs, dances and plays more.'), slider('Lazy', 'lazy', 0, 100, 'Sits around and naps more.'),
        slider('Grumpy', 'grumpy', 0, 100, 'Loses patience sooner.'), slider('Chatty', 'chatty', 0, 100, 'Talks more.'),
        slider('Speed', 'speed', 50, 200, 'How fast they walk (100 is normal).'),
      ];
    } else if (tab === 'voice') {
      const linesField = (k, label, ph) => text(label, (d.lines[k] || []).join(' | '), (v) => { d.lines = { ...d.lines, [k]: v.split('|').map((x) => x.trim()).filter(Boolean) }; dirty = true; redraw(); }, { max: 400, ph });
      body = [
        el('div', { class: 'petp-hint' }, 'Their own lines, said now and then. Separate several with | . Leave empty for the usual ones.'),
        linesField('hello', 'Says hi', 'Hey you! | Missed me?'), linesField('special', 'During the special', 'Watch this! | Ta-daa!'),
        linesField('pet', 'When you pet them', 'Hehe, that tickles.'), linesField('bored', 'When bored', 'Sooo… what now?'),
      ];
    }
    panel.replaceChildren(...body);
  }

  const save = (toPanel) => {
    try {
      const list = (petUi.cfg.customPets || []).slice();
      let id = editing || d.id;
      if (!id) {
        const base = (d.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pet').replace(/^[^a-z]+/, '') || 'pet';
        id = base.slice(0, 18); let n = 2;
        while (P.BUILTIN.has(id) || list.some((x) => String(x.id).toLowerCase() === id) || id.length < 2) id = `${base.slice(0, 16)}-${n++}`;
      }
      const def = { ...d, id };
      P.validateBuilt(def, id);
      const i = list.findIndex((x) => String(x.id).toLowerCase() === id);
      if (i >= 0) list[i] = def; else list.push(def);
      delete P.CHARACTERS[DRAFT];
      const problems = P.registerAll(list);
      if (problems.length) throw new Error(problems[0]);
      petSet({ customPets: list, ...(toPanel ? { combo: '', character: id, palette: '', colors: null, accessory: 'none', name: '', outfit: '', ...d.traits } : {}) }, true);
      petUi.msg = ''; if (window.UI) UI.toast(`${d.name} ${editing ? 'saved' : 'moved in'}.`);
      dirty = false; close(true);
    } catch (e) { err.textContent = e.message; }
  };
  const exportDef = () => {
    const id = editing || d.id || (d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'my-pet');
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ ...d, id }, null, 2)], { type: 'application/json' })), download: `${id}.edgepet` });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  function close(force) {
    if (!force && dirty && !confirm('Close the builder without saving?')) return;
    clearTimeout(t);
    if (petUi.builderStudio) { petUi.builderStudio.destroy(); petUi.builderStudio = null; }
    delete P.CHARACTERS[DRAFT];
    box.remove(); document.removeEventListener('keydown', onKey, true);
  }
  const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest('input,textarea,select')) { e.preventDefault(); e.stopPropagation(); close(); } };
  const box = el('div', { class: 'ed-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Pet builder' },
    el('div', { class: 'ed-modal-box pb-box' },
      el('div', { class: 'ed-modal-head' },
        el('div', { class: 'card-kicker' }, editing ? 'EDIT YOUR PET' : 'PET BUILDER'),
        el('div', { class: 'ed-spacer' }),
        UI.Btn('Surprise me', { small: true, icon: 'fa-solid fa-dice', title: 'A random person to start from', onclick: () => { const keep = editing ? d.id : ''; d = pbRandom(); d.id = keep; dirty = true; redraw(); drawPanel(); } }),
        UI.Btn('', { small: true, icon: 'fa-solid fa-file-export', title: 'Export as a .edgepet file to share', onclick: exportDef }),
        el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: () => close() }, el('i', { class: 'fa-solid fa-xmark' }))),
      el('div', { class: 'pb-main' },
        stageHost,
        el('div', { class: 'pb-side' }, tabs, el('div', { class: 'pb-panel-wrap' }, panel), err,
          el('div', { class: 'pb-foot' },
            UI.Btn('Cancel', { onclick: () => close() }),
            el('div', { class: 'ed-spacer' }),
            UI.Btn(editing ? 'Save' : 'Save to my pets', { icon: 'fa-solid fa-floppy-disk', onclick: () => save(false) }),
            UI.Btn(editing ? 'Save & show on the panel' : 'Save & put on the panel', { primary: true, icon: 'fa-solid fa-display', onclick: () => save(true) }))))));
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  drawPanel(); redraw();
  return box;
}
