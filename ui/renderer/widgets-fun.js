// Xenon-Edge widgets: tools and fun, decoration and words, web feeds.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, button, svg, bar, none, head, state } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'tools')) W.CATEGORIES.push({ id: 'tools', label: 'Tools & fun', icon: 'fa-solid fa-dice' });
  if (!W.CATEGORIES.some((c) => c.id === 'web')) W.CATEGORIES.push({ id: 'web', label: 'Web & feeds', icon: 'fa-solid fa-globe' });

  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const lines = (text, max = 20) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
  // A tap that changes a tile's saved settings; ignored in the editor's preview.
  const saver = (preview, act) => (patch) => { if (!preview) act('props', patch); };

  // =============================================================== tools & fun

  W.define({
    id: 'counter', name: 'Counter', category: 'tools', icon: 'fa-solid fa-plus-minus',
    desc: 'A tally you tap up and down: push-ups, coffees, bugs fixed. Kept with the page.',
    size: { min: [2, 1], def: [3, 2], max: [8, 6] },
    props: [{ key: 'label', label: 'Label', type: 'text', default: 'COFFEES' }, { key: 'step', label: 'Step', type: 'number', default: 1, min: 1, max: 1000 },
      { key: 'value', label: 'Value', type: 'number', default: 0, min: -1e9, max: 1e9 }, { key: 'goal', label: 'Goal (0 = none)', type: 'number', default: 0, min: 0, max: 1e9 }],
    render(c, { props: p, act, preview }) {
      c.classList.add('w-counter');
      const save = saver(preview, act);
      add(c, head((p.label || 'COUNT').toUpperCase(), p.goal > 0 ? `GOAL ${p.goal}` : ''));
      add(c, add(h('div', 'row'), button('big-btn', '−', () => save({ value: p.value - p.step })),
        h('div', `n${p.goal > 0 && p.value >= p.goal ? ' reached' : ''}`, p.value), button('big-btn play', '+', () => save({ value: p.value + p.step }))));
      if (p.goal > 0) add(c, bar(p.value / p.goal));
    },
  });

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  W.define({
    id: 'dice', name: 'Dice', category: 'tools', icon: 'fa-solid fa-dice',
    desc: 'Tap to roll one to four dice; six-sided show pips, others show the number.',
    size: { min: [2, 2], def: [4, 2], max: [10, 6] },
    props: [{ key: 'count', label: 'Dice', type: 'number', default: 2, min: 1, max: 4 },
      { key: 'sides', label: 'Sides', type: 'select', default: '6', options: [['4', 'd4'], ['6', 'd6'], ['8', 'd8'], ['10', 'd10'], ['12', 'd12'], ['20', 'd20']] }],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-dice');
      const st = state(`dice:${tile.id}`, { faces: [], at: 0 });
      const sides = Number(p.sides) || 6;
      if (st.faces.length !== p.count) st.faces = Array.from({ length: p.count }, () => 1 + Math.floor(Math.random() * sides));
      const row = h('div', `dicerow${Date.now() - st.at < 600 ? ' rolling' : ''}`);
      row.style.setProperty('--n', String(p.count));
      for (const f of st.faces) {
        const die = h('div', 'die');
        if (sides === 6) for (let i = 0; i < 9; i++) add(die, h('i', PIPS[f].includes(i) ? 'pip' : ''));
        else { die.classList.add('num'); die.textContent = f; }
        add(row, die);
      }
      add(c, row);
      add(c, h('div', 'dim total', p.count > 1 ? `total ${st.faces.reduce((a, b) => a + b, 0)}` : `d${sides}`));
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => {
        if (preview) return;
        st.faces = st.faces.map(() => 1 + Math.floor(Math.random() * sides));
        st.at = Date.now();
        rerender();
        setTimeout(rerender, 650);
      });
    },
  });

  W.define({
    id: 'coin-flip', name: 'Coin flip', category: 'tools', icon: 'fa-solid fa-coins',
    desc: 'Heads or tails, with a spinning coin. Tap to flip.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [{ key: 'heads', label: 'Heads says', type: 'text', default: 'Heads' }, { key: 'tails', label: 'Tails says', type: 'text', default: 'Tails' }],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-coin');
      const st = state(`coin:${tile.id}`, { side: '', at: 0, heads: 0, tails: 0 });
      const spinning = Date.now() - st.at < 900;
      add(c, add(h('div', `coin${spinning ? ' spin' : ''}${st.side === 'tails' ? ' tails' : ''}`), h('span', null, spinning ? '' : st.side ? (st.side === 'heads' ? 'H' : 'T') : '?')));
      add(c, h('div', 'result', spinning ? '…' : st.side ? (st.side === 'heads' ? p.heads : p.tails) : 'Tap to flip'));
      if (st.heads + st.tails) add(c, h('div', 'dim small', `${st.heads} heads · ${st.tails} tails`));
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => {
        if (preview || spinning) return;
        st.side = Math.random() < 0.5 ? 'heads' : 'tails';
        st[st.side] += 1;
        st.at = Date.now();
        rerender();
        setTimeout(rerender, 950);
      });
    },
  });

  W.define({
    id: 'random-pick', name: 'Random pick', category: 'tools', icon: 'fa-solid fa-shuffle',
    desc: 'Can’t decide? Lunch spots, games, who does the dishes: tap and it picks one.',
    size: { min: [2, 2], def: [4, 2], max: [10, 6] },
    props: [{ key: 'title', label: 'Title', type: 'text', default: 'WHAT FOR LUNCH?' },
      { key: 'options', label: 'Options (one per line)', type: 'textarea', default: 'Pizza\nSushi\nShawarma\nSalad\nBurgers\nRamen' }],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-pick');
      const opts = lines(p.options, 40);
      const st = state(`pick:${tile.id}`, { i: -1, at: 0 });
      const rolling = Date.now() - st.at < 900;
      add(c, head((p.title || 'PICK').toUpperCase(), `${opts.length} OPTIONS`));
      if (!opts.length) return none(c, 'no options', 'add some in the tile’s settings');
      const shown = rolling ? opts[Math.floor(Math.random() * opts.length)] : st.i >= 0 ? opts[st.i % opts.length] : 'Tap to choose';
      add(c, h('div', `choice${rolling ? ' rolling' : st.i >= 0 ? ' picked' : ''}`, shown));
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => {
        if (preview || rolling) return;
        st.i = Math.floor(Math.random() * opts.length);
        st.at = Date.now();
        const tick = () => { rerender(); if (Date.now() - st.at < 1000) setTimeout(tick, 90); };
        tick();
      });
    },
  });

  W.define({
    id: 'scoreboard', name: 'Scoreboard', category: 'tools', icon: 'fa-solid fa-trophy',
    desc: 'Two sides and their scores for games night or a match. Tap a side to score.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'a', label: 'Left side', type: 'text', default: 'Home' }, { key: 'b', label: 'Right side', type: 'text', default: 'Away' },
      { key: 'sa', label: 'Left score', type: 'number', default: 0, min: 0, max: 99999 }, { key: 'sb', label: 'Right score', type: 'number', default: 0, min: 0, max: 99999 }],
    render(c, { props: p, act, preview }) {
      c.classList.add('w-score');
      const save = saver(preview, act);
      const side = (name, key, cls) => add(h('div', `side ${cls}`),
        h('div', 'kicker', String(name || '').toUpperCase()),
        button('pts', p[key], () => save({ [key]: p[key] + 1 })),
        button('pill minus', '−1', () => save({ [key]: Math.max(0, p[key] - 1) })));
      add(c, side(p.a, 'sa', `a${p.sa > p.sb ? ' lead' : ''}`), add(h('div', 'mid'), h('span', 'dim', 'VS'), button('pill', 'Reset', () => save({ sa: 0, sb: 0 }))),
        side(p.b, 'sb', `b${p.sb > p.sa ? ' lead' : ''}`));
    },
  });

  function calc(expr) {
    // Numbers and + − × ÷ only, evaluated left to right with × ÷ first.
    const toks = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/(\d+\.?\d*|\.\d+|[-+*/])/g) || [];
    const nums = [], ops = [];
    let neg = false;
    for (const t of toks) {
      if (/^[-+*/]$/.test(t)) { if (nums.length === ops.length) { if (t === '-') neg = !neg; continue; } ops.push(t); } else { nums.push(neg ? -Number(t) : Number(t)); neg = false; }
    }
    if (!nums.length) return 0;
    const n2 = [nums[0]], o2 = [];
    for (let i = 0; i < ops.length && i + 1 < nums.length; i++) {
      if (ops[i] === '*') n2[n2.length - 1] *= nums[i + 1];
      else if (ops[i] === '/') n2[n2.length - 1] /= nums[i + 1];
      else { o2.push(ops[i]); n2.push(nums[i + 1]); }
    }
    return o2.reduce((acc, o, i) => (o === '+' ? acc + n2[i + 1] : acc - n2[i + 1]), n2[0]);
  }
  W.define({
    id: 'calculator', name: 'Calculator', category: 'tools', icon: 'fa-solid fa-calculator',
    desc: 'A touch calculator: digits, + − × ÷, clear and equals.',
    size: { min: [3, 3], def: [4, 6], max: [8, 6] },
    props: [],
    calc,
    render(c, { tile, preview, rerender }) {
      c.classList.add('w-calc');
      const st = state(`calc:${tile.id}`, { expr: '', last: '' });
      add(c, add(h('div', 'screen'), h('div', 'dim small', st.last), h('div', 'expr', st.expr || '0')));
      const keys = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '0', '.'];
      const pad2 = h('div', 'keys');
      for (const k of keys) {
        add(pad2, button(`key${/[÷×−+=]/.test(k) ? ' op' : ''}${k === '=' ? ' eq' : ''}${k === '0' ? ' zero' : ''}`, k, () => {
          if (preview) return;
          if (k === 'C') { st.expr = ''; st.last = ''; } else if (k === '⌫') st.expr = st.expr.slice(0, -1);
          else if (k === '=') {
            const r = calc(st.expr);
            st.last = `${st.expr} =`;
            st.expr = Number.isFinite(r) ? String(Math.round(r * 1e10) / 1e10) : 'error';
          } else st.expr = (st.expr === 'error' ? '' : st.expr) + k;
          rerender();
        }));
      }
      add(c, pad2);
    },
  });

  W.define({
    id: 'breathe', name: 'Breathe', category: 'tools', icon: 'fa-solid fa-wind',
    desc: 'A calm breathing guide: a circle that grows and shrinks with “in”, “hold” and “out”.',
    size: { min: [2, 2], def: [3, 3], max: [10, 6] },
    props: [{ key: 'pattern', label: 'Pattern', type: 'select', default: '4-4-4-4', options: [['4-4-4-4', 'Box (4·4·4·4)'], ['4-7-8-0', 'Relax (4·7·8)'], ['5-0-5-0', 'Even (5·5)']] }],
    render(c, { props: p }) {
      c.classList.add('w-breathe');
      const [a, b, d, e] = String(p.pattern).split('-').map(Number);
      const total = a + b + d + e;
      const t = (Date.now() / 1000) % total;
      let phase, f;
      if (t < a) { phase = 'Breathe in'; f = t / a; } else if (t < a + b) { phase = 'Hold'; f = 1; } else if (t < a + b + d) { phase = 'Breathe out'; f = 1 - (t - a - b) / d; } else { phase = 'Hold'; f = 0; }
      const ball = h('div', 'ball');
      ball.style.transform = `scale(${(0.45 + 0.55 * f).toFixed(3)})`;
      add(c, add(h('div', 'stage'), ball, h('div', 'phase', phase)));
    },
    live: 100,
  });

  W.define({
    id: 'habits', name: 'Habit tracker', category: 'tools', icon: 'fa-solid fa-calendar-check',
    desc: 'Your daily habits and the last seven days as dots. Tap today’s dot when done.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [{ key: 'habits', label: 'Habits (one per line)', type: 'textarea', default: 'Read\nExercise\nNo sugar' },
      { key: 'log', label: 'Log (kept automatically)', type: 'textarea', default: '' }],
    render(c, { props: p, act, preview }) {
      c.classList.add('w-habits');
      const save = saver(preview, act);
      const list = lines(p.habits, 8);
      const done = new Set(lines(p.log, 2000));
      const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() - (6 - i) * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; });
      add(c, add(h('div', 'hrow hhead'), h('span', 'kicker', 'HABITS'), add(h('div', 'cells'), ...days.map((d) => h('span', 'dn', 'MTWTFSS'[(new Date(`${d}T12:00`).getDay() + 6) % 7])))));
      if (!list.length) return none(c, 'no habits', 'add some in the tile’s settings');
      for (const hb of list) {
        let streak = 0;
        for (let i = 6; i >= 0 && done.has(`${days[i]} ${hb}`); i--) streak++;
        const cells = h('div', 'cells');
        days.forEach((d, i) => {
          const on = done.has(`${d} ${hb}`);
          const dot = i === 6
            ? button(`dot today${on ? ' on' : ''}`, on ? '✓' : '', () => {
              const next = new Set(done); const k = `${d} ${hb}`;
              if (next.has(k)) next.delete(k); else next.add(k);
              const keep = [...next].filter((x) => x.slice(0, 10) >= days[0]);
              save({ log: keep.join('\n') });
            })
            : h('span', `dot${on ? ' on' : ''}`);
          add(cells, dot);
        });
        add(c, add(h('div', 'hrow'), add(h('span', 'name'), h('span', null, hb), streak > 1 ? h('span', 'streak', ` 🔥${streak}`) : null), cells));
      }
    },
  });

  W.define({
    id: 'water', name: 'Water', category: 'tools', icon: 'fa-solid fa-glass-water',
    desc: 'Glasses of water today toward your goal. Tap to add one; it starts over each morning.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [{ key: 'goal', label: 'Glasses a day', type: 'number', default: 8, min: 1, max: 20 },
      { key: 'day', label: 'Day (kept automatically)', type: 'text', default: '' }, { key: 'count', label: 'Today (kept automatically)', type: 'number', default: 0, min: 0, max: 99 }],
    render(c, { props: p, act, preview }) {
      c.classList.add('w-water');
      const save = saver(preview, act);
      const today = todayKey();
      const n = p.day === today ? p.count : 0;
      add(c, head('WATER', `${n} / ${p.goal}`));
      const glasses = h('div', 'glasses');
      for (let i = 0; i < p.goal; i++) add(glasses, h('i', i < n ? 'full' : ''));
      add(c, glasses);
      add(c, add(h('div', 'btns'), button('pill', '−', () => save({ day: today, count: Math.max(0, n - 1) })),
        button(`pill accent${n >= p.goal ? ' done' : ''}`, n >= p.goal ? 'Goal reached 🎉' : '+ glass', () => save({ day: today, count: n + 1 }))));
    },
  });

  W.define({
    id: 'goal', name: 'Goal progress', category: 'tools', icon: 'fa-solid fa-flag-checkered',
    desc: 'Progress toward any goal (pages read, kilometres, savings) with + and − buttons.',
    size: { min: [3, 1], def: [5, 2], max: [16, 4] },
    props: [{ key: 'label', label: 'Goal', type: 'text', default: 'Pages read' }, { key: 'current', label: 'Current', type: 'number', default: 120, min: 0, max: 1e9 },
      { key: 'target', label: 'Target', type: 'number', default: 400, min: 1, max: 1e9 }, { key: 'step', label: 'Step', type: 'number', default: 10, min: 1, max: 1e6 },
      { key: 'unit', label: 'Unit', type: 'text', default: '' }],
    render(c, { props: p, act, preview }) {
      c.classList.add('w-goal');
      const save = saver(preview, act);
      const f = p.current / p.target;
      add(c, head(String(p.label || 'GOAL').toUpperCase(), `${Math.floor(f * 100)}%`));
      add(c, add(h('div', 'row'), button('pill', `−${p.step}`, () => save({ current: Math.max(0, p.current - p.step) })),
        add(h('div', 'mid'), bar(f, f >= 1 ? 'done' : ''), h('div', 'v', `${p.current} / ${p.target}${p.unit ? ` ${p.unit}` : ''}`)),
        button('pill accent', `+${p.step}`, () => save({ current: p.current + p.step }))));
    },
  });

  const EIGHT = ['It is certain.', 'Without a doubt.', 'You may rely on it.', 'Yes, definitely.', 'Most likely.', 'Outlook good.', 'Signs point to yes.',
    'Reply hazy, try again.', 'Ask again later.', 'Better not tell you now.', 'Cannot predict now.', 'Concentrate and ask again.',
    'Don’t count on it.', 'My reply is no.', 'My sources say no.', 'Outlook not so good.', 'Very doubtful.', 'Ship it.', 'Write a test first.', 'It works on my machine.'];
  W.define({
    id: 'magic-8', name: 'Magic 8-ball', category: 'tools', icon: 'fa-solid fa-circle',
    desc: 'Ask a yes-or-no question and tap for wisdom.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [],
    render(c, { tile, preview, rerender }) {
      c.classList.add('w-eight');
      const st = state(`eight:${tile.id}`, { a: '', at: 0 });
      const shaking = Date.now() - st.at < 700;
      add(c, add(h('div', `ball8${shaking ? ' shake' : ''}`), add(h('div', 'window'), h('span', null, shaking || !st.a ? '8' : st.a))));
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => {
        if (preview) return;
        st.a = EIGHT[Math.floor(Math.random() * EIGHT.length)];
        st.at = Date.now();
        rerender();
        setTimeout(rerender, 750);
      });
    },
  });

  // ======================================================== words and decoration

  const QUOTES = [
    ['Simplicity is prerequisite for reliability.', 'Edsger Dijkstra'], ['Talk is cheap. Show me the code.', 'Linus Torvalds'],
    ['The best way to predict the future is to invent it.', 'Alan Kay'], ['Make it work, make it right, make it fast.', 'Kent Beck'],
    ['Programs must be written for people to read.', 'Harold Abelson'], ['Done is better than perfect.', 'Sheryl Sandberg'],
    ['Stay hungry, stay foolish.', 'Stewart Brand'], ['What we know is a drop, what we don’t know is an ocean.', 'Isaac Newton'],
    ['It always seems impossible until it’s done.', 'Nelson Mandela'], ['The secret of getting ahead is getting started.', 'Mark Twain'],
    ['Well begun is half done.', 'Aristotle'], ['Nothing will work unless you do.', 'Maya Angelou'],
    ['First, solve the problem. Then, write the code.', 'John Johnson'], ['Perfection is achieved when there is nothing left to take away.', 'Antoine de Saint-Exupéry'],
    ['Every expert was once a beginner.', 'Helen Hayes'], ['Small deeds done are better than great deeds planned.', 'Peter Marshall'],
    ['Discipline is choosing between what you want now and what you want most.', 'Abraham Lincoln'], ['Focus is saying no.', 'Steve Jobs'],
    ['Code never lies, comments sometimes do.', 'Ron Jeffries'], ['Premature optimisation is the root of all evil.', 'Donald Knuth'],
    ['Act as if what you do makes a difference. It does.', 'William James'], ['Quality is not an act, it is a habit.', 'Will Durant'],
    ['The only way to go fast is to go well.', 'Robert C. Martin'], ['Be curious, not judgmental.', 'Walt Whitman'],
  ];
  W.define({
    id: 'quote', name: 'Quote', category: 'info', icon: 'fa-solid fa-quote-left',
    desc: 'A new quote every few minutes from a built-in list or your own. Tap for the next.',
    size: { min: [3, 1], def: [6, 2], max: [16, 6] },
    props: [{ key: 'minutes', label: 'Change every (minutes)', type: 'number', default: 30, min: 1, max: 1440 },
      { key: 'own', label: 'Your own (one per line, “text — author”)', type: 'textarea', default: '' }],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-quote');
      const own = lines(p.own, 200).map((l) => { const [t, a] = l.split(/\s+[—-]\s+/); return [t, a || '']; });
      const list = own.length ? own : QUOTES;
      const st = state(`quote:${tile.id}`, { bump: 0 });
      const i = (Math.floor(Date.now() / (p.minutes * 60000)) + st.bump) % list.length;
      const [text, who] = list[i];
      const q = add(h('div', 'q'), h('span', 'mark', '“'), h('span', null, text));
      W.kit.fitText(q, text, tile, { minusH: who ? 26 : 0, fill: 0.62, max: 320 });
      add(c, q);
      if (who) add(c, h('div', 'who', `— ${who}`));
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => { st.bump += 1; rerender(); });
    },
  });

  W.define({
    id: 'headline', name: 'Headline', category: 'info', icon: 'fa-solid fa-heading',
    desc: 'A big line of text in a colour or gradient: a title, a motto, a status.',
    size: { min: [2, 1], def: [6, 2], max: [16, 6] },
    props: [{ key: 'text', label: 'Text', type: 'text', default: 'Ship it.' }, { key: 'sub', label: 'Smaller line', type: 'text', default: '' },
      { key: 'style', label: 'Look', type: 'select', default: 'gradient', options: [['plain', 'Plain'], ['accent', 'Accent'], ['gradient', 'Sunset gradient'], ['ocean', 'Ocean gradient'], ['outline', 'Outline']] },
      { key: 'align', label: 'Align', type: 'select', default: 'left', options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] }],
    render(c, { props: p, tile }) {
      c.classList.add('w-headline', `hl-${p.style}`, `al-${p.align}`);
      const big = h('div', 'big', p.text || '');
      W.kit.fitText(big, p.text || '', tile, { minusH: p.sub ? 28 : 0, fill: 0.55, lh: 1.08, cw: 0.55, max: 640 });
      add(c, big);
      if (p.sub) add(c, h('div', 'dim', p.sub));
    },
  });

  W.define({
    id: 'marquee', name: 'Ticker', category: 'info', icon: 'fa-solid fa-text-width',
    desc: 'Text that scrolls across the tile like a news ticker.',
    size: { min: [3, 1], def: [8, 1], max: [16, 3] },
    props: [{ key: 'text', label: 'Text', type: 'textarea', default: 'Welcome to Xenon-Edge  ✦  Tap a tile to interact  ✦  Hold Alt+` for the page menu' },
      { key: 'speed', label: 'Speed', type: 'range', default: 40, min: 10, max: 150 }],
    render(c, { props: p }) {
      c.classList.add('w-marquee');
      const text = String(p.text || '').replace(/\n+/g, '   ✦   ');
      const track = add(h('div', 'track'), h('span', null, text), h('span', null, text));
      track.setAttribute('data-audit-scroll', '');   // moves past the edges on purpose
      track.style.animationDuration = `${Math.max(4, (text.length * 12) / p.speed)}s`;
      add(c, track);
    },
  });

  W.define({
    id: 'sticker', family: ['notes', 4], name: 'Sticker', category: 'info', icon: 'fa-regular fa-face-smile',
    desc: 'A big emoji that bobs gently: decoration with a mood.',
    size: { min: [1, 1], def: [2, 2], max: [8, 6] },
    props: [{ key: 'emoji', label: 'Emoji', type: 'text', default: '🚀' }, { key: 'caption', label: 'Caption', type: 'text', default: '' },
      { key: 'motion', label: 'Motion', type: 'select', default: 'bob', options: [['bob', 'Bob'], ['spin', 'Spin'], ['pulse', 'Pulse'], ['none', 'Still']] }],
    render(c, { props: p }) {
      c.classList.add('w-sticker');
      add(c, h('div', `emoji m-${p.motion}`, (p.emoji || '✨').slice(0, 8)));
      if (p.caption) add(c, h('div', 'dim', p.caption));
    },
  });

  W.define({
    id: 'color-block', name: 'Colour block', category: 'info', icon: 'fa-solid fa-palette',
    desc: 'A solid colour or a two-colour gradient, optionally animated: fills a gap with style.',
    size: { min: [1, 1], def: [3, 2], max: [16, 6] },
    props: [{ key: 'a', label: 'Colour', type: 'color', default: '#ff5b1e' }, { key: 'b', label: 'Second colour', type: 'color', default: '#8b5cff' },
      { key: 'kind', label: 'Fill', type: 'select', default: 'linear', options: [['solid', 'Solid'], ['linear', 'Gradient'], ['radial', 'Glow']] },
      { key: 'animate', label: 'Slowly shifting', type: 'bool', default: true }, { key: 'text', label: 'Text', type: 'text', default: '' }],
    render(c, { props: p }) {
      c.classList.add('w-block');
      c.style.background = p.kind === 'solid' ? p.a : p.kind === 'radial' ? `radial-gradient(circle at 30% 30%, ${p.b}, ${p.a})` : `linear-gradient(120deg, ${p.a}, ${p.b}, ${p.a})`;
      if (p.animate && p.kind !== 'solid') c.classList.add('shift');
      if (p.text) add(c, h('div', 'txt', p.text));
    },
  });

  W.define({
    id: 'section-label', name: 'Section label', category: 'info', icon: 'fa-solid fa-grip-lines',
    desc: 'A small heading with a rule, to group the tiles under it.',
    size: { min: [2, 1], def: [6, 1], max: [16, 1] },
    props: [{ key: 'text', label: 'Text', type: 'text', default: 'SYSTEM' }, { key: 'icon', label: 'Emoji (optional)', type: 'text', default: '' }],
    render(c, { props: p }) {
      c.classList.add('w-section');
      add(c, add(h('div', 'lab'), p.icon ? h('span', null, `${p.icon} `) : null, h('span', null, String(p.text || '').toUpperCase())), h('div', 'rule'));
    },
  });

  W.define({
    id: 'events', name: 'Upcoming', category: 'info', icon: 'fa-solid fa-calendar-plus',
    desc: 'Your dates (birthdays, launches, holidays) and the days until each, nearest first. Yearly dates repeat.',
    size: { min: [3, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'items', label: 'One per line: YYYY-MM-DD Name, or MM-DD Name for every year', type: 'textarea', default: '12-24 Christmas Eve\n01-01 New Year\n2027-03-15 Launch day' },
      { key: 'count', label: 'How many', type: 'number', default: 5, min: 1, max: 10 }],
    render(c, { props: p }) {
      c.classList.add('w-events');
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const items = lines(p.items, 50).map((l) => {
        let m = /^(\d{4})-(\d{2})-(\d{2})\s+(.+)$/.exec(l);
        if (m) return { when: new Date(+m[1], +m[2] - 1, +m[3]), name: m[4] };
        m = /^(\d{2})-(\d{2})\s+(.+)$/.exec(l);
        if (!m) return null;
        let d = new Date(today.getFullYear(), +m[1] - 1, +m[2]);
        if (d < today) d = new Date(today.getFullYear() + 1, +m[1] - 1, +m[2]);
        return { when: d, name: m[3] };
      }).filter((x) => x && x.when >= today).sort((a, b) => a.when - b.when).slice(0, p.count);
      add(c, head('UPCOMING'));
      if (!items.length) return none(c, 'nothing ahead', 'add dates in the tile’s settings');
      for (const it of items) {
        const days = Math.round((it.when - today) / 864e5);
        add(c, add(h('div', 'erow'), h('span', `days${days === 0 ? ' today' : ''}`, days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`),
          h('span', 'name', it.name), h('span', 'dim', K.dateText(it.when, { day: 'numeric', month: 'short' }))));
      }
    },
  });

  const TIPS = [
    ['Ctrl+R in a terminal', 'searches your command history as you type.'], ['cd -', 'jumps back to the folder you were just in.'],
    ['!!', 'repeats the last command; sudo !! runs it as root.'], ['Super+V (GNOME)', 'opens the notification list and calendar.'],
    ['Alt+` (Xenon-Edge)', 'switches the panel between desktop and dashboard; hold it for the page menu.'],
    ['journalctl -b -p err', 'shows the errors from this boot.'], ['xdg-open file', 'opens anything with its default app.'],
    ['Ctrl+Alt+T', 'opens a terminal on Ubuntu.'], ['htop', 'shows processes; F6 sorts, F9 sends a signal.'],
    ['tldr command', 'shows short examples instead of the full man page.'], ['Super+Shift+arrows', 'moves a window to another monitor.'],
    ['du -sh * | sort -h', 'lists folder sizes, biggest last.'], ['Ctrl+Shift+V in terminals', 'pastes; Ctrl+V does not.'],
    ['git switch -', 'goes back to the previous branch.'], ['systemctl --user', 'manages services that run as you, like the Xenon-Edge agent.'],
    ['Long-press a dashboard tile in the editor', 'and drag it; the corners resize it.'], ['edgeline watch sensors', 'prints the live readings the dashboard uses.'],
  ];
  W.define({
    id: 'tip', name: 'Tip of the day', category: 'info', icon: 'fa-solid fa-lightbulb',
    desc: 'A Linux, GNOME or Xenon-Edge tip, a new one each day. Tap for another.',
    size: { min: [3, 1], def: [5, 2], max: [16, 4] },
    props: [],
    render(c, { tile, rerender }) {
      c.classList.add('w-tip');
      const st = state(`tip:${tile.id}`, { bump: 0 });
      const day = Math.floor(Date.now() / 864e5);
      const [k, v] = TIPS[(day + st.bump) % TIPS.length];
      add(c, head('TIP OF THE DAY', '💡'));
      const tt = add(h('div', 'tipt'), h('span', 'k', k), h('span', null, ` ${v}`));
      W.kit.fitText(tt, `${k} ${v}`, tile, { minusH: 32, fill: 0.62, max: 160, share: 0.85 });
      add(c, tt);
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => { st.bump += 1; rerender(); });
    },
  });

  // ================================================================= web feeds

  // The kit's: a skeleton while waiting, Try again on failure, a stale chip
  // when the last refresh failed but older data is still shown.
  const withFeed = (c, extra, name, params, draw) => K.withFeed(c, extra, name, params, draw);
  const money = (v, cur) => {
    try { return new Intl.NumberFormat(K.locale(), { style: 'currency', currency: cur.toUpperCase(), maximumFractionDigits: v < 1 ? 4 : v < 100 ? 2 : 0 }).format(v); } catch { return `${v} ${cur}`; }
  };

  W.define({
    id: 'currency', name: 'Exchange rates', category: 'web', icon: 'fa-solid fa-money-bill-transfer',
    desc: 'Today’s rates from the European Central Bank (via Frankfurter, no account).',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'base', label: 'From', type: 'text', default: 'EUR' }, { key: 'to', label: 'To (codes, comma separated)', type: 'text', default: 'USD, RON, GBP, CHF' },
      { key: 'amount', label: 'Amount', type: 'number', default: 1, min: 0, max: 1e9 }],
    render(c, { props: p, extra }) {
      c.classList.add('w-rows', 'w-fx');
      const base = String(p.base || 'EUR').toUpperCase();
      add(c, head(`${p.amount} ${base}`, ''));
      withFeed(c, extra, 'currency', { base, to: p.to }, (f) => {
        c.querySelector('.head').append(h('span', 'meta', f.date));
        for (const [cur, r] of Object.entries(f.rates || {}))
          add(c, add(h('div', 'mrow'), h('span', 'kicker', cur), h('span', 'v big', money(r * p.amount, cur))));
      });
    },
  });

  W.define({
    id: 'crypto', family: ['markets', 6], name: 'Crypto prices', category: 'web', icon: 'fa-brands fa-bitcoin',
    desc: 'Coin prices and the 24-hour change, from CoinGecko (no account). Every 5 minutes.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'coins', label: 'Coins (CoinGecko ids)', type: 'text', default: 'bitcoin, ethereum, solana' },
      { key: 'vs', label: 'Currency', type: 'select', default: 'usd', options: [['usd', 'USD'], ['eur', 'EUR'], ['gbp', 'GBP'], ['ron', 'RON']] }],
    render(c, { props: p, extra }) {
      c.classList.add('w-rows', 'w-crypto');
      add(c, head('CRYPTO', String(p.vs).toUpperCase()));
      withFeed(c, extra, 'crypto', { coins: p.coins, vs: p.vs }, (f) => {
        for (const coin of f.coins || []) {
          const up = coin.change >= 0;
          add(c, add(h('div', 'mrow'), h('span', 'kicker', coin.id.toUpperCase().slice(0, 10)), h('span', 'v big', money(coin.price, f.vs)),
            h('span', `chg ${up ? 'up' : 'down'}`, `${up ? '▲' : '▼'} ${Math.abs(coin.change || 0).toFixed(1)}%`)));
        }
      });
    },
  });

  const AQI = [[20, 'Good', 'ok'], [40, 'Fair', 'ok'], [60, 'Moderate', 'warn'], [80, 'Poor', 'warn'], [100, 'Very poor', 'hot'], [1e9, 'Extremely poor', 'hot']];
  W.define({
    id: 'air-quality', family: ['weather', 5], name: 'Air quality', category: 'web', icon: 'fa-solid fa-smog',
    desc: 'The European air quality index, PM2.5 and PM10 for a city, from Open-Meteo.',
    size: { min: [2, 2], def: [4, 2], max: [10, 6] },
    props: [{ key: 'city', label: 'City', type: 'text', default: 'Bucharest' }],
    render(c, { props: p, extra, tile }) {
      c.classList.add('w-air');
      add(c, head('AIR', String(p.city || '').toUpperCase()));
      withFeed(c, extra, 'air', { city: p.city }, (f) => {
        const [, label, tn] = AQI.find(([max]) => f.european_aqi <= max) || AQI[0];
        add(c, add(h('div', 'aq'), h('span', `idx ${tn}`, Math.round(f.european_aqi)), add(h('span', 'desc'), h('span', null, label), h('span', 'dim', 'European AQI'))));
        // A big tile: each pollutant against the WHO daily guideline (the
        // bar's middle), amber past it, instead of one line of numbers.
        if (tile && tile.h >= 3 && tile.w >= 4) {
          const bars = h('div', 'aq-bars');
          for (const [name, v, who] of [['PM2.5', f.pm2_5, 15], ['PM10', f.pm10, 45], ['O₃', f.ozone, 100]]) {
            if (v == null) continue;
            const fill = Object.assign(h('div', 'aq-fill'), { style: `width:${Math.round(Math.min(1, v / (who * 2)) * 100)}%` });
            add(bars, add(h('div', `aq-row${v > who ? ' over' : ''}`), h('span', 'aq-n', name), add(h('div', 'aq-track'), fill, h('i', 'aq-mark')),
              h('span', 'aq-v', `${v.toFixed(0)} µg/m³`)));
          }
          add(c, bars);
          return;
        }
        add(c, add(h('div', 'parts'), h('span', null, `PM2.5 ${f.pm2_5 != null ? f.pm2_5.toFixed(0) : '—'}`), h('span', null, `PM10 ${f.pm10 != null ? f.pm10.toFixed(0) : '—'}`),
          h('span', null, `O₃ ${f.ozone != null ? f.ozone.toFixed(0) : '—'}`), h('span', 'dim', 'µg/m³')));
      });
    },
  });

  W.define({
    id: 'sun-times', family: ['day', 3], name: 'Sunrise and sunset', category: 'time', icon: 'fa-solid fa-sun',
    desc: 'Sunrise, sunset and day length for a city, with the sun on its arc right now.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [{ key: 'city', label: 'City', type: 'text', default: 'Bucharest' }],
    render(c, { props: p, extra }) {
      c.classList.add('w-sun');
      add(c, head('SUN', String(p.city || '').toUpperCase()));
      withFeed(c, extra, 'sun', { city: p.city }, (f) => {
        const d = f.days[0];
        // Times are local to the city; compare on the city's clock.
        const nowCity = new Date(Date.now() + (f.utcOffset || 0) * 1000).toISOString().slice(0, 16);
        const toMin = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);
        const rise = toMin(d.sunrise), set = toMin(d.sunset), now = toMin(nowCity);
        const fr = Math.max(0, Math.min(1, (now - rise) / (set - rise)));
        const up = now >= rise && now <= set;
        const s = svg('svg', { viewBox: '0 0 200 70', class: 'arc' });
        s.append(svg('path', { d: 'M10,64 Q100,-40 190,64', class: 'path' }), svg('line', { x1: 0, y1: 64, x2: 200, y2: 64, class: 'horizon' }));
        const x = (1 - fr) * (1 - fr) * 10 + 2 * (1 - fr) * fr * 100 + fr * fr * 190;
        const y = (1 - fr) * (1 - fr) * 64 + 2 * (1 - fr) * fr * -40 + fr * fr * 64;
        s.append(svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 7, class: `sunball${up ? '' : ' down'}` }));
        add(c, add(h('div', 'arcbox'), s));
        const hm = (sec) => `${Math.floor(sec / 3600)}h ${pad(Math.round((sec % 3600) / 60))}m`;
        add(c, add(h('div', 'times'), h('span', null, `↑ ${d.sunrise.slice(11)}`), h('span', 'dim', hm(d.daylight)), h('span', null, `↓ ${d.sunset.slice(11)}`)));
      });
    },
  });

  W.define({
    id: 'github-repo', name: 'GitHub repository', category: 'web', icon: 'fa-brands fa-github',
    desc: 'Stars, forks, open issues and the last push of a public repository.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    props: [{ key: 'repo', label: 'Repository (owner/name)', type: 'text', default: 'bogdancstrike/xenon-edge' }],
    render(c, { props: p, extra }) {
      c.classList.add('w-gh');
      withFeed(c, extra, 'github', { repo: p.repo }, (f) => {
        add(c, head(f.name.toUpperCase(), f.lang ? f.lang.toUpperCase() : ''));
        if (f.desc) add(c, h('div', 'dim desc', f.desc));
        // 12,843 becomes 12.8k (the exact count is the title): four numbers share one row.
        const count = (n) => { const v = Number(n) || 0; return v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1)}k` : String(n); };
        const cell = (text, label, exact) => { const el = add(h('div', 'cell'), h('b', null, text), h('span', 'kicker', label)); if (exact !== undefined) el.title = `${exact} ${label.toLowerCase()}`; return el; };
        add(c, add(h('div', 'nums'), cell(`★ ${count(f.stars)}`, 'STARS', f.stars),
          cell(count(f.forks), 'FORKS', f.forks), cell(count(f.issues), 'ISSUES', f.issues),
          add(h('div', 'cell'), h('b', null, K.agoText(Date.parse(f.pushed))), h('span', 'kicker', 'PUSHED'))));
      });
    },
  });

  W.define({
    id: 'hacker-news', name: 'Hacker News', category: 'web', icon: 'fa-brands fa-hacker-news',
    desc: 'The top stories right now, with points and comments.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [{ key: 'count', label: 'Stories', type: 'number', default: 6, min: 1, max: 10 }],
    render(c, { props: p, extra }) {
      c.classList.add('w-hn');
      add(c, head('HACKER NEWS', 'TOP'));
      withFeed(c, extra, 'hn', { count: p.count }, (f) => {
        const box = h('div', 'stories');
        add(c, box);
        box.style.setProperty('--n', String(Math.max(1, f.items.length)));
        f.items.forEach((it, i) => add(box, add(h('div', 'story'), h('span', 'rank', i + 1), add(h('span', 'body'), h('span', 'title', it.title), h('span', 'dim', ` ${it.score} pts · ${it.comments} comments`)))));
      });
    },
  });

  W.define({
    id: 'on-this-day', name: 'On this day', category: 'web', icon: 'fa-solid fa-landmark',
    desc: 'Something that happened on this date in history, from Wikipedia. Tap for another.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [],
    render(c, { extra, tile, rerender }) {
      c.classList.add('w-otd');
      const st = state(`otd:${tile.id}`, { i: 0 });
      withFeed(c, extra, 'onthisday', {}, (f) => {
        const ev = f.events[st.i % Math.max(1, f.events.length)];
        if (!ev) return none(c, 'nothing today');
        add(c, head('ON THIS DAY', String(ev.year)));
        const txt = h('div', 'txt', ev.text);
        W.kit.fitText(txt, ev.text, tile, { minusH: 30, fill: 0.6, max: 90, share: 0.92 });
        add(c, txt);
        c.setAttribute('role', 'button');
        c.addEventListener('click', () => { st.i += 1; rerender(); });
        return c;
      });
    },
  });

  W.define({
    id: 'dad-joke', name: 'Dad joke', category: 'web', icon: 'fa-solid fa-face-grin-squint-tears',
    desc: 'A fresh groaner every half hour, from icanhazdadjoke.',
    size: { min: [3, 2], def: [5, 2], max: [16, 6] },
    props: [],
    render(c, { extra }) {
      c.classList.add('w-quote', 'w-joke');
      withFeed(c, extra, 'joke', {}, (f) => add(c, add(h('div', 'q'), h('span', 'mark', '😄'), h('span', null, f.text))));
    },
  });

  W.define({
    id: 'nasa-apod', name: 'Picture of the day', category: 'web', icon: 'fa-solid fa-user-astronaut',
    desc: 'NASA’s astronomy picture of the day, or Wikimedia Commons’ when NASA does not answer.',
    size: { min: [3, 2], def: [6, 4], max: [16, 6] },
    props: [{ key: 'caption', label: 'Title', type: 'bool', default: true }],
    render(c, { props: p, extra }) {
      c.classList.add('w-image', 'w-apod');
      withFeed(c, extra, 'apod', {}, (f) => {
        if (!f.image) return none(c, f.title || 'no picture today', 'today’s entry is a video');
        const img = h('img');
        img.src = f.image;
        add(c, img);
        if (p.caption) add(c, h('div', 'caption', `${f.title}${f.source ? ` · ${f.source}` : ''}`));
        return c;
      });
    },
  });

  W.define({
    id: 'ping', name: 'HTTPS response time', category: 'web', icon: 'fa-solid fa-satellite-dish',
    desc: 'Time until a site answers an HTTPS HEAD request, including error responses. Checked every minute.',
    size: { min: [2, 1], def: [3, 2], max: [8, 4] },
    props: [{ key: 'host', label: 'Host', type: 'text', default: 'github.com' }],
    render(c, { props: p, extra }) {
      c.classList.add('w-bignum', 'w-ping');
      add(c, h('div', 'kicker', String(p.host || '').toUpperCase()));
      withFeed(c, extra, 'ping', { host: p.host }, (f) => {
        add(c, add(h('div', `n ${f.up ? (f.ms > 600 ? 'warn' : 'ok') : 'hot'}`), h('span', null, f.up ? f.ms : 'down'), f.up ? h('span', 'unit', 'ms') : null));
        // What is timed: one HTTPS request, not an ICMP ping.
        add(c, h('div', 'dim small', f.up ? `HTTPS request · HTTP ${f.status}` : f.error));
        return c;
      });
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
