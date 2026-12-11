// Xenon-Edge: web feeds for dashboard widgets (currency, crypto, air quality,
// sun times, GitHub, Hacker News, on this day, jokes, NASA picture, ping).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The panel window may not touch the network (its content policy), so the main
// process fetches on its behalf. Only the named feeds below exist: a widget
// passes a feed name and a few checked parameters, never a URL. Answers are
// small, cached per feed and parameters, and never carry the user's data out
// except the words they typed into the widget (a city, a repository name).
'use strict';

const TTL = {
  currency: 60, crypto: 5, air: 30, sun: 180, github: 30, hn: 15, onthisday: 360, joke: 30, apod: 360, ping: 1,
}; // minutes

const clean = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const word = (v, max = 40) => clean(v, max).replace(/[^A-Za-z0-9 ._,-]/g, '');

async function getJson(url, headers, ms = 8000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Xenon-Edge dashboard', ...(headers || {}) } });
  if (!r.ok) throw new Error(`the service answered ${r.status}`);
  return r.json();
}

async function geocode(city) {
  const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`);
  const place = geo.results && geo.results[0];
  if (!place) throw new Error(`no place called “${city}”`);
  return place;
}

const FEEDS = {
  async currency(p) {
    const base = word(p.base, 3).toUpperCase() || 'EUR';
    const to = clean(p.to, 60).toUpperCase().split(/[\s,]+/).filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 8);
    if (!to.length) throw new Error('list one or more currency codes');
    const d = await getJson(`https://api.frankfurter.app/latest?from=${base}&to=${to.join(',')}`);
    return { base: d.base, date: d.date, rates: d.rates };
  },
  async crypto(p) {
    const ids = clean(p.coins, 120).toLowerCase().split(/[\s,]+/).filter((c) => /^[a-z0-9-]{2,40}$/.test(c)).slice(0, 6);
    const vs = word(p.vs, 4).toLowerCase() || 'usd';
    if (!ids.length) throw new Error('list one or more coins (bitcoin, ethereum, …)');
    const d = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=${vs}&include_24hr_change=true`);
    return { vs, coins: ids.filter((id) => d[id]).map((id) => ({ id, price: d[id][vs], change: d[id][`${vs}_24h_change`] })) };
  },
  async air(p) {
    const place = await geocode(word(p.city) || 'Bucharest');
    const d = await getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}&current=european_aqi,us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto`);
    return { place: [place.name, place.country_code].filter(Boolean).join(', '), ...d.current };
  },
  async sun(p) {
    const place = await geocode(word(p.city) || 'Bucharest');
    const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=sunrise,sunset,daylight_duration,uv_index_max&timezone=auto&forecast_days=2`);
    return {
      place: [place.name, place.country_code].filter(Boolean).join(', '), utcOffset: d.utc_offset_seconds,
      days: (d.daily.time || []).map((date, i) => ({ date, sunrise: d.daily.sunrise[i], sunset: d.daily.sunset[i], daylight: d.daily.daylight_duration[i], uv: d.daily.uv_index_max[i] })),
    };
  },
  async github(p) {
    const repo = clean(p.repo, 100);
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('write the repository as owner/name');
    const d = await getJson(`https://api.github.com/repos/${repo}`, { Accept: 'application/vnd.github+json' });
    return { name: d.full_name, desc: d.description, stars: d.stargazers_count, forks: d.forks_count, issues: d.open_issues_count, watchers: d.subscribers_count, lang: d.language, pushed: d.pushed_at };
  },
  async hn(p) {
    const n = Math.max(1, Math.min(10, Number(p.count) || 6));
    const ids = (await getJson('https://hacker-news.firebaseio.com/v0/topstories.json')).slice(0, n);
    const items = await Promise.all(ids.map((id) => getJson(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).catch(() => null)));
    return { items: items.filter(Boolean).map((i) => ({ title: i.title, score: i.score, comments: i.descendants || 0, by: i.by })) };
  },
  async onthisday() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const r = await getJson(`https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/selected/${mm}/${dd}`);
    return { events: (r.selected || []).slice(0, 12).map((e) => ({ year: e.year, text: e.text })) };
  },
  async joke() {
    const r = await getJson('https://icanhazdadjoke.com/', { Accept: 'application/json' });
    return { text: r.joke };
  },
  // NASA's picture of the day; its shared demo key is often over quota, so
  // Wikimedia Commons' picture of the day stands in when NASA does not answer.
  async apod() {
    try {
      const r = await getJson('https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY', null, 12000);
      if (r.media_type === 'image') {
        const image = await inlineImage(r.url);
        if (image) return { title: r.title, date: r.date, image, copyright: (r.copyright || '').trim(), source: 'NASA' };
      }
    } catch { /* fall through to Commons */ }
    const d = new Date();
    const ymd = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
    const f = await getJson(`https://api.wikimedia.org/feed/v1/wikipedia/en/featured/${ymd}`);
    const im = f.image || {};
    const src = (im.thumbnail && im.thumbnail.source) || (im.image && im.image.source) || '';
    const image = await inlineImage(src);
    if (!image) throw new Error('no picture today');
    const title = String((im.description && im.description.text) || im.title || 'Picture of the day').replace(/<[^>]*>/g, '').replace(/^File:/, '').slice(0, 200);
    const artist = String((im.artist && im.artist.text) || '').replace(/<[^>]*>/g, '').trim().slice(0, 80);
    return { title, date: ymd.replace(/\//g, '-'), image, copyright: artist, source: 'Wikimedia Commons' };
  },
  async ping(p) {
    const host = clean(p.host, 80).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(host)) throw new Error('write a host name, e.g. github.com');
    const t0 = Date.now();
    try {
      const r = await fetch(`https://${host}/`, { method: 'HEAD', signal: AbortSignal.timeout(5000), redirect: 'manual' });
      return { host, ms: Date.now() - t0, up: true, status: r.status };
    } catch (err) {
      return { host, ms: -1, up: false, error: err.name === 'TimeoutError' ? 'no answer in 5 s' : 'unreachable' };
    }
  },
};

async function inlineImage(url) {
  if (!/^https:\/\//.test(url || '')) return '';
  const img = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Xenon-Edge dashboard' } });
  const type = (img.headers.get('content-type') || '').split(';')[0];
  const buf = Buffer.from(await img.arrayBuffer());
  return img.ok && /^image\/(jpeg|png|gif|webp)$/.test(type) && buf.length < 6 * 1024 * 1024 ? `data:${type};base64,${buf.toString('base64')}` : '';
}

// More feeds live in feeds-*.js next to this file, one module per group of
// widgets, each exporting { FEEDS, TTL }; each name must be new.
for (const f of require('fs').readdirSync(__dirname).filter((n) => /^feeds-[a-z0-9-]+\.js$/.test(n)).sort()) {
  const EXTRA = require(`./${f}`);
  for (const [k, fn] of Object.entries(EXTRA.FEEDS || {})) { if (!FEEDS[k]) { FEEDS[k] = fn; TTL[k] = (EXTRA.TTL || {})[k] || 30; } }
}

const memo = new Map();
async function feed(name, params) {
  const fn = FEEDS[name];
  if (!fn) return { ok: false, error: 'unknown feed' };
  const p = params && typeof params === 'object' ? params : {};
  const key = `${name}|${JSON.stringify(p)}`.slice(0, 4000);
  // A tile may ask for its own refresh time (_ttlSec, at least 5 s).
  const ttl = p._ttlSec >= 5 ? Math.min(86400, p._ttlSec) * 1000 : TTL[name] * 60 * 1000;
  const hit = memo.get(key);
  // A failure is kept for a minute only: an offline start must not leave a
  // tile showing an error for its feed's whole refresh time (12 h for some).
  if (hit && Date.now() - hit.at < (hit.value.ok ? ttl : Math.min(ttl, 60 * 1000))) return hit.value;
  let value;
  try { value = { ok: true, at: Date.now(), ...(await fn(p)) }; } catch (err) {
    value = { ok: false, error: err.name === 'TimeoutError' ? 'the service did not answer' : err.message };
  }
  if (memo.size > 200) memo.clear();
  memo.set(key, { at: Date.now(), value });
  return value;
}

module.exports = { feed, FEEDS: Object.keys(FEEDS), TTL };
