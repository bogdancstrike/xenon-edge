// Xenon-Edge Pet: combos. Two pets on the panel at once, each with its own
// engine and life, and a director that now and then stages a scene with both
// of them: a photo shoot, a duel, a dance, a chat, a game of tag…
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const P = root.EdgePet = root.EdgePet || {};
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ cast
  // Each combo: two characters (A, B), ten scenes with weights, and lines per
  // scene. Lines are [who, text] pairs played in order.
  P.COMBOS = [
    {
      id: 'photoshoot', name: 'Photo shoot', icon: 'fa-solid fa-camera',
      cast: ['bog', 'mia'],
      blurb: 'Bog is a photographer and a software engineer; Mia is a model and a dancer. He shoots, she poses; she dances while he ships to prod, breaks it and fixes it. He directs, she poses, they argue about lighting.',
      scenes: { photo: 5, closeup: 3, devday: 3, checkup: 2, talk: 3, dance: 3, highfive: 1, showoff: 2, selfie: 2, bow: 1 },
      lines: {
        photo: [[['A', 'Give me fierce!'], ['B', 'Darling, I AM fierce.']], [['A', 'Chin up… perfect!'], ['B', 'My good side, please.']], [['A', 'Work it, work it!'], ['B', 'Like this?'], ['A', 'Magnifique!']]],
        closeup: [[['A', 'Closer… closer…'], ['B', 'Not the nose!']], [['A', 'Hold that smile!'], ['B', 'Cheeeese~']]],
        talk: [[['B', 'Did you get my good side?'], ['A', 'You only have good sides.']], [['A', 'The light is perfect today.'], ['B', 'Because I am here.']], [['B', 'I want the cover. Again.'], ['A', 'I’ll call Vogue. Woof.']]],
        chase: [[['B', 'No more photos!'], ['A', 'Just one more!']]],
        selfie: [[['B', 'Selfie time!'], ['A', 'Squeeze in!']]],
        devday: [[['B', 'Still coding?'], ['A', 'One small fix, then photos.']], [['B', 'Is it Friday deploy day?'], ['A', 'Every day is deploy day.']]],
        checkup: [[['B', 'When did you last floss?'], ['A', '…Define “last”.']], [['B', 'Open wide, Bog.'], ['A', 'Is this a photo shoot or a check-up?']]],
        checkupok: [[['B', 'No cavities. Good boy.'], ['A', 'I want a sticker.']], [['B', 'Perfect smile ✨'], ['A', 'Now smile for MY camera.']]],
        devfix: [[['B', 'My hero ♥'], ['A', 'Senior engineer things.']], [['B', 'Told you you’d fix it~'], ['A', 'Photos now. Promise.']]],
        dance: [[['B', 'Watch this, darling~'], ['A', 'Hold that… *click*']]],
        showoff: [[['B', 'Watch this pose.'], ['A', 'Hold it, hold it!']]],
        end: [[['B', 'Mwah~ ♥'], ['A', 'That’s a wrap!']], [['A', 'Gorgeous. Next look!'], ['B', 'Coffee first.']]],
      },
    },
    {
      id: 'runway', name: 'Runway', icon: 'fa-solid fa-star',
      cast: ['bruno', 'vivi'],
      blurb: 'Bruno the corgi photographer and Vivi the fox-girl supermodel: a runway, flashes, poses and a lot of directing.',
      scenes: { photo: 5, closeup: 3, showoff: 3, talk: 3, dance: 2, highfive: 1, selfie: 2, chase: 1, bow: 1, twirl: 2 },
      lines: {
        photo: [[['A', 'Give me fierce!'], ['B', 'Darling, I AM fierce.']], [['A', 'Chin up… perfect!'], ['B', 'Only my good side.']]],
        closeup: [[['A', 'Closer… closer…'], ['B', 'Not the nose!']]],
        talk: [[['B', 'I want the cover.'], ['A', 'You’ll get the cover.']], [['A', 'Woof. The light is perfect.'], ['B', 'Because I am here.']]],
        showoff: [[['B', 'Runway walk, watch.'], ['A', 'Click click click!']]],
        selfie: [[['B', 'Selfie, puppy!'], ['A', 'Woof! Squeeze in!']]],
        end: [[['B', 'Mwah~ ♥'], ['A', 'That’s a wrap!']]],
      },
    },
    {
      id: 'sparring', name: 'Dojo sparring', icon: 'fa-solid fa-khanda',
      cast: ['kenta', 'kage'],
      blurb: 'The shiba swordsman and the red panda ninja train together: katana against shuriken, bows before and after, and some showing off.',
      scenes: { duel: 5, bow: 2, chase: 3, talk: 2, showoff: 3, highfive: 1, dance: 1, rest: 1, meditate: 2, selfie: 1 },
      lines: {
        duel: [[['A', 'En garde!'], ['B', 'You will not see me coming.']], [['B', 'Too slow!'], ['A', 'Again!']]],
        talk: [[['A', 'Your stance is sloppy.'], ['B', '…says the dog with a sword.']], [['B', 'Tea after training?'], ['A', 'Wan! Yes!']]],
        bow: [[['A', 'Onegaishimasu!'], ['B', '*bows*']]],
        chase: [[['B', 'Catch me if you can.'], ['A', 'Come back here!']]],
        showoff: [[['A', 'Behold my blade!'], ['B', 'Hmph. Shuriken!']]],
        meditate: [[['B', 'Breathe.'], ['A', 'Ommm…']]],
        end: [[['A', 'A draw.'], ['B', 'This time.']]],
      },
    },
    {
      id: 'idolfan', name: 'Idol & fan', icon: 'fa-solid fa-star',
      cast: ['boba', 'pixel'],
      blurb: 'Boba performs, Pixel is her number one fan: glowsticks, cheering, and a lot of very fast running to the front row.',
      scenes: { concert: 5, showoff: 3, chase: 2, talk: 3, dance: 3, highfive: 2, selfie: 2, rest: 1, bow: 1, magic: 2 },
      lines: {
        concert: [[['A', 'Everyone, are you ready?! ☆'], ['B', 'BOBA-CHAN!!!']], [['A', '♪ Boba boba love ♪'], ['B', 'L-O-V-E! BOBA!']]],
        talk: [[['B', 'C-can I have an autograph?'], ['A', 'Of course! ☆']], [['A', 'Thank you for always coming!'], ['B', '*faints*']]],
        selfie: [[['B', 'S-selfie please?'], ['A', 'Peace peace~ ✌']]],
        chase: [[['B', 'Boba, wait!'], ['A', 'Catch me~!']]],
        magic: [[['A', 'A little magic for you!'], ['B', 'Sparkly!!']]],
        end: [[['A', 'Love you all! ♥'], ['B', 'Best. Day. Ever.']]],
      },
    },
    {
      id: 'foxsisters', name: 'Fox sisters', icon: 'fa-solid fa-leaf',
      cast: ['sakura', 'yuki'],
      blurb: 'The shrine maiden and her little fox sister: blossoms and foxfire, games of tag, synchronised spins and polite bows.',
      scenes: { twirl: 4, chase: 3, talk: 3, bow: 2, dance: 2, magic: 2, highfive: 1, rest: 2, showoff: 2, selfie: 1 },
      lines: {
        twirl: [[['A', 'Together, one-two!'], ['B', 'Kon kon ♪']]],
        talk: [[['B', 'Onee-chan, play with me!'], ['A', 'After the sweeping~']], [['A', 'The blossoms are early this year.'], ['B', 'Fufu, pretty!']]],
        chase: [[['B', 'Tag, you’re it!'], ['A', 'Mou! Wait!']]],
        bow: [[['A', 'Welcome to the shrine.'], ['B', '*bows too*']]],
        magic: [[['A', 'Sakura!'], ['B', 'Foxfire!']]],
        end: [[['B', 'Again, again!'], ['A', 'Ehehe~']]],
      },
    },
    {
      id: 'divaoff', name: 'Diva-off', icon: 'fa-solid fa-crown',
      cast: ['mira', 'coco'],
      blurb: 'Two divas, one panel. The unicorn and the poodle starlet take turns out-posing each other, then pretend they were never competing.',
      scenes: { showoff: 6, talk: 3, dance: 2, chase: 1, highfive: 1, rest: 2, selfie: 2, bow: 1, twirl: 2, concert: 1 },
      lines: {
        showoff: [[['A', 'Beat THAT.'], ['B', 'Cute. Watch this.']], [['B', 'Ooh la la~'], ['A', 'Ta-daaa ✨']]],
        talk: [[['A', 'Nice pearls. Last season?'], ['B', 'Nice horn. Plastic?']], [['B', 'We should do a duet.'], ['A', 'I lead.']]],
        selfie: [[['A', 'Get my horn in!'], ['B', 'Get my good side in.']]],
        end: [[['A', 'Fine. A tie.'], ['B', 'I won.']]],
      },
    },
    {
      id: 'skyduo', name: 'Dragon & witch', icon: 'fa-solid fa-hat-wizard',
      cast: ['ember', 'luna'],
      blurb: 'A baby dragon and an owl witch: flying loops side by side, fire breath meets spells, and a lot of rawring.',
      scenes: { fly: 4, magic: 4, talk: 3, chase: 2, dance: 1, highfive: 1, rest: 2, showoff: 2, bow: 1, duel: 1 },
      lines: {
        fly: [[['A', 'Race you to the clouds!'], ['B', 'Hoo! You’re on!']]],
        magic: [[['B', 'Abracadabra!'], ['A', 'RAWR! (fire!)']]],
        talk: [[['A', 'Teach me a spell?'], ['B', 'First, stop burning my books.']], [['B', 'Hoo… it’s getting late.'], ['A', 'Night flight!']]],
        duel: [[['A', 'Fire beats magic!'], ['B', 'Not this magic.']]],
        end: [[['A', '*puff* That was fun!'], ['B', 'Hoo hoo!']]],
      },
    },
    {
      id: 'snackattack', name: 'Snack attack', icon: 'fa-solid fa-cookie-bite',
      cast: ['bao', 'chomp'],
      blurb: 'The panda glutton and the land shark agree on one thing: food. Who gets it is another matter.',
      scenes: { snack: 5, chase: 3, talk: 3, dance: 2, rest: 3, highfive: 1, showoff: 1, twirl: 1, duel: 1, selfie: 1 },
      lines: {
        snack: [[['B', 'Is that a cookie?!'], ['A', 'MY cookie.']], [['A', 'Nom nom nom'], ['B', 'Share!!']]],
        talk: [[['A', 'What’s for lunch?'], ['B', 'Everything.']], [['B', 'I could eat a whole bamboo forest.'], ['A', 'Hey! That’s MY food!']]],
        chase: [[['B', 'Give it back!'], ['A', 'Rolling away!']]],
        end: [[['A', 'Nap time…'], ['B', 'Snack time…']]],
      },
    },
    {
      id: 'clubnight', name: 'Club night', icon: 'fa-solid fa-headphones',
      cast: ['kero', 'bella'],
      blurb: 'DJ Kero spins, Bella owns the dance floor. The panel becomes a club: dancing, high fives and very loud ribbits.',
      scenes: { dance: 5, concert: 3, talk: 2, highfive: 3, chase: 1, showoff: 2, rest: 1, selfie: 2, twirl: 2, bow: 1 },
      lines: {
        dance: [[['A', 'Drop the beat!'], ['B', 'Mrrow~ ♪']]],
        concert: [[['B', '♪ Purr purr baby ♪'], ['A', 'Ribbit remix!']]],
        talk: [[['A', 'One more set?'], ['B', 'Encore!']], [['B', 'Your headphones are cute.'], ['A', 'Ribbit. Thanks.']]],
        highfive: [[['A', 'Up top!'], ['B', 'Yay!']]],
        end: [[['A', 'That’s the night, folks.'], ['B', 'Same time tomorrow, darling.']]],
      },
    },
    {
      id: 'studio', name: 'Studio session', icon: 'fa-solid fa-guitar',
      cast: ['noah', 'isabella'],
      blurb: 'Noah plays, Isabella sings. They write songs on napkins, argue about key changes and end every take with a bow.',
      scenes: { concert: 4, dance: 3, talk: 4, bow: 2, highfive: 1, showoff: 2, selfie: 2, twirl: 2, rest: 1, snack: 1 },
      lines: {
        talk: [[['A', 'From the top?'], ['B', 'From the heart.']]],
        selfie: [[['B', 'Album cover selfie!'], ['A', 'Glasses on or off?']]],
        dance: [[['A', 'Play you something?'], ['B', 'Something I can twirl to.']]],
        showoff: [[['A', 'Listen to this riff.'], ['B', 'Now listen to this note.']]],
        bow: [[['A', 'Thank you, goodnight!'], ['B', 'Thank you ♥']]],
        highfive: [[['B', 'That take!'], ['A', 'Gold record!']]],
        concert: [[['B', 'One, two, one two three…'], ['A', '*strums*']], [['A', 'Ballad or banger?'], ['B', 'Banger. Then a ballad.']]],
        twirl: [[['B', 'Spin me!'], ['A', 'Mind the cable!']]],
        snack: [[['A', 'Honey for your throat?'], ['B', 'And the croissant.']]],
        end: [[['A', 'Save that take.'], ['B', 'Save us all.']]],
      },
    },
  ];
  P.COMBO_BY_ID = Object.fromEntries(P.COMBOS.map((c) => [c.id, c]));

  // ---------------------------------------------------------------- director
  // a, b: engines (EdgePetEngine.create). Runs until stop().
  P.createDirector = function createDirector(combo, a, b, opts = {}) {
    let stopped = false, busy = false, timer = 0, cut = false;
    // Inside a scene every pause can be cut short, so a scene you tap starts
    // right away even while another one is playing.
    const sleep = (ms) => new Promise((res, rej) => setTimeout(() => (cut || stopped ? rej(new Error('cut')) : res()), ms));
    const cast = { A: a, B: b };
    const W = () => a.where().W || 1000;
    const can = () => [a, b].every((e) => { const w = e.where(); return !w.asleep && !w.hidden && !w.held && !w.airborne; });

    async function arrive(ms = 7000) {
      const t0 = Date.now();
      await sleep(250);
      while (Date.now() - t0 < ms) {
        const wa = a.where().act, wb = b.where().act;
        if (wa !== 'walkTo' && wa !== 'runTo' && wb !== 'walkTo' && wb !== 'runTo') return;
        await sleep(120);
      }
    }
    // Walk (or run) to either side of a spot, `gap` pet-widths apart, then
    // face each other.
    async function meet(gap = 1.4, run = false) {
      const wa = a.where(), wb = b.where();
      const s = (wa.size + wb.size) / 2;
      const mid = Math.min(Math.max((wa.x + wb.x) / 2, s * (gap / 2 + 0.7)), W() - s * (gap / 2 + 0.7));
      const aLeft = wa.x <= wb.x;
      a.command(run ? 'run' : 'walk', mid + (aLeft ? -1 : 1) * s * gap / 2);
      b.command(run ? 'run' : 'walk', mid + (aLeft ? 1 : -1) * s * gap / 2);
      await arrive();
      face();
    }
    function face() { a.command('face', b.where().x); b.command('face', a.where().x); }
    const say = (who, text) => cast[who].command('line', text);
    let chatBag = [];
    async function dialog(kind, gap = 1300) {
      let set = (combo.lines || {})[kind];
      // Chats: the duo's long list (pet-chats.js), a new one each time until all are used.
      if (kind === 'talk' && P.chatLines) {
        const all = P.chatLines(combo.id);
        if (all.length) {
          if (!chatBag.length) chatBag = all.map((_, i) => i).sort(() => Math.random() - 0.5);
          set = [all[chatBag.pop()]];
        }
      }
      if (!set || !set.length) return;
      for (const [who, text] of pick(set)) { say(who, text); await sleep(gap); }
    }
    const move = (e, m) => e.command('move', m);
    const own = (e, list) => { const id = e === a ? combo.cast[0] : combo.cast[1]; const ms = (P.CHARACTERS[id] || {}).moves || []; const ok = list.filter((m) => ms.includes(m)); return ok.length ? pick(ok) : pick(ms.length ? ms : list); };
    const mid = () => (a.where().x + b.where().x) / 2;

    const SCENES = {
      async photo() {
        await meet(2.4); await dialog('photo', 1100);
        for (let i = 0; i < 3; i++) {
          move(b, own(b, ['pose', 'hairflip', 'wink', 'kiss', 'twirl', 'peace']));
          await sleep(650); move(a, 'snap'); await sleep(1500);
        }
        await dialog('end', 1200);
      },
      async closeup() {
        await meet(1.1); await dialog('closeup', 1000);
        move(b, own(b, ['wink', 'kiss', 'peace'])); await sleep(400); move(a, 'snap'); await sleep(1300);
        b.command('emote', 'love'); await sleep(1200);
      },
      async selfie() {
        await meet(0.7); await dialog('selfie', 900);
        b.command('face', mid() + 9999 * (b.where().x < a.where().x ? -1 : 1));
        move(a, own(a, ['peace', 'wink'])); move(b, own(b, ['peace', 'wink', 'kiss']));
        await sleep(700); a.command('fx', { kind: 'flash', x: mid(), fy: 0.2 }); await sleep(1400);
      },
      async duel() {
        await meet(2.6); await dialog('duel', 1000);
        move(a, own(a, ['swordplay', 'kick', 'firebreath', 'shuriken'])); await sleep(1500);
        move(b, own(b, ['shuriken', 'kick', 'magic', 'swordplay'])); await sleep(1600);
        if (Math.random() < 0.5) { a.command('special'); await sleep(1800); b.command('emote', 'dizzy'); }
        else { b.command('special'); await sleep(1800); a.command('emote', 'surprised'); }
        await sleep(1400); await dialog('end', 1100);
      },
      async bow() { await meet(1.8); await dialog('bow', 900); move(a, 'bow'); move(b, 'bow'); await sleep(1900); },
      async chase() {
        await dialog('chase', 900);
        const far = a.where().x < W() / 2 ? W() * 0.88 : W() * 0.12;
        b.command('run', far); await sleep(500); a.command('run', far); await arrive(6000);
        say('A', 'Tag!'); await sleep(600);
        const back = W() - far; a.command('run', back); await sleep(500); b.command('run', back); await arrive(6000);
        a.command('emote', 'happy'); b.command('emote', 'happy'); await sleep(1300);
      },
      async talk() { await meet(1.5); await dialog('talk', 1500); a.command('emote', 'happy'); await sleep(900); },
      async dance() {
        await meet(1.6); await dialog('dance', 900);
        const groove = (e) => ((P.CHARACTERS[e === a ? combo.cast[0] : combo.cast[1]] || {}).moves || []).includes('groove');
        if (groove(b)) { move(b, 'groove'); if (combo.cast[0] === 'bruno') { await sleep(1200); move(a, 'snap'); } await sleep(3200); }
        else { a.command('emote', 'dance'); b.command('emote', 'dance'); await sleep(5200); }
      },
      async devday() {
        await meet(2.6); await dialog('devday', 1300);
        move(a, 'code'); await sleep(2600);
        move(b, own(b, ['groove', 'shimmy', 'twirl'])); await sleep(3400);
        b.command('walk', a.where().x + (b.where().x > a.where().x ? 1 : -1) * a.where().size * 0.9); await arrive(4000); face();
        b.command('emote', 'love'); await sleep(900); await dialog('devfix', 1300);
      },
      async checkup() {
        // Dr. Mia checks Bog's teeth.
        await meet(0.8); await dialog('checkup', 1300);
        move(b, 'dentist'); a.command('emote', 'surprised'); await sleep(3600);
        a.command('emote', 'happy'); await dialog('checkupok', 1300);
      },
      async highfive() {
        await meet(0.9); await dialog('highfive', 800);
        move(a, 'peace'); move(b, 'peace'); await sleep(500);
        a.command('fx', { kind: 'spark', n: 4, x: mid(), fy: 0.15, gap: 60 }); a.command('line', 'High five!'); await sleep(1500);
      },
      async showoff() {
        await meet(2); await dialog('showoff', 1000);
        for (let i = 0; i < 2; i++) { move(a, own(a, ['pose', 'hairflip', 'flex', 'twirl', 'swordplay', 'magic'])); await sleep(1900); move(b, own(b, ['pose', 'hairflip', 'kiss', 'twirl', 'shuriken', 'magic'])); await sleep(1900); }
        await dialog('end', 1100);
      },
      async concert() {
        await meet(2.2); await dialog('concert', 1000);
        a.command('emote', 'sing'); b.command('emote', 'dance'); await sleep(2600);
        b.command('fx', { kind: 'heart', n: 4, gap: 160 }); await sleep(2400);
        move(a, own(a, ['peace', 'kiss', 'wink'])); await sleep(1500); await dialog('end', 1200);
      },
      async magic() {
        await meet(2); await dialog('magic', 1000);
        move(a, own(a, ['magic', 'firebreath', 'twirl'])); await sleep(1800); move(b, own(b, ['magic', 'twirl', 'peace'])); await sleep(1800);
        a.command('special'); await sleep(2000);
      },
      async twirl() { await meet(1.4); await dialog('twirl', 800); move(a, 'twirl'); move(b, 'twirl'); await sleep(1500); move(a, 'twirl'); move(b, 'twirl'); await sleep(1500); },
      async fly() { await meet(1.6); await dialog('fly', 900); move(a, 'fly'); await sleep(250); move(b, 'fly'); await sleep(3800); },
      async snack() {
        await meet(2.4); await dialog('snack', 1100);
        a.command('treat', mid()); await sleep(2600);
        b.command('emote', 'angry'); b.command('line', pick(['Hey!!', 'Unfair!', 'Mine was bigger.'])); await sleep(1800);
        b.command('treat', b.where().x); await sleep(2400); a.command('emote', 'love'); await sleep(1000);
      },
      async meditate() { await meet(2); await dialog('meditate', 1100); a.command('emote', 'sit'); b.command('emote', 'sit'); await sleep(3200); },
      async rest() { await meet(1.2); a.command('emote', 'sit'); b.command('emote', 'sit'); a.command('line', pick(['*sigh* Nice.', 'Good company.'])); await sleep(3500); },
    };

    async function run(name, force) {
      if (stopped || !SCENES[name]) return;
      if (busy) {
        if (!force) return;
        cut = true;
        for (let i = 0; i < 40 && busy; i++) await new Promise((r) => setTimeout(r, 50));
      }
      cut = false; busy = true;
      if (force) { for (const e of [a, b]) if (e.where().asleep) e.command('wake'); }
      a.command('direct', true); b.command('direct', true);
      try { await SCENES[name](); } catch (e) { /* a pet was picked up, put to sleep… */ }
      a.command('direct', false); b.command('direct', false);
      busy = false;
    }
    function next() {
      if (stopped) return;
      timer = setTimeout(async () => {
        if (!stopped && !busy && can()) {
          const w = Object.entries(combo.scenes).filter(([k, v]) => v > 0 && SCENES[k]);
          let r = Math.random() * w.reduce((s, [, v]) => s + v, 0), name = w[0][0];
          for (const [k, v] of w) { r -= v; if (r <= 0) { name = k; break; } }
          await run(name);
        }
        next();
      }, rand(opts.minGap || 9000, opts.maxGap || 20000));
    }
    next();
    return {
      scene: (name) => run(name || pick(Object.keys(combo.scenes).filter((k) => combo.scenes[k] > 0)), true),
      allScenes: () => Object.keys(SCENES),
      busy: () => busy,
      scenes: () => Object.keys(combo.scenes).filter((k) => combo.scenes[k] > 0 && SCENES[k]),
      stop() { stopped = true; clearTimeout(timer); a.command('direct', false); b.command('direct', false); },
    };
  };

  // ---- Reactions: in a duo, what one does, the other notices. ----
  // A camera comes out: the other turns to it and poses. The dentist gets
  // to work (or puts the coat on): the other gets nervous and edges away.
  // A dance: the other joins in or films it. A kiss: a blush. A tantrum:
  // the other comes over to calm it. Sleep: "shh". A new outfit: a
  // compliment. Thrown in the air: "careful!". Each reaction waits a beat,
  // so it reads as noticing, and has its own cooldown.
  const DENTAL = new Set(['scrubs', 'labcoat']);
  const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
  P.reactions = function reactions(pets, ids, isBusy) {
    const last = {}; let lastAny = 0;
    const movesOf = (i) => (P.CHARACTERS[ids[i]] || {}).moves || [];
    const gender = (i) => (P.CHARACTERS[ids[i]] || {}).gender;
    const camera = (i) => movesOf(i).includes('snap') || movesOf(i).includes('photo');
    return function react(i, kind, what) {
      if (pets.length < 2) return;
      const a = pets[i], o = pets[1 - i];
      const wa = a.where(), wo = o.where();
      if (wa.directed || wo.directed || wo.held || wo.hidden || (isBusy && isBusy())) return;
      const key = `${i}:${kind}:${what}`, t = Date.now();
      if (t - (last[key] || 0) < 14000 || t - lastAny < 3000) return;
      const go = (fn, delay = 450) => { last[key] = t; lastAny = t; setTimeout(() => { try { fn(); } catch (e) { /* the pet may be gone */ } }, delay); };
      const face = () => o.command('face', a.where().x);
      const say = (lines) => o.command('line', pickOf(lines));
      const near = (k = 1.1) => { const x = a.where().x, side = wo.x < x ? -1 : 1; o.command('walk', x + side * wa.size * k); };
      const awake = !wo.asleep;
      const mv = (list) => { const own = list.filter((m) => movesOf(1 - i).includes(m)); o.command('move', own.length ? pickOf(own) : 'peace'); };
      const m = kind === 'move' ? what : kind === 'special' ? `special:${what}` : kind === 'act' ? `act:${what}` : kind;

      if (!awake && m !== 'act:tantrum') return;
      if (m === 'snap' || m === 'photo' || m === 'act:snap') {
        return go(() => { face(); setTimeout(() => mv(gender(1 - i) === 'f' ? ['pose', 'hairflip', 'wink', 'peace', 'kiss'] : ['flex', 'peace', 'salute', 'wink']), 350); if (Math.random() < 0.5) say(['Cheese!', 'My good side!', 'Did you get it?', 'Again!']); }, 250);
      }
      if (m === 'dentist' || (kind === 'outfit' && DENTAL.has(what))) {
        if (gender(1 - i) === 'm') return go(() => { face(); o.command('emote', 'surprised'); say(['Not the drill!', 'I flossed! …this morning. Ish.', 'Is that… a drill?', 'I have a meeting. Bye!']);
          setTimeout(() => { const x = a.where().x, w2 = o.where(); o.command('run', x + (w2.x < x ? -1 : 1) * Math.max(w2.size * 2.4, Math.abs(w2.x - x) + w2.size)); }, 900);
          setTimeout(() => o.command('line', pickOf(['…okay. It didn’t hurt.', 'Can I have a sticker?', 'Fine. Check them.'])), 5200); });
        return go(() => { face(); o.command('emote', 'happy'); say(['Dr. Mia is in!', 'Love the coat!', 'Do I need a cleaning?']); });
      }
      if (['groove', 'shimmy', 'act:dance', 'special:dancefloor', 'special:kpop', 'special:concert', 'special:guitarsolo', 'special:serenade'].includes(m)) {
        if (camera(1 - i) && Math.random() < 0.6) return go(() => { face(); o.command('move', 'snap'); say(['Keep going! *click*', 'This is going online.', 'Content!']); }, 700);
        return go(() => { face(); o.command('emote', 'dance'); say(['Ayy! 💃', 'My song!', 'Wait for me!']); }, 800);
      }
      if (m === 'kiss') return go(() => { face(); o.command('emote', 'love'); if (Math.random() < 0.6) say(['♥', 'Aww ♥', '*blushes*']); }, 700);
      if (['hairflip', 'catwalk', 'pose'].includes(m)) {
        if (camera(1 - i)) return go(() => { face(); o.command('move', 'snap'); say(['Hold it… *click*', 'Perfect!', 'Work it!']); }, 400);
        return go(() => { face(); o.command('emote', 'happy'); say(['Slay!', 'Iconic.', 'Okay, model!']); });
      }
      if (m === 'act:tantrum' || m === 'act:angry') {
        return go(() => { near(0.9); setTimeout(() => { face(); o.command('emote', 'love'); say(['Hey… it’s okay.', 'Deep breath with me.', 'Want a hug?']); }, 1600); }, 900);
      }
      if (m === 'act:sleep') return go(() => { face(); say(['Shh… 💤', '*whispers* sweet dreams', 'Asleep again…']); }, 1200);
      // Matching: when he changes, she may change into her version of his look.
      const twin = P.MATCH && P.MATCH[what];
      const oWard = (P.WARDROBES || {})[ids[1 - i]] || [];
      if (kind === 'outfit' && twin && oWard.includes(twin) && wo.outfit !== twin && Math.random() < 0.45) {
        return go(() => { face(); say(['Ooh… wait right there.', 'Hold on, I have an idea!', 'Give me one minute!']);
          setTimeout(() => o.command('outfit', twin), 1400);
          setTimeout(() => { o.command('face', a.where().x); o.command('line', pickOf(['Look, we match! 👫', 'Twinning! ♥', 'Same outfit, same vibe!'])); o.command('emote', 'love'); }, 5200);
          setTimeout(() => { a.command('face', o.where().x); a.command('line', pickOf(['Twins! 📸', 'Okay, that’s adorable.', 'Couple goals ♥'])); a.command('emote', 'happy'); }, 6700); }, 1000);
      }
      if (kind === 'outfit' && P.MATCH && (P.MATCH[wo.outfit] === what || P.MATCH[what] === wo.outfit)) {
        return go(() => { face(); o.command('emote', 'love'); say(['We match! 👫', 'Twinning!', 'Matching outfits ♥']); }, 900);
      }
      if (kind === 'outfit') return go(() => { face(); o.command('emote', Math.random() < 0.5 ? 'love' : 'happy'); say(['Ooh, new look!', 'Wow 😍', 'That’s the one!', 'Stunning.']); }, 900);
      if (m === 'act:fall' || m === 'act:dangle') return go(() => { face(); o.command('emote', 'surprised'); say(['Careful!!', 'Whoa!', 'Put them down!']); }, 200);
      if (m === 'code') return go(() => { face(); o.command('line', pickOf(['You got this!', 'Ship it! 🚀', 'Is it Friday? 👀'])); }, 4200);
      if (m === 'coffee') return go(() => { face(); say(['Make me one too ☕', 'Third today?', 'Smells good!']); }, 900);
      if (kind === 'special') return go(() => { face(); o.command('emote', 'happy'); say(['Wooo!', 'Show-off ♥', 'Again!']); }, 600);
      return undefined;
    };
  };

  // One pet or a combo on a stage, behind the same face as one engine.
  // opts: contained, state, onShape(rects), onStatus(st), director (default true).
  P.createCast = function createCast(stage, cfg, opts = {}) {
    let pets = [], director = null, comboId = '', bubbleTimer = null, nearTimer = null, wasNear = true, nearAt = 0;
    const shapes = [];
    const layer = () => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0'; stage.append(d); return d; };
    const castConfig = (c, id, i) => ({ ...c, character: id, palette: '', colors: null, accessory: 'auto', name: '', outfit: '', ...((P.CHARACTERS[id] || {}).traits || {}), _seat: i });
    function build(c) {
      if (director) { director.stop(); director = null; }
      clearInterval(nearTimer); nearTimer = null; clearInterval(bubbleTimer); bubbleTimer = null;
      pets.forEach((e) => e.destroy());
      stage.replaceChildren(); pets = []; shapes.length = 0;
      const combo = c.combo && P.COMBO_BY_ID[c.combo];
      comboId = combo ? combo.id : '';
      const configs = combo ? combo.cast.map((id, i) => castConfig(c, id, i)) : [c];
      const react = combo ? P.reactions(pets, combo.cast, () => !!(director && director.busy())) : null;
      configs.forEach((pc, i) => {
        pets.push(root.EdgePetEngine.create({
          onAct: react ? (kind, what) => react(i, kind, what) : null,
          stage: layer(), contained: !!opts.contained, config: pc,
          state: i === 0 ? opts.state : null,
          onShape: opts.onShape ? (rects) => { shapes[i] = rects; opts.onShape([].concat(...shapes.filter(Boolean))); } : null,
          onStatus: i === 0 && opts.onStatus ? (st) => opts.onStatus({ ...st, combo: comboId }) : null,
        }));
      });
      if (combo && opts.director !== false) director = P.createDirector(combo, pets[0], pets[1], opts.directorGaps || {});
      // Put the two together (drag one next to the other, or they wander
      // close) and they are glad of it: they turn to each other, hearts, a line.
      if (combo) {
        wasNear = true;
        nearTimer = setInterval(() => {
          const [a, b] = pets; if (!a || !b) return;
          const wa = a.where(), wb = b.where();
          const near = Math.abs(wa.x - wb.x) < Math.max(wa.size, wb.size) * 1.15 && !wa.held && !wb.held && !wa.airborne && !wb.airborne;
          if (near && !wasNear && !(director && director.busy()) && Date.now() - nearAt > 15000 && !wa.asleep && !wb.asleep) {
            nearAt = Date.now();
            a.command('face', wb.x); b.command('face', wa.x);
            a.command('emote', 'love'); b.command('emote', 'love');
            const lines = (combo.lines && combo.lines.together) || [[['A', 'There you are!'], ['B', 'Missed you ♥']], [['B', 'Hi, you.'], ['A', 'Hi yourself ♥']], [['A', 'Together again!'], ['B', 'Best team ♥']]];
            const pair = lines[Math.floor(Math.random() * lines.length)];
            pair.forEach(([who, t], i) => setTimeout(() => (who === 'A' ? a : b).command('line', t), 300 + i * 1300));
          }
          wasNear = near;
        }, 400);
        // Two speech bubbles never sit on top of each other: side by side if
        // there is room, else the later one goes above the first.
        bubbleTimer = setInterval(() => {
          const [a, b] = pets; if (!a || !b || !a.bubbleBox) return;
          const A = a.bubbleBox(), B = b.bubbleBox();
          if (!A.shown || !B.shown) { a.setBubbleNudge(0, 0); b.setBubbleNudge(0, 0); return; }
          const [L, R, eL, eR] = A.x <= B.x ? [A, B, a, b] : [B, A, b, a];
          const overlapX = L.x + L.w + 8 - R.x;
          const overlapY = Math.min(L.y + L.h, R.y + R.h) - Math.max(L.y, R.y);
          if (overlapX <= 0 || overlapY <= 0) { a.setBubbleNudge(0, 0); b.setBubbleNudge(0, 0); return; }
          const roomL = L.x - 4, roomR = R.W - 4 - (R.x + R.w);
          let dl = Math.min(roomL, overlapX / 2), dr = Math.min(roomR, overlapX - dl);
          dl = Math.min(roomL, overlapX - dr);
          if (dl + dr >= overlapX - 0.5) { eL.setBubbleNudge(-dl, 0); eR.setBubbleNudge(dr, 0); }
          else { eL.setBubbleNudge(0, 0); eR.setBubbleNudge(0, -(L.h + 6)); }
        }, 90);
      }
    }
    build(cfg);
    return {
      setConfig(c) {
        if ((c.combo || '') !== comboId) return build(c);
        const combo = comboId && P.COMBO_BY_ID[comboId];
        pets.forEach((e, i) => e.setConfig(combo ? castConfig(c, combo.cast[i], i) : c));
        return undefined;
      },
      command(name, arg) {
        if (name === 'scene') { if (director) director.scene(arg); return; }
        pets.forEach((e) => e.command(name, arg));
      },
      pointer(x, y) { pets.forEach((e) => e.pointer(x, y)); },
      signal(k, d) { pets.forEach((e) => e.signal(k, d)); },
      state() { return pets[0].state(); },
      engines: () => pets,
      director: () => director,
      destroy() { if (director) director.stop(); clearInterval(nearTimer); clearInterval(bubbleTimer); pets.forEach((e) => e.destroy()); stage.replaceChildren(); },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
