// Xenon-Edge: web feeds for the Finance & markets widgets (widgets-finance.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keyless public sources only, every host fixed here:
//   Yahoo Finance chart API  quotes, indices, ETFs, futures, history
//   Frankfurter (ECB)        currency conversion of those quotes
//   CoinGecko                crypto market movers
//   gold-api.com             spot metal prices, when Yahoo does not answer
//   World Bank               consumer price index, for the inflation calculator
// A widget passes checked words (ticker symbols, a currency, a country code),
// never a URL. Errors are thrown as sentences a person can read.
'use strict';

const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) Xenon-Edge dashboard', Accept: 'application/json' };
const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);

async function getJson(url, ms = 10000, who = 'the service') {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: UA });
  if (r.status === 429 || r.status === 403) throw new Error(`rate limited by ${who}; it will retry later`);
  if (r.status === 404) { const e = new Error('not found'); e.notFound = true; throw e; }
  if (!r.ok) throw new Error(`${who} answered ${r.status}`);
  return r.json();
}

// ------------------------------------------------------------------- checks

// A ticker as Yahoo writes it: AAPL, VWCE.DE, ^GSPC, GC=F, BTC-USD, EURUSD=X.
const SYMBOL = /^[A-Z0-9^][A-Z0-9.=^-]{0,19}$/;
function symbolsOf(v, max = 12) {
  const raw = clip(v, 400).toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const bad = raw.find((s) => !SYMBOL.test(s) || s.includes('..'));
  if (bad) throw new Error(`“${bad.slice(0, 20)}” is not a ticker; write symbols like AAPL, VWCE.DE, ^GSPC or GC=F`);
  const out = [...new Set(raw)].slice(0, max);
  if (!out.length) throw new Error('list one or more ticker symbols, e.g. AAPL, MSFT, ^GSPC');
  return out;
}
function currencyOf(v, def) {
  const c = clip(v, 12).toUpperCase() || def;
  if (!/^[A-Z]{3}$/.test(c)) throw new Error('write a three-letter currency code, e.g. EUR or USD');
  return c;
}
// Range -> Yahoo interval. Small answers: at most ~130 points per symbol.
const RANGES = { '1d': '5m', '5d': '30m', '1mo': '1d', '3mo': '1d', '6mo': '1d', ytd: '1d', '1y': '1d', '5y': '1wk', max: '1mo' };
function rangeOf(v) {
  const r = clip(v, 12).toLowerCase() || '1d';
  if (!RANGES[r]) throw new Error(`pick a range: ${Object.keys(RANGES).join(', ')}`);
  return r;
}

// Evenly thinned to at most n points, keeping the last one.
function thin(a, n) {
  if (a.length <= n) return a;
  const out = [];
  const step = (a.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(a[Math.round(i * step)]);
  return out;
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v, dp = 6) => (v === null ? null : Math.round(v * 10 ** dp) / 10 ** dp);

// Quotes in minor units (London's pence, Johannesburg's cents) in major units.
const MINOR = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };

// --------------------------------------------------------------- Yahoo chart

async function chartOne(symbol, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${RANGES[range]}&includePrePost=false`;
  try {
    const d = await getJson(url, 10000, 'Yahoo Finance');
    const res = d && d.chart && d.chart.result && d.chart.result[0];
    if (!res || !res.meta) throw new Error('no data for this symbol');
    const m = res.meta;
    const [cur, div] = MINOR[m.currency] || [clip(m.currency, 3).toUpperCase() || '', 1];
    const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
    const ts = res.timestamp || [];
    const pairs = [];
    (q.close || []).forEach((c, i) => { if (num(c) !== null && ts[i]) pairs.push([ts[i] * 1000, c / div]); });
    const price = num(m.regularMarketPrice) !== null ? m.regularMarketPrice / div : (pairs.length ? pairs[pairs.length - 1][1] : null);
    if (price === null) throw new Error('no price for this symbol');
    // The day's change: Yahoo's own when given, else from the previous close.
    let prev = num(m.previousClose);
    if (prev === null && range === '1d') prev = num(m.chartPreviousClose);
    if (prev !== null) prev /= div;
    let change = num(m.fulldayChange) !== null && num(m.regularMarketChangePercent) !== null ? m.fulldayChange / div : null;
    let pct = change !== null ? m.regularMarketChangePercent : null;
    if (change === null && prev) { change = price - prev; pct = (change / prev) * 100; }
    if (prev === null && change !== null) prev = price - change;
    const reg = m.currentTradingPeriod && m.currentTradingPeriod.regular;
    const now = Date.now() / 1000;
    const kept = thin(pairs, 130);
    const first = pairs.length ? pairs[0][1] : null;
    const base = range === '1d' ? prev : (num(m.chartPreviousClose) !== null && range !== 'max' ? m.chartPreviousClose / div : first);
    return {
      symbol,
      name: clip(m.shortName || m.longName || symbol, 60),
      long: clip(m.longName || m.shortName || symbol, 90),
      currency: cur,
      exchange: clip(m.fullExchangeName || m.exchangeName, 30),
      type: clip(m.instrumentType, 20),
      tz: clip(m.exchangeTimezoneName, 40),
      price: round(price), prev: round(prev), change: round(change), pct: round(pct, 4),
      rangeBase: round(base), rangePct: base ? round(((price - base) / base) * 100, 4) : null,
      dayHigh: round(num(m.regularMarketDayHigh) !== null ? m.regularMarketDayHigh / div : null),
      dayLow: round(num(m.regularMarketDayLow) !== null ? m.regularMarketDayLow / div : null),
      hi52: round(num(m.fiftyTwoWeekHigh) !== null ? m.fiftyTwoWeekHigh / div : null),
      lo52: round(num(m.fiftyTwoWeekLow) !== null ? m.fiftyTwoWeekLow / div : null),
      time: num(m.regularMarketTime) ? m.regularMarketTime * 1000 : 0,
      open: !!(reg && now >= reg.start && now < reg.end),
      closesAt: reg && now < reg.end ? reg.end * 1000 : 0,
      points: kept.map((p) => round(p[1])),
      times: kept.map((p) => p[0]),
    };
  } catch (err) {
    return { symbol, error: err.name === 'TimeoutError' ? 'no answer' : err.notFound ? 'unknown symbol' : err.message };
  }
}

// How many units of `base` one unit of each currency is worth (Frankfurter).
async function fxTo(base, currencies) {
  const want = [...new Set(currencies.filter((c) => /^[A-Z]{3}$/.test(c) && c !== base))];
  const fx = { [base]: 1 };
  if (!want.length) return fx;
  try {
    const d = await getJson(`https://api.frankfurter.app/latest?from=${base}&to=${want.join(',')}`, 8000, 'the exchange-rate service');
    for (const [c, r] of Object.entries(d.rates || {})) if (r > 0) fx[c] = 1 / r;
  } catch { /* the caller shows what could not be converted */ }
  return fx;
}

const FEEDS = {
  // Quotes and history for up to 12 symbols; with fx, conversion rates to it.
  async fin_quotes(p) {
    const symbols = symbolsOf(p.symbols);
    const range = rangeOf(p.range);
    const items = await Promise.all(symbols.map((s) => chartOne(s, range)));
    if (items.every((i) => i.error)) {
      const e = items[0].error;
      throw new Error(items.length === 1 && e === 'unknown symbol' ? `Yahoo Finance does not know ${symbols[0]}` : e);
    }
    const out = { range, items };
    if (p.fx) {
      const base = currencyOf(p.fx, 'EUR');
      out.base = base;
      out.fx = await fxTo(base, items.map((i) => i.currency || ''));
    }
    return out;
  },

  // CoinGecko: the top coins by market value, for gainers and losers.
  async fin_crypto(p) {
    const vs = clip(p.vs, 12).toLowerCase() || 'usd';
    if (!/^[a-z]{3,4}$/.test(vs)) throw new Error('write a currency like usd, eur or gbp');
    const top = [50, 100, 250].includes(Number(p.top)) ? Number(p.top) : 100;
    const d = await getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=${vs}&order=market_cap_desc&per_page=${top}&page=1&sparkline=true&price_change_percentage=1h,24h,7d`, 12000, 'CoinGecko');
    if (!Array.isArray(d) || !d.length) throw new Error('CoinGecko sent no coins');
    const coins = d.filter((c) => c && num(c.current_price) !== null).map((c) => ({
      id: clip(c.id, 40), symbol: clip(c.symbol, 10).toUpperCase(), name: clip(c.name, 40), rank: c.market_cap_rank || 0,
      price: c.current_price, cap: num(c.market_cap) || 0,
      h1: num(c.price_change_percentage_1h_in_currency), h24: num(c.price_change_percentage_24h_in_currency),
      d7: num(c.price_change_percentage_7d_in_currency),
      spark: thin(((c.sparkline_in_7d && c.sparkline_in_7d.price) || []).filter((v) => num(v) !== null), 42).map((v) => round(v, 8)),
    }));
    return { vs: vs.toUpperCase(), coins };
  },

  // Gold, silver, platinum, palladium per troy ounce, in a chosen currency.
  async fin_metals(p) {
    const cur = currencyOf(p.currency, 'USD');
    const range = ['5d', '1mo', '6mo', '1y'].includes(clip(p.range, 4)) ? clip(p.range, 4) : '1mo';
    const MET = [['XAU', 'Gold', 'GC=F'], ['XAG', 'Silver', 'SI=F'], ['XPT', 'Platinum', 'PL=F'], ['XPD', 'Palladium', 'PA=F']];
    let items = await Promise.all(MET.map(async ([code, name, sym]) => {
      const q = await chartOne(sym, range);
      return q.error ? { code, name, error: q.error } : { code, name, price: q.price, change: q.change, pct: q.pct, points: q.points, time: q.time, rangePct: q.rangePct, open: q.open };
    }));
    let source = 'COMEX futures';
    if (items.every((i) => i.error)) {
      // Spot prices only (no change, no history) from gold-api.com.
      items = await Promise.all(MET.map(async ([code, name]) => {
        try {
          const d = await getJson(`https://api.gold-api.com/price/${code}`, 8000, 'gold-api.com');
          if (!(num(d.price) > 0)) throw new Error('no price');
          return { code, name, price: d.price, change: null, pct: null, points: [], time: Date.parse(d.updatedAt) || Date.now() };
        } catch (err) { return { code, name, error: err.message }; }
      }));
      if (items.every((i) => i.error)) throw new Error('no metal prices right now (offline?)');
      source = 'spot';
    }
    const rate = cur === 'USD' ? 1 : (await fxTo('USD', [cur]))[cur];
    if (!(rate > 0)) throw new Error(`no exchange rate for ${cur}`);
    const k = 1 / rate;   // currency units per dollar
    for (const it of items) {
      if (it.error) continue;
      it.price = round(it.price * k);
      if (it.change !== null) it.change = round(it.change * k);
      it.points = (it.points || []).map((v) => round(v * k));
    }
    return { currency: cur, range, source, items };
  },

  // World Bank: a country's consumer price index by year (2010 = 100).
  async fin_cpi(p) {
    const cc = clip(p.country, 12).toUpperCase();
    if (!/^[A-Z]{2,3}$/.test(cc)) throw new Error('write a country code, e.g. US, RO, DE, GB');
    const d = await getJson(`https://api.worldbank.org/v2/country/${cc}/indicator/FP.CPI.TOTL?format=json&per_page=100&date=1960:2100`, 15000, 'the World Bank');
    if (!Array.isArray(d) || !Array.isArray(d[1])) throw new Error(`no price index for ${cc}`);
    const years = {};
    for (const r of d[1]) if (num(r.value) > 0 && /^\d{4}$/.test(r.date)) years[r.date] = round(r.value, 4);
    const ys = Object.keys(years).sort();
    if (ys.length < 2) throw new Error(`no price index for ${cc}`);
    const c = d[1][0].country || {};
    return { country: cc, name: clip(c.value, 60) || cc, first: Number(ys[0]), last: Number(ys[ys.length - 1]), years };
  },
};

const TTL = { fin_quotes: 5, fin_crypto: 10, fin_metals: 15, fin_cpi: 1440 }; // minutes

module.exports = { FEEDS, TTL, _symbolsOf: symbolsOf, _thin: thin };
