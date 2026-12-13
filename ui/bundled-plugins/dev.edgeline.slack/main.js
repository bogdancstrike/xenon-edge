// Slack: the tile. State comes from the "slack" topic (EdgeLine's Slack
// provider, with the user's own token); buttons call slack.* actions.
// One page draws every Slack widget: props.view names which (unreads,
// mentions, status, focus); the original all-in-one tile has none.
'use strict';

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
let props = {};
let live = null;
let demo = null;
let tab = 'mentions';
let lastKey = '';
let mFilter = '';          // Mentions widget: the channel picked with a tap
let snoozeLen = 0;         // Focus widget: the pause last started here (ms), for the ring

const VIEWS = ['unreads', 'mentions', 'status', 'focus'];
const VIEW = () => (VIEWS.includes(props.view) ? props.view : 'full');
const DEFAULT_PRESETS = ':spiral_calendar_pad: | In a meeting | 60\n:headphones: | Focus time | 120\n:knife_fork_plate: | Lunch | 60\n:house_with_garden: | Working from home | 0\n:bus: | Commuting | 30\n:palm_tree: | On holiday | 0\n:face_with_thermometer: | Out sick | 0';

const EMOJI = {
  spiral_calendar_pad: '🗓️', calendar: '📅', headphones: '🎧', knife_fork_plate: '🍽️', fork_and_knife: '🍴', house_with_garden: '🏡',
  house: '🏠', bus: '🚌', car: '🚗', palm_tree: '🌴', face_with_thermometer: '🤒', coffee: '☕', computer: '💻', speech_balloon: '💬',
  zzz: '💤', airplane: '✈️', books: '📚', brain: '🧠', no_entry: '⛔', red_circle: '🔴', large_green_circle: '🟢', video_camera: '📹',
  phone: '📞', telephone_receiver: '📞', tada: '🎉', rocket: '🚀', hammer_and_wrench: '🛠️', baby: '👶', sunny: '☀️', walking: '🚶',
  dog: '🐕', microphone: '🎤', pizza: '🍕', running: '🏃', hospital: '🏥', face_with_head_bandage: '🤕', eyes: '👀', thinking_face: '🤔',
};
const emoji = (code) => (code ? EMOJI[String(code).replace(/:/g, '')] || '💬' : '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = (ms) => {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};
const until = (ms) => {
  const m = Math.max(0, Math.round((ms - Date.now()) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`;
};

function presets() {
  return String(props.presets == null ? DEFAULT_PRESETS : props.presets).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[1])
    .slice(0, 10).map(([code, text, min]) => ({ code: /^:[\w+-]+:$/.test(code) ? code : '', text, minutes: Math.max(0, Number(min) || 0) }));
}
const snoozes = () => String(props.snoozes || '30, 60, 120').split(',').map((x) => Number(x.trim())).filter((n) => n > 0 && n <= 1440).slice(0, 4);

const isDemo = () => !!props.demo || (edgeline.isPreview() && !(live && live.authenticated));
function S() {
  if (!isDemo()) return live;
  if (!demo) {
    const now = Date.now();
    demo = { configured: true, authenticated: true, user: { name: 'alex' }, team: 'Northwind', presence: 'active', manualAway: false,
      status: { emoji: ':headphones:', text: 'Focus time', expires: now + 74 * 60000 }, dnd: { snoozed: false, until: 0 },
      mentions: [
        { who: 'maria', where: '#design', text: '@alex can you take a look at the new onboarding flow before 3?', ts: now - 4 * 60000 },
        { who: 'sam', where: '#releases', text: '@alex 2.4.0 is tagged, release notes need your sign-off', ts: now - 38 * 60000 },
        { who: 'priya', where: 'Direct message', text: 'thanks for the review! merged', ts: now - 3 * 3600000 },
        { who: 'jon', where: '#standup', text: '@alex you are up for the demo tomorrow', ts: now - 26 * 3600000 },
      ],
      dms: [{ who: 'Maria Lopez', count: 3 }, { who: 'Sam Kim', count: 1 }, { who: 'Design crew', count: 7 }], unread: 11, demo: true };
    // The focus widget's sample is mid-pause, so its ring shows.
    if (VIEW() === 'focus') { demo.dnd = { snoozed: true, until: now + 42 * 60000 }; snoozeLen = 60 * 60000; }
  }
  return demo;
}

async function act(action, params) {
  const s = S();
  if (s && s.demo) {
    if (action === 'slack.status') s.status = { emoji: params.emoji, text: params.text, expires: params.minutes ? Date.now() + params.minutes * 60000 : 0 };
    if (action === 'slack.presence') { s.manualAway = params.away; s.presence = params.away ? 'away' : 'active'; }
    if (action === 'slack.snooze') s.dnd = { snoozed: true, until: Date.now() + params.minutes * 60000 };
    if (action === 'slack.open') return true;
    if (action === 'slack.endSnooze') s.dnd = { snoozed: false, until: 0 };
    render(true);
    return true;
  }
  try { return await edgeline.call(action, params || {}); } catch (e) { edgeline.toast(e.message || String(e)); return null; }
}

// ------------------------------------------------------------ drawing

function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  if (h > w * 1.15) return 'portrait';
  if (h < 170 || w < 330) return 'strip';
  return w >= 900 ? 'wide' : 'card';
}

function statusBlock(s) {
  const st = s.status || {};
  const away = s.presence === 'away' || s.manualAway;
  return `<button class="sk-me" data-a="status">
      <span class="sk-av">${esc(((s.user && s.user.name) || '?').slice(0, 1).toUpperCase())}<i class="sk-pres ${away ? 'away' : 'on'}"></i></span>
      <span class="sk-metx"><b>${st.text ? `${emoji(st.emoji)} ${esc(st.text)}` : 'Set a status'}</b>
      <small>${esc((s.user && s.user.name) || '')}${s.team ? ` · ${esc(s.team)}` : ''}${st.expires ? ` · clears in ${until(st.expires)}` : ''}</small></span></button>`;
}

function quick(s) {
  const away = s.presence === 'away' || s.manualAway;
  const snoozed = s.dnd && s.dnd.snoozed;
  return `<div class="sk-quick">
    <button class="sk-q ${away ? 'on' : ''}" data-a="presence"><span>${away ? '🌙' : '🟢'}</span>${away ? 'Away' : 'Active'}</button>
    <button class="sk-q ${snoozed ? 'on warn' : ''}" data-a="${snoozed ? 'unsnooze' : 'snooze'}"><span>${snoozed ? '🔕' : '🔔'}</span>${snoozed ? `Paused · ${until(s.dnd.until)}` : 'Pause'}</button>
    <button class="sk-q" data-a="open"><span>↗</span>Slack</button></div>`;
}

function chips(s) {
  return `<div class="sk-presets">${presets().map((p, i) => {
    const on = s.status && s.status.text === p.text;
    return `<button class="sk-chip ${on ? 'on' : ''}" data-preset="${i}"><span>${emoji(p.code)}</span>${esc(p.text)}</button>`;
  }).join('')}${s.status && s.status.text ? '<button class="sk-chip clear" data-a="clear">✕ Clear</button>' : ''}</div>`;
}

function feed(s, lay) {
  const showM = props.showMentions !== false, showD = props.showDms !== false;
  if (!showM && !showD) return '';
  const t = !showM ? 'dms' : !showD ? 'mentions' : tab;
  const mentions = s.mentions || [];
  const dms = s.dms || [];
  const head = `<div class="sk-tabs">${showM ? `<button data-tab="mentions" class="${t === 'mentions' ? 'on' : ''}">@ Mentions${mentions.length ? ` <em>${mentions.length}</em>` : ''}</button>` : ''}` +
    `${showD ? `<button data-tab="dms" class="${t === 'dms' ? 'on' : ''}">Messages${s.unread ? ` <em class="hot">${s.unread}</em>` : ''}</button>` : ''}</div>`;
  const rows = t === 'mentions'
    ? (mentions.length ? mentions.map((m, i) => `<button class="sk-row" data-open="mention" data-i="${i}"><span class="sk-ra">${esc(m.who.slice(0, 1).toUpperCase())}</span>
        <span class="sk-rt"><b>${esc(m.who)} <small>${esc(m.where)} · ${ago(m.ts)}</small></b>${props.showText !== false ? `<span>${esc(m.text)}</span>` : ''}</span></button>`).join('')
      : '<div class="sk-none">No mentions lately. Enjoy the quiet.</div>')
    : (dms.length ? dms.map((d, i) => `<button class="sk-row dm" data-open="dm" data-i="${i}"><span class="sk-ra">${esc(d.who.slice(0, 1).toUpperCase())}</span>
        <span class="sk-rt"><b>${esc(d.who)}</b></span><em class="sk-badge">${d.count}</em></button>`).join('')
      : '<div class="sk-none">No unread direct messages.</div>');
  return `<div class="sk-feed lay-${lay}">${head}<div class="sk-rows">${rows}</div></div>`;
}

function empty(s) {
  const configured = s && s.configured;
  return `<div class="sk-empty"><div class="sk-logo">${LOGO}</div><div><b>${configured ? 'Slack is not answering' : 'Connect Slack'}</b>
    <small>${configured ? esc((s && s.error) || 'Check your connection, or the token in this widget\'s settings.')
    : 'Open this widget\'s settings (Account) and follow the steps: it takes about two minutes.'}</small></div></div>`;
}
const LOGO = '<svg viewBox="0 0 64 64"><g stroke-width="8" stroke-linecap="round"><path d="M26 13v14" stroke="#36c5f0"/><path d="M13 38h14" stroke="#2eb67d"/><path d="M38 51V37" stroke="#ecb22e"/><path d="M51 26H37" stroke="#e01e5a"/></g></svg>';

function render(force) {
  const s = S();
  const lay = layout();
  const key = JSON.stringify([lay, window.innerWidth, window.innerHeight, props, tab, s, Math.floor(Date.now() / 30000)]);
  if (!force && key === lastKey) return;
  lastKey = key;
  const view = VIEW();
  document.body.className = `sk theme-${props.theme || 'aubergine'} lay-${lay} v-${view}`;
  document.body.style.setProperty('--sk-accent', props.accent || '#36c5f0');
  document.body.style.setProperty('--sk-k', String((Number(props.textSize) || 100) / 100));
  if (!s || !s.authenticated) { app.innerHTML = empty(s); return; }
  if (view !== 'full') {
    const sz = sizeOf();
    document.body.classList.add(`sz-${sz.k}`);
    if (sz.wide) document.body.classList.add('sz-wide');
    if (sz.tall) document.body.classList.add('sz-tall');
    app.innerHTML = { unreads: unreadsView, mentions: mentionsView, status: statusView, focus: focusView }[view](s, sz);
    return;
  }
  if (lay === 'strip') {
    const st = s.status || {};
    app.innerHTML = `<div class="sk-strip">${statusBlock(s)}
      <button class="sk-pill" data-a="${s.dnd && s.dnd.snoozed ? 'unsnooze' : 'snooze'}">${s.dnd && s.dnd.snoozed ? '🔕' : '🔔'}</button>
      ${props.showMentions !== false ? `<button class="sk-pill" data-tab-open="mentions">@ ${(s.mentions || []).length}</button>` : ''}
      ${props.showDms !== false ? `<button class="sk-pill ${s.unread ? 'hot' : ''}" data-tab-open="dms">✉ ${s.unread || 0}</button>` : ''}</div>`;
    void st;
    return;
  }
  const left = `<div class="sk-left">${statusBlock(s)}${chips(s)}${quick(s)}</div>`;
  app.innerHTML = lay === 'card' && window.innerWidth < 640 ? `<div class="sk-wrap one">${left}</div>`
    : `<div class="sk-wrap">${left}${feed(s, lay)}</div>`;
}


// ------------------------------------------------------------ single widgets

// xs: a strip one cell high; s: a short card; m: room for a list.
function sizeOf() {
  const w = window.innerWidth, h = window.innerHeight;
  const k = h < 150 || w < 300 ? 'xs' : h < 250 || w < 420 ? 's' : 'm';
  return { w, h, k, wide: w >= h * 2.1, tall: h > w * 1.15 };
}
const recent = (ts, hours) => !hours || Date.now() - ts <= hours * 3600000;
const today = (ts) => new Date(ts).toDateString() === new Date().toDateString();
const initial = (n) => esc(String(n || '?').replace(/^[#@]/, '').slice(0, 1).toUpperCase() || '?');
// A steady colour per person, so the same name always looks the same.
const hue = (n) => [...String(n || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const avatar = (n, cls = 'sk-ra') => `<span class="${cls}" style="--h:${hue(n)}">${initial(n)}</span>`;
const mins = (m) => (m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${m} min`);

function unreadsView(s, sz) {
  const dms = s.dms || [];
  const ms = (s.mentions || []).map((m, i) => ({ ...m, i }));
  const todayN = ms.filter((m) => today(m.ts)).length;
  const n = s.unread || 0;
  const kind = props.unreadList || 'both';
  const max = Math.max(1, Math.min(8, Number(props.latestCount) || 4));
  const items = [];
  if (kind === 'both' || kind === 'dms') dms.forEach((d, i) => items.push({ kind: 'dm', i, who: d.who, count: d.count }));
  if (kind === 'both' || kind === 'mentions') ms.forEach((m) => items.push({ kind: 'mention', i: m.i, who: m.who, where: m.where, text: m.text, ts: m.ts }));
  // Only whole rows: as many as the tile has room for, up to the setting.
  const rowH = Math.max(56, Math.min(84, sz.h * 0.11)) + 4;
  const fit = Math.max(1, Math.floor((sz.wide ? sz.h - 44 : sz.h * 0.55 - 30) / rowH));
  const list = items.slice(0, Math.min(max, fit));
  const chats = dms.length && (!sz.wide || sz.w >= 800 || sz.k === 'xs');
  const sub = `<span class="su-pill ${todayN ? 'on' : ''}">@ ${todayN} today</span>${chats ? `<span class="su-pill">${dms.length} ${dms.length === 1 ? 'chat' : 'chats'}</span>` : ''}`;
  if (sz.k === 'xs') {
    return `<button class="su-strip" data-a="open"><span class="su-logo">${LOGO}</span><b class="su-n ${n ? 'hot' : ''}">${n}</b>
      <span class="su-l">${n ? 'unread' : 'All caught up'}</span>${sub}</button>`;
  }
  const count = `<button class="su-count" data-a="open"><span class="su-logo">${LOGO}</span>
    <b class="su-n ${n ? 'hot' : ''}">${n}</b><span class="su-l">${n ? `unread message${n === 1 ? '' : 's'}` : 'All caught up'}</span>
    <span class="su-subs">${sub}</span></button>`;
  const showList = kind !== 'none' && (sz.wide ? sz.w >= 420 : sz.h >= 300);
  if (!showList) return `<div class="su one">${count}</div>`;
  const rows = list.length ? list.map((x) => (x.kind === 'dm'
    ? `<button class="su-row" data-open="dm" data-i="${x.i}">${avatar(x.who)}<span class="sk-rt"><b>${esc(x.who)}</b>
        <span>Direct message</span></span><em class="sk-badge">${x.count}</em></button>`
    : `<button class="su-row" data-open="mention" data-i="${x.i}">${avatar(x.who)}<span class="sk-rt"><b>${esc(x.who)} <small>${esc(x.where)} · ${ago(x.ts)}</small></b>
        ${props.showText !== false ? `<span>${esc(x.text)}</span>` : ''}</span></button>`)).join('')
    : '<div class="sk-none">Nothing waiting. Enjoy the quiet.</div>';
  return `<div class="su ${sz.wide ? 'row' : 'col'}">${count}<div class="su-list">${rows}</div></div>`;
}

function mentionsView(s, sz) {
  const only = String(props.mentionChannels || '').split(',').map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean);
  const hours = Number(props.mentionHours) || 0;
  const all = (s.mentions || []).map((m, i) => ({ ...m, i })).filter((m) => recent(m.ts, hours)
    && (!only.length || only.includes(String(m.where || '').replace(/^#/, '').toLowerCase())));
  const places = [...new Set(all.map((m) => m.where || ''))].filter(Boolean);
  if (mFilter && !places.includes(mFilter)) mFilter = '';
  const shown = mFilter ? all.filter((m) => m.where === mFilter) : all;
  const txt = props.showText !== false;
  if (sz.k === 'xs') {
    const m = shown[0];
    return `<div class="sm-strip"><span class="sm-at">@</span>${m
      ? `<button class="sm-one" data-open="mention" data-i="${m.i}">${avatar(m.who)}<span class="sk-rt"><b>${esc(m.who)} <small>${esc(m.where)} · ${ago(m.ts)}</small></b>
        ${txt ? `<span>${esc(m.text)}</span>` : ''}</span></button>${shown.length > 1 ? `<em class="sm-more">+${shown.length - 1}</em>` : ''}`
      : '<span class="sk-none">No mentions lately.</span>'}</div>`;
  }
  const chips = places.length > 1 && sz.h >= 200
    ? `<div class="sm-chips"><button class="${mFilter ? '' : 'on'}" data-mf="">All</button>${places.map((p) => `<button class="${p === mFilter ? 'on' : ''}" data-mf="${esc(p)}">${esc(p === 'Direct message' ? 'DMs' : p)}</button>`).join('')}</div>` : '';
  const rows = shown.length ? shown.map((m) => `<button class="sm-row ${today(m.ts) ? 'new' : ''}" data-open="mention" data-i="${m.i}">${avatar(m.who)}
      <span class="sk-rt"><b>${esc(m.who)} <small>${esc(m.where)}</small><i>${ago(m.ts)}</i></b>${txt ? `<span>${esc(m.text)}</span>` : ''}</span></button>`).join('')
    : `<div class="sk-none">${only.length || hours ? 'No mentions match this widget\'s settings.' : 'No mentions lately. Enjoy the quiet.'}</div>`;
  return `<div class="sm"><div class="sm-head"><span class="sm-at">@</span><b>Mentions${s.team ? ` · ${esc(s.team)}` : ''}${s.messagesAt ? ` · ${Math.max(0, Math.floor((Date.now() - s.messagesAt) / 60000))}m ago` : ''}</b><em>${shown.length}</em>${chips}</div>
    <div class="sk-rows">${rows}</div></div>`;
}

function statusView(s, sz) {
  const st = s.status || {};
  const ps = presets();
  if (sz.k === 'xs') {
    return `<div class="ss-strip">${statusBlock(s)}${st.text ? '<button class="sk-pill" data-a="clear" aria-label="Clear status">✕</button>' : ''}</div>`;
  }
  const now = `<div class="ss-now"><span class="ss-emo">${st.text ? emoji(st.emoji) : '💬'}</span>
    <span class="ss-tx"><b>${st.text ? esc(st.text) : 'No status'}</b><small>${st.text ? (st.expires ? `Clears in ${until(st.expires)}` : 'Until you clear it') : 'Tap one below to set it'}</small></span>
    ${st.text ? '<button class="ss-clear" data-a="clear">✕ Clear</button>' : ''}</div>`;
  const tiles = ps.map((p, i) => {
    const on = st.text === p.text;
    return `<button class="ss-tile ${on ? 'on' : ''}" data-preset="${i}"><span class="ss-te">${emoji(p.code) || '💬'}</span>
      <span class="ss-tt">${esc(p.text)}</span><small>${p.minutes ? mins(p.minutes) : '&nbsp;'}</small></button>`;
  }).join('');
  return `<div class="ss ${sz.k}">${sz.h >= 170 ? now : ''}<div class="ss-grid">${tiles || '<div class="sk-none">Add status presets in this widget\'s settings.</div>'}</div></div>`;
}

function focusParts() {
  const [code, text] = String(props.focusPreset || ':headphones: | Focus time').split('|').map((x) => x.trim());
  return { emoji: /^:[\w+-]+:$/.test(code || '') ? code : '', text: text || 'Focus time' };
}

function focusView(s, sz) {
  const d = s.dnd || {};
  const on = !!(d.snoozed && d.until > Date.now());
  const left = on ? d.until - Date.now() : 0;
  const opts = snoozes();
  // The ring empties as the pause runs out: its length is the one started
  // here, or else the shortest preset it fits in.
  const total = Math.max(left, snoozeLen || (opts.find((m) => m * 60000 >= left) || 60) * 60000);
  const frac = on ? Math.max(0.02, Math.min(1, left / total)) : 0;
  const away = s.presence === 'away' || s.manualAway;
  const C = 2 * Math.PI * 44;
  const ring = `<svg class="sf-svg" viewBox="0 0 100 100"><circle class="sf-track" cx="50" cy="50" r="44"/>
    <circle class="sf-arc" cx="50" cy="50" r="44" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/></svg>`;
  const big = `<button class="sf-ring ${on ? 'on' : ''}" data-a="focus" aria-label="${on ? 'Resume notifications' : 'Pause notifications'}">${ring}
    <span class="sf-in"><span class="sf-ic">${on ? '🔕' : '🔔'}</span><b>${on ? until(d.until) : 'Pause'}</b><small>${on ? 'tap to resume' : `for ${mins(opts[0] || 60)}`}</small></span></button>`;
  const durs = `<div class="sf-durs">${opts.map((m) => `<button class="sf-dur" data-dur="${m}">${mins(m)}</button>`).join('')}</div>`;
  const pres = `<div class="sf-pres"><button class="${away ? '' : 'on'}" data-a="${away ? 'presence' : ''}"><i class="sk-pres on"></i>Active</button>
    <button class="${away ? 'on' : ''}" data-a="${away ? '' : 'presence'}"><i class="sk-pres away"></i>Away</button></div>`;
  if (sz.k === 'xs') {
    return `<div class="sf-strip">${big}<span class="sf-state"><b>${on ? 'Slack paused' : 'Slack alerts on'}</b><small>${on ? `${until(d.until)} left` : (away ? 'You are away' : 'You are active')}</small></span>
      <button class="sk-pill" data-a="presence" aria-label="Active or away">${away ? '🌙' : '🟢'}</button></div>`;
  }
  return `<div class="sf ${sz.wide ? 'row' : 'col'}">${big}<div class="sf-side">
    <div class="sf-lbl">${on ? 'Slack paused · change to' : 'Pause Slack alerts for'}</div>${durs}${pres}</div></div>`;
}

async function snooze(minutes) {
  snoozeLen = minutes * 60000;
  const ok = await act('slack.snooze', { minutes });
  if (ok && props.focusStatus) { const f = focusParts(); await act('slack.status', { emoji: f.emoji, text: f.text, minutes }); }
}
async function unsnooze() {
  snoozeLen = 0;
  const ok = await act('slack.endSnooze', {});
  const s = S();
  if (ok && props.focusStatus && s && s.status && s.status.text === focusParts().text) await act('slack.status', { emoji: '', text: '', minutes: 0 });
}

// ------------------------------------------------------------ sheets

function openSheet(html) { sheet.innerHTML = `<div class="sk-sheet">${html}<button class="sk-close">Close</button></div>`; sheet.hidden = false; }

function statusSheet() {
  const s = S();
  openSheet(`<h3>Set your status</h3>${chips(s)}<h3>Then clear it after</h3><div class="sk-presets" id="skAfter">
    ${[['0', 'Don\'t clear'], ['30', '30 min'], ['60', '1 hour'], ['240', '4 hours'], ['480', 'Today']].map(([v, l]) => `<button class="sk-chip" data-after="${v}">${l}</button>`).join('')}</div>`);
}
function snoozeSheet() {
  openSheet(`<h3>Pause notifications for</h3><div class="sk-presets">${snoozes().map((m) => `<button class="sk-chip big" data-snooze="${m}">${m >= 60 ? `${m / 60} h` : `${m} min`}</button>`).join('')}</div>`);
}

let pendingAfter = null;
sheet.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (e.target === sheet || (b && b.classList.contains('sk-close'))) { sheet.hidden = true; return; }
  if (!b) return;
  if (b.dataset.after !== undefined) {
    pendingAfter = Number(b.dataset.after);
    sheet.querySelectorAll('[data-after]').forEach((x) => x.classList.toggle('on', x === b));
    return;
  }
  if (b.dataset.preset !== undefined) {
    const p = presets()[Number(b.dataset.preset)];
    await act('slack.status', { emoji: p.code, text: p.text, minutes: pendingAfter !== null ? pendingAfter : p.minutes });
    pendingAfter = null;
    sheet.hidden = true;
    return;
  }
  if (b.dataset.a === 'clear') { await act('slack.status', { emoji: '', text: '', minutes: 0 }); sheet.hidden = true; return; }
  if (b.dataset.snooze) { await act('slack.snooze', { minutes: Number(b.dataset.snooze) }); sheet.hidden = true; }
});

app.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const s = S();
  b.classList.add('pop');
  setTimeout(() => b.classList.remove('pop'), 220);
  if (b.dataset.tab) { tab = b.dataset.tab; render(true); return; }
  if (b.dataset.mf !== undefined) { mFilter = b.dataset.mf; render(true); return; }
  if (b.dataset.dur) { await snooze(Number(b.dataset.dur)); return; }
  if (b.dataset.tabOpen) {
    // The strip has no room for lists; a sheet shows them.
    tab = b.dataset.tabOpen;
    openSheet(feed(s, 'sheet'));
    return;
  }
  if (b.dataset.preset !== undefined) {
    const p = presets()[Number(b.dataset.preset)];
    await act('slack.status', { emoji: p.code, text: p.text, minutes: p.minutes });
    return;
  }
  if (b.dataset.open) { if (!s.demo) act('slack.open', { kind: b.dataset.open, index: Number(b.dataset.i) }); return; }
  switch (b.dataset.a) {
    case 'status': statusSheet(); break;
    case 'focus': if (s.dnd && s.dnd.snoozed && s.dnd.until > Date.now()) await unsnooze(); else await snooze(snoozes()[0] || 60); break;
    case 'clear': await act('slack.status', { emoji: '', text: '', minutes: 0 }); break;
    case 'presence': await act('slack.presence', { away: !(s.presence === 'away' || s.manualAway) }); break;
    case 'snooze': snoozeSheet(); break;
    case 'unsnooze': await act('slack.endSnooze', {}); break;
    case 'open': if (!s.demo) act('slack.open', {}); break;
    default: break;
  }
});
sheet.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  const s = S();
  if (b && s && !s.demo) { act('slack.open', { kind: b.dataset.open, index: Number(b.dataset.i) }); sheet.hidden = true; }
  const t = e.target.closest('[data-tab]');
  if (t) { tab = t.dataset.tab; openSheet(feed(s, 'sheet')); }
});

edgeline.ready(() => {
  props = edgeline.props();
  edgeline.onProps((p) => { props = p; demo = null; render(true); });
  edgeline.subscribe('slack', (s) => { live = s; render(false); });
  render(true);
});
window.addEventListener('resize', () => render(true));
setInterval(() => render(false), 30000);
