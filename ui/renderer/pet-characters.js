// EdgeLine Pet: the six characters (three female, three male), drawn as SVG with named parts that
// pet.css animates (legs, arms, tail, ears, eyes, lids, mouths, brows).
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

  P.CHARACTERS = {
    mochi: {
      name: 'Mochi', kind: 'Cat', gender: 'f', voice: 'meow', accessory: 'bow', special: 'pounce', blurb: 'A round tabby who loves naps, head pats and chasing balls.',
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
  };

  P.ORDER = ['mochi', 'momo', 'yuki', 'kenta', 'kage', 'ember'];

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
  };
  P.CHAR_LINES = {
    mochi: { love: ['purr~', 'Purrrr ♥', 'mrrp ♥'], hello: ['meow!', 'mrrp?'] },
    kage: { love: ['…♥', '*quiet purr*'], hello: ['…', '*bows*', 'Shh. Hello.'], angry: ['You will not see me coming.', 'Hmph. *vanishes*'], poke: ['!', 'Too slow.'] },
    momo: { love: ['pyon ♥', 'Hehe~ ♥'], hello: ['Pyon pyon!', 'H-hi…'], poke: ['Kyaa!', 'Eep!'] },
    yuki: { love: ['kon ♥', 'Fufu~'], hello: ['Kon kon!', 'Fufu, hello~'], dance: ['Kon kon ♪'] },
    kenta: { love: ['*wag wag*', 'Wan! ♥'], hello: ['Wan wan!', 'Woof!'], angry: ['Grrr… wan!', 'Bork!'] },
    ember: { love: ['rawr ♥'], angry: ['RAWR!', 'Grr… *puff*'] },
  };

  P.svgFor = function svgFor(id, accessory) {
    const key = id in P.CHARACTERS ? id : 'mochi';
    const ch = P.CHARACTERS[key];
    const acc = P.ACCESSORIES[accessory] || P.ACCESSORIES.none;
    return `<svg class="pet pet-${key}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
      <ellipse class="pet-shadow" cx="60" cy="114.5" rx="27" ry="3.6" />
      <g class="pet-all">${ch.svg()}<g class="pet-acc">${acc.svg(ch.anchor)}</g></g></svg>`;
  };

  P.paletteFor = function paletteFor(id, cfg) {
    const ch = P.CHARACTERS[id] || P.CHARACTERS.mochi;
    const base = ch.palettes.find((p) => p.id === (cfg && cfg.palette)) || ch.palettes[0];
    const custom = (cfg && cfg.colors) || {};
    return { c1: custom.c1 || base.c1, c2: custom.c2 || base.c2, c3: custom.c3 || base.c3 };
  };
})(typeof window !== 'undefined' ? window : globalThis);
