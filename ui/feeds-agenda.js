// Xenon-Edge: calendar feeds for the agenda widgets (widgets-agenda.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Reads the calendars a tile is set to: ICS or webcal addresses (a Google,
// Outlook, iCloud, Nextcloud or Proton "secret address"), .ics files in your
// home folder, and optionally Evolution's local calendars. Events never leave
// the machine; the only requests go to the addresses you typed.
//
// The parser is a compact RFC 5545 reader: folded lines, escaped text, dates
// in UTC, in a named time zone (IANA, and the common Windows names Outlook
// sends) or floating, all-day events, RRULE (DAILY, WEEKLY, MONTHLY, YEARLY
// with INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH), EXDATE and
// RECURRENCE-ID overrides. Cancelled events are left out.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const TTL = { cal_agenda: 10 }; // minutes
const MAX_BYTES = 10 * 1024 * 1024;
const DAY = 86400000;

// ------------------------------------------------------------ time zones

const WINDOWS_TZ = {
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest',
  'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw',
  'GTB Standard Time': 'Europe/Bucharest', 'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kiev', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'Russian Standard Time': 'Europe/Moscow', 'Turkey Standard Time': 'Europe/Istanbul', 'Israel Standard Time': 'Asia/Jerusalem',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'US Mountain Standard Time': 'America/Phoenix', 'Atlantic Standard Time': 'America/Halifax',
  'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo',
  'Singapore Standard Time': 'Asia/Singapore', 'AUS Eastern Standard Time': 'Australia/Sydney',
  'New Zealand Standard Time': 'Pacific/Auckland', 'UTC': 'UTC', 'Coordinated Universal Time': 'UTC',
};
const DTF = new Map();
function tzValid(tz) {
  if (!tz) return null;
  const name = WINDOWS_TZ[tz] || tz;
  if (DTF.has(name)) return DTF.get(name) ? name : null;
  try {
    DTF.set(name, new Intl.DateTimeFormat('en-US', {
      timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
    return name;
  } catch { DTF.set(name, null); return null; }
}
// How far the zone's wall clock is ahead of UTC at instant t (ms).
function offsetAt(tz, t) {
  const parts = {};
  for (const p of DTF.get(tz).formatToParts(new Date(t))) parts[p.type] = p.value;
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return wall - Math.floor(t / 1000) * 1000;
}
// A wall-clock time in a zone, as an instant. Two passes settle DST edges.
function zonedToUtc(w, tz) {
  const wall = Date.UTC(w.y, w.mo, w.d, w.h, w.mi, w.s);
  if (tz === 'UTC') return wall;
  let t = wall - offsetAt(tz, wall);
  t = wall - offsetAt(tz, t);
  return t;
}
// The wall clock as an instant: in its zone, in UTC, or (floating) here.
function instant(w, zone) {
  if (zone === 'Z') return Date.UTC(w.y, w.mo, w.d, w.h, w.mi, w.s);
  if (zone) return zonedToUtc(w, zone);
  return new Date(w.y, w.mo, w.d, w.h, w.mi, w.s).getTime();
}

// ------------------------------------------------------------ parsing

function unfold(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}
function unescapeText(v) {
  return String(v).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
}
// "DTSTART;TZID=Europe/Berlin:20261212T090000" → name, params, value.
function splitLine(line) {
  let i = 0; let q = false;
  for (; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') q = !q;
    else if (ch === ':' && !q) break;
  }
  const left = line.slice(0, i);
  const value = line.slice(i + 1);
  const bits = left.split(';');
  const params = {};
  for (const b of bits.slice(1)) {
    const k = b.indexOf('=');
    if (k > 0) params[b.slice(0, k).toUpperCase()] = b.slice(k + 1).replace(/^"|"$/g, '');
  }
  return { name: bits[0].toUpperCase(), params, value };
}
// A DATE or DATE-TIME value → { w: wall clock, zone, allDay }.
function parseWhen(value, params) {
  const v = String(value || '').trim();
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (m || params.VALUE === 'DATE') {
    m = m || /^(\d{4})(\d{2})(\d{2})/.exec(v);
    if (!m) return null;
    return { w: { y: +m[1], mo: +m[2] - 1, d: +m[3], h: 0, mi: 0, s: 0 }, zone: null, allDay: true };
  }
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) return null;
  const w = { y: +m[1], mo: +m[2] - 1, d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] || 0) };
  if (m[7]) return { w, zone: 'Z', allDay: false };
  return { w, zone: tzValid(params.TZID) || null, allDay: false };
}
// Durations like P1D, PT1H30M, -PT15M → ms.
function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || '').trim());
  if (!m) return null;
  const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * 3600000) + ((+m[5] || 0) * 60000) + ((+m[6] || 0) * 1000);
  return m[1] === '-' ? -ms : ms;
}
function parseRrule(v) {
  const r = {};
  for (const part of String(v || '').split(';')) {
    const k = part.indexOf('=');
    if (k > 0) r[part.slice(0, k).toUpperCase()] = part.slice(k + 1);
  }
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(r.FREQ || '')) return null;
  return r;
}

// Text → { name, events }. Events carry the raw wall clocks so recurrences
// stay at the same local time in their own zone across DST.
function parseIcs(text) {
  const out = { name: '', events: [] };
  let ev = null; let depth = 0;
  for (const raw of unfold(text)) {
    if (!raw) continue;
    const { name, params, value } = splitLine(raw);
    if (name === 'BEGIN') {
      if (value.toUpperCase() === 'VEVENT' && !ev) { ev = { exdates: [] }; depth = 0; } else if (ev) depth++;
      continue;
    }
    if (name === 'END') {
      if (ev && value.toUpperCase() === 'VEVENT' && depth === 0) { if (ev.start) out.events.push(ev); ev = null; } else if (ev) depth--;
      continue;
    }
    if (!ev) { if (name === 'X-WR-CALNAME') out.name = unescapeText(value).slice(0, 60); continue; }
    if (depth > 0) continue; // inside a VALARM
    switch (name) {
      case 'UID': ev.uid = value.trim(); break;
      case 'SUMMARY': ev.title = unescapeText(value).slice(0, 200); break;
      case 'LOCATION': ev.loc = unescapeText(value).slice(0, 300); break;
      case 'DESCRIPTION': ev.desc = unescapeText(value).slice(0, 4000); break;
      case 'URL': ev.url = value.trim().slice(0, 500); break;
      case 'STATUS': ev.status = value.trim().toUpperCase(); break;
      case 'TRANSP': ev.transp = value.trim().toUpperCase(); break;
      case 'DTSTART': ev.start = parseWhen(value, params); break;
      case 'DTEND': ev.end = parseWhen(value, params); break;
      case 'DURATION': ev.dur = parseDuration(value); break;
      case 'RRULE': ev.rrule = parseRrule(value); break;
      case 'RECURRENCE-ID': ev.recur = parseWhen(value, params); break;
      case 'EXDATE':
        for (const one of value.split(',')) { const x = parseWhen(one, params); if (x) ev.exdates.push(x); }
        break;
      default:
        if (name.startsWith('X-GOOGLE-CONFERENCE') || name === 'X-MICROSOFT-SKYPETEAMSMEETINGURL') ev.conf = value.trim().slice(0, 500);
    }
  }
  return out;
}

// ------------------------------------------------------------ recurrence

const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const civil = (y, mo, d) => { const t = new Date(Date.UTC(y, mo, d)); return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate() }; };
const weekday = (c) => new Date(Date.UTC(c.y, c.mo, c.d)).getUTCDay();
const daysIn = (y, mo) => new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
const dayKey = (c) => c.y * 10000 + c.mo * 100 + c.d;

// The days (civil dates) of one period of the rule, in order.
function periodDays(rule, base, start) {
  const byday = (rule.BYDAY || '').split(',').filter(Boolean).map((s) => {
    const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s.toUpperCase());
    return m ? { n: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null;
  }).filter(Boolean);
  const bymd = (rule.BYMONTHDAY || '').split(',').filter(Boolean).map(Number).filter((n) => n && Math.abs(n) <= 31);
  const bymonth = (rule.BYMONTH || '').split(',').filter(Boolean).map((n) => +n - 1);
  const f = rule.FREQ;
  if (f === 'DAILY') {
    if (byday.length && !byday.some((b) => b.wd === weekday(base))) return [];
    if (bymonth.length && !bymonth.includes(base.mo)) return [];
    return [base];
  }
  if (f === 'WEEKLY') {
    if (!byday.length) return [base];
    const wkst = WD[(rule.WKST || 'MO').toUpperCase()] ?? 1;
    const back = (weekday(base) - wkst + 7) % 7;
    const first = civil(base.y, base.mo, base.d - back);
    const days = [];
    for (let i = 0; i < 7; i++) { const c = civil(first.y, first.mo, first.d + i); if (byday.some((b) => b.wd === weekday(c))) days.push(c); }
    return days;
  }
  const months = f === 'YEARLY' ? (bymonth.length ? bymonth : [start.mo]) : [base.mo];
  const days = [];
  for (const mo of months) {
    const n = daysIn(base.y, mo);
    if (bymd.length) {
      for (const k of bymd) { const d = k > 0 ? k : n + k + 1; if (d >= 1 && d <= n) days.push({ y: base.y, mo, d }); }
    } else if (byday.length) {
      for (const b of byday) {
        const all = [];
        for (let d = 1; d <= n; d++) if (weekday({ y: base.y, mo, d }) === b.wd) all.push({ y: base.y, mo, d });
        if (!b.n) days.push(...all);
        else { const x = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (x) days.push(x); }
      }
    } else if (start.d <= n) days.push({ y: base.y, mo, d: start.d });
  }
  return days.sort((a, b) => dayKey(a) - dayKey(b));
}

// Every occurrence of ev that overlaps [from, to), at most 500.
function occurrences(ev, from, to) {
  const s = ev.start;
  const t0 = instant(s.w, s.zone);
  let len;
  if (ev.end) len = instant(ev.end.w, ev.end.zone) - t0;
  else if (ev.dur != null) len = ev.dur;
  else len = s.allDay ? DAY : 0;
  if (!(len >= 0)) len = 0;
  const ex = new Set(ev.exdates.map((x) => (x.allDay
    ? instant({ ...s.w, y: x.w.y, mo: x.w.mo, d: x.w.d }, s.zone)
    : instant(x.w, x.zone))));
  const at = (c) => instant({ ...s.w, y: c.y, mo: c.mo, d: c.d }, s.zone);
  if (!ev.rrule) return t0 < to && t0 + Math.max(len, 1) > from ? [{ s: t0, e: t0 + len }] : [];
  const r = ev.rrule;
  const interval = Math.max(1, parseInt(r.INTERVAL, 10) || 1);
  const count = parseInt(r.COUNT, 10) || 0;
  let until = Infinity;
  if (r.UNTIL) { const u = parseWhen(r.UNTIL, {}); if (u) until = u.allDay ? instant({ ...u.w, h: 23, mi: 59, s: 59 }, s.zone) : instant(u.w, u.zone); }
  const out = [];
  let seen = 0;
  const startKey = dayKey(s.w);
  for (let step = 0; step < 5000 && out.length < 500; step++) {
    let base;
    if (r.FREQ === 'DAILY') base = civil(s.w.y, s.w.mo, s.w.d + step * interval);
    else if (r.FREQ === 'WEEKLY') base = civil(s.w.y, s.w.mo, s.w.d + step * 7 * interval);
    else if (r.FREQ === 'MONTHLY') { const m = s.w.mo + step * interval; base = { y: s.w.y + Math.floor(m / 12), mo: ((m % 12) + 12) % 12, d: 1 }; } else base = { y: s.w.y + step * interval, mo: s.w.mo, d: 1 };
    const days = periodDays(r, base, s.w);
    let past = false;
    for (const c of days) {
      if (dayKey(c) < startKey) continue;
      const t = at(c);
      if (t > until) { past = true; break; }
      seen++;
      if (count && seen > count) { past = true; break; }
      if (t >= to) { past = true; break; }
      if (!ex.has(t) && t + Math.max(len, 1) > from) out.push({ s: t, e: t + len });
    }
    if (past) break;
  }
  return out;
}

// A meeting link in the event, if there is one.
const JOIN = /https:\/\/(?:meet\.google\.com|[\w.-]*zoom\.us|teams\.microsoft\.com|teams\.live\.com|[\w.-]*webex\.com|whereby\.com|meet\.jit\.si|app\.gather\.town|[\w.-]*chime\.aws|discord\.gg|discord\.com\/channels)\/[^\s<>"')\]]+/i;
function joinLink(ev) {
  for (const v of [ev.conf, ev.url, ev.loc, ev.desc]) {
    const m = v && JOIN.exec(v);
    if (m) return m[0].replace(/[.,;]+$/, '');
  }
  return '';
}

// Events of parsed calendars that overlap [from, to), overrides applied.
function expandAll(cals, from, to) {
  const out = [];
  cals.forEach((cal, ci) => {
    const overrides = new Set();
    const seriesLink = new Map();
    for (const ev of cal.events) {
      if (ev.recur && ev.uid) overrides.add(`${ev.uid}|${instant(ev.recur.w, ev.recur.zone)}`);
      else if (ev.uid) { const l = joinLink(ev); if (l) seriesLink.set(ev.uid, l); }
    }
    for (const ev of cal.events) {
      if (ev.status === 'CANCELLED') continue;
      for (const o of occurrences(ev, from, to)) {
        if (!ev.recur && ev.uid && overrides.has(`${ev.uid}|${o.s}`)) continue;
        out.push({
          id: `${ci}:${(ev.uid || ev.title || '').slice(0, 80)}:${o.s}`,
          t: ev.title || '(no title)', s: o.s, e: o.e, all: !!ev.start.allDay, cal: ci,
          loc: (ev.loc || '').split('\n')[0].slice(0, 120), link: joinLink(ev) || (ev.recur && seriesLink.get(ev.uid)) || '', free: ev.transp === 'TRANSPARENT',
        });
      }
    }
    // A cancelled single occurrence hides the series' copy of it.
    for (const ev of cal.events) {
      if (ev.status !== 'CANCELLED' || !ev.recur || !ev.uid) continue;
      const t = instant(ev.recur.w, ev.recur.zone);
      const i = out.findIndex((x) => x.cal === ci && x.s === t && x.id.startsWith(`${ci}:${ev.uid.slice(0, 80)}:`));
      if (i >= 0) out.splice(i, 1);
    }
  });
  out.sort((a, b) => a.s - b.s || (b.all ? 1 : 0) - (a.all ? 1 : 0) || a.t.localeCompare(b.t));
  return out;
}

// ------------------------------------------------------------ sources

const home = os.homedir();
// One line of the tile's list → { kind, ref }, or { error } as a sentence.
function sourceOf(line) {
  const v = String(line || '').trim();
  if (!v) return null;
  if (/^webcals?:\/\/[^\s]+$/i.test(v)) return { kind: 'url', ref: v.replace(/^webcals?:\/\//i, 'https://') };
  if (/^https?:\/\/[^\s]+$/i.test(v)) return { kind: 'url', ref: v };
  if (/^(~\/|\/)/.test(v)) {
    const p = path.resolve(v.replace(/^~(?=\/)/, home));
    if (!p.startsWith(home + path.sep)) return { error: 'a calendar file must be in your home folder' };
    if (!/\.ics$/i.test(p)) return { error: 'a calendar file must end in .ics' };
    return { kind: 'file', ref: p };
  }
  return { error: 'each line is an https:// or webcal:// address, or a path to an .ics file' };
}
async function readSource(src) {
  if (src.kind === 'file') {
    const st = fs.statSync(src.ref);
    if (st.size > MAX_BYTES) throw new Error('the file is larger than 10 MB');
    return fs.readFileSync(src.ref, 'utf8');
  }
  const r = await fetch(src.ref, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Xenon-Edge dashboard', Accept: 'text/calendar, */*' } });
  if (r.status === 401 || r.status === 403) throw new Error('the calendar refused this address; use its secret ICS address');
  if (r.status === 404) throw new Error('no calendar at that address (404)');
  if (!r.ok) throw new Error(`the calendar server answered ${r.status}`);
  const text = await r.text();
  if (text.length > MAX_BYTES) throw new Error('the calendar is larger than 10 MB');
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('that address is not a calendar (no BEGIN:VCALENDAR)');
  return text;
}
function evolutionFiles() {
  const dir = path.join(home, '.local', 'share', 'evolution', 'calendar');
  try {
    return fs.readdirSync(dir).map((d) => path.join(dir, d, 'calendar.ics'))
      .filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }).slice(0, 6);
  } catch { return []; }
}
function hostOf(src) {
  try { return src.kind === 'file' ? path.basename(src.ref, '.ics') : new URL(src.ref).hostname.replace(/^www\./, ''); } catch { return 'calendar'; }
}

// The last good copy of each source, shown (marked stale) while it fails.
const lastGood = new Map();

const FEEDS = {
  async cal_agenda(p) {
    const lines = String(p.feeds || '').split(/\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8);
    const srcs = [];
    for (const l of lines) {
      const s = sourceOf(l);
      if (s && s.error) throw new Error(s.error);
      if (s) srcs.push(s);
    }
    if (p.local) for (const f of evolutionFiles()) srcs.push({ kind: 'file', ref: f, local: true });
    if (!srcs.length) throw new Error(p.local ? 'no calendars on this computer yet; add an ICS address in the tile\'s settings' : 'add a calendar address (ICS or webcal) in the tile\'s settings');
    const days = Math.max(1, Math.min(31, parseInt(p.days, 10) || 7));
    const now = Date.now();
    const from = new Date(now).setHours(0, 0, 0, 0) - DAY;
    const to = from + (days + 2) * DAY;
    const cals = []; const meta = [];
    await Promise.all(srcs.map(async (src, i) => {
      const key = `${src.kind}|${src.ref}`;
      try {
        const cal = parseIcs(await readSource(src));
        lastGood.set(key, { cal, at: now });
        cals[i] = cal;
        meta[i] = { name: cal.name || (src.local ? 'This computer' : hostOf(src)), n: cal.events.length };
      } catch (err) {
        const msg = err.name === 'TimeoutError' ? 'the calendar did not answer' : err.code === 'ENOENT' ? 'no such file' : err.message;
        const old = lastGood.get(key);
        cals[i] = old ? old.cal : { events: [] };
        meta[i] = { name: (old && old.cal.name) || hostOf(src), n: old ? old.cal.events.length : 0, error: msg, stale: !!old, at: old ? old.at : 0 };
      }
    }));
    if (meta.every((m) => m.error && !m.stale)) throw new Error(meta[0].error);
    const events = expandAll(cals, from, to).slice(0, 600);
    return { cals: meta, events, days };
  },
};

module.exports = { FEEDS, TTL, parseIcs, expandAll, occurrences, joinLink, sourceOf, zonedToUtc, tzValid };
