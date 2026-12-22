// Xenon-Edge: the requests the web feeds make.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// One place for the time limit, the words for a refusal, the check of a
// picture and the search for a city. client(defaults) gives a feed file its
// own headers and time limit; every call can set its own.
'use strict';
const AGENT = 'Xenon-Edge dashboard';
const IMAGE = /^image\/(jpeg|png|gif|webp)$/;

// What a tile says when the service refuses. who: its name, when known.
function refusal(status, who) {
  const name = who || 'the service';
  if (status === 429 || status === 403) return `rate limited by ${name}; it will retry later`;
  if (status === 404) return who ? `${who} has nothing under that name (404)` : 'not found';
  if (status === 401) return 'not public (it needs a sign-in)';
  return `${name} answered ${status}`;
}

const places = new Map();

function client(defaults = {}) {
  async function request(url, o) {
    const r = await fetch(url, { signal: AbortSignal.timeout(o.ms || defaults.ms || 10000), headers: { 'User-Agent': AGENT, ...defaults.headers, ...o.headers } });
    if (!r.ok) throw Object.assign(new Error(refusal(r.status, o.who)), { status: r.status, notFound: r.status === 404 });
    return r;
  }
  const getJson = async (url, o = {}) => (await request(url, o)).json();
  async function getText(url, o = {}) {
    const buf = Buffer.from(await (await request(url, o)).arrayBuffer());
    if (buf.length > (o.max || 6 * 1024 * 1024)) throw new Error(`${o.who || 'the site'} sent more than the widget reads`);
    return buf.toString('utf8');
  }
  // A picture as a data: address, or '' when there is none to show.
  //   allow(url): whether this address may be asked; types: other than the
  //   usual four; must: say why instead of answering ''.
  async function inlineImage(url, o = {}) {
    try {
      if (!/^https:\/\//.test(url || '') || (o.allow && !o.allow(url))) return '';
      const r = await request(url, { ms: 15000, ...o });
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
      const buf = Buffer.from(await r.arrayBuffer());
      if (!(o.types || IMAGE).test(type) || !buf.length || buf.length > (o.max || 6 * 1024 * 1024)) throw new Error('the picture was not a usable image');
      return `data:${type};base64,${buf.toString('base64')}`;
    } catch (err) {
      if (o.must) throw err;
      return '';
    }
  }
  // The first place of that name (Open-Meteo). Places do not move: kept.
  async function geocode(city) {
    const key = String(city).trim().toLowerCase();
    if (places.has(key)) return places.get(key);
    const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`, { who: 'the place search' });
    const place = geo.results && geo.results[0];
    if (!place) throw new Error(`no place called “${city}”`);
    if (places.size >= 200) places.delete(places.keys().next().value);
    places.set(key, place);
    return place;
  }
  return { getJson, getText, inlineImage, geocode };
}

module.exports = { client, refusal, AGENT };
