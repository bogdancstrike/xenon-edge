// EdgeLine Pet: the characters, drawn as SVG with named parts that pet.css
// animates (legs, arms, tail, ears, eyes, lids, mouths, brows). Twenty-four
// are drawn here (animals, the anime friends, Bog and Mia); the ten other
// people are put together from parts in pet-people.js, which makes 34.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every character uses a 120 x 120 box with the ground at y = 114, three
// colour variables (--c1 main, --c2 belly / face / glow, --c3 detail) and the
// shared --ink and --blush. Faces are switched by data attributes on the root
// <svg> (data-mouth, data-eyes, data-brow); see pet.css.
(function (root) {
  'use strict';

  const P = root.EdgePet = root.EdgePet || {};

  // Mouth set, centred on (0, 0). Characters may replace it (Pip's beak).
  const MOUTHS = `
    <path class="m m-smile" d="M-5 0 Q-2.5 3.2 0 0 Q2.5 3.2 5 0" />
    <path class="m m-grin fill" d="M-6 -.5 Q0 8 6 -.5 Z" /><path class="m m-grin tongue" d="M-2.6 3.4 Q0 1.6 2.6 3.4 Q0 5.6 -2.6 3.4Z" />
    <ellipse class="m m-open fill" rx="3.4" ry="4.2" cy="1.6" /><ellipse class="m m-open tongue" rx="2.2" ry="1.6" cy="3.6" />
    <path class="m m-frown" d="M-4.5 3 Q0 -1.2 4.5 3" />
    <path class="m m-flat" d="M-3.5 1.2 L3.5 1.2" />
    <circle class="m m-o fill" r="2.1" cy="1.4" />
    <path class="m m-angry" d="M-5.5 2.4 L-2.7 .2 L0 2.4 L2.7 .2 L5.5 2.4" />
    <path class="m m-munch fill" d="M-4 0 Q0 5 4 0 Q0 2 -4 0Z" />`;

  // One eye at (0, 0): ball (looks around), lid (blinks, sleeps), and the
  // alternative eyes (happy arcs, X for dizzy, hearts for love, half-closed).
  const eye = (rx, ry, lid) => `
    <g class="pet-eyeball"><ellipse rx="${rx}" ry="${ry}" class="eye-dark" /><ellipse class="eye-iris" rx="${(rx * 0.8).toFixed(2)}" ry="${(ry * 0.5).toFixed(2)}" cy="${(ry * 0.42).toFixed(2)}" /><circle class="eye-shine" r="${(rx * 0.4).toFixed(2)}" cx="${(rx * 0.3).toFixed(2)}" cy="${(-ry * 0.36).toFixed(2)}" /><circle class="eye-shine" r="${(rx * 0.17).toFixed(2)}" cx="${(-rx * 0.38).toFixed(2)}" cy="${(ry * 0.34).toFixed(2)}" /></g>
    <g class="pet-lid"><ellipse rx="${rx + 1.3}" ry="${ry + 1.3}" fill="${lid}" /><path d="M${-rx} ${ry * 0.15} Q0 ${ry + 1.2} ${rx} ${ry * 0.15}" class="lid-line" /></g>
    <path class="e-alt e-happy" d="M${-rx} 1.5 Q0 ${-ry} ${rx} 1.5" />
    <path class="e-alt e-dizzy" d="M${-rx * 0.8} ${-ry * 0.7} L${rx * 0.8} ${ry * 0.7} M${rx * 0.8} ${-ry * 0.7} L${-rx * 0.8} ${ry * 0.7}" />
    <path class="e-alt e-love" d="M0 ${ry * 0.75} C${-rx * 1.6} ${-ry * 0.2} ${-rx * 0.6} ${-ry * 1.3} 0 ${-ry * 0.35} C${rx * 0.6} ${-ry * 1.3} ${rx * 1.6} ${-ry * 0.2} 0 ${ry * 0.75}Z" />
    <path class="e-alt e-half" d="M${-rx} 0 L${rx} 0 M${-rx * 0.8} 1.4 Q0 ${ry * 0.9} ${rx * 0.8} 1.4" />`;

  const eyes = (lx, rx, y, erx, ery, lid) => `
    <g class="pet-eye" transform="translate(${lx} ${y})">${eye(erx, ery, lid)}</g>
    <g class="pet-eye" transform="translate(${rx} ${y})">${eye(erx, ery, lid)}</g>`;

  const brows = (lx, rx, y) => `
    <g class="pet-brows">
      <path class="b-angry" d="M${lx - 5} ${y - 2} L${lx + 4} ${y + 1.6} M${rx + 5} ${y - 2} L${rx - 4} ${y + 1.6}" />
      <path class="b-sad" d="M${lx - 5} ${y + 1.4} L${lx + 4} ${y - 1.6} M${rx + 5} ${y + 1.4} L${rx - 4} ${y - 1.6}" />
      <path class="b-up" d="M${lx - 4.5} ${y - 1} Q${lx} ${y - 4} ${lx + 4.5} ${y - 1} M${rx - 4.5} ${y - 1} Q${rx} ${y - 4} ${rx + 4.5} ${y - 1}" />
    </g>`;

  const cheeks = (lx, rx, y, r = 4.2) => `
    <g class="pet-cheeks"><ellipse cx="${lx}" cy="${y}" rx="${r}" ry="${r * 0.62}" /><ellipse cx="${rx}" cy="${y}" rx="${r}" ry="${r * 0.62}" /></g>`;

  // Eyeliner: hugs the top of each eye, thickens to the outer corner and ends
  // in a short tapered flick, with two small lashes. Drawn for the right eye
  // (outer corner to the right) and mirrored for the left.
  const LINER = (w) => `<path d="M-3.7 -3.1 C -2.6 -6.6, 2.5 -6.9, 4.3 -2.5 L${(6.6 * w).toFixed(2)} -4.2 L4.5 -0.7 C 3.3 -5.3, -2.3 -5.9, -3.7 -3.1 Z" fill="#1E1B24" /><path d="M3.1 -4.4 l1.3 -1.5 M1.6 -5.3 l.7 -1.6" stroke="#1E1B24" stroke-width=".55" stroke-linecap="round" fill="none" />`;
  const liner = (lx, rx, y, erx = 4.2, ery = 5.6, w = 1) => {
    const sx = (erx / 4.2).toFixed(3), sy = (ery / 5.6).toFixed(3);
    return `<g class="pet-liner"><g transform="translate(${lx} ${y}) scale(-${sx} ${sy})">${LINER(w)}</g><g transform="translate(${rx} ${y}) scale(${sx} ${sy})">${LINER(w)}</g></g>`;
  };

  P.PARTS = { liner: (...a) => liner(...a), eyes: (...a) => eyes(...a), brows: (...a) => brows(...a), cheeks: (...a) => cheeks(...a), get MOUTHS() { return MOUTHS; } };

  P.CHARACTERS = {
    mochi: {
      name: 'Mochi', kind: 'Cat', gender: 'f', voice: 'meow', accessory: 'bow', special: 'pounce', blurb: 'A round tabby who loves naps, head pats and chasing balls.',
      traits: { playful: 60, lazy: 55, grumpy: 30, chatty: 55, speed: 100 },
      palettes: [
        { id: 'tabby', label: 'Tabby', c1: '#F4A259', c2: '#FFF1DE', c3: '#D9773A' },
        { id: 'grey', label: 'Grey', c1: '#9AA3B5', c2: '#EEF1F6', c3: '#6F7891' },
        { id: 'midnight', label: 'Midnight', c1: '#3A3A48', c2: '#E8E2F4', c3: '#24242E' },
        { id: 'snow', label: 'Snow', c1: '#F3EEE6', c2: '#FFFFFF', c3: '#D7CBB8' },
        { id: 'peach', label: 'Peach', c1: '#F7B7A3', c2: '#FFF3EE', c3: '#E0846B' },
      ],
      anchor: { head: [60, 26], eyes: [60, 50, 10], neck: [60, 72, 20], headR: 25 },
      svg: () => `
        <g class="pet-tail"><path d="M84 96 C 104 94, 110 74, 100 60" class="stroke-c1" stroke-width="7.5" fill="none" stroke-linecap="round" /><path d="M101 63 C 104 68, 105 72, 104 76" class="stroke-c3" stroke-width="7.5" fill="none" stroke-linecap="round" opacity=".55" /></g>
        <g class="pet-legL"><ellipse cx="47" cy="108" rx="7.5" ry="6.2" class="c1" /><ellipse cx="47" cy="111" rx="5" ry="2.6" class="c2" /></g>
        <g class="pet-legR"><ellipse cx="73" cy="108" rx="7.5" ry="6.2" class="c1" /><ellipse cx="73" cy="111" rx="5" ry="2.6" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="28" ry="19.5" class="c1" /><ellipse cx="60" cy="95" rx="16" ry="12.5" class="c2" />
          <path d="M36 86 q5 -2 7 2 M37 94 q5 -2 7 2 M84 86 q-5 -2 -7 2 M83 94 q-5 -2 -7 2" class="stroke-c3" stroke-width="2.2" fill="none" stroke-linecap="round" /></g>
        <g class="pet-armL"><ellipse cx="42" cy="96" rx="6" ry="7.5" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="78" cy="96" rx="6" ry="7.5" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M37 41 L35 15 L56 30 Z" class="c1" /><path d="M40 35 L39.5 21 L50 29 Z" class="blush" opacity=".8" /></g>
          <g class="pet-earR"><path d="M83 41 L85 15 L64 30 Z" class="c1" /><path d="M80 35 L80.5 21 L70 29 Z" class="blush" opacity=".8" /></g>
          <circle cx="60" cy="50" r="25" class="c1" />
          <path d="M53 27 q2 6 0 10 M60 26 q1.6 6.5 0 11 M67 27 q-2 6 0 10" class="stroke-c3" stroke-width="2.4" fill="none" stroke-linecap="round" />
          <ellipse cx="60" cy="59" rx="12" ry="8.5" class="c2" />
          ${eyes(50, 70, 49, 4.4, 5.4, 'var(--c1)')}
          ${brows(50, 70, 41)}
          ${cheeks(43, 77, 58)}
          <path d="M57.6 55 L62.4 55 L60 57.6 Z" class="blush" />
          <g class="pet-mouth" transform="translate(60 59.6)">${MOUTHS}</g>
          <path d="M44 57 L33 55 M44 60 L33 61 M76 57 L87 55 M76 60 L87 61" class="whisker" />
        </g>`,
    },

    momo: {
      name: 'Momo', kind: 'Bunny', gender: 'f', voice: 'pyon', accessory: 'flower', special: 'superhop',
      traits: { playful: 80, lazy: 30, grumpy: 10, chatty: 45, speed: 120 },
      blurb: 'A shy, bouncy bunny. Hops everywhere and melts at head pats.',
      palettes: [
        { id: 'cotton', label: 'Cotton', c1: '#F4EEEA', c2: '#FFB8CB', c3: '#D9CCC4' },
        { id: 'caramel', label: 'Caramel', c1: '#C8A27E', c2: '#FFC9D6', c3: '#A9805C' },
        { id: 'smoke', label: 'Smoke', c1: '#AEB4C2', c2: '#FFC4D4', c3: '#8C93A3' },
        { id: 'cocoa', label: 'Cocoa', c1: '#7A5A4A', c2: '#FFB3C6', c3: '#5E4337' },
        { id: 'lilac', label: 'Lilac', c1: '#CDB8F0', c2: '#FFC2DF', c3: '#A891D8' },
      ],
      anchor: { head: [60, 30], eyes: [60, 52, 10], neck: [60, 74, 19], headR: 23 },
      svg: () => `
        <g class="pet-tail"><circle cx="85" cy="97" r="6.5" fill="#fff" opacity=".95" /></g>
        <g class="pet-legL"><ellipse cx="46" cy="110" rx="9.5" ry="4.6" class="c1" /><ellipse cx="44" cy="110.5" rx="3" ry="1.8" class="c2" /></g>
        <g class="pet-legR"><ellipse cx="74" cy="110" rx="9.5" ry="4.6" class="c1" /><ellipse cx="76" cy="110.5" rx="3" ry="1.8" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="92" rx="24" ry="18" class="c1" /><ellipse cx="60" cy="96" rx="14" ry="12" fill="#fff" opacity=".55" /></g>
        <g class="pet-armL"><ellipse cx="45" cy="95" rx="5" ry="6.5" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="75" cy="95" rx="5" ry="6.5" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><ellipse cx="49" cy="18" rx="6.5" ry="18" transform="rotate(-12 49 18)" class="c1" /><ellipse cx="49" cy="19" rx="3.2" ry="13" transform="rotate(-12 49 19)" class="c2" /></g>
          <g class="pet-earR"><ellipse cx="71" cy="18" rx="6.5" ry="18" transform="rotate(12 71 18)" class="c1" /><ellipse cx="71" cy="19" rx="3.2" ry="13" transform="rotate(12 71 19)" class="c2" /></g>
          <circle cx="60" cy="53" r="23" class="c1" />
          <ellipse cx="60" cy="62" rx="10" ry="6.5" fill="#fff" opacity=".6" />
          ${eyes(50, 70, 51, 4.8, 6.2, 'var(--c1)')}
          ${brows(50, 70, 42.5)}
          ${cheeks(43, 77, 60, 4.4)}
          <path d="M58 58.2 L62 58.2 L60 60.4 Z" class="c2" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
        </g>`,
    },

    yuki: {
      name: 'Yuki', kind: 'Fox', gender: 'f', voice: 'kon kon', accessory: 'none', special: 'foxfire',
      traits: { playful: 75, lazy: 30, grumpy: 35, chatty: 65, speed: 115 },
      blurb: 'A clever little kitsune with a huge fluffy tail. Loves music and mischief.',
      palettes: [
        { id: 'autumn', label: 'Autumn', c1: '#F28B3C', c2: '#FFF4E6', c3: '#3B2A24' },
        { id: 'arctic', label: 'Arctic', c1: '#EEF1F7', c2: '#FFFFFF', c3: '#8E9AB0' },
        { id: 'sakura', label: 'Sakura', c1: '#F6A6C1', c2: '#FFF3F8', c3: '#9C4D6B' },
        { id: 'silver', label: 'Silver', c1: '#A9AFC0', c2: '#F7F8FB', c3: '#3F4452' },
        { id: 'spirit', label: 'Spirit', c1: '#8E7CF0', c2: '#E9E4FF', c3: '#3A2F7A' },
      ],
      anchor: { head: [60, 27], eyes: [60, 49, 10], neck: [60, 72, 19], headR: 24 },
      svg: () => `
        <g class="pet-tail"><path d="M80 100 C 110 104, 120 72, 100 54 C 106 72, 98 86, 82 88 Z" class="c1" /><path d="M100 54 C 112 60, 113 72, 107 79 C 106 70, 104 62, 100 54 Z" class="c2" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="108" rx="6.5" ry="6.2" class="c1" /><ellipse cx="48" cy="111" rx="5" ry="3" class="c3" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="108" rx="6.5" ry="6.2" class="c1" /><ellipse cx="72" cy="111" rx="5" ry="3" class="c3" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="23" ry="18.5" class="c1" /><path d="M48 80 Q60 92 72 80 L70 98 L65 94 L60 99 L55 94 L50 98 Z" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="46" cy="96" rx="5" ry="7" class="c1" /><ellipse cx="46" cy="101" rx="4" ry="2.4" class="c3" /></g>
        <g class="pet-armR"><ellipse cx="74" cy="96" rx="5" ry="7" class="c1" /><ellipse cx="74" cy="101" rx="4" ry="2.4" class="c3" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M37 40 L33 8 L56 27 Z" class="c1" /><path d="M40 33 L37.5 15 L50 27 Z" class="c2" opacity=".85" /><path d="M33 8 L35.5 17 L39 14 Z" class="c3" /></g>
          <g class="pet-earR"><path d="M83 40 L87 8 L64 27 Z" class="c1" /><path d="M80 33 L82.5 15 L70 27 Z" class="c2" opacity=".85" /><path d="M87 8 L84.5 17 L81 14 Z" class="c3" /></g>
          <path d="M36 54 L30 62 L42 60 Z M84 54 L90 62 L78 60 Z" class="c1" />
          <circle cx="60" cy="49" r="24" class="c1" />
          <path d="M38 55 Q60 80 82 55 Q70 62 60 59 Q50 62 38 55 Z" class="c2" />
          ${eyes(50, 70, 48, 4.8, 6.2, 'var(--c1)')}
          ${brows(50, 70, 39.5)}
          ${cheeks(42, 78, 58, 4)}
          <ellipse cx="60" cy="58" rx="2.8" ry="2" class="c3" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
        </g>`,
    },

    kenta: {
      name: 'Kenta', kind: 'Shiba swordsman', gender: 'm', voice: 'wan wan', accessory: 'none', special: 'slash',
      traits: { playful: 85, lazy: 25, grumpy: 20, chatty: 60, speed: 120 },
      blurb: 'A wandering shiba swordsman with a katana on his back. Loyal, goofy, unbeatable at fetch.',
      palettes: [
        { id: 'red', label: 'Red', c1: '#E08E45', c2: '#FFF5E8', c3: '#A85F27' },
        { id: 'sesame', label: 'Sesame', c1: '#B98A5C', c2: '#FFF3E2', c3: '#5A4636' },
        { id: 'tan', label: 'Black & tan', c1: '#3A3233', c2: '#F6EADB', c3: '#C98A4B' },
        { id: 'cream', label: 'Cream', c1: '#F1DCB8', c2: '#FFFBF3', c3: '#CFAF7F' },
        { id: 'husky', label: 'Husky', c1: '#8E97A8', c2: '#FFFFFF', c3: '#5C6576' },
      ],
      anchor: { head: [60, 27], eyes: [60, 49, 10], neck: [60, 72, 20], headR: 24 },
      svg: () => `
        <g class="pet-sword"><rect x="57" y="40" width="5" height="62" rx="2.2" transform="rotate(-38 60 80)" fill="#D9DEE8" /><rect x="57" y="40" width="1.6" height="62" transform="rotate(-38 60 80)" fill="#fff" opacity=".8" /><rect x="55" y="96" width="9" height="3" rx="1.4" transform="rotate(-38 60 80)" fill="#E9B949" /><rect x="57.3" y="99" width="4.4" height="17" rx="2" transform="rotate(-38 60 80)" fill="#2B2238" /><path d="M58 101 l4 3 M58 105 l4 3 M58 109 l4 3" transform="rotate(-38 60 80)" stroke="#C0392B" stroke-width="1.2" /></g>
        <g class="pet-tail"><path d="M83 92 C 102 94, 106 74, 95 70 C 87 67, 84 77, 92 80" class="stroke-c1" stroke-width="7.5" fill="none" stroke-linecap="round" /><path d="M95 73 C 99 75, 98 79, 94 79" class="stroke-c2" stroke-width="3" fill="none" stroke-linecap="round" /></g>
        <g class="pet-legL"><ellipse cx="47" cy="108" rx="7" ry="6.2" class="c1" /><ellipse cx="47" cy="111" rx="5.4" ry="3" class="c2" /></g>
        <g class="pet-legR"><ellipse cx="73" cy="108" rx="7" ry="6.2" class="c1" /><ellipse cx="73" cy="111" rx="5.4" ry="3" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="26" ry="19" class="c1" /><ellipse cx="60" cy="95" rx="14" ry="13" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="44" cy="97" rx="5.5" ry="7" class="c1" /><ellipse cx="44" cy="102" rx="4.4" ry="2.4" class="c2" /></g>
        <g class="pet-armR"><ellipse cx="76" cy="97" rx="5.5" ry="7" class="c1" /><ellipse cx="76" cy="102" rx="4.4" ry="2.4" class="c2" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M37 38 C 36 26, 38 18, 41 13 C 47 18, 53 23, 55 28 Z" class="c1" /><path d="M41 32 C 41 26, 42 21, 43 18 C 46 21, 49 24, 50 27 Z" class="c3" opacity=".6" /></g>
          <g class="pet-earR"><path d="M83 38 C 84 26, 82 18, 79 13 C 73 18, 67 23, 65 28 Z" class="c1" /><path d="M79 32 C 79 26, 78 21, 77 18 C 74 21, 71 24, 70 27 Z" class="c3" opacity=".6" /></g>
          <circle cx="60" cy="49" r="24" class="c1" />
          <path d="M38 52 C 40 72, 80 72, 82 52 C 74 60, 66 57, 60 55 C 54 57, 46 60, 38 52 Z" class="c2" />
          <ellipse cx="50" cy="39.5" rx="3" ry="2" class="c2" /><ellipse cx="70" cy="39.5" rx="3" ry="2" class="c2" />
          <path d="M36.5 36 Q60 27 83.5 36 L83 41.5 Q60 32.5 37 41.5 Z" fill="#F4F1EA" /><circle cx="60" cy="33.6" r="3.1" fill="#D7263D" />
          <path d="M83 37 L94 33 L92 38 L96 42 L84 41 Z" fill="#F4F1EA" class="pet-band" />
          ${eyes(50, 70, 48, 4.6, 5.8, 'var(--c1)')}
          ${brows(50, 70, 39)}
          ${cheeks(42, 78, 59, 4)}
          <ellipse cx="60" cy="56.5" rx="3.6" ry="2.6" class="ink" />
          <g class="pet-mouth" transform="translate(60 61)">${MOUTHS}</g>
        </g>`,
    },

    kage: {
      name: 'Kage', kind: 'Red panda ninja', gender: 'm', voice: 'shh', accessory: 'none', special: 'vanish',
      traits: { playful: 45, lazy: 30, grumpy: 60, chatty: 20, speed: 140 },
      blurb: 'A red panda ninja. Silent, quick, and gone in a puff of smoke when poked too often.',
      palettes: [
        { id: 'ember', label: 'Ember', c1: '#C8553D', c2: '#FFF1E6', c3: '#2B2238' },
        { id: 'shadow', label: 'Shadow', c1: '#4A4458', c2: '#EDE8F5', c3: '#1C1826' },
        { id: 'moss', label: 'Moss', c1: '#6E8B4E', c2: '#F3F7EA', c3: '#26301C' },
        { id: 'indigo', label: 'Indigo', c1: '#4C5FB5', c2: '#EEF1FF', c3: '#1B2140' },
        { id: 'sand', label: 'Sand', c1: '#C9A46B', c2: '#FFF8EA', c3: '#3A2E22' },
      ],
      anchor: { head: [60, 28], eyes: [60, 49, 10], neck: [60, 72, 20], headR: 24 },
      svg: () => `
        <g class="pet-tail"><path d="M82 98 C 104 100, 112 82, 104 66" class="stroke-c1" stroke-width="10" fill="none" stroke-linecap="round" /><path d="M93 96 l5 -5 M101 88 l5 -3 M105 78 l5 -1" class="stroke-c3" stroke-width="3.2" stroke-linecap="round" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="108" rx="6.8" ry="6.2" class="c3" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="108" rx="6.8" ry="6.2" class="c3" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="24" ry="19" class="c3" /><path d="M42 80 L78 96 L76 101 L40 86 Z" fill="#7A2E3B" /><ellipse cx="60" cy="96" rx="9" ry="3" fill="#E9B949" opacity=".9" /></g>
        <g class="pet-armL"><ellipse cx="44" cy="96" rx="5.5" ry="7" class="c3" /><rect x="40" y="92" width="8" height="3" rx="1.2" fill="#F4F1EA" /></g>
        <g class="pet-armR"><ellipse cx="76" cy="96" rx="5.5" ry="7" class="c3" /><rect x="72" y="92" width="8" height="3" rx="1.2" fill="#F4F1EA" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M38 40 C 34 28, 38 18, 47 20 C 52 24, 53 30, 52 33 Z" class="c1" /><path d="M41 34 C 39 28, 41 23, 46 24 C 49 27, 49 30, 48 32 Z" class="c2" /></g>
          <g class="pet-earR"><path d="M82 40 C 86 28, 82 18, 73 20 C 68 24, 67 30, 68 33 Z" class="c1" /><path d="M79 34 C 81 28, 79 23, 74 24 C 71 27, 71 30, 72 32 Z" class="c2" /></g>
          <circle cx="60" cy="49" r="24" class="c1" />
          <path d="M44 44 C 46 38, 54 38, 56 44 C 54 50, 46 50, 44 44 Z M64 44 C 66 38, 74 38, 76 44 C 74 50, 66 50, 64 44 Z" class="c2" />
          ${eyes(50, 70, 48, 4.6, 5.6, 'var(--c2)')}
          ${brows(50, 70, 39.5)}
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
          <path d="M37 54 Q60 50 83 54 Q82 70 60 73 Q38 70 37 54 Z" class="c3" />
          <path d="M44 58 Q60 55 76 58" stroke="#fff" stroke-width=".8" opacity=".25" fill="none" />
          <path d="M36 33 Q60 24 84 33 L84 39 Q60 30 36 39 Z" class="c3" /><rect x="53" y="28.5" width="14" height="7" rx="1.6" fill="#B8C0CC" stroke="#7B8594" stroke-width=".8" /><path d="M57 32 h6 M60 30 v4" stroke="#4A5260" stroke-width=".9" />
          <path d="M84 35 C 94 32, 100 36, 106 32 C 102 38, 96 40, 84 39 Z" class="c3 pet-band" />
        </g>`,
    },

    ember: {
      name: 'Ember', kind: 'Baby dragon', gender: 'm', voice: 'rawr', accessory: 'none', special: 'fire',
      traits: { playful: 65, lazy: 40, grumpy: 55, chatty: 50, speed: 100 },
      blurb: 'A pocket dragon with flappy wings. Puffs smoke when cross, breathes fire on request.',
      palettes: [
        { id: 'violet', label: 'Violet', c1: '#7C6CF2', c2: '#FFD36E', c3: '#5847C9' },
        { id: 'ruby', label: 'Ruby', c1: '#F25F5C', c2: '#FFE08A', c3: '#C2403D' },
        { id: 'jade', label: 'Jade', c1: '#3DBE8B', c2: '#FFE9A8', c3: '#2A8F68' },
        { id: 'frost', label: 'Frost', c1: '#5EC8E5', c2: '#F3FBFF', c3: '#3B98B8' },
        { id: 'onyx', label: 'Onyx', c1: '#3C3D4A', c2: '#FF9F5A', c3: '#24252F' },
      ],
      anchor: { head: [60, 27], eyes: [60, 47, 10.5], neck: [60, 70, 20], headR: 24 },
      svg: () => `
        <g class="pet-tail"><path d="M82 100 C 98 102, 108 92, 106 80" class="stroke-c1" stroke-width="7" fill="none" stroke-linecap="round" /><path d="M101 80 L106 70 L111 80 Z" class="c2" /></g>
        <g class="pet-armL"><path d="M45 78 L20 60 L25 72 L15 74 L26 81 L18 86 L42 88 Z" class="c3" /></g>
        <g class="pet-armR"><path d="M75 78 L100 60 L95 72 L105 74 L94 81 L102 86 L78 88 Z" class="c3" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="108" rx="7.5" ry="6.4" class="c1" /><path d="M43 112 l2 -3 l2 3 l2 -3 l2 3" class="stroke-c2" stroke-width="1.4" fill="none" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="108" rx="7.5" ry="6.4" class="c1" /><path d="M67 112 l2 -3 l2 3 l2 -3 l2 3" class="stroke-c2" stroke-width="1.4" fill="none" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="25" ry="20" class="c1" /><ellipse cx="60" cy="94" rx="14" ry="14" class="c2" />
          <path d="M50 88 L70 88 M49 94 L71 94 M51 100 L69 100" class="stroke-c3" stroke-width="1.4" opacity=".45" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M45 32 C 40 22, 42 14, 47 10 C 47 18, 50 24, 52 29 Z" class="c2" /></g>
          <g class="pet-earR"><path d="M75 32 C 80 22, 78 14, 73 10 C 73 18, 70 24, 68 29 Z" class="c2" /></g>
          <path d="M55 27 L58 21 L61 27 M61 27 L64 22 L67 28" class="c3" />
          <circle cx="60" cy="48" r="24" class="c1" />
          <ellipse cx="60" cy="60" rx="13" ry="8.6" class="c2" opacity=".55" />
          <circle cx="56" cy="57" r="1.1" class="ink" /><circle cx="64" cy="57" r="1.1" class="ink" />
          ${eyes(49.5, 70.5, 46.5, 4.8, 6, 'var(--c1)')}
          ${brows(49.5, 70.5, 38.5)}
          ${cheeks(42, 78, 55)}
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
        </g>`,
    },

    luna: {
      name: 'Luna', kind: 'Owl witch', gender: 'f', voice: 'hoo', accessory: 'none', special: 'spell', nocturnal: true,
      traits: { playful: 35, lazy: 55, grumpy: 45, chatty: 50, speed: 85 },
      blurb: 'A night owl witch. Up all night reading the stars, grumpy at noon, casts colourful spells.',
      palettes: [
        { id: 'dusk', label: 'Dusk', c1: '#8D6CC9', c2: '#F3E9FF', c3: '#4B2E83' },
        { id: 'snowy', label: 'Snowy', c1: '#E6E9F2', c2: '#FFFFFF', c3: '#7C8597' },
        { id: 'barn', label: 'Barn', c1: '#C99B6D', c2: '#FFF3E0', c3: '#7A5236' },
        { id: 'mint', label: 'Mint', c1: '#7CCFB4', c2: '#EFFFF8', c3: '#2E7A62' },
        { id: 'midnight', label: 'Midnight', c1: '#3B3F6B', c2: '#DCE0FF', c3: '#1E2140' },
      ],
      anchor: { head: [60, 22], eyes: [60, 49, 10], neck: [60, 72, 19], headR: 25 },
      svg: () => `
        <g class="pet-tail"><path d="M50 104 L45 117 L54 111 L60 119 L66 111 L75 117 L70 104 Z" class="c3" /></g>
        <g class="pet-legL"><ellipse cx="52" cy="111.5" rx="5.4" ry="2.8" fill="#F5A623" /><path d="M48 113 l-1 2 M52 114 v2 M56 113 l1 2" stroke="#C27A0E" stroke-width="1.2" stroke-linecap="round" /></g>
        <g class="pet-legR"><ellipse cx="68" cy="111.5" rx="5.4" ry="2.8" fill="#F5A623" /><path d="M64 113 l-1 2 M68 114 v2 M72 113 l1 2" stroke="#C27A0E" stroke-width="1.2" stroke-linecap="round" /></g>
        <g class="pet-body"><ellipse cx="60" cy="89" rx="25" ry="21.5" class="c1" /><ellipse cx="60" cy="94" rx="15" ry="15" class="c2" />
          <path d="M54 88 l3 3 l3 -3 l3 3 l3 -3 M52 96 l3 3 l3 -3 l3 3 l3 -3 l3 3 M55 104 l2.5 2.5 l2.5 -2.5 l2.5 2.5 l2.5 -2.5" class="stroke-c3" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".55" /></g>
        <g class="pet-armL"><path d="M38 76 C 29 86, 30 101, 42 107 C 40 96, 40 86, 45 79 Z" class="c3" /></g>
        <g class="pet-armR"><path d="M82 76 C 91 86, 90 101, 78 107 C 80 96, 80 86, 75 79 Z" class="c3" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M38 36 L31 17 L47 29 Z" class="c3" /></g>
          <g class="pet-earR"><path d="M82 36 L89 17 L73 29 Z" class="c3" /></g>
          <circle cx="60" cy="49" r="25" class="c1" />
          <circle cx="50" cy="49" r="10.5" class="c2" /><circle cx="70" cy="49" r="10.5" class="c2" />
          ${eyes(50, 70, 49, 5.4, 6.4, 'var(--c2)')}
          ${brows(50, 70, 38.5)}
          ${cheeks(41, 79, 60, 3.4)}
          <path d="M56.6 56 L63.4 56 L60 62.5 Z" fill="#F5A623" />
          <g class="pet-mouth" transform="translate(60 65)">${MOUTHS}</g>
          <g class="pet-hat"><ellipse cx="60" cy="27" rx="25" ry="4.6" fill="#2B2238" /><path d="M45 27 C 49 13, 58 1, 74 -4 C 67 6, 69 16, 75 27 Z" fill="#2B2238" />
            <path d="M46.4 23.2 L73.7 23.2 L74.6 27 L45.4 27 Z" fill="#FFC93C" /><path d="M66 9 l1.3 2.7 l3 .4 l-2.2 2 l.6 3 l-2.7 -1.5 l-2.7 1.5 l.6 -3 l-2.2 -2 l3 -.4 Z" fill="#FFC93C" /></g>
        </g>`,
    },

    pixel: {
      name: 'Pixel', kind: 'Hamster hacker', gender: 'm', voice: 'squeak', accessory: 'none', special: 'zoomies', hyper: true,
      traits: { playful: 90, lazy: 10, grumpy: 20, chatty: 75, speed: 160 },
      blurb: 'A caffeinated hamster hacker with a headset. Gets the zoomies, quotes error messages, never sleeps enough.',
      palettes: [
        { id: 'golden', label: 'Golden', c1: '#F2B66D', c2: '#FFF4E3', c3: '#C98443' },
        { id: 'panda', label: 'Panda', c1: '#F5F1EA', c2: '#FFFFFF', c3: '#4A4450' },
        { id: 'dove', label: 'Dove', c1: '#B9B3B8', c2: '#F5F2F4', c3: '#7D767C' },
        { id: 'cinnamon', label: 'Cinnamon', c1: '#C9784A', c2: '#FFE9D9', c3: '#8F4E2A' },
        { id: 'matrix', label: 'Matrix', c1: '#3E4A3F', c2: '#D8F5DA', c3: '#39FF88' },
      ],
      anchor: { head: [60, 28], eyes: [60, 50, 10], neck: [60, 72, 20], headR: 26 },
      svg: () => `
        <g class="pet-tail"><ellipse cx="88" cy="101" rx="4.5" ry="3" class="c3" /></g>
        <g class="pet-legL"><ellipse cx="50" cy="110" rx="6" ry="4.4" class="c3" /><ellipse cx="50" cy="111.5" rx="4" ry="2" fill="#FFB3C2" /></g>
        <g class="pet-legR"><ellipse cx="70" cy="110" rx="6" ry="4.4" class="c3" /><ellipse cx="70" cy="111.5" rx="4" ry="2" fill="#FFB3C2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="30" ry="22" class="c1" /><ellipse cx="60" cy="96" rx="18" ry="14" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="47" cy="91" rx="4.6" ry="5.6" class="c1" /><ellipse cx="47" cy="95" rx="3.2" ry="2" fill="#FFB3C2" /></g>
        <g class="pet-armR"><ellipse cx="73" cy="91" rx="4.6" ry="5.6" class="c1" /><ellipse cx="73" cy="95" rx="3.2" ry="2" fill="#FFB3C2" /></g>
        <g class="pet-head">
          <g class="pet-earL"><circle cx="41" cy="31" r="7.5" class="c1" /><circle cx="41" cy="31" r="4.4" fill="#FFB3C2" /></g>
          <g class="pet-earR"><circle cx="79" cy="31" r="7.5" class="c1" /><circle cx="79" cy="31" r="4.4" fill="#FFB3C2" /></g>
          <ellipse cx="60" cy="52" rx="27" ry="23.5" class="c1" />
          <ellipse cx="60" cy="61" rx="18" ry="11" class="c2" />
          <path d="M60 30 q-3 6 0 11" class="stroke-c3" stroke-width="2.6" fill="none" stroke-linecap="round" />
          ${eyes(50, 70, 50, 4, 5, 'var(--c1)')}
          ${brows(50, 70, 42)}
          ${cheeks(41, 79, 60, 6.2)}
          <path d="M58 56.4 L62 56.4 L60 58.6 Z" fill="#FF8FA3" />
          <g class="pet-mouth" transform="translate(60 61.5)">${MOUTHS}</g>
          <path d="M33 52 C 31 18, 89 18, 87 52" fill="none" stroke="#2B2D38" stroke-width="3.2" />
          <rect x="28" y="45" width="8" height="14" rx="3.4" fill="#2B2D38" /><rect x="84" y="45" width="8" height="14" rx="3.4" fill="#2B2D38" />
          <path d="M33 58 Q36 66 46 66" fill="none" stroke="#2B2D38" stroke-width="1.8" stroke-linecap="round" /><circle cx="47.5" cy="66" r="2.4" fill="#39FF88" />
        </g>`,
    },

    boba: {
      name: 'Boba', kind: 'Axolotl idol', gender: 'f', voice: 'kyaa', accessory: 'none', special: 'concert',
      traits: { playful: 85, lazy: 25, grumpy: 10, chatty: 95, speed: 105 },
      blurb: 'An axolotl pop idol. Never stops smiling, never stops singing, waves at fans who are not there.',
      palettes: [
        { id: 'pink', label: 'Pink', c1: '#FFB3C7', c2: '#FFE4EC', c3: '#FF6F9A' },
        { id: 'golden', label: 'Golden', c1: '#FFD27A', c2: '#FFF3D6', c3: '#F29B38' },
        { id: 'wild', label: 'Wild', c1: '#8A7A8E', c2: '#E3D6E6', c3: '#E86FA8' },
        { id: 'blue', label: 'Blue', c1: '#8FC9FF', c2: '#E3F2FF', c3: '#4E8EE0' },
        { id: 'melanoid', label: 'Melanoid', c1: '#4A4152', c2: '#7D6E86', c3: '#C79BEA' },
      ],
      anchor: { head: [60, 31], eyes: [60, 50, 13], neck: [60, 74, 19], headR: 26 },
      svg: () => `
        <g class="pet-tail"><path d="M82 95 C 100 98, 112 90, 115 79 C 105 84, 96 86, 84 88 Z" class="c1" /><path d="M88 93 C 100 92, 109 87, 115 79 C 111 92, 99 97, 88 97 Z" class="c3" opacity=".45" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="109" rx="5.8" ry="5.2" class="c1" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="109" rx="5.8" ry="5.2" class="c1" /></g>
        <g class="pet-body"><ellipse cx="60" cy="92" rx="24" ry="17.5" class="c1" /><ellipse cx="60" cy="97" rx="14" ry="10.5" class="c2" />
          <circle cx="46" cy="86" r="1.6" class="c3" opacity=".5" /><circle cx="74" cy="84" r="1.3" class="c3" opacity=".5" /><circle cx="70" cy="99" r="1.2" class="c3" opacity=".5" /></g>
        <g class="pet-armL"><ellipse cx="44" cy="95" rx="4.6" ry="6.2" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="76" cy="95" rx="4.6" ry="6.2" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M37 44 C 27 40, 21 34, 19 27 M36 50 C 25 50, 19 48, 13 43 M37 56 C 27 60, 21 62, 15 62" class="stroke-c3" stroke-width="4.6" fill="none" stroke-linecap="round" /></g>
          <g class="pet-earR"><path d="M83 44 C 93 40, 99 34, 101 27 M84 50 C 95 50, 101 48, 107 43 M83 56 C 93 60, 99 62, 105 62" class="stroke-c3" stroke-width="4.6" fill="none" stroke-linecap="round" /></g>
          <ellipse cx="60" cy="52" rx="26.5" ry="21.5" class="c1" />
          <ellipse cx="60" cy="60" rx="15" ry="8" class="c2" opacity=".7" />
          ${eyes(46.5, 73.5, 50, 3.9, 4.5, 'var(--c1)')}
          ${brows(46.5, 73.5, 43)}
          ${cheeks(40, 80, 58, 4.6)}
          <g class="pet-mouth" transform="translate(60 59)">${MOUTHS}</g>
          <path d="M76 34 l1.6 3.2 l3.5 .5 l-2.5 2.4 l.6 3.5 l-3.2 -1.7 l-3.2 1.7 l.6 -3.5 l-2.5 -2.4 l3.5 -.5 Z" fill="#FFE45C" stroke="#F2B90C" stroke-width=".6" />
        </g>`,
    },

    taro: {
      name: 'Taro', kind: 'Tanuki trickster', gender: 'm', voice: 'pon', accessory: 'none', special: 'disguise',
      traits: { playful: 75, lazy: 45, grumpy: 25, chatty: 70, speed: 100 },
      blurb: 'A shape-shifting tanuki with a magic leaf. Turns into the other pets to fool you, then laughs about it.',
      palettes: [
        { id: 'forest', label: 'Forest', c1: '#9C7A55', c2: '#F1E3CC', c3: '#3B2E24' },
        { id: 'snow', label: 'Snow', c1: '#D9D4CC', c2: '#FFFFFF', c3: '#5B5650' },
        { id: 'rust', label: 'Rust', c1: '#B5643A', c2: '#F7E1CC', c3: '#3A2418' },
        { id: 'ash', label: 'Ash', c1: '#7D7A80', c2: '#EDEBEF', c3: '#2E2C33' },
        { id: 'gold', label: 'Gold', c1: '#C9A24D', c2: '#FFF3D1', c3: '#4A3A16' },
      ],
      anchor: { head: [60, 27], eyes: [60, 48, 11], neck: [60, 73, 20], headR: 24 },
      svg: () => `
        <g class="pet-tail"><path d="M82 98 C 104 104, 115 86, 107 71 C 101 80, 94 88, 84 90 Z" class="c1" /><path d="M97 95 l5 -5 M103 86 l5 -4 M106 78 l4 -2" class="stroke-c3" stroke-width="3.2" stroke-linecap="round" /></g>
        <g class="pet-legL"><ellipse cx="47" cy="108" rx="7.2" ry="6.2" class="c3" /></g>
        <g class="pet-legR"><ellipse cx="73" cy="108" rx="7.2" ry="6.2" class="c3" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="28" ry="21" class="c1" /><ellipse cx="60" cy="95" rx="18.5" ry="15.5" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="40" cy="94" rx="5.6" ry="7.2" class="c3" /></g>
        <g class="pet-armR"><ellipse cx="80" cy="94" rx="5.6" ry="7.2" class="c3" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M38 36 C 34 26, 38 19, 46 21 C 50 25, 50 31, 48 34 Z" class="c3" /></g>
          <g class="pet-earR"><path d="M82 36 C 86 26, 82 19, 74 21 C 70 25, 70 31, 72 34 Z" class="c3" /></g>
          <circle cx="60" cy="50" r="24" class="c1" />
          <path d="M39 48 C 41 39, 54 39, 57 47 C 55 55, 45 57, 39 48 Z M81 48 C 79 39, 66 39, 63 47 C 65 55, 75 57, 81 48 Z" class="c3" />
          <ellipse cx="60" cy="60" rx="11" ry="8" class="c2" />
          <ellipse cx="60" cy="56" rx="3.2" ry="2.3" class="ink" />
          <ellipse cx="49" cy="48" rx="5.6" ry="6.6" class="eye-white" /><ellipse cx="71" cy="48" rx="5.6" ry="6.6" class="eye-white" />
          ${eyes(49, 71, 48, 4, 5, '#fff')}
          ${brows(49, 71, 39.5)}
          ${cheeks(42, 78, 60, 3.6)}
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
          <path d="M60 28 C 51 21, 53 10, 64 5 C 70 13, 68 23, 60 28 Z" fill="#6CC24A" /><path d="M60 27 L 64 9" stroke="#3F8F2A" stroke-width="1.2" fill="none" />
        </g>`,
    },

    mira: {
      name: 'Mira', kind: 'Unicorn diva', gender: 'f', voice: 'neigh', accessory: 'none', special: 'rainbow', vain: true,
      traits: { playful: 60, lazy: 40, grumpy: 35, chatty: 80, speed: 100 },
      blurb: 'A unicorn who knows she is fabulous. Poses for photos nobody takes, paints rainbows, hates mane-touching.',
      palettes: [
        { id: 'dream', label: 'Dream', c1: '#FFFFFF', c2: '#FFE3F1', c3: '#B892FF' },
        { id: 'candy', label: 'Candy', c1: '#FFE8F3', c2: '#FFFFFF', c3: '#7FD3FF' },
        { id: 'night', label: 'Night', c1: '#4B4E8C', c2: '#E7E8FF', c3: '#FFD36E' },
        { id: 'mint', label: 'Mint', c1: '#E3FFF4', c2: '#FFFFFF', c3: '#FF9EC7' },
        { id: 'gold', label: 'Gold', c1: '#FFF1CF', c2: '#FFFFFF', c3: '#E8A13A' },
      ],
      anchor: { head: [60, 26], eyes: [60, 51, 10], neck: [60, 73, 19], headR: 23 },
      svg: () => `
        <g class="pet-tail"><path d="M82 92 C 98 90, 105 100, 101 112" stroke="#FF8FB1" stroke-width="5" fill="none" stroke-linecap="round" /><path d="M82 95 C 96 95, 100 104, 96 114" stroke="#FFD36E" stroke-width="5" fill="none" stroke-linecap="round" /><path d="M82 98 C 92 100, 94 108, 90 116" stroke="#7FD3FF" stroke-width="5" fill="none" stroke-linecap="round" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="107" rx="6.6" ry="6.4" class="c1" /><ellipse cx="48" cy="111.5" rx="5.6" ry="2.6" class="c3" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="107" rx="6.6" ry="6.4" class="c1" /><ellipse cx="72" cy="111.5" rx="5.6" ry="2.6" class="c3" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="24" ry="19" class="c1" /><ellipse cx="60" cy="95" rx="14" ry="12" class="c2" />
          <path d="M44 84 l1 2.2 l2.2 .4 l-1.6 1.5 l.4 2.2 l-2 -1 l-2 1 l.4 -2.2 l-1.6 -1.5 l2.2 -.4 Z" class="c3" opacity=".7" /></g>
        <g class="pet-armL"><ellipse cx="45" cy="96" rx="5" ry="7" class="c1" /><ellipse cx="45" cy="102" rx="4.2" ry="2.2" class="c3" /></g>
        <g class="pet-armR"><ellipse cx="75" cy="96" rx="5" ry="7" class="c1" /><ellipse cx="75" cy="102" rx="4.2" ry="2.2" class="c3" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M42 37 L39 21 L51 30 Z" class="c1" /><path d="M43 33 L42 25 L48 30 Z" class="c2" /></g>
          <g class="pet-earR"><path d="M78 37 L81 21 L69 30 Z" class="c1" /><path d="M77 33 L78 25 L72 30 Z" class="c2" /></g>
          <circle cx="60" cy="50" r="23" class="c1" />
          <path d="M56 28 L60 3 L64 28 Z" fill="#FFD36E" /><path d="M56.8 22 L63 19.5 M57.8 15 L62.2 13" stroke="#E8A13A" stroke-width="1.1" />
          <path d="M38 44 C 33 28, 50 18, 63 24 C 55 26, 49 32, 48 41 Z" fill="#FF8FB1" />
          <path d="M47 39 C 47 29, 58 23, 69 27 C 62 29, 57 33, 56 40 Z" fill="#FFD36E" />
          <path d="M56 37 C 58 30, 69 27, 78 33 C 71 33, 66 37, 65 41 Z" fill="#7FD3FF" />
          ${eyes(50, 70, 51, 4.6, 5.8, 'var(--c1)')}
          <path d="M45 48 l-3.2 -1.6 M45.4 46 l-2.4 -2.6 M75 48 l3.2 -1.6 M74.6 46 l2.4 -2.6" stroke="#1E1B24" stroke-width="1.2" stroke-linecap="round" />
          ${brows(50, 70, 42)}
          ${cheeks(43, 77, 59, 4.2)}
          <circle cx="57.5" cy="58" r=".9" class="ink" /><circle cx="62.5" cy="58" r=".9" class="ink" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
        </g>`,
    },

    sora: {
      name: 'Sora', kind: 'Penguin emperor', gender: 'm', voice: 'honk', accessory: 'crown', special: 'slide',
      traits: { playful: 55, lazy: 35, grumpy: 65, chatty: 70, speed: 80 },
      blurb: 'A tiny penguin who believes he rules the panel. Dramatic, easily offended, secretly loves belly slides.',
      palettes: [
        { id: 'emperor', label: 'Emperor', c1: '#2C3140', c2: '#FFFFFF', c3: '#F5A623' },
        { id: 'rockhopper', label: 'Rockhopper', c1: '#3A3D4A', c2: '#FFFFFF', c3: '#FFD23F' },
        { id: 'fairy', label: 'Fairy blue', c1: '#4E6FA8', c2: '#F3F6FC', c3: '#F29B38' },
        { id: 'bubblegum', label: 'Bubblegum', c1: '#E58FB4', c2: '#FFF4F8', c3: '#F2C14E' },
        { id: 'chick', label: 'Chick', c1: '#9AA0AA', c2: '#F2F3F5', c3: '#3A3D4A' },
      ],
      anchor: { head: [60, 25], eyes: [60, 52, 9], neck: [60, 69, 18], headR: 23 },
      svg: () => `
        <g class="pet-tail"><path d="M78 104 L91 110 L81 97 Z" class="c1" /></g>
        <g class="pet-legL"><ellipse cx="51" cy="111.5" rx="7" ry="3" class="c3" /></g>
        <g class="pet-legR"><ellipse cx="69" cy="111.5" rx="7" ry="3" class="c3" /></g>
        <g class="pet-body"><ellipse cx="60" cy="87" rx="26" ry="26" class="c1" /><ellipse cx="60" cy="92" rx="18" ry="20" class="c2" /></g>
        <g class="pet-armL"><path d="M36 75 C 27 86, 27 99, 31 105 C 38 97, 40 86, 40 77 Z" class="c1" /></g>
        <g class="pet-armR"><path d="M84 75 C 93 86, 93 99, 89 105 C 82 97, 80 86, 80 77 Z" class="c1" /></g>
        <g class="pet-head">
          <circle cx="60" cy="47" r="23" class="c1" />
          <path d="M60 52 C 52 40, 40 44, 42 56 C 44 66, 54 68, 60 66 C 66 68, 76 66, 78 56 C 80 44, 68 40, 60 52 Z" class="c2" />
          ${eyes(51, 69, 52, 3.6, 4.6, 'var(--c2)')}
          ${brows(51, 69, 45)}
          ${cheeks(45, 75, 60, 3.6)}
          <g class="pet-mouth" transform="translate(60 65)">${MOUTHS}</g>
          <path d="M53.5 57 L66.5 57 L60 63.5 Z" class="c3" /><path d="M55 57.5 L65 57.5" stroke="#fff" stroke-width=".8" opacity=".5" />
        </g>`,
    },

    nyx: {
      name: 'Nyx', kind: 'Goth bat', gender: 'f', voice: 'skree', accessory: 'bow', special: 'fly', nocturnal: true,
      traits: { playful: 50, lazy: 50, grumpy: 55, chatty: 40, speed: 110 },
      blurb: 'A goth bat who hates sunlight and loves dark mode. Pretends not to care, flies loops when nobody watches.',
      palettes: [
        { id: 'goth', label: 'Goth', c1: '#3B2F4A', c2: '#E8DDF5', c3: '#9B5DE5' },
        { id: 'vampire', label: 'Vampire', c1: '#2A2230', c2: '#F2D7DE', c3: '#D7263D' },
        { id: 'dusk', label: 'Dusk', c1: '#6B5B95', c2: '#F0E8FF', c3: '#2A1F3D' },
        { id: 'pastel', label: 'Pastel goth', c1: '#C3B1E1', c2: '#FFF0FA', c3: '#6B4E9B' },
        { id: 'ash', label: 'Ash', c1: '#5C5866', c2: '#ECEAF0', c3: '#E86FA8' },
      ],
      anchor: { head: [60, 29], eyes: [60, 51, 9], neck: [60, 72, 16], headR: 22 },
      svg: () => `
        <g class="pet-tail"><path d="M70 104 C 78 108, 82 106, 86 110 L82 102 Z" class="c1" /></g>
        <g class="pet-legL"><ellipse cx="53" cy="110" rx="5" ry="4.2" class="c1" /></g>
        <g class="pet-legR"><ellipse cx="67" cy="110" rx="5" ry="4.2" class="c1" /></g>
        <g class="pet-armL"><path d="M43 82 C 31 70, 15 72, 8 80 C 14 82, 16 88, 14 95 C 20 92, 24 94, 26 101 C 32 95, 38 95, 45 97 Z" class="c1" /><path d="M43 83 L14 81 M43 87 L18 93 M44 92 L27 99" class="stroke-c3" stroke-width="1.2" opacity=".6" fill="none" /></g>
        <g class="pet-armR"><path d="M77 82 C 89 70, 105 72, 112 80 C 106 82, 104 88, 106 95 C 100 92, 96 94, 94 101 C 88 95, 82 95, 75 97 Z" class="c1" /><path d="M77 83 L106 81 M77 87 L102 93 M76 92 L93 99" class="stroke-c3" stroke-width="1.2" opacity=".6" fill="none" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="20" ry="19" class="c1" /><ellipse cx="60" cy="94" rx="11" ry="11" class="c2" opacity=".35" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M40 41 L29 8 L55 30 Z" class="c1" /><path d="M41 35 L34 16 L50 30 Z" class="c3" opacity=".7" /></g>
          <g class="pet-earR"><path d="M80 41 L91 8 L65 30 Z" class="c1" /><path d="M79 35 L86 16 L70 30 Z" class="c3" opacity=".7" /></g>
          <circle cx="60" cy="51" r="22" class="c1" />
          <ellipse cx="60" cy="56" rx="15" ry="12" class="c2" opacity=".22" />
          ${eyes(51, 69, 51, 4.4, 5.4, 'var(--c1)')}
          ${brows(51, 69, 43.5)}
          ${cheeks(44, 76, 59, 3.4)}
          <ellipse cx="60" cy="57" rx="2.2" ry="1.5" fill="#FF8FA3" />
          <g class="pet-mouth" transform="translate(60 61)">${MOUTHS}</g>
          <path d="M56.4 61 L57.4 64.6 L58.4 61 Z M61.6 61 L62.6 64.6 L63.6 61 Z" fill="#fff" />
        </g>`,
    },

    chomp: {
      name: 'Chomp', kind: 'Land shark', gender: 'm', voice: 'chomp', accessory: 'none', special: 'chomp', glutton: true,
      traits: { playful: 70, lazy: 30, grumpy: 50, chatty: 60, speed: 120 },
      blurb: 'A shark who walked out of the sea for snacks. Always hungry, all teeth, a big softie when fed.',
      palettes: [
        { id: 'reef', label: 'Reef', c1: '#6A9FD8', c2: '#F2F7FF', c3: '#3D6FA8' },
        { id: 'white', label: 'Great white', c1: '#9AA6B5', c2: '#FFFFFF', c3: '#5D6878' },
        { id: 'tiger', label: 'Tiger', c1: '#8C9A6E', c2: '#F7F9EE', c3: '#56603F' },
        { id: 'pink', label: 'Pink', c1: '#F28DB2', c2: '#FFF0F6', c3: '#C2577F' },
        { id: 'abyss', label: 'Abyss', c1: '#2F3D5C', c2: '#DCE6F7', c3: '#4FE3FF' },
      ],
      anchor: { head: [60, 27], eyes: [60, 46, 11], neck: [60, 73, 20], headR: 25 },
      svg: () => `
        <g class="pet-tail"><path d="M82 96 C 96 96, 104 92, 108 84 L115 73 L111 90 L117 105 L104 98 C 98 102, 90 104, 82 102 Z" class="c1" /></g>
        <g class="pet-legL"><ellipse cx="48" cy="108" rx="7" ry="6" class="c1" /><ellipse cx="48" cy="111.5" rx="5" ry="2.4" class="c2" /></g>
        <g class="pet-legR"><ellipse cx="72" cy="108" rx="7" ry="6" class="c1" /><ellipse cx="72" cy="111.5" rx="5" ry="2.4" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="26" ry="20" class="c1" /><ellipse cx="60" cy="95" rx="16" ry="13" class="c2" />
          <path d="M39 84 q-2 4 0 8 M43 83 q-2 4 0 8 M47 83 q-2 4 0 8" class="stroke-c3" stroke-width="1.5" fill="none" stroke-linecap="round" /></g>
        <g class="pet-armL"><path d="M41 91 L27 106 L47 100 Z" class="c1" /></g>
        <g class="pet-armR"><path d="M79 91 L93 106 L73 100 Z" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M55 29 C 57 15, 65 7, 73 4 C 70 14, 70 22, 72 30 Z" class="c1" /><path d="M66 12 C 67 18, 68 24, 71 29" class="stroke-c3" stroke-width="2" fill="none" opacity=".5" /></g>
          <ellipse cx="60" cy="50" rx="26" ry="23" class="c1" />
          <path d="M35 53 Q60 80 85 53 Q72 61 60 60 Q48 61 35 53 Z" class="c2" />
          ${eyes(48.5, 71.5, 45.5, 4, 5, 'var(--c1)')}
          ${brows(48.5, 71.5, 37.5)}
          ${cheeks(40, 80, 54, 3.4)}
          <g class="pet-mouth" transform="translate(60 61)">${MOUTHS}</g>
          <path d="M48 59.5 L50 62.6 L52 60 L54 63 L56 60.2 L58 63.2 L60 60.3 L62 63.2 L64 60.2 L66 63 L68 60 L70 62.6 L72 59.5" fill="none" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" />
        </g>`,
    },

    bao: {
      name: 'Bao', kind: 'Panda glutton', gender: 'f', voice: 'bao', accessory: 'none', special: 'roll', glutton: true,
      traits: { playful: 55, lazy: 75, grumpy: 30, chatty: 55, speed: 80 },
      blurb: 'A round panda who thinks about bamboo 23 hours a day. Rolls everywhere, naps after every snack.',
      palettes: [
        { id: 'classic', label: 'Classic', c1: '#FFFFFF', c2: '#2A2A33', c3: '#2A2A33' },
        { id: 'qinling', label: 'Brown', c1: '#F2EDE6', c2: '#7A5A43', c3: '#5A4030' },
        { id: 'sakura', label: 'Sakura', c1: '#FFF4F8', c2: '#D97BA4', c3: '#A8557B' },
        { id: 'matcha', label: 'Matcha', c1: '#F4FFF6', c2: '#4E9A6E', c3: '#2B5E4A' },
        { id: 'night', label: 'Night', c1: '#E8E6F0', c2: '#3B2F4A', c3: '#1C1826' },
      ],
      anchor: { head: [60, 25], eyes: [60, 50, 10], neck: [60, 74, 20], headR: 25 },
      svg: () => `
        <g class="pet-tail"><circle cx="85" cy="100" r="5" class="c1" /></g>
        <g class="pet-legL"><ellipse cx="47" cy="108" rx="8" ry="6.6" class="c2" /><ellipse cx="47" cy="111" rx="4.4" ry="2.4" fill="#FFB3C2" opacity=".7" /></g>
        <g class="pet-legR"><ellipse cx="73" cy="108" rx="8" ry="6.6" class="c2" /><ellipse cx="73" cy="111" rx="4.4" ry="2.4" fill="#FFB3C2" opacity=".7" /></g>
        <g class="pet-body"><ellipse cx="60" cy="90" rx="27.5" ry="21" class="c1" /><path d="M33 84 Q60 72 87 84 L87 91 Q60 80 33 91 Z" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="40" cy="95" rx="6.6" ry="8" class="c2" /></g>
        <g class="pet-armR"><rect x="79" y="70" width="4.2" height="30" rx="2" fill="#7BC96F" /><path d="M79 78 h4.2 M79 88 h4.2" stroke="#4E9A47" stroke-width="1.2" /><path d="M83 72 C 89 68, 92 70, 94 66 C 89 66, 86 66, 83 70 Z" fill="#7BC96F" /><ellipse cx="80" cy="95" rx="6.6" ry="8" class="c2" /></g>
        <g class="pet-head">
          <g class="pet-earL"><circle cx="41.5" cy="30" r="8.2" class="c2" /></g>
          <g class="pet-earR"><circle cx="78.5" cy="30" r="8.2" class="c2" /></g>
          <circle cx="60" cy="50" r="25" class="c1" />
          <ellipse cx="50" cy="50" rx="7" ry="9" transform="rotate(28 50 50)" class="c2" /><ellipse cx="70" cy="50" rx="7" ry="9" transform="rotate(-28 70 50)" class="c2" />
          <ellipse cx="50.5" cy="50" rx="4.9" ry="5.7" class="eye-white" /><ellipse cx="69.5" cy="50" rx="4.9" ry="5.7" class="eye-white" />
          ${eyes(50.5, 69.5, 50, 3.4, 4.2, '#fff')}
          ${brows(50, 70, 38.5)}
          ${cheeks(40, 80, 61, 4)}
          <ellipse cx="60" cy="58" rx="3.4" ry="2.4" class="ink" />
          <g class="pet-mouth" transform="translate(60 62.5)">${MOUTHS}</g>
        </g>`,
    },

    kero: {
      name: 'Kero', kind: 'Frog DJ', gender: 'm', voice: 'ribbit', accessory: 'headphones', special: 'tongue',
      traits: { playful: 50, lazy: 75, grumpy: 15, chatty: 45, speed: 75 },
      blurb: 'A laid-back frog DJ. Nods to every beat, snatches flies out of the air, never in a hurry.',
      palettes: [
        { id: 'lily', label: 'Lily pad', c1: '#7BC96F', c2: '#E9F8D9', c3: '#3E8E41' },
        { id: 'dart', label: 'Dart', c1: '#3FA9F5', c2: '#DDF1FF', c3: '#1B2B4A' },
        { id: 'tomato', label: 'Tomato', c1: '#F25F5C', c2: '#FFE3D6', c3: '#8C2B2A' },
        { id: 'lemon', label: 'Lemon', c1: '#F2D64B', c2: '#FFF8D6', c3: '#8C7A1E' },
        { id: 'bog', label: 'Bog', c1: '#5E6B5A', c2: '#E3E8DE', c3: '#C6FF4E' },
      ],
      anchor: { head: [60, 29], eyes: [60, 44, 14], neck: [60, 76, 20], headR: 29 },
      svg: () => `
        <g class="pet-tail"></g>
        <g class="pet-legL"><ellipse cx="43" cy="108" rx="11" ry="6" class="c1" /><path d="M33 112 l-3 2 M36 113 l-1 3 M40 113 l1 3" class="stroke-c3" stroke-width="1.6" stroke-linecap="round" /></g>
        <g class="pet-legR"><ellipse cx="77" cy="108" rx="11" ry="6" class="c1" /><path d="M87 112 l3 2 M84 113 l1 3 M80 113 l-1 3" class="stroke-c3" stroke-width="1.6" stroke-linecap="round" /></g>
        <g class="pet-body"><ellipse cx="60" cy="92" rx="24" ry="17" class="c1" /><ellipse cx="60" cy="97" rx="15" ry="11" class="c2" /></g>
        <g class="pet-armL"><ellipse cx="43" cy="98" rx="4.6" ry="7" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="77" cy="98" rx="4.6" ry="7" class="c1" /></g>
        <g class="pet-head">
          <circle cx="46" cy="44" r="10.5" class="c1" /><circle cx="74" cy="44" r="10.5" class="c1" />
          <ellipse cx="60" cy="59" rx="28.5" ry="17" class="c1" />
          <ellipse cx="60" cy="66" rx="18" ry="8" class="c2" opacity=".75" />
          <circle cx="36" cy="58" r="2" class="c3" opacity=".5" /><circle cx="82" cy="54" r="1.6" class="c3" opacity=".5" /><circle cx="78" cy="62" r="1.2" class="c3" opacity=".5" />
          ${eyes(46, 74, 44, 5, 5.6, 'var(--c1)')}
          ${brows(46, 74, 34)}
          ${cheeks(38, 82, 63, 4.2)}
          <circle cx="57" cy="56" r=".9" class="ink" /><circle cx="63" cy="56" r=".9" class="ink" />
          <g class="pet-mouth" transform="translate(60 63)">${MOUTHS}</g>
        </g>`,
    },

    coco: {
      name: 'Coco', kind: 'Poodle starlet', gender: 'f', voice: 'oui', accessory: 'none', special: 'catwalk', vain: true,
      traits: { playful: 55, lazy: 45, grumpy: 40, chatty: 85, speed: 95 },
      blurb: 'A Parisian poodle and a star in her own head. Struts like it is a runway, flips her pompom and blows kisses at the camera.',
      palettes: [
        { id: 'blush', label: 'Blush', c1: '#F9E4EC', c2: '#FFFFFF', c3: '#E2558F' },
        { id: 'noir', label: 'Noir', c1: '#2E2A33', c2: '#4A4352', c3: '#F2C14E' },
        { id: 'champagne', label: 'Champagne', c1: '#F3E2C7', c2: '#FFF8EC', c3: '#B9862F' },
        { id: 'lilac', label: 'Lilac', c1: '#E4D6FA', c2: '#FFFFFF', c3: '#8A5CF6' },
        { id: 'ruby', label: 'Ruby', c1: '#FFE3E6', c2: '#FFFFFF', c3: '#C8102E' },
      ],
      anchor: { head: [60, 22], eyes: [60, 50, 9], neck: [60, 74, 14], headR: 21 },
      svg: () => `
        <g class="pet-tail"><path d="M78 96 Q 89 92 90 82" style="stroke:var(--c1)" stroke-width="4" fill="none" stroke-linecap="round" /><circle cx="90" cy="77" r="7" class="c1" /><circle cx="87" cy="75" r="3" class="c2" opacity=".6" /></g>
        <g class="pet-legL"><rect x="45" y="97" width="7" height="11" rx="3.5" class="c1" /><circle cx="48.5" cy="109" r="5.6" class="c1" /><path d="M44 111.5 h9" class="stroke-c3" stroke-width="1.6" stroke-linecap="round" /></g>
        <g class="pet-legR"><rect x="68" y="97" width="7" height="11" rx="3.5" class="c1" /><circle cx="71.5" cy="109" r="5.6" class="c1" /><path d="M67 111.5 h9" class="stroke-c3" stroke-width="1.6" stroke-linecap="round" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="18" ry="15" class="c1" />
          <circle cx="49" cy="83" r="8" class="c1" /><circle cx="60" cy="80" r="9" class="c1" /><circle cx="71" cy="83" r="8" class="c1" />
          <ellipse cx="60" cy="94" rx="9" ry="8" class="c2" opacity=".55" />
          <g fill="#FFFFFF" stroke="#E7D9E0" stroke-width=".6"><circle cx="47" cy="75" r="1.9" /><circle cx="50.5" cy="77.2" r="1.9" /><circle cx="54.4" cy="78.6" r="1.9" /><circle cx="58.3" cy="79.3" r="1.9" /><circle cx="62.2" cy="79.3" r="1.9" /><circle cx="66" cy="78.6" r="1.9" /><circle cx="69.8" cy="77.2" r="1.9" /><circle cx="73.2" cy="75" r="1.9" /></g></g>
        <g class="pet-armL"><ellipse cx="44" cy="91" rx="4.4" ry="7" class="c1" /><circle cx="44" cy="98.5" r="4.6" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="76" cy="91" rx="4.4" ry="7" class="c1" /><circle cx="76" cy="98.5" r="4.6" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><ellipse cx="38" cy="57" rx="8" ry="14" class="c1" /><circle cx="36" cy="67" r="6.4" class="c1" /></g>
          <g class="pet-earR"><ellipse cx="82" cy="57" rx="8" ry="14" class="c1" /><circle cx="84" cy="67" r="6.4" class="c1" /></g>
          <circle cx="60" cy="51" r="21" class="c1" />
          <circle cx="60" cy="30" r="10.5" class="c1" /><circle cx="49" cy="34" r="7.5" class="c1" /><circle cx="71" cy="34" r="7.5" class="c1" />
          <path d="M60 22 L51 16.5 L51 27.5 Z M60 22 L69 16.5 L69 27.5 Z" class="c3" /><circle cx="60" cy="22" r="2.6" class="c3" />
          <ellipse cx="60" cy="60" rx="10.5" ry="7.5" class="c2" opacity=".75" />
          ${eyes(51, 69, 50, 4.3, 5.5, 'var(--c1)')}
          <path d="M46.4 48 l-3.4 -1.8 M46.8 45.6 l-2.6 -2.8 M48.6 44.2 l-1.2 -3.2 M73.6 48 l3.4 -1.8 M73.2 45.6 l2.6 -2.8 M71.4 44.2 l1.2 -3.2" stroke="#1E1B24" stroke-width="1.25" stroke-linecap="round" />
          ${brows(51, 69, 42)}
          ${cheeks(44, 76, 58, 4)}
          <ellipse cx="60" cy="57" rx="2.7" ry="1.9" class="ink" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
          <circle cx="68.5" cy="63" r=".8" class="ink" opacity=".7" />
        </g>`,
    },

    bella: {
      name: 'Bella', kind: 'Black cat femme fatale', gender: 'f', voice: 'mrrow', accessory: 'none', special: 'kiss', vain: true,
      traits: { playful: 45, lazy: 55, grumpy: 50, chatty: 50, speed: 85 },
      blurb: 'Sleek, slow and fully aware of it. Sways when she walks, winks at the cursor, and her kiss fills the whole panel with hearts.',
      palettes: [
        { id: 'midnight', label: 'Midnight', c1: '#2A2630', c2: '#4A4354', c3: '#E0245E' },
        { id: 'velvet', label: 'Velvet', c1: '#3B1F33', c2: '#5E3352', c3: '#FFB3C7' },
        { id: 'silver', label: 'Silver', c1: '#8E8A99', c2: '#C9C5D3', c3: '#7A2BD9' },
        { id: 'cream', label: 'Cream', c1: '#F1E4D3', c2: '#FFF7EC', c3: '#C2185B' },
        { id: 'smoke', label: 'Smoke', c1: '#4D4A55', c2: '#6F6B79', c3: '#25C4A1' },
      ],
      anchor: { head: [60, 29], eyes: [60, 51, 9], neck: [60, 74, 14], headR: 21 },
      svg: () => `
        <g class="pet-tail"><path d="M77 100 C 96 99, 101 82, 93 71 C 90 67, 94 62, 98 65" style="stroke:var(--c1)" stroke-width="5.5" fill="none" stroke-linecap="round" /></g>
        <g class="pet-legL"><ellipse cx="51" cy="108" rx="5.6" ry="6.2" class="c1" /><ellipse cx="51" cy="112" rx="4.2" ry="1.8" class="c2" /></g>
        <g class="pet-legR"><ellipse cx="69" cy="108" rx="5.6" ry="6.2" class="c1" /><ellipse cx="69" cy="112" rx="4.2" ry="1.8" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="18" ry="18" class="c1" /><ellipse cx="60" cy="95" rx="9.5" ry="10.5" class="c2" opacity=".8" />
          <path d="M46 77 Q60 85 74 77" class="stroke-c3" stroke-width="3.6" fill="none" stroke-linecap="round" /><circle cx="60" cy="82.6" r="3" fill="#F5C542" /><path d="M58.4 83.4 h3.2" stroke="#B8891A" stroke-width=".8" /></g>
        <g class="pet-armL"><ellipse cx="46" cy="95" rx="4.6" ry="7.2" class="c1" /></g>
        <g class="pet-armR"><ellipse cx="74" cy="95" rx="4.6" ry="7.2" class="c1" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M40 43 L37 18 L56 32 Z" class="c1" /><path d="M42 38 L40 24 L52 33 Z" class="c3" opacity=".55" /></g>
          <g class="pet-earR"><path d="M80 43 L83 18 L64 32 Z" class="c1" /><path d="M78 38 L80 24 L68 33 Z" class="c3" opacity=".55" /></g>
          <circle cx="60" cy="51" r="21" class="c1" />
          <ellipse cx="60" cy="60" rx="11" ry="7.6" class="c2" opacity=".85" />
          ${eyes(51, 69, 50, 4.6, 5.2, 'var(--c1)')}
          <path d="M45.6 48.6 L41 46 M45.4 51 L41.4 50.2 M74.4 48.6 L79 46 M74.6 51 L78.6 50.2" class="stroke-c3" stroke-width="1.5" stroke-linecap="round" />
          ${brows(51, 69, 43)}
          ${cheeks(44, 76, 58, 3.6)}
          <path d="M58.2 56.6 L61.8 56.6 L60 58.8 Z" fill="#FF8FA3" />
          <path d="M48 60 L38 58 M48 62 L38 63 M72 60 L82 58 M72 62 L82 63" stroke="#B8B0C6" stroke-width=".8" stroke-linecap="round" opacity=".7" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
          <circle cx="68" cy="63.5" r=".8" fill="#F2E6EE" />
        </g>`,
    },

    sakura: {
      name: 'Sakura', kind: 'Kitsune shrine maiden', gender: 'f', voice: 'kon', accessory: 'none', special: 'blossom',
      traits: { playful: 65, lazy: 30, grumpy: 25, chatty: 70, speed: 105 },
      blurb: 'A three-tailed fox spirit who keeps a mountain shrine and sweeps it with grace. Bows politely, spins in falling petals, flusters easily.',
      palettes: [
        { id: 'blossom', label: 'Blossom', c1: '#F7A8C4', c2: '#FFF4EC', c3: '#D93A4F' },
        { id: 'snow', label: 'Snow', c1: '#EDEFF7', c2: '#FFF7F0', c3: '#4A6CF7' },
        { id: 'autumn', label: 'Autumn', c1: '#F0A050', c2: '#FFF3E6', c3: '#B5361E' },
        { id: 'moon', label: 'Moon', c1: '#C9B6FF', c2: '#FFF5F0', c3: '#3B2F6B' },
        { id: 'jade', label: 'Jade', c1: '#8FD9B6', c2: '#FFF6EE', c3: '#1F7A5A' },
      ],
      anchor: { head: [60, 24], eyes: [60, 55, 8], neck: [60, 76, 12], headR: 22 },
      svg: () => `
        <g class="pet-tail">
          <path d="M76 96 C 95 92, 104 77, 98 64 C 94 74, 88 82, 76 89 Z" class="c1" /><circle cx="98" cy="65" r="3.6" fill="#FFFFFF" />
          <path d="M77 100 C 99 103, 110 92, 109 79 C 102 89, 92 95, 77 95 Z" class="c1" /><circle cx="108.5" cy="80" r="3.6" fill="#FFFFFF" />
          <path d="M75 104 C 94 113, 106 108, 111 98 C 101 103, 90 103, 75 99 Z" class="c1" /><circle cx="110" cy="98.5" r="3.4" fill="#FFFFFF" /></g>
        <g class="pet-legL"><ellipse cx="51" cy="110" rx="5.4" ry="3.6" fill="#3A2A33" /><path d="M48 108 h6" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" /></g>
        <g class="pet-legR"><ellipse cx="69" cy="110" rx="5.4" ry="3.6" fill="#3A2A33" /><path d="M66 108 h6" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" /></g>
        <g class="pet-body">
          <path d="M43 88 L77 88 L84 108 L36 108 Z" class="c3" /><path d="M52 92 L50 107 M60 92 L60 107 M68 92 L70 107" stroke="rgba(0,0,0,.18)" stroke-width="1.2" />
          <ellipse cx="60" cy="84" rx="16" ry="10" fill="#FFFFFF" /><path d="M53 76 L60 87 L67 76" class="stroke-c3" stroke-width="2.4" fill="none" stroke-linejoin="round" />
          <rect x="43" y="87" width="34" height="4.2" rx="2" class="c3" /></g>
        <g class="pet-armL"><path d="M47 78 L35 96 L45 101 L51 85 Z" fill="#FFFFFF" /><path d="M35 96 L45 101" class="stroke-c3" stroke-width="1.6" /><circle cx="41" cy="100" r="3.2" class="c2" /></g>
        <g class="pet-armR"><path d="M73 78 L85 96 L75 101 L69 85 Z" fill="#FFFFFF" /><path d="M85 96 L75 101" class="stroke-c3" stroke-width="1.6" /><circle cx="79" cy="100" r="3.2" class="c2" /></g>
        <g class="pet-head">
          <ellipse cx="60" cy="55" rx="25" ry="25" class="c1" />
          <path d="M37 52 C 33 66, 35 76, 40 84 C 43 73, 44 62, 44 52 Z M83 52 C 87 66, 85 76, 80 84 C 77 73, 76 62, 76 52 Z" class="c1" />
          <g class="pet-earL"><path d="M41 37 L35 13 L55 30 Z" class="c1" /><path d="M42 33 L38.5 19 L51 30 Z" fill="#FFD9E6" /></g>
          <g class="pet-earR"><path d="M79 37 L85 13 L65 30 Z" class="c1" /><path d="M78 33 L81.5 19 L69 30 Z" fill="#FFD9E6" /></g>
          <circle cx="60" cy="56" r="19.5" class="c2" />
          <path d="M39 53 C 37 33, 50 26, 60 27 C 70 26, 83 33, 81 53 L 77 45 L 72 50 L 67 43 L 62 49 L 57 42 L 52 49 L 47 43 L 43 49 Z" class="c1" />
          <g transform="translate(76 37)">${[0, 72, 144, 216, 288].map((r) => `<ellipse rx="2.4" ry="4" cy="-3.6" transform="rotate(${r})" fill="#FFFFFF" />`).join('')}<circle r="2.2" class="c3" /></g>
          ${eyes(52, 68, 56, 4.8, 6.6, 'var(--c2)')}
          <path d="M46.6 52.4 Q52 48.2 57.4 52.4 M73.4 52.4 Q68 48.2 62.6 52.4 M46.8 52.6 l-2.2 -1.6 M73.2 52.6 l2.2 -1.6" stroke="#1E1B24" stroke-width="1.6" fill="none" stroke-linecap="round" />
          ${brows(52, 68, 46.5)}
          ${cheeks(46, 74, 63, 3.6)}
          <g class="pet-mouth" transform="translate(60 66)">${MOUTHS}</g>
        </g>`,
    },

    hana: {
      name: 'Hana', kind: 'Neko magical idol', gender: 'f', voice: 'nyan', accessory: 'none', special: 'transform', hyper: true, wardrobe: true,
      traits: { playful: 85, lazy: 20, grumpy: 20, chatty: 85, speed: 120 },
      blurb: 'A cat-eared magical girl and part-time idol. Skips everywhere, twirls her twin tails, blows kisses to her fans and transforms in a burst of stars.',
      palettes: [
        { id: 'lilac', label: 'Lilac', c1: '#B9A2FF', c2: '#FFEDE3', c3: '#FF5FA2' },
        { id: 'mint', label: 'Mint', c1: '#7FE0C4', c2: '#FFEFE6', c3: '#7A5CFF' },
        { id: 'cherry', label: 'Cherry', c1: '#FF7FA6', c2: '#FFEEE6', c3: '#FFC93C' },
        { id: 'sky', label: 'Sky', c1: '#8EC5FF', c2: '#FFF0E8', c3: '#FF6B8B' },
        { id: 'starlight', label: 'Starlight', c1: '#3D3A6B', c2: '#FFEDE3', c3: '#FFD36E' },
      ],
      anchor: { head: [60, 25], eyes: [60, 55, 8], neck: [60, 77, 12], headR: 22 },
      svg: (outfit) => { const w = P.dressOver && P.dressOver(outfit, 8, 4); return `
        ${w ? w.back : ''}<g class="pet-tail"><path d="M74 102 C 90 104, 94 92, 90 84 C 88 79, 92 75, 96 78" style="stroke:var(--c1)" stroke-width="3.6" fill="none" stroke-linecap="round" /><path d="M85 100.5 l-3 -3.5 l-1 4.8 Z M85 100.5 l4 -2.6 l.4 4.6 Z" class="c3" /></g>
        <g class="pet-legL"><rect x="48" y="99" width="6" height="9" rx="2.5" fill="#FFFFFF" /><ellipse cx="51" cy="110" rx="5" ry="3.6" class="c3" /></g>
        <g class="pet-legR"><rect x="66" y="99" width="6" height="9" rx="2.5" fill="#FFFFFF" /><ellipse cx="69" cy="110" rx="5" ry="3.6" class="c3" /></g>
        <g class="pet-body">${w ? w.body : `
          <path d="M40 92 Q44 106 48 100 Q52 108 56 100 Q60 108 64 100 Q68 108 72 100 Q76 106 80 92 Z" class="c3" />
          <path d="M42 97 Q46 104 50 100 Q54 106 58 101 Q62 106 66 101 Q70 106 74 100 Q77 104 79 97" stroke="#FFFFFF" stroke-width="1.6" fill="none" opacity=".9" />
          <ellipse cx="60" cy="86" rx="14" ry="10" class="c3" /><path d="M60 82 l-6 -3.5 v7 Z M60 82 l6 -3.5 v7 Z" fill="#FFFFFF" /><circle cx="60" cy="82" r="1.8" class="c1" />`}</g>
        <g class="pet-armL"><circle cx="47" cy="82" r="4.6" class="c3" /><rect x="44" y="84" width="5.4" height="12" rx="2.7" class="c2" /><circle cx="46.7" cy="97" r="3" class="c2" /></g>
        <g class="pet-armR"><circle cx="73" cy="82" r="4.6" class="c3" /><rect x="70.6" y="84" width="5.4" height="12" rx="2.7" class="c2" /><circle cx="73.3" cy="97" r="3" class="c2" />
          <path d="M74 98 L86 80" stroke="#FFD36E" stroke-width="2" stroke-linecap="round" /><path d="M87 72.5 l1.9 4 l4.4 .5 l-3.3 3 l.9 4.3 l-3.9 -2.2 l-3.9 2.2 l.9 -4.3 l-3.3 -3 l4.4 -.5 Z" fill="#FFD36E" stroke="#F0A81E" stroke-width=".7" /></g>
        <g class="pet-head">
          <path d="M39 44 C 24 52, 20 76, 28 96 C 33 80, 35 64, 44 52 Z M81 44 C 96 52, 100 76, 92 96 C 87 80, 85 64, 76 52 Z" class="c1" />
          <path d="M37 43 l-6 -5 l1 8 Z M37 43 l5 -6 l2 7 Z M83 43 l6 -5 l-1 8 Z M83 43 l-5 -6 l-2 7 Z" class="c3" />
          <ellipse cx="60" cy="53" rx="23" ry="23" class="c1" />
          <g class="pet-earL"><path d="M42 38 L38 15 L56 31 Z" class="c1" /><path d="M43 34 L41 21 L52 31 Z" fill="#FFC6DB" /></g>
          <g class="pet-earR"><path d="M78 38 L82 15 L64 31 Z" class="c1" /><path d="M77 34 L79 21 L68 31 Z" fill="#FFC6DB" /></g>
          <circle cx="60" cy="57" r="19" class="c2" />
          <path d="M40 54 C 38 36, 49 29, 60 29 C 71 29, 82 36, 80 54 C 76 46, 70 42, 63 41 L 60 47 L 57 41 C 50 42, 44 46, 40 54 Z" class="c1" />
          <path d="M71 36.5 l1.4 2.9 l3.2 .4 l-2.4 2.2 l.7 3.1 l-2.9 -1.6 l-2.9 1.6 l.7 -3.1 l-2.4 -2.2 l3.2 -.4 Z" fill="#FFD36E" />
          ${eyes(52, 68, 57, 5.2, 7, 'var(--c2)')}
          <path d="M46.2 53 Q52 48.6 57.8 53 M73.8 53 Q68 48.6 62.2 53 M46.4 53.4 l-2.6 -1.2 M73.6 53.4 l2.6 -1.2" stroke="#1E1B24" stroke-width="1.7" fill="none" stroke-linecap="round" />
          ${brows(52, 68, 47)}
          ${cheeks(46, 74, 64, 3.8)}
          <g class="pet-mouth" transform="translate(60 67)">${MOUTHS}</g>
        ${w ? w.head : ''}
        </g>`; },
    },

    bruno: {
      name: 'Bruno', kind: 'Corgi photographer', gender: 'm', voice: 'woof', accessory: 'none', special: 'photo',
      traits: { playful: 70, lazy: 30, grumpy: 25, chatty: 75, speed: 115 },
      blurb: 'A corgi in a beret who never goes anywhere without his camera. Chases the perfect shot, shouts directions, crouches for the angle.',
      palettes: [
        { id: 'classic', label: 'Classic', c1: '#E8964A', c2: '#FFF6EA', c3: '#2E2A33' },
        { id: 'tricolour', label: 'Tricolour', c1: '#3A3036', c2: '#FFF6EA', c3: '#C0392B' },
        { id: 'sable', label: 'Sable', c1: '#B97A45', c2: '#FBEBD8', c3: '#1F4E79' },
        { id: 'cream', label: 'Cream', c1: '#F2D3A8', c2: '#FFFAF2', c3: '#5B3A8C' },
        { id: 'red', label: 'Red', c1: '#D9653B', c2: '#FFF3E8', c3: '#1E1B24' },
      ],
      anchor: { head: [60, 27], eyes: [60, 52, 9], neck: [60, 74, 15], headR: 22 },
      svg: () => `
        <g class="pet-tail"><ellipse cx="82" cy="92" rx="6" ry="4.6" class="c1" /></g>
        <g class="pet-legL"><rect x="46" y="100" width="8" height="9" rx="3.6" class="c1" /><ellipse cx="50" cy="110" rx="5" ry="2.8" class="c2" /></g>
        <g class="pet-legR"><rect x="66" y="100" width="8" height="9" rx="3.6" class="c1" /><ellipse cx="70" cy="110" rx="5" ry="2.8" class="c2" /></g>
        <g class="pet-body"><ellipse cx="60" cy="91" rx="22" ry="15" class="c1" /><ellipse cx="60" cy="95" rx="12" ry="9.5" class="c2" />
          <path d="M44 78 Q60 92 76 78" stroke="#2B2D38" stroke-width="1.6" fill="none" /></g>
        <g class="pet-armL"><ellipse cx="43" cy="94" rx="4.6" ry="7" class="c1" /><ellipse cx="43" cy="100" rx="4" ry="2.4" class="c2" /></g>
        <g class="pet-armR"><ellipse cx="77" cy="94" rx="4.6" ry="7" class="c1" /><ellipse cx="77" cy="100" rx="4" ry="2.4" class="c2" /></g>
        <g class="pet-laptop"><path d="M44 99 L76 99 L80 104 L40 104 Z" fill="#9AA3B2" /><rect x="47" y="84" width="26" height="15.5" rx="1.6" fill="#2B2F3A" /><rect x="49" y="86" width="22" height="11.5" rx=".8" fill="#0E1A12" /><g class="pet-code" stroke-width="1.1" stroke-linecap="round"><path d="M51 88.5 h8" stroke="#3DDC84" /><path d="M53 90.8 h11" stroke="#8AB4F8" /><path d="M53 93.1 h6" stroke="#F0B232" /><path d="M51 95.4 h9" stroke="#3DDC84" /></g></g>
                <g class="pet-cam"><rect x="50" y="84" width="20" height="13" rx="2.6" fill="#2B2D38" /><rect x="54" y="81.5" width="7" height="3.6" rx="1.2" fill="#2B2D38" />
          <circle cx="60" cy="90.5" r="4.6" fill="#55607A" /><circle cx="60" cy="90.5" r="2.6" fill="#0E1624" /><circle cx="61" cy="89.4" r=".9" fill="#9FB4D6" /><rect x="65" y="85.6" width="3" height="2" rx=".6" fill="#FFD36E" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M40 42 L35 14 L56 31 Z" class="c1" /><path d="M42 37 L39 21 L52 32 Z" fill="#FFC2A8" /></g>
          <g class="pet-earR"><path d="M80 42 L85 14 L64 31 Z" class="c1" /><path d="M78 37 L81 21 L68 32 Z" fill="#FFC2A8" /></g>
          <circle cx="60" cy="52" r="22" class="c1" />
          <path d="M60 32 C 52 40, 50 52, 52 62 L 68 62 C 70 52, 68 40, 60 32 Z" class="c2" />
          <ellipse cx="60" cy="61" rx="11" ry="7.4" class="c2" />
          <path d="M40 34 C 44 22, 72 20, 80 31 C 70 29, 52 30, 40 34 Z" class="c3" /><circle cx="62" cy="23.5" r="2" class="c3" />
          ${eyes(51, 69, 51, 4.3, 5.4, 'var(--c1)')}
          ${brows(51, 69, 43.5)}
          ${cheeks(44, 76, 58, 3.8)}
          <ellipse cx="60" cy="57.5" rx="3" ry="2.1" class="ink" />
          <g class="pet-mouth" transform="translate(60 62)">${MOUTHS}</g>
        </g>`,
    },

    vivi: {
      name: 'Vivi', kind: 'Fox-girl supermodel', gender: 'f', voice: 'ara~', accessory: 'none', special: 'runway', vain: true, anime: true, wardrobe: true,
      traits: { playful: 60, lazy: 35, grumpy: 35, chatty: 75, speed: 100 },
      blurb: 'A fox-girl top model with endless hair and an evening gown. Lives for the camera: struts, poses, flips her hair, blows kisses and owns every runway.',
      palettes: [
        { id: 'scarlet', label: 'Scarlet', c1: '#F4C37A', c2: '#FFE9DC', c3: '#D7263D' },
        { id: 'noir', label: 'Noir', c1: '#2B2433', c2: '#FFE6D8', c3: '#121016' },
        { id: 'rose', label: 'Rosé', c1: '#F2A7C3', c2: '#FFEDE4', c3: '#B4246A' },
        { id: 'silver', label: 'Silver', c1: '#DADDE8', c2: '#FFEFE6', c3: '#5C3DC4' },
        { id: 'emerald', label: 'Emerald', c1: '#5B3A2A', c2: '#FFE7D9', c3: '#0E8C64' },
      ],
      anchor: { head: [60, 24], eyes: [60, 54, 8], neck: [60, 76, 12], headR: 22 },
      svg: (outfit) => { const w = P.dressOver && P.dressOver(outfit, 4, 2); return `
        ${w ? w.back : ''}<g class="pet-tail"><path d="M72 100 C 92 104, 100 90, 94 78 C 90 70, 98 64, 102 70 C 104 80, 98 96, 82 104 Z" class="c1" /><path d="M99 69 C 102 72, 103 77, 101 81 C 98 76, 97 72, 99 69 Z" fill="#FFFFFF" /></g>
        <g class="pet-legL"><path d="M50 100 L49 109" stroke="var(--c2)" stroke-width="4.4" stroke-linecap="round" /><path d="M45 111.5 Q49 107 53.5 110.5 L53.5 112 L45 112 Z" class="c3" /><path d="M52.5 110 l1.4 3" class="stroke-c3" stroke-width="1.2" /></g>
        <g class="pet-legR"><path d="M70 100 L71 109" stroke="var(--c2)" stroke-width="4.4" stroke-linecap="round" /><path d="M66.5 110.5 Q71 107 75 111.5 L75 112 L66.5 112 Z" class="c3" /><path d="M67.5 110 l-1.4 3" class="stroke-c3" stroke-width="1.2" /></g>
        <g class="pet-body">${w ? w.body : `
          <path d="M50 76 C 46 84, 47 90, 50 94 C 46 98, 43 102, 42 106 Q 60 110 78 106 C 77 102, 74 98, 70 94 C 73 90, 74 84, 70 76 Z" class="c3" />
          <path d="M51 79 C 54 82, 66 82, 69 79" stroke="#FFFFFF" stroke-width="1" fill="none" opacity=".35" />
          <path d="M47 103 Q 60 106 73 103" stroke="#FFFFFF" stroke-width=".9" fill="none" opacity=".3" />
          <path d="M53 75 Q 60 80 67 75" stroke="#F2C14E" stroke-width="1.3" fill="none" /><circle cx="60" cy="79" r="1.7" fill="#F2C14E" />`}</g>
        <g class="pet-armL"><path d="M50 78 C 45 84, 44 90, 46 96" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" /><circle cx="46" cy="97" r="2.4" class="c2" /><path d="M44.6 91.5 h3" stroke="#F2C14E" stroke-width="1.2" /></g>
        <g class="pet-armR"><path d="M70 78 C 75 84, 76 90, 74 96" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" /><circle cx="74" cy="97" r="2.4" class="c2" /></g>
        <g class="pet-head">
          <path d="M38 46 C 30 62, 32 84, 40 98 C 44 88, 44 74, 46 62 Z M82 46 C 90 62, 88 84, 80 98 C 76 88, 76 74, 74 62 Z" class="c1" />
          <path d="M39 70 C 37 80, 38 88, 41 95 M81 70 C 83 80, 82 88, 79 95" stroke="#000" stroke-opacity=".12" stroke-width="1" fill="none" />
          <g class="pet-earL"><path d="M43 37 L36 12 L57 30 Z" class="c1" /><path d="M44 33 L40 19 L52 30 Z" fill="#FFF1E8" /></g>
          <g class="pet-earR"><path d="M77 37 L84 12 L63 30 Z" class="c1" /><path d="M76 33 L80 19 L68 30 Z" fill="#FFF1E8" /></g>
          <ellipse cx="60" cy="54" rx="21" ry="22" class="c1" />
          <path d="M44 60 C 44 72, 52 78, 60 78 C 68 78, 76 72, 76 60 C 76 50, 70 44, 60 44 C 50 44, 44 50, 44 60 Z" class="c2" />
          <path d="M39 56 C 37 36, 50 28, 62 29 C 74 30, 84 38, 81 56 C 78 46, 72 41, 66 40 C 62 46, 54 50, 44 51 C 42 53, 40 55, 39 56 Z" class="c1" />
          <path d="M66 40 C 70 44, 72 48, 72 52" stroke="#000" stroke-opacity=".12" stroke-width="1" fill="none" />
          <g transform="translate(60 31)"><path d="M-12 0 q-3 -4 0 -6 q3 -2 5 1 q2 -3 5 -1 q3 2 0 6 l-5 4 Z" fill="#E0245E" opacity=".92" /><path d="M2 0 q-3 -4 0 -6 q3 -2 5 1 q2 -3 5 -1 q3 2 0 6 l-5 4 Z" fill="#E0245E" opacity=".92" /><path d="M-2 -3 h4" stroke="#1E1B24" stroke-width="1" /></g>
          ${eyes(52, 68, 58, 4.8, 6.6, 'var(--c2)')}
          <path d="M46.6 54.6 Q52 50.4 57.6 54.4 M73.4 54.6 Q68 50.4 62.4 54.4 M46.6 54.8 l-2.8 -1.6 M46.9 53.4 l-2.2 -2.4 M73.4 54.8 l2.8 -1.6 M73.1 53.4 l2.2 -2.4" stroke="#1E1B24" stroke-width="1.6" fill="none" stroke-linecap="round" />
          ${brows(52, 68, 48.5)}
          ${cheeks(47, 73, 65, 3.4)}
          <g class="pet-mouth" transform="translate(60 69)">${MOUTHS}</g>
          <path d="M57.6 70.2 Q60 71.6 62.4 70.2" stroke="#D7263D" stroke-width=".9" fill="none" opacity=".55" />
        ${w ? w.head : ''}
        </g>`; },
    },

    bog: {
      name: 'Bog', kind: 'Photographer & software engineer', gender: 'm', voice: 'hey', accessory: 'none', special: 'hotfix', anime: true, wardrobe: true, hair: 'short', human: true,
      traits: { playful: 60, lazy: 30, grumpy: 35, chatty: 65, speed: 105 },
      blurb: 'Sharp navy shirt, linen trousers, a watch, a camera in one hand and a laptop in the other. Shoots portraits, ships to prod, breaks it, swears, fixes it, celebrates. Now and then he swaps into one of his 13 other looks, hoodies included.',
      palettes: [
        { id: 'dark', label: 'Dark hair', c1: '#2B211C', c2: '#F4D7C4', c3: '#1F2A44' },
        { id: 'black', label: 'Black hair', c1: '#15131A', c2: '#F1D2BE', c3: '#1F2A44' },
        { id: 'brown', label: 'Brown hair', c1: '#5A3E2B', c2: '#F6DCCB', c3: '#22324F' },
        { id: 'olive', label: 'Olive shirt', c1: '#2B211C', c2: '#F4D7C4', c3: '#3B4A2F' },
        { id: 'white', label: 'White shirt', c1: '#2B211C', c2: '#F4D7C4', c3: '#E9E6E1' },
      ],
      anchor: { head: [60, 22], eyes: [60, 50, 8], neck: [60, 72, 12], headR: 20 },
      svg: (outfit) => { const w = P.dressBog && P.dressBog(outfit); const pants = w ? w.pants : '#D9CFBE', sleeve = w ? w.sleeve : 'var(--c3)'; return `
        <g class="pet-tail"><circle cx="60" cy="100" r=".01" fill="none" />${w ? w.back : ''}</g>
        <g class="pet-legL"><rect x="49" y="96" width="9" height="13" rx="3" fill="${pants}" /><path d="M53.5 97 v11" stroke="#000" stroke-opacity=".15" stroke-width=".8" /><path d="M47.5 112 Q48 107.5 53.5 107.5 Q58.5 107.5 58.5 112 Z" fill="#3A3330" /></g>
        <g class="pet-legR"><rect x="62" y="96" width="9" height="13" rx="3" fill="${pants}" /><path d="M66.5 97 v11" stroke="#000" stroke-opacity=".15" stroke-width=".8" /><path d="M61.5 112 Q61.5 107.5 66.5 107.5 Q72 107.5 72.5 112 Z" fill="#3A3330" /></g>
        <g class="pet-body">${w ? w.body : `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" class="c3" />
          <path d="M55 73.4 Q60 76.6 65 73.4 L64.4 76.2 Q60 78.6 55.6 76.2 Z" class="c3" /><path d="M55 73.4 Q60 76.6 65 73.4" stroke="#000" stroke-opacity=".25" stroke-width=".8" fill="none" />
          <path d="M60 77 V96" stroke="#000" stroke-opacity=".25" stroke-width=".9" /><g fill="#F2F2F2"><circle cx="61.4" cy="80.5" r=".85" /><circle cx="61.4" cy="85.3" r=".85" /><circle cx="61.4" cy="90.1" r=".85" /></g>
          <path d="M47 95 Q60 98 73 95" stroke="#8C7F6C" stroke-width="1.6" fill="none" />`}</g>
        <g class="pet-armL"><path d="M48 77 C 44 80, 43 84, 43.5 87" stroke="${sleeve}" stroke-width="6" fill="none" stroke-linecap="round" /><path d="M43.5 87 L44 95" stroke="var(--c2)" stroke-width="4" stroke-linecap="round" /><rect x="41.4" y="90" width="5.2" height="2.6" rx="1" fill="#111" /><circle cx="44" cy="96.5" r="2.3" class="c2" /></g>
        <g class="pet-armR"><path d="M72 77 C 76 80, 77 84, 76.5 87" stroke="${sleeve}" stroke-width="6" fill="none" stroke-linecap="round" /><path d="M76.5 87 L76 95" stroke="var(--c2)" stroke-width="4" stroke-linecap="round" /><circle cx="76" cy="96.5" r="2.3" class="c2" /></g>
        <g class="pet-laptop"><path d="M44 97 L76 97 L80 102 L40 102 Z" fill="#9AA3B2" /><rect x="47" y="82" width="26" height="15.5" rx="1.6" fill="#2B2F3A" /><rect x="49" y="84" width="22" height="11.5" rx=".8" fill="#0E1A12" /><g class="pet-code" stroke-width="1.1" stroke-linecap="round"><path d="M51 86.5 h8" stroke="#3DDC84" /><path d="M53 88.8 h11" stroke="#8AB4F8" /><path d="M53 91.1 h6" stroke="#F0B232" /><path d="M51 93.4 h9" stroke="#3DDC84" /></g></g>
        <g class="pet-cam"><rect x="51" y="83" width="18" height="12" rx="2.4" fill="#22252D" /><rect x="54.5" y="80.8" width="6" height="3.2" rx="1" fill="#22252D" /><circle cx="60" cy="89" r="4.2" fill="#55607A" /><circle cx="60" cy="89" r="2.4" fill="#0E1624" /><circle cx="61" cy="88" r=".8" fill="#9FB4D6" /></g>
        <g class="pet-head">
          <g class="pet-earL"><ellipse cx="40.6" cy="52" rx="3" ry="4.4" class="c2" /></g>
          <g class="pet-earR"><ellipse cx="79.4" cy="52" rx="3" ry="4.4" class="c2" /></g>
          <path d="M42 50 C 42 62, 49 70, 60 70 C 71 70, 78 62, 78 50 C 78 38, 70 31, 60 31 C 50 31, 42 38, 42 50 Z" class="c2" />
          <g class="pet-hairtop"><path d="M41.5 50 C 40 36, 48 25, 61 24 C 66 18, 75 21, 77 27 C 81 32, 80 42, 78.5 50 C 77 44, 76 40, 73 37 C 66 38, 58 36, 53 33 C 50 37, 46 40, 43.5 44 Z" class="c1" />
          <path d="M55 28 C 60 23, 68 22, 74 26" stroke="#FFFFFF" stroke-opacity=".12" stroke-width="1.4" fill="none" />
          <path d="M63 24.6 C 67 20, 73 20.6, 76 24.4" stroke="#000" stroke-opacity=".18" stroke-width="1" fill="none" /></g>
          <g class="pet-face">${eyes(52.5, 67.5, 52, 3.7, 4.8, 'var(--c2)')}
          ${brows(52.5, 67.5, 45)}
          <path d="M48 44.6 L56 45.4 M72 44.6 L64 45.4" stroke="var(--c1)" stroke-width="1.8" stroke-linecap="round" />
          ${cheeks(47, 73, 59, 3)}
          <path class="pet-nose" d="M60 54 Q58.6 58 60.4 58.6" stroke="#C99A82" stroke-width="1" fill="none" stroke-linecap="round" />
          <path d="M51 62 C 54 67.5, 66 67.5, 69 62 C 66 69.5, 54 69.5, 51 62 Z" fill="#3B2E27" opacity=".16" />
          <g class="pet-mouth" transform="translate(60 63)">${MOUTHS}</g></g>
          ${w ? w.head : ''}
        </g>`; },
    },

    mia: {
      name: 'Mia', kind: 'Dentist, model & dancer', gender: 'f', voice: 'hii', accessory: 'none', special: 'dancefloor', vain: true, anime: true, wardrobe: true, hair: 'long', human: true,
      traits: { playful: 75, lazy: 30, grumpy: 30, chatty: 80, speed: 105 },
      blurb: 'Long hair with dark roots and blonde ends, a gold necklace, little hoops and a scrunchie on her wrist. A dentist by day (she will check your smile and remind you to floss), poses like the camera loves her (it does), dances anywhere, and changes outfits all the time: 40 of them, scrubs included.',
      palettes: [
        { id: 'ombre', label: 'Ombré', c1: '#5A3B28', c2: '#F6DCCB', c3: '#E6C68C' },
        { id: 'caramel', label: 'Caramel', c1: '#7A5236', c2: '#F6DCCB', c3: '#C79A6B' },
        { id: 'brunette', label: 'Brunette', c1: '#3E2A20', c2: '#F4D6C4', c3: '#8A5E42' },
        { id: 'honey', label: 'Honey', c1: '#A8753F', c2: '#F8E0CF', c3: '#EBC489' },
        { id: 'ash', label: 'Ash blonde', c1: '#B9A88F', c2: '#F8E3D5', c3: '#E6DACA' },
      ],
      anchor: { head: [60, 23], eyes: [60, 51, 8], neck: [60, 72, 11], headR: 20 },
      svg: (outfit) => {
        const w = P.dressUp(outfit, { noGlasses: true });
        return `
        <g class="pet-tail"><path d="M45 52 C 38 66, 38 84, 44 98 C 50 94, 70 94, 76 98 C 82 84, 82 66, 75 52 Z" class="c1" />
          <path d="M40.6 78 C 40 86, 41.6 93, 44 98 C 50 94, 70 94, 76 98 C 78.4 93, 80 86, 79.4 78 C 72 82, 48 82, 40.6 78 Z" class="c3" />
          <path d="M44 92 C 46 96, 50 98, 52 97 M76 92 C 74 96, 70 98, 68 97" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="1.6" fill="none" stroke-linecap="round" />
          ${w.back}</g>
        <g class="pet-legL">${w.legL}</g>
        <g class="pet-legR">${w.legR}</g>
        <g class="pet-body">${w.body}<path d="M55.6 73.8 Q60 77.6 64.4 73.8" stroke="#E8C56A" stroke-width=".8" fill="none" /><circle cx="60" cy="77.2" r=".9" fill="#E8C56A" /></g>
        <g class="pet-armL"><path d="M49 76 C 45 80, 45 86, 46 93" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" />${w.sleeveL}<path d="M43.8 89.6 h4.4" stroke="#1E1B24" stroke-width="1.8" stroke-linecap="round" />${w.bracelets ? '<path d="M44.2 91.6 h3.8" stroke="#E8C56A" stroke-width=".9" />' : ''}<circle cx="46" cy="94.5" r="2.2" class="c2" /></g>
        <g class="pet-armR"><path d="M71 76 C 75 80, 75 86, 74 93" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" />${w.sleeveR}${w.bracelets ? '<path d="M72 90.4 h4" stroke="#C9CDD6" stroke-width=".9" />' : ''}<circle cx="74" cy="94.5" r="2.2" class="c2" /></g>
        <g class="pet-head">
          <g class="pet-earL"><path d="M43 46 C 40 56, 40 66, 43 74 L47 60 Z" class="c1" /><path d="M41 64 C 40.6 68, 41.4 71.6, 43 74 L45 66 Z" class="c3" /></g>
          <g class="pet-earR"><path d="M77 46 C 80 56, 80 66, 77 74 L73 60 Z" class="c1" /><path d="M79 64 C 79.4 68, 78.6 71.6, 77 74 L75 66 Z" class="c3" /></g>
          <path d="M43 50 C 43 62, 50 70, 60 70 C 70 70, 77 62, 77 50 C 77 38, 70 31, 60 31 C 50 31, 43 38, 43 50 Z" class="c2" />
          <g class="pet-hairtop"><path d="M42 56 C 39 36, 49 26, 60 26 C 71 26, 81 36, 78 56 C 77 46, 72 38, 61 35 L60 33 L59 35 C 48 38, 43 46, 42 56 Z" class="c1" />
          <path d="M59.4 27 L60 34" stroke="#000" stroke-opacity=".18" stroke-width=".8" />
          <path d="M50 30 C 54 27.6, 58 27.4, 59 28 M70 30.4 C 66 27.6, 62 27.4, 61 28" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="1.2" fill="none" stroke-linecap="round" /></g>
          <g class="pet-face">${eyes(52.5, 67.5, 53, 4.2, 5.6, 'var(--c2)')}
          ${liner(52.5, 67.5, 53, 4.2, 5.6)}
          ${brows(52.5, 67.5, 43.6)}
          ${cheeks(47, 73, 60, 3.2)}
          <path class="pet-nose" d="M60 55 Q58.8 58.6 60.4 59" stroke="#D1A08A" stroke-width=".9" fill="none" stroke-linecap="round" />
          <g class="pet-mouth" transform="translate(60 64)">${MOUTHS}</g></g>
          <circle cx="43.6" cy="59.6" r="1.3" fill="none" stroke="#E8C56A" stroke-width=".7" /><circle cx="76.4" cy="59.6" r="1.3" fill="none" stroke="#E8C56A" stroke-width=".7" />
          ${w.head}
        </g>`;
      },
    },
  };

  P.ORDER = ['mochi', 'kenta', 'momo', 'kage', 'yuki', 'ember', 'luna', 'pixel', 'boba', 'taro', 'mira', 'sora', 'nyx', 'chomp', 'bao', 'kero', 'coco', 'bella', 'sakura', 'hana', 'bruno', 'vivi', 'bog', 'mia'];

  // How each pet walks, and the signature moves it plays now and then on its
  // own (besides its one special). Gaits are CSS (pet.css, g-<gait>); moves
  // are actions in the engine (signature()).
  P.GAITS = ['trot', 'prance', 'march', 'hop', 'sneak', 'glide', 'fly', 'scurry', 'bounce', 'waddle', 'strut', 'sway', 'skip', 'stomp'];
  P.MOVES = ['wink', 'kiss', 'hairflip', 'twirl', 'peace', 'bow', 'flex', 'moonwalk', 'shimmy', 'salute', 'kick', 'sniff', 'loaf', 'tailflick', 'pose', 'fly', 'shuriken', 'firebreath', 'leap', 'swordplay', 'magic', 'snap', 'code', 'groove', 'photo', 'coffee', 'debug', 'selfie', 'catwalk', 'dentist',
    'drone', 'deploy', 'standup', 'pirouette', 'jete', 'smilecheck'];
  P.SPECIALS = ['pounce', 'superhop', 'foxfire', 'slash', 'vanish', 'fire', 'spell', 'zoomies', 'concert', 'disguise', 'rainbow', 'slide', 'fly', 'chomp', 'roll', 'tongue', 'catwalk', 'kiss', 'blossom', 'transform', 'photo', 'runway', 'hotfix', 'dancefloor'];
  const STYLE = {
    mochi: ['prance', ['loaf', 'tailflick', 'wink']],
    kenta: ['march', ['swordplay', 'salute', 'kick', 'flex']],
    momo: ['hop', ['leap', 'twirl', 'peace', 'sniff']],
    kage: ['sneak', ['shuriken', 'bow', 'kick', 'moonwalk']],
    yuki: ['glide', ['twirl', 'wink', 'tailflick']],
    ember: ['fly', ['firebreath', 'fly', 'flex', 'shimmy']],
    luna: ['fly', ['magic', 'bow', 'twirl', 'fly']],
    pixel: ['scurry', ['moonwalk', 'shimmy', 'sniff']],
    boba: ['bounce', ['peace', 'kiss', 'twirl']],
    taro: ['waddle', ['shimmy', 'wink', 'bow']],
    mira: ['strut', ['hairflip', 'kiss', 'pose']],
    sora: ['waddle', ['salute', 'moonwalk', 'bow']],
    nyx: ['fly', ['fly', 'hairflip', 'wink', 'moonwalk']],
    chomp: ['stomp', ['flex', 'shimmy', 'sniff']],
    bao: ['waddle', ['loaf', 'shimmy', 'peace']],
    kero: ['hop', ['leap', 'moonwalk', 'shimmy', 'peace']],
    coco: ['strut', ['hairflip', 'kiss', 'wink', 'pose']],
    bella: ['sway', ['wink', 'kiss', 'tailflick', 'shimmy']],
    sakura: ['glide', ['twirl', 'bow', 'peace', 'wink']],
    hana: ['skip', ['magic', 'twirl', 'kiss', 'peace', 'wink']],
    bruno: ['trot', ['snap', 'code', 'bow', 'peace', 'sniff']],
    bog: ['trot', ['photo', 'snap', 'code', 'debug', 'deploy', 'drone', 'coffee', 'standup', 'flex', 'peace', 'salute', 'bow', 'moonwalk']],
    mia: ['sway', ['dentist', 'smilecheck', 'groove', 'pirouette', 'jete', 'catwalk', 'selfie', 'pose', 'hairflip', 'twirl', 'kiss', 'wink', 'peace']],
    vivi: ['strut', ['groove', 'pose', 'hairflip', 'kiss', 'wink', 'twirl', 'shimmy']],
  };
  for (const [id, [gait, moves]] of Object.entries(STYLE)) {
    if (!P.CHARACTERS[id]) continue;
    P.CHARACTERS[id].gait = P.CHARACTERS[id].gait || gait;
    P.CHARACTERS[id].moves = P.CHARACTERS[id].moves || moves;
  }
  P.BUILTIN = new Set(P.ORDER);

  // Accessories, drawn around the character's anchors (top of head, eyes, neck).
  P.ACCESSORIES = {
    none: { label: 'None', svg: () => '' },
    hat: { label: 'Party hat', svg: (a) => `<g transform="translate(${a.head[0]} ${a.head[1] + 2})"><path d="M-10 0 L0 -24 L10 0 Z" fill="#FF5FA2" /><path d="M-6.8 -7 L6.8 -7 M-3.6 -15 L3.6 -15" stroke="#FFE45C" stroke-width="2.6" /><circle cy="-25" r="3.6" fill="#FFE45C" /></g>` },
    crown: { label: 'Crown', svg: (a) => `<g transform="translate(${a.head[0]} ${a.head[1] + 3})"><path d="M-12 0 L-12 -11 L-6 -5 L0 -15 L6 -5 L12 -11 L12 0 Z" fill="#F5C542" stroke="#C99A1E" stroke-width="1.2" /><circle cy="-4" r="2" fill="#FF5B6E" /></g>` },
    bow: { label: 'Bow', svg: (a) => `<g transform="translate(${a.head[0] + a.headR * 0.55} ${a.head[1] + 6})"><path d="M0 0 L-9 -6 L-9 6 Z M0 0 L9 -6 L9 6 Z" fill="#FF4D6D" /><circle r="2.6" fill="#D93253" /></g>` },
    flower: { label: 'Flower', svg: (a) => `<g transform="translate(${a.head[0] - a.headR * 0.55} ${a.head[1] + 6})">${[0, 72, 144, 216, 288].map((r) => `<ellipse rx="3" ry="5" cy="-4.6" transform="rotate(${r})" fill="#FFF3F8" />`).join('')}<circle r="2.8" fill="#FFC93C" /></g>` },
    glasses: { label: 'Glasses', svg: (a) => `<g transform="translate(${a.eyes[0]} ${a.eyes[1]})" fill="none" stroke="#1E1B24" stroke-width="1.6"><circle cx="${-a.eyes[2]}" r="6.6" fill="rgba(160,220,255,.18)" /><circle cx="${a.eyes[2]}" r="6.6" fill="rgba(160,220,255,.18)" /><path d="M${-a.eyes[2] + 6.6} -1 Q0 -3 ${a.eyes[2] - 6.6} -1" /></g>` },
    headphones: { label: 'Headphones', svg: (a) => `<g transform="translate(${a.head[0]} ${a.head[1] + a.headR})"><path d="M${-a.headR - 1} -2 C ${-a.headR - 1} ${-a.headR * 1.45}, ${a.headR + 1} ${-a.headR * 1.45}, ${a.headR + 1} -2" fill="none" stroke="#2B2D38" stroke-width="3.4" /><rect x="${-a.headR - 6}" y="-8" width="9" height="15" rx="4" fill="#FF5B1E" /><rect x="${a.headR - 3}" y="-8" width="9" height="15" rx="4" fill="#FF5B1E" /></g>` },
    scarf: { label: 'Scarf', svg: (a) => `<g transform="translate(${a.neck[0]} ${a.neck[1]})"><rect x="${-a.neck[2]}" y="-3.5" width="${a.neck[2] * 2}" height="7.5" rx="3.75" fill="#E8434A" /><path d="M${a.neck[2] * 0.35} 2 l4 13 l6 -2 l-3 -12 Z" fill="#E8434A" /><path d="M${-a.neck[2] + 4} -3.5 v7.5 M${-a.neck[2] + 12} -3.5 v7.5 M${a.neck[2] - 12} -3.5 v7.5" stroke="#FFF" stroke-width="1.6" opacity=".6" /></g>` },
  };

  // Lines, by situation. {voice} and {name} are filled in.
  P.LINES = {
    hello: ['Hi!', 'Hello!', '{voice}!', 'Hey there!', 'Oh, hi!'],
    poke: ['Hey!', 'Hehe', 'That tickles!', 'Boop!', 'Eep!'],
    angry: ['Stop it!', 'Grr…', 'Hmph!', 'Rude!', 'Leave me alone!', 'I said stop!'],
    wake: ['Huh?!', 'I was sleeping…', 'Five more minutes…', 'Wha—?'],
    sleep: ['Zzz', '*yawn*', 'Nap time…', 'Good night!'],
    bored: ['So bored…', '…', 'Anyone there?', 'Play with me?', '*sigh*', 'Nothing ever happens.'],
    dance: ['♪', 'Nice tune!', 'Let’s dance!', '♪♫', 'This one slaps!'],
    hot: ['Phew, it’s hot!', 'The CPU is cooking!', 'So warm…', 'Need a fan!'],
    love: ['♥', 'More please!', 'Hehe ♥', 'Best human!'],
    treat: ['Yum!', 'Nom nom', 'Thank you!', 'Delicious!'],
    dizzy: ['Whoa…', 'The room is spinning', 'Ow…', 'Not again…'],
    notify: ['Ooh, a notification!', 'Ding!', 'Something new!'],
    thrown: ['Wheee!', 'Aaaah!', 'Weeee!'],
    night: ['Getting late…', 'Bedtime soon?'],
    play: ['Ball!', 'Catch!', 'Mine!'],
    sulk: ['Hmph.', 'Not talking to you.', '…'],
    calm: ['Okay, okay.', 'Fine. Truce.', 'Sorry I yelled.'],
    morning: ['Good morning!', 'Rise and shine!'],
    idle: ['Hmm…', 'La la la', 'What a nice panel.', 'I like it here.'],
    sneeze: ['A… a… ACHOO!', 'Achoo!', '*sniff* Excuse me.'],
    hiccup: ['hic!', '*hic*', 'hic… hic!'],
    trip: ['Oof!', 'I meant to do that.', 'Ow…', 'Who put that there?!'],
    peek: ['Peekaboo!', '…hi.', 'You saw nothing.'],
    sing: ['♪ La la laaa ♪', '♫ Do re mi ♫', '♪ Hmm hm hmm ♪'],
    meditate: ['Ommm…', 'Inner peace…', 'Breathe in… breathe out…'],
    flip: ['Yeah!', 'Woo!', 'Ten out of ten!'],
    tantrum: ['WAAAH!', 'Not fair!', 'I’m not mad, YOU’RE mad!'],
    pose: ['✨ Pose ✨', 'Take a picture!', 'My good side.'],
    zoomies: ['ZOOMIES!', 'Nyoooom!', 'Can’t stop! Won’t stop!'],
    scratch: ['*scratch scratch*', 'Itchy…'],
    hide: ['Count to ten!', 'Bet you can’t find me!'],
    found: ['You found me!', 'Aww, again!', 'Okay, you win!'],
    hidden: ['Still here… somewhere.', 'Getting bored in here…'],
    lunch: ['Lunch time?', 'Is it lunch yet?'],
    sleepwalk: ['zzz… five more… zzz', '…mm, cookies… zzz'],
    wink: ['*wink*', 'Heh.', 'You saw that.'],
    kiss: ['Mwah!', '*kiss*', 'For you ♥'],
    hairflip: ['*hair flip*', 'Effortless.'],
    peace: ['Peace!', '✌', 'Peace peace~'],
    bow: ['*bows*', 'At your service.'],
    flex: ['Look at these muscles!', 'Strong!', 'Hnngh!'],
    moonwalk: ['Hee-hee!', '*smooth*', 'Shamone!'],
    salute: ['Reporting for duty!', 'Yes sir!'],
    kick: ['Hi-yah!', 'Kick!', 'Hai!'],
    sniff: ['*sniff sniff*', 'Smells like… snacks?'],
    shimmy: ['*shimmy*', 'Feel the groove!'],
    shuriken: ['Shuriken!', '*fwip fwip fwip*', 'Hai!'],
    coffee: ['Coffee first.', '*sip*… okay, I\'m human now.', 'Espresso. Double.'],
    selfie: ['Selfie!', 'Good angle? Good angle.', 'Story time ✨'],
    catwalk: ['Runway, darling.', 'Walk it.', 'Eyes on me.'],
    leap: ['Boing!', 'Big jump!'],
    swordplay: ['Behold my blade!', 'Hai! Hai!', 'Sharp as ever.'],
    magic: ['Abracadabra!', 'Sparkle!', '✨ Magic! ✨'],
    groove: ['Dance with me~', 'Feel the beat ♪', 'Watch these moves!'],
  };
  P.CHAR_LINES = {
    coco: { hello: ['Bonjour, darling~', 'Did you miss me? Of course you did.'], love: ['Mwah ♥', 'You have impeccable taste ♥'], special: ['Strike a pose!', 'Make way, runway coming through!', 'Flash those cameras!'], poke: ['Not the hair, darling!', 'Careful, this coat is couture.'], angry: ['Ugh. Talk to my agent.', 'How dare you!'], hairflip: ['*pompom flip*', 'Because I’m worth it.'], kiss: ['Mwah! ♥', 'Catch it, darling!'], pose: ['Paparazzi, this side!', 'Ma bonne side.'] },
    bella: { hello: ['Well, hello there…', 'Mrrrow~ hi.'], love: ['Purrr… ♥', 'You may stay.'], special: ['Catch this ♥', 'Mwah~', 'Try not to fall for me.'], poke: ['Paws off, handsome.', 'Hmm? Bold.'], angry: ['*hiss* Don’t push it.', 'I have claws, you know.'], wink: [';)', 'Mmm-hm.'], dance: ['*slow sway*', 'Smooth jazz only.'], kiss: ['Mwah ♥', 'Don’t blush.'] },
    sakura: { hello: ['Konnichiwa~!', 'Ah, you came! ♪'], love: ['Ehehe~ ♥', 'S-so kind…'], special: ['Sakura, dance!', 'Hanabira~!', 'Blossom storm!'], poke: ['Kyaa!', 'M-mou!'], angry: ['Baka!', 'Hmph! Not cute!'], bow: ['*bows* Yoroshiku~', 'Welcome to the shrine.'], peace: ['Peace peace~ ✌'] },
    bog: { hello: ['Hey! Smile for the camera.', 'Coffee, code, camera.'], love: ['Haha, thanks ♥', 'Good vibes only.'], special: ['Hotfix incoming!', 'Deploying… pray for me.', 'Rollback? Never.'], poke: ['Hey, I’m compiling!', 'Careful, the lens!'], angry: ['Who merged this?!', 'Not again…'], code: ['Just one small change…'] },
    mia: { hello: ['Hiii! ♥', 'Ready for the photos~'], love: ['Aww ♥', 'You’re the best ♥'], special: ['Dance floor is open!', 'Music, please~ ♪', 'Let’s dance!'], poke: ['Hey! My hair!', 'Hihi, stop~'], angry: ['Hmph.', 'Not cute.'], pose: ['Is this my good side?', 'Take it now!'], groove: ['Dance with me~ ♪'] },
    vivi: { hello: ['Ara~ hello, darling.', 'The star has arrived ♥'], love: ['Fufu~ ♥', 'You are sweet ♥'], special: ['Lights. Camera. Me.', 'Clear the runway!', 'Spotlight, please~'], poke: ['Not the hair!', 'Ara ara, careful~'], angry: ['Hmph. I don’t work like this.', 'Call my agent.'], hairflip: ['*hair flip*', 'Effortless.'], kiss: ['Mwah~ ♥', 'For you, darling.'], pose: ['Like this?', 'Cover shot.'], wink: ['*wink* ♥'] },
    bruno: { hello: ['Woof! Smile!', 'Say cheese!'], love: ['*happy wag*', 'Frame-worthy ♥'], special: ['Hold it… perfect!', 'Click click click!', 'That one is going on the wall!'], poke: ['Hey, you’ll blur the shot!', 'Woof?!'], angry: ['Ruined. The lighting is RUINED.', 'Grr… no photos for you.'] },
    hana: { hello: ['Hana is here! ☆', 'Nyan~ hello!'], love: ['Nya~ ♥', 'Love love beam! ♥'], special: ['Magical… transformation!', 'Kira kira, nyan nyan!', 'Idol mode: ON ☆'], poke: ['Nyaa!', 'Not the ears!'], angry: ['Nyaaa! Angry beam!', 'Hmph! No autographs!'], kiss: ['Muah~ ☆', 'Fan service!'], peace: ['✌ Peace & nya!'], sing: ['♪ Nyan nyan love ♪', '☆ Sparkle sparkle ☆'] },
    mochi: { love: ['purr~', 'Purrrr ♥', 'mrrp ♥'], hello: ['meow!', 'mrrp?'] },
    kage: { love: ['…♥', '*quiet purr*'], hello: ['…', '*bows*', 'Shh. Hello.'], angry: ['You will not see me coming.', 'Hmph. *vanishes*'], poke: ['!', 'Too slow.'] },
    momo: { love: ['pyon ♥', 'Hehe~ ♥'], hello: ['Pyon pyon!', 'H-hi…'], poke: ['Kyaa!', 'Eep!'] },
    yuki: { love: ['kon ♥', 'Fufu~'], hello: ['Kon kon!', 'Fufu, hello~'], dance: ['Kon kon ♪'] },
    kenta: { love: ['*wag wag*', 'Wan! ♥'], hello: ['Wan wan!', 'Woof!'], angry: ['Grrr… wan!', 'Bork!'] },
    ember: { love: ['rawr ♥'], angry: ['RAWR!', 'Grr… *puff*'], hello: ['Rawr! (that means hi)', 'Rawr!', '*puff* hi!'] },
    luna: {
      hello: ['Hoo-hoo!', 'Blessed evening.', 'Hoo goes there?'], idle: ['The stars are whispering…', 'I foresee… a bug in your code.', 'Hoo.', 'Mercury is in retrograde. Obviously.'],
      angry: ['I will turn you into a toad!', 'Hex incoming!', 'Hoo do you think you are?'], love: ['Hoo ♥', 'You may stay.'], sleep: ['Daylight… too bright…'], wake: ['It is not night yet!'],
      special: ['Abracadabra!', 'Hocus pocus!', '✨ Behold! ✨'], poke: ['Hoo!', 'Careful, mortal.'],
    },
    pixel: {
      hello: ['sudo hi', 'Hello, world!', 'Ping!'], idle: ['It works on my machine.', 'Have you tried turning it off and on?', 'One more commit…', 'git push --force 😈', '404: nap not found'],
      love: ['+1 ♥', 'LGTM ♥'], angry: ['Segfault!', 'Rage quit!', 'Error 418: I’m a teapot!'], bored: ['Compiling…', 'Waiting for CI…'], hungry: ['Need sunflower_seeds.exe'],
      sleep: ['Entering sleep mode…'], special: ['Overclocking!', 'TURBO MODE!'], poke: ['Ping! Pong!', 'Interrupt received!'],
    },
    boba: {
      hello: ['Hiii~! ☆', 'Boba desu~!', 'Hello, fans!'], idle: ['♪ La la lalala ♪', 'Practice makes idol!', 'Smile! ☆', 'Did someone say autograph?'],
      love: ['Thank you, fan-san! ♥', 'Kyaa~ ♥'], angry: ['No autographs!', 'Hmph, diva mode!'], dance: ['Center position! ☆', '♪♫ Idol power ♫♪'],
      special: ['Encore!', 'Concert time! ☆'], sing: ['♪ Boba boba love ♪', '☆ Kira kira ☆'], poke: ['Kyaa!', 'Fan service!'],
    },
    taro: {
      hello: ['Pon pon!', 'Heh, hello… or am I?', 'Tanuki at your service!'], idle: ['Is that a leaf? *eyes sparkle*', 'Nothing suspicious here.', 'I definitely did not take your cursor.'],
      angry: ['Pon! You’ll regret that!', 'I curse your wifi!'], love: ['Pon pon ♥', 'Heh heh ♥'], special: ['Leaf, do your thing!', 'Henshin!', 'Now you see me…'],
      poke: ['Pon!', 'Hey, that’s my belly drum!'],
    },
    mira: {
      hello: ['Hello, darling~', 'Yes, I’m real. Gasp.', 'Bonjour ✨'], idle: ['Am I not magnificent?', '*poses*', 'Sparkle level: maximum.', 'Is my mane okay?'],
      angry: ['Ew. Don’t touch the mane!', 'How vulgar!'], love: ['Mwah ♥', 'You have taste ♥'], special: ['Ta-daaa ✨', 'Rainbow time!'], thrown: ['Not the mane!!'],
      poke: ['Excuse me?!', 'The mane, darling!'], pose: ['Fabulous.', 'Paint me like this.'],
    },
    sora: {
      hello: ['Greetings, peasant.', 'Bow before the emperor!', 'Ah. You again.'], idle: ['This panel is my kingdom.', 'Fetch me a fish.', '*adjusts crown*', 'Waddle. Dramatically.'],
      angry: ['Off with your cursor!', 'How DARE you.', 'Treason!'], love: ['…acceptable. ♥', 'You may continue.'], bored: ['The kingdom is dull today.'],
      thrown: ['UNHAND ME!', 'This is beneath me!'], special: ['Behold!', 'Wheeeee— ahem.'], poke: ['Do you know who I am?', 'The audacity!'],
    },
    nyx: {
      hello: ['…hi.', 'Greetings, mortal.', 'Ugh, sunlight.'], idle: ['Everything is so… bright.', 'I only like you a little.', 'Dark mode is the only mode.'],
      angry: ['I will haunt your RAM.', 'Hiss!'], love: ['…fine. ♥', 'Don’t tell anyone. ♥'], sleep: ['Daytime. Goodnight.'], wake: ['It’s DAY. Why.'],
      special: ['Nyoom.', 'Wheee— I mean, flying.'], dance: ['*goth dance*', 'This is ironic.'], poke: ['Rude.', '*hiss*'],
    },
    chomp: {
      hello: ['Nom? I mean, hi!', 'Chomp chomp!', 'Hiya, snack— friend!'], idle: ['Is that a cursor or a fish?', 'I’m not hungry. (lie)', 'Fin-tastic panel.'],
      angry: ['I bite!', 'CHOMP!', 'Jaws mode activated.'], love: ['Chomp ♥', 'Friend, not food. ♥'], hungry: ['FEED ME.', 'Snack. Now.', '*stomach growls like a motor*'],
      treat: ['NOM NOM NOM', 'More!!'], special: ['CHOMP TIME!', 'Big bite!'], poke: ['Careful, I nibble.', 'Chomp?'],
    },
    bao: {
      hello: ['Hi! Got snacks?', 'Bao bao!', '*munch* oh, hi!'], idle: ['Bamboo is life.', 'Is it lunch yet?', 'I could eat.', 'Roll? Roll.'],
      angry: ['Panda punch!', 'Don’t touch my bamboo!'], love: ['Bao ♥', 'Squish ♥'], hungry: ['Bamboo… please…', 'Feed the panda!', 'Snack o’clock!'],
      treat: ['BEST. DAY.', 'Nom nom nom ♥'], special: ['Rolling!', 'Panda roll!', 'Wheeeee!'], poke: ['Squish!', 'Hehe, soft.'],
    },
    kero: {
      hello: ['Ribbit, fam.', 'Yo yo yo.', 'Kero kero~'], idle: ['*nods to the beat*', 'This beat is froggin’ fire.', 'Chill vibes only.', 'Drop incoming…'],
      angry: ['Not cool, man.', 'You scratched my record!'], love: ['Ribbit ♥', 'Respect ♥'], dance: ['DROP THE BASS!', '♪ untz untz ♪'],
      special: ['Snack acquired.', '*thwip*', 'Fly-by snack!'], sleep: ['Chillin’… zzz'], poke: ['Whoa, easy.', 'Ribbit?'],
    },
  };

  P.svgFor = function svgFor(id, accessory, outfit) {
    const key = id in P.CHARACTERS ? id : 'mochi';
    const ch = P.CHARACTERS[key];
    const acc = P.ACCESSORIES[accessory] || P.ACCESSORIES.none;
    return `<svg class="pet pet-${key}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
      <ellipse class="pet-shadow" cx="60" cy="114.5" rx="27" ry="3.6" />
      <g class="pet-all">${ch.svg(outfit)}<g class="pet-acc">${acc.svg(ch.anchor)}</g></g></svg>`;
  };

  P.paletteFor = function paletteFor(id, cfg) {
    const ch = P.CHARACTERS[id] || P.CHARACTERS.mochi;
    const base = ch.palettes.find((p) => p.id === (cfg && cfg.palette)) || ch.palettes[0];
    const custom = (cfg && cfg.colors) || {};
    return { c1: custom.c1 || base.c1, c2: custom.c2 || base.c2, c3: custom.c3 || base.c3 };
  };
  // ------------------------------------------------------------- imported pets
  // A pet file (.edgepet, JSON) describes one character: a drawing made of the
  // named parts the engine animates, colours, a gait, signature moves and one
  // built-in special. The drawing is cleaned before use (shapes only: no
  // scripts, links, images or outside references), and may use these helpers:
  //   {{eyes:lx,rx,y,rx,ry}}  {{brows:lx,rx,y}}  {{cheeks:lx,rx,y,r}}  {{mouth:x,y}}
  // See Documentation › Pets › Make your own pet.
  const SAFE_TAGS = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath']);
  const SAFE_ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'fill', 'stroke',
    'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'transform',
    'class', 'id', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'fx', 'fy', 'clip-path', 'style']);
  const BAD_VALUE = /url\(\s*(?!['"]?#)|javascript:|expression\s*\(|@import|\\|<|behavior\s*:/i;
  const num = (v) => { const n = Number(v); if (!Number.isFinite(n) || Math.abs(n) > 400) throw new Error(`"${v}" is not a number the pet can use`); return n; };

  function cleanSvg(src) {
    if (typeof DOMParser === 'undefined') throw new Error('cannot read drawings here');
    if (typeof src !== 'string' || src.length > 60000) throw new Error('the drawing is missing or larger than 60 KB');
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${src}</svg>`, 'image/svg+xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('the drawing is not valid SVG');
    const walk = (node) => {
      for (const c of [...node.children]) {
        if (!SAFE_TAGS.has(c.localName.toLowerCase())) { c.remove(); continue; }
        for (const at of [...c.attributes]) {
          const n = at.name.toLowerCase();
          if (!SAFE_ATTRS.has(n) || BAD_VALUE.test(at.value)) c.removeAttribute(at.name);
        }
        walk(c);
      }
    };
    walk(doc.documentElement);
    const ser = new XMLSerializer();
    return [...doc.documentElement.childNodes].map((n) => (n.nodeType === 1 ? ser.serializeToString(n) : n.nodeType === 3 ? n.textContent.replace(/[<>&]/g, '') : '')).join('');
  }
  function expand(svg) {
    return svg.replace(/\{\{\s*(eyes|brows|cheeks|mouth)\s*:\s*([-\d.,\s]+)\}\}/g, (_m, kind, args) => {
      const a = args.split(',').map(num);
      if (kind === 'eyes' && a.length >= 5) return eyes(a[0], a[1], a[2], a[3], a[4], 'var(--c1)');
      if (kind === 'brows' && a.length >= 3) return brows(a[0], a[1], a[2]);
      if (kind === 'cheeks' && a.length >= 3) return cheeks(a[0], a[1], a[2], a[3] || 4);
      if (kind === 'mouth' && a.length >= 2) return `<g class="pet-mouth" transform="translate(${a[0]} ${a[1]})">${MOUTHS}</g>`;
      return '';
    });
  }
  const HEX = /^#[0-9a-f]{6}$/i;
  const text = (v, max, what) => { const t = String(v == null ? '' : v).trim(); if (!t || t.length > max) throw new Error(`${what} is missing or longer than ${max} characters`); return t; };

  // Check a pet file; returns a ready character (with id) or throws.
  P.validate = function validate(def) {
    if (!def || typeof def !== 'object') throw new Error('not a pet file');
    if (def.format && def.format !== 'xenon-edge-pet') throw new Error('not a Xenon-Edge pet file');
    const id = String(def.id || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,23}$/.test(id)) throw new Error('the id must be 2-24 letters, digits or dashes, starting with a letter');
    if (P.BUILTIN.has(id)) throw new Error(`"${id}" is one of the built-in pets; choose another id`);
    // Made in the Pet builder: a person drawn from parts (pet-people.js).
    if (def.built) { if (!P.validateBuilt) throw new Error('this pet was made in the builder; the builder is not loaded'); return P.validateBuilt(def, id); }
    const palettes = (Array.isArray(def.palettes) ? def.palettes : []).slice(0, 8).map((p, i) => {
      if (!p || ![p.c1, p.c2, p.c3].every((c) => HEX.test(String(c)))) throw new Error(`colour set ${i + 1} needs c1, c2 and c3 as #rrggbb`);
      return { id: String(p.id || `p${i}`).slice(0, 24), label: String(p.label || `Colours ${i + 1}`).slice(0, 24), c1: p.c1, c2: p.c2, c3: p.c3 };
    });
    if (!palettes.length) throw new Error('at least one colour set is needed');
    const an = def.anchor || {};
    const anchor = {
      head: [num((an.head || [60, 26])[0]), num((an.head || [60, 26])[1])],
      eyes: [num((an.eyes || [60, 50, 9])[0]), num((an.eyes || [60, 50, 9])[1]), num((an.eyes || [60, 50, 9])[2])],
      neck: [num((an.neck || [60, 74, 14])[0]), num((an.neck || [60, 74, 14])[1]), num((an.neck || [60, 74, 14])[2])],
      headR: num(an.headR || 21),
    };
    const drawing = expand(cleanSvg(def.svg));
    if (!/pet-head/.test(drawing) || !/pet-body/.test(drawing)) throw new Error('the drawing needs at least a pet-head and a pet-body group');
    const traits = {};
    for (const k of ['playful', 'lazy', 'grumpy', 'chatty', 'speed']) if (def.traits && def.traits[k] != null) traits[k] = Math.max(0, Math.min(k === 'speed' ? 250 : 100, Math.round(num(def.traits[k]))));
    const lines = {};
    if (def.lines && typeof def.lines === 'object') {
      for (const [k, v] of Object.entries(def.lines).slice(0, 40)) {
        if (!/^[a-z]{2,16}$/.test(k) || !Array.isArray(v)) continue;
        lines[k] = v.slice(0, 8).map((x) => String(x).slice(0, 80)).filter(Boolean);
      }
    }
    const ch = {
      id, name: text(def.name, 24, 'name'), kind: text(def.kind || 'Pet', 32, 'kind'),
      gender: def.gender === 'm' ? 'm' : 'f', voice: String(def.voice || '').slice(0, 16),
      accessory: P.ACCESSORIES[def.accessory] ? def.accessory : 'none',
      special: P.SPECIALS.includes(def.special) ? def.special : 'pounce',
      gait: P.GAITS.includes(def.gait) ? def.gait : 'trot',
      moves: (Array.isArray(def.moves) ? def.moves : []).filter((m) => P.MOVES.includes(m)).slice(0, 6),
      blurb: String(def.blurb || '').slice(0, 240), traits, palettes, anchor, custom: true,
      nocturnal: !!def.nocturnal, glutton: !!def.glutton, hyper: !!def.hyper, vain: !!def.vain,
      svg: () => drawing,
    };
    return { ch, lines };
  };

  // Load the imported pets (from the pet settings); replaces earlier imports.
  // Returns the problems, one per pet that could not be loaded.
  let loaded = [];
  P.registerAll = function registerAll(list) {
    for (const id of loaded) { delete P.CHARACTERS[id]; delete P.CHAR_LINES[id]; }
    P.ORDER = P.ORDER.filter((id) => P.BUILTIN.has(id));
    loaded = [];
    const problems = [];
    for (const def of Array.isArray(list) ? list.slice(0, 24) : []) {
      try {
        const { ch, lines } = P.validate(def);
        if (P.CHARACTERS[ch.id]) continue;
        P.CHARACTERS[ch.id] = ch;
        if (Object.keys(lines).length) P.CHAR_LINES[ch.id] = lines;
        P.ORDER.push(ch.id);
        loaded.push(ch.id);
      } catch (e) { problems.push(`${(def && def.name) || (def && def.id) || 'a pet'}: ${e.message}`); }
    }
    return problems;
  };
})(typeof window !== 'undefined' ? window : globalThis);
