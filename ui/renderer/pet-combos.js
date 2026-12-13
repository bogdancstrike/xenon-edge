// Xenon-Edge Pet: combos. Two pets on the panel at once, each with its own
// engine and life, and a director that now and then stages a scene with both
// of them: a photo shoot, a duel, a dance, a chat, a game of tag…
//
// The two also keep a relationship value (0..100, in the pet's memory). It
// goes up with what they do together and down with a quarrel, and it changes
// what they do: how often they stroll over to each other, which scenes they
// pick, how they greet each other, and whether they are speaking at all.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const P = root.EdgePet = root.EdgePet || {};
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ cast
  // Each combo: two characters (A, B), its scenes with weights, and lines per
  // scene. Lines are [who, text] pairs played in order. Some scenes only come
  // up when there is a reason (see P.sceneWeights in pet-memory.js): stargaze
  // at night, headphones while music plays, comfort when the machine runs
  // hot, makeup after a quarrel.
  P.COMBOS = [
    {
      id: 'photoshoot', name: 'Photo shoot', icon: 'fa-solid fa-camera',
      cast: ['bog', 'mia'],
      blurb: 'Bog is a photographer and a software engineer; Mia is a model and a dancer. He shoots, she poses; she dances while he ships to prod, breaks it and fixes it. He directs, she poses, they argue about lighting.',
      scenes: { photo: 5, closeup: 3, devday: 3, checkup: 2, talk: 3, dance: 3, highfive: 2, showoff: 2, selfie: 2, bow: 1,
        slowdance: 3, hideseek: 2, gift: 2, quarrel: 1, makeup: 1, stargaze: 2, headphones: 2, comfort: 2 },
      // What each gives the other: [what, what the one who gets it says]. First list: for Bog, second: for Mia.
      gifts: [
        [['☕', 'Coffee. You know me.'], ['🪥', 'A toothbrush. Subtle.'], ['📷', 'A lens cap! I keep losing those.'], ['🧦', 'Socks with little ducks. Perfect.']],
        [['🌷', 'Tulips! You remembered.'], ['🖼️', 'You printed the photo!'], ['🍵', 'Matcha. You know me.'], ['🩰', 'New pointe shoes?!']],
      ],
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
        highfive: [[['B', 'That shot!'], ['A', 'Team work.']], [['A', 'Build is green!'], ['B', 'Up top!']]],
        slowdance: [[['B', 'Dance with me.'], ['A', 'I have two left feet.'], ['B', 'Then I lead.']], [['A', 'May I?'], ['B', 'You may. Mind my toes.']], [['B', 'Put the camera down.'], ['A', '…Okay. One song.']]],
        slowdanceend: [[['A', 'Did I step on you?'], ['B', 'Only twice ♥']], [['B', 'See? You can dance.'], ['A', 'I was following you.']]],
        hidecount: [[['S', 'I count, you hide!'], ['H', 'No peeking!']], [['S', 'Ten seconds. Go!'], ['H', 'Count slowly!']]],
        hidefound: [[['S', 'Found you!'], ['H', 'You peeked.']], [['S', 'I can see your shoes.'], ['H', 'Best spot ever, though.']]],
        giftask: [[['G', 'Close your eyes.'], ['R', 'Is it food?']], [['G', 'I have something for you.'], ['R', 'For me?']]],
        quarrel: [
          [['B', 'Your tripod is in my dance spot.'], ['A', 'It was there first.'], ['B', 'I was there first!']],
          [['B', 'You pushed to prod during dinner.'], ['A', 'It was one line!'], ['B', 'It is always one line.']],
          [['A', 'Who ate my chocolate?'], ['B', 'A bug.'], ['A', 'The bug is you.']],
          [['B', 'You said ten more seconds an hour ago.'], ['A', 'The light was perfect!']],
        ],
        makeupA: [[['A', 'I moved the tripod.'], ['B', '…I could dance a little to the left.']], [['A', 'I’m sorry. Photos can wait.'], ['B', 'I’m sorry too.']], [['A', 'I got you this.'], ['B', '…You are impossible ♥']]],
        makeupB: [[['B', 'I’m sorry I snapped.'], ['A', 'I’m sorry I didn’t listen.']], [['B', 'Truce? I brought this.'], ['A', 'Truce.']], [['B', 'I saved you the last piece.'], ['A', '…Of my chocolate?']]],
        stargaze: [[['B', 'So many tonight.'], ['A', 'No tripod. Just looking.']], [['A', 'That one is a satellite.'], ['B', 'Let me think it is a star.']], [['B', 'It is quiet.'], ['A', 'Nothing is deploying. I checked.']]],
        wish: [[['A', 'Make a wish.'], ['B', 'Already did.']], [['B', 'Quick, a wish!'], ['A', 'No failed builds. …And you.']]],
        headphones: [[['B', 'This is our song.'], ['A', 'Every song is our song.']], [['A', 'Good, right?'], ['B', 'Turn it up.']], [['B', 'I could dance to this.'], ['A', 'You dance to the dishwasher.']]],
        comfortask: [[['H', 'It is so hot in here…'], ['P', 'Sit. I’ve got you.']], [['H', 'The CPU is cooking us.'], ['P', 'Come here, I’ll fan you.']]],
        comfortend: [[['H', '…Better. Thank you.'], ['P', 'Drink some water.']], [['H', 'You are my favourite fan.'], ['P', 'That was terrible. I love it.']]],
        together: [[['A', 'There you are!'], ['B', 'Missed you ♥']], [['B', 'Hi, you.'], ['A', 'Hi yourself ♥']], [['A', 'Together again!'], ['B', 'Best team ♥']]],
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

  // Lines for the scenes any duo can play, used when the duo has none of its
  // own. S/H: seeker and hider; G/R: giver and receiver; H/P: the hot one and
  // the one who helps; the director fills in who is who.
  const COMMON_LINES = {
    highfive: [[['A', 'Up top!'], ['B', 'Yes!']]],
    slowdance: [[['A', 'May I?'], ['B', 'You may.']]],
    slowdanceend: [[['B', 'That was nice.'], ['A', 'Again sometime.']]],
    hidecount: [[['S', 'I count, you hide!'], ['H', 'No peeking!']]],
    hidefound: [[['S', 'Found you!'], ['H', 'Again!']]],
    giftask: [[['G', 'Close your eyes.'], ['R', 'Why?']]],
    quarrel: [[['A', 'That was mine.'], ['B', 'Was not!'], ['A', 'Was too!']], [['B', 'You always do this.'], ['A', 'I never do this!']]],
    makeupA: [[['A', 'I’m sorry.'], ['B', 'Me too.']]],
    makeupB: [[['B', 'I’m sorry.'], ['A', 'Me too.']]],
    stargaze: [[['A', 'Look at them all.'], ['B', 'So many.']]],
    wish: [[['A', 'Make a wish.'], ['B', 'Already did.']]],
    headphones: [[['A', 'Good, right?'], ['B', 'Turn it up.']]],
    comfortask: [[['H', 'It is so hot in here…'], ['P', 'Sit. I’ve got you.']]],
    comfortend: [[['H', '…Better. Thank you.'], ['P', 'Any time.']]],
  };
  const COMMON_GIFTS = [['🌷', 'For me? Thank you!'], ['🍫', 'Chocolate!'], ['⭐', 'A star. I love it.']];

  // ---------------------------------------------------------------- director
  // a, b: engines (EdgePetEngine.create). Runs until stop().
  // opts: minGap, maxGap, memory (the duo's shared memory).
  P.createDirector = function createDirector(combo, a, b, opts = {}) {
    let stopped = false, busy = false, timer = 0, cut = false, paused = false, playing = '';
    const mem = opts.memory || P.createMemory(null);
    // Inside a scene every pause can be cut short, so a scene you tap starts
    // right away even while another one is playing.
    const sleep = (ms) => new Promise((res, rej) => setTimeout(() => (cut || stopped ? rej(new Error('cut')) : res()), ms));
    const cast = { A: a, B: b };
    const W = () => a.where().W || 1000;
    const size = () => (a.where().size + b.where().size) / 2;
    const can = () => [a, b].every((e) => { const w = e.where(); return !w.asleep && !w.hidden && !w.held && !w.airborne; });
    const bond = (d) => mem.addBond(combo.id, d);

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
    // `roles` renames the speakers of a line set: { S: 'A', H: 'B' }.
    async function dialog(kind, gap = 1300, roles) {
      let set = (combo.lines || {})[kind] || COMMON_LINES[kind];
      // Chats: the duo's long list (pet-chats.js), a new one each time until all are used.
      if (kind === 'talk' && P.chatLines) {
        const all = P.chatLines(combo.id);
        if (all.length) {
          if (!chatBag.length) chatBag = all.map((_, i) => i).sort(() => Math.random() - 0.5);
          set = [all[chatBag.pop()]];
        }
      }
      if (!set || !set.length) return;
      for (const [who, text] of pick(set)) { say((roles && roles[who]) || who, text); await sleep(gap); }
    }
    const move = (e, m) => e.command('move', m);
    const act = (e, name, ms, faceOf) => e.command('act', { name, ms, face: faceOf });
    const own = (e, list) => { const id = e === a ? combo.cast[0] : combo.cast[1]; const ms = (P.CHARACTERS[id] || {}).moves || []; const ok = list.filter((m) => ms.includes(m)); return ok.length ? pick(ok) : pick(ms.length ? ms : list); };
    const mid = () => (a.where().x + b.where().x) / 2;
    // Two of them in two roles, at random: [first engine, second engine, first's letter, second's letter].
    const roles2 = () => (Math.random() < 0.5 ? [a, b, 'A', 'B'] : [b, a, 'B', 'A']);
    const beside = (who, other, k) => other.where().x + (who.where().x > other.where().x ? 1 : -1) * size() * k;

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
      // A few words, a run at each other, a dip, both jump, the hands meet
      // at the top with a clap of sparks, and they land together.
      async highfive() {
        await meet(2.4); await dialog('highfive', 800);
        await meet(0.78, true);
        const dir = b.where().x > a.where().x ? 1 : -1;
        act(a, 'crouch', 240); act(b, 'crouch', 240); await sleep(250);
        a.command('jump', { dx: dir * 0.07, h: 0.55, air: 0.62, pose: 'highfive', then: 'happy' });
        b.command('jump', { dx: -dir * 0.07, h: 0.55, air: 0.62, pose: 'highfive', then: 'happy' });
        await sleep(310);
        a.command('fx', { kind: 'flash', x: mid(), fy: -0.2 }); a.command('fx', { kind: 'spark', n: 5, x: mid(), fy: -0.15, gap: 40 });
        a.command('line', pick(['High five!', 'Yes!', 'Nailed it!']));
        await sleep(1500); bond(1);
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

      // A slow dance: they come close, sway together, the second one turns
      // under the arm and is dipped, and they come up smiling.
      async slowdance() {
        await meet(1.3); await dialog('slowdance', 1200);
        await meet(0.56); face();
        act(a, 'slowdance', 3000); act(b, 'slowdance2', 3000); await sleep(3000);
        act(a, 'hold', 1350); act(b, 'twirl', 1300); await sleep(1350);
        face();
        act(a, 'hold', 1700); act(b, 'dip', 1700); b.command('fx', { kind: 'heart', n: 3, gap: 180 }); await sleep(1750);
        a.command('emote', 'love'); b.command('emote', 'love'); await dialog('slowdanceend', 1200); bond(3);
      },
      // Hide and seek: one counts with both hands over the eyes, the other
      // runs to the edge and hides half off the panel. A look the wrong way,
      // then the right way, and found.
      async hideseek() {
        const [seeker, hider, S, H] = roles2();
        await meet(1.6); await dialog('hidecount', 1000, { S, H });
        const side = hider.where().x < seeker.where().x ? -1 : 1;
        act(seeker, 'count', 4200);
        hider.command('edge', { side, ms: 12000 });
        await sleep(900); say(S, 'One… two… three…'); await sleep(1500); say(S, '…eight, nine, ten!'); await sleep(1500);
        say(S, pick(['Ready or not!', 'Here I come!']));
        seeker.command('face', seeker.where().x - side * 999); act(seeker, 'look', 1300); await sleep(1400);
        seeker.command('face', hider.where().x); act(seeker, 'surprised', 600); say(S, pick(['Aha!', 'I see a foot!', 'There!'])); await sleep(700);
        seeker.command('run', side < 0 ? size() * 1.5 : W() - size() * 1.5); await arrive(6000);
        hider.command('walk', side < 0 ? size() * 0.7 : W() - size() * 0.7); await sleep(300);
        await dialog('hidefound', 1200, { S, H });
        face(); seeker.command('emote', 'happy'); hider.command('emote', 'happy'); await sleep(1200); bond(2);
      },
      // A present: eyes shut, the box set down between them, opened, a thank
      // you and a hug. What is inside depends on who it is for.
      async gift() {
        const [giver, getter, G, R] = roles2();
        await meet(1.9); await dialog('giftask', 1200, { G, R });
        act(getter, 'count', 2500); await sleep(500);
        act(giver, 'give', 1100);
        const x = mid();
        const box = a.command('prop', { cls: 'gift', x, y: 0, ms: 3600 });
        await sleep(1300); say(G, pick(['Okay. Open them.', 'Now look.'])); await sleep(800);
        act(getter, 'surprised', 700); await sleep(500);
        const list = (combo.gifts && combo.gifts[R === 'A' ? 0 : 1]) || COMMON_GIFTS;
        const [what, thanks] = pick(list);
        if (box && box.classList) box.classList.add('open');
        a.command('fx', { kind: 'spark', n: 6, x, fy: 0.75, gap: 40 });
        a.command('prop', { cls: 'present', x, y: 0.3, ms: 2800, text: what });
        say(R, thanks); await sleep(1700);
        getter.command('walk', beside(getter, giver, 0.44)); await arrive(3000); face();
        act(giver, 'hug', 1800); act(getter, 'hug', 1800); getter.command('fx', { kind: 'heart', n: 4, gap: 150 });
        await sleep(1900); bond(5);
      },
      // A small quarrel: words, steam, a few steps apart with their backs
      // turned. Each sneaks a look at the other; when both look at once they
      // are caught. Then they make up (below). Cut short, the tiff stays
      // until they do.
      async quarrel() {
        await meet(1.7); await dialog('quarrel', 1400);
        a.command('emote', 'angry'); b.command('emote', 'angry');
        mem.setTiff(combo.id, true); bond(-5);
        await sleep(1700);
        const dir = a.where().x < b.where().x ? -1 : 1;
        a.command('walk', a.where().x + dir * size() * 0.9); b.command('walk', b.where().x - dir * size() * 0.9); await arrive(3000);
        a.command('face', a.where().x + dir * 999); b.command('face', b.where().x - dir * 999);
        act(a, 'huff', 6500); act(b, 'huff', 6500);
        say('A', 'Hmph.'); await sleep(900); say('B', 'Hmph!'); await sleep(1300);
        a.command('glance', b.where().x); await sleep(1100);
        b.command('glance', a.where().x); await sleep(1100);
        a.command('glance', b.where().x); b.command('glance', a.where().x); await sleep(450);
        a.command('fx', { kind: 'bang', fy: 0 }); b.command('fx', { kind: 'bang', fy: 0 }); await sleep(1000);
        await SCENES.makeup();
      },
      // Making up: one turns round, comes over with something small, says
      // sorry, and they hug.
      async makeup() {
        const [first, other, F] = roles2();
        first.command('face', other.where().x); say(F, pick(['…Hey.', '…Are you still cross?', '…Okay. That was silly.'])); await sleep(1300);
        first.command('walk', beside(first, other, 0.95)); await arrive(4000);
        face(); act(first, 'give', 1400);
        first.command('fx', { kind: `e:${pick(['🌷', '🍫', '☕', '🧁'])}`, x: mid(), fy: 0.4 });
        await dialog(F === 'A' ? 'makeupA' : 'makeupB', 1500);
        first.command('walk', beside(first, other, 0.44)); await arrive(1500); face();
        act(first, 'hug', 1900); act(other, 'hug', 1900); other.command('fx', { kind: 'heart', n: 5, gap: 140 });
        mem.setTiff(combo.id, false); bond(8);
        await sleep(2000);
      },
      // Night: they sit side by side and look up. A few stars come out above
      // them, one falls, a wish, and a head on a shoulder.
      async stargaze() {
        await meet(0.5);
        const dir = mid() < W() / 2 ? 1 : -1;   // both look toward the wide side of the panel
        a.command('face', a.where().x + dir * 999); b.command('face', b.where().x + dir * 999);
        act(a, 'stargaze', 12000); act(b, 'stargaze', 12000);
        a.command('prop', { cls: 'stars', x: mid() + dir * size() * 1.3, y: 2.3, ms: 11500 });
        await sleep(900); await dialog('stargaze', 1900); await sleep(900);
        a.command('prop', { cls: 'shooting', x: mid() + dir * size() * 0.2, y: 2.5, ms: 1300, vars: { '--d': dir } });
        await sleep(800); await dialog('wish', 1700);
        const [rear, front] = (a.where().x < b.where().x) === (dir > 0) ? [a, b] : [b, a];
        act(rear, 'lean', 3400); act(front, 'stargaze', 3400); rear.command('fx', { kind: 'heart', n: 2, gap: 400 });
        await sleep(3500); bond(3);
      },
      // Music is playing: an earbud each, the wire between them, and both
      // heads nodding in time. If the player gives a title, one of them says it.
      async headphones() {
        await meet(0.62); face();
        say('A', pick(['Listen to this.', 'One for you.', 'You have to hear this.'])); act(a, 'give', 900); await sleep(1000);
        a.command('prop', { cls: 'wire', x: mid(), y: 0.56, ms: 7200, vars: { '--w': `${Math.max(10, Math.abs(a.where().x - b.where().x) - size() * 0.3).toFixed(0)}px` } });
        act(a, 'nod', 7000); act(b, 'nod', 7000);
        const title = a.where().title;
        await sleep(1300); say('B', title ? `♪ ${title.slice(0, 30)}` : pick(['Ooh, I love this one.', '♪ ♪ ♪']));
        await sleep(2400); await dialog('headphones', 1400); await sleep(700); bond(2);
      },
      // The machine runs hot: one wilts, the other runs over, fans them and
      // brings ice.
      async comfort() {
        const [hot, helper, H, Pn] = roles2();
        act(hot, 'sweat', 8000);
        helper.command('run', beside(helper, hot, 0.72)); await arrive(5000); face();
        await dialog('comfortask', 1400, { H, P: Pn });
        act(helper, 'fan', 4200); await sleep(1600);
        helper.command('fx', { kind: 'e:🧊', x: mid(), fy: 0.4 }); await sleep(1400);
        act(hot, 'sit', 2600); await dialog('comfortend', 1400, { H, P: Pn });
        hot.command('emote', 'love'); await sleep(1300); bond(3);
      },
    };

    async function run(name, force) {
      if (stopped || !SCENES[name]) return;
      if (busy) {
        if (!force) return;
        cut = true;
        for (let i = 0; i < 40 && busy; i++) await new Promise((r) => setTimeout(r, 50));
      }
      cut = false; busy = true; playing = name;
      mem.played(`scene:${name}`);
      if (force) { for (const e of [a, b]) if (e.where().asleep) e.command('wake'); }
      a.command('direct', true); b.command('direct', true);
      let done = false;
      try { await SCENES[name](); done = true; } catch (e) { /* a pet was picked up, put to sleep… */ }
      a.command('direct', false); b.command('direct', false);
      // Doing things together brings them closer, a little each time.
      if (done && !['quarrel', 'makeup'].includes(name)) bond(1);
      busy = false; playing = '';
      if (opts.onScene) opts.onScene(name, done);
    }
    // What they may play now and how likely: by the hour, the music, the
    // heat, how they get on and what they played last.
    const context = () => { const w = a.where(); return { hour: new Date().getHours(), playing: w.playing, hot: w.hot, bond: mem.bond(combo.id), tiff: mem.tiff(combo.id), memory: mem }; };
    const choose = () => P.pickWeighted(Object.entries(P.sceneWeights(combo, context())).filter(([k]) => SCENES[k]));
    function next() {
      if (stopped || paused) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!stopped && !paused && !busy && can()) { const name = choose(); if (name) await run(name); }
        next();
      }, rand(opts.minGap || 9000, opts.maxGap || 20000));
    }
    next();
    return {
      scene: (name) => run(name || choose() || pick(Object.keys(combo.scenes).filter((k) => combo.scenes[k] > 0)), true),
      allScenes: () => Object.keys(SCENES),
      busy: () => busy,
      playing: () => playing,
      choose, context,
      scenes: () => Object.keys(combo.scenes).filter((k) => combo.scenes[k] > 0 && SCENES[k]),
      // Nothing is staged while the window is hidden.
      pause(on) { paused = !!on; if (paused) clearTimeout(timer); else next(); },
      stop() { stopped = true; clearTimeout(timer); a.command('direct', false); b.command('direct', false); },
    };
  };

  // ---- Reactions: in a duo, what one does, the other notices. ----
  // A camera comes out: the other turns to it and poses. The dentist gets
  // to work (or puts the coat on): the other gets nervous and edges away.
  // A dance: the other joins in or films it. A kiss: a blush. A tantrum:
  // the other comes over to calm it. Sleep: "shh". A new outfit: a
  // compliment. Thrown in the air: "careful!", and afterwards a check that
  // they are all right. You pat one: the other wants one too. Each reaction
  // waits a beat, so it reads as noticing, and has its own cooldown.
  //
  // Smaller than a reaction: whenever one starts doing something, the other
  // glances over (eyes and head, no steps). After a quarrel they do not
  // react to each other's show at all, apart from a cold look.
  const DENTAL = new Set(['scrubs', 'labcoat']);
  const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const QUIET_ACTS = new Set(['idle', 'walkTo', 'runTo', 'sit', 'look', 'sulk', 'fall', 'dangle', 'tumble', 'sleep', 'yawn', 'crouch', 'happy', 'love', 'surprised']);
  P.reactions = function reactions(pets, ids, isBusy, rel) {
    const last = {}; let lastAny = 0, lastGlance = 0;
    const how = () => (rel ? rel() : { bond: P.BOND_START, tiff: false });
    const movesOf = (i) => (P.CHARACTERS[ids[i]] || {}).moves || [];
    const gender = (i) => (P.CHARACTERS[ids[i]] || {}).gender;
    const camera = (i) => movesOf(i).includes('snap') || movesOf(i).includes('photo');
    return function react(i, kind, what) {
      if (pets.length < 2) return;
      const a = pets[i], o = pets[1 - i];
      const wa = a.where(), wo = o.where();
      if (kind === 'say') return;
      if (wa.directed || wo.directed || wo.held || wo.hidden || (isBusy && isBusy())) return;
      const key = `${i}:${kind}:${what}`, t = Date.now();
      const { bond, tiff } = how();
      // The glance: one starts something worth a look, the other looks.
      if (!wo.asleep && !wo.airborne && t - lastGlance > 2500 && (kind !== 'act' || !QUIET_ACTS.has(what))) { lastGlance = t; o.command('glance', wa.x); }
      // Not speaking: nothing more than that look, now and then with a "hmph".
      if (tiff) {
        if (kind !== 'act' && kind !== 'touch' && t - lastAny > 20000 && Math.random() < 0.4) { lastAny = t; setTimeout(() => { try { o.command('line', pickOf(['Hmph.', '…', 'Not looking.'])); } catch (e) { /* gone */ } }, 600); }
        return;
      }
      if (t - (last[key] || 0) < 14000 || t - lastAny < 3000) return;
      const go = (fn, delay = 450) => { last[key] = t; lastAny = t; setTimeout(() => { try { fn(); } catch (e) { /* the pet may be gone */ } }, delay); };
      const face = () => o.command('face', a.where().x);
      const say = (lines) => o.command('line', pickOf(lines));
      const near = (k = 1.1) => { const x = a.where().x, side = wo.x < x ? -1 : 1; o.command('walk', x + side * wa.size * k); };
      const awake = !wo.asleep;
      const mv = (list) => { const own = list.filter((m) => movesOf(1 - i).includes(m)); o.command('move', own.length ? pickOf(own) : 'peace'); };
      const m = kind === 'move' ? what : kind === 'special' ? `special:${what}` : kind === 'act' ? `act:${what}` : kind === 'touch' ? `touch:${what}` : kind;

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
      // A kiss blown across the panel: a blush, and when they are close, one back.
      if (m === 'kiss') return go(() => { face(); if (bond >= 70 && movesOf(1 - i).includes('kiss') && Math.random() < 0.5) o.command('move', 'kiss'); else o.command('emote', 'love'); if (Math.random() < 0.6) say(['♥', 'Aww ♥', '*blushes*']); }, 700);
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
      if (m === 'act:fall' || m === 'act:dangle') {
        return go(() => {
          face(); o.command('emote', 'surprised'); say(['Careful!!', 'Whoa!', 'Put them down!']);
          // Close enough to care: once it is over, over they go to check.
          if (bond >= 45) setTimeout(() => { try { const w2 = a.where(); if (w2.held || w2.airborne || o.where().directed) return; near(1); setTimeout(() => { try { face(); say(['Are you okay?', 'Anything broken?', 'Let me look at you.']); } catch (e) { /* gone */ } }, 1500); } catch (e) { /* gone */ } }, 2600);
        }, 200);
      }
      // You pat or hold one of them: the other would like some of that.
      if (m === 'touch:headpat' || m === 'touch:hold') return go(() => { near(1.05); setTimeout(() => { try { face(); o.command('act', { name: 'cheer', ms: 1300 }); say(['Me too?', 'My turn!', 'And me?']); } catch (e) { /* gone */ } }, 1500); }, 1200);
      if (m === 'touch:tickle') return go(() => { face(); o.command('emote', 'happy'); say(['Hahaha!', 'Get them!', 'Not me next!']); }, 500);
      if (m === 'drone') return go(() => { face(); o.command('act', { name: 'wave', ms: 1600 }); say(['Hi, drone!', 'Get my good side from up there.', 'Don’t fly it into my hair.']); }, 1500);
      if (m === 'deploy') return go(() => { face(); say(['Fingers crossed!', 'Is it Friday? 👀', 'I believe in you.']); }, 700);
      if (m === 'standup') return go(() => { face(); say(['Posture!', 'Shoulders back.', 'I heard that crack.']); }, 1300);
      if (m === 'smilecheck') return go(() => { face(); say(['Any cavities, doctor?', 'Looks perfect from here.', 'Check mine next?']); }, 900);
      if (m === 'pirouette' || m === 'jete') {
        if (camera(1 - i) && Math.random() < 0.6) return go(() => { face(); o.command('move', 'snap'); say(['Hold that! *click*', 'Got it mid-air.', 'Again, for the camera!']); }, 900);
        return go(() => { face(); o.command('act', { name: 'cheer', ms: 1500 }); say(['Brava!', 'Encore!', 'Ten out of ten.']); }, 1600);
      }
      if (m === 'code') return go(() => { face(); o.command('line', pickOf(['You got this!', 'Ship it! 🚀', 'Is it Friday? 👀'])); }, 4200);
      if (m === 'coffee') return go(() => { face(); say(['Make me one too ☕', 'Third today?', 'Smells good!']); }, 900);
      if (kind === 'special') return go(() => { face(); o.command('emote', 'happy'); say(['Wooo!', 'Show-off ♥', 'Again!']); }, 600);
      return undefined;
    };
  };

  // One pet or a combo on a stage, behind the same face as one engine.
  // opts: contained, state, onShape(rects), onStatus(st), director (default true), calm.
  P.createCast = function createCast(stage, cfg, opts = {}) {
    let pets = [], director = null, comboId = '', bubbleTimer = null, nearCheck = null, wasNear = true, nearAt = 0, paused = false, calm = !!opts.calm;
    let lastState = opts.state || null;
    // One memory for whoever is on the stage (a duo shares it).
    const memory = P.createMemory(opts.state && opts.state.stats && opts.state.stats.mem);
    const shapes = [];
    // One clock steps both pets and every effect on the stage, so a duo
    // makes one frame where two clocks would make two.
    const clock = root.EdgePetEngine.createClock ? root.EdgePetEngine.createClock(stage, null, opts.rates) : null;
    const layer = () => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0'; stage.append(d); return d; };
    const castConfig = (c, id, i) => ({ ...c, character: id, palette: '', colors: null, accessory: 'auto', name: '', outfit: '', ...((P.CHARACTERS[id] || {}).traits || {}), _seat: i });
    const rel = () => ({ bond: memory.bond(comboId), tiff: memory.tiff(comboId) });

    // Put the two together (drag one next to the other, or they wander
    // close) and they notice: glad of it, with a hug if they are close, or a
    // cold shoulder if they have quarrelled. Checked when one of them stops
    // doing something, not on a clock.
    function together(combo) {
      const [a, b] = pets; if (!a || !b) return;
      const wa = a.where(), wb = b.where();
      const near = Math.abs(wa.x - wb.x) < Math.max(wa.size, wb.size) * 1.15 && !wa.held && !wb.held && !wa.airborne && !wb.airborne;
      const was = wasNear; wasNear = near;
      if (!near || was || (director && director.busy()) || Date.now() - nearAt < 15000 || wa.asleep || wb.asleep || wa.directed || wb.directed) return;
      nearAt = Date.now();
      const { bond, tiff } = rel();
      if (tiff) {
        a.command('face', wa.x - (wb.x - wa.x)); b.command('face', wb.x - (wa.x - wb.x));
        a.command('act', { name: 'huff', ms: 2200 }); b.command('act', { name: 'huff', ms: 2200 });
        setTimeout(() => a.command('line', '…'), 300); setTimeout(() => b.command('line', 'Hmph.'), 1300);
        return;
      }
      a.command('face', wb.x); b.command('face', wa.x);
      if (bond >= 75) { a.command('act', { name: 'hug', ms: 2200 }); b.command('act', { name: 'hug', ms: 2200 }); a.command('fx', { kind: 'heart', n: 4, gap: 150 }); }
      else { a.command('emote', 'love'); b.command('emote', 'love'); }
      memory.addBond(combo.id, 1);
      const lines = (combo.lines && combo.lines.together) || [[['A', 'There you are!'], ['B', 'Missed you ♥']], [['B', 'Hi, you.'], ['A', 'Hi yourself ♥']], [['A', 'Together again!'], ['B', 'Best team ♥']]];
      const pair = lines[Math.floor(Math.random() * lines.length)];
      pair.forEach(([who, t], i) => setTimeout(() => (who === 'A' ? a : b).command('line', t), 300 + i * 1300));
    }
    // Two speech bubbles never sit on top of each other: side by side if
    // there is room, else the later one goes above the first. Watched only
    // while both are up.
    function apart() {
      const [a, b] = pets; if (!a || !b || !a.bubbleBox) return false;
      const A = a.bubbleBox(), B = b.bubbleBox();
      if (!A.shown || !B.shown) { a.setBubbleNudge(0, 0); b.setBubbleNudge(0, 0); return false; }
      const [L, R, eL, eR] = A.x <= B.x ? [A, B, a, b] : [B, A, b, a];
      const overlapX = L.x + L.w + 8 - R.x;
      const overlapY = Math.min(L.y + L.h, R.y + R.h) - Math.max(L.y, R.y);
      if (overlapX <= 0 || overlapY <= 0) { a.setBubbleNudge(0, 0); b.setBubbleNudge(0, 0); return true; }
      const roomL = L.x - 4, roomR = R.W - 4 - (R.x + R.w);
      let dl = Math.min(roomL, overlapX / 2), dr = Math.min(roomR, overlapX - dl);
      dl = Math.min(roomL, overlapX - dr);
      if (dl + dr >= overlapX - 0.5) { eL.setBubbleNudge(-dl, 0); eR.setBubbleNudge(dr, 0); }
      else { eL.setBubbleNudge(0, 0); eR.setBubbleNudge(0, -(L.h + 6)); }
      return true;
    }
    function watchBubbles() {
      if (bubbleTimer || paused) return;
      bubbleTimer = setInterval(() => { if (!apart()) { clearInterval(bubbleTimer); bubbleTimer = null; } }, 120);
    }

    function build(c) {
      if (director) { director.stop(); director = null; }
      clearTimeout(nearCheck); nearCheck = null; clearInterval(bubbleTimer); bubbleTimer = null;
      if (pets[0]) lastState = pets[0].state();
      pets.forEach((e) => e.destroy());
      stage.replaceChildren(); pets = []; shapes.length = 0;
      const combo = c.combo && P.COMBO_BY_ID[c.combo];
      comboId = combo ? combo.id : '';
      const configs = combo ? combo.cast.map((id, i) => castConfig(c, id, i)) : [c];
      const react = combo ? P.reactions(pets, combo.cast, () => !!(director && director.busy()), rel) : null;
      configs.forEach((pc, i) => {
        pets.push(root.EdgePetEngine.create({
          onAct: combo ? (kind, what) => {
            if (kind === 'say') { watchBubbles(); return; }
            react(i, kind, what);
            if (kind === 'act') { clearTimeout(nearCheck); nearCheck = setTimeout(() => together(combo), 500); }
          } : null,
          stage: layer(), contained: !!opts.contained, config: pc, memory, calm, clock,
          bond: combo ? rel : null,
          state: i === 0 ? lastState : null,
          onShape: opts.onShape ? (rects) => { shapes[i] = rects; opts.onShape([].concat(...shapes.filter(Boolean))); } : null,
          onStatus: i === 0 && opts.onStatus ? (st) => opts.onStatus({ ...st, combo: comboId }) : null,
        }));
      });
      if (combo) { pets[0].setPartner(() => pets[1] && pets[1].where()); pets[1].setPartner(() => pets[0] && pets[0].where()); wasNear = true; }
      if (combo && opts.director !== false) director = P.createDirector(combo, pets[0], pets[1], { ...(opts.directorGaps || {}), memory });
      if (paused) { pets.forEach((e) => e.pause(true)); if (director) director.pause(true); }
    }
    build(cfg);
    return {
      setConfig(c) {
        if ((c.combo || '') !== comboId) return build(c);
        const combo = comboId && P.COMBO_BY_ID[comboId];
        pets.forEach((e, i) => e.setConfig(combo ? castConfig(c, combo.cast[i], i) : c));
        return undefined;
      },
      // From the person (the Pet page, a menu, the tray): it counts as you.
      command(name, arg) {
        if (name === 'scene') { if (director) director.scene(arg); return; }
        pets.forEach((e) => e.command(name, arg, 'you'));
      },
      pointer(x, y) { pets.forEach((e) => e.pointer(x, y)); },
      signal(k, d) { pets.forEach((e) => e.signal(k, d)); },
      // A touch anywhere on the panel: you are here.
      presence() { pets.forEach((e) => e.presence()); },
      // Hidden window or panel off: nothing runs, nothing is staged.
      pause(on) { paused = !!on; pets.forEach((e) => e.pause(paused)); if (director) director.pause(paused); if (paused) { clearInterval(bubbleTimer); bubbleTimer = null; clearTimeout(nearCheck); } if (clock) { if (paused) clock.stop(); else clock.start(); } },
      setCalm(on) { calm = !!on; pets.forEach((e) => e.setCalm(calm)); },
      state() { return pets[0].state(); },
      memory: () => memory,
      relationship: () => (comboId ? { ...rel(), name: P.bondName(memory.bond(comboId)) } : null),
      engines: () => pets,
      director: () => director,
      clock: () => clock,
      destroy() { if (director) director.stop(); clearTimeout(nearCheck); clearInterval(bubbleTimer); pets.forEach((e) => e.destroy()); if (clock) clock.dispose(); stage.replaceChildren(); },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
