// Xenon-Edge: web feeds for the media and web widgets in
// renderer/widgets-media2.js and renderer/widgets-web2.js.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keyless public sources only, every host fixed here:
//   lrclib.net                         synced lyrics
//   *.api.radio-browser.info           internet radio stations
//   itunes.apple.com + the show's feed podcasts (a name is looked up, an
//                                      https feed address is read directly)
//   dev.to                             articles for a tag
//   site.api.espn.com                  scores and league tables
//   news outlets' own RSS              headlines (a fixed list of outlets)
//   api.rainviewer.com, tilecache.rainviewer.com, server.arcgisonline.com (Esri dark grey canvas),
//   geocoding-api.open-meteo.com       the rain radar mosaic
//   api.github.com                     new repositories gaining stars
//   xkcd.com, imgs.xkcd.com            the comic
//   a Mastodon server the user names   trending links, tags and posts
//   api.tvmaze.com                     tonight's TV schedule
//   api.jolpi.ca                       Formula 1 (the Ergast successor)
//   openlibrary.org, covers.openlibrary.org  trending books
// A widget passes checked words and numbers, never a URL (except a podcast
// feed or a Mastodon server, both checked to be https on a public host).
// Pictures come back as data: URLs because the panel may not load web
// images itself. Errors are thrown as sentences a person can read.
'use strict';

const UA = { 'User-Agent': 'Xenon-Edge dashboard' };
const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
const link = (u) => (/^https:\/\/[^\s"<>]+$/i.test(String(u || '')) ? String(u).slice(0, 500) : '');
// A public host name, never an address or a name on this machine's network.
const hostOk = (host) => /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(host || '') && !/\.(local|lan|home|internal|localhost|arpa)$/i.test(host);
const httpsPublic = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && !x.port && hostOk(x.hostname) ? x : null; } catch { return null; } };

function why(r, who) {
  if (r.status === 429 || r.status === 403) return `${who} is busy or refused the request (${r.status}); it will retry later`;
  if (r.status === 404) return `${who} has nothing under that name (404)`;
  return `${who} answered ${r.status}`;
}
async function getJson(url, ms = 10000, who = 'the service', headers) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { ...UA, Accept: 'application/json', ...(headers || {}) } });
  if (!r.ok) throw new Error(why(r, who));
  return r.json();
}
async function getText(url, ms = 12000, who = 'the site', max = 6 * 1024 * 1024) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { ...UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
  if (!r.ok) throw new Error(why(r, who));
  const buf = await r.arrayBuffer();
  if (buf.byteLength > max) throw new Error(`${who} sent more than the widget reads`);
  return Buffer.from(buf).toString('utf8');
}
// A picture as a data: URL, or '' when it is missing, too big or not an image.
async function inlineImage(url, max = 400 * 1024, ms = 8000) {
  if (!httpsPublic(url)) return '';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: UA });
    if (!r.ok) return '';
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
    if (!/^image\/(jpeg|png|gif|webp|x-icon|vnd\.microsoft\.icon|svg\+xml)$/.test(type)) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length > max) return '';
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return ''; }
}
// Runs fn over items, at most `par` at a time.
async function pool(items, par, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(par, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// ----- a small RSS / Atom reader (no DOM in the main process)
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function decode(s) {
  return String(s || '').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}
function plain(s, max = 300) {
  let t = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  t = decode(t.replace(/<[^>]*>/g, ' ')).replace(/<\/?[a-z][^>]*>/gi, ' ');
  return t.replace(/\s+/g, ' ').trim().slice(0, max);
}
function tag(block, name) {
  const m = String(block || '').match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}
function attr(block, name, at) {
  const m = String(block || '').match(new RegExp(`<${name}\\b[^>]*\\b${at}=["']([^"']+)["']`, 'i'));
  return m ? decode(m[1]) : '';
}
const when = (s) => { const t = Date.parse(plain(s, 60)); return Number.isFinite(t) ? t : 0; };

// ======================================================= media: lyrics

// "Song - Remastered 2011", "Song (feat. X)", "Song [Live]" → "Song".
function bareTitle(t) {
  return clip(t, 200).replace(/\s*[([][^)\]]*(remaster|live|feat\.?|ft\.|version|edit|mono|stereo|explicit|deluxe|bonus)[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+.*(remaster|live|version|edit|mix|mono|stereo).*$/i, '').trim() || clip(t, 200);
}
// LRC text → [[ms, line], …] in time order.
function parseLrc(lrc) {
  const out = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const s of stamps) {
      const ms = Math.round((Number(s[1]) * 60 + Number(s[2].replace(':', '.'))) * 1000);
      if (Number.isFinite(ms)) out.push([ms, text.slice(0, 200)]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 600);
}
function lyricsOf(d) {
  const synced = parseLrc(d.syncedLyrics);
  const plainLines = String(d.plainLyrics || '').split(/\r?\n/).map((l) => l.trim().slice(0, 200)).slice(0, 400);
  return {
    found: !!(synced.length || plainLines.some(Boolean) || d.instrumental), instrumental: !!d.instrumental,
    synced, plain: synced.length ? [] : plainLines, track: clip(d.trackName, 160), artist: clip(d.artistName, 160),
  };
}

// ======================================================= media: radio

const RB_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];
const RB_CODECS = /^(MP3|AAC|AAC\+|OGG|OPUS|FLAC)$/i;

// ======================================================= web: sports

const LEAGUES = {
  nba: ['basketball/nba', 'NBA'], wnba: ['basketball/wnba', 'WNBA'], ncaab: ['basketball/mens-college-basketball', 'NCAA basketball'],
  nfl: ['football/nfl', 'NFL'], ncaaf: ['football/college-football', 'College football'],
  mlb: ['baseball/mlb', 'MLB'], nhl: ['hockey/nhl', 'NHL'],
  epl: ['soccer/eng.1', 'Premier League'], laliga: ['soccer/esp.1', 'LaLiga'], bundesliga: ['soccer/ger.1', 'Bundesliga'],
  seriea: ['soccer/ita.1', 'Serie A'], ligue1: ['soccer/fra.1', 'Ligue 1'], eredivisie: ['soccer/ned.1', 'Eredivisie'],
  primeira: ['soccer/por.1', 'Primeira Liga'], mls: ['soccer/usa.1', 'MLS'], ucl: ['soccer/uefa.champions', 'Champions League'],
  uel: ['soccer/uefa.europa', 'Europa League'], championship: ['soccer/eng.2', 'Championship'], romania: ['soccer/rou.1', 'SuperLiga'],
};
const hex = (c) => (/^[0-9a-f]{6}$/i.test(c || '') ? `#${c.toLowerCase()}` : '');

// ======================================================= web: news

const OUTLETS = {
  bbc: ['BBC News', 'https://feeds.bbci.co.uk/news/rss.xml'],
  'bbc-world': ['BBC World', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  'bbc-tech': ['BBC Technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml'],
  'bbc-science': ['BBC Science', 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml'],
  guardian: ['The Guardian', 'https://www.theguardian.com/world/rss'],
  'guardian-tech': ['Guardian Tech', 'https://www.theguardian.com/uk/technology/rss'],
  npr: ['NPR', 'https://feeds.npr.org/1001/rss.xml'],
  nyt: ['The New York Times', 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml'],
  aljazeera: ['Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml'],
  dw: ['DW', 'https://rss.dw.com/rdf/rss-en-all'],
  france24: ['France 24', 'https://www.france24.com/en/rss'],
  sky: ['Sky News', 'https://feeds.skynews.com/feeds/rss/home.xml'],
  euronews: ['Euronews', 'https://www.euronews.com/rss'],
  cbc: ['CBC', 'https://www.cbc.ca/webfeed/rss/rss-topstories'],
  abc: ['ABC News (AU)', 'https://www.abc.net.au/news/feed/51120/rss.xml'],
  spiegel: ['Spiegel International', 'https://www.spiegel.de/international/index.rss'],
  ars: ['Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index'],
  verge: ['The Verge', 'https://www.theverge.com/rss/index.xml'],
  engadget: ['Engadget', 'https://www.engadget.com/rss.xml'],
  techcrunch: ['TechCrunch', 'https://techcrunch.com/feed/'],
  wired: ['Wired', 'https://www.wired.com/feed/rss'],
  phys: ['Phys.org', 'https://phys.org/rss-feed/'],
};
// The picture an item carries: media:thumbnail, media:content, an image
// enclosure, or the first <img> in its description.
function itemImage(b) {
  const thumbs = [...String(b).matchAll(/<media:(?:thumbnail|content)\b[^>]*>/gi)].map((m) => m[0]);
  let best = '', bestW = -1;
  for (const t of thumbs) {
    const u = attr(t, 'media:(?:thumbnail|content)', 'url');
    if (!u || (/medium=["'](video|audio)/i.test(t))) continue;
    const w = Number(attr(t, 'media:(?:thumbnail|content)', 'width')) || 0;
    // The smallest one at least 300 px wide, else the widest.
    if (!best || (w >= 300 && (bestW < 300 || w < bestW)) || (bestW < 300 && w > bestW)) { best = u; bestW = w; }
  }
  if (best) return best;
  const enc = (String(b).match(/<enclosure\b[^>]*>/i) || [''])[0];
  if (/type=["']image\//i.test(enc)) return attr(enc, 'enclosure', 'url');
  const img = String(decode(tag(b, 'description')) + decode(tag(b, 'content:encoded'))).match(/<img\b[^>]*src=["']([^"']+)["']/i);
  return img ? decode(img[1]) : '';
}
function parseNews(xml, count) {
  const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];
  return blocks.slice(0, count).map((b) => {
    let href = '';
    if (atom) {
      const links = b.match(/<link\b[^>]*>/gi) || [];
      const pick = links.find((l) => /rel=["']alternate["']/i.test(l)) || links.find((l) => !/rel=/i.test(l)) || links[0] || '';
      href = attr(pick, 'link', 'href');
    } else href = plain(tag(b, 'link'), 500) || plain(tag(b, 'guid'), 500);
    return {
      title: plain(tag(b, 'title'), 220) || '(untitled)',
      desc: plain(tag(b, 'description') || tag(b, 'summary'), 260),
      when: when(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'updated') || tag(b, 'published')),
      url: link(href), img: link(itemImage(b)),
    };
  });
}

// ======================================================= web: radar

// Web Mercator: the tile (fractional) a point falls in at zoom z.
function tileXY(lat, lon, z) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x, y };
}
const baseCache = new Map();   // map tiles never change: kept for the session
// Width and height of a PNG data URL, from its header (0 x 0 for others).
function pngSize(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]{32})/.exec(dataUrl || '');
  if (!m) return { w: 0, h: 0 };
  const b = Buffer.from(m[1], 'base64');
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return { w: 0, h: 0 };
  return { w: Math.min(b.readUInt32BE(16), 20000), h: Math.min(b.readUInt32BE(20), 20000) };
}
async function baseTile(url) {
  if (baseCache.has(url)) return baseCache.get(url);
  const img = await inlineImage(url, 300 * 1024, 10000);
  if (img) { baseCache.set(url, img); if (baseCache.size > 240) baseCache.delete(baseCache.keys().next().value); }
  return img;
}
const geoCache = new Map();
async function geocode(city) {
  const key = city.toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key);
  const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`, 9000, 'the place search');
  const place = geo.results && geo.results[0];
  if (!place) throw new Error(`no place called “${city}”`);
  const out = { name: clip(place.name, 60), cc: clip(place.country_code, 3), lat: place.latitude, lon: place.longitude, tz: clip(place.timezone, 60) };
  geoCache.set(key, out);
  return out;
}

// ======================================================= the feeds

const FEEDS = {
  // Lyrics for the playing song, synced line by line when LRCLIB has them.
  async mw_lyrics(p) {
    const title = clip(p.title, 200), artist = clip(p.artist, 200), album = clip(p.album, 200);
    const dur = int(p.dur, 0, 7200, 0);
    if (!title) throw new Error('nothing is playing');
    const q = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const headers = { 'Lrclib-Client': 'Xenon-Edge dashboard (https://github.com/bogdancstrike/xenon-edge)' };
    if (artist) {
      try {
        const d = await getJson(`https://lrclib.net/api/get?${q({ artist_name: artist, track_name: title, album_name: album, duration: dur || '' })}`, 10000, 'LRCLIB', headers);
        const out = lyricsOf(d);
        if (out.found) return out;
      } catch (err) { if (!/404/.test(err.message)) throw err; }
    }
    const list = await getJson(`https://lrclib.net/api/search?${q({ track_name: bareTitle(title), artist_name: artist })}`, 10000, 'LRCLIB', headers);
    const hits = (Array.isArray(list) ? list : []).filter((x) => !dur || !x.duration || Math.abs(x.duration - dur) <= 4);
    const best = hits.find((x) => x.syncedLyrics) || hits.find((x) => x.plainLyrics || x.instrumental);
    return best ? lyricsOf(best) : { found: false, instrumental: false, synced: [], plain: [], track: title, artist };
  },

  // The most listened stations for a genre (and a country), https streams only.
  async mw_radio(p) {
    const tagWord = clip(p.tag, 30).toLowerCase();
    if (tagWord && !/^[a-z0-9 &+'.-]{1,30}$/.test(tagWord)) throw new Error('a genre is a word or two, e.g. jazz, lofi, classical');
    const cc = clip(p.country, 8).trim().toUpperCase();
    if (cc && !/^[A-Z]{2}$/.test(cc)) throw new Error('write the country as two letters, e.g. DE, US, RO');
    const n = int(p.count, 1, 24, 10);
    const qs = [tagWord ? `tag=${encodeURIComponent(tagWord)}` : '', cc ? `countrycode=${cc}` : '', 'order=clickcount', 'reverse=true',
      'tagExact=true', 'hidebroken=true', 'is_https=true', `limit=${n * 3}`].filter(Boolean).join('&');
    let list = null, last = null;
    for (const host of RB_HOSTS) {
      try { list = await getJson(`https://${host}/json/stations/search?${qs}`, 9000, 'radio-browser'); break; } catch (err) { last = err; }
    }
    if (!list) throw last || new Error('no radio-browser server answered');
    const seen = new Set();
    const stations = [];
    for (const s of Array.isArray(list) ? list : []) {
      const url = link(s.url_resolved || s.url);
      const name = plain(s.name, 80);
      if (!url || !name || s.hls === 1 || (s.codec && !RB_CODECS.test(s.codec)) || !httpsPublic(url)) continue;
      const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (seen.has(key)) continue;
      seen.add(key);
      stations.push({
        id: clip(s.stationuuid, 40), name, url, codec: clip(s.codec, 8).toUpperCase(), bitrate: int(s.bitrate, 0, 2000, 0),
        country: clip(s.country, 40), cc: clip(s.countrycode, 2).toUpperCase(),
        tags: String(s.tags || '').split(',').map((t) => clip(t, 20)).filter(Boolean).slice(0, 4),
        votes: int(s.votes, 0, 1e9, 0), clicks: int(s.clickcount, 0, 1e9, 0), favicon: link(s.favicon), home: link(s.homepage),
      });
      if (stations.length >= n) break;
    }
    if (!stations.length) throw new Error(`no https stations found for “${tagWord || cc || 'that'}”`);
    await pool(stations, 6, async (st) => { st.logo = st.favicon ? await inlineImage(st.favicon, 80 * 1024, 4000) : ''; delete st.favicon; });
    return { tag: tagWord, cc, stations };
  },

  // The newest episodes of the shows listed (names or https feed addresses).
  async mw_podcasts(p) {
    const lines = String(p.shows || '').split(/\n|;/).map((l) => clip(l, 200)).filter(Boolean).slice(0, 8);
    if (!lines.length) throw new Error('list a show per line (a name, or its feed address)');
    const per = int(p.count, 1, 30, 10);
    const shows = await pool(lines, 4, async (line) => {
      try {
        let feedUrl = '', art = '', name = '', author = '';
        if (/^https?:\/\//i.test(line)) {
          const u = httpsPublic(line);
          if (!u) throw new Error('only https:// feeds on a public site');
          feedUrl = u.href;
        } else {
          if (!/^[\p{L}\p{N} '&.,:!?-]{2,80}$/u.test(line)) throw new Error('a show name is plain words');
          const d = await getJson(`https://itunes.apple.com/search?media=podcast&entity=podcast&limit=1&term=${encodeURIComponent(line)}`, 9000, 'the podcast search');
          const hit = (d.results || [])[0];
          if (!hit || !httpsPublic(hit.feedUrl)) throw new Error(`no podcast called “${line}”`);
          feedUrl = hit.feedUrl; name = clip(hit.collectionName, 100); author = clip(hit.artistName, 80);
          art = await inlineImage(String(hit.artworkUrl100 || '').replace(/100x100bb/, '160x160bb'), 60 * 1024, 6000);
        }
        const xml = await getText(feedUrl, 15000, 'the podcast feed', 12 * 1024 * 1024);
        if (!/<(rss|feed)[\s>]/i.test(xml)) throw new Error('that address is not a podcast feed');
        const head = xml.slice(0, Math.max(0, xml.search(/<item[\s>]/i)) || 4000);
        name = name || plain(tag(head, 'title'), 100) || u2host(feedUrl);
        author = author || plain(tag(head, 'itunes:author'), 80);
        const items = (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).slice(0, 6).map((b) => {
          const enc = (b.match(/<enclosure\b[^>]*>/i) || [''])[0];
          const audio = /type=["'](audio|video\/mp4)/i.test(enc) || /\.(mp3|m4a|aac|ogg|opus)(\?|$)/i.test(attr(enc, 'enclosure', 'url')) ? link(attr(enc, 'enclosure', 'url')) : '';
          const d = plain(tag(b, 'itunes:duration'), 12);
          const parts = d.split(':').map(Number);
          const secs = parts.every(Number.isFinite) ? parts.reduce((a, x) => a * 60 + x, 0) : 0;
          return { title: plain(tag(b, 'title'), 200) || '(untitled)', at: when(tag(b, 'pubDate')), dur: secs > 0 && secs < 86400 ? secs : 0, audio, url: link(plain(tag(b, 'link'), 500)) };
        });
        return { name, author, art, items };
      } catch (err) {
        return { name: line.replace(/^https?:\/\//, '').slice(0, 60), error: err.name === 'TimeoutError' ? 'no answer' : err.message, items: [] };
      }
    });
    if (shows.every((s) => s.error)) throw new Error(shows[0].error);
    const items = [];
    shows.forEach((s, i) => s.items.forEach((it) => items.push({ ...it, show: i })));
    items.sort((a, b) => b.at - a.at);
    return { shows: shows.map(({ name, author, art, error }) => ({ name, author: author || '', art: art || '', error: error || '' })), items: items.slice(0, per) };
  },

  // DEV Community: the top articles for a tag over the last days.
  async mw_devto(p) {
    const t = clip(p.tag, 30).toLowerCase();
    if (t && !/^[a-z0-9]{1,30}$/.test(t)) throw new Error('a DEV tag is one word, e.g. javascript, rust, webdev');
    const days = [1, 7, 30, 365].includes(Number(p.days)) ? Number(p.days) : 7;
    const n = int(p.count, 1, 20, 8);
    const d = await getJson(`https://dev.to/api/articles?per_page=${n}&top=${days}${t ? `&tag=${t}` : ''}`, 10000, 'DEV');
    return { tag: t, days, items: (Array.isArray(d) ? d : []).slice(0, n).map((a) => ({
      title: plain(a.title, 200), author: plain((a.user && a.user.name) || '', 60), reactions: int(a.public_reactions_count, 0, 1e7, 0),
      comments: int(a.comments_count, 0, 1e7, 0), minutes: int(a.reading_time_minutes, 0, 600, 0),
      tags: (Array.isArray(a.tag_list) ? a.tag_list : String(a.tag_list || '').split(',')).map((x) => clip(x, 20)).filter(Boolean).slice(0, 3),
      at: Date.parse(a.published_timestamp || a.published_at || '') || 0, url: link(a.url),
    })) };
  },

  // ESPN's public scoreboard for a league: today's games, live first.
  async mw_scores(p) {
    const lg = LEAGUES[clip(p.league, 20)] || LEAGUES.nba;
    const d = await getJson(`https://site.api.espn.com/apis/site/v2/sports/${lg[0]}/scoreboard`, 10000, 'ESPN');
    const side = (c) => {
      const t = c.team || {};
      return {
        abbr: clip(t.abbreviation, 6) || clip(t.shortDisplayName, 6), name: clip(t.shortDisplayName || t.displayName, 40), full: clip(t.displayName, 60),
        score: c.score === undefined || c.score === null || c.score === '' ? '' : clip(c.score, 6), color: hex(t.color), alt: hex(t.alternateColor),
        record: clip(((c.records || [])[0] || {}).summary, 12), winner: !!c.winner,
      };
    };
    const events = (d.events || []).slice(0, 30).map((e) => {
      const comp = (e.competitions || [])[0] || {};
      const cs = comp.competitors || [];
      const st = (e.status && e.status.type) || {};
      return {
        id: clip(e.id, 20), at: Date.parse(e.date) || 0, state: ['pre', 'in', 'post'].includes(st.state) ? st.state : 'pre',
        detail: clip(st.shortDetail || st.detail, 40), clock: clip(e.status && e.status.displayClock, 10),
        home: side(cs.find((c) => c.homeAway === 'home') || cs[0] || {}), away: side(cs.find((c) => c.homeAway === 'away') || cs[1] || {}),
        venue: clip(comp.venue && comp.venue.fullName, 60), tv: clip(((comp.broadcasts || [])[0] || { names: [] }).names.join(', '), 30),
      };
    }).filter((e) => e.home.abbr && e.away.abbr);
    const rank = { in: 0, pre: 1, post: 2 };
    events.sort((a, b) => rank[a.state] - rank[b.state] || a.at - b.at);
    return { league: lg[1], key: clip(p.league, 20) in LEAGUES ? clip(p.league, 20) : 'nba', events };
  },

  // A football league's table from ESPN.
  async mw_table(p) {
    const key = clip(p.league, 20);
    const lg = LEAGUES[key] && LEAGUES[key][0].startsWith('soccer/') && !/uefa/.test(LEAGUES[key][0]) ? LEAGUES[key] : LEAGUES.epl;
    const d = await getJson(`https://site.api.espn.com/apis/v2/sports/${lg[0]}/standings`, 10000, 'ESPN');
    const group = (d.children || [])[0] || {};
    const entries = ((group.standings || {}).entries || []).map((e) => {
      const st = {};
      for (const s of e.stats || []) st[s.name] = s.value !== undefined ? s.value : Number(s.displayValue);
      const t = e.team || {};
      return {
        rank: int(st.rank, 0, 99, 0), team: clip(t.shortDisplayName || t.displayName, 40), abbr: clip(t.abbreviation, 6),
        played: int(st.gamesPlayed, 0, 99, 0), won: int(st.wins, 0, 99, 0), drawn: int(st.ties, 0, 99, 0), lost: int(st.losses, 0, 99, 0),
        gd: int(st.pointDifferential, -999, 999, 0), points: int(st.points, 0, 999, 0),
        note: e.note ? { color: /^#[0-9a-f]{6}$/i.test(e.note.color || '') ? e.note.color : '', text: clip(e.note.description, 40) } : null,
      };
    }).sort((a, b) => a.rank - b.rank);
    if (!entries.length) throw new Error('no table for that league yet');
    return { league: lg[1], season: clip(group.abbreviation || group.name, 40), entries };
  },

  // Headlines from one of a fixed list of outlets, with the lead pictures.
  async mw_news(p) {
    const key = clip(p.outlet, 20);
    const [name, url] = OUTLETS[key] || OUTLETS.bbc;
    const n = int(p.count, 1, 20, 10);
    const xml = await getText(url, 12000, name);
    if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error(`${name} did not send a feed`);
    const items = parseNews(xml, n);
    // Pictures for the first few: the widget shows at most a lead and a strip.
    await pool(items.slice(0, Math.min(4, n)), 4, async (it) => { it.image = it.img ? await inlineImage(it.img, 350 * 1024, 7000) : ''; });
    for (const it of items) { delete it.img; if (!it.image) it.image = ''; }
    return { outlet: name, key: OUTLETS[key] ? key : 'bbc', items };
  },

  // Rain radar over a place: base map, radar frames for the last hour, labels.
  async mw_radar(p) {
    const city = clip(p.city, 60);
    if (!city || !/^[\p{L}\p{N} .,'-]{2,60}$/u.test(city)) throw new Error('write a city, e.g. Berlin');
    const z = int(p.zoom, 3, 7, 6);
    const nFrames = int(p.frames, 1, 8, 6);
    const place = await geocode(city);
    const maps = await getJson('https://api.rainviewer.com/public/weather-maps.json', 9000, 'RainViewer');
    const host = /^https:\/\/tilecache\.rainviewer\.com$/.test(maps.host || '') ? maps.host : 'https://tilecache.rainviewer.com';
    const past = ((maps.radar && maps.radar.past) || []).filter((f) => /^\/v2\/radar\/[0-9a-f]{6,40}$/.test(f.path || ''));
    const frames = past.slice(-nFrames);
    if (!frames.length) throw new Error('RainViewer has no radar frames right now');
    const c = tileXY(place.lat, place.lon, z);
    const cols = 4, rows = 3;
    const x0 = Math.floor(c.x - cols / 2 + 0.5), y0 = Math.floor(c.y - rows / 2 + 0.5);
    const n = 2 ** z;
    const cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cells.push({ x: ((x0 + i) % n + n) % n, y: Math.max(0, Math.min(n - 1, y0 + j)) });
    const labels = p.labels !== false && p.labels !== 'false';
    const base = await pool(cells, 6, (t) => baseTile(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${t.y}/${t.x}`));
    const lab = labels ? await pool(cells, 6, (t) => baseTile(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${t.y}/${t.x}`)) : [];
    const radar = [];
    for (const f of frames) {
      const tiles = await pool(cells, 6, (t) => inlineImage(`${host}${f.path}/256/${z}/${t.x}/${t.y}/2/1_1.png`, 200 * 1024, 8000));
      radar.push({ time: int(f.time, 0, 4e9, 0) * 1000, tiles });
    }
    if (base.every((b) => !b)) throw new Error('the map tiles did not load');
    return {
      place: [place.name, place.cc].filter(Boolean).join(', '), z, cols, rows,
      px: (c.x - x0) * 256, py: (c.y - y0) * 256, base, labels: lab, frames: radar,
    };
  },

  // New GitHub repositories gaining the most stars, for a language.
  async mw_trending(p) {
    const lang = clip(p.lang, 30);
    if (lang && !/^[A-Za-z0-9+#. -]{1,30}$/.test(lang)) throw new Error('a language name, e.g. Rust, TypeScript, C++');
    const days = [1, 7, 30, 90].includes(Number(p.days)) ? Number(p.days) : 7;
    const n = int(p.count, 1, 20, 8);
    const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const q = `created:>${since}${lang ? ` language:"${lang.replace(/"/g, '')}"` : ''}`;
    const d = await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${n}`, 12000, 'GitHub',
      { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
    return { lang, days, items: (d.items || []).slice(0, n).map((r) => ({
      name: clip(r.full_name, 100), desc: plain(r.description, 200), stars: int(r.stargazers_count, 0, 1e9, 0), forks: int(r.forks_count, 0, 1e9, 0),
      lang: clip(r.language, 30), created: Date.parse(r.created_at) || 0, url: link(r.html_url),
    })) };
  },

  // xkcd: the latest comic, or a random one (n picks it; the widget changes n).
  async mw_xkcd(p) {
    const latest = await getJson('https://xkcd.com/info.0.json', 9000, 'xkcd');
    let c = latest;
    if (p.mode === 'random') {
      const max = int(latest.num, 1, 1e5, 1);
      let num = 1 + (int(p.n, 0, 1e9, 0) * 7919 + Math.floor(Date.now() / 864e5)) % max;
      if (num === 404) num = 405;   // there is no comic 404
      c = await getJson(`https://xkcd.com/${num}/info.0.json`, 9000, 'xkcd');
    }
    const src = link(c.img);
    if (!/^https:\/\/imgs\.xkcd\.com\//.test(src)) throw new Error('that comic is not a picture');
    const big = src.replace(/(\.png)$/, '_2x$1');
    const image = (big !== src && await inlineImage(big, 1500 * 1024, 10000)) || await inlineImage(src, 1500 * 1024, 10000);
    if (!image) throw new Error('the comic picture did not load');
    const size = pngSize(image);
    return {
      num: int(c.num, 1, 1e5, 1), title: plain(c.safe_title || c.title, 120), alt: plain(c.alt, 600), image, w: size.w, h: size.h,
      date: `${clip(c.year, 4)}-${clip(c.month, 2).padStart(2, '0')}-${clip(c.day, 2).padStart(2, '0')}`, latest: int(latest.num, 1, 1e5, 1),
      url: `https://xkcd.com/${int(c.num, 1, 1e5, 1)}/`,
    };
  },

  // Trending links, hashtags or posts on a Mastodon server.
  async mw_fedi(p) {
    const server = clip(p.server, 100).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || 'mastodon.social';
    if (!hostOk(server)) throw new Error('write the server as a host name, e.g. mastodon.social');
    const kind = ['links', 'tags', 'statuses'].includes(p.kind) ? p.kind : 'links';
    const n = int(p.count, 1, 20, 10);
    const d = await getJson(`https://${server}/api/v1/trends/${kind}?limit=${n}`, 10000, server);
    if (!Array.isArray(d)) throw new Error(`${server} does not share its trends`);
    const uses = (hist) => (hist || []).map((x) => int(x.uses, 0, 1e9, 0)).reverse();
    const items = d.slice(0, n).map((x) => {
      if (kind === 'tags') return { title: `#${clip(x.name, 60)}`, uses: uses(x.history), url: link(x.url) };
      if (kind === 'links') return { title: plain(x.title, 200), desc: plain(x.description, 200), site: plain(x.provider_name, 40) || (httpsPublic(x.url) || { hostname: '' }).hostname.replace(/^www\./, ''), uses: uses(x.history), url: link(x.url) };
      return {
        title: plain(x.content, 280) || (x.media_attachments && x.media_attachments.length ? '(a picture)' : '(no text)'),
        site: `@${clip(x.account && x.account.acct, 60)}`, boosts: int(x.reblogs_count, 0, 1e9, 0), favs: int(x.favourites_count, 0, 1e9, 0),
        replies: int(x.replies_count, 0, 1e9, 0), at: Date.parse(x.created_at) || 0, url: link(x.url),
      };
    });
    return { server, kind, items };
  },

  // Tonight's TV schedule for a country from TVmaze, with posters.
  async mw_tv(p) {
    const cc = clip(p.country, 8).trim().toUpperCase() || 'US';
    if (!/^[A-Z]{2}$/.test(cc)) throw new Error('write the country as two letters, e.g. US, GB, DE');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(clip(p.date, 10)) ? clip(p.date, 10) : new Date().toISOString().slice(0, 10);
    const n = int(p.count, 1, 30, 12);
    const fromH = int(p.from, 0, 23, 18);
    const list = await getJson(`https://api.tvmaze.com/schedule?country=${cc}&date=${date}`, 12000, 'TVmaze');
    const seen = new Set();
    const items = [];
    for (const e of Array.isArray(list) ? list : []) {
      const s = e.show || {};
      const hh = Number(String(e.airtime || '').slice(0, 2));
      if (!s.name || !Number.isFinite(hh) || hh < fromH || seen.has(s.id)) continue;
      if (p.scripted !== false && p.scripted !== 'false' && /^(News|Talk Show|Sports|Game Show|Award Show)$/.test(s.type || '')) continue;
      seen.add(s.id);
      items.push({
        show: plain(s.name, 80), ep: plain(e.name, 100), season: int(e.season, 0, 999, 0), number: int(e.number, 0, 9999, 0),
        at: Date.parse(e.airstamp) || 0, time: clip(e.airtime, 5), runtime: int(e.runtime || s.averageRuntime, 0, 600, 0),
        network: plain((s.network && s.network.name) || (s.webChannel && s.webChannel.name) || '', 30), genres: (s.genres || []).slice(0, 2).map((g) => clip(g, 20)),
        rating: s.rating && s.rating.average > 0 ? Math.round(s.rating.average * 10) / 10 : 0,
        poster: link(s.image && s.image.medium), url: link(e.url || s.url), premiere: int(e.number, 0, 9999, 0) === 1,
      });
    }
    items.sort((a, b) => a.at - b.at || b.rating - a.rating);
    const out = items.slice(0, n);
    await pool(out.slice(0, 10), 5, async (it) => { it.poster = it.poster ? await inlineImage(it.poster, 80 * 1024, 6000) : ''; });
    for (const it of out.slice(10)) it.poster = '';
    return { cc, date, items: out };
  },

  // Formula 1: the next race and its sessions, the last podium, the standings.
  async mw_f1() {
    const base = 'https://api.jolpi.ca/ergast/f1';
    const [cal, drv, con, last] = await Promise.all([
      getJson(`${base}/current.json`, 12000, 'the F1 data service'),
      getJson(`${base}/current/driverStandings.json?limit=20`, 12000, 'the F1 data service'),
      getJson(`${base}/current/constructorStandings.json?limit=12`, 12000, 'the F1 data service'),
      getJson(`${base}/current/last/results.json?limit=3`, 12000, 'the F1 data service').catch(() => null),
    ]);
    const at = (o) => (o && o.date ? Date.parse(`${o.date}T${o.time || '12:00:00Z'}`) || 0 : 0);
    const races = ((cal.MRData || {}).RaceTable || {}).Races || [];
    const season = clip(((cal.MRData || {}).RaceTable || {}).season, 4);
    const now = Date.now();
    const nx = races.find((r) => at(r) > now - 3 * 3600e3);
    const next = nx ? {
      round: int(nx.round, 1, 99, 1), name: plain(nx.raceName, 60), circuit: plain(nx.Circuit && nx.Circuit.circuitName, 80),
      place: plain(nx.Circuit && nx.Circuit.Location && [nx.Circuit.Location.locality, nx.Circuit.Location.country].join(', '), 60), at: at(nx),
      sessions: [['FP1', nx.FirstPractice], ['FP2', nx.SecondPractice], ['FP3', nx.ThirdPractice], ['Sprint Q', nx.SprintQualifying || nx.SprintShootout],
        ['Sprint', nx.Sprint], ['Qualifying', nx.Qualifying], ['Race', nx]].filter(([, o]) => o && o.date).map(([k, o]) => ({ k, at: at(o) })),
    } : null;
    const dl = (((drv.MRData || {}).StandingsTable || {}).StandingsLists || [])[0] || {};
    const cl = (((con.MRData || {}).StandingsTable || {}).StandingsLists || [])[0] || {};
    const lr = last && (((last.MRData || {}).RaceTable || {}).Races || [])[0];
    return {
      season, rounds: races.length, round: int(dl.round, 0, 99, 0), next,
      drivers: (dl.DriverStandings || []).map((d) => ({
        pos: int(d.position, 1, 99, 99), code: clip(d.Driver && d.Driver.code, 3), name: plain(d.Driver && `${d.Driver.givenName} ${d.Driver.familyName}`, 60),
        team: plain(((d.Constructors || [])[0] || {}).name, 40), teamId: clip(((d.Constructors || [])[0] || {}).constructorId, 30), points: Number(d.points) || 0, wins: int(d.wins, 0, 99, 0),
      })),
      teams: (cl.ConstructorStandings || []).map((c) => ({ pos: int(c.position, 1, 99, 99), name: plain(c.Constructor && c.Constructor.name, 40), id: clip(c.Constructor && c.Constructor.constructorId, 30), points: Number(c.points) || 0, wins: int(c.wins, 0, 99, 0) })),
      last: lr ? { name: plain(lr.raceName, 60), at: at(lr), podium: (lr.Results || []).slice(0, 3).map((r) => ({ code: clip(r.Driver && r.Driver.code, 3), name: plain(r.Driver && r.Driver.familyName, 40), team: plain(r.Constructor && r.Constructor.name, 40), teamId: clip(r.Constructor && r.Constructor.constructorId, 30) })) } : null,
    };
  },

  // Open Library: the books people are opening most, with covers.
  async mw_books(p) {
    const period = ['daily', 'weekly', 'monthly', 'yearly'].includes(p.period) ? p.period : 'daily';
    const n = int(p.count, 1, 16, 10);
    const d = await getJson(`https://openlibrary.org/trending/${period}.json?limit=${n}`, 15000, 'Open Library');
    const items = (d.works || []).slice(0, n).map((w) => ({
      title: plain(w.title, 160), author: plain((w.author_name || [])[0], 80), year: int(w.first_publish_year, 0, 3000, 0),
      editions: int(w.edition_count, 0, 1e6, 0), cover: int(w.cover_i, 0, 1e10, 0), url: /^\/works\/OL\d+W$/.test(w.key || '') ? `https://openlibrary.org${w.key}` : '',
    }));
    await pool(items, 6, async (it) => { it.image = it.cover > 0 ? await inlineImage(`https://covers.openlibrary.org/b/id/${it.cover}-M.jpg`, 120 * 1024, 7000) : ''; delete it.cover; });
    return { period, items };
  },
};
function u2host(u) { try { return new URL(u).hostname; } catch { return 'podcast'; } }

const TTL = {
  mw_lyrics: 1440, mw_radio: 360, mw_podcasts: 60, mw_devto: 60, mw_scores: 2, mw_table: 60, mw_news: 15, mw_radar: 10,
  mw_trending: 180, mw_xkcd: 360, mw_fedi: 30, mw_tv: 180, mw_f1: 60, mw_books: 360,
};

module.exports = { FEEDS, TTL, _pngSize: pngSize, _parseLrc: parseLrc, _bareTitle: bareTitle, _tileXY: tileXY, _parseNews: parseNews, _hostOk: hostOk, LEAGUES, OUTLETS };
