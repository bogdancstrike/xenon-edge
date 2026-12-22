// Xenon-Edge widgets (widgets-extra-b). SPDX-License-Identifier: GPL-3.0-or-later
//
// Web & feeds: Wikipedia, RSS/Atom reader, Lobsters, Epic free games, Steam
// deals, Fear & Greed, hourly forecast, earthquakes, exchange-rate trend,
// public holidays and rocket launches (feeds b_* in feeds-extra.js).
// Desktop control: scenes (Do Not Disturb, dark style, Night Light and power
// profile in one tap) and a shutdown timer. System: data usage with a cap,
// session peaks and the last hour as a heat map, from a longer history kept
// here alongside the kit's two-minute one.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, button, svg, bar, none, head, state, agoText, confirmButton, icon, METRICS } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'web')) W.CATEGORIES.push({ id: 'web', label: 'Web & feeds', icon: 'fa-solid fa-globe' });

  // ------------------------------------------------------------- helpers

  // A tap that changes a tile's saved settings; ignored in the editor's preview.
  const saver = (preview, act) => (patch) => { if (!preview) act('props', patch); };
  // The kit's: a skeleton while waiting, Try again on failure, a stale chip
  // when the last refresh failed but older data is still shown.
  const withFeed = (c, extra, name, params, draw) => K.withFeed(c, extra, name, params, draw);
  // Rows a list can show at this tile height without cutting one in half.
  const fit = (tile) => Math.max(1, Math.floor(((tile && tile.h) || 3) * 1.6 - 0.2));
  // A list row; a tap opens its link in the desktop browser when allowed.
  function item(cls, url, open, act, preview) {
    if (!(open && url)) return h('div', `xb-item${cls ? ` ${cls}` : ''}`);
    return button(`xb-item tap${cls ? ` ${cls}` : ''}`, null, () => { if (!preview) act('launch', { kind: 'url', target: url }); });
  }
  const OPEN_PROP = { key: 'open', label: 'Tap opens in the browser', type: 'bool', default: true };
  const compact = (n) => {
    try { return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch { return String(n); }
  };
  const shortDate = (ms) => K.dateText(new Date(ms), { weekday: 'short', day: 'numeric', month: 'short' });
  // "in 3d 4h", "in 5h 12m", "in 12m" (or "… left").
  function span(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60);
    return d > 0 ? `${d}d ${hh}h` : hh > 0 ? `${hh}h ${pad(mm)}m` : `${mm}m`;
  }
  const money = (v, cur) => {
    try { return new Intl.NumberFormat(K.locale(), { style: 'currency', currency: String(cur || 'USD').toUpperCase(), maximumFractionDigits: 2 }).format(v); } catch { return `${v.toFixed(2)} ${cur}`; }
  };
  // A line between the series' own low and high (K.spark starts at zero,
  // which flattens a rate that moves by a fraction of a percent).
  function rangeLine(vals, cls) {
    const n = Math.max(vals.length, 2);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const sp = hi - lo || 1;
    const s = svg('svg', { class: `spark${cls ? ` ${cls}` : ''}`, viewBox: `0 0 ${n - 1} 100`, preserveAspectRatio: 'none' });
    const pts = vals.map((v, i) => `${i},${(92 - ((v - lo) / sp) * 84).toFixed(2)}`).join(' ');
    if (vals.length > 1) s.append(svg('polygon', { points: `0,100 ${pts} ${vals.length - 1},100`, class: 'area' }));
    s.append(svg('polyline', { points: pts, 'vector-effect': 'non-scaling-stroke' }));
    return s;
  }

  // =============================================================== web & feeds

  W.define({
    id: 'wikipedia', rows: '.xb-list', fill: '.xb-list', name: 'Wikipedia', category: 'web', icon: 'fa-brands fa-wikipedia-w',
    desc: 'Today’s featured article, a random article, or the most read pages, from Wikipedia.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'mode', label: 'Show', type: 'select', default: 'featured', options: [['featured', 'Featured article'], ['random', 'Random article'], ['mostread', 'Most read yesterday']] },
      { key: 'count', label: 'Most read: rows', type: 'number', default: 6, min: 1, max: 10 },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview, rerender }) {
      c.classList.add('w-xb', 'w-wikipedia');
      const st = state(`xbwiki:${tile.id}`, { n: 0 });
      const mode = ['featured', 'random', 'mostread'].includes(p.mode) ? p.mode : 'featured';
      const hd = head('WIKIPEDIA', mode === 'random' ? '' : mode === 'mostread' ? 'MOST READ' : 'FEATURED');
      add(c, hd);
      if (mode === 'random') {
        add(hd, button('xb-pill', 'NEXT', () => { st.n += 1; rerender(); }));
      }
      withFeed(c, extra, 'b_wiki', mode === 'random' ? { mode, n: st.n } : { mode }, (f) => {
        if (f.mode === 'mostread') {
          const l = h('div', 'xb-list');
          (f.items || []).slice(0, Math.min(p.count, fit(tile))).forEach((it, i) => add(l, add(item('', it.url, p.open, act, preview),
            h('span', 'xb-rank', i + 1), add(h('span', 'xb-body'), h('span', 'xb-title', it.title), it.desc ? h('span', 'xb-sub', it.desc) : null),
            h('span', 'xb-side', compact(it.views)))));
          return add(c, l);
        }
        const body = add(item('xb-article', f.url, p.open, act, preview),
          h('div', 'xb-atitle', f.title), f.desc ? h('div', 'xb-adesc', f.desc) : null, h('div', 'xb-extract', f.extract));
        // The article fills the tile: measured after layout, title largest.
        W.kit.fitText(body, `${f.title} ${f.title} ${f.desc || ''} ${f.extract || ''}`, tile, { minusH: 30, fill: 0.55, max: 60, share: 0.94 });
        return add(c, body);
      });
    },
  });

  W.define({
    id: 'rss-reader', rows: '.xb-list', fill: '.xb-list', name: 'RSS reader', category: 'web', icon: 'fa-solid fa-rss',
    desc: 'The latest headlines from any RSS or Atom feed you name; tap one to read it.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'url', label: 'Feed address (https)', type: 'text', default: 'https://lwn.net/headlines/rss' },
      { key: 'title', label: 'Title (empty: the feed’s own)', type: 'text', default: '' },
      { key: 'count', label: 'Headlines', type: 'number', default: 8, min: 1, max: 20 },
      { key: 'age', label: 'Show age', type: 'bool', default: true },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-xb', 'w-rss-reader');
      const hd = head(String(p.title || 'RSS').toUpperCase(), '');
      add(c, hd);
      if (!String(p.url || '').trim()) return none(c, 'no feed yet', 'add its address in the tile’s settings');
      withFeed(c, extra, 'b_rss', { url: p.url, count: p.count }, (f) => {
        if (!p.title) hd.firstChild.textContent = String(f.title || f.host).toUpperCase();
        add(hd, h('span', 'meta', f.host));
        const l = h('div', 'xb-list');
        for (const it of (f.items || []).slice(0, Math.min(p.count, fit(tile)))) {
          add(l, add(item('', it.url, p.open, act, preview), h('span', 'xb-dot'), add(h('span', 'xb-body'), h('span', 'xb-title', it.title)),
            p.age && it.when ? h('span', 'xb-side', agoText(it.when)) : null));
        }
        if (!l.childElementCount) add(l, h('div', 'why', 'the feed is empty'));
        return add(c, l);
      });
    },
  });

  W.define({
    id: 'lobsters', rows: '.xb-list', fill: '.xb-list', name: 'Lobsters', category: 'web', icon: 'fa-solid fa-shrimp',
    desc: 'The hottest stories on lobste.rs, or one tag’s, with points and comments.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'tag', label: 'Tag (empty: all)', type: 'text', default: '', placeholder: 'e.g. linux, rust, security' },
      { key: 'count', label: 'Stories', type: 'number', default: 8, min: 1, max: 15 },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-xb', 'w-lobsters');
      const tag = String(p.tag || '').trim().toLowerCase();
      add(c, head('LOBSTERS', tag ? `#${tag.toUpperCase()}` : 'HOTTEST'));
      withFeed(c, extra, 'b_lobsters', { tag, count: p.count }, (f) => {
        const l = h('div', 'xb-list');
        (f.items || []).slice(0, Math.min(p.count, fit(tile))).forEach((it) => add(l, add(item('', it.url, p.open, act, preview),
          h('span', 'xb-score', it.score),
          add(h('span', 'xb-body'), h('span', 'xb-title', it.title),
            h('span', 'xb-sub', [it.host, it.tags.join(' '), `${it.comments} comments`].filter(Boolean).join(' · '))))));
        if (!l.childElementCount) add(l, h('div', 'why', 'no stories'));
        return add(c, l);
      });
    },
  });

  W.define({
    id: 'epic-free-games', rows: '.xb-list', fill: '.xb-list', name: 'Free games (Epic)', category: 'web', icon: 'fa-solid fa-gift',
    desc: 'The games free to keep on the Epic Games Store right now, and the next ones.',
    size: { min: [3, 2], def: [5, 3], max: [12, 6] },
    props: [
      { key: 'country', label: 'Store country (two letters)', type: 'text', default: 'US' },
      { key: 'next', label: 'Show the next ones', type: 'bool', default: true },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-xb', 'w-epic-free-games');
      add(c, head('FREE ON EPIC', String(p.country || 'US').toUpperCase()));
      withFeed(c, extra, 'b_epic', { country: p.country }, (f) => {
        const l = h('div', 'xb-list');
        let room = fit(tile);
        const now = Date.now();
        for (const g of (f.now || []).slice(0, room)) {
          add(l, add(item('xb-free', g.url, p.open, act, preview), add(h('span', 'xb-badge ok'), icon('fa-solid fa-gift')),
            add(h('span', 'xb-body'), h('span', 'xb-title', g.title), h('span', 'xb-sub', g.until ? `free until ${shortDate(g.until)}` : 'free now')),
            g.until ? h('span', 'xb-side', `${span(g.until - now)} left`) : null));
          room -= 1;
        }
        if (!(f.now || []).length) add(l, h('div', 'why', 'nothing free right now'));
        if (p.next) {
          for (const g of (f.next || []).slice(0, Math.max(0, room))) {
            add(l, add(item('xb-next', g.url, p.open, act, preview), add(h('span', 'xb-badge'), icon('fa-regular fa-clock')),
              add(h('span', 'xb-body'), h('span', 'xb-title', g.title), h('span', 'xb-sub', `free from ${shortDate(g.from)}`)),
              h('span', 'xb-side', g.from > now ? `in ${span(g.from - now)}` : 'soon')));
          }
        }
        return add(c, l);
      });
    },
  });

  const STEAM_LISTS = [['specials', 'Specials'], ['top_sellers', 'Top sellers'], ['new_releases', 'New releases']];
  W.define({
    id: 'steam-deals', rows: '.xb-list', fill: '.xb-list', name: 'Steam deals', category: 'web', icon: 'fa-brands fa-steam',
    desc: 'Steam’s featured specials, top sellers or new releases, with prices and discounts.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'list', label: 'List', type: 'select', default: 'specials', options: STEAM_LISTS },
      { key: 'country', label: 'Store country (two letters)', type: 'text', default: 'US' },
      { key: 'count', label: 'Games', type: 'number', default: 6, min: 1, max: 10 },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-xb', 'w-steam-deals');
      const label = (STEAM_LISTS.find(([k]) => k === p.list) || STEAM_LISTS[0])[1];
      add(c, head(`STEAM · ${label.toUpperCase()}`, String(p.country || 'US').toUpperCase()));
      withFeed(c, extra, 'b_steam', { list: p.list, country: p.country, count: p.count }, (f) => {
        const l = h('div', 'xb-list');
        for (const g of (f.items || []).slice(0, Math.min(p.count, fit(tile)))) {
          const price = g.final > 0 ? money(g.final / 100, g.currency) : g.final === 0 ? 'Free' : '';
          add(l, add(item('', g.url, p.open, act, preview),
            g.discount > 0 ? h('span', 'xb-badge ok', `−${g.discount}%`) : h('span', 'xb-badge blank', ''),
            add(h('span', 'xb-body'), h('span', 'xb-title', g.name),
              g.discount > 0 && g.original > 0 ? h('span', 'xb-sub', `was ${money(g.original / 100, g.currency)}${g.until ? ` · ends in ${span(g.until - Date.now())}` : ''}`) : null),
            price ? h('span', 'xb-side xb-price', price) : null));
        }
        return add(c, l);
      });
    },
  });

  const FG_ZONES = [[0, 25, 'z0'], [25, 45, 'z1'], [45, 55, 'z2'], [55, 75, 'z3'], [75, 100, 'z4']];
  const fgZone = (v) => (FG_ZONES.find(([a, b]) => v >= a && v <= b) || FG_ZONES[2])[2];
  function halfGauge(v) {
    const s = svg('svg', { viewBox: '0 0 200 112', class: 'xb-gauge' });
    const pt = (x) => { const a = Math.PI * (1 - x / 100); return `${(100 + 80 * Math.cos(a)).toFixed(2)},${(100 - 80 * Math.sin(a)).toFixed(2)}`; };
    for (const [a, b, z] of FG_ZONES) s.append(svg('path', { d: `M${pt(a + 0.8)} A80,80 0 0 1 ${pt(b - 0.8)}`, class: `arc ${z}` }));
    const ang = Math.PI * (1 - Math.max(0, Math.min(100, v)) / 100);
    s.append(svg('line', { x1: 100, y1: 100, x2: (100 + 62 * Math.cos(ang)).toFixed(2), y2: (100 - 62 * Math.sin(ang)).toFixed(2), class: 'needle' }),
      svg('circle', { cx: 100, cy: 100, r: 7, class: 'hub' }));
    return s;
  }
  W.define({
    id: 'fear-greed', name: 'Fear & Greed', category: 'web', icon: 'fa-solid fa-face-grimace',
    desc: 'The crypto market’s Fear & Greed index today, against yesterday, last week and last month.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'history', label: 'Last 30 days', type: 'bool', default: true }],
    render(c, { props: p, extra }) {
      c.classList.add('w-xb', 'w-fear-greed');
      add(c, head('FEAR & GREED', 'CRYPTO'));
      withFeed(c, extra, 'b_feargreed', {}, (f) => {
        const main = add(h('div', 'xb-fg'), add(h('div', 'xb-fg-dial'), halfGauge(f.value),
          add(h('div', 'xb-fg-read'), h('span', `xb-fg-v ${fgZone(f.value)}`, f.value), h('span', 'xb-fg-l', f.label))));
        const cmp = h('div', 'xb-fg-cmp');
        for (const [k, v] of [['YESTERDAY', f.yesterday], ['WEEK', f.week], ['MONTH', f.month]]) {
          if (v >= 0) add(cmp, add(h('div', 'xb-fg-c'), h('span', 'kicker', k), h('span', `xb-fg-n ${fgZone(v)}`, v)));
        }
        add(main, add(h('div', 'xb-fg-side'), cmp, p.history && (f.history || []).length > 2 ? add(h('div', 'xb-fg-spark'), K.spark(f.history, 'gpu', 100, true)) : null));
        return add(c, main);
      });
    },
  });

  // WMO weather codes: a glyph, by day and by night.
  const WX = (code, day) => {
    if (code === 0) return day ? '☀' : '☾';
    if (code <= 2) return day ? '⛅' : '☁';
    if (code === 3) return '☁';
    if (code <= 48) return '🌫';
    if (code <= 57) return '🌦';
    if (code <= 67) return '🌧';
    if (code <= 77) return '🌨';
    if (code <= 82) return '🌧';
    if (code <= 86) return '🌨';
    return '⛈';
  };
  W.define({
    id: 'hourly-forecast', family: ['weather', 3], name: 'Hourly forecast', category: 'web', icon: 'fa-solid fa-cloud-sun-rain',
    desc: 'Temperature and the chance of rain hour by hour for a city, from Open-Meteo.',
    size: { min: [3, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'city', label: 'City', type: 'text', default: 'Bucharest' },
      { key: 'units', label: 'Units', type: 'select', default: 'c', options: [['c', '°C'], ['f', '°F']] },
      { key: 'hours', label: 'Hours ahead', type: 'number', default: 24, min: 6, max: 48 },
      { key: 'rain', label: 'Rain chance bars', type: 'bool', default: true },
    ],
    render(c, { props: p, extra, tile }) {
      c.classList.add('w-xb', 'w-hourly-forecast');
      const hd = head(String(p.city || 'FORECAST').toUpperCase(), '');
      add(c, hd);
      withFeed(c, extra, 'b_hourly', { city: p.city, units: p.units, hours: p.hours }, (f) => {
        const hrs = (f.hours || []).filter((x) => typeof x.temp === 'number');
        if (hrs.length < 2) return none(c, 'no forecast');
        const temps = hrs.map((x) => x.temp);
        const lo = Math.min(...temps), hi = Math.max(...temps);
        add(hd, h('span', 'meta', `${Math.round(lo)}° … ${Math.round(hi)}°${f.unit}`));
        const n = hrs.length;
        const labels = Math.max(2, Math.floor(((tile && tile.w) || 8) * 1.6));
        const step = Math.max(1, Math.ceil(n / labels));
        const at = (i) => `${(((i + 0.5) / n) * 100).toFixed(3)}%`;
        const top = h('div', 'xb-hrow xb-htop');
        const foot = h('div', 'xb-hrow xb-hfoot');
        hrs.forEach((x, i) => {
          if (i % step) return;
          const lab = add(h('span', 'xb-hl'), h('span', 'g', WX(x.code, x.day)), h('b', null, `${Math.round(x.temp)}°`));
          lab.style.left = at(i);
          add(top, lab);
          const hr = h('span', `xb-hl${i === 0 ? ' now' : ''}`, i === 0 ? 'now' : x.t);
          hr.style.left = at(i);
          add(foot, hr);
        });
        const s = svg('svg', { class: 'spark xb-hline', viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none' });
        const sp = hi - lo || 1;
        const pts = hrs.map((x, i) => `${(i + 0.5).toFixed(2)},${(88 - ((x.temp - lo) / sp) * 76).toFixed(2)}`).join(' ');
        s.append(svg('polygon', { points: `0.5,100 ${pts} ${(n - 0.5).toFixed(2)},100`, class: 'area' }), svg('polyline', { points: pts, 'vector-effect': 'non-scaling-stroke' }));
        add(c, top, add(h('div', 'xb-hchart'), s));
        if (p.rain) {
          const rain = h('div', 'xb-hrain');
          for (const x of hrs) {
            const b = h('span', `xb-rb${x.pop >= 60 ? ' wet' : ''}`);
            b.style.height = `${Math.max(2, Math.min(100, x.pop || 0))}%`;
            add(rain, b);
          }
          add(c, rain);
        }
        return add(c, foot);
      });
    },
  });

  W.define({
    id: 'earthquakes', rows: '.xb-list', fill: '.xb-list', name: 'Earthquakes', category: 'web', icon: 'fa-solid fa-house-crack',
    desc: 'The latest earthquakes worldwide above a magnitude, from the USGS.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'min', label: 'Magnitude', type: 'select', default: '4.5', options: [['2.5', '2.5 and up'], ['4.5', '4.5 and up'], ['significant', 'Significant only']] },
      { key: 'period', label: 'Period', type: 'select', default: 'day', options: [['day', 'Last 24 hours'], ['week', 'Last 7 days']] },
      { key: 'count', label: 'Rows', type: 'number', default: 8, min: 1, max: 12 },
      OPEN_PROP,
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-xb', 'w-earthquakes');
      const hd = head('EARTHQUAKES', '');
      add(c, hd);
      withFeed(c, extra, 'b_quakes', { min: p.min, period: p.period }, (f) => {
        add(hd, h('span', 'meta', `${f.count} · ${f.min === 'significant' ? 'SIGNIFICANT' : `M${f.min}+`} · ${f.period === 'week' ? '7D' : '24H'}`));
        const l = h('div', 'xb-list');
        for (const q of (f.items || []).slice(0, Math.min(p.count, fit(tile)))) {
          const tone = q.mag >= 6 ? 'hot' : q.mag >= 5 ? 'warn' : '';
          add(l, add(item('', q.url, p.open, act, preview), h('span', `xb-mag ${tone}`, typeof q.mag === 'number' ? q.mag.toFixed(1) : '—'),
            add(h('span', 'xb-body'), h('span', 'xb-title', q.place || 'Unknown place')),
            q.tsunami ? h('span', 'ds-chip bad', 'TSUNAMI') : null, h('span', 'xb-side', agoText(q.time))));
        }
        if (!l.childElementCount) add(l, h('div', 'why', 'all quiet'));
        return add(c, l);
      });
    },
  });

  W.define({
    id: 'fx-trend', name: 'Exchange rate trend', category: 'web', icon: 'fa-solid fa-chart-line',
    desc: 'One exchange rate over the last week, month, quarter or year, from the European Central Bank.',
    size: { min: [2, 2], def: [4, 2], max: [12, 6] },
    props: [
      { key: 'base', label: 'From', type: 'text', default: 'EUR' },
      { key: 'to', label: 'To', type: 'text', default: 'USD' },
      { key: 'days', label: 'Period', type: 'select', default: '30', options: [['7', 'Week'], ['30', 'Month'], ['90', 'Quarter'], ['365', 'Year']] },
    ],
    render(c, { props: p, extra }) {
      c.classList.add('w-xb', 'w-fx-trend');
      const base = String(p.base || 'EUR').toUpperCase(), to = String(p.to || 'USD').toUpperCase();
      const hd = head(`${base} → ${to}`, '');
      add(c, hd);
      withFeed(c, extra, 'b_fxtrend', { base, to, days: Number(p.days) || 30 }, (f) => {
        const pts = f.points || [];
        const last = pts[pts.length - 1], first = pts[0];
        const ch = first > 0 ? (last / first - 1) * 100 : 0;
        const fmt = (v) => (v >= 100 ? v.toFixed(2) : v >= 10 ? v.toFixed(3) : v.toFixed(4));
        add(hd, h('span', 'meta', f.end));
        add(c, add(h('div', 'xb-fx'), h('span', 'xb-fx-v', fmt(last)),
          h('span', `xb-chg ${ch >= 0 ? 'up' : 'down'}`, `${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)}%`)));
        add(c, add(h('div', 'chart xb-fx-chart'), rangeLine(pts)));
        return add(c, add(h('div', 'xb-fx-range'), h('span', null, `low ${fmt(f.min)}`), h('span', null, `${pts.length} days`), h('span', null, `high ${fmt(f.max)}`)));
      });
    },
  });

  W.define({
    id: 'public-holidays', rows: '.xb-list', fill: '.xb-list', name: 'Public holidays', category: 'web', icon: 'fa-solid fa-umbrella-beach',
    desc: 'The next public holidays in your country and how many days until each.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [
      { key: 'country', label: 'Country (two letters)', type: 'text', default: 'RO' },
      { key: 'count', label: 'Holidays', type: 'number', default: 5, min: 1, max: 12 },
      { key: 'local', label: 'Local names', type: 'bool', default: false },
    ],
    render(c, { props: p, extra, tile }) {
      c.classList.add('w-xb', 'w-public-holidays');
      const cc = String(p.country || 'RO').toUpperCase().slice(0, 2);
      add(c, head('HOLIDAYS', cc));
      withFeed(c, extra, 'b_holidays', { country: cc, count: p.count }, (f) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const days = (d) => Math.round((new Date(`${d}T00:00:00`).getTime() - today.getTime()) / 864e5);
        const when = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
        const items = f.items || [];
        if (!items.length) return none(c, 'none coming up');
        const [first, ...rest] = items;
        const nm = (x) => (p.local && x.local ? x.local : x.name);
        const n0 = days(first.date);
        const d0 = shortDate(new Date(`${first.date}T12:00:00`).getTime());
        add(c, add(h('div', 'xb-hol-next'), h('span', `xb-hol-n${n0 <= 0 ? ' today' : ''}`, n0 <= 0 ? 'TODAY' : n0),
          add(h('span', 'xb-body'), h('span', 'xb-hol-name', nm(first)),
            h('span', 'xb-sub', n0 <= 0 ? d0 : `${n0 === 1 ? 'day' : 'days'} to go · ${d0}`))));
        const l = h('div', 'xb-list');
        for (const x of rest.slice(0, Math.max(0, Math.min(p.count, fit(tile)) - 2))) {
          add(l, add(h('div', 'xb-item'), h('span', 'xb-date', shortDate(new Date(`${x.date}T12:00:00`).getTime())),
            add(h('span', 'xb-body'), h('span', 'xb-title', nm(x))), h('span', 'xb-side', when(days(x.date)))));
        }
        return add(c, l);
      });
    },
  });

  W.define({
    id: 'rocket-launches', rows: '.xb-list', fill: '.xb-list', name: 'Rocket launches', category: 'web', icon: 'fa-solid fa-rocket',
    desc: 'A live countdown to the next rocket launch anywhere, and the ones after it.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [{ key: 'count', label: 'Launches', type: 'number', default: 4, min: 1, max: 8 }],
    render(c, { props: p, extra, tile }) {
      c.classList.add('w-xb', 'w-rocket-launches');
      const hd = head('NEXT LAUNCH', '');
      add(c, hd);
      withFeed(c, extra, 'b_launches', { count: p.count }, (f) => {
        const now = Date.now();
        const items = (f.items || []).filter((x) => x.net > now - 3600e3);
        if (!items.length) return none(c, 'nothing scheduled');
        const [first, ...rest] = items;
        const go = /^go$/i.test(first.status);
        add(hd, h('span', `ds-chip ${go ? 'good' : 'warn'}`, (first.status || 'TBD').toUpperCase()));
        const left = first.net - now;
        const s = Math.max(0, Math.round(left / 1000));
        const t = left <= 0 ? 'LIFTOFF' : `T−${Math.floor(s / 86400) > 0 ? `${Math.floor(s / 86400)}d ` : ''}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
        add(c, h('div', 'xb-t', t));
        add(c, add(h('div', 'xb-launch'), h('div', 'xb-title', first.name), h('div', 'xb-sub', [first.provider, first.where].filter(Boolean).join(' · '))));
        const l = h('div', 'xb-list');
        for (const x of rest.slice(0, Math.max(0, Math.min(p.count - 1, fit(tile) - 3)))) {
          add(l, add(h('div', 'xb-item'), h('span', 'xb-date', shortDate(x.net)), add(h('span', 'xb-body'), h('span', 'xb-title', x.name)), h('span', 'xb-side', `in ${span(x.net - now)}`)));
        }
        if (l.childElementCount) add(c, l);
        return c;
      });
    },
  });

  // =========================================================== desktop control

  const sys = (extra, d) => (extra && extra.system ? extra.system[d] : undefined);
  // Run a desktop action; a failure shows on the tile for a few seconds.
  function run(act, tile, method, params) {
    const st = state(`xbds:${tile.id}`);
    const pr = act('system', { method, params: params || {} });
    if (pr && typeof pr.then === 'function') {
      return pr.then((r) => {
        if (r && r.ok === false && !r.preview) { st.error = r.error || 'failed'; st.errorUntil = Date.now() + 6000; }
        return r;
      });
    }
    return Promise.resolve(pr);
  }
  function errorLine(c, tile) {
    const st = state(`xbds:${tile.id}`);
    if (st.error && Date.now() < st.errorUntil) add(c, h('div', 'ds-error', st.error));
  }

  const TRI = [['keep', 'Leave as is'], ['on', 'On'], ['off', 'Off']];
  const PROFILES = [['keep', 'Leave as is'], ['power-saver', 'Power saver'], ['balanced', 'Balanced'], ['performance', 'Performance']];
  const SCENE_DEFAULTS = [
    { name: 'Focus', icon: 'fa-solid fa-bullseye', dnd: 'on', dark: 'keep', night: 'keep', profile: 'performance' },
    { name: 'Evening', icon: 'fa-solid fa-moon', dnd: 'keep', dark: 'on', night: 'on', profile: 'keep' },
    { name: 'Day', icon: 'fa-solid fa-sun', dnd: 'off', dark: 'off', night: 'off', profile: 'balanced' },
  ];
  const sceneProps = [];
  SCENE_DEFAULTS.forEach((d, i) => {
    const n = i + 1;
    sceneProps.push(
      { key: `s${n}name`, label: `Scene ${n}: name (empty hides it)`, type: 'text', default: d.name },
      { key: `s${n}dnd`, label: `Scene ${n}: Do Not Disturb`, type: 'select', default: d.dnd, options: TRI },
      { key: `s${n}dark`, label: `Scene ${n}: dark style`, type: 'select', default: d.dark, options: TRI },
      { key: `s${n}night`, label: `Scene ${n}: Night Light`, type: 'select', default: d.night, options: TRI },
      { key: `s${n}profile`, label: `Scene ${n}: power profile`, type: 'select', default: d.profile, options: PROFILES });
  });
  // The steps a scene needs from where the desktop is now.
  function sceneSteps(sc, d, pw) {
    const out = [];
    const desk = d && d.available;
    const nl = (d && d.nightLight) || {};
    if (desk && sc.dnd !== 'keep' && !!d.dnd !== (sc.dnd === 'on')) out.push(['desktop.setDnd', { on: sc.dnd === 'on' }]);
    if (desk && sc.dark !== 'keep' && !!d.darkStyle !== (sc.dark === 'on')) out.push(['desktop.setDarkStyle', { dark: sc.dark === 'on' }]);
    if (desk && sc.night !== 'keep' && !!nl.enabled !== (sc.night === 'on')) out.push(['desktop.setNightLight', { enabled: sc.night === 'on' }]);
    const prof = pw && pw.profile;
    if (prof && prof.available && sc.profile !== 'keep' && prof.active !== sc.profile && (!(prof.profiles || []).length || prof.profiles.includes(sc.profile)))
      out.push(['power.setProfile', { profile: sc.profile }]);
    return out;
  }
  function sceneSummary(sc) {
    const bits = [];
    if (sc.dnd !== 'keep') bits.push(sc.dnd === 'on' ? 'quiet' : 'banners');
    if (sc.dark !== 'keep') bits.push(sc.dark === 'on' ? 'dark' : 'light');
    if (sc.night !== 'keep') bits.push(sc.night === 'on' ? 'night light' : 'no night light');
    if (sc.profile !== 'keep') bits.push((PROFILES.find(([k]) => k === sc.profile) || [0, sc.profile])[1].toLowerCase());
    return bits.join(' · ') || 'nothing set';
  }
  W.define({
    id: 'desktop-scenes', name: 'Desktop scenes', category: 'desktop', icon: 'fa-solid fa-wand-magic-sparkles', system: ['desktop', 'power'],
    desc: 'One tap sets Do Not Disturb, dark style, Night Light and the power profile together: Focus, Evening, Day, or your own.',
    size: { min: [3, 1], def: [6, 2], max: [16, 4] },
    props: sceneProps,
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-ds', 'w-xb', 'w-desktop-scenes');
      const d = sys(extra, 'desktop'), pw = sys(extra, 'power');
      if (d === undefined && pw === undefined) { K.skeleton(c, 2); return; }
      if (!(d && d.available) && !(pw && pw.profile && pw.profile.available))
        return none(c, 'Scenes unavailable', (d && d.reason) || 'GNOME settings and power profiles were not found');
      const st = state(`xbds:${tile.id}`);
      const row = h('div', 'xb-scenes');
      SCENE_DEFAULTS.forEach((def, i) => {
        const n = i + 1;
        const sc = { name: String(p[`s${n}name`] || '').trim(), dnd: p[`s${n}dnd`], dark: p[`s${n}dark`], night: p[`s${n}night`], profile: p[`s${n}profile`] };
        if (!sc.name) return;
        const set = sceneSummary(sc) !== 'nothing set';
        const steps = sceneSteps(sc, d, pw);
        const on = set && !steps.length;
        const busy = st.busy === n && Date.now() - (st.busyAt || 0) < 8000;
        add(row, add(button(`xb-scene${on ? ' on' : ''}${busy ? ' busy' : ''}${set ? '' : ' empty'}`, null, async () => {
          if (!steps.length || busy) return;
          st.busy = n;
          st.busyAt = Date.now();
          for (const [m, prm] of steps) {
            const r = await run(act, tile, m, prm);
            if (r && r.ok === false) break;
          }
          st.busy = 0;
        }), add(h('span', 'qi'), icon(def.icon)), add(h('span', 'qt'), h('span', 'ql', sc.name), h('span', 'qs', on ? 'active' : sceneSummary(sc)))));
      });
      if (!row.childElementCount) return none(c, 'No scenes', 'name one in the tile’s settings');
      add(c, row);
      errorLine(c, tile);
    },
  });

  const SLEEP_ACTIONS = [['suspend', 'Suspend'], ['hibernate', 'Hibernate'], ['powerOff', 'Power off'], ['lock', 'Lock the screen']];
  W.define({
    id: 'shutdown-timer', name: 'Shutdown timer', category: 'desktop', icon: 'fa-solid fa-power-off', system: ['session'],
    desc: 'Suspend, hibernate, power off or lock the computer after a while; music pauses first. Runs while the panel is on.',
    size: { min: [2, 2], def: [4, 2], max: [10, 4] },
    props: [
      { key: 'action', label: 'When time is up', type: 'select', default: 'suspend', options: SLEEP_ACTIONS },
      { key: 'presets', label: 'Minutes (comma separated)', type: 'text', default: '15, 30, 60, 90' },
      { key: 'pause', label: 'Pause media first', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile, preview, rerender }) {
      c.classList.add('w-ds', 'w-xb', 'w-shutdown-timer');
      const se = sys(extra, 'session');
      const action = SLEEP_ACTIONS.some(([k]) => k === p.action) ? p.action : 'suspend';
      const label = SLEEP_ACTIONS.find(([k]) => k === action)[1];
      const st = state(`xbshutdown:${tile.id}`, { until: 0, timer: 0 });
      const hd = head('SHUTDOWN TIMER', label.toUpperCase());
      add(c, hd);
      if (se === undefined) { add(c, h('div', 'why ds-wait', 'Reading session…')); return; }
      if (!se || se.available === false) return none(c, 'Session unavailable', (se && se.reason) || '');
      const can = action === 'lock' || !se.can || !(action in se.can) || se.can[action] === 'yes' || se.can[action] === 'challenge';
      if (!can) return none(c, `${label} is not allowed here`, 'pick another action in the tile’s settings');
      const stop = () => { clearTimeout(st.timer); st.timer = 0; st.until = 0; };
      const start = (ms) => {
        if (preview) return;
        clearTimeout(st.timer);
        st.until = Date.now() + ms;
        // One timer per tile, kept in the tile's state so redraws keep it.
        const tick = () => {
          const left = st.until - Date.now();
          if (!st.until) return;
          if (left > 1000) { st.timer = setTimeout(tick, Math.min(left - 500, 30000)); return; }
          st.until = 0;
          st.timer = 0;
          if (p.pause) act('media', 'pause');
          setTimeout(() => run(act, tile, `session.${action}`), p.pause ? 1500 : 0);
        };
        st.timer = setTimeout(tick, Math.min(ms, 30000));
        rerender();
      };
      const left = st.until ? st.until - Date.now() : 0;
      if (left > 0) {
        const s = Math.ceil(left / 1000);
        const hh = Math.floor(s / 3600);
        add(c, h('div', `xb-sleep-t${s <= 60 ? ' soon' : ''}`, `${hh ? `${hh}:` : ''}${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`));
        add(c, add(h('div', 'xb-sleep-btns'),
          button('xb-pill', '+15 MIN', () => { start(left + 15 * 60000); }),
          button('xb-pill accent', 'CANCEL', () => { stop(); rerender(); })));
      } else {
        const mins = String(p.presets || '').split(/[\s,;]+/).map(Number).filter((n) => n > 0 && n <= 24 * 60).slice(0, 6);
        const row = h('div', 'xb-sleep-presets');
        for (const m of mins.length ? mins : [15, 30, 60, 90]) {
          add(row, add(button('xb-preset', null, () => start(m * 60000)), add(h('span', 'n'), h('b', null, m >= 60 && m % 60 === 0 ? m / 60 : m), h('small', null, m >= 60 && m % 60 === 0 ? ' h' : ' min'))));
        }
        add(c, row);
        add(c, h('div', 'ds-sub', `Tap a time: then ${label.toLowerCase()}${p.pause ? ', after pausing media' : ''}`));
      }
      errorLine(c, tile);
    },
  });

  // ==================================================================== system

  // A longer history than the kit's two minutes: ten-second buckets for an
  // hour, plus each metric's low, high and average since the last reset. Fed
  // from every sensor sample (the kit's sample is wrapped once), so it keeps
  // counting while the tile is on another page.
  const BUCKET_MS = 10000, KEEP = 360;
  const rec = W.xbLong = W.xbLong || { buckets: [], cur: null, peaks: {}, since: Date.now() };
  function record(s, now) {
    if (!s || typeof s !== 'object') return;
    const t = now || Date.now();
    const slot = Math.floor(t / BUCKET_MS);
    if (!rec.cur || rec.cur.slot !== slot) {
      if (rec.cur) {
        const out = { at: rec.cur.slot * BUCKET_MS, v: {} };
        for (const [k, a] of Object.entries(rec.cur.acc)) out.v[k] = a.n ? a.sum / a.n : -1;
        rec.buckets.push(out);
        while (rec.buckets.length > KEEP) rec.buckets.shift();
      }
      rec.cur = { slot, acc: {} };
    }
    for (const [id, m] of Object.entries(METRICS)) {
      let v;
      try { v = m.get(s); } catch { v = -1; }
      if (!(typeof v === 'number' && v >= 0 && Number.isFinite(v))) continue;
      const a = rec.cur.acc[id] || (rec.cur.acc[id] = { sum: 0, n: 0 });
      a.sum += v; a.n += 1;
      const pk = rec.peaks[id] || (rec.peaks[id] = { max: -Infinity, maxAt: 0, min: Infinity, sum: 0, n: 0 });
      if (v > pk.max) { pk.max = v; pk.maxAt = t; }
      if (v < pk.min) pk.min = v;
      pk.sum += v; pk.n += 1;
    }
  }
  rec.record = record;
  rec.reset = () => { rec.peaks = {}; rec.since = Date.now(); };
  if (!(K.sample && K.sample.xbWrapped)) {
    const orig = K.sample;
    const wrapped = function sample(s) {
      const r = orig.apply(this, arguments);
      try { record(s); } catch { /* the long history must never break sampling */ }
      return r;
    };
    wrapped.xbWrapped = true;
    K.sample = wrapped;
  }
  // The last `minutes` of one metric in `cols` columns (-1 where unknown).
  function lastMinutes(id, minutes, cols) {
    const now = Date.now();
    const from = now - minutes * 60000;
    const per = (minutes * 60000) / cols;
    const sums = new Array(cols).fill(0), ns = new Array(cols).fill(0);
    const all = [...rec.buckets];
    if (rec.cur && rec.cur.acc[id] && rec.cur.acc[id].n) all.push({ at: rec.cur.slot * BUCKET_MS, v: { [id]: rec.cur.acc[id].sum / rec.cur.acc[id].n } });
    for (const b of all) {
      if (b.at < from) continue;
      const v = b.v[id];
      if (!(v >= 0)) continue;
      const i = Math.min(cols - 1, Math.floor((b.at - from) / per));
      sums[i] += v; ns[i] += 1;
    }
    return sums.map((sum, i) => (ns[i] ? sum / ns[i] : -1));
  }
  const METRIC_PICK = () => [['none', 'None'], ...K.metricOptions()];
  const metricText = (id, v) => (v >= 0 ? `${K.metricValueText(METRICS[id], v)}${METRICS[id].unit && METRICS[id].unit !== '%' ? ` ${METRICS[id].unit}` : METRICS[id].unit}` : '—');

  W.define({
    id: 'hour-heatmap', name: 'Last hour', category: 'system', icon: 'fa-solid fa-table-cells',
    readings: true,
    desc: 'Up to four readings over the last 15, 30 or 60 minutes as heat strips, so you can see when the machine was busy or hot.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'minutes', label: 'Window', type: 'select', default: '60', options: [['15', '15 minutes'], ['30', '30 minutes'], ['60', '60 minutes']] },
      { key: 'm1', label: 'Row 1', type: 'select', default: 'cpu', options: METRIC_PICK() },
      { key: 'm2', label: 'Row 2', type: 'select', default: 'gpu', options: METRIC_PICK() },
      { key: 'm3', label: 'Row 3', type: 'select', default: 'ram', options: METRIC_PICK() },
      { key: 'm4', label: 'Row 4', type: 'select', default: 'cpuTemp', options: METRIC_PICK() },
    ],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-xb', 'w-hour-heatmap');
      const minutes = [15, 30, 60].includes(Number(p.minutes)) ? Number(p.minutes) : 60;
      const ids = [p.m1, p.m2, p.m3, p.m4].filter((id) => id && METRICS[id]);
      const covered = rec.buckets.length ? Math.min(minutes, Math.round((Date.now() - rec.buckets[0].at) / 60000)) : 0;
      add(c, head(`LAST ${minutes} MIN`, covered < minutes ? `recording · ${covered} min so far` : ''));
      if (!ids.length) return none(c, 'no readings chosen', 'pick some in the tile’s settings');
      const cols = Math.max(15, Math.min(60, Math.round(((tile && tile.w) || 6) * 5)));
      const grid = h('div', 'xb-heat');
      for (const id of ids) {
        const m = METRICS[id];
        const vals = lastMinutes(id, minutes, cols);
        const known = vals.filter((v) => v >= 0);
        const full = m.max || Math.max(1, ...known) || 1;
        const strip = h('div', 'xb-strip');
        strip.style.setProperty('--n', String(cols));
        for (const v of vals) {
          const cell = h('i', v >= 0 ? '' : 'gap');
          if (v >= 0) {
            const f = Math.max(0, Math.min(1, v / full));
            cell.style.setProperty('--f', f.toFixed(3));
            if (m.hot && f >= m.hot) cell.className = 'hot';
            else if (m.warn && f >= m.warn) cell.className = 'warn';
          }
          add(strip, cell);
        }
        add(grid, add(h('div', 'xb-hrow2'), h('span', 'kicker', m.short), strip, h('span', 'xb-now', metricText(id, m.get(s || {})))));
      }
      add(c, grid);
      add(c, add(h('div', 'xb-axis'), h('span', null, `−${minutes} min`), h('span', null, 'now')));
    },
  });

  W.define({
    id: 'session-peaks', name: 'Session peaks', category: 'system', icon: 'fa-solid fa-arrow-up-wide-short',
    desc: 'The highest, average and lowest readings since you last reset: how hot the GPU got in that game, how high the power went.',
    size: { min: [3, 2], def: [5, 3], max: [12, 6] },
    props: [
      { key: 'm1', label: 'Reading 1', type: 'select', default: 'cpuTemp', options: METRIC_PICK() },
      { key: 'm2', label: 'Reading 2', type: 'select', default: 'gpuTemp', options: METRIC_PICK() },
      { key: 'm3', label: 'Reading 3', type: 'select', default: 'cpu', options: METRIC_PICK() },
      { key: 'm4', label: 'Reading 4', type: 'select', default: 'power', options: METRIC_PICK() },
      { key: 'low', label: 'Show the lowest', type: 'bool', default: false },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-xb', 'w-session-peaks');
      const st = state(`xbpeaks:${tile.id}`, {});
      const hd = head('PEAKS', `since ${agoText(rec.since) === 'now' ? 'just now' : `${agoText(rec.since)} ago`}`);
      add(c, hd);
      const ids = [p.m1, p.m2, p.m3, p.m4].filter((id) => id && METRICS[id]);
      if (!ids.length) return none(c, 'no readings chosen', 'pick some in the tile’s settings');
      const t = h('div', `xb-peaks${p.low ? ' low' : ''}`);
      add(t, h('span', 'th', ''), h('span', 'th r', 'HIGH'), h('span', 'th r', 'AVG'), p.low ? h('span', 'th r', 'LOW') : null, h('span', 'th r', 'WHEN'));
      for (const id of ids) {
        const m = METRICS[id];
        const pk = rec.peaks[id];
        const has = pk && pk.n > 0;
        const hot = has && m.max && m.hot && pk.max / m.max >= m.hot;
        add(t, h('span', 'kicker', m.short), h('span', `r v${hot ? ' hot' : ''}`, has ? metricText(id, pk.max) : '—'),
          h('span', 'r dim', has ? metricText(id, pk.sum / pk.n) : '—'), p.low ? h('span', 'r dim', has ? metricText(id, pk.min) : '—') : null,
          h('span', 'r dim', has ? agoText(pk.maxAt) : ''));
      }
      add(c, t);
      add(hd, confirmButton('xb-pill', 'RESET', 'SURE?', st, 'reset', () => { if (!preview) { rec.reset(); rerender(); } }));
    },
  });

  // Data usage: the agent reports bytes since boot on the main interface;
  // this keeps a running total in the tile's settings across reboots and
  // starts again each day, week or month (or when you reset it).
  const GiB = (v) => (v >= 1024 ? `${(v / 1024).toFixed(2)} TiB` : v >= 1 ? `${v.toFixed(v >= 100 ? 0 : 2)} GiB` : `${Math.round(v * 1024)} MiB`);
  function periodKey(period, resetDay, now) {
    const d = new Date(now);
    if (period === 'day') return `d${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (period === 'week') {
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      return `w${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
    }
    if (period === 'month') {
      const rd = Math.max(1, Math.min(28, Number(resetDay) || 1));
      const m = d.getDate() >= rd ? new Date(d.getFullYear(), d.getMonth(), rd) : new Date(d.getFullYear(), d.getMonth() - 1, rd);
      return `m${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
    }
    return 'manual';
  }
  // When the period that started at key ends (for the pace estimate).
  function periodBounds(key) {
    const m = /^([dwm])(\d+)-(\d+)-(\d+)$/.exec(key || '');
    if (!m) return null;
    const start = new Date(Number(m[2]), Number(m[3]) - 1, Number(m[4]));
    const end = m[1] === 'd' ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      : m[1] === 'w' ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
        : new Date(start.getFullYear(), start.getMonth() + 1, start.getDate());
    return { start: start.getTime(), end: end.getTime() };
  }
  // The meter's next state from the counters now; save says whether to write it.
  function meterStep(meter, cur, key, now, savedAt) {
    const m = meter && typeof meter === 'object' && meter.base ? JSON.parse(JSON.stringify(meter)) : null;
    if (!m || m.key !== key) {
      return { meter: { key, since: now, base: { ...cur }, acc: { rx: 0, tx: 0 }, last: { ...cur } }, save: true };
    }
    let save = false;
    // A counter that went down: a reboot (or another interface). Bank what
    // was counted up to the last save and count on from zero.
    const changed = cur.iface !== m.last.iface;
    if (changed || cur.rx < m.last.rx - 0.0005 || cur.tx < m.last.tx - 0.0005) {
      m.acc.rx += Math.max(0, m.last.rx - m.base.rx);
      m.acc.tx += Math.max(0, m.last.tx - m.base.tx);
      m.base = changed ? { ...cur } : { rx: 0, tx: 0 };
      save = true;
    }
    if (!save && now - (savedAt || 0) > 10 * 60000 && (cur.rx - m.last.rx > 0.001 || cur.tx - m.last.tx > 0.001)) save = true;
    m.last = { ...cur };
    return { meter: m, save };
  }
  const usedOf = (m, cur) => ({ rx: m.acc.rx + Math.max(0, cur.rx - m.base.rx), tx: m.acc.tx + Math.max(0, cur.tx - m.base.tx) });

  W.define({
    id: 'data-usage', family: 'network', name: 'Data usage', category: 'system', icon: 'fa-solid fa-right-left',
    readings: true,
    desc: 'Data downloaded and uploaded this day, week or month (kept across reboots), against an optional cap with a pace estimate.',
    size: { min: [2, 2], def: [4, 2], max: [10, 6] },
    props: [
      { key: 'period', label: 'Count', type: 'select', default: 'month', options: [['day', 'Each day'], ['week', 'Each week'], ['month', 'Each month'], ['manual', 'Until I reset it']] },
      { key: 'resetDay', label: 'Month starts on day', type: 'number', default: 1, min: 1, max: 28 },
      { key: 'cap', label: 'Cap in GiB (0 = none)', type: 'number', default: 0, min: 0, max: 100000 },
    ],
    render(c, { s, props: p, act, tile, preview }) {
      c.classList.add('w-xb', 'w-data-usage');
      const st = state(`xbdata:${tile.id}`, { savedAt: Date.now(), meter: null });
      const titles = { day: 'TODAY', week: 'THIS WEEK', month: 'THIS MONTH', manual: 'DATA USED' };
      const hd = head(titles[p.period] || 'DATA USED', '');
      add(c, hd);
      if (!(s && s.netRxTotalGiB >= 0 && s.netTxTotalGiB >= 0)) return none(c, 'waiting for the counters', 'the agent reports traffic on the main interface');
      const now = Date.now();
      const cur = { rx: s.netRxTotalGiB, tx: s.netTxTotalGiB, iface: s.netInterface };
      const key = periodKey(p.period, p.resetDay, now);
      // Ours is the newest once written (the saved settings catch up a moment later).
      const save = saver(preview, act);
      const step = meterStep(st.meter && st.meter.key === key ? st.meter : p.meter, cur, key, now, st.savedAt);
      st.meter = step.meter;
      if (step.save) { st.savedAt = now; save({ meter: step.meter }); }
      const used = usedOf(step.meter, cur);
      const total = used.rx + used.tx;
      const pb = periodBounds(key);
      // Counting began after the period did (first use, or reset): say since when.
      const late = !pb || step.meter.since > pb.start + 60000;
      add(hd, h('span', 'meta', late ? `since ${shortDate(step.meter.since)}` : (s.netInterface || '')));
      add(c, add(h('div', 'xb-du'), h('span', 'xb-du-v', GiB(total)), add(h('span', 'xb-du-io'), h('span', null, `↓ ${GiB(used.rx)}`), h('span', null, `↑ ${GiB(used.tx)}`))));
      const cap = Number(p.cap) || 0;
      if (cap > 0) {
        const f = total / cap;
        add(c, bar(f, f >= 0.95 ? 'hot' : f >= 0.8 ? 'warn' : ''));
        let pace = '';
        const from = pb ? Math.max(pb.start, step.meter.since) : 0;
        if (pb && now - from > 3 * 3600e3) {
          const est = (total / (now - from)) * (pb.end - from);
          pace = ` · on pace for ${GiB(est)}`;
        }
        add(c, h('div', `ds-sub${f >= 1 ? ' xb-over' : ''}`, `${Math.round(f * 100)}% of ${GiB(cap)}${pace}`));
      }
      if (p.period === 'manual') {
        add(c, add(h('div', 'ds-actions'), confirmButton('xb-pill', 'RESET', 'SURE?', st, 'reset', () => {
          if (preview) return;
          st.meter = { key: 'manual', since: Date.now(), base: { ...cur }, acc: { rx: 0, tx: 0 }, last: { ...cur } };
          st.savedAt = Date.now();
          save({ meter: st.meter });
        })));
      }
    },
  });
  W.registry['data-usage'].meterStep = meterStep;   // for the tests
  W.registry['data-usage'].periodKey = periodKey;
})(typeof window !== 'undefined' ? window : globalThis);
