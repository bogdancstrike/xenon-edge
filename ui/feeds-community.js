// Feeds for widgets-community.js: the art gallery and the speed test.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Hosts are fixed here; a widget only passes checked words (a theme, a slot
// number, a run counter). Nothing about the user is sent.
'use strict';

const UA = { 'User-Agent': 'Xenon-Edge dashboard' };

async function getJson(url, headers, ms = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { ...UA, ...(headers || {}) } });
  if (r.status === 403 || r.status === 429) throw new Error('rate limited by the service; it will retry later');
  if (!r.ok) throw new Error(`the service answered ${r.status}`);
  return r.json();
}

async function inlineImage(url, headers) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { ...UA, ...(headers || {}) } });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type) || buf.length > 6 * 1024 * 1024) return '';
  return `data:${type};base64,${buf.toString('base64')}`;
}

// ------------------------------------------------------------ art gallery
// The Art Institute of Chicago's open API: public-domain works only. The
// tile asks for a slot (it changes every N minutes); the slot picks one
// work, the same one for everyone at that moment, so nothing is tracked.
const AIC = 'https://api.artic.edu/api/v1/artworks/search';
const AIC_IMG = { 'AIC-User-Agent': 'xenon-edge (https://github.com/bogdancstrike/xenon-edge)' };
// [search words, artwork type, place (or ''), how many top matches stay on
// topic]. Without the type the results drift to coins, furniture and textiles.
const THEMES = {
  paintings: ['painting', 'Painting', '', 180], impressionism: ['impressionism', 'Painting', '', 120],
  landscapes: ['landscape', 'Painting', '', 90], portraits: ['portrait', 'Painting', '', 90],
  japan: ['ukiyo-e landscape', 'Print', 'Japan', 36], sea: ['sea', 'Painting', '', 36],
  flowers: ['flowers', 'Painting', '', 36], cities: ['city street', 'Painting', '', 30],
  animals: ['animals', 'Painting', '', 30], night: ['night', 'Painting', '', 36],
};
const must = (i, kind, field, value) => `&query%5Bbool%5D%5Bmust%5D%5B${i}%5D%5B${kind}%5D%5B${field}%5D=${encodeURIComponent(value)}`;

function hash(n) {
  let x = (Number(n) | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

async function artwork(p) {
  const theme = THEMES[p.theme] ? p.theme : 'paintings';
  const slot = Math.max(0, Math.floor(Number(p.slot) || 0));
  const fields = 'id,title,artist_title,date_display,image_id,place_of_origin,medium_display';
  // The top matches by relevance are the recognisable works; a slot picks
  // one page of three, and the next one is tried if one has no image.
  const [q, type, place, depth] = THEMES[theme];
  const page = (hash(slot) % Math.ceil(depth / 3)) + 1;
  const url = `${AIC}?q=${encodeURIComponent(q)}${must(0, 'term', 'is_public_domain', 'true')}${must(1, 'exists', 'field', 'image_id')}`
    + `${must(2, 'match', 'artwork_type_title', type)}${place ? must(3, 'match', 'place_of_origin', place) : ''}&fields=${fields}&limit=3&page=${page}`;
  const r = await getJson(url);
  for (const a of (r.data || []).filter((x) => x && x.image_id)) {
    const image = await inlineImage(`https://www.artic.edu/iiif/2/${encodeURIComponent(a.image_id)}/full/843,/0/default.jpg`, AIC_IMG);
    if (!image) continue;
    return {
      title: String(a.title || 'Untitled').slice(0, 160),
      artist: String(a.artist_title || 'Unknown artist').slice(0, 100),
      date: String(a.date_display || '').slice(0, 60),
      place: String(a.place_of_origin || '').slice(0, 60),
      medium: String(a.medium_display || '').slice(0, 120),
      image,
      link: `https://www.artic.edu/artworks/${Number(a.id) || 0}`,
      source: 'Art Institute of Chicago',
    };
  }
  throw new Error('no picture this time; it will try another');
}

// -------------------------------------------------------------- speed test
// Cloudflare's speed endpoints: 10 tiny requests for latency, jitter and
// loss, then a timed download and upload. Only runs when the tile asks
// (a tap, or its own schedule), never on its own at start-up.
const CF = 'https://speed.cloudflare.com';

function stats(times) {
  const ok = times.filter((t) => t >= 0);
  if (!ok.length) return { ping: -1, jitter: -1 };
  const sorted = [...ok].sort((a, b) => a - b);
  const ping = sorted[Math.floor(sorted.length / 2)];
  let j = 0;
  for (let i = 1; i < ok.length; i++) j += Math.abs(ok[i] - ok[i - 1]);
  return { ping, jitter: ok.length > 1 ? j / (ok.length - 1) : 0 };
}

function tcpRtt(timing) {
  const m = /cfL4;[^,]*?[?&]rtt=(\d+)/.exec(String(timing || ''));
  return m ? Number(m[1]) / 1000 : -1;
}

async function timed(fn) {
  const t0 = performance.now();
  try { await fn(); return performance.now() - t0; } catch { return -1; }
}

async function speedtest(p) {
  if (!(Number(p.run) > 0)) throw new Error('not started');
  // The first request also opens the connection (DNS, TLS): a warm-up,
  // not counted.
  // Cloudflare reports the connection's TCP round trip (cfL4 rtt, in µs):
  // the network's own latency, without the server's think time. When that
  // header is missing, the whole request's time stands in.
  const lat = [];
  let colo = '';
  for (let i = 0; i < 11; i++) {
    let rtt = -1;
    const ms = await timed(async () => {
      const r = await fetch(`${CF}/__down?bytes=0`, { signal: AbortSignal.timeout(2000), headers: UA, cache: 'no-store' });
      await r.arrayBuffer();
      if (!r.ok) throw new Error('bad');
      rtt = tcpRtt(r.headers.get('server-timing'));
      colo = colo || String(r.headers.get('cf-meta-colo') || '').replace(/[^A-Z]/g, '').slice(0, 4);
    });
    lat.push(ms < 0 ? -1 : rtt >= 0 ? rtt : ms);
  }
  lat.shift();
  const { ping, jitter } = stats(lat);
  const loss = lat.filter((t) => t < 0).length / lat.length;
  if (loss === 1) throw new Error('the test server did not answer');
  // Download: grow the size until one transfer takes about a second.
  let down = -1;
  for (const bytes of [1e6, 1e7, 2.5e7]) {
    const ms = await timed(async () => {
      const r = await fetch(`${CF}/__down?bytes=${bytes}`, { signal: AbortSignal.timeout(12000), headers: UA, cache: 'no-store' });
      await r.arrayBuffer();
    });
    if (ms > 0) down = (bytes * 8) / (ms / 1000) / 1e6;
    if (ms < 0 || ms > 900) break;
  }
  let up = -1;
  for (const bytes of [5e5, 5e6, 1e7]) {
    const body = Buffer.alloc(bytes, 120);
    const ms = await timed(async () => {
      const r = await fetch(`${CF}/__up`, { method: 'POST', body, signal: AbortSignal.timeout(12000), headers: { ...UA, 'Content-Type': 'application/octet-stream' } });
      await r.arrayBuffer();
    });
    if (ms > 0) up = (bytes * 8) / (ms / 1000) / 1e6;
    if (ms < 0 || ms > 900) break;
  }
  return { ping: Math.round(ping * 10) / 10, jitter: Math.round(jitter * 10) / 10, loss, down, up, at: Date.now(), server: colo ? `Cloudflare ${colo}` : 'Cloudflare' };
}

module.exports = {
  FEEDS: { artwork, speedtest },
  // A tile names its own refresh with _ttlSec; these are the fallbacks.
  TTL: { artwork: 60, speedtest: 1440 },
  _test: { stats, hash, tcpRtt, THEMES },
};
