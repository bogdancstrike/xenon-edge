// Xenon-Edge: web feeds for the Space & science widgets (widgets-space.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keyless public sources only, every host fixed here:
//   CelesTrak (wheretheiss.at as a fallback)  the ISS's orbital elements
//   corquaid.github.io                         who is in space now
//   NOAA SWPC services                         Kp, aurora, X-rays, flares, alerts, sunspots
//   NASA SDO                                   the latest pictures of the Sun
//   JPL SSD (close-approach API)               asteroids passing the Earth
//   mars.nasa.gov raw images                   Perseverance's latest picture
//   NASA Exoplanet Archive (TAP)               confirmed exoplanets
// A widget passes checked numbers or words (a latitude, a wavelength), never
// a URL. Errors are thrown as sentences a person can read. The place a
// widget is set to only leaves the machine for the aurora feed, which reads
// NOAA's global map and picks the point here (the request carries no place).
'use strict';

const UA = { 'User-Agent': 'Xenon-Edge dashboard', Accept: 'application/json' };
const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const numOf = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? n : null; };

async function getJson(url, ms = 12000, who = 'the service') {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: UA });
  if (r.status === 429 || r.status === 403) throw new Error(`rate limited by ${who}; it will retry later`);
  if (r.status === 404) throw new Error(`${who} has no such data (404)`);
  if (!r.ok) throw new Error(`${who} answered ${r.status}`);
  return r.json();
}
// A picture as a data: URL (the panel may not load web images itself).
async function inlineImage(url, ms = 20000) {
  if (!/^https:\/\//.test(url || '')) return '';
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': UA['User-Agent'] } });
  if (!r.ok) throw new Error(`the picture answered ${r.status}`);
  const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
  const buf = Buffer.from(await r.arrayBuffer());
  if (!/^image\/(jpeg|png|gif|webp)$/.test(type) || buf.length > 4 * 1024 * 1024) throw new Error('the picture was not a usable image');
  return `data:${type};base64,${buf.toString('base64')}`;
}
// Evenly thinned to at most n points, keeping the last one.
function thin(a, n) {
  if (a.length <= n) return a;
  const out = [];
  const step = (a.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(a[Math.round(i * step)]);
  return out;
}
function latOf(v) {
  const n = numOf(v);
  if (n === null || n < -90 || n > 90) throw new Error('the latitude is a number from −90 to 90');
  return n;
}
function lonOf(v) {
  const n = numOf(v);
  if (n === null || n < -180 || n > 180) throw new Error('the longitude is a number from −180 to 180');
  return n;
}
const isoTime = (s) => { const t = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`); return Number.isFinite(t) ? t : null; };

// Two-line elements of the ISS, checked, as the same fields CelesTrak sends.
function fromTle(l1, l2) {
  l1 = String(l1 || ''); l2 = String(l2 || '');
  if (!/^1 25544/.test(l1) || !/^2 25544/.test(l2) || l1.length < 63 || l2.length < 63) throw new Error('no usable elements for the ISS');
  const yy = Number(l1.slice(18, 20)), doy = Number(l1.slice(20, 32));
  const gp = {
    name: 'ISS (ZARYA)', epoch: Date.UTC(yy < 57 ? 2000 + yy : 1900 + yy, 0, 1) + (doy - 1) * 864e5,
    n: Number(l2.slice(52, 63)), e: Number(`0.${l2.slice(26, 33).trim()}`), i: Number(l2.slice(8, 16)),
    raan: Number(l2.slice(17, 25)), argp: Number(l2.slice(34, 42)), M: Number(l2.slice(43, 51)), ndot: Number(l1.slice(33, 43)) || 0, rev: Number(l2.slice(63, 68)) || 0,
  };
  if (![gp.epoch, gp.n, gp.e, gp.i, gp.raan, gp.argp, gp.M].every(Number.isFinite) || gp.n < 10 || gp.n > 17) throw new Error('no usable elements for the ISS');
  return gp;
}

const BANDS = ['0171', '0193', '0211', '0304', '0131', '0094', 'HMIIC', 'HMIB'];

const FEEDS = {
  // The ISS's mean elements; the widget works out where it is from them.
  // CelesTrak first, then the same elements as published by ARISS and by
  // wheretheiss.at (as two TLE lines), whichever answers.
  async sp_iss() {
    const errors = [];
    try {
      const d = await getJson('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json', 9000, 'CelesTrak');
      const g = Array.isArray(d) ? d[0] : null;
      if (!g || !num(g.MEAN_MOTION)) throw new Error('CelesTrak sent no elements for the ISS');
      return { source: 'CelesTrak', gp: {
        name: clip(g.OBJECT_NAME, 40), epoch: isoTime(g.EPOCH), n: g.MEAN_MOTION, e: g.ECCENTRICITY, i: g.INCLINATION,
        raan: g.RA_OF_ASC_NODE, argp: g.ARG_OF_PERICENTER, M: g.MEAN_ANOMALY, ndot: num(g.MEAN_MOTION_DOT) || 0, rev: g.REV_AT_EPOCH || 0,
      } };
    } catch (err) { errors.push(err); }
    try {
      const r = await fetch('https://live.ariss.org/iss.txt', { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': UA['User-Agent'] } });
      if (!r.ok) throw new Error(`ARISS answered ${r.status}`);
      const lines = (await r.text()).split(/\r?\n/).map((l) => l.trim());
      return { source: 'ARISS', gp: fromTle(lines.find((l) => /^1 25544/.test(l)), lines.find((l) => /^2 25544/.test(l))) };
    } catch (err) { errors.push(err); }
    try {
      const d = await getJson('https://api.wheretheiss.at/v1/satellites/25544/tles?format=json', 12000, 'wheretheiss.at');
      return { source: 'wheretheiss.at', gp: fromTle(d.line1, d.line2) };
    } catch (err) { errors.push(err); }
    throw errors.find((e) => e.name !== 'TimeoutError') || errors[0];
  },

  async sp_crew() {
    const d = await getJson('https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json', 12000, 'the crew list');
    const people = (Array.isArray(d.people) ? d.people : []).slice(0, 30).map((p) => ({
      name: clip(p.name, 60), country: clip(p.country, 40), flag: /^[a-z]{2}$/.test(p.flag_code || '') ? p.flag_code : '',
      agency: clip(p.agency, 20), role: clip(p.position, 30), craft: clip(p.spacecraft, 30), iss: !!p.iss,
      launched: num(p.launched) ? p.launched * 1000 : null, days: num(p.days_in_space),
      url: /^https:\/\/[a-z]{2,3}\.wikipedia\.org\//.test(p.url || '') ? p.url : '',
    })).filter((p) => p.name);
    if (!people.length) throw new Error('the crew list came back empty');
    return { count: num(d.number) || people.length, expedition: num(d.iss_expedition), people };
  },

  // Kp observed and forecast, solar wind now, and the OVATION aurora chance
  // at the given place (picked from NOAA's whole-world grid here).
  async sp_aurora(p) {
    const lat = latOf(p.lat), lon = lonOf(p.lon);
    const [kpf, ov, sw, mag] = await Promise.all([
      getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 12000, 'NOAA SWPC'),
      getJson('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', 20000, 'NOAA SWPC').catch(() => null),
      getJson('https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json', 8000, 'NOAA SWPC').catch(() => null),
      getJson('https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json', 8000, 'NOAA SWPC').catch(() => null),
    ]);
    // The forecast file is an array of objects (or, in older form, rows with a header).
    const rows = Array.isArray(kpf) ? kpf : [];
    const kp = (Array.isArray(rows[0]) ? rows.slice(1).map((r) => ({ time_tag: r[0], kp: r[1], observed: r[2] })) : rows)
      .map((r) => ({ t: isoTime(r.time_tag), kp: numOf(r.kp !== undefined ? r.kp : r.Kp), kind: String(r.observed || '') }))
      .filter((r) => r.t && r.kp !== null)
      .map((r) => ({ t: r.t, kp: Math.round(r.kp * 100) / 100, obs: r.kind === 'observed', est: r.kind === 'estimated' }));
    if (!kp.length) throw new Error('NOAA sent no Kp values');
    let chance = null, oval = null, at = null;
    if (ov && Array.isArray(ov.coordinates)) {
      at = isoTime(String(ov['Forecast Time'] || '').replace(/Z$/, '')) || null;
      const lon360 = ((Math.round(lon) % 360) + 360) % 360;
      const rl = Math.round(lat);
      let best = -1;
      for (const c of ov.coordinates) {
        if (!Array.isArray(c) || c[0] !== lon360) continue;
        if (c[1] === rl) chance = c[2];
        // The edge of the oval along this meridian, on this side of the equator.
        if (Math.sign(c[1]) === Math.sign(lat || 1) && c[2] >= 10 && (best < 0 || Math.abs(c[1]) < best)) best = Math.abs(c[1]);
      }
      oval = best >= 0 ? best * Math.sign(lat || 1) : null;
    }
    const s0 = Array.isArray(sw) ? sw[0] : sw;
    const m0 = Array.isArray(mag) ? mag[0] : mag;
    return {
      kp, chance, oval, ovationAt: at,
      wind: s0 ? numOf(s0.proton_speed !== undefined ? s0.proton_speed : s0.WindSpeed) : null,
      bz: m0 ? numOf(m0.bz_gsm !== undefined ? m0.bz_gsm : m0.Bz) : null, bt: m0 ? numOf(m0.bt !== undefined ? m0.bt : m0.Bt) : null,
    };
  },

  // The NOAA scales, the X-ray flux of the last day, flares of the week and
  // the latest alerts.
  async sp_spacewx() {
    const [scales, xr, fl, al] = await Promise.all([
      getJson('https://services.swpc.noaa.gov/products/noaa-scales.json', 12000, 'NOAA SWPC'),
      getJson('https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json', 20000, 'NOAA SWPC').catch(() => []),
      getJson('https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json', 12000, 'NOAA SWPC').catch(() => []),
      getJson('https://services.swpc.noaa.gov/products/alerts.json', 12000, 'NOAA SWPC').catch(() => []),
    ]);
    const sc = (k) => {
      const d = scales && scales[k];
      if (!d) return null;
      const lvl = (x) => (x && numOf(x.Scale) !== null ? numOf(x.Scale) : null);
      return { date: clip(d.DateStamp, 12), R: lvl(d.R), S: lvl(d.S), G: lvl(d.G),
        rMinor: numOf(d.R && d.R.MinorProb), rMajor: numOf(d.R && d.R.MajorProb), sProb: numOf(d.S && d.S.Prob) };
    };
    const now = sc('0');
    if (!now) throw new Error('NOAA sent no space weather scales');
    const flux = thin((Array.isArray(xr) ? xr : []).filter((x) => x.energy === '0.1-0.8nm' && num(x.flux) > 0)
      .map((x) => [isoTime(x.time_tag), x.flux]).filter((x) => x[0]), 288);
    const flares = (Array.isArray(fl) ? fl : []).map((f) => ({ cls: clip(f.max_class, 6), at: isoTime(f.max_time || f.begin_time), flux: num(f.max_xrlong) }))
      .filter((f) => /^[ABCMX]\d/.test(f.cls) && f.at).sort((a, b) => b.at - a.at).slice(0, 40);
    const alerts = (Array.isArray(al) ? al : []).slice(0, 12).map((a) => {
      const msg = String(a.message || '').replace(/\r/g, '');
      const line = msg.split('\n').map((l) => l.trim()).find((l) => /^(ALERT|WARNING|WATCH|SUMMARY|CONTINUED ALERT|EXTENDED WARNING|CANCEL)/.test(l)) || '';
      return { at: isoTime(String(a.issue_datetime || '').replace(' ', 'T')), text: clip(line.replace(/^(CONTINUED ALERT|EXTENDED WARNING)/, '$1'), 120) };
    }).filter((a) => a.text && a.at);
    return { now, days: [sc('1'), sc('2'), sc('3')].filter(Boolean), flux, flares, alerts };
  },

  // Monthly sunspot numbers since 2008 and NOAA's forecast for the cycle.
  async sp_cycle() {
    const [obs, pred] = await Promise.all([
      getJson('https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json', 20000, 'NOAA SWPC'),
      getJson('https://services.swpc.noaa.gov/json/solar-cycle/predicted-solar-cycle.json', 12000, 'NOAA SWPC').catch(() => []),
    ]);
    const months = (Array.isArray(obs) ? obs : []).filter((r) => /^\d{4}-\d{2}$/.test(r['time-tag'] || '') && r['time-tag'] >= '2008-01')
      .map((r) => ({ m: r['time-tag'], ssn: numOf(r.ssn), smooth: numOf(r.smoothed_ssn) > 0 ? numOf(r.smoothed_ssn) : null, f107: numOf(r['f10.7']) }))
      .filter((r) => r.ssn !== null && r.ssn >= 0);
    if (!months.length) throw new Error('NOAA sent no sunspot numbers');
    const forecast = (Array.isArray(pred) ? pred : []).filter((r) => /^\d{4}-\d{2}$/.test(r['time-tag'] || ''))
      .map((r) => ({ m: r['time-tag'], ssn: numOf(r.predicted_ssn), lo: numOf(r.low_ssn), hi: numOf(r.high_ssn) })).filter((r) => r.ssn !== null).slice(0, 40);
    return { months, forecast };
  },

  async sp_sun(p) {
    const band = BANDS.includes(clip(p.band, 8)) ? clip(p.band, 8) : '';
    if (!band) throw new Error(`pick a channel: ${BANDS.join(', ')}`);
    const url = `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_${band}.jpg`;
    const image = await inlineImage(url);
    return { band, image, url: 'https://sdo.gsfc.nasa.gov/data/' };
  },

  // Close approaches within `days` and `ld` lunar distances, nearest first.
  async sp_neo(p) {
    const days = Math.max(1, Math.min(60, Math.round(numOf(p.days) || 14)));
    const ld = Math.max(1, Math.min(100, numOf(p.ld) || 20));
    const au = (ld * 0.00256955529).toFixed(5);
    const d = await getJson(`https://ssd-api.jpl.nasa.gov/cad.api?dist-max=${au}&date-min=now&date-max=%2B${days}&sort=date&diameter=true&fullname=true`, 15000, 'JPL');
    const f = Array.isArray(d.fields) ? d.fields : [];
    const ix = (k) => f.indexOf(k);
    const items = (Array.isArray(d.data) ? d.data : []).slice(0, 60).map((r) => ({
      name: clip(String(r[ix('fullname')] || r[ix('des')] || '').trim().replace(/^\((.*)\)$/, '$1'), 40),
      des: clip(r[ix('des')], 20),
      at: isoTime(String(r[ix('cd')] || '').replace(/^(\d{4})-([A-Za-z]{3})-(\d{2}) (\d{2}:\d{2})$/, (m, y, mo, dd, t) => `${y}-${String('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mo) / 3 + 1).padStart(2, '0')}-${dd}T${t}`)),
      ld: numOf(r[ix('dist')]) / 0.00256955529, km: numOf(r[ix('dist')]) * 149597870.7, v: numOf(r[ix('v_rel')]), h: numOf(r[ix('h')]),
      diameter: numOf(r[ix('diameter')]),
    })).filter((x) => x.name && x.at && Number.isFinite(x.ld));
    return { days, ld, items };
  },

  // Perseverance's newest picture from a camera that shows the scenery.
  async sp_mars() {
    const d = await getJson('https://mars.nasa.gov/rss/api/?feed=raw_images&category=mars2020&feedtype=json&num=100&page=0&order=sol+desc', 15000, 'NASA');
    const PREF = ['MCZ_LEFT', 'MCZ_RIGHT', 'NAVCAM_LEFT', 'NAVCAM_RIGHT', 'FRONT_HAZCAM_LEFT_A', 'REAR_HAZCAM_LEFT', 'SHERLOC_WATSON', 'SUPERCAM_RMI'];
    const imgs = (Array.isArray(d.images) ? d.images : []).filter((i) => i && i.sample_type === 'Full' && i.image_files && /^https:\/\/mars\.nasa\.gov\//.test(i.image_files.medium || ''));
    if (!imgs.length) throw new Error('NASA sent no rover pictures');
    const rank = (i) => { const k = PREF.indexOf(i.camera && i.camera.instrument); return k < 0 ? 99 : k; };
    const topSol = Math.max(...imgs.map((i) => i.sol || 0));
    const pick = imgs.filter((i) => i.sol >= topSol - 3).sort((a, b) => rank(a) - rank(b) || (b.sol - a.sol))[0];
    const image = await inlineImage(pick.image_files.medium);
    const CAM = { MCZ_LEFT: 'Mastcam-Z', MCZ_RIGHT: 'Mastcam-Z', NAVCAM_LEFT: 'Navigation camera', NAVCAM_RIGHT: 'Navigation camera',
      FRONT_HAZCAM_LEFT_A: 'Front hazard camera', FRONT_HAZCAM_RIGHT_A: 'Front hazard camera', REAR_HAZCAM_LEFT: 'Rear hazard camera',
      SHERLOC_WATSON: 'WATSON close-up camera', SUPERCAM_RMI: 'SuperCam micro-imager' };
    const inst = pick.camera && pick.camera.instrument;
    return { image, sol: pick.sol, camera: CAM[inst] || clip(inst, 30), taken: isoTime(pick.date_taken_utc || ''),
      total: num(d.total_results), credit: clip(pick.credit, 60), url: /^https:\/\/mars\.nasa\.gov\//.test(pick.link || '') ? pick.link : 'https://mars.nasa.gov/mars2020/multimedia/raw-images/' };
  },

  // Confirmed exoplanets: the count, discoveries by year and method, the latest.
  async sp_exoplanets() {
    const tap = (q) => getJson(`https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query=${encodeURIComponent(q)}`, 25000, 'the NASA Exoplanet Archive');
    const since = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 7);
    const [years, methods, latest] = await Promise.all([
      tap('select disc_year, count(*) as n from pscomppars group by disc_year order by disc_year'),
      tap('select discoverymethod, count(*) as n from pscomppars group by discoverymethod order by n desc'),
      tap(`select top 12 pl_name, hostname, disc_year, discoverymethod, pl_rade, pl_bmasse, pl_orbper, sy_dist, disc_pubdate from pscomppars where disc_pubdate >= '${since}' order by disc_pubdate desc`).catch(() => []),
    ]);
    const byYear = (Array.isArray(years) ? years : []).filter((r) => num(r.disc_year) && num(r.n)).map((r) => [r.disc_year, r.n]);
    if (!byYear.length) throw new Error('the archive sent no counts');
    return {
      total: byYear.reduce((s, [, n]) => s + n, 0), byYear,
      methods: (Array.isArray(methods) ? methods : []).filter((r) => r.discoverymethod && num(r.n)).slice(0, 8).map((r) => [clip(r.discoverymethod, 40), r.n]),
      latest: (Array.isArray(latest) ? latest : []).map((r) => ({ name: clip(r.pl_name, 40), host: clip(r.hostname, 40), year: num(r.disc_year), method: clip(r.discoverymethod, 40),
        radius: num(r.pl_rade), mass: num(r.pl_bmasse), period: num(r.pl_orbper), dist: num(r.sy_dist), pub: clip(r.disc_pubdate, 10) })).filter((r) => r.name),
    };
  },
};

// Minutes. CelesTrak asks for the ISS no more than every two hours; the
// slow archives a few times a day.
const TTL = { sp_iss: 180, sp_crew: 360, sp_aurora: 15, sp_spacewx: 10, sp_cycle: 720, sp_sun: 30, sp_neo: 360, sp_mars: 240, sp_exoplanets: 720 };

module.exports = { FEEDS, TTL, _thin: thin, _fromTle: fromTle, _latOf: latOf, _lonOf: lonOf };
