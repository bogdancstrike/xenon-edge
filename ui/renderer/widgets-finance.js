// Xenon-Edge widgets (widgets-finance). SPDX-License-Identifier: GPL-3.0-or-later
//
// The Finance & markets category: live quotes, a watchlist, movers, world
// indices, crypto movers, a portfolio, precious metals and exchange hours
// (market data through the fin_* feeds in feeds-finance.js, keyless), and
// money tools that work offline: a currency converter, a monthly budget, a
// spending log, a savings goal, bills, loan and compound-interest
// calculators, net worth, a salary ticker, inflation and a payday countdown.
//
// Money is formatted by Intl.NumberFormat in the tile's currency, in tabular
// figures. What a tap changes is saved in the tile's props (never in the
// editor's preview). Previews show sample data, marked SAMPLE, until the
// real answer arrives.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, svg, none, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'finance')) W.CATEGORIES.push({ id: 'finance', label: 'Finance & markets', icon: 'fa-solid fa-chart-line' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const lines = (text, max = 40) => String(text || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, max);

  // The tile in pixels: the real rect on the panel and in previews, the grid
  // cell size (143.6 x 101 with 14 px gaps) otherwise.
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 30);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  // Heights of the shared pieces, from the same clamps as the CSS.
  const headPx = (d) => clamp(0.62 * d.fs, 12, 19) * 1.35 + d.gap;
  const rowFont = (d) => clamp(0.72 * d.fs, 12, 22);

  // ------------------------------------------------------------ formatting
  const NF = new Map();
  function nf(opts) {
    const k = `${K.locale() || ''}|${JSON.stringify(opts)}`;
    if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat(K.locale(), opts)); } catch { NF.set(k, null); } }
    return NF.get(k);
  }
  const minus = (s) => s.replace(/-/g, '−');
  // A plain number with grouping and a fixed number of decimals.
  function num(v, dp = 2, sign) {
    if (!finite(v)) return '—';
    const f = nf({ minimumFractionDigits: dp, maximumFractionDigits: dp, signDisplay: sign ? 'exceptZero' : 'auto' });
    return f ? minus(f.format(v)) : v.toFixed(dp);
  }
  // Decimals a price needs: none above 100 000, two from 1, more below.
  const priceDp = (a) => (a >= 1e5 ? 0 : a >= 1 || a === 0 ? 2 : a >= 0.01 ? 4 : 6);
  // Money in a currency. dp: decimals (by size when left out); compact: 12.4K;
  // sign: always a + or −.
  function money(v, cur, o = {}) {
    if (!finite(v)) return '—';
    const a = Math.abs(v);
    const code = /^[A-Z]{3}$/.test(String(cur || '').toUpperCase()) ? String(cur).toUpperCase() : '';
    let dp = o.dp !== undefined && o.dp !== 'cur' ? o.dp : priceDp(a);
    if (o.dp === 'cur' && code) { const f0 = nf({ style: 'currency', currency: code }); dp = f0 ? f0.resolvedOptions().maximumFractionDigits : 2; }
    const opts = code ? { style: 'currency', currency: code } : {};
    if (o.compact && a >= 1e4) { opts.notation = 'compact'; dp = a >= 1e6 && a < 1e7 ? 2 : 1; opts.maximumFractionDigits = dp; opts.minimumFractionDigits = 0; }
    else { opts.minimumFractionDigits = dp; opts.maximumFractionDigits = dp; }
    if (o.sign) opts.signDisplay = 'exceptZero';
    const f = nf(opts);
    if (f) return minus(f.format(v));
    return `${o.sign && v > 0 ? '+' : ''}${minus(v.toFixed(dp))}${code ? ` ${code}` : ''}`;
  }
  // A percentage, locale-correct, with a sign.
  function pct(v, dp) {
    if (!finite(v)) return '—';
    const a = Math.abs(v);
    const d = dp !== undefined ? dp : a >= 100 ? 0 : a >= 10 ? 1 : 2;
    const f = nf({ style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: 'exceptZero' });
    return f ? minus(f.format(v / 100)) : `${v > 0 ? '+' : ''}${minus(v.toFixed(d))}%`;
  }
  const tone = (v) => (finite(v) && v > 0 ? 'up' : finite(v) && v < 0 ? 'down' : 'flat');
  const arrow = (v) => (finite(v) && v > 0 ? '▲' : finite(v) && v < 0 ? '▼' : '•');
  // An amount as typed: "1 200,50", "1,200.50", "1200.5".
  function amountOf(s) {
    let t = String(s == null ? '' : s).replace(/[\s'_]/g, '').replace(/[^\d.,-]/g, '');
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (/,\d{1,2}$/.test(t)) t = t.replace(',', '.');
    else t = t.replace(/,/g, '');
    const v = parseFloat(t);
    return Number.isFinite(v) ? v : NaN;
  }
  const curOf = (v, def = 'EUR') => (/^[A-Za-z]{3}$/.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : def);
  const round2 = (v) => Math.round(v * 100) / 100;

  // ----------------------------------------------------------------- dates
  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const monthKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / 864e5);
  function parseDate(s) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getMonth() === Number(m[2]) - 1 ? d : null;
  }
  const DF = new Map();
  function fdate(d, opts) {
    const k = `${K.locale() || ''}|${JSON.stringify(opts)}`;
    if (!DF.has(k)) { try { DF.set(k, new Intl.DateTimeFormat(K.locale(), opts)); } catch { DF.set(k, null); } }
    const f = DF.get(k);
    return f ? f.format(d) : ymd(d);
  }
  const shortDate = (d) => fdate(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const monYear = (d) => fdate(d, { month: 'short', year: 'numeric' });
  const hhmm = (d) => fdate(d, { hour: '2-digit', minute: '2-digit' });
  function span(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 60) return `${m}m`;
    if (m < 1440) return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
    const dd = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60);
    return hh ? `${dd}d ${hh}h` : `${dd}d`;
  }
  const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

  // ------------------------------------------------------------ the tile UI

  // A head row: kicker on the left, an optional SAMPLE badge and meta right.
  function top(c, kicker, meta, sample, metaCls) {
    const e = head(kicker, null);
    const right = add(h('span', 'fn-hr'), sample ? h('span', 'fn-sample', 'SAMPLE') : null, meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null);
    e.append(right);
    c.append(e);
    return right;
  }
  // Live data through the kit's one feed reader (skeleton while waiting, a
  // failure card with Try again, a stale chip on old data). In the editor's
  // preview, sample data marked SAMPLE stands in until the answer arrives.
  function withData(c, ctx, name, params, sample, draw, rows = 3) {
    const extra = ctx.extra || {};
    if (ctx.preview && !(typeof extra.feed === 'function' && extra.feed(name, params))) return draw(sample(), true);
    return K.withFeed(c, extra, name, params, (f) => draw(f, false), { rows, failText: FAIL_TEXT[name] });
  }
  const FAIL_TEXT = { fin_quotes: 'Quotes not available', fin_crypto: 'Crypto prices not available', fin_metals: 'Metal prices not available', fin_cpi: 'Price index not available', currency: 'Exchange rates not available' };
  // Saved settings with what a tap just changed laid over them for a few
  // seconds, so the tile answers at once instead of after the round trip.
  function persisted(ctx, key) {
    const st = state(`fn-over:${key}:${ctx.tile.id}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
      if (ctx.rerender) ctx.rerender();
    };
    return { p, save };
  }
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  const yahooUrl = (sym) => `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}`;
  // A pill with − value + for a number setting.
  function stepper(label, text, onMinus, onPlus) {
    return add(h('span', 'fn-step'), h('span', 'fn-step-l', label), button('fn-step-b', '−', onMinus), h('span', 'fn-step-v', text), button('fn-step-b', '+', onPlus));
  }
  // The default text of a list setting means the user has not filled it in.
  const isDefault = (def, p, key) => { const d = def.props.find((x) => x.key === key); return d && String(p[key]).trim() === String(d.default).trim(); };

  // ----------------------------------------------------------------- charts
  let gid = 0;
  // A line over the points, scaled to their own range (a price, not a load).
  // base: a dashed reference (yesterday's close); the last point gets a dot.
  function chart(pts, o = {}) {
    const wrap = h('div', `fn-chart${o.cls ? ` ${o.cls}` : ''}`);
    const vals = (pts || []).filter(finite);
    if (vals.length < 2) return wrap;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (finite(o.base)) { lo = Math.min(lo, o.base); hi = Math.max(hi, o.base); }
    if (hi - lo < Math.abs(hi) * 1e-7 + 1e-12) { hi += Math.abs(hi) * 0.01 + 1; lo -= Math.abs(lo) * 0.01 + 1; }
    const span0 = hi - lo;
    lo -= span0 * (o.area === false ? 0.06 : 0.12);
    hi += span0 * 0.08;
    const n = vals.length;
    const X = (i) => (i / (n - 1)) * 100;
    const Y = (v) => 100 - ((v - lo) / (hi - lo)) * 100;
    const s = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'fn-svg' });
    const line = vals.map((v, i) => `${X(i).toFixed(2)},${Y(v).toFixed(2)}`).join(' ');
    if (o.area !== false) {
      const id = `fn-g${++gid}`;
      const g = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
      g.append(svg('stop', { offset: '0', class: 'fn-s0' }), svg('stop', { offset: '1', class: 'fn-s1' }));
      s.append(add(svg('defs'), g));
      s.append(svg('polygon', { points: `0,100 ${line} 100,100`, fill: `url(#${id})`, class: 'fn-area' }));
    }
    if (finite(o.base)) {
      const y = Y(o.base).toFixed(2);
      s.append(svg('line', { x1: 0, x2: 100, y1: y, y2: y, class: 'fn-base', 'vector-effect': 'non-scaling-stroke' }));
    }
    s.append(svg('polyline', { points: line, class: 'fn-stroke', 'vector-effect': 'non-scaling-stroke' }));
    wrap.append(s);
    if (o.dot !== false) {
      const dot = h('span', 'fn-dot');
      dot.style.top = `${Y(vals[n - 1]).toFixed(2)}%`;
      wrap.append(dot);
    }
    return wrap;
  }
  // A low–high range with a marker where the value sits.
  function rangeBar(lo, hi, v) {
    const b = h('div', 'fn-rbar');
    if (finite(lo) && finite(hi) && hi > lo && finite(v)) {
      const f = clamp((v - lo) / (hi - lo), 0, 1);
      const fill = h('span', 'fn-rfill');
      fill.style.width = `${(f * 100).toFixed(1)}%`;
      const mk = h('span', 'fn-rmark');
      mk.style.left = `${(f * 100).toFixed(1)}%`;
      add(b, fill, mk);
    }
    return b;
  }
  // A plain fill bar 0..1 with an optional pace tick.
  function meter(frac, cls, tick) {
    const b = h('div', `fn-meter${cls ? ` ${cls}` : ''}`);
    const f = h('span', 'fn-mfill');
    f.style.width = `${(clamp(finite(frac) ? frac : 0, 0, 1) * 100).toFixed(1)}%`;
    b.append(f);
    if (finite(tick)) { const t = h('span', 'fn-mtick'); t.style.left = `${(clamp(tick, 0, 1) * 100).toFixed(1)}%`; b.append(t); }
    return b;
  }

  // ------------------------------------------------------------ sample data
  // Deterministic, so previews do not flicker; always marked SAMPLE.
  function seedOf(str) { let x = 2166136261; for (const ch of String(str)) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  function walk(seed, n, start, vol, drift = 0) {
    const r = rng(seed);
    const out = [start];
    for (let i = 1; i < n; i++) out.push(out[i - 1] * (1 + drift + (r() - 0.5) * vol));
    return out;
  }
  const SAMPLE_Q = {
    AAPL: ['Apple Inc.', 228.4, 'USD'], MSFT: ['Microsoft Corporation', 431.2, 'USD'], NVDA: ['NVIDIA Corporation', 132.6, 'USD'],
    AMZN: ['Amazon.com, Inc.', 201.3, 'USD'], GOOGL: ['Alphabet Inc.', 176.9, 'USD'], META: ['Meta Platforms, Inc.', 588.1, 'USD'],
    TSLA: ['Tesla, Inc.', 342.5, 'USD'], AVGO: ['Broadcom Inc.', 171.8, 'USD'], JPM: ['JPMorgan Chase & Co.', 241.7, 'USD'],
    V: ['Visa Inc.', 312.4, 'USD'], NFLX: ['Netflix, Inc.', 902.3, 'USD'], AMD: ['Advanced Micro Devices', 136.2, 'USD'],
    'VWCE.DE': ['Vanguard FTSE All-World', 131.4, 'EUR'], 'BTC-USD': ['Bitcoin USD', 97250, 'USD'],
    '^GSPC': ['S&P 500', 6051.2, 'USD'], '^IXIC': ['Nasdaq Composite', 19736.7, 'USD'], '^DJI': ['Dow Jones', 44401.9, 'USD'],
    '^RUT': ['Russell 2000', 2362.4, 'USD'], '^VIX': ['VIX', 14.6, 'USD'], '^TNX': ['US 10Y yield', 4.32, 'USD'],
    '^STOXX50E': ['Euro Stoxx 50', 4962.3, 'EUR'], '^GDAXI': ['DAX', 20301.6, 'EUR'], '^FTSE': ['FTSE 100', 8302.1, 'GBP'],
    '^FCHI': ['CAC 40', 7421.9, 'EUR'], '^IBEX': ['IBEX 35', 11804.2, 'EUR'], 'FTSEMIB.MI': ['FTSE MIB', 34905.5, 'EUR'],
    '^AEX': ['AEX', 880.4, 'EUR'], '^SSMI': ['SMI', 11652.8, 'CHF'], '^N225': ['Nikkei 225', 39402.6, 'JPY'],
    '^HSI': ['Hang Seng', 20105.3, 'HKD'], '000001.SS': ['Shanghai', 3391.7, 'CNY'], '^KS11': ['KOSPI', 2451.2, 'KRW'],
    '^AXJO': ['ASX 200', 8302.5, 'AUD'], '^BSESN': ['Sensex', 81508.4, 'INR'], '^TWII': ['Taiex', 23004.9, 'TWD'],
    '^STI': ['STI', 3801.3, 'SGD'], 'GC=F': ['Gold', 2650.4, 'USD'], 'SI=F': ['Silver', 31.2, 'USD'], 'CL=F': ['Crude oil', 70.1, 'USD'],
    'NG=F': ['Natural gas', 3.31, 'USD'], 'EURUSD=X': ['EUR/USD', 1.0512, 'USD'], 'USDJPY=X': ['USD/JPY', 153.2, 'JPY'],
  };
  const PTS = { '1d': 78, '5d': 65, '1mo': 22, '3mo': 63, '6mo': 126, ytd: 120, '1y': 130, '5y': 130, max: 130 };
  function sampleQuote(sym, range) {
    const seed = seedOf(sym + range);
    const [name, px, cur] = SAMPLE_Q[sym] || [sym, 40 + (seedOf(sym) % 400), 'USD'];
    const n = PTS[range] || 78;
    const vol = range === '1d' ? 0.004 : range === '5d' ? 0.008 : 0.022;
    const drift = ((seedOf(sym) % 7) - 3) * (range === '1d' ? 0.00008 : 0.0009);
    const raw = walk(seed, n, 1, vol, drift);
    const k = px / raw[n - 1];
    const points = raw.map((v) => v * k);
    const prev = range === '1d' ? points[0] * (1 + ((seed % 9) - 4) * 0.0012) : px / (1 + (((seed >> 3) % 9) - 4) * 0.004);
    const change = px - prev;
    const now = Date.now();
    const stepMs = { '1d': 300e3, '5d': 1800e3, '1mo': 864e5, '3mo': 864e5, '6mo': 864e5, ytd: 864e5, '1y': 864e5 }[range] || 6048e5;
    return {
      symbol: sym, name, long: name, currency: cur, exchange: sym.startsWith('^') ? 'Index' : cur === 'EUR' ? 'XETRA' : 'NasdaqGS', type: 'EQUITY',
      price: px, prev, change, pct: (change / prev) * 100, rangeBase: points[0], rangePct: (px / points[0] - 1) * 100,
      dayHigh: px * 1.009, dayLow: px * 0.987, hi52: px * 1.18, lo52: px * 0.74, time: now, open: true, closesAt: now + 3 * 3600e3,
      points, times: points.map((_, i) => now - (n - 1 - i) * stepMs),
    };
  }
  const sampleQuotes = (syms, range) => ({ ok: true, range, items: syms.map((s) => sampleQuote(s, range)) });

  // A ticker typed into a setting, checked the way the feed checks it.
  const SYM = /^[A-Z0-9^][A-Z0-9.=^-]{0,19}$/;
  const symList = (v, max = 12) => [...new Set(String(v || '').toUpperCase().split(/[\s,;]+/).filter((s) => SYM.test(s) && !s.includes('..')))].slice(0, max);
  const INDEX_NAMES = {
    '^GSPC': 'S&P 500', '^IXIC': 'Nasdaq', '^DJI': 'Dow Jones', '^RUT': 'Russell 2000', '^VIX': 'VIX', '^NDX': 'Nasdaq 100',
    '^STOXX50E': 'Euro Stoxx 50', '^GDAXI': 'DAX', '^FTSE': 'FTSE 100', '^FCHI': 'CAC 40', '^IBEX': 'IBEX 35', 'FTSEMIB.MI': 'FTSE MIB',
    '^AEX': 'AEX', '^SSMI': 'SMI', '^N225': 'Nikkei 225', '^HSI': 'Hang Seng', '000001.SS': 'Shanghai', '^KS11': 'KOSPI',
    '^AXJO': 'ASX 200', '^BSESN': 'Sensex', '^TWII': 'Taiex', '^STI': 'STI', '^GSPTSE': 'TSX', '^BVSP': 'Bovespa',
    'GC=F': 'Gold', 'SI=F': 'Silver', 'CL=F': 'Crude oil', 'BZ=F': 'Brent', 'NG=F': 'Natural gas', 'BTC-USD': 'Bitcoin', 'ETH-USD': 'Ether',
    'EURUSD=X': 'EUR/USD', 'GBPUSD=X': 'GBP/USD', 'USDJPY=X': 'USD/JPY', '^TNX': 'US 10Y yield',
  };
  const shortSym = (s) => INDEX_NAMES[s] && /[\^=]/.test(s) ? INDEX_NAMES[s] : s.replace(/^\^/, '');
  const RANGE_OPTS = [['1d', 'Today'], ['5d', '5 days'], ['1mo', '1 month'], ['6mo', '6 months'], ['ytd', 'Year to date'], ['1y', '1 year'], ['5y', '5 years']];
  const RANGE_SHORT = { '1d': '1D', '5d': '5D', '1mo': '1M', '3mo': '3M', '6mo': '6M', ytd: 'YTD', '1y': '1Y', '5y': '5Y', max: 'MAX' };
  // An x-axis label for a point in time, by range.
  const axisText = (ms, range) => (range === '1d' ? hhmm(new Date(ms)) : range === '5d' ? fdate(new Date(ms), { weekday: 'short' }) : range === '5y' ? String(new Date(ms).getFullYear()) : fdate(new Date(ms), { day: 'numeric', month: 'short' }));
  const CURRENCY_OPTS = [['EUR', 'Euro (EUR)'], ['USD', 'US dollar (USD)'], ['GBP', 'Pound (GBP)'], ['CHF', 'Swiss franc (CHF)'], ['RON', 'Romanian leu (RON)'], ['PLN', 'Złoty (PLN)'], ['SEK', 'Swedish krona (SEK)'], ['CAD', 'Canadian dollar (CAD)'], ['AUD', 'Australian dollar (AUD)'], ['JPY', 'Yen (JPY)'], ['INR', 'Rupee (INR)']];

  // ========================================================= markets: quote

  W.define({
    id: 'fin-quote', family: ['markets', 1], name: 'Stock quote', category: 'finance', icon: 'fa-solid fa-arrow-trend-up',
    desc: 'One stock, ETF, index or future: the live price, the day’s move and a chart over the range you pick (Yahoo Finance).',
    size: { min: [2, 2], def: [4, 2], max: [12, 6] },
    props: [
      { key: 'symbol', label: 'Ticker (AAPL, VWCE.DE, ^GSPC, GC=F, BTC-USD)', type: 'text', default: 'AAPL' },
      { key: 'range', label: 'Chart', type: 'select', default: '1d', options: RANGE_OPTS },
      { key: 'chips', label: 'Range buttons on big tiles', type: 'bool', default: true },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-quote');
      const { p, save } = persisted(ctx, 'quote');
      const d = dims(ctx.tile);
      const sym = symList(p.symbol, 1)[0] || 'AAPL';
      const range = RANGE_OPTS.some(([k]) => k === p.range) ? p.range : '1d';
      withData(c, ctx, 'fin_quotes', { symbols: sym, range }, () => sampleQuotes([sym], range), (f, sample) => {
        const q = (f.items || [])[0];
        if (!q || q.error) return K.failed(c, `${shortSym(sym)} not available`, q ? q.error : 'No answer from the source', ctx.extra && ctx.extra.feedRetry ? () => ctx.extra.feedRetry('fin_quotes', { symbols: sym, range }) : null);
        const open = opener(ctx);
        const meta = q.open ? 'OPEN' : `CLOSED${q.time ? ` · ${hhmm(new Date(q.time))}` : ''}`;
        const hr = top(c, shortSym(sym), null, sample);
        hr.append(add(h('span', `meta fn-state${q.open ? ' on' : ''}`), h('span', 'fn-sdot'), h('span', null, meta)));
        const dayTone = tone(q.change);
        const chTone = range === '1d' ? dayTone : tone(q.rangePct);
        const wide = d.ratio >= 2.4 && d.TW >= 520;
        const roomy = d.IH > d.fs * 7.4;
        const body = h('div', `fn-q-body${wide ? ' wide' : ''}`);
        const info = h('div', 'fn-q-info');
        if ((wide || d.IH > d.fs * 6.2) && (q.long || q.name) !== shortSym(sym)) info.append(h('div', 'fn-q-name', q.long || q.name));
        add(info, add(h('div', 'fn-q-price'), h('span', 'fn-q-v', money(q.price, q.currency)), d.IW > d.fs * 11 ? h('span', 'fn-q-cur', q.currency) : null));
        const chg = add(h('div', `fn-q-chg ${dayTone}`), h('span', 'fn-arrow', arrow(q.change)),
          h('span', null, money(Math.abs(q.change), q.currency)), h('span', 'fn-q-pct', pct(q.pct)));
        info.append(chg);
        if (range !== '1d' && finite(q.rangePct) && (wide || d.IH > d.fs * 5.6))
          info.append(add(h('div', `fn-q-range ${tone(q.rangePct)}`), h('span', 'dim', RANGE_SHORT[range]), h('span', null, pct(q.rangePct))));
        // Day and 52-week ranges, when there is height for them.
        const stats = h('div', 'fn-q-stats');
        const statRow = (label, lo, hi) => add(h('div', 'fn-q-stat'), h('span', 'fn-q-sl', label), h('span', 'fn-q-lo', num(lo, priceDp(Math.abs(lo)))), rangeBar(lo, hi, q.price), h('span', 'fn-q-hi', num(hi, priceDp(Math.abs(hi)))));
        const statRoom = wide ? d.IH > d.fs * 7.2 : d.IH > d.fs * 10.5;
        if (statRoom && finite(q.dayLow) && finite(q.dayHigh)) stats.append(statRow('DAY', q.dayLow, q.dayHigh));
        if (statRoom && d.IH > d.fs * (wide ? 8.6 : 12) && finite(q.lo52) && finite(q.hi52)) stats.append(statRow('52W', q.lo52, q.hi52));
        if (stats.children.length) info.append(stats);
        body.append(info);
        // The chart, with range buttons on big tiles.
        const restH = wide ? d.IH - headPx(d) : d.IH - headPx(d) - (info.children.length * d.fs * 1.5) - (stats.children.length * d.fs * 0.9);
        if (restH > d.fs * 1.6) {
          const side = h('div', 'fn-q-side');
          if (p.chips && roomy && (wide ? d.IW * 0.6 : d.IW) > d.fs * 17) {
            const chips = h('div', 'fn-chips');
            for (const [k] of RANGE_OPTS) chips.append(button(`fn-chip${k === range ? ' on' : ''}`, RANGE_SHORT[k], () => save({ range: k })));
            side.append(chips);
          }
          const ch = chart(q.points, { base: range === '1d' ? q.prev : q.rangeBase, cls: chTone });
          side.append(ch);
          if (roomy && (q.times || []).length > 2) {
            const t = q.times;
            side.append(add(h('div', 'fn-axis'), h('span', null, axisText(t[0], range)), h('span', null, axisText(t[Math.floor(t.length / 2)], range)), h('span', null, axisText(t[t.length - 1], range))));
          }
          body.append(side);
        }
        const tap = button('fn-q-tap', null, () => open(yahooUrl(sym)));
        tap.append(body);
        c.append(tap);
        return c;
      });
    },
  });

  // ======================================================= markets: watchlist

  // A list of quotes as rows: symbol, name, a sparkline, price, change.
  function quoteRows(c, ctx, items, o) {
    const d = dims(ctx.tile);
    const open = opener(ctx);
    const rf = o.rf > 0 ? o.rf : rowFont(d); // the font the rows really get, when a caller splits the tile
    const rowH = rf * 2.05;
    const availH = d.IH - headPx(d);
    const perCol = Math.max(1, Math.floor(availH / rowH));
    const minColW = d.fs * 15;
    const IW = o.width > 0 ? o.width : d.IW; // a caller laying out its own columns says how wide one is
    const cols = items.length > perCol ? clamp(Math.min(Math.ceil(items.length / perCol), Math.floor(IW / minColW)), 1, 3) : 1;
    const colW = IW / cols;
    const showName = o.names && colW > rf * 19;
    const showSpark = colW > rf * (showName ? 25 : 16);
    const list = h('div', `fn-rows${cols > 1 ? ' multi' : ''}`);
    list.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    // Rows share the height, up to half again their own; the rest stays below.
    const nRows = Math.min(perCol, Math.ceil(items.length / cols));
    list.style.gridTemplateRows = `repeat(${nRows}, ${Math.min(rowH * 1.5, availH / nRows).toFixed(1)}px)`;
    const sparkEm = clamp((colW * 0.2) / rf, 5.2, 12).toFixed(1);
    for (const q of items.slice(0, perCol * cols)) {
      const t = tone(o.value(q));
      const row = button(`fn-row${q.error ? ' err' : ''}`, null, () => open(o.url(q)));
      add(row, add(h('span', 'fn-sym'), h('span', 'fn-symt', o.sym(q)), showName ? h('span', 'fn-nm', o.name(q)) : null));
      if (q.error) { add(row, h('span', 'fn-err', q.error)); list.append(row); continue; }
      if (showSpark) { const sp = chart(o.points(q), { cls: `fn-mini ${t}`, area: false, dot: false, base: o.base ? o.base(q) : null }); sp.style.width = `${sparkEm}em`; row.append(sp); }
      add(row, h('span', 'fn-px', o.price(q)), h('span', `fn-pill ${t}`, o.change(q)));
      list.append(row);
    }
    c.append(list);
  }

  W.define({
    id: 'fin-watchlist', family: ['markets', 2], name: 'Watchlist', category: 'finance', icon: 'fa-solid fa-list-ul',
    desc: 'Your tickers in a list: price, the day’s change and a sparkline for each. Tap one to open it on Yahoo Finance.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'symbols', label: 'Tickers (up to 12)', type: 'text', default: 'AAPL, MSFT, NVDA, AMZN, GOOGL, ^GSPC, BTC-USD' },
      { key: 'range', label: 'Sparkline', type: 'select', default: '1d', options: [['1d', 'Today'], ['5d', '5 days'], ['1mo', '1 month']] },
      { key: 'sort', label: 'Order', type: 'select', default: 'list', options: [['list', 'As listed'], ['move', 'Biggest moves first'], ['gain', 'Best first'], ['az', 'A to Z']] },
      { key: 'show', label: 'Change as', type: 'select', default: 'pct', options: [['pct', 'Percent'], ['abs', 'Amount']] },
      { key: 'names', label: 'Company names', type: 'bool', default: true },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-watchlist');
      const p = ctx.props;
      const syms = symList(p.symbols);
      if (!syms.length) { top(c, 'WATCHLIST'); return none(c, 'no tickers', 'list symbols like AAPL, VWCE.DE, ^GSPC'); }
      const range = ['1d', '5d', '1mo'].includes(p.range) ? p.range : '1d';
      withData(c, ctx, 'fin_quotes', { symbols: syms.join(','), range }, () => sampleQuotes(syms, range), (f, sample) => {
        let items = (f.items || []).slice();
        if (p.sort === 'move') items.sort((a, b) => Math.abs(b.pct || 0) - Math.abs(a.pct || 0));
        else if (p.sort === 'gain') items.sort((a, b) => (finite(b.pct) ? b.pct : -1e9) - (finite(a.pct) ? a.pct : -1e9));
        else if (p.sort === 'az') items.sort((a, b) => shortSym(a.symbol).localeCompare(shortSym(b.symbol)));
        const up = items.filter((q) => q.pct > 0).length, down = items.filter((q) => q.pct < 0).length;
        top(c, 'WATCHLIST', `${up}▲ ${down}▼`, sample);
        quoteRows(c, ctx, items, {
          names: p.names, url: (q) => yahooUrl(q.symbol), sym: (q) => shortSym(q.symbol), name: (q) => (q.name && q.name !== shortSym(q.symbol) ? q.name : ''),
          value: (q) => q.change, points: (q) => q.points, base: (q) => (range === '1d' ? q.prev : null),
          price: (q) => money(q.price, q.currency),
          change: (q) => (p.show === 'abs' ? money(q.change, q.currency, { sign: true, dp: priceDp(Math.abs(q.price)) }) : pct(q.pct)),
        });
        return c;
      });
    },
  });

  // ========================================================== markets: movers

  const MOVER_DEFAULT = 'AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA, AVGO, JPM, V, NFLX, AMD';
  // Rows of symbol | diverging bar | change; one-sided when half is given.
  function moverList(items, max, d, half) {
    const list = h('div', 'fn-mv-list');
    for (const q of items) {
      const v = q.pct;
      const t = tone(v);
      const bar = h('span', `fn-mv-bar${half ? ' half' : ''}`);
      const fill = h('span', `fn-mv-fill ${t}`);
      const w = max > 0 ? (Math.abs(v) / max) * (half ? 100 : 50) : 0;
      fill.style.width = `${w.toFixed(1)}%`;
      if (!half) fill.style.left = v >= 0 ? '50%' : `${(50 - w).toFixed(1)}%`;
      add(bar, half ? null : h('span', 'fn-mv-mid'), fill);
      list.append(add(h('div', 'fn-mv-row'), h('span', 'fn-sym fn-symt', shortSym(q.symbol)), bar, h('span', `fn-mv-pct ${t}`, pct(v))));
    }
    list.style.setProperty('--rows', String(Math.max(1, items.length)));
    return list;
  }

  W.define({
    id: 'fin-movers', family: ['markets', 3], name: 'Market movers', category: 'finance', icon: 'fa-solid fa-ranking-star',
    desc: 'Today’s biggest gainers and losers among the tickers you follow, as bars around zero, with the market’s breadth.',
    size: { min: [3, 2], def: [4, 3], max: [12, 6] },
    props: [
      { key: 'symbols', label: 'Tickers to rank (up to 12)', type: 'text', default: MOVER_DEFAULT },
      { key: 'show', label: 'Show', type: 'select', default: 'both', options: [['both', 'Gainers and losers'], ['gain', 'Gainers'], ['lose', 'Losers']] },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-movers');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const syms = symList(p.symbols);
      if (!syms.length) { top(c, 'MOVERS'); return none(c, 'no tickers', 'list symbols to rank'); }
      withData(c, ctx, 'fin_quotes', { symbols: syms.join(','), range: '1d' }, () => sampleQuotes(syms, '1d'), (f, sample) => {
        const all = (f.items || []).filter((q) => !q.error && finite(q.pct)).sort((a, b) => b.pct - a.pct);
        const up = all.filter((q) => q.pct > 0).length, down = all.filter((q) => q.pct < 0).length;
        top(c, 'MOVERS', `${up}▲ ${down}▼`, sample);
        if (!all.length) return none(c, 'no quotes yet');
        const showBreadth = d.IH > d.fs * 5.5;
        if (showBreadth) {
          const b = h('div', 'fn-breadth');
          const u = h('span', 'fn-b-up'), dn = h('span', 'fn-b-down');
          const tot = Math.max(1, up + down);
          u.style.flexGrow = String(up / tot || 0.0001);
          dn.style.flexGrow = String(down / tot || 0.0001);
          c.append(add(b, u, dn));
        }
        const rf = rowFont(d);
        const rows = Math.max(1, Math.floor((d.IH - headPx(d) - (showBreadth ? d.fs * 0.6 : 0)) / (rf * 1.75)));
        const max = Math.max(...all.map((q) => Math.abs(q.pct)), 0.01);
        const gainers = all.filter((q) => q.pct >= 0);
        const losers = all.filter((q) => q.pct < 0).reverse();
        if (p.show === 'both' && d.ratio > 2.3 && d.TW > 560) {
          const two = h('div', 'fn-mv-two');
          const r = Math.max(1, rows - 1);
          // Both columns get the same rows, so gainers and losers line up.
          two.style.setProperty('--r', String(Math.max(1, Math.min(r, Math.max(gainers.length, losers.length)))));
          two.append(add(h('div', 'fn-mv-col'), h('div', 'fn-sub up', 'GAINERS'), gainers.length ? moverList(gainers.slice(0, r), max, d, true) : h('div', 'fn-empty', 'none today')));
          two.append(add(h('div', 'fn-mv-col'), h('div', 'fn-sub down', 'LOSERS'), losers.length ? moverList(losers.slice(0, r), max, d, true) : h('div', 'fn-empty', 'none today')));
          return add(c, two);
        }
        let pick;
        if (p.show === 'gain') pick = gainers.slice(0, rows);
        else if (p.show === 'lose') pick = losers.slice(0, rows);
        else if (all.length <= rows) pick = all;
        else { const k = Math.ceil(rows / 2); pick = [...all.slice(0, k), ...all.slice(all.length - (rows - k))]; }
        if (!pick.length) return none(c, p.show === 'gain' ? 'nothing up today' : 'nothing down today');
        return add(c, moverList(pick, max, d, p.show !== 'both'));
      });
    },
  });

  // =================================================== markets: world indices

  const INDEX_SETS = {
    world: '^GSPC, ^IXIC, ^DJI, ^STOXX50E, ^GDAXI, ^FTSE, ^N225, ^HSI',
    us: '^GSPC, ^IXIC, ^DJI, ^RUT, ^VIX, ^TNX',
    europe: '^STOXX50E, ^GDAXI, ^FTSE, ^FCHI, ^IBEX, FTSEMIB.MI, ^AEX, ^SSMI',
    asia: '^N225, ^HSI, 000001.SS, ^KS11, ^AXJO, ^BSESN, ^TWII, ^STI',
    macro: 'GC=F, SI=F, CL=F, NG=F, EURUSD=X, USDJPY=X, ^TNX, BTC-USD',
  };
  // How many columns a grid of n cells needs so each comes out near the
  // wanted width : height, with few empty cells.
  function bestCols(n, w, hgt, want) {
    let best = 1, score = Infinity;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const s = Math.abs(Math.log((w / cols) / (hgt / rows) / want)) + (cols * rows - n) * 0.35;
      if (s < score) { score = s; best = cols; }
    }
    return best;
  }

  W.define({
    id: 'fin-world-markets', family: ['markets', 4], name: 'World markets', category: 'finance', icon: 'fa-solid fa-earth-europe',
    desc: 'The main stock indices of a region at a glance, tinted by how far they moved today, with a light for each open market.',
    size: { min: [3, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'set', label: 'Markets', type: 'select', default: 'world', options: [['world', 'World'], ['us', 'United States'], ['europe', 'Europe'], ['asia', 'Asia-Pacific'], ['macro', 'Commodities, FX & yields'], ['custom', 'My list']] },
      { key: 'custom', label: 'My list (tickers)', type: 'text', default: '^GSPC, ^GDAXI, ^N225, GC=F' },
      { key: 'heat', label: 'Tint by the day’s move', type: 'bool', default: true },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-world-markets');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const syms = symList(p.set === 'custom' ? p.custom : INDEX_SETS[p.set] || INDEX_SETS.world);
      const label = { world: 'WORLD MARKETS', us: 'US MARKETS', europe: 'EUROPE', asia: 'ASIA-PACIFIC', macro: 'MACRO', custom: 'MARKETS' }[p.set] || 'MARKETS';
      if (!syms.length) { top(c, label); return none(c, 'no tickers', 'list index symbols like ^GSPC'); }
      withData(c, ctx, 'fin_quotes', { symbols: syms.join(','), range: '1d' }, () => sampleQuotes(syms, '1d'), (f, sample) => {
        const items = (f.items || []).slice();
        const openN = items.filter((q) => q.open).length;
        top(c, label, openN ? `${openN} OPEN` : 'ALL CLOSED', sample);
        const gridH = d.IH - headPx(d);
        // Cells as near 2:1 as the tile allows, never narrower than a name
        // and its change; when even that does not fit, fewer markets.
        const minW = d.fs * 7.5, minH = d.fs * 1.6;
        let cols = bestCols(items.length, d.IW, gridH, d.fs > 20 ? 1.9 : 2.3);
        if (d.IW / cols < minW) cols = Math.max(1, Math.floor(d.IW / minW));
        const rows = Math.min(Math.ceil(items.length / cols), Math.max(1, Math.floor(gridH / minH)));
        const cellH = gridH / rows;
        const cellW = d.IW / cols;
        items.splice(cols * rows);
        const tier = cellH > d.fs * 3.1 && cellW > d.fs * 5.5 ? 'full' : 'one';
        // Type sized to the cell, not the tile: a value fills its box.
        const vf = clamp(Math.min(cellH * 0.3, cellW * 0.12), 13, 40);
        const nf2 = clamp(Math.min(cellH * 0.16, cellW * 0.07), 10, 19);
        const grid = h('div', `fn-wm-grid ${tier}`);
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
        const open = opener(ctx);
        for (const q of items) {
          const t = tone(q.pct);
          const lvl = p.heat && finite(q.pct) ? Math.min(4, Math.ceil(Math.abs(q.pct) / 0.5)) : 0;
          const cell = button(`fn-wm-cell ${t} h${lvl}`, null, () => open(yahooUrl(q.symbol)));
          const name = INDEX_NAMES[q.symbol] || q.name || q.symbol;
          cell.style.setProperty('--vf', `${vf.toFixed(1)}px`);
          cell.style.setProperty('--nf', `${nf2.toFixed(1)}px`);
          add(cell, add(h('div', 'fn-wm-top'), h('span', `fn-wm-dot${q.open ? ' on' : ''}`), h('span', 'fn-wm-name', name)));
          if (q.error) add(cell, h('div', 'fn-wm-err', q.error));
          else if (tier === 'full') add(cell, h('div', 'fn-wm-v', num(q.price, priceDp(Math.abs(q.price)))), h('div', `fn-wm-pct ${t}`, `${arrow(q.pct)} ${pct(q.pct)}`));
          else add(cell, h('div', `fn-wm-pct ${t}`, pct(q.pct)));
          grid.append(cell);
        }
        return add(c, grid);
      });
    },
  });

  // ============================================================ crypto movers

  function sampleCrypto(vs) {
    const coins = [['bitcoin', 'BTC', 'Bitcoin', 97250], ['ethereum', 'ETH', 'Ethereum', 3620], ['tether', 'USDT', 'Tether', 1], ['solana', 'SOL', 'Solana', 214.3],
      ['ripple', 'XRP', 'XRP', 2.31], ['dogecoin', 'DOGE', 'Dogecoin', 0.402], ['cardano', 'ADA', 'Cardano', 1.04], ['avalanche-2', 'AVAX', 'Avalanche', 48.6],
      ['chainlink', 'LINK', 'Chainlink', 24.9], ['polkadot', 'DOT', 'Polkadot', 8.92], ['sui', 'SUI', 'Sui', 4.21], ['near', 'NEAR', 'NEAR Protocol', 6.84],
      ['litecoin', 'LTC', 'Litecoin', 121.5], ['uniswap', 'UNI', 'Uniswap', 15.2], ['aave', 'AAVE', 'Aave', 342.1], ['pepe', 'PEPE', 'Pepe', 0.0000219]];
    return { ok: true, vs: String(vs).toUpperCase(), coins: coins.map(([id, symbol, name, price], i) => {
      const r = rng(seedOf(id));
      const h24 = id === 'tether' ? 0.01 : (r() - 0.45) * 18;
      return { id, symbol, name, rank: i + 1, price, cap: 1e12 / (i + 1), h1: (r() - 0.5) * 3, h24, d7: h24 * 1.6 + (r() - 0.5) * 10, spark: walk(seedOf(id) + 7, 42, price, 0.03, h24 / 4000) };
    }) };
  }

  W.define({
    id: 'fin-crypto-movers', family: ['markets', 5], name: 'Crypto movers', category: 'finance', icon: 'fa-brands fa-bitcoin',
    desc: 'The coins that moved most among the top 100 by market value, over the last hour, day or week (CoinGecko).',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'window', label: 'Over the last', type: 'select', default: 'h24', options: [['h1', 'Hour'], ['h24', '24 hours'], ['d7', '7 days']] },
      { key: 'show', label: 'Show', type: 'select', default: 'both', options: [['both', 'Gainers and losers'], ['gain', 'Gainers'], ['lose', 'Losers']] },
      { key: 'top', label: 'Among the top', type: 'select', default: '100', options: [['50', '50 coins'], ['100', '100 coins'], ['250', '250 coins']] },
      { key: 'vs', label: 'Prices in', type: 'select', default: 'usd', options: [['usd', 'USD'], ['eur', 'EUR'], ['gbp', 'GBP'], ['chf', 'CHF'], ['jpy', 'JPY']] },
      { key: 'stable', label: 'Leave out stablecoins', type: 'bool', default: true },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-crypto-movers');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const key = ['h1', 'h24', 'd7'].includes(p.window) ? p.window : 'h24';
      const wl = { h1: '1H', h24: '24H', d7: '7D' }[key];
      withData(c, ctx, 'fin_crypto', { vs: p.vs, top: Number(p.top) || 100 }, () => sampleCrypto(p.vs), (f, sample) => {
        const STABLE = /^(USDT|USDC|DAI|FDUSD|TUSD|USDE|USDS|PYUSD|USD0|USDD|BUSD|GUSD|EURC|EURT|USD1|RLUSD|FRAX|USDY|SUSDE|USDTB|BFUSD)$/;
        const coins = (f.coins || []).filter((x) => finite(x[key]) && !(p.stable && STABLE.test(x.symbol))).sort((a, b) => b[key] - a[key]);
        top(c, `CRYPTO · ${wl}`, `TOP ${Number(p.top) || 100}`, sample);
        if (!coins.length) return none(c, 'no coins');
        const asQuote = (x) => ({ ...x, error: '' });
        const o = {
          names: true, url: (x) => `https://www.coingecko.com/en/coins/${encodeURIComponent(x.id)}`, sym: (x) => x.symbol, name: (x) => x.name,
          value: (x) => x[key], points: (x) => x.spark, price: (x) => money(x.price, f.vs), change: (x) => pct(x[key]),
        };
        const rf = rowFont(d);
        const per = Math.max(1, Math.floor((d.IH - headPx(d)) / (rf * 2.05)));
        const gainers = coins.filter((x) => x[key] > 0);
        const losers = coins.filter((x) => x[key] < 0).reverse();
        if (p.show === 'both' && d.ratio > 2.2 && d.TW > 640) {
          const two = h('div', 'fn-two');
          for (const [lab, list, t] of [['GAINERS', gainers, 'up'], ['LOSERS', losers, 'down']]) {
            const col = add(h('div', 'fn-col'), h('div', `fn-sub ${t}`, lab));
            const sub = { tile: { ...ctx.tile, px: { width: (d.TW - d.gap) / 2, height: d.TH - d.fs * 1.2 } } };
            if (list.length) quoteRows(col, { ...ctx, ...sub }, list.slice(0, per).map(asQuote), { ...o, width: (d.IW - 1.6 * d.fs) / 2, rf });
            else col.append(h('div', 'fn-empty', 'none'));
            two.append(col);
          }
          return add(c, two);
        }
        let pick;
        if (p.show === 'gain') pick = gainers;
        else if (p.show === 'lose') pick = losers;
        else { const k = Math.ceil(per / 2); pick = [...gainers.slice(0, k), ...losers.slice(0, per - k).reverse()]; }
        if (!pick.length) return none(c, 'nothing moved that way');
        quoteRows(c, ctx, pick.map(asQuote), o);
        return c;
      });
    },
  });

  // =============================================================== portfolio

  // "AAPL 10 @ 180" per line: ticker, units, and the price paid per unit.
  function parseHoldings(text) {
    const out = [];
    for (const l of lines(text, 12)) {
      const m = /^([A-Za-z0-9^][A-Za-z0-9.=^-]{0,19})[\s:]+([\d.,]+)(?:\s*(?:@|at|x)\s*([\d.,]+))?\s*$/i.exec(l);
      if (!m) continue;
      const qty = amountOf(m[2]);
      if (!(qty > 0)) continue;
      const cost = m[3] !== undefined ? amountOf(m[3]) : NaN;
      out.push({ symbol: m[1].toUpperCase(), qty, cost: cost > 0 ? cost : NaN });
    }
    return out;
  }
  // Values in the base currency. fx: base units per unit of a currency.
  function valuePortfolio(holdings, quotes, fx) {
    const by = new Map((quotes || []).map((q) => [q.symbol, q]));
    const rows = [];
    let value = 0, day = 0, cost = 0, costed = 0;
    for (const hd of holdings) {
      const q = by.get(hd.symbol);
      if (!q || q.error) { rows.push({ ...hd, error: q ? q.error : 'no quote' }); continue; }
      const rate = fx[q.currency];
      if (!(rate > 0)) { rows.push({ ...hd, q, error: `no ${q.currency} rate` }); continue; }
      const v = hd.qty * q.price * rate;
      const dv = finite(q.change) ? hd.qty * q.change * rate : 0;
      const cv = finite(hd.cost) ? hd.qty * hd.cost * rate : NaN;
      value += v; day += dv;
      if (finite(cv)) { cost += cv; costed += v; }
      rows.push({ ...hd, q, value: v, day: dv, dayPct: q.pct, gain: finite(cv) ? v - cv : NaN, gainPct: finite(cv) && cv > 0 ? ((v - cv) / cv) * 100 : NaN });
    }
    for (const r of rows) r.weight = value > 0 && finite(r.value) ? r.value / value : 0;
    const prevValue = value - day;
    return { rows, value, day, dayPct: prevValue > 0 ? (day / prevValue) * 100 : NaN, gain: cost > 0 ? costed - cost : NaN, gainPct: cost > 0 ? ((costed - cost) / cost) * 100 : NaN };
  }

  W.define({
    id: 'fin-portfolio', name: 'Portfolio', category: 'finance', icon: 'fa-solid fa-briefcase',
    desc: 'Your holdings valued live in one currency: total, today’s change, gain since you bought, and how it is split.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'holdings', label: 'Holdings, one per line: TICKER units @ price paid', type: 'textarea', default: 'AAPL 12 @ 182.50\nMSFT 6 @ 318\nVWCE.DE 40 @ 104.20\nNVDA 15 @ 48.30\nBTC-USD 0.05 @ 42000' },
      { key: 'currency', label: 'Value in', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'hide', label: 'Hide amounts (show percentages only)', type: 'bool', default: false },
    ],
    parseHoldings, valuePortfolio,
    render(c, ctx) {
      c.classList.add('w-fin-portfolio');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const hold = parseHoldings(p.holdings);
      if (!hold.length) { top(c, 'PORTFOLIO'); return none(c, 'no holdings', 'one per line: TICKER units @ price paid'); }
      const example = isDefault(W.registry['fin-portfolio'], p, 'holdings');
      const syms = [...new Set(hold.map((x) => x.symbol))].join(',');
      const sampleFx = () => { const s = sampleQuotes(hold.map((x) => x.symbol), '1d'); s.base = cur; s.fx = { [cur]: 1, USD: cur === 'USD' ? 1 : 0.93, EUR: cur === 'EUR' ? 1 : 1.07 }; return s; };
      withData(c, ctx, 'fin_quotes', { symbols: syms, range: '1d', fx: cur }, sampleFx, (f, sample) => {
        const pf = valuePortfolio(hold, f.items, f.fx || { [cur]: 1 });
        const hide = !!p.hide;
        top(c, 'PORTFOLIO', example && !sample ? 'EXAMPLE · EDIT IN SETTINGS' : cur, sample);
        const wide = d.ratio > 2.2 && d.TW > 700;
        const body = h('div', `fn-pf${wide ? ' wide' : ''}`);
        const hero = h('div', 'fn-pf-hero');
        hero.append(h('div', 'fn-pf-total', hide ? pct(pf.dayPct) : money(pf.value, cur, { dp: pf.value >= 1e5 ? 0 : 2, compact: d.IW < d.fs * 11 })));
        const line = add(h('div', 'fn-pf-line'), add(h('span', `fn-pill ${tone(pf.day)}`), h('span', null, hide ? 'TODAY' : money(pf.day, cur, { sign: true, dp: Math.abs(pf.day) >= 1e4 ? 0 : 2 })), hide ? null : h('span', 'fn-pf-p', pct(pf.dayPct))));
        const gainTxt = hide ? pct(pf.gainPct) : `${money(pf.gain, cur, { sign: true, dp: 0, compact: pf.gain >= 1e6 })} · ${pct(pf.gainPct)}`;
        const gain = finite(pf.gain) ? add(h('span', `fn-pf-gain ${tone(pf.gain)}`), h('span', 'dim', 'SINCE BOUGHT '), h('span', null, gainTxt)) : null;
        let gainLine = null;
        if (gain && wide && d.IH > d.fs * 5) gainLine = add(h('div', 'fn-pf-line'), gain);
        else if (gain && d.IW > d.fs * 17) line.append(gain);
        hero.append(line);
        if (gainLine) hero.append(gainLine);
        // Allocation as one stacked bar.
        const valued = pf.rows.filter((r) => r.weight > 0).sort((a, b) => b.weight - a.weight);
        if (d.IH > d.fs * 4.6) {
          const alloc = h('div', 'fn-alloc');
          valued.forEach((r, i) => { const s = h('span', `fn-seg c${i % 7}`); s.style.flexGrow = String(r.weight); alloc.append(s); });
          hero.append(alloc);
        }
        body.append(hero);
        // Holdings, as many as fit.
        const rf = rowFont(d);
        const listH = wide ? d.IH - headPx(d) : d.IH - headPx(d) - d.fs * 3.9;
        const per = Math.floor(listH / (rf * 1.85));
        if (per >= 1) {
          const listW = wide ? d.IW * 0.56 : d.IW;
          const showQty = listW > rf * 26 && !hide;
          const showGain = listW > rf * 22;
          const list = h('div', 'fn-pf-list');
          const order = [...valued, ...pf.rows.filter((r) => !(r.weight > 0))];
          order.slice(0, per).forEach((r) => {
            const i = valued.indexOf(r);
            const row = add(h('div', `fn-pf-row${r.error ? ' err' : ''}`), h('span', `fn-key c${i >= 0 ? i % 7 : 6}`), add(h('span', 'fn-sym'), h('span', 'fn-symt', shortSym(r.symbol)),
              showQty && !r.error ? h('span', 'fn-nm', `${num(r.qty, r.qty % 1 ? Math.min(4, String(r.qty).split('.')[1].length) : 0)} × ${money(r.q.price, r.q.currency)}`) : null));
            if (r.error) { row.append(h('span', 'fn-err', r.error)); list.append(row); return; }
            add(row, h('span', 'fn-px', hide ? `${Math.round(r.weight * 100)}%` : money(r.value, cur, { dp: r.value >= 1e4 ? 0 : 2 })),
              showGain && finite(r.gainPct) ? h('span', `fn-pf-g ${tone(r.gainPct)}`, pct(r.gainPct, Math.abs(r.gainPct) >= 100 ? 0 : 1)) : null,
              h('span', `fn-pill ${tone(r.dayPct)}`, pct(r.dayPct)));
            list.append(row);
          });
          body.append(list);
        }
        return add(c, body);
      });
    },
  });

  // ================================================================== metals

  const METAL_SETS = { both: ['XAU', 'XAG'], all: ['XAU', 'XAG', 'XPT', 'XPD'], gold: ['XAU'] };
  const OZ = 31.1034768;
  function sampleMetals(cur, range) {
    const k = cur === 'USD' ? 1 : cur === 'EUR' ? 0.93 : cur === 'GBP' ? 0.79 : 1;
    const base = { XAU: ['Gold', 2650], XAG: ['Silver', 31.2], XPT: ['Platinum', 948], XPD: ['Palladium', 1012] };
    return { ok: true, currency: cur, range, source: 'sample', items: Object.entries(base).map(([code, [name, px]]) => {
      const pts = walk(seedOf(code + range), 22, px * k, 0.022, 0.0008);
      const last = pts[pts.length - 1];
      return { code, name, price: last, change: last - pts[pts.length - 2], pct: (last / pts[pts.length - 2] - 1) * 100, points: pts, rangePct: (last / pts[0] - 1) * 100, open: true };
    }) };
  }

  W.define({
    id: 'fin-metals', name: 'Gold & silver', category: 'finance', icon: 'fa-solid fa-coins',
    desc: 'Gold and silver (and platinum, palladium) per ounce, gram or kilo in your currency, with the trend and the gold/silver ratio.',
    size: { min: [2, 2], def: [5, 2], max: [16, 6] },
    props: [
      { key: 'metals', label: 'Metals', type: 'select', default: 'both', options: [['both', 'Gold and silver'], ['all', 'All four'], ['gold', 'Gold only']] },
      { key: 'currency', label: 'Price in', type: 'select', default: 'USD', options: CURRENCY_OPTS },
      { key: 'unit', label: 'Per', type: 'select', default: 'oz', options: [['oz', 'Troy ounce'], ['g', 'Gram'], ['kg', 'Kilogram']] },
      { key: 'range', label: 'Trend over', type: 'select', default: '1mo', options: [['5d', '5 days'], ['1mo', '1 month'], ['6mo', '6 months'], ['1y', '1 year']] },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-metals');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const cur = curOf(p.currency, 'USD');
      const want = METAL_SETS[p.metals] || METAL_SETS.both;
      const per = p.unit === 'g' ? 1 / OZ : p.unit === 'kg' ? 1000 / OZ : 1;
      const range = ['5d', '1mo', '6mo', '1y'].includes(p.range) ? p.range : '1mo';
      withData(c, ctx, 'fin_metals', { currency: cur, range }, () => sampleMetals(cur, range), (f, sample) => {
        const items = want.map((code) => (f.items || []).find((x) => x.code === code)).filter(Boolean);
        top(c, want.length === 1 ? 'GOLD' : 'METALS', `${cur} / ${p.unit === 'g' ? 'GRAM' : p.unit === 'kg' ? 'KG' : 'OZ'}${f.source === 'spot' ? ' · SPOT' : ''}`, sample);
        if (!items.length) return none(c, 'no prices');
        const gridH = d.IH - headPx(d);
        const cols = d.ratio > 1.6 ? Math.min(items.length, Math.max(1, Math.floor(d.IW / (d.fs * 7)))) : 1;
        const rows = Math.ceil(items.length / cols);
        const cellH = gridH / rows;
        const grid = h('div', 'fn-mt-grid');
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
        const cellW = (d.IW - (cols - 1) * clamp(0.024 * d.TW, 10, 26)) / cols - 0.7 * d.fs - 3;
        for (const m of items) {
          const cell = h('div', `fn-mt-cell m-${m.code.toLowerCase()}`);
          const txt = m.error ? '' : money(m.price * per, cur, { dp: m.price * per >= 1e4 ? 0 : 2 });
          cell.style.setProperty('--vf', `${clamp(Math.min(cellH * 0.34, d.TH * 0.15, cellW / (Math.max(5, txt.length) * 0.62)), 15, 54).toFixed(1)}px`);
          if (m.error) { add(cell, h('div', 'fn-mt-name', m.name), h('div', 'fn-err', m.error)); grid.append(cell); continue; }
          const t = tone(m.pct);
          add(cell, add(h('div', 'fn-mt-top'), h('span', 'fn-mt-name', m.name), h('span', 'fn-mt-code', m.code)),
            h('div', 'fn-mt-v', txt),
            finite(m.pct) ? add(h('div', `fn-mt-chg ${t}`), h('span', null, `${arrow(m.pct)} ${pct(m.pct)}`), cellH > d.fs * 4.2 && finite(m.rangePct) ? h('span', 'dim', ` · ${RANGE_SHORT[range]} ${pct(m.rangePct, 1)}`) : null) : null);
          if (cellH > d.fs * 4.6 && (m.points || []).length > 2) cell.append(chart(m.points, { cls: `fn-mt-ch m-${m.code.toLowerCase()}` }));
          grid.append(cell);
        }
        c.append(grid);
        const au = items.find((x) => x.code === 'XAU'), ag = items.find((x) => x.code === 'XAG');
        if (au && ag && au.price > 0 && ag.price > 0 && d.IH > d.fs * 7.5)
          c.append(add(h('div', 'fn-mt-foot'), h('span', 'dim', 'GOLD/SILVER RATIO'), h('span', 'fn-mt-ratio', num(au.price / ag.price, 1))));
        return c;
      });
    },
  });

  // ========================================================== exchange hours

  // Regular sessions in the exchange's own time (minutes after midnight) and
  // its trading days (0 = Sunday). Public holidays are not known here.
  const EXCHANGES = {
    NYSE: ['New York', 'NYSE', 'America/New_York', [[570, 960]]],
    NASDAQ: ['New York', 'Nasdaq', 'America/New_York', [[570, 960]]],
    TSX: ['Toronto', 'TSX', 'America/Toronto', [[570, 960]]],
    B3: ['São Paulo', 'B3', 'America/Sao_Paulo', [[600, 1020]]],
    LSE: ['London', 'LSE', 'Europe/London', [[480, 990]]],
    XETRA: ['Frankfurt', 'Xetra', 'Europe/Berlin', [[540, 1050]]],
    EURONEXT: ['Paris', 'Euronext', 'Europe/Paris', [[540, 1050]]],
    SIX: ['Zurich', 'SIX', 'Europe/Zurich', [[540, 1040]]],
    BVB: ['Bucharest', 'BVB', 'Europe/Bucharest', [[600, 1065]]],
    JSE: ['Johannesburg', 'JSE', 'Africa/Johannesburg', [[540, 1020]]],
    TADAWUL: ['Riyadh', 'Tadawul', 'Asia/Riyadh', [[600, 900]], [0, 1, 2, 3, 4]],
    NSE: ['Mumbai', 'NSE', 'Asia/Kolkata', [[555, 930]]],
    SSE: ['Shanghai', 'SSE', 'Asia/Shanghai', [[570, 690], [780, 900]]],
    HKEX: ['Hong Kong', 'HKEX', 'Asia/Hong_Kong', [[570, 720], [780, 960]]],
    TSE: ['Tokyo', 'TSE', 'Asia/Tokyo', [[540, 690], [750, 930]]],
    KRX: ['Seoul', 'KRX', 'Asia/Seoul', [[540, 930]]],
    SGX: ['Singapore', 'SGX', 'Asia/Singapore', [[540, 720], [780, 1020]]],
    ASX: ['Sydney', 'ASX', 'Australia/Sydney', [[600, 960]]],
    NZX: ['Wellington', 'NZX', 'Pacific/Auckland', [[600, 1005]]],
  };
  const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  // The exchange's weekday, minute of the day and UTC offset now.
  function zoneNow(tz, now) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now);
      const g = (t) => (parts.find((x) => x.type === t) || {}).value;
      const wall = Date.UTC(Number(g('year')), Number(g('month')) - 1, Number(g('day')), Number(g('hour')) % 24, Number(g('minute')));
      return { dow: DOW[g('weekday')] ?? now.getDay(), min: (Number(g('hour')) % 24) * 60 + Number(g('minute')), off: Math.round((wall - Math.floor(now.getTime() / 60000) * 60000) / 60000) };
    } catch {
      return { dow: now.getDay(), min: now.getHours() * 60 + now.getMinutes(), off: -now.getTimezoneOffset() };
    }
  }
  // Open, at lunch or closed now, and the minutes until that changes.
  function exchangeStatus(code, now) {
    const e = EXCHANGES[code];
    const days = e[4] || [1, 2, 3, 4, 5];
    const ss = e[3];
    const z = zoneNow(e[2], now);
    let st = 'closed', until = null;
    if (days.includes(z.dow)) {
      for (const [a, b] of ss) if (z.min >= a && z.min < b) { st = 'open'; until = b - z.min; }
      if (st === 'closed' && z.min >= ss[0][0] && z.min < ss[ss.length - 1][1]) st = 'lunch';
    }
    if (st !== 'open') {
      for (let k = 0; k < 8 && until === null; k++) {
        if (!days.includes((z.dow + k) % 7)) continue;
        const s = ss.find(([a]) => k > 0 || a > z.min);
        if (s) until = k * 1440 + s[0] - z.min;
      }
    }
    return { code, city: e[0], name: e[1], state: st, until: until === null ? 0 : until, z, sessions: ss, trading: days.includes(z.dow) };
  }

  W.define({
    id: 'fin-market-hours', name: 'Exchange hours', category: 'finance', icon: 'fa-solid fa-landmark',
    desc: 'Which stock exchanges are open right now, when each opens or closes, and their sessions on a timeline in your time.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [
      { key: 'list', label: `Exchanges (${Object.keys(EXCHANGES).join(', ')})`, type: 'text', default: 'NYSE, LSE, XETRA, BVB, HKEX, TSE, ASX' },
      { key: 'timeline', label: 'Timeline on wide tiles', type: 'bool', default: true },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
    ],
    exchangeStatus,
    render(c, ctx) {
      c.classList.add('w-fin-market-hours');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const codes = [...new Set(String(p.list || '').toUpperCase().split(/[\s,;]+/).filter((x) => EXCHANGES[x]))];
      if (!codes.length) { top(c, 'EXCHANGES'); return none(c, 'no exchanges', `pick from ${Object.keys(EXCHANGES).slice(0, 8).join(', ')}, …`); }
      const now = new Date();
      const all = codes.map((k) => exchangeStatus(k, now));
      const openN = all.filter((x) => x.state === 'open').length;
      top(c, 'EXCHANGES', openN ? `${openN} OPEN` : 'ALL CLOSED', false, openN ? 'ok' : '');
      const rf = rowFont(d);
      const showTl = p.timeline && d.IW > d.fs * 24;
      const rowH = rf * 1.95;
      const n = Math.max(1, Math.min(all.length, Math.floor((d.IH - headPx(d) - (showTl ? rf * 1.3 : 0)) / rowH)));
      const list = h('div', `fn-ex${showTl ? ' tl' : ''}`);
      const local = -now.getTimezoneOffset();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const at = (min) => { const t = new Date(now.getTime() + min * 60000); return p.h24 ? `${pad2(t.getHours())}:${pad2(t.getMinutes())}` : hhmm(t); };
      const narrow = d.IW < d.fs * 15;
      for (const x of all.slice(0, n)) {
        const word = x.state === 'open' ? `closes in ${span(x.until)}` : x.state === 'lunch' ? `lunch · back in ${span(x.until)}` : x.until > 20 * 60 ? `opens ${fdate(new Date(now.getTime() + x.until * 60000), { weekday: 'short' })} ${at(x.until)}` : `opens in ${span(x.until)}`;
        const row = add(h('div', `fn-ex-row ${x.state}`), h('span', `fn-ex-dot ${x.state}`),
          add(h('span', 'fn-ex-name'), h('span', 'fn-ex-code', x.name), narrow ? null : h('span', 'fn-ex-city', x.city)),
          h('span', 'fn-ex-st', narrow ? (x.state === 'open' ? span(x.until) : x.state === 'lunch' ? 'lunch' : span(x.until)) : word));
        if (showTl) {
          const tl = h('span', 'fn-tl');
          for (const [a, b] of x.sessions) {
            // The session in the viewer's minutes, split if it wraps midnight.
            const s = ((a - x.z.off + local) % 1440 + 1440) % 1440;
            const len = b - a;
            const parts = s + len > 1440 ? [[s, 1440], [0, s + len - 1440]] : [[s, s + len]];
            for (const [u, v] of parts) {
              const seg = h('span', `fn-tl-seg${x.trading ? '' : ' off'}`);
              seg.style.left = `${(u / 14.4).toFixed(2)}%`;
              seg.style.width = `${((v - u) / 14.4).toFixed(2)}%`;
              tl.append(seg);
            }
          }
          const nl = h('span', 'fn-tl-now');
          nl.style.left = `${(nowMin / 14.4).toFixed(2)}%`;
          tl.append(nl);
          row.append(tl);
        }
        list.append(row);
      }
      c.append(list);
      if (showTl) {
        const ax = h('div', 'fn-ex-axis');
        for (const hr of [0, 6, 12, 18, 24]) { const s = h('span', null, p.h24 ? pad2(hr % 24) : `${hr % 12 || 12}${hr % 24 < 12 ? 'a' : 'p'}`); s.style.left = `${(hr / 24) * 100}%`; ax.append(s); }
        c.append(ax);
      }
      return c;
    },
  });

  // ====================================================== currency converter

  const SAMPLE_FX = { EUR: 1, USD: 1.08, GBP: 0.84, CHF: 0.94, JPY: 162.4, RON: 4.97, PLN: 4.29, SEK: 11.42, CAD: 1.49, AUD: 1.66, INR: 90.3, CNY: 7.82, NOK: 11.71, DKK: 7.46, HUF: 395.1, CZK: 25.1 };
  function editNum(s, k, maxLen = 12) {
    if (k === 'C') return '';
    if (k === '⌫') return s.slice(0, -1);
    if (k === '.') return s.includes('.') ? s : s === '' ? '0.' : `${s}.`;
    if (s.replace('.', '').length >= maxLen) return s;
    if (s.includes('.') && s.split('.')[1].length >= 2) return s;
    if (k === '00' && (s === '' || s === '0')) return s;
    if (s === '0') return k;
    return s + k;
  }

  W.define({
    id: 'fin-converter', name: 'Currency converter', category: 'finance', icon: 'fa-solid fa-money-bill-transfer',
    desc: 'Type an amount on the keypad and see it in another currency at today’s ECB rate. Tap a currency to change it.',
    size: { min: [4, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'currencies', label: 'Currencies to choose from', type: 'text', default: 'EUR, USD, GBP, CHF, RON, JPY, PLN, SEK' },
      { key: 'from', label: 'From', type: 'text', default: 'EUR' },
      { key: 'to', label: 'To', type: 'text', default: 'USD' },
      { key: 'amount', label: 'Starting amount', type: 'number', default: 100, min: 0, max: 1e9 },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-converter');
      const { p, save } = persisted(ctx, 'conv');
      const d = dims(ctx.tile);
      const list = [...new Set(String(p.currencies || '').toUpperCase().split(/[\s,;]+/).filter((x) => /^[A-Z]{3}$/.test(x)))].slice(0, 12);
      if (list.length < 2) list.push(...['EUR', 'USD'].filter((x) => !list.includes(x)));
      const from = curOf(p.from, list[0]), to = curOf(p.to, list[1]);
      const st = state(`fn-conv:${ctx.tile.id}`, { typed: null });
      const amtStr = st.typed !== null ? st.typed : String(finite(Number(p.amount)) ? Number(p.amount) : 100);
      const amount = amtStr === '' ? 0 : Number(amtStr);
      const others = list.filter((x) => x !== from).slice(0, 8);
      if (!others.includes(to) && to !== from) others[others.length - 1] = to;
      const sampleF = () => ({ ok: true, base: from, date: 'sample', rates: Object.fromEntries(others.map((x) => [x, (SAMPLE_FX[x] || 1) / (SAMPLE_FX[from] || 1)])) });
      const redraw = () => { if (ctx.rerender) ctx.rerender(); };
      withData(c, ctx, 'currency', { base: from, to: others.join(',') }, sampleF, (f, sample) => {
        const rate = to === from ? 1 : (f.rates || {})[to];
        top(c, 'CONVERT', f.date && f.date !== 'sample' ? `ECB ${f.date}` : null, sample);
        const narrow = d.ratio < 1.5;
        const body = h('div', `fn-cv${narrow ? ' narrow' : ''}`);
        const disp = h('div', 'fn-cv-disp');
        const cycle = (cur, key) => { const all = list.includes(cur) ? list : [cur, ...list]; const nx = all[(all.indexOf(cur) + 1) % all.length]; save({ [key]: nx }); };
        add(disp, add(h('div', 'fn-cv-line'), button('fn-cv-cur', from, () => cycle(from, 'from')), h('span', 'fn-cv-amt', `${num(amount, amtStr.includes('.') ? Math.min(2, amtStr.split('.')[1].length) : 0)}${amtStr.endsWith('.') ? num(1.5, 1).replace(/\d/g, '') : ''}`)));
        add(disp, add(h('div', 'fn-cv-mid'), h('span', 'fn-cv-rule')));
        add(disp, add(h('div', 'fn-cv-line'), button('fn-cv-cur on', to, () => cycle(to, 'to')), h('span', 'fn-cv-out', finite(rate) ? money(amount * rate, to, { dp: 'cur' }) : '—')));
        disp.append(h('div', 'fn-cv-rate', finite(rate) ? `1 ${from} = ${num(rate, rate >= 100 ? 2 : 4)} ${to}` : `no rate for ${to}`));
        body.append(disp);
        const keys = ['7', '8', '9', '⌫', '4', '5', '6', 'C', '1', '2', '3', '⇄', '0', '00', '.'];
        const pad = h('div', 'fn-keys');
        for (const k of keys) {
          if (k === '⇄') { pad.append(add(button('fn-key op', null, () => save({ from: to, to: from })), icon('fa-solid fa-arrow-right-arrow-left'))); continue; }
          pad.append(button(`fn-key${/[⌫C]/.test(k) ? ' op' : ''}${k === '0' ? ' span2' : ''}`, k, () => { st.typed = editNum(st.typed !== null ? st.typed : amtStr, k); redraw(); }));
        }
        body.append(pad);
        if (!narrow && d.IW > d.fs * 30 && d.IH > d.fs * 5) {
          const allL = h('div', 'fn-cv-all');
          for (const x of others.filter((y) => y !== to).slice(0, Math.max(1, Math.floor((d.IH - headPx(d)) / (rowFont(d) * 1.7))))) {
            const r = (f.rates || {})[x];
            allL.append(add(button('fn-cv-allrow', null, () => save({ to: x })), h('span', 'fn-cv-allc', x), h('span', 'fn-cv-allv', finite(r) ? money(amount * r, x, { dp: 'cur' }) : '—')));
          }
          body.append(allL);
        }
        return add(c, body);
      });
    },
  });

  // ========================================================== monthly budget

  // "Groceries 450" per line.
  function parseLimits(text, max = 12) {
    const out = [];
    for (const l of lines(text, max)) {
      const m = /^(.*?)[\s:=]+(-?[\d][\d.,\s]*)$/.exec(l);
      if (!m) continue;
      const v = amountOf(m[2]);
      const name = m[1].replace(/[|;=]/g, ' ').trim().slice(0, 32);
      if (name && finite(v)) out.push({ name, v });
    }
    return out;
  }
  // "2026-12|Groceries=120.5;Fun=30": what was spent per category this month.
  function parseSpent(s, mk) {
    const m = new Map();
    const str = String(s || '');
    if (!str.startsWith(`${mk}|`)) return m;
    for (const part of str.slice(mk.length + 1).split(';')) {
      const i = part.lastIndexOf('=');
      if (i > 0) { const v = Number(part.slice(i + 1)); if (finite(v)) m.set(part.slice(0, i), v); }
    }
    return m;
  }
  const spentText = (mk, m) => `${mk}|${[...m].filter(([, v]) => v !== 0).map(([k, v]) => `${k}=${round2(v)}`).join(';')}`;

  W.define({
    id: 'fin-budget', name: 'Monthly budget', category: 'finance', icon: 'fa-solid fa-wallet',
    desc: 'Spending against a limit per category this month, with where you should be by today. Tap a category, then an amount, to log.',
    size: { min: [3, 2], def: [5, 3], max: [12, 6] },
    props: [
      { key: 'categories', label: 'Categories and monthly limits, one per line', type: 'textarea', default: 'Groceries 450\nEating out 150\nTransport 120\nShopping 150\nFun 100\nOther 80' },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'steps', label: 'Amount buttons', type: 'text', default: '5, 10, 20, 50' },
      { key: 'spent', label: 'Spent this month (kept by the tile)', type: 'text', default: '' },
    ],
    parseLimits, parseSpent, spentText,
    render(c, ctx) {
      c.classList.add('w-fin-budget');
      const { p, save } = persisted(ctx, 'budget');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const cats = parseLimits(p.categories);
      const now = new Date();
      const mk = monthKey(now);
      const monthName = fdate(now, { month: 'long' }).toUpperCase();
      if (!cats.length) { top(c, `${monthName} BUDGET`); return none(c, 'no categories', 'one per line: name and monthly limit'); }
      const st = state(`fn-budget:${ctx.tile.id}`, { sel: '', undo: null });
      let spent = parseSpent(p.spent, mk);
      const sampleMode = ctx.preview && !spent.size;
      if (sampleMode) spent = new Map(cats.map((x, i) => [x.name, Math.round(x.v * [0.62, 0.81, 0.4, 1.06, 0.3, 0.55][i % 6])]));
      const total = cats.reduce((a, x) => a + x.v, 0);
      const used = cats.reduce((a, x) => a + (spent.get(x.name) || 0), 0);
      const dim0 = daysIn(now.getFullYear(), now.getMonth());
      const pace = (now.getDate() - 1 + (now.getHours() * 60 + now.getMinutes()) / 1440) / dim0;
      const daysLeft = dim0 - now.getDate() + 1;
      const left = total - used;
      top(c, `${monthName} BUDGET`, left >= 0 ? `${money(left, cur, { dp: 0 })} LEFT` : `OVER BY ${money(-left, cur, { dp: 0 })}`, sampleMode, left < 0 ? 'hot' : '');
      const sumTone = used > total ? 'hot' : used / total > pace + 0.1 ? 'warn' : 'ok';
      add(c, add(h('div', 'fn-bd-sum'), add(h('span', 'fn-bd-big'), h('span', null, money(used, cur, { dp: 0 })), h('span', 'fn-bd-of', ` of ${money(total, cur, { dp: 0 })}`)),
        d.IW > d.fs * 13 ? h('span', 'fn-bd-day', left > 0 ? `${money(left / daysLeft, cur, { dp: 0 })} a day` : 'nothing left') : null));
      c.append(meter(used / total, sumTone, pace));
      const steps = String(p.steps || '').split(/[\s,;]+/).map(amountOf).filter((v) => v > 0).slice(0, 6);
      const sel = cats.find((x) => x.name === st.sel) || null;
      const showSteps = !!sel && steps.length;
      const rf = rowFont(d);
      const rowsH = d.IH - headPx(d) - d.fs * 2.1 - (showSteps ? rf * 2.3 : 0);
      const cols = d.ratio > 2.4 && cats.length > 3 ? 2 : 1;
      const per = Math.max(0, Math.floor(rowsH / (rf * 1.9)));
      if (per >= 1) {
        const list = h('div', 'fn-bd-list');
        list.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        for (const x of cats.slice(0, per * cols)) {
          const s = spent.get(x.name) || 0;
          const fr = x.v > 0 ? s / x.v : 0;
          const t = fr > 1 ? 'hot' : fr > pace + 0.1 ? 'warn' : 'ok';
          list.append(add(button(`fn-bd-row${sel === x ? ' on' : ''}`, null, () => { st.sel = st.sel === x.name ? '' : x.name; if (ctx.rerender) ctx.rerender(); }),
            h('span', 'fn-bd-name', x.name), meter(fr, t, pace), add(h('span', `fn-bd-amt ${t === 'hot' ? 'hot' : ''}`), h('span', null, num(s, 0)), h('span', 'dim', ` / ${num(x.v, 0)}`))));
        }
        c.append(list);
      } else if (!showSteps) {
        c.append(h('div', 'fn-bd-hint', 'tap to log'));
      }
      if (showSteps) {
        const bar = add(h('div', 'fn-bd-steps'), h('span', 'fn-bd-sel', sel.name));
        for (const v of steps) bar.append(button('fn-chip', `+${num(v, v % 1 ? 2 : 0)}`, () => {
          const m = parseSpent(p.spent, mk);
          m.set(sel.name, round2((m.get(sel.name) || 0) + v));
          st.undo = { name: sel.name, v, until: Date.now() + 15000 };
          save({ spent: spentText(mk, m) });
        }));
        if (st.undo && st.undo.until > Date.now()) bar.append(button('fn-chip undo', 'UNDO', () => {
          const u = st.undo; st.undo = null;
          const m = parseSpent(p.spent, mk);
          m.set(u.name, round2(Math.max(0, (m.get(u.name) || 0) - u.v)));
          save({ spent: spentText(mk, m) });
        }));
        c.append(bar);
      }
      return c;
    },
  });

  // ============================================================ spending log

  // "2026-12-11=12.5;2026-12-10=40": what was spent per day.
  function parseDays(s) {
    const m = new Map();
    for (const part of String(s || '').split(';')) {
      const [k, v] = part.split('=');
      if (/^\d{4}-\d{2}-\d{2}$/.test(k || '') && finite(Number(v))) m.set(k, Number(v));
    }
    return m;
  }
  function daysText(m, now) {
    const cut = ymd(addDays(now, -70));
    return [...m].filter(([k, v]) => k >= cut && v > 0).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([k, v]) => `${k}=${round2(v)}`).join(';');
  }

  W.define({
    id: 'fin-spend-log', name: 'Spending log', category: 'finance', icon: 'fa-solid fa-receipt',
    desc: 'One-tap buttons for what you buy often. Shows today, this week and this month, and the last two weeks as bars.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'buttons', label: 'Buttons, one per line: name amount', type: 'textarea', default: 'Coffee 3.50\nLunch 12\nGroceries 40\nTransport 2.50\nTakeaway 22\nOther 10' },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'daily', label: 'Daily budget (0 for none)', type: 'number', default: 0, min: 0, max: 100000 },
      { key: 'log', label: 'Spending by day (kept by the tile)', type: 'text', default: '' },
    ],
    parseDays,
    render(c, ctx) {
      c.classList.add('w-fin-spend-log');
      const { p, save } = persisted(ctx, 'spend');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const now = new Date();
      const today = ymd(now);
      const st = state(`fn-spend:${ctx.tile.id}`, { undo: null });
      let log = parseDays(p.log);
      const sampleMode = ctx.preview && !log.size;
      if (sampleMode) { const r = rng(7); for (let i = 0; i < 40; i++) log.set(ymd(addDays(now, -i)), Math.round((r() * r() * 60 + (i % 7 === 5 ? 35 : 4)) * 100) / 100); }
      const btns = parseLimits(p.buttons, 9).filter((b) => b.v > 0);
      const sumDays = (from) => { let t = 0; for (let x = new Date(from); x <= now; x = addDays(x, 1)) t += log.get(ymd(x)) || 0; return t; };
      const wk = sumDays(addDays(dayStart(now), -((now.getDay() + 6) % 7)));
      const mo = sumDays(new Date(now.getFullYear(), now.getMonth(), 1));
      const td = log.get(today) || 0;
      const budget = Number(p.daily) > 0 ? Number(p.daily) : 0;
      const undo = st.undo && st.undo.until > Date.now() ? st.undo : null;
      const hr = top(c, 'SPENT TODAY', null, sampleMode);
      if (undo) hr.append(button('fn-chip undo', `UNDO ${undo.name.toUpperCase()}`, () => {
        st.undo = null;
        const m = parseDays(p.log);
        m.set(today, round2(Math.max(0, (m.get(today) || 0) - undo.v)));
        save({ log: daysText(m, now) });
      }));
      else hr.append(h('span', 'meta', fdate(now, { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()));
      const narrow = d.ratio < 1.7;
      const body = h('div', `fn-sp${narrow ? ' narrow' : ''}`);
      const stats = h('div', 'fn-sp-stats');
      add(stats, add(h('div', `fn-sp-today${budget && td > budget ? ' hot' : ''}`), h('span', null, money(td, cur, { dp: 2 })), budget ? h('span', 'fn-sp-of', ` / ${money(budget, cur, { dp: 0 })}`) : null));
      stats.append(add(h('div', 'fn-sp-tot'), add(h('span', null), h('span', 'dim', 'WEEK '), h('span', null, money(wk, cur, { dp: 0 }))), add(h('span', null), h('span', 'dim', 'MONTH '), h('span', null, money(mo, cur, { dp: 0 })))));
      if (d.IH > d.fs * 5.8) {
        const nb = clamp(Math.floor((narrow ? d.IW : d.IW * 0.5) / (d.fs * 0.9)), 7, 21);
        const vals = Array.from({ length: nb }, (_, i) => log.get(ymd(addDays(now, i - nb + 1))) || 0);
        const mx = Math.max(...vals, budget, 1);
        const bars = h('div', 'fn-sp-bars');
        vals.forEach((v, i) => {
          const b = h('span', `fn-sp-bar${i === nb - 1 ? ' today' : ''}${budget && v > budget ? ' over' : ''}`);
          b.style.height = `${Math.max(v > 0 ? 4 : 1.5, (v / mx) * 100).toFixed(1)}%`;
          bars.append(b);
        });
        if (budget) { const l = h('span', 'fn-sp-line'); l.style.bottom = `${((budget / mx) * 100).toFixed(1)}%`; bars.append(l); }
        stats.append(bars);
      }
      body.append(stats);
      if (btns.length) {
        const grid = h('div', 'fn-sp-btns');
        const bw = narrow ? d.IW : d.IW * 0.5;
        const bh = narrow ? (d.IH - headPx(d)) * 0.5 : d.IH - headPx(d);
        const cols = bestCols(btns.length, bw, bh, 2.2);
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        for (const b of btns) grid.append(add(button('fn-sp-btn', null, () => {
          const m = parseDays(p.log);
          m.set(today, round2((m.get(today) || 0) + b.v));
          st.undo = { name: b.name, v: b.v, until: Date.now() + 15000 };
          save({ log: daysText(m, now) });
        }), h('span', 'fn-sp-bn', b.name), h('span', 'fn-sp-bv', money(b.v, cur, { dp: b.v % 1 ? 2 : 0 }))));
        body.append(grid);
      }
      return add(c, body);
    },
  });

  // ============================================================ savings goal

  W.define({
    id: 'fin-savings-goal', name: 'Savings goal', category: 'finance', icon: 'fa-solid fa-piggy-bank',
    desc: 'How close you are to a savings target, and how much a month it takes to get there by your date. Tap + to add.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    props: [
      { key: 'name', label: 'Saving for', type: 'text', default: 'New laptop' },
      { key: 'target', label: 'Target', type: 'number', default: 2000, min: 1, max: 1e9 },
      { key: 'saved', label: 'Saved so far', type: 'number', default: 650, min: 0, max: 1e9 },
      { key: 'deadline', label: 'By (YYYY-MM-DD, optional)', type: 'text', default: '' },
      { key: 'step', label: 'Amount per tap', type: 'number', default: 50, min: 1, max: 1e6 },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-savings-goal');
      const { p, save } = persisted(ctx, 'goal');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const target = Math.max(1, Number(p.target) || 1);
      const saved = Math.max(0, Number(p.saved) || 0);
      const step = Math.max(1, Number(p.step) || 50);
      const frac = saved / target;
      const done = saved >= target;
      const now = new Date();
      // Without a date: six months from now, shown as a pace, not a promise.
      const due = parseDate(p.deadline);
      top(c, String(p.name || 'SAVINGS').toUpperCase(), done ? 'REACHED' : `${Math.floor(frac * 100)}%`, false, done ? 'ok' : '');
      const body = h('div', 'fn-sg');
      const ringBox = h('div', 'fn-sg-ring');
      ringBox.append(K.ring(Math.min(1, frac), `${Math.min(999, Math.floor(frac * 100))}%`, null));
      if (d.IW > d.fs * 9) body.append(ringBox);
      const info = h('div', 'fn-sg-info');
      add(info, add(h('div', 'fn-sg-saved'), h('span', null, money(saved, cur, { dp: 0, compact: d.IW < d.fs * 12 })), h('span', 'fn-sg-of', ` of ${money(target, cur, { dp: 0, compact: true })}`)));
      const rest = target - saved;
      if (done) info.append(h('div', 'fn-sg-line ok', `Goal reached${saved > target ? ` · ${money(saved - target, cur, { dp: 0 })} over` : ''}`));
      else if (due) {
        const months = Math.max(0, (due.getFullYear() - now.getFullYear()) * 12 + due.getMonth() - now.getMonth() + (due.getDate() >= now.getDate() ? 0 : -1));
        const daysLeft = daysBetween(now, due);
        if (daysLeft < 0) info.append(h('div', 'fn-sg-line hot', `${money(rest, cur, { dp: 0 })} short · date passed`));
        else info.append(h('div', 'fn-sg-line', months >= 1 ? `${money(rest / months, cur, { dp: 0 })} a month to ${monYear(due)}` : `${money(rest, cur, { dp: 0 })} in ${daysLeft} days`));
      } else info.append(h('div', 'fn-sg-line', `${money(rest, cur, { dp: 0 })} to go`));
      if (d.IH > d.fs * 4.6) {
        const btns = add(h('div', 'fn-sg-btns'),
          button('fn-chip', `−${num(step, 0)}`, () => save({ saved: Math.max(0, round2(saved - step)) })),
          button('fn-chip accent', `+${num(step, 0)}`, () => save({ saved: round2(saved + step) })));
        info.append(btns);
      }
      body.append(info);
      return add(c, body);
    },
  });

  // ================================================== bills & subscriptions

  const WEEKDAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  // "Rent 950 monthly 1", "Insurance 420 yearly 03-14", "Gym 9 weekly mon".
  function parseBills(text) {
    const out = [];
    for (const l of lines(text, 24)) {
      const m = /^(.*?)\s+([\d][\d.,]*)\s*(monthly|yearly|annually|weekly|quarterly)?\s*(\S+)?\s*$/i.exec(l);
      if (!m || !m[1].trim()) continue;
      const amount = amountOf(m[2]);
      if (!(amount > 0)) continue;
      const every = (m[3] || 'monthly').toLowerCase().replace('annually', 'yearly');
      const when = (m[4] || '').toLowerCase();
      out.push({ name: m[1].trim().slice(0, 40), amount, every, when });
    }
    return out;
  }
  // The next date on or after today a bill is due.
  function nextDue(b, now) {
    const t = dayStart(now);
    if (b.every === 'weekly') {
      const wd = WEEKDAYS[b.when.slice(0, 3)] ?? 1;
      return addDays(t, (wd - t.getDay() + 7) % 7);
    }
    if (b.every === 'yearly' || b.every === 'quarterly') {
      const m = /^(\d{1,2})-(\d{1,2})$/.exec(b.when) || [0, '1', '1'];
      const mo = clamp(Number(m[1]), 1, 12) - 1, dd = clamp(Number(m[2]), 1, 31);
      const stepM = b.every === 'yearly' ? 12 : 3;
      for (let k = -12; k < 24; k += stepM) {
        const y = t.getFullYear() + Math.floor((mo + k) / 12);
        const mm = ((mo + k) % 12 + 12) % 12;
        const dt = new Date(y, mm, Math.min(dd, daysIn(y, mm)));
        if (dt >= t) return dt;
      }
      return t;
    }
    const dd = clamp(Number(b.when) || 1, 1, 31);
    const a = new Date(t.getFullYear(), t.getMonth(), Math.min(dd, daysIn(t.getFullYear(), t.getMonth())));
    if (a >= t) return a;
    const y = t.getMonth() === 11 ? t.getFullYear() + 1 : t.getFullYear();
    const mm = (t.getMonth() + 1) % 12;
    return new Date(y, mm, Math.min(dd, daysIn(y, mm)));
  }
  const perMonth = (b) => (b.every === 'yearly' ? b.amount / 12 : b.every === 'quarterly' ? b.amount / 3 : b.every === 'weekly' ? (b.amount * 52) / 12 : b.amount);

  W.define({
    id: 'fin-bills', rows: '.fn-bl-list', fill: '.fn-bl-list', name: 'Bills & subscriptions', category: 'finance', icon: 'fa-solid fa-file-invoice-dollar',
    desc: 'What is due next and when, with what your bills and subscriptions cost a month and a year.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'bills', label: 'One per line: name amount monthly DAY | yearly MM-DD | quarterly MM-DD | weekly mon', type: 'textarea', default: 'Rent 950 monthly 1\nElectricity 85 monthly 15\nInternet 30 monthly 20\nPhone 18 monthly 22\nStreaming 15.99 monthly 12\nMusic 10.99 monthly 3\nCloud storage 2.99 monthly 9\nCar insurance 420 yearly 03-14\nDomain 15 yearly 08-02' },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'soon', label: 'Highlight when due within (days)', type: 'number', default: 3, min: 0, max: 30 },
    ],
    parseBills, nextDue,
    render(c, ctx) {
      c.classList.add('w-fin-bills');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const bills = parseBills(p.bills);
      const example = isDefault(W.registry['fin-bills'], p, 'bills');
      if (!bills.length) { top(c, 'BILLS'); return none(c, 'no bills', 'one per line: name amount monthly 15'); }
      const now = new Date();
      const list = bills.map((b) => { const due = nextDue(b, now); return { ...b, due, days: daysBetween(now, due) }; }).sort((a, b) => a.days - b.days || b.amount - a.amount);
      const month = bills.reduce((a, b) => a + perMonth(b), 0);
      const next30 = list.filter((b) => b.days < 30).reduce((a, b) => a + b.amount, 0);
      top(c, 'BILLS', example ? 'EXAMPLE · EDIT IN SETTINGS' : `${money(month, cur, { dp: 0 })} / MONTH`);
      const wide = d.ratio > 2.3 && d.TW > 640;
      const body = h('div', `fn-bl${wide ? ' wide' : ''}`);
      if (wide) {
        body.append(add(h('div', 'fn-bl-sum'),
          add(h('div', 'fn-bl-k'), h('span', 'dim', 'A MONTH'), h('span', 'fn-bl-big', money(month, cur, { dp: 0 }))),
          add(h('div', 'fn-bl-k'), h('span', 'dim', 'A YEAR'), h('span', 'fn-bl-mid', money(month * 12, cur, { dp: 0 }))),
          d.IH > d.fs * 5.5 ? add(h('div', 'fn-bl-k'), h('span', 'dim', 'NEXT 30 DAYS'), h('span', 'fn-bl-mid', money(next30, cur, { dp: 0 }))) : null));
      }
      const rf = rowFont(d);
      const per = Math.max(1, Math.floor((d.IH - headPx(d)) / (rf * 2.15)));
      const lw = wide ? d.IW * 0.66 : d.IW;
      const showWhen = lw > rf * 17;
      const rows = h('div', 'fn-bl-list');
      for (const b of list.slice(0, per)) {
        const soon = b.days <= (Number(p.soon) || 0);
        rows.append(add(h('div', `fn-bl-row${soon ? ' soon' : ''}${b.days === 0 ? ' today' : ''}`),
          add(h('span', 'fn-bl-date'), h('span', 'fn-bl-d', String(b.due.getDate())), h('span', 'fn-bl-m', fdate(b.due, { month: 'short' }).toUpperCase().replace('.', ''))),
          add(h('span', 'fn-bl-name'), h('span', 'fn-bl-n', b.name), showWhen ? h('span', 'fn-bl-w', `${inDays(b.days)}${b.every !== 'monthly' ? ` · ${b.every}` : ''}`) : null),
          h('span', 'fn-bl-amt', money(b.amount, cur, { dp: b.amount % 1 ? 2 : 0 }))));
      }
      body.append(rows);
      return add(c, body);
    },
  });

  // The figures side of a calculator tile: a big result, as many facts as
  // the height allows, and steppers when there is room for them.
  function calcInfo(d, wide, big, unit, facts, steps, preview) {
    const info = h('div', 'fn-ln-info');
    add(info, add(h('div', 'fn-ln-pay'), h('span', null, big), h('span', 'fn-ln-u', unit)));
    const payF = clamp(Math.min(0.16 * d.TH, (wide ? 0.044 : 0.07) * d.TW), 18, 58);
    const factH = clamp(0.45 * d.fs, 9, 14) * 1.25 + clamp(0.7 * d.fs, 12, 22) * 1.25;
    const stF = clamp(0.54 * d.fs, 10, 16);
    const stepH = stF * 2.2;
    const gap = 0.5 * d.fs;
    let avail = d.IH - headPx(d) - payF * 1.05 - (wide ? 0 : d.fs * 4);
    const infoW = wide ? d.IW * 0.44 : d.IW;
    let nSteps = preview ? 0 : Math.min(steps.length, Math.floor((infoW + gap) / (stF * 13.5 + gap)));
    if (nSteps && avail - 2 * gap - factH - stepH < 0) nSteps = 0;
    if (nSteps) avail -= stepH + gap;
    const rows = Math.max(1, Math.floor((avail - gap + 0.4 * d.fs) / (factH + 0.4 * d.fs)));
    const fx = h('div', 'fn-facts');
    for (const [k, v, cls] of facts.filter(Boolean).slice(0, rows * 2)) fx.append(add(h('div', `fn-fact${cls ? ` ${cls}` : ''}`), h('span', 'fn-fk', k), h('span', 'fn-fv', v)));
    info.append(fx);
    if (nSteps) info.append(add(h('div', 'fn-steps'), ...steps.slice(0, nSteps)));
    return info;
  }

  // ================================================================== loans

  // Monthly payment, payoff time and interest for a loan; extra is paid on
  // top of the payment each month. yearly: principal and interest per year.
  function amortize(P, ratePct, years, extra = 0) {
    const r = Math.max(0, ratePct) / 1200;
    const n = Math.max(1, Math.round(years * 12));
    const pay = r > 0 ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n;
    let bal = P, m = 0, interest = 0, yi = 0, yp = 0;
    const yearly = [];
    while (bal > 0.005 && m < 1200) {
      const i = bal * r;
      const prin = Math.min(bal, pay + Math.max(0, extra) - i);
      if (!(prin > 0)) break;
      bal -= prin; interest += i; yi += i; yp += prin; m++;
      if (m % 12 === 0 || bal <= 0.005) { yearly.push({ i: yi, p: yp, bal: Math.max(0, bal) }); yi = 0; yp = 0; }
    }
    return { pay, months: m, interest, total: P + interest, yearly };
  }
  // Stacked bars per year: a (bottom) and b (top), with first/last labels.
  function yearBars(data, cls, labels) {
    const wrap = h('div', `fn-yb ${cls || ''}`);
    const bars = h('div', 'fn-yb-bars');
    const mx = Math.max(...data.map((x) => x.a + x.b), 1e-9);
    for (const x of data) {
      const col = h('span', 'fn-yb-col');
      const b = h('span', 'fn-yb-b'), a = h('span', 'fn-yb-a');
      b.style.height = `${((x.b / mx) * 100).toFixed(2)}%`;
      a.style.height = `${((x.a / mx) * 100).toFixed(2)}%`;
      add(col, b, a);
      bars.append(col);
    }
    wrap.append(bars);
    if (labels) wrap.append(add(h('div', 'fn-axis'), ...labels.map((t) => h('span', null, t))));
    return wrap;
  }

  W.define({
    id: 'fin-loan', name: 'Loan calculator', category: 'finance', icon: 'fa-solid fa-house-chimney',
    desc: 'A loan or mortgage: the monthly payment, total interest, payoff date, and what paying extra each month saves.',
    size: { min: [4, 2], def: [7, 3], max: [12, 6] },
    props: [
      { key: 'principal', label: 'Amount borrowed', type: 'number', default: 250000, min: 100, max: 1e9 },
      { key: 'rate', label: 'Interest a year (%)', type: 'number', default: 5.2, min: 0, max: 40 },
      { key: 'years', label: 'Term (years)', type: 'number', default: 25, min: 1, max: 50 },
      { key: 'extra', label: 'Extra paid each month', type: 'number', default: 0, min: 0, max: 1e7 },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
    ],
    amortize,
    render(c, ctx) {
      c.classList.add('w-fin-loan');
      const { p, save } = persisted(ctx, 'loan');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const P = Math.max(100, Number(p.principal) || 0);
      const rate = clamp(Number(p.rate) || 0, 0, 40);
      const years = clamp(Math.round(Number(p.years) || 1), 1, 50);
      const extra = Math.max(0, Number(p.extra) || 0);
      const base = amortize(P, rate, years, 0);
      const a = extra > 0 ? amortize(P, rate, years, extra) : base;
      const now = new Date();
      const payoff = new Date(now.getFullYear(), now.getMonth() + a.months, 1);
      top(c, 'LOAN', `${money(P, cur, { dp: 0, compact: true })} · ${num(rate, 2)}% · ${years}Y`);
      const wide = d.ratio > 1.9 && d.TW > 520;
      const body = h('div', `fn-ln${wide ? ' wide' : ''}`);
      const cmpL = d.IW < d.fs * 22;
      const info = calcInfo(d, wide, money(a.pay + extra, cur, { dp: 0 }), ' / month', [
        ['INTEREST', money(a.interest, cur, { dp: 0, compact: cmpL })],
        ['PAID OFF', monYear(payoff)],
        ['TOTAL', money(a.total, cur, { dp: 0, compact: cmpL })],
        extra > 0 ? ['EXTRA SAVES', `${money(base.interest - a.interest, cur, { dp: 0, compact: true })} · ${base.months - a.months} mo`, 'ok'] : null,
      ], [
        stepper('RATE', `${num(rate, 2)}%`, () => save({ rate: Math.max(0, Math.round((rate - 0.1) * 100) / 100) }), () => save({ rate: Math.min(40, Math.round((rate + 0.1) * 100) / 100) })),
        stepper('YEARS', String(years), () => save({ years: Math.max(1, years - 1) }), () => save({ years: Math.min(50, years + 1) })),
      ], ctx.preview);
      body.append(info);
      const chartRoom = wide ? d.IW * 0.45 > d.fs * 6 : d.IH - headPx(d) - d.fs * 5 > d.fs * 2.4;
      if (chartRoom && a.yearly.length) {
        const y0 = now.getFullYear();
        const side = add(h('div', 'fn-ln-side'), add(h('div', 'fn-legend'), add(h('span', 'fn-lg a'), h('i'), h('span', null, 'principal')), add(h('span', 'fn-lg b'), h('i'), h('span', null, 'interest'))));
        side.append(yearBars(a.yearly.map((x) => ({ a: x.p, b: x.i })), 'loan', [String(y0), String(y0 + Math.floor(a.yearly.length / 2)), String(y0 + a.yearly.length - 1)]));
        body.append(side);
      }
      return add(c, body);
    },
  });

  // ======================================================= compound interest

  function compound(initial, monthly, ratePct, years, inflPct = 0) {
    const r = ratePct / 1200;
    let bal = Math.max(0, initial), paid = Math.max(0, initial);
    const yearly = [];
    for (let m = 1; m <= Math.round(years * 12); m++) {
      bal = bal * (1 + r) + monthly;
      paid += monthly;
      if (m % 12 === 0) yearly.push({ bal, paid });
    }
    const real = bal / Math.pow(1 + inflPct / 100, years);
    return { value: bal, paid, growth: bal - paid, real, yearly };
  }

  W.define({
    id: 'fin-compound', name: 'Compound interest', category: 'finance', icon: 'fa-solid fa-seedling',
    desc: 'What a sum and a monthly saving grow to at a yearly return: your money versus growth, year by year.',
    size: { min: [4, 2], def: [7, 3], max: [12, 6] },
    props: [
      { key: 'initial', label: 'Starting amount', type: 'number', default: 10000, min: 0, max: 1e9 },
      { key: 'monthly', label: 'Added each month', type: 'number', default: 300, min: 0, max: 1e7 },
      { key: 'rate', label: 'Return a year (%)', type: 'number', default: 7, min: -20, max: 50 },
      { key: 'years', label: 'Years', type: 'number', default: 20, min: 1, max: 60 },
      { key: 'inflation', label: 'Inflation a year (%), for today’s money', type: 'number', default: 2.5, min: 0, max: 50 },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
    ],
    compound,
    render(c, ctx) {
      c.classList.add('w-fin-compound');
      const { p, save } = persisted(ctx, 'compound');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const rate = clamp(Number(p.rate) || 0, -20, 50);
      const years = clamp(Math.round(Number(p.years) || 1), 1, 60);
      const r = compound(Number(p.initial) || 0, Math.max(0, Number(p.monthly) || 0), rate, years, Math.max(0, Number(p.inflation) || 0));
      top(c, 'COMPOUND', `${num(rate, 1)}% · ${years}Y`);
      const wide = d.ratio > 1.9 && d.TW > 520;
      const body = h('div', `fn-ln${wide ? ' wide' : ''}`);
      const info = calcInfo(d, wide, money(r.value, cur, { dp: 0, compact: d.IW < d.fs * 16 }), ` in ${years} years`, [
        ['YOU PUT IN', money(r.paid, cur, { dp: 0, compact: true })],
        ['GROWTH', money(r.growth, cur, { dp: 0, compact: true, sign: true }), r.growth >= 0 ? 'ok' : 'hot'],
        Number(p.inflation) > 0 ? ['IN TODAY’S MONEY', money(r.real, cur, { dp: 0, compact: true })] : null,
        rate > 0 ? ['DOUBLES EVERY', `${num(Math.log(2) / Math.log(1 + rate / 100), 1)} y`] : null,
      ], [
        stepper('RETURN', `${num(rate, 1)}%`, () => save({ rate: Math.max(-20, Math.round((rate - 0.5) * 10) / 10) }), () => save({ rate: Math.min(50, Math.round((rate + 0.5) * 10) / 10) })),
        stepper('YEARS', String(years), () => save({ years: Math.max(1, years - 1) }), () => save({ years: Math.min(60, years + 1) })),
      ], ctx.preview);
      body.append(info);
      const chartRoom = wide ? d.IW * 0.45 > d.fs * 6 : d.IH - headPx(d) - d.fs * 5 > d.fs * 2.4;
      if (chartRoom) {
        const y0 = new Date().getFullYear();
        const side = add(h('div', 'fn-ln-side'), add(h('div', 'fn-legend'), add(h('span', 'fn-lg a'), h('i'), h('span', null, 'paid in')), add(h('span', 'fn-lg b'), h('i'), h('span', null, 'growth'))));
        side.append(yearBars(r.yearly.map((x) => ({ a: x.paid, b: Math.max(0, x.bal - x.paid) })), 'grow', [String(y0 + 1), String(y0 + Math.ceil(years / 2)), String(y0 + years)]));
        body.append(side);
      }
      return add(c, body);
    },
  });

  // =============================================================== net worth

  W.define({
    id: 'fin-net-worth', name: 'Net worth', category: 'finance', icon: 'fa-solid fa-scale-balanced',
    desc: 'What you own minus what you owe, split by account, with the trend from the months you record.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'items', label: 'One per line: name amount (debts negative)', type: 'textarea', default: 'Current account 4200\nSavings 15000\nInvestments 38500\nPension 21000\nHome 240000\nCar 9000\nMortgage -168000\nCar loan -6500' },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'history', label: 'Recorded months (kept by the tile)', type: 'text', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-fin-net-worth');
      const { p, save } = persisted(ctx, 'worth');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const items = parseLimits(p.items, 16);
      if (!items.length) { top(c, 'NET WORTH'); return none(c, 'nothing listed', 'one per line: name amount'); }
      const example = isDefault(W.registry['fin-net-worth'], p, 'items');
      const assets = items.filter((x) => x.v > 0).reduce((a, x) => a + x.v, 0);
      const debts = -items.filter((x) => x.v < 0).reduce((a, x) => a + x.v, 0);
      const total = assets - debts;
      const now = new Date();
      const mk = monthKey(now);
      let hist = String(p.history || '').split(';').map((s) => s.split('=')).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k || '') && finite(Number(v))).map(([k, v]) => [k, Number(v)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const sampleMode = ctx.preview && !hist.length;
      if (sampleMode) hist = Array.from({ length: 8 }, (_, i) => { const dt = new Date(now.getFullYear(), now.getMonth() - 8 + i, 1); return [monthKey(dt), total * (0.9 + i * 0.012) + (i % 3) * total * 0.004]; });
      const before = hist.filter(([k]) => k < mk);
      const ref = before[before.length - 1];
      const hr = top(c, 'NET WORTH', null, sampleMode);
      if (ref) {
        const ch = total - ref[1];
        const [yy, mm] = ref[0].split('-').map(Number);
        hr.append(h('span', `meta ${ch >= 0 ? 'ok' : 'hot'}`, `${money(ch, cur, { dp: 0, sign: true, compact: true })} SINCE ${fdate(new Date(yy, mm - 1, 1), { month: 'short' }).toUpperCase().replace('.', '')}`));
      } else if (example) hr.append(h('span', 'meta', 'EXAMPLE · EDIT IN SETTINGS'));
      const wide = d.ratio > 2.1 && d.TW > 640;
      const body = h('div', `fn-nw${wide ? ' wide' : ''}`);
      const hero = h('div', 'fn-nw-hero');
      hero.append(h('div', `fn-nw-total${total < 0 ? ' hot' : ''}`, money(total, cur, { dp: 0, compact: d.IW < d.fs * 12 })));
      const mx = Math.max(assets, debts, 1);
      if (d.IH > d.fs * 4.4) {
        const ab = (label, v, cls) => add(h('div', `fn-nw-ab ${cls}`), h('span', 'fn-fk', label), meter(v / mx, cls), h('span', 'fn-nw-abv', money(v, cur, { dp: 0, compact: true })));
        hero.append(ab('OWN', assets, 'ok'), ab('OWE', debts, 'hot'));
      }
      const pts = [...hist.filter(([k]) => k !== mk).map(([, v]) => v), total];
      if (pts.length >= 2 && d.IH > d.fs * 6.4 && (wide || d.IH > d.fs * 9)) hero.append(chart(pts, { cls: `fn-nw-ch ${tone(pts[pts.length - 1] - pts[0])}` }));
      if (!ctx.preview && d.IH > d.fs * 5.4) {
        const recorded = hist.some(([k]) => k === mk);
        hero.append(button(`fn-chip${recorded ? '' : ' accent'} fn-nw-rec`, recorded ? `UPDATE ${fdate(now, { month: 'short' }).toUpperCase().replace('.', '')}` : `RECORD ${fdate(now, { month: 'short' }).toUpperCase().replace('.', '')}`, () => {
          const m = new Map(hist);
          m.set(mk, Math.round(total));
          save({ history: [...m].sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(-36).map(([k, v]) => `${k}=${Math.round(v)}`).join(';') });
        }));
      }
      body.append(hero);
      const rf = rowFont(d);
      const per = Math.floor((wide ? d.IH - headPx(d) : d.IH - headPx(d) - d.fs * 4.6) / (rf * 1.7));
      if (per >= 1) {
        const list = h('div', 'fn-nw-list');
        const mxi = Math.max(...items.map((x) => Math.abs(x.v)), 1);
        for (const x of items.slice().sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, per))
          list.append(add(h('div', 'fn-nw-row'), h('span', 'fn-nw-n', x.name), meter(Math.abs(x.v) / mxi, x.v < 0 ? 'hot' : 'ok'), h('span', `fn-nw-v${x.v < 0 ? ' hot' : ''}`, money(x.v, cur, { dp: 0, compact: Math.abs(x.v) >= 1e6 }))));
        body.append(list);
      }
      return add(c, body);
    },
  });

  // ============================================================ salary ticker

  const hm = (s, def) => { const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(s || '').trim()); return m ? clamp(Number(m[1]) * 60 + Number(m[2]), 0, 1440) : def; };
  function isWorkday(dt, days) { const w = dt.getDay(); return days >= 7 ? true : days === 6 ? w !== 0 : w !== 0 && w !== 6; }
  // What a salary has earned today, this week, month and year, by now.
  function earned(p, now) {
    const days = clamp(Number(p.days) || 5, 5, 7);
    const a = hm(p.start, 540), b0 = hm(p.end, 1020);
    const b = b0 > a ? b0 : a + 480;
    const hours = (b - a) / 60;
    const y = now.getFullYear();
    let workdays = 0;
    for (let dt = new Date(y, 0, 1); dt.getFullYear() === y; dt = addDays(dt, 1)) if (isWorkday(dt, days)) workdays++;
    const amt = Math.max(0, Number(p.salary) || 0);
    const yearly = p.period === 'month' ? amt * 12 : p.period === 'hour' ? amt * hours * workdays : amt;
    const perDay = yearly / Math.max(1, workdays);
    const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + now.getMilliseconds() / 60000;
    const work = isWorkday(now, days);
    const frac = work ? clamp((nowMin - a) / (b - a), 0, 1) : 0;
    const today = perDay * frac;
    const countBefore = (from) => { let n = 0; for (let dt = dayStart(from); dt < dayStart(now); dt = addDays(dt, 1)) if (isWorkday(dt, days)) n++; return n; };
    const week = countBefore(addDays(dayStart(now), -((now.getDay() + 6) % 7))) * perDay + today;
    const month = countBefore(new Date(y, now.getMonth(), 1)) * perDay + today;
    const year = countBefore(new Date(y, 0, 1)) * perDay + today;
    const st = !work ? 'off' : nowMin < a ? 'before' : nowMin >= b ? 'after' : 'working';
    return { today, week, month, year, frac, perDay, perHour: perDay / hours, yearly, st, left: b - nowMin, toStart: a - nowMin };
  }

  W.define({
    id: 'fin-salary', name: 'Salary ticker', category: 'finance', icon: 'fa-solid fa-sack-dollar',
    desc: 'Watch today’s pay add up by the second through your working hours, with this week, month and year so far.',
    size: { min: [3, 2], def: [5, 2], max: [12, 6] },
    props: [
      { key: 'salary', label: 'Salary (before tax)', type: 'number', default: 60000, min: 0, max: 1e9 },
      { key: 'period', label: 'Salary is', type: 'select', default: 'year', options: [['year', 'Per year'], ['month', 'Per month'], ['hour', 'Per hour']] },
      { key: 'currency', label: 'Currency', type: 'select', default: 'EUR', options: CURRENCY_OPTS },
      { key: 'start', label: 'Work starts (HH:MM)', type: 'text', default: '09:00' },
      { key: 'end', label: 'Work ends (HH:MM)', type: 'text', default: '17:00' },
      { key: 'days', label: 'Working days', type: 'select', default: '5', options: [['5', 'Monday to Friday'], ['6', 'Monday to Saturday'], ['7', 'Every day']] },
    ],
    earned,
    render(c, ctx) {
      c.classList.add('w-fin-salary');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const cur = curOf(p.currency);
      const e = earned(p, new Date());
      const stWord = { off: 'DAY OFF', before: `STARTS IN ${span(e.toStart).toUpperCase()}`, after: 'DAY DONE', working: `${span(e.left).toUpperCase()} TO GO` }[e.st];
      top(c, 'EARNED TODAY', stWord, false, e.st === 'after' ? 'ok' : '');
      const big = h('div', `fn-sal-big${e.st === 'working' ? ' live' : ''}`, money(e.today, cur, { dp: 2 }));
      c.append(big);
      if (e.st === 'working') {
        // Between the panel's once-a-second redraws, the cents keep moving.
        const id = setInterval(() => {
          if (!big.isConnected) { clearInterval(id); return; }
          big.textContent = money(earned(p, new Date()).today, cur, { dp: 2 });
        }, 100);
      }
      c.append(meter(e.frac, e.st === 'after' ? 'ok' : ''));
      const sub = add(h('div', 'fn-sal-sub'), h('span', null, `${money(e.perHour, cur, { dp: 2 })} an hour`), d.IW > d.fs * 14 ? h('span', 'dim', `${money(e.perDay, cur, { dp: 0 })} a day`) : null);
      c.append(sub);
      if (d.IH > d.fs * 6) {
        c.append(add(h('div', 'fn-facts row'),
          ...[['THIS WEEK', e.week], ['THIS MONTH', e.month], ['THIS YEAR', e.year]].map(([k, v]) => add(h('div', 'fn-fact'), h('span', 'fn-fk', k), h('span', 'fn-fv', money(v, cur, { dp: 0, compact: d.IW < d.fs * 18 }))))));
      }
      return c;
    },
  });

  // ============================================================== inflation

  function sampleCpi(cc) {
    const years = {};
    let v = 60;
    const r = rng(seedOf(cc));
    for (let y = 1990; y <= 2024; y++) { years[y] = Math.round(v * 100) / 100; v *= 1 + 0.012 + r() * 0.03 + (y === 2022 ? 0.05 : 0); }
    return { ok: true, country: cc, name: cc, first: 1990, last: 2024, years };
  }
  // Today's equivalent of an amount from an earlier year.
  function adjust(cpi, amount, year) {
    const y = clamp(Math.round(year), cpi.first, cpi.last);
    const a = cpi.years[y], b = cpi.years[cpi.last];
    if (!(a > 0 && b > 0)) return null;
    const ratio = b / a;
    const n = cpi.last - y;
    return { year: y, value: amount * ratio, change: (ratio - 1) * 100, avg: n > 0 ? (Math.pow(ratio, 1 / n) - 1) * 100 : 0 };
  }

  W.define({
    id: 'fin-inflation', name: 'Inflation calculator', category: 'finance', icon: 'fa-solid fa-scale-unbalanced',
    desc: 'What an amount from an earlier year is worth today, from a country’s consumer price index (World Bank).',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'amount', label: 'Amount', type: 'number', default: 100, min: 0, max: 1e12 },
      { key: 'year', label: 'In the year', type: 'number', default: 2000, min: 1960, max: 2100 },
      { key: 'country', label: 'Country (two letters: US, GB, DE, RO, …)', type: 'text', default: 'US' },
      { key: 'currency', label: 'Currency', type: 'select', default: 'USD', options: CURRENCY_OPTS },
    ],
    adjust,
    render(c, ctx) {
      c.classList.add('w-fin-inflation');
      const { p, save } = persisted(ctx, 'infl');
      const d = dims(ctx.tile);
      const cur = curOf(p.currency, 'USD');
      const cc = String(p.country || 'US').trim().toUpperCase().slice(0, 3);
      const amount = Math.max(0, Number(p.amount) || 0);
      withData(c, ctx, 'fin_cpi', { country: cc }, () => sampleCpi(cc), (f, sample) => {
        const r = adjust(f, amount, Number(p.year) || 2000);
        top(c, `INFLATION · ${cc}`, sample ? null : `CPI ${f.last}`, sample);
        if (!r) return none(c, 'no price index for that year');
        const body = h('div', 'fn-inf');
        add(body, add(h('div', 'fn-inf-from'), h('span', null, money(amount, cur, { dp: amount % 1 ? 2 : 0 })), h('span', 'dim', ` in ${r.year} is`)));
        add(body, add(h('div', 'fn-inf-to'), h('span', null, money(r.value, cur, { dp: r.value >= 1e5 ? 0 : 2, compact: d.IW < d.fs * 11 })), h('span', 'fn-inf-y', ` in ${f.last}`)));
        add(body, add(h('div', 'fn-inf-pct'), h('span', `fn-pill ${r.change > 0 ? 'down' : 'up'}`, `prices ${pct(r.change, Math.abs(r.change) >= 100 ? 0 : 1)}`), d.IW > d.fs * 13 ? h('span', 'dim', ` ${pct(r.avg, 1).replace('+', '')} a year`) : null));
        // Yearly inflation as bars; the years since the chosen one lit.
        const ys = Object.keys(f.years).map(Number).sort((a, b) => a - b);
        const rates = [];
        for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] === 1) rates.push([ys[i], (f.years[ys[i]] / f.years[ys[i - 1]] - 1) * 100]);
        const room = d.IH - headPx(d) - d.fs * 4.3;
        if (room > d.fs * 1.8 && rates.length > 2) {
          const nb = clamp(Math.floor(d.IW / (d.fs * 0.85)), 8, 40);
          const shown = rates.slice(-nb);
          const mx = Math.max(...shown.map(([, v]) => Math.abs(v)), 1);
          const bars = h('div', 'fn-inf-bars');
          for (const [y, v] of shown) {
            const col = h('span', `fn-inf-col${y > r.year ? ' on' : ''}${v < 0 ? ' neg' : ''}`);
            const b = h('span', 'fn-inf-b');
            b.style.height = `${Math.max(2, (Math.abs(v) / mx) * 100).toFixed(1)}%`;
            col.append(b);
            bars.append(col);
          }
          body.append(bars, add(h('div', 'fn-axis'), h('span', null, String(shown[0][0])), h('span', null, `yearly inflation · max ${pct(Math.max(...shown.map(([, v]) => v)), 1).replace('+', '')}`), h('span', null, String(shown[shown.length - 1][0]))));
        }
        if (!ctx.preview && d.IH > d.fs * 7.5 && d.IW > d.fs * 12)
          body.append(add(h('div', 'fn-steps'), stepper('YEAR', String(r.year), () => save({ year: Math.max(f.first, r.year - 1) }), () => save({ year: Math.min(f.last, r.year + 1) }))));
        return add(c, body);
      });
    },
  });

  // ========================================================== payday countdown

  // Saturday/Sunday moved to the Friday before or the Monday after.
  function shiftWeekend(dt, mode) {
    const w = dt.getDay();
    if (mode === 'same' || (w !== 0 && w !== 6)) return dt;
    if (mode === 'after') return addDays(dt, w === 6 ? 2 : 1);
    return addDays(dt, w === 6 ? -1 : -2);
  }
  // The paydays around today: the last one before and the next on or after.
  function paydays(p, now) {
    const t = dayStart(now);
    const rule = p.rule || 'monthly';
    if (rule === 'weekly' || rule === 'biweekly') {
      const per = rule === 'weekly' ? 7 : 14;
      const a = parseDate(p.anchor) || new Date(2026, 0, 2);
      const k = Math.ceil(daysBetween(a, t) / per);
      const next = addDays(a, k * per);
      return { prev: addDays(next, -per), next };
    }
    const at = (y, m) => {
      if (rule === 'last') return shiftWeekend(new Date(y, m, daysIn(y, m)), 'before');
      const dd = clamp(Number(p.day) || 25, 1, 31);
      return shiftWeekend(new Date(y, m, Math.min(dd, daysIn(y, m))), p.weekend);
    };
    for (let k = -1; k < 3; k++) {
      const y = t.getFullYear() + Math.floor((t.getMonth() + k) / 12), m = ((t.getMonth() + k) % 12 + 12) % 12;
      const dt = at(y, m);
      if (dt >= t) {
        const py = m === 0 ? y - 1 : y, pm = (m + 11) % 12;
        return { prev: at(py, pm), next: dt };
      }
    }
    return { prev: t, next: t };
  }
  function workingDays(a, b) { let n = 0; for (let dt = addDays(dayStart(a), 1); dt <= b; dt = addDays(dt, 1)) if (dt.getDay() !== 0 && dt.getDay() !== 6) n++; return n; }

  W.define({
    id: 'fin-payday', name: 'Payday countdown', category: 'finance', icon: 'fa-solid fa-calendar-check',
    desc: 'Days until the next payday, moved off weekends, how far through the pay period you are, and other money dates.',
    size: { min: [2, 2], def: [4, 2], max: [10, 6] },
    props: [
      { key: 'label', label: 'Name', type: 'text', default: 'Payday' },
      { key: 'rule', label: 'Paid', type: 'select', default: 'monthly', options: [['monthly', 'On a day of the month'], ['last', 'On the last working day'], ['biweekly', 'Every two weeks'], ['weekly', 'Every week']] },
      { key: 'day', label: 'Day of the month', type: 'number', default: 25, min: 1, max: 31 },
      { key: 'weekend', label: 'When it falls on a weekend', type: 'select', default: 'before', options: [['before', 'Paid the Friday before'], ['after', 'Paid the Monday after'], ['same', 'Same day']] },
      { key: 'anchor', label: 'A past payday (YYYY-MM-DD), for weekly pay', type: 'text', default: '2026-01-02' },
      { key: 'dates', label: 'Other dates, one per line: name YYYY-MM-DD', type: 'textarea', default: 'Tax return due 2027-05-25\nAnnual bonus 2027-03-31' },
    ],
    paydays,
    render(c, ctx) {
      c.classList.add('w-fin-payday');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const now = new Date();
      const { prev, next } = paydays(p, now);
      const days = daysBetween(now, next);
      const frac = clamp(daysBetween(prev, now) / Math.max(1, daysBetween(prev, next)), 0, 1);
      top(c, String(p.label || 'PAYDAY').toUpperCase(), days === 0 ? null : shortDate(next).toUpperCase(), false);
      const hero = h('div', `fn-pd-hero${days === 0 ? ' today' : ''}`);
      if (days === 0) hero.append(h('span', 'fn-pd-n', 'Today'));
      else add(hero, h('span', 'fn-pd-n', String(days)), add(h('span', 'fn-pd-u'), h('span', null, days === 1 ? 'day' : 'days'), d.IW > d.fs * 8 && d.IH > d.fs * 4.8 ? h('span', 'dim', `${workingDays(now, next)} working`) : null));
      c.append(hero);
      c.append(meter(frac, days === 0 ? 'ok' : ''));
      const extra = [];
      for (const l of lines(p.dates, 8)) {
        const m = /^(.*?)\s+(\d{4}-\d{1,2}-\d{1,2})$/.exec(l);
        const dt = m && parseDate(m[2]);
        if (dt && daysBetween(now, dt) >= 0) extra.push({ name: m[1].slice(0, 40), dt, n: daysBetween(now, dt) });
      }
      extra.sort((a, b) => a.n - b.n);
      const rf = rowFont(d);
      const per = Math.floor((d.IH - headPx(d) - d.fs * 3.4) / (rf * 1.7));
      if (per >= 1 && extra.length) {
        const list = h('div', 'fn-pd-list');
        for (const x of extra.slice(0, per)) list.append(add(h('div', 'fn-pd-row'), h('span', 'fn-pd-name', x.name), h('span', 'fn-pd-when', d.IW > d.fs * 12 ? `${fdate(x.dt, { day: 'numeric', month: 'short' })} · ${x.n} d` : `${x.n} d`)));
        c.append(list);
      }
      return c;
    },
  });

  // For the tests.
  W.finance = { money, pct, num, amountOf, parseHoldings, valuePortfolio, amortize, compound, parseBills, nextDue, perMonth, parseSpent, spentText, parseDays, earned, paydays, exchangeStatus, adjust, editNum, symList };
})(typeof window !== 'undefined' ? window : globalThis);
