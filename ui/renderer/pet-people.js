// Xenon-Edge Pet: the people. Ten more human characters drawn on the same
// figures as Bog and Mia (a woman's and a man's), each with their own face,
// hair, colours, default outfit, walk, ten signature moves and a special.
// They share the wardrobes, so every one of them can change clothes.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const P = root.EdgePet;
  if (!P || !P.PARTS) return;
  const { eyes, brows, cheeks } = P.PARTS;

  // ------------------------------------------------------------ her hair
  const BACK = {
    long: `<path d="M45 52 C 38 66, 38 84, 44 98 C 50 94, 70 94, 76 98 C 82 84, 82 66, 75 52 Z" class="c1" />
      <path d="M40.6 78 C 40 86, 41.6 93, 44 98 C 50 94, 70 94, 76 98 C 78.4 93, 80 86, 79.4 78 C 72 82, 48 82, 40.6 78 Z" class="c3" />`,
    wavy: `<path d="M45 50 C 36 60, 42 68, 37 78 C 33 88, 43 92, 40 101 C 50 96, 70 96, 80 101 C 77 92, 87 88, 83 78 C 78 68, 84 60, 75 50 Z" class="c1" />
      <path d="M37 80 C 34 88, 43 92, 40 101 C 50 96, 70 96, 80 101 C 77 92, 86 88, 83 80 C 72 85, 48 85, 37 80 Z" class="c3" />
      <path d="M41 70 C 44 76, 40 82, 44 88 M79 70 C 76 76, 80 82, 76 88" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="1.4" fill="none" />`,
    pony: `<path d="M70 32 C 84 33, 88 48, 84 64 C 82 74, 77 84, 72 92 C 73 80, 75 66, 72 52 C 71 44, 70 38, 68 35 Z" class="c1" />
      <path d="M84 62 C 82 74, 77 84, 72 92 C 73 84, 75 74, 76 66 Z" class="c3" /><circle cx="71" cy="33.6" r="2.6" fill="#FF5C8A" />`,
    bob: `<path d="M42 48 C 37 58, 38 68, 41 73 Q60 78 79 73 C 82 68, 83 58, 78 48 Z" class="c1" /><path d="M41 70 Q60 75 79 70 L79 73 Q60 78 41 73 Z" class="c3" />`,
    straight: `<path d="M44 50 C 40 66, 40 86, 42 102 L78 102 C 80 86, 80 66, 76 50 Z" class="c1" /><path d="M48 60 V100 M72 60 V100" stroke="#FFFFFF" stroke-opacity=".12" stroke-width="1.4" />`,
    curly: `<g class="c1">${[[42, 54], [38, 64], [39, 75], [42, 85], [46, 93], [78, 54], [82, 64], [81, 75], [78, 85], [74, 93], [52, 95], [60, 97], [68, 95]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" />`).join('')}</g>
      <g class="c3">${[[40, 86], [46, 95], [80, 86], [74, 95], [60, 99]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" />`).join('')}</g>`,
  };
  const LOCKS = {
    long: ['<path d="M43 46 C 40 56, 40 66, 43 74 L47 60 Z" class="c1" /><path d="M41 64 C 40.6 68, 41.4 71.6, 43 74 L45 66 Z" class="c3" />',
      '<path d="M77 46 C 80 56, 80 66, 77 74 L73 60 Z" class="c1" /><path d="M79 64 C 79.4 68, 78.6 71.6, 77 74 L75 66 Z" class="c3" />'],
    wavy: ['<path d="M43 46 C 38 54, 43 60, 39 67 C 37 72, 42 76, 43 78 L47 60 Z" class="c1" />', '<path d="M77 46 C 82 54, 77 60, 81 67 C 83 72, 78 76, 77 78 L73 60 Z" class="c1" />'],
    pony: ['<path d="M43.4 46 C 42 52, 42 58, 43.6 62 L46 52 Z" class="c1" />', '<path d="M76.6 46 C 78 52, 78 58, 76.4 62 L74 52 Z" class="c1" />'],
    bob: ['<path d="M43 46 C 40 56, 40 64, 42.6 70 L47 58 Z" class="c1" />', '<path d="M77 46 C 80 56, 80 64, 77.4 70 L73 58 Z" class="c1" />'],
    straight: ['<path d="M43 46 C 41 58, 41 70, 42 80 L46 60 Z" class="c1" />', '<path d="M77 46 C 79 58, 79 70, 78 80 L74 60 Z" class="c1" />'],
    curly: ['<g class="c1"><circle cx="42" cy="50" r="4.4" /><circle cx="41" cy="60" r="4.2" /><circle cx="42" cy="69" r="3.8" /></g>', '<g class="c1"><circle cx="78" cy="50" r="4.4" /><circle cx="79" cy="60" r="4.2" /><circle cx="78" cy="69" r="3.8" /></g>'],
  };
  const FRINGE = {
    centre: `<path d="M42 56 C 39 36, 49 26, 60 26 C 71 26, 81 36, 78 56 C 77 46, 72 38, 61 35 L60 33 L59 35 C 48 38, 43 46, 42 56 Z" class="c1" /><path d="M59.4 27 L60 34" stroke="#000" stroke-opacity=".18" stroke-width=".8" />`,
    side: `<path d="M42 56 C 39 36, 49 26, 62 26 C 72 27, 81 36, 78 56 C 76 44, 70 37, 54 37.4 C 48 40, 44 47, 42 56 Z" class="c1" /><path d="M54 37.4 C 62 35, 70 37, 76 44" stroke="#000" stroke-opacity=".15" stroke-width=".8" fill="none" />`,
    bangs: `<path d="M42 58 C 39 36, 49 26, 60 26 C 71 26, 81 36, 78 58 C 77 50, 76 46, 74 44.6 L46 44.6 C 44 46, 43 50, 42 58 Z" class="c1" /><path d="M50 44.6 l1.4 -3 M56 44.6 l.8 -3.4 M64 44.6 l-.8 -3.4 M70 44.6 l-1.4 -3" stroke="#000" stroke-opacity=".16" stroke-width=".8" />`,
    sleek: `<path d="M42 54 C 40 36, 49 27, 60 27 C 71 27, 80 36, 78 54 C 77 44, 72 36, 60 35 C 48 36, 43 44, 42 54 Z" class="c1" /><path d="M50 30 Q60 26 70 30" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="1.4" fill="none" />`,
    curly: `<g class="c1"><path d="M42 54 C 39 36, 49 27, 60 27 C 71 27, 81 36, 78 54 C 76 44, 70 38, 60 37 C 50 38, 44 44, 42 54 Z" /><circle cx="46" cy="36" r="5" /><circle cx="53" cy="30.6" r="5.2" /><circle cx="61" cy="29" r="5.4" /><circle cx="69" cy="31" r="5.2" /><circle cx="75" cy="37" r="5" /></g>`,
  };
  const SHINE = '<path d="M50 30 C 54 27.6, 58 27.4, 59 28 M70 30.4 C 66 27.6, 62 27.4, 61 28" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="1.2" fill="none" stroke-linecap="round" />';
  const EARRING = {
    hoop: '<circle cx="43.6" cy="59.6" r="1.3" fill="none" stroke="#E8C56A" stroke-width=".7" /><circle cx="76.4" cy="59.6" r="1.3" fill="none" stroke="#E8C56A" stroke-width=".7" />',
    big: '<circle cx="43.4" cy="61" r="2.6" fill="none" stroke="#E8C56A" stroke-width=".9" /><circle cx="76.6" cy="61" r="2.6" fill="none" stroke="#E8C56A" stroke-width=".9" />',
    pearl: '<circle cx="43.8" cy="59.4" r="1.2" fill="#FFF6EA" /><circle cx="76.2" cy="59.4" r="1.2" fill="#FFF6EA" />',
    drop: '<path d="M43.8 58.6 v2.6" stroke="#C9CDD6" stroke-width=".6" /><circle cx="43.8" cy="62" r="1.1" fill="#7FD4FF" /><path d="M76.2 58.6 v2.6" stroke="#C9CDD6" stroke-width=".6" /><circle cx="76.2" cy="62" r="1.1" fill="#7FD4FF" />',
    none: '',
  };

  function her(o) {
    return (outfit) => {
      const w = P.dressUp(outfit || o.outfit);
      const [lockL, lockR] = LOCKS[o.locks || o.hair];
      return `
        <g class="pet-tail">${BACK[o.hair]}${w.back}</g>
        <g class="pet-legL">${w.legL}</g>
        <g class="pet-legR">${w.legR}</g>
        <g class="pet-body">${w.body}${o.necklace !== false ? '<path d="M55.6 73.8 Q60 77.6 64.4 73.8" stroke="#E8C56A" stroke-width=".8" fill="none" /><circle cx="60" cy="77.2" r=".9" fill="#E8C56A" />' : ''}</g>
        <g class="pet-armL"><path d="M49 76 C 45 80, 45 86, 46 93" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" />${w.sleeveL}${w.bracelets ? '<path d="M44.2 91.6 h3.8" stroke="#E8C56A" stroke-width=".9" />' : ''}<circle cx="46" cy="94.5" r="2.2" class="c2" /></g>
        <g class="pet-armR"><path d="M71 76 C 75 80, 75 86, 74 93" stroke="var(--c2)" stroke-width="4" fill="none" stroke-linecap="round" />${w.sleeveR}${o.watch ? '<rect x="71.6" y="89.4" width="4.8" height="2.4" rx="1" fill="#E8C56A" />' : ''}<circle cx="74" cy="94.5" r="2.2" class="c2" /></g>
        <g class="pet-head">
          <g class="pet-earL">${lockL}</g>
          <g class="pet-earR">${lockR}</g>
          <path d="M43 50 C 43 62, 50 70, 60 70 C 70 70, 77 62, 77 50 C 77 38, 70 31, 60 31 C 50 31, 43 38, 43 50 Z" class="c2" />
          <g class="pet-hairtop">${FRINGE[o.fringe || 'centre']}${o.fringe === 'curly' ? '' : SHINE}</g>
          <g class="pet-face">${eyes(52.5, 67.5, 53, 4.2, o.eyeH || 5.6, 'var(--c2)')}
          ${P.PARTS.liner(52.5, 67.5, 53, 4.2, o.eyeH || 5.6, o.liner ? Math.min(1.3, o.liner / 1.4) : 1)}
          ${brows(52.5, 67.5, o.fringe === 'bangs' ? 42.4 : 43.6)}
          ${cheeks(47, 73, 60, 3.2)}
          ${o.freckles ? '<g fill="#B9785A" opacity=".55"><circle cx="49" cy="58" r=".5" /><circle cx="51" cy="59.4" r=".5" /><circle cx="47.6" cy="59.6" r=".45" /><circle cx="71" cy="58" r=".5" /><circle cx="69" cy="59.4" r=".5" /><circle cx="72.4" cy="59.6" r=".45" /></g>' : ''}
          ${o.mole ? '<circle cx="66.4" cy="63.6" r=".55" fill="#4A2E22" />' : ''}
          <path class="pet-nose" d="M60 55 Q58.8 58.6 60.4 59" stroke="#D1A08A" stroke-width=".9" fill="none" stroke-linecap="round" />
          <g class="pet-mouth" transform="translate(60 64)">${P.PARTS.MOUTHS}</g>
          ${o.lips ? `<path d="M57.4 64.4 Q60 66 62.6 64.4" stroke="${o.lips}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".75" />` : ''}</g>
          ${EARRING[o.earrings || 'hoop']}
          ${w.head}
        </g>`;
    };
  }

  // ------------------------------------------------------------- his hair
  const TOP = {
    swept: `<path d="M41.5 50 C 40 36, 48 25, 61 24 C 66 18, 75 21, 77 27 C 81 32, 80 42, 78.5 50 C 77 44, 76 40, 73 37 C 66 38, 58 36, 53 33 C 50 37, 46 40, 43.5 44 Z" class="c1" />`,
    messy: `<path d="M41.5 50 C 40 36, 46 27, 51 26 L52 19.6 L57 25 L61 17.6 L64.6 24.6 L70 19.4 L71 27 C 78 30, 80 42, 78.5 50 C 77 43, 73 38, 66 37.6 L62 34 L58 37.4 C 51 37, 45 42, 41.5 50 Z" class="c1" />`,
    curly: `<g class="c1"><path d="M41.5 50 C 40 38, 47 30, 60 30 C 73 30, 80 38, 78.5 50 C 76 44, 70 39, 60 39 C 50 39, 44 44, 41.5 50 Z" />${[[44, 38], [49, 32], [56, 28.6], [64, 28.6], [71, 32], [76, 38], [52, 36], [60, 34], [68, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" />`).join('')}</g>`,
    bun: `<path d="M41.5 50 C 40 36, 48 28, 60 28 C 72 28, 80 36, 78.5 50 C 77 42, 71 36, 60 35.6 C 49 36, 43 42, 41.5 50 Z" class="c1" /><circle cx="60" cy="23" r="5.6" class="c1" /><path d="M54.6 24.6 Q60 27.4 65.4 24.6" stroke="#000" stroke-opacity=".2" stroke-width=".9" fill="none" /><path d="M50 32 C 54 30, 66 30, 70 32" stroke="#FFFFFF" stroke-opacity=".15" stroke-width="1.2" fill="none" />`,
    buzz: `<path d="M42 49 C 41 35, 50 29, 60 29 C 70 29, 79 35, 78 49 C 75 41, 69 37, 60 37 C 51 37, 45 41, 42 49 Z" class="c1" opacity=".9" />`,
  };
  const BEARD = {
    stubble: '<path d="M51 62 C 54 67.5, 66 67.5, 69 62 C 66 69.5, 54 69.5, 51 62 Z" fill="#3B2E27" opacity=".16" />',
    full: '<path d="M44 55 C 44 66, 50 72.6, 60 72.6 C 70 72.6, 76 66, 76 55 C 74 60, 71 63, 68 64.4 C 66 68.4, 54 68.4, 52 64.4 C 49 63, 46 60, 44 55 Z" class="c1" /><path d="M55 61.6 Q60 59.6 65 61.6 Q60 62.8 55 61.6 Z" class="c1" />',
    goatee: '<path d="M56.4 67 Q60 71 63.6 67 Q60 69 56.4 67 Z" class="c1" /><path d="M55.6 61.6 Q60 60 64.4 61.6" stroke="var(--c1)" stroke-width="1.2" fill="none" stroke-linecap="round" />',
    none: '',
  };

  function him(o) {
    return (outfit) => {
      const w = P.dressBog && P.dressBog(outfit || o.outfit);
      const pants = w ? w.pants : '#D9CFBE', sleeve = w ? w.sleeve : 'var(--c3)';
      return `
        <g class="pet-tail"><circle cx="60" cy="100" r=".01" fill="none" />${w ? w.back : ''}</g>
        <g class="pet-legL"><rect x="49" y="96" width="9" height="13" rx="3" fill="${pants}" /><path d="M53.5 97 v11" stroke="#000" stroke-opacity=".15" stroke-width=".8" /><path d="M47.5 112 Q48 107.5 53.5 107.5 Q58.5 107.5 58.5 112 Z" fill="${o.shoes || '#3A3330'}" /></g>
        <g class="pet-legR"><rect x="62" y="96" width="9" height="13" rx="3" fill="${pants}" /><path d="M66.5 97 v11" stroke="#000" stroke-opacity=".15" stroke-width=".8" /><path d="M61.5 112 Q61.5 107.5 66.5 107.5 Q72 107.5 72.5 112 Z" fill="${o.shoes || '#3A3330'}" /></g>
        <g class="pet-body">${w ? w.body : `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" class="c3" /><path d="M55 73.4 Q60 76.6 65 73.4" stroke="#000" stroke-opacity=".25" stroke-width=".8" fill="none" /><path d="M60 77 V96" stroke="#000" stroke-opacity=".25" stroke-width=".9" />`}</g>
        <g class="pet-armL"><path d="M48 77 C 44 80, 43 84, 43.5 87" stroke="${sleeve}" stroke-width="6" fill="none" stroke-linecap="round" /><path d="M43.5 87 L44 95" stroke="var(--c2)" stroke-width="4" stroke-linecap="round" />${o.watch !== false ? '<rect x="41.4" y="90" width="5.2" height="2.6" rx="1" fill="#111" />' : ''}<circle cx="44" cy="96.5" r="2.3" class="c2" /></g>
        <g class="pet-armR"><path d="M72 77 C 76 80, 77 84, 76.5 87" stroke="${sleeve}" stroke-width="6" fill="none" stroke-linecap="round" /><path d="M76.5 87 L76 95" stroke="var(--c2)" stroke-width="4" stroke-linecap="round" /><circle cx="76" cy="96.5" r="2.3" class="c2" /></g>
        <g class="pet-laptop"><path d="M44 97 L76 97 L80 102 L40 102 Z" fill="#9AA3B2" /><rect x="47" y="82" width="26" height="15.5" rx="1.6" fill="#2B2F3A" /><rect x="49" y="84" width="22" height="11.5" rx=".8" fill="#0E1A12" /><g class="pet-code" stroke-width="1.1" stroke-linecap="round"><path d="M51 86.5 h8" stroke="#3DDC84" /><path d="M53 88.8 h11" stroke="#8AB4F8" /><path d="M53 91.1 h6" stroke="#F0B232" /><path d="M51 93.4 h9" stroke="#3DDC84" /></g></g>
        <g class="pet-cam"><rect x="51" y="83" width="18" height="12" rx="2.4" fill="#22252D" /><rect x="54.5" y="80.8" width="6" height="3.2" rx="1" fill="#22252D" /><circle cx="60" cy="89" r="4.2" fill="#55607A" /><circle cx="60" cy="89" r="2.4" fill="#0E1624" /></g>
        <g class="pet-head">
          <g class="pet-earL"><ellipse cx="40.6" cy="52" rx="3" ry="4.4" class="c2" /></g>
          <g class="pet-earR"><ellipse cx="79.4" cy="52" rx="3" ry="4.4" class="c2" />${o.earring ? '<circle cx="80" cy="56" r=".9" fill="#C9CDD6" />' : ''}</g>
          <path d="M42 50 C 42 62, 49 70, 60 70 C 71 70, 78 62, 78 50 C 78 38, 70 31, 60 31 C 50 31, 42 38, 42 50 Z" class="c2" />
          <g class="pet-hairtop">${TOP[o.hair]}</g>
          <g class="pet-face">${eyes(52.5, 67.5, 52, 3.7, 4.8, 'var(--c2)')}
          ${brows(52.5, 67.5, 45)}
          <path d="M48 44.6 L56 45.4 M72 44.6 L64 45.4" stroke="var(--c1)" stroke-width="1.8" stroke-linecap="round" />
          ${cheeks(47, 73, 59, 3)}
          <path class="pet-nose" d="M60 54 Q58.6 58 60.4 58.6" stroke="#C99A82" stroke-width="1" fill="none" stroke-linecap="round" />
          ${BEARD[o.beard || 'none']}
          <g class="pet-mouth" transform="translate(60 63)">${P.PARTS.MOUTHS}</g>
          ${o.glasses ? `<g fill="none" stroke="${o.glasses}" stroke-width="1.2"><rect x="46.4" y="47.4" width="12" height="9.6" rx="3.4" /><rect x="61.6" y="47.4" width="12" height="9.6" rx="3.4" /><path d="M58.4 51 h3.2 M46.4 50 l-4 -1.4 M73.6 50 l4 -1.4" /></g>` : ''}</g>
          ${w ? w.head : ''}
        </g>`;
    };
  }

  // ---------------------------------------------------------- the people
  const pal = (id, label, c1, c2, c3) => ({ id, label, c1, c2, c3 });
  const PEOPLE = {
    ava: { name: 'Ava', kind: 'Fitness coach', gender: 'f', gait: 'bounce', special: 'yogaflow', iris: '#3E86C8',
      blurb: 'Sun-blonde high ponytail, a pink scrunchie and endless energy. Coaches, stretches, posts her morning run and still has time to cheer you on.',
      traits: { playful: 85, lazy: 10, grumpy: 15, chatty: 70, speed: 135 },
      look: { hair: 'pony', fringe: 'sleek', earrings: 'pearl', outfit: 'gym' }, outfit: 'gym',
      palettes: [pal('blonde', 'Blonde', '#D8B26A', '#F8DCC8', '#F0D28C'), pal('brown', 'Brown', '#6B4A33', '#F4D6C4', '#9A6E4C'), pal('black', 'Black', '#1E1A1C', '#EFCDB8', '#3A2E30')],
      moves: ['flex', 'leap', 'pose', 'selfie', 'peace', 'twirl', 'kick', 'catwalk', 'hairflip', 'wink'],
      lines: { hello: ['Morning! Did you stretch?', 'Let\'s gooo! 💪'], special: ['Breathe in… and flow.', 'Namaste ✨'] } },
    sofia: { name: 'Sofia', kind: 'Fashion creator', gender: 'f', gait: 'strut', special: 'fitcheck', iris: '#6B4A2A',
      blurb: 'Long dark waves, gold hoops and a different look every day. Shoots outfits on any wall with good light; the fit check is sacred.',
      traits: { playful: 65, lazy: 25, grumpy: 30, chatty: 80, speed: 100 },
      look: { hair: 'wavy', fringe: 'side', earrings: 'big', lips: '#C2185B', outfit: 'cocktail' }, outfit: 'cocktail',
      palettes: [pal('brunette', 'Brunette', '#3A2419', '#F2D2BC', '#7A4E34'), pal('auburn', 'Auburn', '#7A2E1C', '#F6DCCB', '#B5553A'), pal('black', 'Black', '#16121A', '#E9C6AE', '#3A2E40')],
      moves: ['catwalk', 'pose', 'hairflip', 'selfie', 'kiss', 'wink', 'twirl', 'groove', 'shimmy', 'peace'],
      lines: { hello: ['Ciao, bella!', 'Okay but… this light.'], special: ['Fit check!', 'Outfit of the day ✨'] } },
    elena: { name: 'Elena', kind: 'Travel vlogger', gender: 'f', gait: 'sway', special: 'wanderlust', iris: '#4E8A5C',
      blurb: 'Sun-kissed beach waves, freckles and a sun hat that has seen forty countries. Always one sunset away from her next video.',
      traits: { playful: 75, lazy: 35, grumpy: 15, chatty: 75, speed: 105 },
      look: { hair: 'wavy', fringe: 'centre', earrings: 'drop', freckles: true, outfit: 'sundress' }, outfit: 'sundress',
      palettes: [pal('honey', 'Honey', '#B5813F', '#F4D2B6', '#E8C27C'), pal('copper', 'Copper', '#A0522D', '#F6D7C2', '#D98A55'), pal('dark', 'Dark', '#2F2118', '#E3B998', '#6A4A34')],
      moves: ['selfie', 'twirl', 'hairflip', 'pose', 'peace', 'catwalk', 'kiss', 'wink', 'groove', 'leap'],
      lines: { hello: ['Hola from somewhere sunny!', 'Next stop: you ✈️'], special: ['Pack your bags!', 'Wanderlust ✈️'] } },
    chloe: { name: 'Chloe', kind: 'Beauty artist', gender: 'f', gait: 'glide', special: 'glowup', iris: '#7A5BC8',
      blurb: 'Platinum bob, a perfect wing and pearls. Does make-up for shoots and runways; can do yours in ninety seconds flat.',
      traits: { playful: 60, lazy: 30, grumpy: 35, chatty: 70, speed: 100 },
      look: { hair: 'bob', fringe: 'sleek', earrings: 'pearl', lips: '#D6336C', liner: 1.8, mole: true, outfit: 'navy-suit' }, outfit: 'navy-suit',
      palettes: [pal('platinum', 'Platinum', '#E9E1D0', '#F8E3D5', '#CFC3AE'), pal('rose', 'Rose', '#E8A0B4', '#F8E3D5', '#C9768E'), pal('ink', 'Ink', '#1B1A22', '#F1D3C0', '#3A3550')],
      moves: ['kiss', 'wink', 'pose', 'hairflip', 'twirl', 'catwalk', 'selfie', 'magic', 'peace', 'shimmy'],
      lines: { hello: ['Hi gorgeous!', 'Hold still, you have a lash…'], special: ['Glow up!', 'Flawless ✨'] } },
    yuna: { name: 'Yuna', kind: 'Dance idol', gender: 'f', gait: 'skip', special: 'kpop', iris: '#3A2A22',
      blurb: 'Glossy black hair with blunt bangs and a lightstick in her bag. Learns a choreography in one take and makes you learn it too.',
      traits: { playful: 90, lazy: 15, grumpy: 20, chatty: 75, speed: 125 },
      look: { hair: 'straight', fringe: 'bangs', earrings: 'drop', lips: '#E85D75', outfit: 'tennis' }, outfit: 'tennis',
      palettes: [pal('black', 'Black', '#14121A', '#F6DFD0', '#2E2A3A'), pal('ash', 'Ash brown', '#6E5B52', '#F6DFD0', '#8C776C'), pal('pink', 'Pink tips', '#14121A', '#F6DFD0', '#F28CB1')],
      moves: ['groove', 'shimmy', 'twirl', 'peace', 'wink', 'kiss', 'pose', 'moonwalk', 'leap', 'selfie'],
      lines: { hello: ['Annyeong! ♥', 'Five, six, seven, eight!'], special: ['Fighting! ✨', 'Encore! Encore!'] } },
    isabella: { name: 'Isabella', kind: 'Singer', gender: 'f', gait: 'sway', special: 'serenade', iris: '#5A3A22',
      blurb: 'Big auburn curls, a velvet voice and a red dress for every stage. Hums all day; sings properly when the lights go down.',
      traits: { playful: 65, lazy: 35, grumpy: 25, chatty: 70, speed: 95 },
      look: { hair: 'curly', locks: 'curly', fringe: 'curly', earrings: 'big', lips: '#B3122E', outfit: 'red-gown' }, outfit: 'red-gown',
      palettes: [pal('auburn', 'Auburn', '#8A3A22', '#EFC7AA', '#B85A38'), pal('dark', 'Dark', '#2A1A14', '#C98E6A', '#5A3A2A'), pal('honey', 'Honey', '#A8753F', '#F4D2B6', '#D5A15E')],
      moves: ['groove', 'kiss', 'twirl', 'pose', 'hairflip', 'shimmy', 'wink', 'bow', 'catwalk', 'peace'],
      lines: { hello: ['La la la~ oh, hi!', 'Darling ♪'], special: ['This one\'s for you ♪', '*hits the high note*'] } },
    leo: { name: 'Leo', kind: 'Streamer', gender: 'm', gait: 'trot', special: 'clutch', iris: '#3D6FA8',
      blurb: 'Messy hair, headphones, an energy drink and 40 hours on a new game. Never rage quits. Mostly.',
      traits: { playful: 80, lazy: 40, grumpy: 40, chatty: 85, speed: 110 },
      look: { hair: 'messy', beard: 'none', outfit: 'm-hoodie-black' }, outfit: 'm-hoodie-black',
      palettes: [pal('brown', 'Brown', '#5A3E2B', '#F4D7C4', '#2B3242'), pal('blond', 'Blond', '#C9A35B', '#F6DCCB', '#2B3242'), pal('blue', 'Blue dye', '#3A6FD8', '#F1D2BE', '#2B3242')],
      moves: ['flex', 'moonwalk', 'shimmy', 'peace', 'coffee', 'leap', 'salute', 'code', 'wink', 'bow'],
      lines: { hello: ['Yo chat!', 'GG! Oh, hi.'], special: ['CLUTCH!', '1v5, let\'s go!'] } },
    marco: { name: 'Marco', kind: 'Chef', gender: 'm', gait: 'march', special: 'chefkiss', iris: '#5A3A22',
      blurb: 'Full beard, rolled sleeves and a pan that never cools. Cooks for everyone, tastes everything, kisses his fingers a lot.',
      traits: { playful: 60, lazy: 30, grumpy: 45, chatty: 75, speed: 95 },
      look: { hair: 'swept', beard: 'full', outfit: 'm-chef' }, outfit: 'm-chef',
      palettes: [pal('dark', 'Dark', '#2B1E18', '#EBC3A4', '#E9E6E1'), pal('salt', 'Salt & pepper', '#6E6A66', '#F1D2BE', '#E9E6E1'), pal('ginger', 'Ginger', '#9A4A22', '#F6DCCB', '#E9E6E1')],
      moves: ['bow', 'flex', 'kiss', 'salute', 'coffee', 'peace', 'moonwalk', 'shimmy', 'wink', 'snap'],
      lines: { hello: ['Ciao! Hungry?', 'Mamma mia, you look hungry.'], special: ['Perfetto! 🤌', 'Bellissimo!'] } },
    alex: { name: 'Alex', kind: 'Skater', gender: 'm', gait: 'bounce', special: 'kickflip', iris: '#4E8A5C',
      blurb: 'Curly hair under a backwards cap, scuffed sneakers and a board under his arm. Lands it on the third try, every time.',
      traits: { playful: 90, lazy: 25, grumpy: 20, chatty: 60, speed: 140 },
      look: { hair: 'curly', beard: 'none', earring: true, outfit: 'm-skate' }, outfit: 'm-skate',
      palettes: [pal('dark', 'Dark curls', '#2B211C', '#C98E6A', '#2B3242'), pal('light', 'Light curls', '#8A5A34', '#F4D7C4', '#2B3242'), pal('black', 'Black', '#121014', '#8D5A3E', '#2B3242')],
      moves: ['leap', 'kick', 'moonwalk', 'peace', 'flex', 'shimmy', 'salute', 'wink', 'twirl', 'selfie'],
      lines: { hello: ['Sup!', 'Yo, watch this.'], special: ['Kickflip!', 'Landed it! 🛹'] } },
    noah: { name: 'Noah', kind: 'Musician', gender: 'm', gait: 'sway', special: 'guitarsolo', iris: '#6B4A2A',
      blurb: 'Hair in a bun, a short beard, a leather jacket and a guitar he names after cities. Plays you something whether you ask or not.',
      traits: { playful: 60, lazy: 45, grumpy: 25, chatty: 55, speed: 95 },
      look: { hair: 'bun', beard: 'goatee', glasses: '#2B2B2B', outfit: 'm-flannel' }, outfit: 'm-flannel',
      palettes: [pal('brown', 'Brown', '#4A3326', '#F1D2BE', '#2B3242'), pal('black', 'Black', '#16121A', '#E9C6AE', '#2B3242'), pal('sandy', 'Sandy', '#A88358', '#F6DCCB', '#2B3242')],
      moves: ['groove', 'bow', 'wink', 'peace', 'moonwalk', 'coffee', 'shimmy', 'kiss', 'salute', 'snap'],
      lines: { hello: ['Hey, friend.', '*strums* hello ♪'], special: ['One more song ♪', 'Thank you, goodnight!'] } },
  };

  // Men's extra outfits the new people start in.
  const extra = [
    { id: 'm-chef', label: 'Chef whites', cat: 'funny', top: 'chef', color: '#FAFAF7', pants: '#2B2B30', head: [['chefhat']], male: true },
    { id: 'm-skate', label: 'Skate', cat: 'sport', top: 'tee', color: '#F2C14E', pants: '#56613F', head: [['cap', '#C0392B']], extra: '', male: true },
  ];
  P.OUTFITS.push(...extra);
  P.OUTFIT_BY_ID = Object.fromEntries(P.OUTFITS.map((o) => [o.id, o]));
  if (P.MTOP_EXTRA) P.MTOP_EXTRA();
  const herList = P.WARDROBES.mia, hisList = P.WARDROBES.bog.filter((o) => o !== 'signature').concat(extra.map((o) => o.id));
  P.WARDROBES.bog = ['signature', ...hisList];

  for (const [id, d] of Object.entries(PEOPLE)) {
    // Five looks each: three hair colours, plus the first with tan and deep skin.
    if (d.palettes.length < 5) {
      const f = d.palettes[0];
      d.palettes.push(pal('tan', 'Tan skin', f.c1, '#D9A27E', f.c3), pal('deep', 'Deep skin', f.c1, '#9C6644', f.c3));
    }
    P.CHARACTERS[id] = {
      name: d.name, kind: d.kind, gender: d.gender, voice: d.gender === 'f' ? 'hii' : 'hey', accessory: 'none', special: d.special,
      anime: true, human: true, wardrobe: true, hair: d.gender === 'f' ? 'long' : 'short', iris: d.iris,
      traits: d.traits, blurb: d.blurb, palettes: d.palettes, gait: d.gait, moves: d.moves,
      vain: d.gender === 'f',
      anchor: d.gender === 'f' ? { head: [60, 23], eyes: [60, 51, 8], neck: [60, 72, 11], headR: 20 } : { head: [60, 22], eyes: [60, 50, 8], neck: [60, 72, 12], headR: 20 },
      svg: d.gender === 'f' ? her(d.look) : him(d.look),
    };
    const list = d.gender === 'f' ? herList : hisList;
    P.WARDROBES[id] = [d.outfit, ...list.filter((o) => o !== d.outfit)];
    P.WARDROBE_RATE[id] = d.gender === 'f' ? 5 : 2;
    if (P.CHAR_LINES) P.CHAR_LINES[id] = d.lines;
    P.ORDER.push(id);
    if (P.BUILTIN) P.BUILTIN.add(id);
    if (!P.SPECIALS.includes(d.special)) P.SPECIALS.push(d.special);
  }

  // --------------------------------------------------- the pet builder
  // Everything a built person can be made of. The builder offers these and
  // validateBuilt() accepts only these, so a shared file can't smuggle in
  // anything else.
  const HEX6 = /^#[0-9a-f]{6}$/i;
  P.FIGURE_PARTS = {
    f: { hair: Object.keys(BACK), fringe: Object.keys(FRINGE), earrings: Object.keys(EARRING) },
    m: { hair: Object.keys(TOP), beard: Object.keys(BEARD) },
    hairColors: [['#1E1A1C', 'Black'], ['#3A2419', 'Espresso'], ['#6B4A33', 'Brown'], ['#A0522D', 'Copper'], ['#7A2E1C', 'Auburn'], ['#B5813F', 'Honey'], ['#D8B26A', 'Blonde'], ['#E9E0C9', 'Platinum'], ['#9AA0A6', 'Silver'], ['#E07A9C', 'Pink'], ['#6B5BD6', 'Violet'], ['#2F7FD8', 'Blue']],
    skinTones: [['#FBE3D2', 'Porcelain'], ['#F4D6C4', 'Fair'], ['#EFCDB8', 'Light'], ['#E3B998', 'Medium'], ['#D9A27E', 'Tan'], ['#B97F5A', 'Bronze'], ['#9C6644', 'Deep'], ['#6E452C', 'Ebony']],
    eyeColors: [['#6B4A2A', 'Brown'], ['#3E2A1C', 'Dark'], ['#4E8A5C', 'Green'], ['#3E86C8', 'Blue'], ['#7A8A9C', 'Grey'], ['#B5813F', 'Amber'], ['#7A5BC8', 'Violet']],
    lipColors: [['', 'Natural'], ['#C2185B', 'Berry'], ['#D9534F', 'Red'], ['#E07A9C', 'Pink'], ['#B5654A', 'Nude'], ['#6B2E4A', 'Plum']],
    glassColors: [['', 'None'], ['#2B2B2B', 'Black'], ['#8A6A3A', 'Tortoise'], ['#C9CDD6', 'Silver'], ['#D4AF37', 'Gold']],
  };
  P.BUILT_OUTFITS = { f: herList, m: hisList };
  P.BUILDER = true;
  // The ten people as builder starting points.
  P.PEOPLE_LOOKS = Object.fromEntries(Object.entries(PEOPLE).map(([id, d]) => [id, { gender: d.gender, look: { ...d.look }, outfit: d.outfit, iris: d.iris, colors: { hair: d.palettes[0].c1, skin: d.palettes[0].c2, accent: d.palettes[0].c3 } }]));
  P.validateBuilt = function validateBuilt(def, id) {
    const g = def.gender === 'm' ? 'm' : 'f';
    const parts = P.FIGURE_PARTS[g];
    const lk = def.look && typeof def.look === 'object' ? def.look : {};
    const pick = (v, list, d) => (list.includes(v) ? v : d);
    const col = (v, d) => (HEX6.test(String(v || '')) ? v : d);
    const look = g === 'f'
      ? { hair: pick(lk.hair, parts.hair, 'long'), fringe: pick(lk.fringe, parts.fringe, 'centre'), earrings: pick(lk.earrings, parts.earrings, 'hoop'),
        lips: lk.lips ? col(lk.lips, '') : '', freckles: !!lk.freckles, mole: !!lk.mole, necklace: lk.necklace !== false }
      : { hair: pick(lk.hair, parts.hair, 'swept'), beard: pick(lk.beard, parts.beard, 'none'), glasses: lk.glasses ? col(lk.glasses, '') : '', earring: !!lk.earring };
    const list = P.BUILT_OUTFITS[g];
    look.outfit = pick(def.outfit, list, list[0]);
    const c = def.colors || {};
    const base = { c1: col(c.hair, '#3A2419'), c2: col(c.skin, '#F4D6C4'), c3: col(c.accent, '#2B3242') };
    const palettes = [pal('mine', 'As made', base.c1, base.c2, base.c3)];
    const traits = {};
    for (const k of ['playful', 'lazy', 'grumpy', 'chatty', 'speed']) if (def.traits && def.traits[k] != null) traits[k] = Math.max(0, Math.min(k === 'speed' ? 250 : 100, Math.round(Number(def.traits[k]) || 0)));
    const lines = {};
    for (const k of ['hello', 'special', 'pet', 'bored', 'treat']) {
      const v = def.lines && def.lines[k];
      const arr = (Array.isArray(v) ? v : (v ? [v] : [])).map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 6);
      if (arr.length) lines[k] = arr;
    }
    const name = String(def.name || '').trim().slice(0, 24);
    if (!name) throw new Error('the pet needs a name');
    const moves = (Array.isArray(def.moves) ? def.moves : []).filter((m) => P.MOVES.includes(m)).slice(0, 10);
    const ch = {
      id, name, kind: String(def.kind || (g === 'f' ? 'Friend' : 'Buddy')).trim().slice(0, 32) || 'Friend', gender: g,
      voice: g === 'f' ? 'hii' : 'hey', accessory: 'none',
      special: P.SPECIALS.includes(def.special) ? def.special : (g === 'f' ? 'catwalk' : 'superhop'),
      gait: P.GAITS.includes(def.gait) ? def.gait : (g === 'f' ? 'sway' : 'trot'),
      moves: moves.length ? moves : ['wave', 'peace', 'wink', 'twirl', 'bow'].filter((m) => P.MOVES.includes(m)),
      anime: true, human: true, wardrobe: true, hair: g === 'f' ? 'long' : 'short', iris: col(def.iris, '#6B4A2A'),
      blurb: String(def.blurb || '').slice(0, 240), traits, palettes, custom: true, built: true,
      anchor: g === 'f' ? { head: [60, 23], eyes: [60, 51, 8], neck: [60, 72, 11], headR: 20 } : { head: [60, 22], eyes: [60, 50, 8], neck: [60, 72, 12], headR: 20 },
      svg: g === 'f' ? her(look) : him(look),
    };
    P.WARDROBES[id] = [look.outfit, ...list.filter((o) => o !== look.outfit)];
    P.WARDROBE_RATE[id] = Math.max(0, Math.min(10, Number(def.wardrobeRate) || (g === 'f' ? 4 : 2)));
    return { ch, lines };
  };

  // Their specials: acts in order [act, ms], effects [at ms, kind, n, fx, fy, gap, dx], lines [at ms, text].
  P.SCRIPTED = Object.assign(P.SCRIPTED || {}, {
    yogaflow: { face: { mouth: 'smile', eyes: 'closed' }, acts: [['meditate', 2600], ['stretch', 1400], ['pose', 1200]],
      fx: [[300, 'spark', 4, 0, 0.1, 200], [1600, 'e:🧘‍♀️', 1, 0.5, 0.1], [3000, 'star', 2, 0, 0.1]], lines: [[200, ['Breathe in…', 'Inhale…']], [1800, ['…and out.', 'Exhale ✨']]] },
    fitcheck: { face: { mouth: 'grin', eyes: 'happy' }, acts: [['twirl', 1300], ['pose', 1400], ['hairflip', 1100]],
      fx: [[200, 'spark', 6, 0, 0.3, 60], [1400, 'flash', 1, 0.5, 0.3], [1700, 'flash', 1, 0.5, 0.3], [2600, 'e:👗', 1, 0, 0]], lines: [[100, 'Fit check!'], [2700, ['Thoughts? 💅', 'Slay.']]] },
    wanderlust: { face: { mouth: 'grin', eyes: 'happy' }, acts: [['run', 1400], ['peace', 1500], ['pose', 1000]],
      fx: [[100, 'e:✈️', 1, -0.6, 0.0, 0, 3], [900, 'e:🌍', 1, 0, 0.0], [1600, 'e:🌅', 1, 0.4, 0.05], [2400, 'heart', 2, 0, 0.2]], lines: [[300, ['Bags packed!', 'Bali? Lisbon? Both.']], [2000, 'Wanderlust ✈️']] },
    glowup: { face: { mouth: 'smile', blush: 'love' }, acts: [['magic', 1500], ['twirl', 1200], ['pose', 1300]],
      fx: [[200, 'e:💄', 1, 0.4, 0.3], [600, 'e:🪞', 1, 0.5, 0.2], [1300, 'spark', 8, 0, 0.3, 50], [2800, 'bigheart', 1, 0, 0.1]], lines: [[100, ['Hold still…', 'A little highlight…']], [2600, ['Flawless ✨', 'Glow up complete!']]] },
    kpop: { face: { mouth: 'grin', eyes: 'happy' }, acts: [['groove', 2400], ['twirl', 1200], ['peace', 1400]],
      fx: [[0, 'e:🪩', 1, 0, 0.0], [200, 'note', 5, 0, 0.2, 380], [2500, 'spark', 6, 0, 0.3, 60], [3600, 'e:💖', 1, 0.3, 0.1]], lines: [[200, ['Five, six, seven, eight!', 'Point choreo!']], [3700, ['Fighting! ✨', 'Saranghae ♥']]] },
    serenade: { face: { mouth: 'o', eyes: 'closed' }, acts: [['sing', 3400], ['bow', 1400]],
      fx: [[100, 'e:🎤', 1, 0.4, 0.3], [300, 'note', 7, 0, 0.1, 420], [3400, 'e:🌹', 3, 0, 0.1, 160]], lines: [[300, ['♪ La la laaa ♪', '♪ Only you ♪']], [3500, ['Thank you, darling ♥', 'Encore? ♥']]] },
    clutch: { face: { mouth: 'flat', brow: 'angry' }, acts: [['code', 2200], ['flex', 1500], ['happy', 900]],
      fx: [[100, 'e:🎮', 1, 0.4, 0.3], [800, 'e:💥', 1, 0.5, 0.2], [1500, 'e:💥', 1, 0.3, 0.1], [2300, 'e:🏆', 1, 0, 0.0], [2400, 'spark', 6, 0, 0.2, 60]], lines: [[200, ['1v5. Watch.', 'Chat, trust me.']], [2300, ['CLUTCH!', 'GG EZ 😎']]] },
    chefkiss: { face: { mouth: 'grin', eyes: 'happy' }, acts: [['eat', 1800], ['kiss', 1400], ['bow', 1200]],
      fx: [[100, 'e:🍳', 1, 0.4, 0.4], [400, 'smoke', 3, 0.4, 0.3, 200], [1200, 'e:🍝', 1, 0.4, 0.3], [2100, 'e:🤌', 1, 0.4, 0.2], [2300, 'star', 3, 0, 0.2, 100]], lines: [[200, ['A little garlic…', 'Secret sauce…']], [2000, ['Perfetto! 🤌', 'Bellissimo!']]] },
    kickflip: { face: { mouth: 'open', eyes: 'wide' }, acts: [['run', 900], ['flip', 900], ['flex', 1300]], jump: [950, 1.6, 3.2],
      fx: [[0, 'e:🛹', 1, 0, 0.85], [950, 'e:🛹', 1, 0, 0.9], [1900, 'spark', 5, 0, 0.2, 60]], lines: [[100, 'Watch this!'], [2000, ['Landed it! 🛹', 'Kickflip!']]] },
    guitarsolo: { face: { mouth: 'grin', eyes: 'closed' }, acts: [['dance', 3000], ['bow', 1400]],
      fx: [[100, 'e:🎸', 1, 0.3, 0.45], [200, 'note', 8, 0, 0.1, 340], [2900, 'e:🔥', 2, 0, 0.1, 150]], lines: [[300, ['♪ *shreds* ♪', 'This one\'s called "Lisbon" ♪']], [3100, ['Thank you, goodnight!', 'One more? ♪']]] },
  });
})(typeof window !== 'undefined' ? window : globalThis);
