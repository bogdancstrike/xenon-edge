// Xenon-Edge widgets (widgets-web2). SPDX-License-Identifier: GPL-3.0-or-later
//
// More for the Web & feeds category: DEV articles for a tag, live sports
// scores and a football league table (ESPN), news headlines from a chosen
// outlet, a rain radar loop (RainViewer over CARTO), new GitHub repositories
// gaining stars, xkcd, fediverse trends, tonight's TV (TVmaze), Formula 1
// standings and the next race (jolpica), and trending books (Open Library).
// Every byte comes through the mw_* feeds in feeds-mediaweb.js; nothing here
// touches the network. A tap on a row opens it in the browser.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, none, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'web')) W.CATEGORIES.push({ id: 'web', label: 'Web & feeds', icon: 'fa-solid fa-globe' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 50);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  const headPx = (d) => clamp(0.62 * d.fs, 12, 18) * 1.35 + d.gap;
  // Appends a child and returns it (the kit's add returns the parent).
  const put = (parent, el) => { parent.append(el); return el; };
  function hue(str) { let x = 7; for (const ch of String(str || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; }
  const initial = (s) => (String(s || '').replace(/^(the|a|an)\s+/i, '').trim().charAt(0) || '·').toUpperCase();
  // 1234 → 1.2k, 2500000 → 2.5M.
  function num(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
    if (v >= 1e4) return `${Math.round(v / 1e3)}k`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
    return String(Math.round(v));
  }
  function ago(t) {
    if (!(t > 0)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    const dd = Math.floor(s / 86400);
    return dd < 30 ? `${dd}d ago` : K.dateText(new Date(t), { day: 'numeric', month: 'short' });
  }
  const hm = (t) => K.timeText(new Date(t), { hour: 'numeric', minute: '2-digit' });
  function dayTime(t) {
    const d = new Date(t), now = new Date();
    const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    if (days === 0) return hm(t);
    if (days === 1) return `Tomorrow ${hm(t)}`;
    if (days === -1) return `Yesterday ${hm(t)}`;
    return `${K.dateText(d, { weekday: 'short', day: 'numeric', month: 'short' })} ${hm(t)}`;
  }
  // The local date as YYYY-MM-DD.
  function localDate(t = Date.now()) {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // A head row: kicker, then an optional SAMPLE badge and a meta on the right.
  function top(c, kicker, meta, sample, extraEl) {
    const e = head(String(kicker || '').toUpperCase(), null);
    const right = add(h('span', 'w2-hr'), sample ? h('span', 'w2-sample', 'SAMPLE') : null, meta ? h('span', 'meta', meta) : null, extraEl || null);
    e.append(right);
    c.append(e);
    return e;
  }
  // Feed data, with a sample in the editor's preview until the answer comes.
  function withData(c, ctx, name, params, sample, draw, rows = 3, failText = 'Not available') {
    const extra = ctx.extra || {};
    const f = typeof extra.feed === 'function' ? extra.feed(name, params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    return K.withFeed(c, extra, name, params, (x) => draw(x, false), { rows, failText });
  }
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  // A press target that opens url (a plain box when there is none).
  function linkRow(cls, url, open) {
    return url ? button(cls, null, () => open(url)) : h('div', cls);
  }
  // A grid of cells that never shows a cut row: how many columns and rows of
  // at least minW x minH fit in w x hgt, for up to n items.
  function fit(n, w, hgt, minW, minH, maxCols = 4) {
    let cols = clamp(Math.floor(w / minW), 1, maxCols);
    const rows = clamp(Math.floor(hgt / minH), 1, 30);
    cols = clamp(Math.min(cols, Math.ceil(n / rows) || 1), 1, maxCols);
    const r = clamp(Math.min(rows, Math.ceil(n / cols)), 1, 30);
    return { cols, rows: r, shown: Math.min(n, cols * r), cellH: hgt / r, cellW: w / cols };
  }
  // Covers or posters on shelves: the rows (1..maxRows) that show the most
  // picture for n items, each cover aspect (h / w) tall with textH below.
  function shelfFit(n, w, hgt, gap, textH, aspect, maxRows, minW = 70) {
    let best = null;
    for (let rows = 1; rows <= maxRows; rows++) {
      const cellH = (hgt - gap * (rows - 1)) / rows;
      const ph = cellH - textH;
      if (ph < 60) break;
      const pw = Math.max(ph / aspect, minW);
      const cols = clamp(Math.floor((w + gap) / (pw + gap)), 1, 16);
      const shown = Math.min(n, cols * rows);
      const used = Math.ceil(shown / cols);
      if (used < rows) break;   // a row would stay empty
      const score = shown * ph * Math.min(pw, w / cols);
      if (!best || score > best.score) best = { cols, rows, shown, cellH, cellW: w / cols, score };
    }
    return best;
  }
  // A list box laid out as a cols x rows grid, with fonts from the row height.
  function listBox(parent, cls, g, base = 0.3) {
    const box = put(parent, h('div', `w2-list ${cls}`));
    box.style.setProperty('--c', String(g.cols));
    box.style.setProperty('--n', String(g.rows));
    box.style.setProperty('--t', `${clamp(g.cellH * base, 13, 34).toFixed(1)}px`);
    box.style.setProperty('--m', `${clamp(g.cellH * base * 0.72, 12, 22).toFixed(1)}px`);
    return box;
  }
  function img(src, cls) {
    const im = h('img', cls);
    im.alt = '';
    im.draggable = false;
    im.src = src;
    return im;
  }
  // A cover made from a title when there is no picture.
  function faux(cls, seed) {
    const e = add(h('div', `${cls} w2-faux`), h('span', 'w2-faux-l', initial(seed)));
    const hh = hue(seed);
    e.style.setProperty('--h1', `hsl(${hh} 55% 44%)`);
    e.style.setProperty('--h2', `hsl(${(hh + 40) % 360} 62% 22%)`);
    return e;
  }
  const picOf = (src, cls, seed) => (/^data:image\//.test(src || '') ? img(src, cls) : faux(cls, seed));
  // The rest of the list did not fit: say how many more.
  const moreText = (all, shown, d) => (all > shown && (!d || d.TW > 560) ? `+${all - shown} more` : '');

  // ========================================================= DEV articles

  const SAMPLE_DEV = {
    tag: 'javascript', days: 7, items: [
      ['A gentle guide to streams you will actually use', 'Mira Okafor', 412, 38, 9],
      ['I rewrote our build in a weekend: here is what broke', 'Tomás Lind', 289, 61, 7],
      ['Ten small CSS tricks for calmer dashboards', 'Ada Brightwater', 240, 22, 5],
      ['Why your fetch retries make outages worse', 'Kenji Haruno', 198, 44, 6],
      ['Shipping a side project with zero dependencies', 'Lena Voss', 176, 19, 8],
      ['Testing time: fake clocks without tears', 'Ravi Menon', 133, 12, 6],
      ['What I learned from 1,000 code reviews', 'Ingrid Sol', 121, 30, 11],
      ['Signals, explained with a coffee machine', 'Pablo Reyes', 97, 9, 4],
    ].map(([title, author, reactions, comments, minutes], i) => ({ title, author, reactions, comments, minutes, tags: ['javascript'], at: Date.now() - (i + 1) * 9e6, url: '' })),
  };
  const PERIODS = { 1: 'today', 7: 'this week', 30: 'this month', 365: 'this year' };

  W.define({
    id: 'devto-articles', rows: '.w2-list', name: 'DEV articles', category: 'web', icon: 'fa-brands fa-dev',
    desc: 'The most liked DEV Community articles for a tag, with reactions, comments and reading time. Tap one to read it.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'tag', label: 'Tag (one word, empty: every tag)', type: 'text', default: 'javascript', placeholder: 'javascript, rust, webdev, ai' },
      { key: 'days', label: 'Top of', type: 'select', default: '7', options: [['1', 'Today'], ['7', 'This week'], ['30', 'This month'], ['365', 'This year']] },
      { key: 'count', label: 'Articles', type: 'number', default: 10, min: 1, max: 20 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-devto-articles');
      const params = { tag: String(p.tag || '').trim().toLowerCase(), days: Number(p.days) || 7, count: Number(p.count) || 10 };
      return withData(c, ctx, 'mw_devto', params, () => SAMPLE_DEV, (f, sample) => {
        const items = f.items || [];
        const g = fit(items.length, d.IW, d.IH - headPx(d), 480, clamp(d.fs * 1.9, 48, 96), 3);
        top(c, f.tag ? `DEV · #${f.tag}` : 'DEV', [`Top ${PERIODS[f.days] || 'this week'}`, moreText(items.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'No articles', `Nothing tagged #${f.tag || 'that'} ${PERIODS[f.days] || 'this week'}.`);
        const box = listBox(c, 'w2-dev', g, 0.34);
        items.slice(0, g.shown).forEach((it, i) => {
          const row = put(box, linkRow('w2-row', it.url, open));
          add(row, h('span', 'w2-rank', String(i + 1)));
          add(row, add(h('div', 'w2-txt'), h('div', `w2-title${g.cellH > 92 ? ' two' : ''}`, it.title),
            h('div', 'w2-sub', [it.author, it.minutes ? `${it.minutes} min read` : '', ago(it.at)].filter(Boolean).join(' · '))));
          add(row, add(h('div', 'w2-stats'),
            add(h('span', 'w2-stat hot'), icon('fa-solid fa-heart'), h('span', null, num(it.reactions))),
            g.cellW > 420 ? add(h('span', 'w2-stat'), icon('fa-regular fa-comment'), h('span', null, num(it.comments))) : null));
        });
        return c;
      }, 4, 'DEV is not answering');
    },
  });

  // ========================================================== live scores

  const LEAGUE_OPTS = [['nba', 'NBA'], ['wnba', 'WNBA'], ['ncaab', 'NCAA basketball'], ['nfl', 'NFL'], ['ncaaf', 'College football'], ['mlb', 'MLB'], ['nhl', 'NHL'],
    ['epl', 'Premier League'], ['laliga', 'LaLiga'], ['bundesliga', 'Bundesliga'], ['seriea', 'Serie A'], ['ligue1', 'Ligue 1'], ['eredivisie', 'Eredivisie'],
    ['primeira', 'Primeira Liga'], ['mls', 'MLS'], ['ucl', 'Champions League'], ['uel', 'Europa League'], ['championship', 'Championship'], ['romania', 'SuperLiga']];
  const SOCCER_OPTS = LEAGUE_OPTS.filter(([k]) => ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1', 'eredivisie', 'primeira', 'mls', 'championship', 'romania'].includes(k));
  const team = (abbr, name, color, score, winner) => ({ abbr, name, full: name, score, color, alt: '#ffffff', record: '', winner });
  const SAMPLE_SCORES = () => ({
    league: 'NBA', key: 'nba', events: [
      { id: 's1', at: Date.now() - 5400e3, state: 'in', detail: '3rd 4:12', clock: '4:12', home: team('NRT', 'Northport', '#1d6fb8', '78', false), away: team('HBR', 'Harbor City', '#c8102e', '81', false), venue: '', tv: '' },
      { id: 's2', at: Date.now() - 9000e3, state: 'post', detail: 'Final', clock: '', home: team('LKS', 'Lakeside', '#5b2b82', '112', true), away: team('MSA', 'Mesa', '#e56020', '104', false), venue: '', tv: '' },
      { id: 's3', at: Date.now() + 3600e3, state: 'pre', detail: '', clock: '', home: team('RVR', 'Riverton', '#007a33', '0', false), away: team('CAP', 'Capitol', '#002b5c', '0', false), venue: '', tv: '' },
      { id: 's4', at: Date.now() + 7200e3, state: 'pre', detail: '', clock: '', home: team('SUM', 'Summit', '#f2a900', '0', false), away: team('BAY', 'Bayview', '#00788c', '0', false), venue: '', tv: '' },
    ],
  });
  // A team colour that reads on the dark card.
  function teamColor(t) {
    const c = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '';
    if (!c) return `hsl(${hue(t.abbr)} 50% 45%)`;
    const v = parseInt(c.slice(1), 16), lum = 0.2126 * (v >> 16) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255);
    return lum < 40 && /^#[0-9a-f]{6}$/i.test(t.alt || '') ? t.alt : c;
  }

  W.define({
    id: 'live-scores', rows: '.w2-list', name: 'Live scores', category: 'web', icon: 'fa-solid fa-ranking-star',
    desc: 'Today\'s games for a league from ESPN: live scores and clocks first, then results and start times in your time zone.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'league', label: 'League', type: 'select', default: 'nba', options: LEAGUE_OPTS },
      { key: 'follow', label: 'Your team (short name, empty: none)', type: 'text', default: '', placeholder: 'BOS, Arsenal' },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-live-scores');
      const follow = String(p.follow || '').trim().toLowerCase();
      return withData(c, ctx, 'mw_scores', { league: p.league || 'nba' }, SAMPLE_SCORES, (f, sample) => {
        let ev = (f.events || []).slice();
        const mine = (e) => follow && [e.home, e.away].some((t) => [t.abbr, t.name, t.full].some((x) => String(x || '').toLowerCase() === follow));
        if (follow) ev.sort((a, b) => (mine(b) ? 1 : 0) - (mine(a) ? 1 : 0));
        const live = ev.filter((e) => e.state === 'in').length;
        const avail = d.IH - headPx(d);
        const g = fit(ev.length, d.IW, avail, clamp(d.fs * 5.6, 190, 360), clamp(d.fs * 2.4, 74, 170), 8);
        top(c, f.league || 'SCORES', [live ? `${live} live` : `${ev.length} game${ev.length === 1 ? '' : 's'}`, moreText(ev.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!ev.length) return none(c, 'No games today', `${f.league || 'This league'} has nothing on the schedule.`);
        const box = listBox(c, 'w2-games', g, 0.2);
        box.style.setProperty('--t', `${clamp(g.cellH * 0.2, 13, 40).toFixed(1)}px`);
        ev = ev.slice(0, g.shown);
        for (const e of ev) {
          const wideCard = g.cellW > g.cellH * 3.2 && g.cellW > 520;
          const bigCard = wideCard && g.cellH > 240;
          const cardEl = put(box, linkRow(`w2-game ${e.state}${mine(e) ? ' mine' : ''}${wideCard ? ' wide' : ''}${bigCard ? ' big' : ''}`, e.url || '', open));
          if (wideCard) cardEl.style.fontSize = `${clamp(Math.min(g.cellH * 0.2, g.cellW * 0.03), 13, 60).toFixed(1)}px`;
          const side = (t, other) => {
            const lose = e.state === 'post' && !t.winner && other.winner;
            const row = h('div', `w2-team${lose ? ' lose' : ''}${t.winner ? ' win' : ''}`);
            const chip = put(row, h('span', 'w2-chip', String(t.abbr || '').slice(0, 4)));
            chip.style.setProperty('--tc', teamColor(t));
            add(row, h('span', 'w2-tname', g.cellW > 260 ? t.name || t.full : t.abbr));
            if (e.state !== 'pre') add(row, h('span', 'w2-score', String(t.score)));
            return row;
          };
          if (wideCard) {
            // A scoreboard across: away on the left, home on the right, the
            // state in the middle.
            const homeEl = side(e.home, e.away);
            homeEl.classList.add('home');
            add(cardEl, side(e.away, e.home));
            const mid = put(cardEl, h('div', 'w2-gmid'));
            if (e.state === 'pre') add(mid, h('div', 'w2-gbig', hm(e.at)), h('div', 'w2-gsm', [dayTime(e.at) !== hm(e.at) ? dayTime(e.at).replace(` ${hm(e.at)}`, '') : 'Today', e.tv].filter(Boolean).join(' · ')));
            else add(mid, add(h('div', `w2-gsm${e.state === 'in' ? ' live' : ''}`), e.state === 'in' ? h('span', 'w2-live') : null, h('span', null, e.state === 'in' ? e.detail || 'Live' : /final/i.test(e.detail || '') ? e.detail : 'Final')));
            if (e.venue && g.cellH > 90) add(mid, h('div', 'w2-gsm venue', e.venue));
            add(cardEl, homeEl);
            continue;
          }
          add(cardEl, side(e.away, e.home), side(e.home, e.away));
          const st = put(cardEl, h('div', 'w2-gst'));
          if (e.state === 'in') add(st, h('span', 'w2-live'), h('span', null, e.detail || 'Live'));
          else if (e.state === 'post') add(st, h('span', null, /final/i.test(e.detail || '') ? e.detail : 'Final'));
          else add(st, h('span', null, dayTime(e.at)), e.tv && g.cellW > 240 ? h('span', 'w2-tv', e.tv) : null);
        }
        return c;
      }, 3, 'Scores are not available');
    },
  });

  // ========================================================= league table

  const SAMPLE_TABLE = () => ({
    league: 'Sample League', season: '2026-27',
    entries: ['Northport', 'Harbor City', 'Riverton', 'Lakeside', 'Summit', 'Bayview', 'Capitol', 'Mesa', 'Oakridge', 'Westfield', 'Pinecrest', 'Fairhaven', 'Stonebridge', 'Elmstead', 'Kingsway', 'Ashford', 'Millbrook', 'Glenmoor', 'Redcliff', 'Thornbury']
      .map((t, i) => {
        const played = 14, won = Math.max(0, 10 - Math.floor(i / 2)), drawn = (i * 3) % 5, lost = Math.max(0, played - won - drawn);
        return { rank: i + 1, team: t, abbr: t.slice(0, 3).toUpperCase(), played, won, drawn, lost, gd: 18 - i * 2, points: won * 3 + drawn,
          note: i < 4 ? { color: '#81D6AC', text: 'Champions League' } : i < 6 ? { color: '#B2D3F3', text: 'Europa League' } : i > 16 ? { color: '#FF7F84', text: 'Relegation' } : null };
      }),
  });

  W.define({
    id: 'league-table', rows: '.w2-list', name: 'League table', category: 'web', icon: 'fa-solid fa-table-list',
    desc: 'The standings of a football league from ESPN: points, goal difference and record, with European and relegation places marked.',
    size: { min: [3, 2], def: [4, 4], max: [16, 6] },
    props: [
      { key: 'league', label: 'League', type: 'select', default: 'epl', options: SOCCER_OPTS },
      { key: 'follow', label: 'Your team (name, empty: none)', type: 'text', default: '', placeholder: 'Arsenal' },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile);
      c.classList.add('w-league-table');
      const follow = String(p.follow || '').trim().toLowerCase();
      return withData(c, ctx, 'mw_table', { league: p.league || 'epl' }, SAMPLE_TABLE, (f, sample) => {
        const all = f.entries || [];
        top(c, f.league || 'TABLE', f.season || '', sample);
        if (!all.length) return none(c, 'No table yet', 'The season has not started.');
        const avail = d.IH - headPx(d);
        const rowMin = clamp(d.fs * 0.95, 22, 46);
        const per = Math.max(1, Math.floor(avail / rowMin) - 1);
        // Two tables side by side when the tile is wide and one would not hold them all.
        const twin = all.length > per && d.IW > 1000;
        const cols = twin ? 2 : 1;
        const colW = (d.IW - (twin ? d.gap * 3 : 0)) / cols;
        const rows = Math.min(per, Math.ceil(all.length / cols));
        const rowH = avail / (rows + 1);
        // The columns are as wide as the text is large, so which of them show
        // is counted in em of the table's font (26.9 em holds them all with a
        // readable name; without W D L 22.5, and so on). A tall, narrow tile
        // has a large font by its rows: there the font comes down, to 16 px
        // at the least, before a column goes; then the next set of columns
        // gets the largest font it fits at. The team names are never left
        // with a letter each.
        const tRow = clamp(rowH * 0.52, 12, 30);
        const least = Math.min(tRow, 16);
        let t = least, sh = { wdl: false, pl: false, gd: false, name: false };
        for (const [em, set] of [[26.9, { wdl: true, pl: true, gd: true, name: true }], [22.5, { pl: true, gd: true, name: true }], [18.75, { gd: true, name: true }], [15.6, { name: true }]]) {
          const f = Math.min(tRow, colW / em);
          if (f >= least) { t = f; sh = { ...sh, ...set }; break; }
        }
        const isMine = (e) => follow && [e.team, e.abbr].some((x) => String(x || '').toLowerCase() === follow);
        const wrap = put(c, h('div', `w2-tables${twin ? ' twin' : ''}`));
        wrap.style.setProperty('--t', `${t.toFixed(1)}px`);
        for (let k = 0; k < cols; k++) {
          let slice = all.slice(k * rows, (k + 1) * rows);
          // The followed team stays in view: it takes the last row when it would be cut.
          if (k === cols - 1 && follow && !all.slice(0, (k + 1) * rows).some(isMine)) {
            const m = all.find(isMine);
            if (m) slice = slice.slice(0, -1).concat([m]);
          }
          const tbl = put(wrap, h('div', 'w2-list w2-table'));
          tbl.style.setProperty('--n', String(rows + 1));
          const cells = (cls, a) => add(h('div', cls), h('span', 'w2-tr', a[0]), h('span', 'w2-tbar'), h('span', 'w2-tt', a[1]),
            sh.pl ? h('span', 'w2-tn', a[2]) : null, sh.wdl ? h('span', 'w2-tn', a[3]) : null, sh.wdl ? h('span', 'w2-tn', a[4]) : null,
            sh.wdl ? h('span', 'w2-tn', a[5]) : null, sh.gd ? h('span', 'w2-tn', a[6]) : null, h('span', 'w2-tn w2-pts', a[7]));
          add(tbl, cells('w2-trow w2-thead', ['#', 'Team', 'P', 'W', 'D', 'L', 'GD', 'Pts']));
          for (const e of slice) {
            const row = put(tbl, cells(`w2-trow${isMine(e) ? ' mine' : ''}`, [String(e.rank), sh.name ? e.team : e.abbr || e.team, String(e.played), String(e.won), String(e.drawn), String(e.lost),
              `${e.gd > 0 ? '+' : ''}${e.gd}`, String(e.points)]));
            if (e.note && /^#[0-9a-f]{6}$/i.test(e.note.color || '')) row.style.setProperty('--nc', e.note.color);
          }
        }
        return c;
      }, 6, 'The table is not available');
    },
  });

  // ======================================================= news headlines

  const OUTLET_OPTS = [['bbc', 'BBC News'], ['bbc-world', 'BBC World'], ['bbc-tech', 'BBC Technology'], ['bbc-science', 'BBC Science'], ['guardian', 'The Guardian'],
    ['guardian-tech', 'Guardian Tech'], ['npr', 'NPR'], ['nyt', 'The New York Times'], ['aljazeera', 'Al Jazeera'], ['dw', 'DW'], ['france24', 'France 24'],
    ['sky', 'Sky News'], ['euronews', 'Euronews'], ['cbc', 'CBC'], ['abc', 'ABC News (AU)'], ['spiegel', 'Spiegel International'], ['ars', 'Ars Technica'],
    ['verge', 'The Verge'], ['engadget', 'Engadget'], ['techcrunch', 'TechCrunch'], ['wired', 'Wired'], ['phys', 'Phys.org']];
  const SAMPLE_NEWS = () => ({
    outlet: 'Sample News', key: 'sample', items: [
      ['City opens its first car-free bridge to cyclists and walkers', 'The crossing links two riverside parks and took three years to build.'],
      ['Researchers grow drought-tolerant wheat in coastal trial', 'Early harvests suggest yields hold up with a third less water.'],
      ['Night trains return to the northern line after a decade', 'Sleeper services will run four nights a week from spring.'],
      ['Library lends out telescopes for the winter meteor shower', ''],
      ['Volunteers map every tree in the old town', ''],
      ['Local bakery wins national award for rye bread', ''],
      ['Harbour festival moves to a bigger site next summer', ''],
      ['New museum wing opens with a gallery of maps', ''],
      ['School robotics team heads to the finals', ''],
      ['Spring ferry timetable adds an early crossing', ''],
    ].map(([title, desc], i) => ({ title, desc, when: Date.now() - (i * 37 + 12) * 6e4, url: '', image: '' })),
  });

  W.define({
    id: 'news-headlines', rows: '.w2-list', name: 'News headlines', category: 'web', icon: 'fa-solid fa-newspaper',
    desc: 'The latest headlines from a news outlet you choose, with the lead story\'s picture on wide tiles. Tap one to read it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'outlet', label: 'Outlet', type: 'select', default: 'bbc', options: OUTLET_OPTS },
      { key: 'lead', label: 'Lead story with its picture', type: 'bool', default: true },
      { key: 'count', label: 'Headlines', type: 'number', default: 12, min: 1, max: 20 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-news-headlines');
      const params = { outlet: p.outlet || 'bbc', count: Number(p.count) || 12 };
      return withData(c, ctx, 'mw_news', params, SAMPLE_NEWS, (f, sample) => {
        const items = f.items || [];
        const avail = d.IH - headPx(d);
        const leadOn = p.lead !== false && items.length > 1 && d.IW >= 560 && avail >= 150;
        const leadW = leadOn ? clamp(d.IW * (d.ratio > 3.2 ? 0.34 : 0.42), 240, 760) : 0;
        const listW = d.IW - (leadOn ? leadW + d.gap * 1.5 : 0);
        const rest = leadOn ? items.slice(1) : items;
        const g = fit(rest.length, listW, avail, 380, clamp(d.fs * 1.9, 44, 92), 3);
        top(c, f.outlet || 'NEWS', [items[0] ? ago(items[0].when) : '', moreText(rest.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'No headlines', `${f.outlet || 'The outlet'} sent an empty feed.`);
        const body = put(c, h('div', 'w2-news'));
        if (leadOn) {
          const L = items[0];
          const lead = put(body, linkRow(`w2-lead${L.image ? '' : ' nopic'}`, L.url, open));
          lead.style.width = `${leadW.toFixed(0)}px`;
          if (L.image) add(lead, img(L.image, 'w2-lead-img'));
          else lead.style.setProperty('--h', String(hue(L.title)));
          const tx = put(lead, h('div', 'w2-lead-txt'));
          const t = put(tx, h('div', 'w2-lead-title', L.title));
          t.style.fontSize = `${clamp(Math.sqrt((leadW * avail * 0.3) / (0.5 * 1.2 * Math.max(20, L.title.length))), 15, 44).toFixed(1)}px`;
          if (L.desc && avail > 260) add(tx, h('div', 'w2-lead-desc', L.desc));
          add(tx, h('div', 'w2-lead-when', ago(L.when)));
        }
        const box = listBox(body, 'w2-heads', g, 0.3);
        rest.slice(0, g.shown).forEach((it) => {
          const row = put(box, linkRow('w2-row', it.url, open));
          add(row, add(h('div', 'w2-txt'), h('div', `w2-title${g.cellH > 84 ? ' two' : ''}`, it.title),
            g.cellH > 60 && it.desc && g.cellH > 120 ? h('div', 'w2-sub', it.desc) : null));
          add(row, h('span', 'w2-when', ago(it.when).replace(' ago', '')));
        });
        return c;
      }, 4, 'The headlines did not load');
    },
  });

  // ============================================================ rain radar

  const RADAR_STEP = 900;   // ms per frame of the loop
  const RADAR_HOLD = 3;     // the newest frame stays this many steps

  W.define({
    id: 'rain-radar', family: ['weather', 4], name: 'Rain radar', category: 'web', icon: 'fa-solid fa-cloud-showers-heavy',
    desc: 'A looping rain radar of the last hour around a city, from RainViewer over a dark map, with the frame times.',
    size: { min: [2, 2], def: [4, 3], max: [16, 6] },
    props: [
      { key: 'city', label: 'City', type: 'text', default: 'London', placeholder: 'Berlin, Bucharest, Chicago' },
      { key: 'zoom', label: 'Zoom (3 far, 7 near)', type: 'range', default: 6, min: 3, max: 7 },
      { key: 'frames', label: 'Frames in the loop', type: 'range', default: 6, min: 1, max: 8 },
      { key: 'labels', label: 'Place names on the map', type: 'bool', default: true },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile);
      c.classList.add('w-rain-radar');
      const city = String(p.city || '').trim() || 'London';
      const params = { city, zoom: clamp(Number(p.zoom) || 6, 3, 7), frames: clamp(Number(p.frames) || 6, 1, 8) };
      const sampleRadar = () => ({ place: `${city} (sample)`, z: params.zoom, cols: 4, rows: 3, px: 512, py: 384, base: [], labels: [], frames: [], sample: true });
      return withData(c, ctx, 'mw_radar', params, sampleRadar, (f, sample) => {
        c.classList.add('w2-radar-card');
        const map = put(c, h('div', 'w2-rad-map'));
        const MW = (f.cols || 4) * 256, MH = (f.rows || 3) * 256;
        const s = Math.max(d.TW / MW, d.TH / MH, 0.6);
        const x = clamp(d.TW / 2 - f.px * s, d.TW - MW * s, 0);
        const y = clamp(d.TH / 2 - f.py * s, d.TH - MH * s, 0);
        const mos = put(map, h('div', 'w2-rad-mosaic'));
        mos.style.width = `${MW}px`;
        mos.style.height = `${MH}px`;
        mos.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(4)})`;
        const layer = (cls, tiles) => {
          const L = put(mos, h('div', `w2-rad-layer ${cls}`));
          (tiles || []).forEach((src, i) => {
            if (!/^data:image\//.test(src || '')) return;
            const t = put(L, img(src, 'w2-rad-tile'));
            t.style.left = `${(i % f.cols) * 256}px`;
            t.style.top = `${Math.floor(i / f.cols) * 256}px`;
          });
          return L;
        };
        if (f.sample) put(mos, h('div', 'w2-rad-fake'));
        layer('base', f.base);
        // The loop: every frame is a layer shown for one step (the newest for
        // a few), clocked by the wall clock so redraws never restart it.
        const frames = f.frames || [];
        const n = frames.length;
        const steps = n ? n + RADAR_HOLD - 1 : 1;
        const period = steps * RADAR_STEP;
        const now = Date.now();
        const anim = (el, i) => {
          const len = i === n - 1 ? RADAR_HOLD : 1;
          if (i === n - 1) el.classList.add('latest');
          el.style.setProperty('--on', `${((len / steps) * 100).toFixed(3)}%`);
          el.style.animationName = `w2RadF${steps}x${len}`;
          el.style.animationDuration = `${period}ms`;
          el.style.animationDelay = `${-(((now - i * RADAR_STEP) % period) + period) % period}ms`;
        };
        frames.forEach((fr, i) => anim(layer('rain', fr.tiles), i));
        if (p.labels !== false) layer('labels', f.labels);
        const pin = put(map, h('div', 'w2-rad-pin'));
        pin.style.left = `${(x + f.px * s).toFixed(1)}px`;
        pin.style.top = `${(y + f.py * s).toFixed(1)}px`;
        // Head over the map, then the frame clock and the timeline.
        const hd = top(c, String(f.place || city).split(',')[0].toUpperCase(), d.TW > 380 ? 'RAIN RADAR' : '', sample);
        hd.classList.add('w2-rad-head');
        if (n) {
          const foot = put(c, h('div', 'w2-rad-foot'));
          const times = put(foot, h('div', 'w2-rad-times'));
          frames.forEach((fr, i) => {
            const mins = Math.round((fr.time - frames[n - 1].time) / 6e4);
            const t = put(times, h('span', 'w2-rad-time', i === n - 1 ? `${hm(fr.time)} · latest` : `${hm(fr.time)} · ${mins} min`));
            anim(t, i);
          });
          if (d.TW > 300) {
            const line = put(foot, h('div', 'w2-rad-ticks'));
            frames.forEach((fr, i) => { anim(put(line, h('span', 'w2-rad-tick')), i); });
          }
          if (d.TW > 620 && d.TH > 300) add(foot, add(h('div', 'w2-rad-legend'), h('span', null, 'Light'), h('span', 'w2-rad-grad'), h('span', null, 'Heavy')));
          if (d.TW > 460) add(foot, h('span', 'w2-rad-credit', 'RainViewer · Esri'));
        } else if (!f.sample) {
          add(c, h('div', 'w2-rad-foot', 'No radar right now'));
        }
        return c;
      }, 3, 'The radar did not load');
    },
  });

  // ======================================================= GitHub trending

  const SAMPLE_GH = () => ({
    lang: '', days: 7, items: [
      ['lumen-labs/tidewater', 'A tiny, fast static site generator with live reload', 4210, 'Rust'],
      ['quietfox/pocket-db', 'Embedded key-value store for edge devices', 2890, 'Go'],
      ['northwind-dev/brushstroke', 'Vector drawing in the terminal', 2104, 'TypeScript'],
      ['orbitkit/sat-pass', 'Predict satellite passes from your back yard', 1750, 'Python'],
      ['pinecone-works/loom', 'Declarative build graphs without the YAML', 1322, 'Rust'],
      ['ember-io/glimmerlog', 'Structured logs you can actually read', 1104, 'Zig'],
      ['saltmarsh/tinyrss', 'A self-hosted feed reader in one file', 987, 'C'],
      ['fieldnotes/plotty', 'Charts for the shell', 860, 'Rust'],
    ].map(([name, desc, stars, lang], i) => ({ name, desc, stars, forks: Math.round(stars / 9), lang, created: Date.now() - (i + 2) * 864e5 * 0.6, url: '' })),
  });
  const LANG_COLORS = { rust: '#dea584', go: '#00add8', typescript: '#3178c6', javascript: '#f1e05a', python: '#3572a5', c: '#555555', 'c++': '#f34b7d', zig: '#ec915c',
    java: '#b07219', kotlin: '#a97bff', swift: '#f05138', ruby: '#701516', php: '#4f5d95', 'c#': '#178600', shell: '#89e051', html: '#e34c26', css: '#563d7c',
    lua: '#000080', dart: '#00b4ab', elixir: '#6e4a7e', haskell: '#5e5086', nix: '#7e7eff', 'jupyter notebook': '#da5b0b', vue: '#41b883', svelte: '#ff3e00' };
  const langColor = (l) => LANG_COLORS[String(l || '').toLowerCase()] || `hsl(${hue(l)} 45% 55%)`;

  W.define({
    id: 'github-trending', rows: '.w2-list', name: 'New GitHub stars', category: 'web', icon: 'fa-brands fa-github',
    desc: 'Recently created repositories ranked by total stars. Tap one to open it.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'lang', label: 'Language (empty: all)', type: 'text', default: '', placeholder: 'Rust, TypeScript, Python' },
      { key: 'days', label: 'Created in the last', type: 'select', default: '7', options: [['1', 'Day'], ['7', 'Week'], ['30', 'Month'], ['90', '3 months']] },
      { key: 'count', label: 'Repositories', type: 'number', default: 10, min: 1, max: 20 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-github-trending');
      const params = { lang: String(p.lang || '').trim(), days: Number(p.days) || 7, count: Number(p.count) || 10 };
      return withData(c, ctx, 'mw_trending', params, SAMPLE_GH, (f, sample) => {
        const items = f.items || [];
        const g = fit(items.length, d.IW, d.IH - headPx(d), 480, clamp(d.fs * 1.9, 48, 96), 3);
        const span = { 1: 'today', 7: 'this week', 30: 'this month', 90: 'in 90 days' }[f.days] || 'this week';
        top(c, `MOST STARS${f.lang ? ` · ${f.lang.toUpperCase()}` : ''}`, [`New ${span}`, moreText(items.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'Nothing new', `No new ${f.lang || ''} repositories with stars ${span}.`.replace('  ', ' '));
        const box = listBox(c, 'w2-gh', g, 0.34);
        items.slice(0, g.shown).forEach((it) => {
          const row = put(box, linkRow('w2-row', it.url, open));
          const [owner, repo] = String(it.name).split('/');
          add(row, add(h('div', 'w2-txt'),
            add(h('div', 'w2-title'), h('span', 'w2-owner', `${owner}/`), h('span', null, repo || owner)),
            h('div', 'w2-sub', it.desc || 'No description')));
          const st = put(row, h('div', 'w2-stats'));
          add(st, add(h('span', 'w2-stat star'), icon('fa-solid fa-star'), h('span', null, num(it.stars))));
          if (it.lang && g.cellW > 380) {
            const l = put(st, add(h('span', 'w2-stat'), h('span', 'w2-dot'), h('span', null, it.lang)));
            l.style.setProperty('--lc', langColor(it.lang));
          }
        });
        return c;
      }, 4, 'GitHub is not answering');
    },
  });

  // ================================================================= xkcd

  // A drawn placeholder for the preview: three empty panels.
  const SAMPLE_XKCD_IMG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><g fill="none" stroke="#222" stroke-width="3"><rect x="6" y="6" width="186" height="188"/><rect x="206" y="6" width="186" height="188"/><rect x="406" y="6" width="188" height="188"/><path d="M40 150 Q100 60 160 150M240 150 L360 60M440 120 h120M440 140 h90"/><circle cx="100" cy="60" r="16"/><circle cx="300" cy="120" r="22"/><circle cx="500" cy="70" r="26"/></g></svg>')}`;
  const SAMPLE_XKCD = () => ({ num: 1234, title: 'Sample Comic', alt: 'The hover text goes here: tap the comic to read it.', image: SAMPLE_XKCD_IMG, date: localDate(), latest: 1234, url: '' });

  W.define({
    id: 'xkcd-comic', name: 'xkcd', category: 'web', icon: 'fa-solid fa-pen-nib',
    desc: 'The latest xkcd comic, or a random one from the archive, on a white page. Tap the comic for its hover text.',
    size: { min: [2, 2], def: [4, 3], max: [12, 6] },
    props: [
      { key: 'mode', label: 'Show', type: 'select', default: 'latest', options: [['latest', 'The latest comic'], ['random', 'A random comic (new each day)']] },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-xkcd-comic');
      const st = state(`w2-xkcd:${ctx.tile ? ctx.tile.id : ''}`, { mode: '', n: 0, alt: false });
      const mode = st.mode || (p.mode === 'random' ? 'random' : 'latest');
      const params = mode === 'random' ? { mode, n: st.n } : { mode };
      const redraw = () => { if (ctx.rerender) ctx.rerender(); };
      return withData(c, ctx, 'mw_xkcd', params, SAMPLE_XKCD, (f, sample) => {
        const ctl = h('span', 'w2-xk-ctl');
        if (d.TW > 260) {
          put(ctl, button('w2-ibtn', null, () => { st.mode = 'random'; st.n += 1; st.alt = false; redraw(); })).append(icon('fa-solid fa-shuffle'));
          if (mode === 'random') put(ctl, button('w2-ibtn', null, () => { st.mode = 'latest'; st.alt = false; redraw(); })).append(icon('fa-solid fa-forward-step'));
        }
        top(c, `XKCD #${f.num}`, d.TW > 420 ? f.title : '', sample, ctl);
        // The page takes the comic's own shape; the room it leaves beside it
        // holds the title and the hover text.
        const avail = d.IH - headPx(d);
        const aspect = f.w > 0 && f.h > 0 ? f.w / f.h : 1.6;
        const padIn = clamp(0.02 * Math.min(d.TW, d.TH) * 5, 6, 14) * 2;
        let plateW = Math.min(d.IW, (avail - padIn) * aspect + padIn);
        const side = d.IW - plateW > Math.max(260, d.IW * 0.3);
        if (side) plateW = Math.min(plateW, d.IW * 0.62);
        const body = put(c, h('div', `w2-xk${side ? ' side' : ''}`));
        const plate = put(body, button('w2-xk-plate', null, () => { st.alt = !st.alt; redraw(); }));
        plate.style.flex = `0 0 ${plateW.toFixed(0)}px`;
        add(plate, img(f.image, 'w2-xk-img'));
        if (!side && st.alt) {
          const ov = put(plate, h('div', 'w2-xk-alt'));
          K.fitText(ov, f.alt, ctx.tile, { minusH: headPx(d) + 24, fill: 0.5, max: 28 });
          ov.textContent = f.alt;
        }
        if (side) {
          const tx = put(body, h('div', 'w2-xk-side'));
          add(tx, h('div', 'w2-xk-title', f.title));
          add(tx, h('div', 'w2-xk-date', [f.date ? K.dateText(new Date(`${f.date}T12:00:00`), { day: 'numeric', month: 'long', year: 'numeric' }) : '', mode === 'random' ? `random pick of ${f.latest}` : 'the latest'].filter(Boolean).join(' · ')));
          const alt = put(tx, h('div', 'w2-xk-text', f.alt));
          const sideW = d.IW - plateW - d.gap * 2;
          alt.style.fontSize = `${clamp(Math.sqrt((sideW * (avail - 110) * 0.55) / (0.5 * 1.35 * Math.max(30, String(f.alt).length))), 13, 28).toFixed(1)}px`;
          if (f.url) add(tx, button('w2-xk-open', 'Open on xkcd.com', () => open(f.url)));
        }
        return c;
      }, 3, 'xkcd did not load');
    },
  });

  // ===================================================== fediverse trends

  const SAMPLE_FEDI = () => ({
    server: 'mastodon.social', kind: 'links', items: [
      ['Community garden turns a parking lot into a meadow', 'Neighbours planted 40 species in one weekend.', 'Green Streets'],
      ['How a small town built its own fibre network', 'A cooperative now serves 3,000 homes.', 'Wire & Field'],
      ['The quiet return of the paper map', 'Hikers and drivers rediscover folding maps.', 'Trail Notes'],
      ['A beginner\'s guide to the night sky this winter', '', 'Starwatch'],
      ['Repair cafés are booming: here is why', '', 'Fix It Weekly'],
      ['Open data shows cleaner rivers after ten years', '', 'River Report'],
    ].map(([title, desc, site], i) => ({ title, desc, site, uses: [3, 5, 4, 8, 12, 20, 34 - i * 4].map((v) => Math.max(1, v - i)), url: '' })),
  });

  W.define({
    id: 'fediverse-trends', rows: '.w2-list', name: 'Fediverse trends', category: 'web', icon: 'fa-brands fa-mastodon',
    desc: 'What is trending on a Mastodon server: shared links, hashtags or posts, with a week of activity for each.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'server', label: 'Server', type: 'text', default: 'mastodon.social', placeholder: 'mastodon.social, fosstodon.org' },
      { key: 'kind', label: 'Show', type: 'select', default: 'links', options: [['links', 'Shared links'], ['tags', 'Hashtags'], ['statuses', 'Posts']] },
      { key: 'count', label: 'Items', type: 'number', default: 10, min: 1, max: 20 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-fediverse-trends');
      const params = { server: String(p.server || '').trim() || 'mastodon.social', kind: p.kind || 'links', count: Number(p.count) || 10 };
      return withData(c, ctx, 'mw_fedi', params, SAMPLE_FEDI, (f, sample) => {
        const items = f.items || [];
        const posts = f.kind === 'statuses';
        const g = fit(items.length, d.IW, d.IH - headPx(d), f.kind === 'tags' ? 280 : 380, clamp(d.fs * (f.kind === 'tags' ? 1.7 : 2.3), f.kind === 'tags' ? 40 : 50, 110), 4);
        top(c, `TRENDING · ${String(f.server || '').toUpperCase()}`, [{ links: 'Links', tags: 'Hashtags', statuses: 'Posts' }[f.kind], moreText(items.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'Nothing trending', `${f.server} shows no trends right now.`);
        const box = listBox(c, `w2-fedi ${f.kind}`, g);
        items.slice(0, g.shown).forEach((it) => {
          const row = put(box, linkRow('w2-row', it.url, open));
          if (posts) {
            add(row, add(h('div', 'w2-txt'), h('div', `w2-title w2-post${g.cellH > 80 ? ' two' : ''}`, it.title),
              h('div', 'w2-sub', [it.site, ago(it.at)].filter(Boolean).join(' · '))));
            add(row, add(h('div', 'w2-stats'), add(h('span', 'w2-stat'), icon('fa-solid fa-retweet'), h('span', null, num(it.boosts))),
              g.cellW > 420 ? add(h('span', 'w2-stat hot'), icon('fa-solid fa-star'), h('span', null, num(it.favs))) : null));
            return;
          }
          add(row, add(h('div', 'w2-txt'), h('div', `w2-title${g.cellH > 92 && f.kind === 'links' ? ' two' : ''}`, it.title),
            f.kind === 'links' ? h('div', 'w2-sub', [it.site, g.cellH > 110 ? it.desc : ''].filter(Boolean).join(' · ')) : null));
          const uses = Array.isArray(it.uses) ? it.uses : [];
          if (uses.length > 1) {
            const sp = put(row, h('div', 'w2-trend'));
            if (g.cellW > 300) add(sp, K.spark(uses, 'w2-spark', 4, true));
            add(sp, h('span', 'w2-trend-n', `${num(uses[uses.length - 1])}${g.cellW > 460 ? ' today' : ''}`));
          }
        });
        return c;
      }, 4, 'Trends are not available');
    },
  });

  // ============================================================ TV tonight

  const COUNTRY_TV = [['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['IE', 'Ireland'], ['NZ', 'New Zealand'], ['DE', 'Germany'],
    ['FR', 'France'], ['NL', 'Netherlands'], ['SE', 'Sweden'], ['NO', 'Norway'], ['DK', 'Denmark'], ['FI', 'Finland'], ['ES', 'Spain'], ['IT', 'Italy'], ['JP', 'Japan'], ['RO', 'Romania']];
  const SAMPLE_TV = () => {
    const base = new Date(); base.setHours(19, 0, 0, 0);
    return { cc: 'US', date: localDate(), items: [
      ['The Lighthouse Keepers', 'A Storm Off the Point', 3, 4, 'Northstar TV', 60, ['Drama']],
      ['Kitchen Atlas', 'Mountain Breads', 7, 2, 'Plate One', 30, ['Food']],
      ['Signal Lost', 'Pilot', 1, 1, 'Ninth Channel', 45, ['Science-Fiction']],
      ['Wild Coasts', 'Kelp Forests', 2, 6, 'Earthview', 60, ['Nature']],
      ['The Late Desk', 'Episode 412', 14, 88, 'City One', 35, ['Talk Show']],
      ['Rooftop Gardens', 'Winter Beds', 4, 9, 'Home & Field', 30, ['Lifestyle']],
      ['Case Files: Harbour', 'The Ninth Bell', 5, 3, 'Northstar TV', 60, ['Crime']],
      ['Small Engines', 'The Old Tractor', 2, 11, 'Workshop', 30, ['DIY']],
    ].map(([show, ep, season, number, network, runtime, genres], i) => {
      const at = base.getTime() + Math.floor(i / 2) * 3600e3 + (i % 2) * 1800e3;
      return { show, ep, season, number, at, time: hm(at), runtime, network, genres, rating: 0, poster: '', url: '', premiere: i === 2 };
    }) };
  };

  W.define({
    id: 'tv-tonight', rows: '.w2-list', name: 'TV tonight', category: 'web', icon: 'fa-solid fa-tv',
    desc: 'Tonight\'s TV schedule for your country from TVmaze: shows, episodes, channels and times, with posters on big tiles.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'country', label: 'Country', type: 'select', default: 'US', options: COUNTRY_TV },
      { key: 'from', label: 'From (hour)', type: 'number', default: 18, min: 0, max: 23 },
      { key: 'scripted', label: 'Series only (no news or sport)', type: 'bool', default: true },
      { key: 'count', label: 'Shows', type: 'number', default: 16, min: 1, max: 30 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-tv-tonight');
      const params = { country: p.country || 'US', date: localDate(), from: Number.isFinite(Number(p.from)) ? Number(p.from) : 18, scripted: p.scripted !== false, count: Number(p.count) || 16 };
      return withData(c, ctx, 'mw_tv', params, SAMPLE_TV, (f, sample) => {
        const now = Date.now();
        const items = (f.items || []).filter((it) => !(it.at + (it.runtime || 30) * 6e4 < now));
        const avail = d.IH - headPx(d);
        // Posters when a row of them can be tall enough to read.
        const posters = avail >= 250 && d.IW >= 500;
        const g = (posters && shelfFit(items.length, d.IW, avail, d.gap, clamp(d.fs * 1.9, 46, 90), 1.45, 3)) || fit(items.length, d.IW, avail, 360, clamp(d.fs * 2.1, 46, 90), 4);
        const nowOn = items.filter((it) => it.at <= now).length;
        top(c, `TV TONIGHT · ${f.cc || params.country}`, [nowOn ? `${nowOn} on now` : '', moreText(items.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'Nothing left tonight', 'The schedule for this evening is over.');
        const pmode = posters && !!g.score;
        const box = listBox(c, `w2-tv${pmode ? ' posters' : ''}`, g, pmode ? 0.1 : 0.3);
        if (pmode) box.style.setProperty('--t', `${clamp(d.fs * 0.62, 13, 22).toFixed(1)}px`);
        items.slice(0, g.shown).forEach((it) => {
          const on = it.at <= now;
          const row = put(box, linkRow(`w2-row${on ? ' on' : ''}`, it.url, open));
          const when = on ? 'On now' : it.time || hm(it.at);
          if (pmode) {
            const pic = put(row, h('div', 'w2-tv-pic'));
            add(pic, picOf(it.poster, 'w2-tv-img', it.show), h('span', `w2-tv-time${on ? ' on' : ''}`, when));
            if (it.premiere) add(pic, h('span', 'w2-tv-new', 'NEW'));
            add(row, h('div', 'w2-tv-show', it.show), h('div', 'w2-tv-ep', [it.network, it.season && it.season < 900 ? `S${it.season} E${it.number}` : ''].filter(Boolean).join(' · ')));
            return;
          }
          add(row, h('span', `w2-tv-at${on ? ' on' : ''}`, when));
          add(row, add(h('div', 'w2-txt'), h('div', 'w2-title', it.show),
            h('div', 'w2-sub', [it.ep, it.season && it.season < 900 ? `S${it.season} E${it.number}` : '', it.network].filter(Boolean).join(' · '))));
          if (it.premiere && g.cellW > 300) add(row, h('span', 'w2-tv-new', 'NEW'));
        });
        return c;
      }, 4, 'The TV schedule did not load');
    },
  });

  // ============================================================ Formula 1

  const F1_TEAMS = { mercedes: '#27f4d2', red_bull: '#3671c6', ferrari: '#e8002d', mclaren: '#ff8000', aston_martin: '#229971', alpine: '#ff87bc', williams: '#64c4ff',
    rb: '#6692ff', racing_bulls: '#6692ff', sauber: '#52e252', kick_sauber: '#52e252', audi: '#bb0a30', haas: '#b6babd', cadillac: '#c9b37e' };
  const f1Color = (id) => F1_TEAMS[String(id || '').toLowerCase()] || `hsl(${hue(id)} 50% 55%)`;
  const SESSION_NAMES = { fp1: 'Practice 1', fp2: 'Practice 2', fp3: 'Practice 3', sq: 'Sprint quali', sprint: 'Sprint', quali: 'Qualifying', race: 'Race' };
  const SAMPLE_F1 = () => {
    const race = Date.now() + 3 * 864e5 + 5 * 3600e3;
    return {
      season: String(new Date().getFullYear()), rounds: 22, round: 7,
      next: { round: 8, name: 'Sample Grand Prix', circuit: 'Harbour Street Circuit', place: 'Port Sample', at: race,
        sessions: [['fp1', -2], ['fp2', -1.9], ['fp3', -1.05], ['quali', -0.95], ['race', 0]].map(([k, dd]) => ({ k, at: race + dd * 864e5 })) },
      drivers: [['ALV', 'Ana Alvarez', 'mercedes', 'Mercedes', 142], ['BRK', 'Theo Brooks', 'mclaren', 'McLaren', 131], ['CHN', 'Mei Chen', 'ferrari', 'Ferrari', 118],
        ['DUM', 'Luc Dumont', 'red_bull', 'Red Bull', 96], ['EKL', 'Nils Ekland', 'mclaren', 'McLaren', 88], ['FAR', 'Omar Farah', 'ferrari', 'Ferrari', 70],
        ['GRA', 'Ivy Grant', 'mercedes', 'Mercedes', 64], ['HOL', 'Sam Holt', 'williams', 'Williams', 31], ['IVA', 'Rafa Ivanov', 'aston_martin', 'Aston Martin', 22], ['JUN', 'Kai Jung', 'alpine', 'Alpine', 12]]
        .map(([code, name, teamId, teamName, points], i) => ({ pos: i + 1, code, name, team: teamName, teamId, points, wins: Math.max(0, 3 - i) })),
      teams: [], last: null,
    };
  };
  function countdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const dd = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60);
    return dd ? `${dd}d ${hh}h` : hh ? `${hh}h ${mm}m` : `${mm}m`;
  }

  W.define({
    id: 'formula-one', rows: '.w2-list', name: 'Formula 1', category: 'web', icon: 'fa-solid fa-flag-checkered',
    desc: 'The next Grand Prix with a countdown and every session in your time zone, beside the drivers\' standings in team colours.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    live: 30000,
    props: [
      { key: 'standings', label: 'Standings', type: 'select', default: 'drivers', options: [['drivers', 'Drivers'], ['teams', 'Constructors']] },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile);
      c.classList.add('w-formula-one');
      return withData(c, ctx, 'mw_f1', {}, SAMPLE_F1, (f, sample) => {
        const now = Date.now();
        const nx = f.next && f.next.at > now - 3 * 3600e3 ? f.next : null;
        top(c, `FORMULA 1 · ${f.season || ''}`.trim(), nx ? `Round ${nx.round} of ${f.rounds}` : 'Season complete', sample);
        const avail = d.IH - headPx(d);
        const teams = p.standings === 'teams' && (f.teams || []).length;
        const list = teams ? f.teams.map((t) => ({ pos: t.pos, code: t.name, name: '', teamId: t.id, team: t.name, points: t.points, wins: t.wins })) : f.drivers || [];
        const both = d.IW >= 520 && list.length;
        const onlyList = !both && avail >= 200 && list.length && !nx;
        const body = put(c, h('div', `w2-f1${both ? ' both' : ''}`));
        if (!onlyList) {
          const hero = put(body, h('div', 'w2-f1-hero'));
          if (both) hero.style.width = `${clamp(d.IW * 0.44, 260, 820).toFixed(0)}px`;
          const big = clamp(Math.min(avail * 0.22, (both ? d.IW * 0.44 : d.IW) * 0.12), 20, 84);
          if (nx) {
            add(hero, h('div', 'w2-f1-kick', `Round ${nx.round}${nx.place ? ` · ${nx.place}` : ''}`));
            add(hero, h('div', 'w2-f1-name', nx.name));
            const cd = put(hero, h('div', 'w2-f1-big', nx.at > now ? countdown(nx.at - now) : 'Racing now'));
            cd.style.fontSize = `${big.toFixed(1)}px`;
            add(hero, h('div', 'w2-f1-sub', `${nx.at > now ? 'Lights out ' : ''}${dayTime(nx.at)}${nx.circuit ? ` · ${nx.circuit}` : ''}`));
            const sess = (nx.sessions || []).filter((x) => x.k !== 'race');
            if (sess.length && avail > 200) {
              const sl = put(hero, h('div', 'w2-f1-sess'));
              for (const x of sess) add(sl, add(h('div', `w2-f1-s${x.at < now ? ' done' : ''}`), h('span', null, SESSION_NAMES[x.k] || x.k), h('span', 'w2-f1-st', dayTime(x.at))));
            }
          } else {
            const champ = (f.drivers || [])[0];
            add(hero, h('div', 'w2-f1-kick', `${f.season} champion`));
            if (champ) {
              const nm = put(hero, h('div', 'w2-f1-big champ', champ.name));
              const heroW = both ? clamp(d.IW * 0.44, 260, 820) : d.IW;
              nm.style.fontSize = `${clamp(Math.min(avail * 0.24, (heroW * 0.92) / (champ.name.length * 0.56)), 16, 72).toFixed(1)}px`;
              nm.style.setProperty('--tc', f1Color(champ.teamId));
              add(hero, h('div', 'w2-f1-sub', `${champ.team} · ${champ.points} pts · ${champ.wins} win${champ.wins === 1 ? '' : 's'}`));
            }
            if (f.last && Array.isArray(f.last.podium) && avail > 150) {
              const pod = put(hero, h('div', 'w2-f1-pod'));
              add(pod, h('div', 'w2-f1-kick', `Last race · ${f.last.name}`));
              f.last.podium.slice(0, 3).forEach((x, i) => {
                const r = put(pod, add(h('div', 'w2-f1-prow'), h('span', 'w2-f1-pp', `P${i + 1}`), h('span', 'w2-f1-bar'), h('span', null, x.name), h('span', 'w2-f1-st', x.team)));
                r.style.setProperty('--tc', f1Color(x.teamId));
              });
            }
          }
        }
        if (both || onlyList) {
          const lw = both ? d.IW - clamp(d.IW * 0.44, 260, 820) - d.gap * 2 : d.IW;
          const g = fit(list.length, lw, avail, 230, clamp(d.fs * 1.05, 26, 60), lw > 900 ? 2 : 1);
          const box = listBox(body, 'w2-f1-list', g, 0.5);
          box.style.setProperty('--t', `${clamp(g.cellH * 0.48, 12, 28).toFixed(1)}px`);
          list.slice(0, g.shown).forEach((x) => {
            const r = put(box, add(h('div', 'w2-f1-row'), h('span', 'w2-f1-pos', String(x.pos)), h('span', 'w2-f1-bar'),
              h('span', 'w2-f1-code', x.code), g.cellW > 330 && x.name ? h('span', 'w2-f1-full', x.name) : h('span', 'w2-f1-full', ''),
              h('span', 'w2-f1-pts', `${x.points}`)));
            r.style.setProperty('--tc', f1Color(x.teamId));
          });
        }
        return c;
      }, 4, 'F1 data did not load');
    },
  });

  // ========================================================= trending books

  const SAMPLE_BOOKS = () => ({
    period: 'daily', items: [
      ['The Cartographer\'s Daughter', 'Elena Marsh', 2019], ['Small Engines of Joy', 'Paul Oyelaran', 2022], ['A Field Guide to Quiet', 'Hana Ito', 2015],
      ['Salt and Static', 'Jonas Berg', 2021], ['The Long Way Round', 'Clara Webb', 2008], ['Notes from the Lighthouse', 'Ruth Ames', 2017],
      ['Ninety Rivers', 'Diego Fuentes', 2012], ['The Patient Garden', 'Ola Nordin', 2020], ['Paper Moons', 'Ivy Sato', 2023], ['Under the Orchard', 'Max Keller', 2010],
    ].map(([title, author, year]) => ({ title, author, year, editions: 3, url: '', image: '' })),
  });

  W.define({
    id: 'trending-books', rows: '.w2-list', name: 'Trending books', category: 'web', icon: 'fa-solid fa-book-open',
    desc: 'The books most read on Open Library today, this week or this month, as a shelf of covers. Tap one to open it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'period', label: 'Trending', type: 'select', default: 'daily', options: [['daily', 'Today'], ['weekly', 'This week'], ['monthly', 'This month'], ['yearly', 'This year']] },
      { key: 'count', label: 'Books', type: 'number', default: 12, min: 1, max: 16 },
    ],
    render(card, ctx) {
      const c = card, p = ctx.props || {}, d = dims(ctx.tile), open = opener(ctx);
      c.classList.add('w-trending-books');
      const params = { period: p.period || 'daily', count: Number(p.count) || 12 };
      return withData(c, ctx, 'mw_books', params, SAMPLE_BOOKS, (f, sample) => {
        const items = f.items || [];
        const avail = d.IH - headPx(d);
        const shelf = avail >= 170;
        const g = (shelf && shelfFit(items.length, d.IW, avail, d.gap, clamp(d.fs * 1.5, 38, 76), 1.5, 3)) || fit(items.length, d.IW, avail, 280, clamp(d.fs * 2.1, 46, 90), 4);
        top(c, 'TRENDING BOOKS', [{ daily: 'Today', weekly: 'This week', monthly: 'This month', yearly: 'This year' }[f.period] || '', moreText(items.length, g.shown, d)].filter(Boolean).join(' · '), sample);
        if (!items.length) return none(c, 'No books', 'Open Library has no trending list right now.');
        const smode = shelf && !!g.score;
        const box = listBox(c, `w2-books${smode ? ' shelf' : ''}`, g, smode ? 0.1 : 0.3);
        if (smode) box.style.setProperty('--t', `${clamp(d.fs * 0.55, 13, 22).toFixed(1)}px`);
        items.slice(0, g.shown).forEach((it, i) => {
          const row = put(box, linkRow('w2-row', it.url, open));
          if (smode) {
            const pic = put(row, h('div', 'w2-bk-pic'));
            add(pic, picOf(it.image, 'w2-bk-img', it.title), h('span', 'w2-bk-rank', String(i + 1)));
            add(row, h('div', 'w2-bk-title', it.title), h('div', 'w2-bk-author', [it.author, it.year && g.cellW > 150 ? it.year : ''].filter(Boolean).join(' · ')));
            return;
          }
          add(row, picOf(it.image, 'w2-bk-thumb', it.title));
          add(row, add(h('div', 'w2-txt'), h('div', 'w2-title', it.title), h('div', 'w2-sub', [it.author, it.year || ''].filter(Boolean).join(' · '))));
        });
        return c;
      }, 4, 'Open Library did not answer');
    },
  });

  W.web2 = { fit, num, localDate, countdown, teamColor, langColor };
})(typeof window !== 'undefined' ? window : globalThis);
