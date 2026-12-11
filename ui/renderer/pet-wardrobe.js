// Xenon-Edge Pet: Mia's wardrobe. Every outfit is built from parts (a top,
// sleeves, a bottom, shoes, something on her head, something behind her)
// drawn on her figure, so it moves with her arms and legs.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const P = root.EdgePet = root.EdgePet || {};
  const SKIN = 'var(--c2)', HAIR = 'var(--c1)';

  // ---------------------------------------------------------------- parts
  const TOPS = {
    tied: () => `<path d="M48 76 C 50 72, 70 72, 72 76 L73 84 Q66 87 60 86.6 Q54 87 47 84 Z" fill="#FAFAF7" />
      <path d="M60 84 l-4 4 M60 84 l4 4" stroke="#FAFAF7" stroke-width="2.4" stroke-linecap="round" /><circle cx="60" cy="84" r="1.6" fill="#ECECE6" />
      <path d="M55 73.6 Q60 77 65 73.6" stroke="#E2E2DA" stroke-width=".9" fill="none" />`,
    tee: (c, d) => `<path d="M48 76 C 50 72, 70 72, 72 76 L72.5 89 Q60 91 47.5 89 Z" fill="${c}" />
      <path d="M55.5 73.4 Q60 76.4 64.5 73.4" stroke="#000" stroke-opacity=".18" stroke-width="1" fill="none" />${d ? `<text x="60" y="84.5" font-size="5" text-anchor="middle" font-weight="700" fill="${d}">${'♥'}</text>` : ''}`,
    tank: (c) => `<path d="M51 74 C 53 72.5, 67 72.5, 69 74 L71 88.5 Q60 90.5 49 88.5 Z" fill="${c}" /><path d="M53.5 74 L54.5 80 M66.5 74 L65.5 80" stroke="#000" stroke-opacity=".15" stroke-width=".8" />`,
    blouse: (c) => `<path d="M48 76 C 50 72, 70 72, 72 76 L72.5 89 Q60 91 47.5 89 Z" fill="${c}" />
      <path d="M57 73 L60 77 L63 73" stroke="#000" stroke-opacity=".2" stroke-width=".9" fill="none" /><g fill="#000" fill-opacity=".25"><circle cx="60" cy="80" r=".7" /><circle cx="60" cy="83.5" r=".7" /><circle cx="60" cy="87" r=".7" /></g>`,
    sweater: (c) => `<path d="M47.5 76 C 49.5 71.5, 70.5 71.5, 72.5 76 L73 90 Q60 92.5 47 90 Z" fill="${c}" />
      <path d="M55 73 Q60 76.6 65 73" stroke="#000" stroke-opacity=".2" stroke-width="1.6" fill="none" /><path d="M48 88 Q60 90.4 72 88" stroke="#000" stroke-opacity=".15" stroke-width="1.4" fill="none" />
      <path d="M53 79 v6 M57 79 v7 M63 79 v7 M67 79 v6" stroke="#000" stroke-opacity=".08" stroke-width="1" />`,
    hoodie: (c) => `<path d="M47 76 C 49 71.5, 71 71.5, 73 76 L73.5 91 Q60 93.5 46.5 91 Z" fill="${c}" />
      <path d="M53 85 h14 l-1.5 5 h-11 Z" fill="#000" fill-opacity=".12" /><path d="M57 74 v6 M63 74 v6" stroke="#FFFFFF" stroke-width=".9" stroke-linecap="round" />`,
    blazer: (c, inner) => `<path d="M48 76 C 50 72, 70 72, 72 76 L72.5 90 Q60 92 47.5 90 Z" fill="${inner || '#FAFAF7'}" />
      <path d="M48 76 C 50 72.5, 55 72.5, 57 73 L60 84 L56 91 Q51 91 47.5 90 Z M72 76 C 70 72.5, 65 72.5, 63 73 L60 84 L64 91 Q69 91 72.5 90 Z" fill="${c}" />
      <path d="M57 73 L60 84 L63 73" stroke="#000" stroke-opacity=".25" stroke-width=".8" fill="none" /><circle cx="62.4" cy="86.5" r=".8" fill="#000" fill-opacity=".35" />`,
    leather: (c) => `<path d="M47.5 76 C 49.5 72, 70.5 72, 72.5 76 L73 90 Q60 92 47 90 Z" fill="${c}" />
      <path d="M54 73 L58 80 L62 73" fill="#000" fill-opacity=".2" /><path d="M62 74 L57.5 90" stroke="#C9CDD6" stroke-width="1" /><path d="M49 82 h5 M66 82 h5" stroke="#C9CDD6" stroke-width=".8" />
      <path d="M47.5 88 Q60 90.4 72.5 88" stroke="#000" stroke-opacity=".3" stroke-width="1.6" fill="none" />`,
    coat: (c) => `<path d="M47 76 C 49 71.5, 71 71.5, 73 76 L75 101 Q60 104 45 101 Z" fill="${c}" />
      <path d="M55 72.5 L60 80 L65 72.5" fill="#000" fill-opacity=".18" /><path d="M60 80 V102" stroke="#000" stroke-opacity=".2" stroke-width=".8" />
      <g fill="#000" fill-opacity=".3"><circle cx="57" cy="84" r=".9" /><circle cx="63" cy="84" r=".9" /><circle cx="57" cy="90" r=".9" /><circle cx="63" cy="90" r=".9" /></g><path d="M47 90 Q60 92.5 73 90" stroke="#000" stroke-opacity=".22" stroke-width="2" fill="none" />`,
    robe: (c) => `<path d="M47 76 C 49 71.5, 71 71.5, 73 76 L75 102 Q60 105 45 102 Z" fill="${c}" />
      <path d="M53 73 L60 87 L67 73" stroke="#000" stroke-opacity=".14" stroke-width="2.6" fill="none" /><path d="M47 88 Q60 91 73 88" stroke="#000" stroke-opacity=".16" stroke-width="2.4" fill="none" />
      <path d="M62 89 l3 6 M63 89 l-1 7" stroke="#000" stroke-opacity=".16" stroke-width="1.4" stroke-linecap="round" />`,
    dress: (c, d) => `<path d="M51 74 C 53 72.5, 67 72.5, 69 74 L70 86 C 74 90, 77 95, 78 99 Q60 103 42 99 C 43 95, 46 90, 50 86 Z" fill="${c}" />
      <path d="M50 86 Q60 88 70 86" stroke="#000" stroke-opacity=".15" stroke-width="1" fill="none" />${d ? `<g fill="${d}" opacity=".85"><circle cx="52" cy="93" r="1.4" /><circle cx="60" cy="96" r="1.4" /><circle cx="67" cy="91" r="1.4" /><circle cx="56" cy="80" r="1.2" /><circle cx="64" cy="79" r="1.2" /><circle cx="71" cy="97" r="1.3" /><circle cx="46" cy="97" r="1.2" /></g>` : ''}`,
    gown: (c, d) => `<path d="M51.5 74 C 53 72.5, 67 72.5, 68.5 74 L69 87 C 73 94, 77 103, 80 111 Q60 114 40 111 C 43 103, 47 94, 51 87 Z" fill="${c}" />
      <path d="M51 87 Q60 89 69 87" stroke="${d || '#F2C14E'}" stroke-width="1.2" fill="none" /><path d="M58 90 C 57 98, 55 105, 53 111" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="1.2" fill="none" />${d ? `<g fill="${d}"><circle cx="49" cy="104" r=".8" /><circle cx="56" cy="100" r=".8" /><circle cx="65" cy="103" r=".8" /><circle cx="71" cy="108" r=".8" /><circle cx="61" cy="95" r=".8" /></g>` : ''}`,
    openshirt: () => `<path d="M51 74 C 53 72.5, 67 72.5, 69 74 L70 86 Q60 88 50 86 Z" fill="#3A3A40" /><path d="M52 76 h16 M52 79 h16 M52 82 h16" stroke="#000" stroke-opacity=".15" stroke-width=".6" />
      <path d="M47 76 C 48 72, 52 71.5, 54 72.4 L55 96 Q50 96 46.5 94 Z M73 76 C 72 72, 68 71.5, 66 72.4 L65 96 Q70 96 73.5 94 Z" fill="#FAFAF7" />`,
    scrubs: (c) => `<path d="M48 76 C 50 72, 70 72, 72 76 L72.5 90 Q60 92 47.5 90 Z" fill="${c}" /><path d="M55 73 L60 79 L65 73" stroke="#000" stroke-opacity=".22" stroke-width="1" fill="none" />
      <rect x="63" y="81" width="5.4" height="4.4" rx=".8" fill="#000" fill-opacity=".12" /><path d="M64.4 80 v3" stroke="#2B2B2B" stroke-width=".7" />`,
    labcoat: () => `<path d="M51 74 C 53 72.5, 67 72.5, 69 74 L70 86 Q60 88 50 86 Z" fill="#4FB6B0" />
      <path d="M47 76 C 48 72, 52 71.5, 55 72.4 L57 100 Q51 100 46 98 Z M73 76 C 72 72, 68 71.5, 65 72.4 L63 100 Q69 100 74 98 Z" fill="#FAFAF7" />
      <path d="M48 88 h5 M67 88 h5" stroke="#000" stroke-opacity=".12" stroke-width=".8" /><text x="68.6" y="82" font-size="3.2" text-anchor="middle" fill="#2E86C1" font-weight="700">🦷</text>`,
    chef: () => `<path d="M47.5 76 C 49.5 72, 70.5 72, 72.5 76 L73 92 Q60 94 47 92 Z" fill="#FAFAF7" /><path d="M55 73 L60 78 L65 73" stroke="#DDD" stroke-width="1" fill="none" />
      <g fill="#C9C9C1"><circle cx="56" cy="81" r="1" /><circle cx="64" cy="81" r="1" /><circle cx="56" cy="86" r="1" /><circle cx="64" cy="86" r="1" /></g>`,
    suit: (c) => `<path d="M47.5 76 C 49.5 72, 70.5 72, 72.5 76 L73 92 Q60 94 47 92 Z" fill="${c}" /><circle cx="60" cy="74" r="1.2" fill="#000" fill-opacity=".3" />
      <path d="M48 90 Q60 92 72 90" stroke="#FFD23F" stroke-width="1.6" fill="none" /><path d="M56 80 l4 -3 l4 3 l-4 3 Z" fill="#FFD23F" />`,
  };
  const BOTTOMS = {
    shorts: (c) => `<path d="M50 86 L70 86 L72 95 Q66 97 60 96 Q54 97 48 95 Z" fill="${c}" /><path d="M60 87 V96" stroke="#000" stroke-opacity=".15" stroke-width=".8" />
      <path d="M49.5 94.6 l2 1.6 l1.6 -1.2 M70.5 94.6 l-2 1.6 l-1.6 -1.2" stroke="#FFFFFF" stroke-opacity=".6" stroke-width=".7" fill="none" />`,
    skirt: (c) => `<path d="M50 86 L70 86 C 72 90, 74 94, 75 98 Q60 101 45 98 C 46 94, 48 90, 50 86 Z" fill="${c}" /><path d="M54 88 L52 98 M60 88 V99.5 M66 88 L68 98" stroke="#000" stroke-opacity=".12" stroke-width=".8" />`,
    pencil: (c) => `<path d="M50 86 L70 86 L69.5 100 Q60 102 50.5 100 Z" fill="${c}" /><path d="M60 92 V101" stroke="#000" stroke-opacity=".2" stroke-width=".8" />`,
    hips: (c) => `<path d="M50 86 L70 86 L71 93 Q60 95 49 93 Z" fill="${c}" />`,
  };
  const SHOES = {
    sandals: (x, side) => `<path d="M${x - 4.5} 111.5 Q${x - 3.5} 108 ${x} 108 Q${x + 3.5} 108 ${x + 4.5} 111.5 Z" fill="#E8D5BE" /><path d="M${x - 3.5} 109 h7" stroke="#A07A55" stroke-width=".9" />`,
    sneakers: (x) => `<path d="M${x - 5} 112 Q${x - 4.6} 107 ${x} 107 Q${x + 4} 107 ${x + 5.4} 112 Z" fill="#F7F7F5" /><path d="M${x - 4.6} 110.6 h10" stroke="#D7263D" stroke-width="1" /><path d="M${x - 1} 108.4 l2 0" stroke="#999" stroke-width=".7" />`,
    boots: (x) => `<path d="M${x - 3.2} 99 L${x + 3.2} 99 L${x + 3.4} 108 Q${x + 5.2} 109 ${x + 5.2} 112 L${x - 4.4} 112 L${x - 3.6} 108 Z" fill="#2A2228" /><path d="M${x - 3.2} 101 h6.4" stroke="#FFFFFF" stroke-opacity=".15" stroke-width=".8" />`,
    heels: (x) => `<path d="M${x - 4} 110.6 Q${x - 2} 107.4 ${x + 1} 107.6 L${x + 4.6} 110.6 Z" fill="#1E1B24" /><path d="M${x + 3.6} 110.6 L${x + 3.6} 112.2" stroke="#1E1B24" stroke-width="1.2" />`,
    redheels: (x) => `<path d="M${x - 4} 110.6 Q${x - 2} 107.4 ${x + 1} 107.6 L${x + 4.6} 110.6 Z" fill="#C8102E" /><path d="M${x + 3.6} 110.6 L${x + 3.6} 112.2" stroke="#C8102E" stroke-width="1.2" />`,
    slippers: (x) => `<ellipse cx="${x}" cy="110.4" rx="5.4" ry="2.8" fill="#FFFFFF" /><ellipse cx="${x}" cy="109.6" rx="4.2" ry="1.6" fill="#F3E9EE" />`,
    bare: (x) => `<ellipse cx="${x}" cy="110.6" rx="3.6" ry="2" fill="${SKIN}" />`,
  };
  const PANTS = { teal: '#3E9C96', jeans: '#4D6E9C', black: '#1E1B24', navy: '#24324F', grey: '#6B6F78', white: '#ECECE6', beige: '#D9CFBE', leggings: '#1E1B24', red: '#8E1C2B', pink: '#F2A7C3', camo: '#56613F' };
  const HEADS = {
    sunhat: () => `<ellipse cx="60" cy="30" rx="27" ry="6.5" fill="#E9D3A6" /><path d="M46 30 C 46 18, 74 18, 74 30 Z" fill="#E9D3A6" /><path d="M46.6 27 C 52 29, 68 29, 73.4 27" stroke="#D7263D" stroke-width="2.4" fill="none" />`,
    beanie: (c) => `<path d="M40 40 C 40 22, 80 22, 80 40 Z" fill="${c || '#C0392B'}" /><rect x="39" y="36" width="42" height="6" rx="2.6" fill="${c || '#C0392B'}" /><path d="M41 39 h38" stroke="#000" stroke-opacity=".15" stroke-width="2.6" stroke-dasharray="1.6 1.6" /><circle cx="60" cy="21" r="4.4" fill="#FFFFFF" />`,
    towel: () => `<path d="M40 42 C 36 24, 50 16, 62 17 C 76 18, 84 28, 80 42 C 74 36, 46 36, 40 42 Z" fill="#FFFFFF" /><path d="M48 25 C 56 21, 68 22, 74 28 M44 33 C 54 28, 70 29, 78 35" stroke="#E6DDE2" stroke-width="1.4" fill="none" />`,
    helmet: (c) => `<path d="M37 54 C 34 24, 86 24, 83 54 L78 54 C 78 37, 42 37, 42 54 Z" fill="${c || '#1E1B24'}" /><path d="M42 36 C 50 29, 70 29, 78 36 L76 31 C 68 25, 52 25, 44 31 Z" fill="#7FB3E8" fill-opacity=".55" /><path d="M41 40 C 50 33, 70 33, 79 40" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="1.6" fill="none" /><path d="M42 54 Q47 66 53 67 M78 54 Q73 66 67 67" stroke="#1E1B24" stroke-width=".9" fill="none" />`,
    cap: (c) => `<path d="M42 38 C 42 24, 78 24, 78 38 Z" fill="${c || '#FFFFFF'}" /><path d="M42 37 C 30 37, 28 41, 36 41 L56 40 Z" fill="${c || '#FFFFFF'}" /><circle cx="60" cy="25" r="1.4" fill="#000" fill-opacity=".2" />`,
    shades: () => `<g transform="translate(0 0)"><path d="M46 51 h11 v3.6 a4 4 0 0 1 -4 4 h-3 a4 4 0 0 1 -4 -4 Z M63 51 h11 v3.6 a4 4 0 0 1 -4 4 h-3 a4 4 0 0 1 -4 -4 Z" fill="#1E1B24" /><path d="M57 52 h6" stroke="#1E1B24" stroke-width="1.2" /><path d="M48 52.6 l3 0" stroke="#FFFFFF" stroke-opacity=".4" stroke-width=".9" /></g>`,
    tiara: () => `<path d="M48 30 L51 23 L55 28 L60 20 L65 28 L69 23 L72 30 Z" fill="#F2C14E" /><circle cx="60" cy="23" r="1.6" fill="#7FD4FF" /><circle cx="51" cy="25" r="1" fill="#FF8FB1" /><circle cx="69" cy="25" r="1" fill="#FF8FB1" />`,
    chefhat: () => `<rect x="47" y="22" width="26" height="10" rx="2" fill="#FFFFFF" /><circle cx="50" cy="18" r="6" fill="#FFFFFF" /><circle cx="60" cy="14" r="7" fill="#FFFFFF" /><circle cx="70" cy="18" r="6" fill="#FFFFFF" /><path d="M48 28 h24" stroke="#E6E6E0" stroke-width="1" />`,
    witch: () => `<ellipse cx="60" cy="31" rx="26" ry="5" fill="#2B1F3A" /><path d="M46 31 L58 3 C 62 8, 66 12, 74 31 Z" fill="#2B1F3A" /><path d="M47 28 C 54 30, 66 30, 73 28" stroke="#F2C14E" stroke-width="2.2" fill="none" /><rect x="58" y="26.4" width="4" height="3.4" fill="none" stroke="#F2C14E" stroke-width=".8" />`,
    bunny: () => `<path d="M49 30 C 44 14, 44 4, 49 4 C 54 4, 54 16, 53 30 Z M71 30 C 76 14, 76 4, 71 4 C 66 4, 66 16, 67 30 Z" fill="#FFFFFF" /><path d="M49.6 27 C 47 16, 47 9, 49.4 8 C 51.4 9, 51.4 18, 51 27 Z M70.4 27 C 73 16, 73 9, 70.6 8 C 68.6 9, 68.6 18, 69 27 Z" fill="#FFB8CF" />`,
    pirate: () => `<path d="M38 34 C 46 18, 74 18, 82 34 C 72 30, 48 30, 38 34 Z" fill="#1E1B24" /><path d="M42 33 C 52 30, 68 30, 78 33" stroke="#F2C14E" stroke-width="1.4" fill="none" /><g transform="translate(60 25)" fill="#FFFFFF"><circle r="2.2" /><path d="M-3 3 l6 2 M3 3 l-6 2" stroke="#FFFFFF" stroke-width=".9" /></g>`,
    astronaut: () => `<circle cx="60" cy="51" r="25" fill="#BFE3FF" fill-opacity=".22" stroke="#E8EEF5" stroke-width="2.4" /><path d="M44 38 C 50 32, 58 30, 64 31" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="2" fill="none" />`,
    cowband: () => `<path d="M41 42 C 45 29, 75 29, 79 42" stroke="#F7F7F5" stroke-width="4.6" fill="none" stroke-linecap="round" /><g fill="#1E1B24"><ellipse cx="47" cy="34.6" rx="2" ry="1.4" /><ellipse cx="57" cy="31" rx="2.4" ry="1.3" /><ellipse cx="66" cy="31.4" rx="1.8" ry="1.2" /><ellipse cx="74" cy="35.6" rx="2" ry="1.3" /></g>`,
    mask: () => `<path d="M49 58 Q60 54 71 58 L70 66 Q60 70 50 66 Z" fill="#BFE3F0" /><path d="M50 60 Q60 57 70 60 M50 63 Q60 61 70 63" stroke="#8CC3D8" stroke-width=".6" fill="none" /><path d="M49 59 L43 55 M71 59 L77 55" stroke="#BFE3F0" stroke-width=".8" />`,
    loupe: () => `<path d="M46 50 h28" stroke="#2B2B2B" stroke-width="1.2" /><circle cx="52.5" cy="53" r="3.2" fill="#9FD6F0" fill-opacity=".5" stroke="#2B2B2B" stroke-width="1" /><circle cx="67.5" cy="53" r="3.2" fill="#9FD6F0" fill-opacity=".5" stroke="#2B2B2B" stroke-width="1" />`,
    headband: (c) => `<path d="M41 41 C 46 31, 74 31, 79 41" stroke="${c || '#FF5C8A'}" stroke-width="3.6" fill="none" stroke-linecap="round" />`,
    flower: () => `<g transform="translate(73 33)"><circle r="3.4" fill="#FF7FA6" /><circle cx="3.6" cy="-2" r="2.6" fill="#FFB3C7" /><circle cx="-3.4" cy="-2.4" r="2.6" fill="#FFB3C7" /><circle cx="0" cy="3.6" r="2.6" fill="#FFB3C7" /><circle r="1.4" fill="#FFD23F" /></g>`,
    crown: () => `<g>${[44, 50, 56, 62, 68, 74].map((x, i) => `<circle cx="${x}" cy="${31 - (i % 2) * 2}" r="2.6" fill="${['#FF7FA6', '#FFD23F', '#9EE09E', '#8EC5FF', '#FFB3C7', '#C9A7FF'][i]}" />`).join('')}</g>`,
    earmuffs: () => `<path d="M42 46 C 42 26, 78 26, 78 46" stroke="#E2E2DA" stroke-width="2.4" fill="none" /><circle cx="41.5" cy="50" r="5.6" fill="#FFFFFF" /><circle cx="78.5" cy="50" r="5.6" fill="#FFFFFF" />`,
    mic: () => `<path d="M42 50 C 40 60, 46 64, 52 63" stroke="#2B2B2B" stroke-width="1" fill="none" /><circle cx="52.5" cy="63" r="1.4" fill="#2B2B2B" />`,
  };
  const BACKS = {
    hood: (c) => `<path d="M42 72 C 40 60, 46 56, 60 56 C 74 56, 80 60, 78 72 Q60 78 42 72 Z" fill="${c}" />`,
    cape: (c) => `<path d="M48 74 C 40 86, 38 100, 36 110 Q60 114 84 110 C 82 100, 80 86, 72 74 Z" fill="${c}" />`,
    wings: () => `<path d="M50 80 C 36 66, 26 74, 32 86 C 36 94, 46 90, 50 84 Z M70 80 C 84 66, 94 74, 88 86 C 84 94, 74 90, 70 84 Z" fill="#FFFFFF" fill-opacity=".85" stroke="#E6E6F2" stroke-width=".8" />`,
  };

  // --------------------------------------------------------------- outfits
  // id, label, category, top [kind, colour, detail], sleeves (colour or ''),
  // bottom [kind, colour] (or pants colour key), shoes, head[] , back.
  const O = (id, label, cat, top, sleeve, bottom, shoes, head, back) => ({ id, label, cat, top, sleeve, bottom, shoes, head: head || [], back });
  P.OUTFITS = [
    O('summer', 'Summer day', 'casual', ['tied'], '', ['shorts', '#8FB3D9'], 'sandals'),
    O('jeans-tee', 'Jeans and a tee', 'casual', ['tee', '#FFFFFF', '#E0245E'], '', 'jeans', 'sneakers'),
    O('cozy-hoodie', 'Cozy hoodie', 'casual', ['hoodie', '#9AA3B2'], '#9AA3B2', 'leggings', 'sneakers', [], ['hood', '#9AA3B2']),
    O('sweater', 'Sweater weather', 'casual', ['sweater', '#EFE3CF'], '#EFE3CF', 'jeans', 'boots', [['beanie', '#B4532A']]),
    O('balcony', 'Balcony', 'casual', ['openshirt'], '#FAFAF7', 'black', 'sneakers'),
    O('weekend', 'Weekend market', 'casual', ['blouse', '#F6C9D4'], '', ['skirt', '#3E5C8A'], 'sneakers', [['sunhat']]),
    O('office', 'Office', 'serious', ['blazer', '#1E1B24', '#FFFFFF'], '#1E1B24', 'black', 'heels'),
    O('navy-suit', 'Navy suit', 'serious', ['blazer', '#24324F', '#EAF0F8'], '#24324F', ['pencil', '#24324F'], 'heels'),
    O('interview', 'Interview day', 'serious', ['blouse', '#FFFFFF'], '#FFFFFF', ['pencil', '#1E1B24'], 'heels'),
    O('grey-suit', 'Grey suit', 'serious', ['blazer', '#6B6F78', '#1E1B24'], '#6B6F78', 'grey', 'heels', [['shades']]),
    O('red-gown', 'Red gown', 'glamour', ['gown', '#C8102E'], '', null, 'redheels', [['tiara']]),
    O('black-gown', 'Black tie', 'glamour', ['gown', '#121016', '#C9CDD6'], '', null, 'heels', [['shades']]),
    O('gold-gown', 'Golden hour', 'glamour', ['gown', '#C99A3A', '#FFF1C1'], '', null, 'heels', [['tiara']]),
    O('cocktail', 'Cocktail dress', 'glamour', ['dress', '#1E1B24'], '', null, 'redheels'),
    O('sundress', 'Sundress', 'beach', ['dress', '#FFD23F'], '', null, 'sandals', [['sunhat']]),
    O('kaftan', 'Beach kaftan', 'beach', ['dress', '#FFFFFF', '#3FB5FF'], '#FFFFFF', null, 'sandals', [['sunhat'], ['shades']]),
    O('tropical', 'Tropical', 'beach', ['dress', '#FF7FA6', '#FFD23F'], '', null, 'sandals', [['flower']]),
    O('surf', 'Surf shack', 'beach', ['tank', '#3FB5FF'], '', ['shorts', '#FFFFFF'], 'bare', [['cap', '#FFD23F'], ['shades']]),
    O('spa-robe', 'Spa robe', 'spa', ['robe', '#FFFFFF'], '#FFFFFF', null, 'slippers', [['towel']]),
    O('spa-pink', 'Pink spa day', 'spa', ['robe', '#F8C8D8'], '#F8C8D8', null, 'slippers', [['flower']]),
    O('yoga', 'Yoga', 'spa', ['tank', '#8C6AE8'], '', 'leggings', 'bare'),
    O('moto', 'Moto black', 'moto', ['leather', '#1E1B24'], '#1E1B24', 'jeans', 'boots', [['helmet', '#1E1B24']]),
    O('moto-red', 'Moto red', 'moto', ['leather', '#8E1C2B'], '#8E1C2B', 'black', 'boots', [['shades']]),
    O('gym', 'Gym', 'sport', ['tank', '#FF5C8A'], '', 'leggings', 'sneakers'),
    O('tennis', 'Tennis', 'sport', ['tee', '#FFFFFF'], '', ['skirt', '#FFFFFF'], 'sneakers', [['cap', '#FFFFFF']]),
    O('winter', 'Winter coat', 'winter', ['coat', '#C0392B'], '#C0392B', 'jeans', 'boots', [['beanie', '#FFFFFF']]),
    O('ski', 'Ski lodge', 'winter', ['sweater', '#3FB5FF'], '#3FB5FF', 'navy', 'boots', [['earmuffs']]),
    O('scrubs', 'Dentist scrubs', 'serious', ['scrubs', '#4FB6B0'], '#4FB6B0', 'teal', 'sneakers', [['mask']]),
    O('labcoat', 'Dentist coat', 'serious', ['labcoat'], '#FAFAF7', 'navy', 'sneakers'),
    O('chef', 'Chef', 'funny', ['chef'], '#FAFAF7', 'black', 'sneakers', [['chefhat']]),
    O('witch', 'Witch', 'funny', ['dress', '#4B2A6B', '#F2C14E'], '#4B2A6B', null, 'boots', [['witch']], ['cape', '#2B1F3A']),
    O('bunny', 'Bunny onesie', 'funny', ['hoodie', '#F8C8D8'], '#F8C8D8', 'pink', 'slippers', [['bunny']]),
    O('pirate', 'Pirate', 'funny', ['blouse', '#FFFFFF'], '#FFFFFF', 'black', 'boots', [['pirate']], ['cape', '#8E1C2B']),
    O('astronaut', 'Astronaut', 'funny', ['coat', '#E8EEF5'], '#E8EEF5', 'white', 'boots', [['astronaut']]),
    O('hero', 'Superhero', 'funny', ['suit', '#C8102E'], '#C8102E', 'red', 'boots', [], ['cape', '#1F4E9C']),
    O('angel', 'Angel', 'funny', ['dress', '#FFFFFF', '#F2C14E'], '', null, 'sandals', [['crown']], ['wings']),
    O('sequins', 'Sequin party', 'party', ['dress', '#B8BCC8', '#FFFFFF'], '', null, 'heels'),
    O('disco', 'Disco', 'party', ['dress', '#C99A3A', '#FFF1C1'], '', null, 'redheels', [['shades']]),
    O('festival', 'Festival', 'party', ['tee', '#2B2B2B', '#FFD23F'], '', ['shorts', '#4D6E9C'], 'boots', [['crown']]),
    O('karaoke', 'Karaoke night', 'party', ['leather', '#5B2A86'], '#5B2A86', 'black', 'heels', [['mic']]),
  ];
  P.OUTFITS.unshift(O('signature', 'Signature look', 'signature', null, '', null, 'sandals'));
  P.OUTFIT_BY_ID = Object.fromEntries(P.OUTFITS.map((o) => [o.id, o]));
  // Who can wear what; the first is the default.
  P.WARDROBES = {
    mia: ['balcony', ...P.OUTFITS.filter((o) => o.id !== 'signature' && o.id !== 'balcony').map((o) => o.id)],
    vivi: ['signature', 'red-gown', 'black-gown', 'gold-gown', 'cocktail', 'sequins', 'disco', 'kaftan', 'sundress', 'spa-robe', 'moto', 'office', 'winter', 'karaoke'],
    hana: ['signature', 'witch', 'bunny', 'angel', 'hero', 'chef', 'tennis', 'gym', 'tropical', 'festival', 'cozy-hoodie', 'sundress', 'astronaut', 'pirate'],
  };
  // ---- Bog's wardrobe: drawn on his own figure (shirt by default) ----
  const M = (id, label, cat, top, color, pants, head, extra) => ({ id, label, cat, top, color, pants, head: head || [], extra, male: true });
  const MEN = [
    M('m-hoodie-grey', 'Grey hoodie', 'casual', 'hoodie', '#8E96A3', '#2B3242'),
    M('m-hoodie-black', 'Black hoodie', 'casual', 'hoodie', '#1E1B24', '#4D6E9C', [['headphones']]),
    M('m-hoodie-dev', 'Dev hoodie', 'casual', 'hoodie', '#2F6B4F', '#2B3242', [['beanie', '#1E1B24']], 'code'),
    M('m-tee', 'White tee', 'casual', 'tee', '#F4F4F0', '#4D6E9C'),
    M('m-band-tee', 'Band tee', 'party', 'tee', '#1E1B24', '#2B2B2B', [['cap', '#1E1B24']], 'band'),
    M('m-flannel', 'Flannel', 'casual', 'flannel', '#A23B32', '#4D6E9C'),
    M('m-denim', 'Denim jacket', 'casual', 'jacket', '#4D6E9C', '#1E1B24'),
    M('m-suit', 'Suit', 'serious', 'blazer', '#24324F', '#24324F'),
    M('m-office', 'Office', 'serious', 'blazer', '#5A5E66', '#2B2B30', [], 'tie'),
    M('m-leather', 'Leather jacket', 'moto', 'leather', '#1E1B24', '#2B3242', [['shades']]),
    M('m-puffer', 'Puffer', 'winter', 'puffer', '#C0392B', '#2B3242', [['beanie', '#2B2B2B']]),
    M('m-gym', 'Gym', 'sport', 'tee', '#3FB5FF', '#1E1B24', [['headphones']]),
    M('m-beach', 'Beach shirt', 'beach', 'shirt', '#3FB5C8', '#E9D3A6', [['shades']], 'palms'),
  ];
  const MTOP = {
    hood: (c) => `<path d="M46 76 C 44 66, 50 62, 60 62 C 70 62, 76 66, 74 76 Q60 80 46 76 Z" fill="${c}" /><path d="M50 74 Q60 70 70 74" stroke="#000" stroke-opacity=".2" stroke-width="1.4" fill="none" />`,
    hoodie: (c, x) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M52 86 h16 l-1.4 6 h-13.2 Z" fill="#000" fill-opacity=".14" />
      <path d="M57.4 75 v7 M62.6 75 v7" stroke="#FFFFFF" stroke-width=".9" stroke-linecap="round" /><path d="M47.5 94 Q60 97 72.5 94" stroke="#000" stroke-opacity=".18" stroke-width="2" fill="none" />
      ${x === 'code' ? '<text x="60" y="84" font-size="4.6" text-anchor="middle" font-family="monospace" font-weight="700" fill="#3DDC84">&lt;/&gt;</text>' : ''}`,
    tee: (c, x) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M55 73.6 Q60 77 65 73.6" stroke="#000" stroke-opacity=".2" stroke-width="1" fill="none" />
      ${x === 'band' ? '<circle cx="60" cy="85" r="5" fill="none" stroke="#E8E8E8" stroke-width="1" /><path d="M57 87 l3 -5 l3 5" stroke="#E8E8E8" stroke-width="1" fill="none" />' : ''}`,
    flannel: (c) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" />
      <g stroke="#1E1B24" stroke-opacity=".35" stroke-width="1.2"><path d="M50 78 V96 M55 75 V96 M65 75 V96 M70 78 V96 M47 82 H73 M47 88 H73 M47 94 H73" /></g>
      <path d="M60 77 V96" stroke="#000" stroke-opacity=".3" stroke-width=".9" /><path d="M55 73.4 L60 78 L65 73.4" stroke="#000" stroke-opacity=".25" stroke-width=".9" fill="none" />`,
    jacket: (c) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M55 74 L60 96 L65 74 Z" fill="#F4F4F0" />
      <path d="M50 82 h5 M65 82 h5" stroke="#FFFFFF" stroke-opacity=".5" stroke-width=".8" /><path d="M47.5 94 Q60 97 72.5 94" stroke="#000" stroke-opacity=".2" stroke-width="1.8" fill="none" /><circle cx="57" cy="86" r=".7" fill="#D9B45A" /><circle cx="63" cy="86" r=".7" fill="#D9B45A" />`,
    blazer: (c, x) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M55 73.4 L60 88 L65 73.4 Z" fill="#F4F4F0" />
      ${x === 'tie' ? '<path d="M59 76 h2 l1 9 l-2 2.4 l-2 -2.4 Z" fill="#8E1C2B" />' : '<path d="M60 76 l-2.4 -1.6 v3.2 Z M60 76 l2.4 -1.6 v3.2 Z" fill="#1E1B24" />'}
      <path d="M55 73.4 L60 88 L65 73.4" stroke="#000" stroke-opacity=".3" stroke-width=".9" fill="none" /><circle cx="61.6" cy="91" r=".8" fill="#000" fill-opacity=".35" />`,
    leather: (c) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M54 74 L59 82 L62 74" fill="#000" fill-opacity=".25" />
      <path d="M62 75 L58 96" stroke="#C9CDD6" stroke-width="1" /><path d="M49 84 h5 M66 84 h5" stroke="#C9CDD6" stroke-width=".8" />`,
    puffer: (c) => `<path d="M46 97 C 45 84, 47 74, 60 72 C 73 74, 75 84, 74 97 Z" fill="${c}" /><g stroke="#000" stroke-opacity=".2" stroke-width="1.2" fill="none"><path d="M46.5 80 Q60 83 73.5 80 M46 87 Q60 90 74 87 M46 93.5 Q60 96.5 74 93.5" /></g>
      <path d="M60 74 V97" stroke="#000" stroke-opacity=".3" stroke-width=".9" /><path d="M54 72.6 Q60 70 66 72.6 L66 76 Q60 74 54 76 Z" fill="${c}" />`,
    chef: (c) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M55 73.4 L60 79 L65 73.4" stroke="#DDD" stroke-width="1" fill="none" />
      <g fill="#C9C9C1"><circle cx="56" cy="82" r="1" /><circle cx="64" cy="82" r="1" /><circle cx="56" cy="88" r="1" /><circle cx="64" cy="88" r="1" /></g><path d="M50 92 h20" stroke="#C0392B" stroke-width="1.6" />`,
    shirt: (c, x) => `<path d="M47 96 C 46 84, 48 75, 60 73 C 72 75, 74 84, 73 96 Z" fill="${c}" /><path d="M55 73.4 L60 78 L65 73.4" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="1" fill="none" />
      ${x === 'palms' ? '<g fill="#2E7D4F" opacity=".8"><path d="M51 82 q3 -3 6 0 q-3 -1 -6 0 Z M64 88 q3 -3 6 0 q-3 -1 -6 0 Z M54 91 q3 -3 6 0 q-3 -1 -6 0 Z" /></g><g fill="#FFD23F"><circle cx="67" cy="80" r="1.2" /><circle cx="50" cy="90" r="1.1" /></g>' : ''}
      <path d="M60 78 V96" stroke="#000" stroke-opacity=".2" stroke-width=".8" />`,
  };
  const MHEAD = {
    headphones: () => `<path d="M40 50 C 40 28, 80 28, 80 50" stroke="#1E1B24" stroke-width="2.6" fill="none" /><rect x="36.6" y="46" width="6" height="10" rx="2.6" fill="#1E1B24" /><rect x="77.4" y="46" width="6" height="10" rx="2.6" fill="#1E1B24" />`,
  };
  P.OUTFITS.push(...MEN);
  P.OUTFIT_BY_ID = Object.fromEntries(P.OUTFITS.map((o) => [o.id, o]));
  P.WARDROBES.bog = ['signature', ...MEN.map((o) => o.id)];
  // Bog's pieces for an outfit; null keeps his signature shirt and linen trousers.
  P.dressBog = function dressBog(id) {
    const o = P.OUTFIT_BY_ID[id];
    if (!o || !o.male) return null;
    return {
      body: MTOP[o.top](o.color, o.extra),
      sleeve: o.color, pants: o.pants,
      back: o.top === 'hoodie' ? MTOP.hood(o.color) : '',
      head: o.head.map(([k, c]) => (MHEAD[k] || HEADS[k])(c)).join(''),
    };
  };
  // His look -> her version of it, for matching outfits.
  P.MATCH = {
    'm-hoodie-grey': 'cozy-hoodie', 'm-hoodie-black': 'cozy-hoodie', 'm-hoodie-dev': 'cozy-hoodie', 'm-tee': 'jeans-tee', 'm-band-tee': 'festival',
    'm-flannel': 'sweater', 'm-denim': 'jeans-tee', 'm-suit': 'navy-suit', 'm-office': 'office', 'm-leather': 'moto', 'm-puffer': 'winter',
    'm-gym': 'gym', 'm-beach': 'surf', 'm-chef': 'chef', 'm-skate': 'festival', signature: 'navy-suit',
  };
  // How often each character changes on its own (percent per choice).
  P.WARDROBE_RATE = { mia: 7, vivi: 4, hana: 4, bog: 2 };

  // For a figure drawn on its own (Vivi, Hana): the outfit's body and head
  // pieces moved onto that figure; null keeps the signature look.
  P.dressOver = function dressOver(id, dyBody, dyHead) {
    const o = P.OUTFIT_BY_ID[id];
    if (!o || o.id === 'signature') return null;
    const w = P.dressUp(id);
    const [tk] = o.top;
    const long = tk === 'gown' || tk === 'dress' || tk === 'robe' || tk === 'coat';
    const pants = typeof o.bottom === 'string' ? PANTS[o.bottom] : null;
    const legs = long ? '' : `<path d="M52 ${92 + dyBody} L51 106 M68 ${92 + dyBody} L69 106" stroke="${pants || 'var(--c2)'}" stroke-width="5.4" stroke-linecap="round" />`;
    return {
      back: w.back ? `<g transform="translate(0 ${dyBody})">${w.back}</g>` : '',
      body: `${legs}<g transform="translate(0 ${dyBody})">${w.body}${w.sleeveL}${w.sleeveR}</g>`,
      head: w.head ? `<g transform="translate(0 ${dyHead})">${w.head}</g>` : '',
    };
  };
  P.OUTFIT_CATS = [['casual', 'Casual'], ['serious', 'Serious'], ['glamour', 'Glamour'], ['beach', 'Beach'], ['spa', 'Spa'], ['moto', 'Moto'], ['sport', 'Sport'], ['winter', 'Winter'], ['funny', 'Funny'], ['party', 'Party']];

  // The drawing pieces for an outfit, by layer.
  P.dressUp = function dressUp(id, opt = {}) {
    const o = (P.OUTFIT_BY_ID[id] && P.OUTFIT_BY_ID[id].top) ? P.OUTFIT_BY_ID[id] : P.OUTFIT_BY_ID.balcony;
    const [tk, tc, td] = o.top;
    const longTop = tk === 'gown' || tk === 'dress' || tk === 'robe' || tk === 'coat';
    const pants = typeof o.bottom === 'string' ? PANTS[o.bottom] : null;
    const bottom = Array.isArray(o.bottom) ? BOTTOMS[o.bottom[0]](o.bottom[1]) : (pants ? BOTTOMS.hips(pants) : '');
    const shoe = SHOES[o.shoes] || SHOES.sandals;
    const leg = (x0, x1) => tk === 'gown' ? '' : `<path d="M${x0} 92 L${x1} 107" stroke="${SKIN}" stroke-width="5" stroke-linecap="round" />${pants ? `<path d="M${x0} 89 L${x1} 106.4" stroke="${pants}" stroke-width="6.2" stroke-linecap="round" />` : ''}`;
    const sleeve = (side) => o.sleeve ? (side === 'L'
      ? `<path d="M49 76 C 45 80, 45 86, 46 92" stroke="${o.sleeve}" stroke-width="5" fill="none" stroke-linecap="round" />`
      : `<path d="M71 76 C 75 80, 75 86, 74 92" stroke="${o.sleeve}" stroke-width="5" fill="none" stroke-linecap="round" />`) : '';
    return {
      back: o.back ? BACKS[o.back[0]](o.back[1]) : '',
      legL: leg(53, 52) + shoe(52, 'L'),
      legR: leg(67, 68) + shoe(68, 'R'),
      body: (longTop ? '' : bottom) + TOPS[tk](tc, td),
      sleeveL: sleeve('L'), sleeveR: sleeve('R'),
      head: o.head.filter(([k]) => !(opt.noGlasses && (k === 'shades' || k === 'loupe'))).map(([k, c]) => HEADS[k](c)).join(''),
      bracelets: o.cat === 'casual' || o.cat === 'beach' || o.cat === 'party',
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
