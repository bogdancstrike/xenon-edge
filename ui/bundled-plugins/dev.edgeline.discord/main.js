// Discord Command Center: the tile. Data comes from the "discord" topic (the
// Discord app's local RPC, run by EdgeLine); buttons call discord.* actions.
// Everything is drawn as small sections that are redrawn only when their own
// data changes, so speaking rings can update many times a second cheaply.
'use strict';

const app = document.getElementById('app');
const toastsEl = document.getElementById('toasts');
const sheetEl = document.getElementById('sheet');
let props = {};
let live = null;            // last state from the provider
let demo = null;            // working copy of the sample data
const ui = {
  rail: null,               // 'fav' | 'inbox' | guild id
  tab: 'call',              // M size: call | nav | chat
  lowerTab: 'chat',         // vertical: nav | chat
  chatView: 'channel',      // channel | inbox
  chan: {},                 // guild id -> { list, at }
  favs: [],
  sheet: null,              // { kind: 'user'|'voice', id }
  armLeave: 0,
  seen: null,
  lastSpk: null,            // { id, at }: the last person heard (Now speaking)
  pickGuild: null,          // Channel view: the server whose channels are listed
};
const secs = new Map();
let layoutKey = '';

// ------------------------------------------------------------------ helpers

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeImg = (u) => (typeof u === 'string' && /^(edgeline-plugin:\/\/kit\/discord\/|data:image\/svg\+xml,)/.test(u) ? u : '');
const attr = (o) => esc(JSON.stringify(o));
// Which of the plugin's widgets this tile is (manifest "widgets"): the full
// Command Center, or one part of it on its own.
const VIEW = () => props.view || 'full';
const isDemo = () => !!props.demo || (edgeline.isPreview() && !(live && live.authenticated));
const S = () => (isDemo() ? (demo || (demo = JSON.parse(JSON.stringify(window.DEMO)))) : live);

function avatar(u, extra = '') {
  const src = safeImg(u && u.avatar);
  const initials = esc(String((u && (u.name || u.author)) || '?').slice(0, 1).toUpperCase());
  return `<div class="av${extra ? ` ${extra}` : ''}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">`
    : `<div style="width:100%;height:100%;display:grid;place-items:center;font-weight:800">${initials}</div>`}</div>`;
}

function ago(iso) {
  const t = Date.parse(iso);
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}
function clock(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}

// The subset of Discord markdown worth showing on a panel: bold, italics,
// inline code, mentions and links (opened through EdgeLine, which asks first).
function md(text) {
  let s = esc(text);
  s = s.replace(/`([^`\n]{1,200})`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]{1,300})\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*])\*([^*\n]{1,300})\*/g, '$1<i>$2</i>');
  s = s.replace(/(^|\s)(@[\w.\-]{1,32})/g, '$1<span class="at">$2</span>');
  s = s.replace(/https?:\/\/[^\s<>"']{3,300}/g, (u) => `<a data-act="link" data-a="${attr({ url: u.replace(/&amp;/g, '&') })}">${u.length > 48 ? `${u.slice(0, 45)}…` : u}</a>`);
  return s;
}

function toast(msg) { edgeline.toast(msg, { timeoutMs: 3500 }); }

function call(action, params) {
  if (isDemo()) { demoAct(action, params || {}); return Promise.resolve(true); }
  return edgeline.call(action, params || {}).catch((e) => { toast(e.message || String(e)); throw e; });
}

// ------------------------------------------------------------------ sample data actions

function demoAct(action, p) {
  const st = S();
  const v = st.voice;
  switch (action) {
    case 'discord.mute': v.settings.mute = !v.settings.mute; if (!v.settings.mute) v.settings.deaf = false; break;
    case 'discord.deaf': v.settings.deaf = !v.settings.deaf; v.settings.mute = v.settings.deaf || v.settings.mute; break;
    case 'discord.leave': v.channel = null; v.members = []; break;
    case 'discord.join': {
      const ch = Object.values(window.DEMO_CHANNELS).flat().find((c) => c.id === p.channelId);
      if (ch) { v.channel = { id: ch.id, name: ch.name, guildName: 'Sample server' }; v.members = (ch.members || []).length ? ch.members : [window.DEMO.voice.members[0]]; v.joinedAt = Date.now(); }
      break;
    }
    case 'discord.user': {
      const m = v.members.find((x) => x.id === p.userId);
      if (m) { if (p.volume != null) m.volume = p.volume; if (p.mute != null) m.localMute = p.mute; }
      break;
    }
    case 'discord.volume': if (p.input != null) v.settings.inputVolume = p.input; if (p.output != null) v.settings.outputVolume = p.output; break;
    case 'discord.noise': v.settings.noiseSuppression = !!p.on; break;
    case 'discord.notifications.read': st.notifications.unread = 0; break;
    case 'discord.notifications.clear': st.notifications.unread = 0; st.notifications.items = []; break;
    default:
  }
  render();
}

// ------------------------------------------------------------------ data for the channel list

async function loadChannels(guildId, force) {
  if (!guildId || guildId === 'fav' || guildId === 'inbox') return;
  if (isDemo()) { ui.chan[guildId] = { list: window.DEMO_CHANNELS[guildId] || [], at: Date.now() }; render(); return; }
  const c = ui.chan[guildId];
  if (c && !force && Date.now() - c.at < 20000) return;
  if (c && c.loading) return;
  ui.chan[guildId] = { ...(c || { list: [] }), loading: true, at: Date.now() };
  try {
    const [all, voice] = await Promise.all([
      edgeline.call('discord.channels', { guildId }),
      edgeline.call('discord.voiceChannels', { guildId }).catch(() => []),
    ]);
    const byId = new Map((voice || []).map((v) => [v.id, v]));
    ui.chan[guildId] = { list: (all || []).map((ch) => (ch.kind === 'voice' ? { ...ch, members: (byId.get(ch.id) || {}).members || [] } : ch)), at: Date.now() };
  } catch (e) {
    ui.chan[guildId] = { list: [], at: Date.now(), error: e.message };
  }
  render();
}

function isFav(id) { return ui.favs.some((f) => f.id === id); }
function toggleFav(item) {
  ui.favs = isFav(item.id) ? ui.favs.filter((f) => f.id !== item.id) : [...ui.favs, item].slice(-40);
  edgeline.storage.set('favs', ui.favs).catch(() => {});
  render();
}

// ------------------------------------------------------------------ layout

function sizeClass() {
  const w = innerWidth; const h = innerHeight;
  const vert = h > w * 1.15;
  if (!vert && (h < 290 || w < 430)) return { size: 's', vert };
  if (vert && w < 300) return { size: 's', vert };
  if (vert) return { size: w < 380 || h < 520 ? 'm' : 'v', vert };
  if (w < 860) return { size: 'm', vert };
  if (w < 1380) return { size: 'l', vert };
  return { size: 'xl', vert };
}

function panesFor(size) {
  const want = (k) => props[k] !== false;
  const chatFirst = props.priority === 'chat';
  if (size === 'xl') {
    const out = [];
    if (want('showRail')) out.push('rail');
    if (want('showChannels')) out.push('nav');
    out.push('stage');
    if (want('showChat')) out.push('chat');
    return out;
  }
  if (size === 'l') {
    const out = [];
    if (want('showRail')) out.push('rail');
    if (chatFirst && want('showChat')) out.push('stage', 'chat');
    else { if (want('showChannels')) out.push('nav'); out.push('stage'); }
    return out;
  }
  return [];
}

function columns(panes) {
  const chatFirst = props.priority === 'chat';
  return panes.map((p) => {
    if (p === 'rail') return '3.9em';
    if (p === 'nav') return 'minmax(12em, 17em)';
    if (p === 'stage') return chatFirst ? 'minmax(0, .85fr)' : 'minmax(0, 1.35fr)';
    return chatFirst ? 'minmax(0, 1.25fr)' : 'minmax(16em, .8fr)';
  }).join(' ');
}

function applyLook() {
  const b = document.body;
  const scale = (Number(props.textSize) || 100) / 100;
  b.style.setProperty('--user-scale', scale);
  b.style.setProperty('--scale', scale);
  if (props.accent) b.style.setProperty('--acc', props.accent);
  if (props.speakColor) b.style.setProperty('--speak', props.speakColor);
  if (props.gradA) b.style.setProperty('--grad-a', props.gradA);
  if (props.gradB) b.style.setProperty('--grad-b', props.gradB);
  b.className = [
    `th-${props.theme || 'midnight'}`, `sf-${props.surface || 'glass'}`, `st-${props.style || 'standard'}`,
    `ps-${props.cardStyle || 'cards'}`, props.avatarShape === 'squircle' ? 'av-squircle' : '',
  ].filter(Boolean).join(' ');
}

// Containers for the current layout; rebuilt only when the layout changes.
function shell() {
  const st = S();
  const { size, vert } = sizeClass();
  const setup = !st || !st.authenticated;
  const panes = panesFor(size);
  const view = VIEW();
  const key = [view, size, vert, setup, panes.join(','), ui.tab, ui.lowerTab, props.priority].join('|');
  if (key === layoutKey) return { size, vert, setup, panes };
  layoutKey = key;
  secs.clear();
  if (setup) {
    app.innerHTML = view === 'status' ? '<div class="mini pane" data-sec="setup"></div>' : '<div class="setup" data-sec="setup"></div>';
    return { size, vert, setup, panes };
  }
  if (view !== 'full') {
    const one = (sec, cls = '') => `<div class="shell v-one" style="grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)"><div class="pane ${cls}" data-sec="${sec}"></div></div>`;
    app.innerHTML = {
      voice: one('stage', 'stage v-voice'),
      speaker: one('spot', 'v-spot'),
      controls: one('controls', 'v-controls'),
      channels: one('join', 'v-join'),
      messages: one('inbox', 'v-inbox'),
      chat: `<div class="shell v-chat" style="grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)"><div class="chatpick" data-sec="chatpick"></div><div class="pane" data-sec="chat"></div></div>`,
      status: '<div class="mini pane" data-sec="mini"></div>',
    }[view] || one('stage', 'stage');
    return { size, vert, setup, panes };
  }
  if (size === 's') { app.innerHTML = '<div class="mini pane" data-sec="mini"></div>'; return { size, vert, setup, panes }; }
  if (size === 'm') {
    const main = { call: 'stage', nav: 'nav', chat: 'chat' }[ui.tab] || 'stage';
    app.innerHTML = `<div class="shell" style="grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)"><div class="top" data-sec="top"></div><div class="pane ${main === 'stage' ? 'stage' : ''}" data-sec="${main}"></div></div>`;
    return { size, vert, setup, panes };
  }
  if (size === 'v') {
    const lower = ui.lowerTab === 'nav' ? 'nav' : 'chat';
    app.innerHTML = `<div class="shell" style="grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1.1fr) minmax(0,1fr)"><div class="top" data-sec="top"></div><div class="pane stage" data-sec="stage"></div><div class="pane" data-sec="${lower}"></div></div>`;
    return { size, vert, setup, panes };
  }
  const cols = columns(panes);
  app.innerHTML = `<div class="shell" style="grid-template-rows:auto minmax(0,1fr);grid-template-columns:${cols}">
    <div class="top" data-sec="top" style="grid-column:1/-1"></div>
    ${panes.map((p) => `<div class="pane${p === 'stage' ? ' stage' : ''}${p === 'rail' ? ' railpane' : ''}" data-sec="${p}"></div>`).join('')}</div>`;
  return { size, vert, setup, panes };
}

function section(name, sig, build) {
  const el = app.querySelector(`[data-sec="${name}"]`);
  if (!el) return;
  const prev = secs.get(name);
  if (prev && prev.el === el && prev.sig === sig) return;
  el.innerHTML = build();
  secs.set(name, { el, sig });
}

// ------------------------------------------------------------------ sections

function selfFlags(st) {
  const s = (st.voice && st.voice.settings) || {};
  return { mute: !!s.mute, deaf: !!s.deaf };
}

function topSection(st, size) {
  const v = st.voice || {};
  const ch = v.channel;
  const unread = (st.notifications && st.notifications.unread) || 0;
  const ping = v.connection && v.connection.ping;
  const sig = JSON.stringify([ch && ch.id, ch && ch.name, unread, props.showPing && ping, size, ui.tab, ui.chatView, ui.lowerTab, st.user && st.user.name, isDemo()]);
  section('top', sig, () => {
    const tabs = size === 'm'
      ? `<div class="seg">${[['call', 'Call'], ['nav', 'Channels'], ['chat', 'Chat']].map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-a="${attr({ tab: k })}">${l}</button>`).join('')}</div>`
      : size === 'v'
        ? `<div class="seg">${[['chat', 'Chat'], ['nav', 'Channels']].map(([k, l]) => `<button class="${ui.lowerTab === k ? 'on' : ''}" data-act="lower" data-a="${attr({ tab: k })}">${l}</button>`).join('')}</div>`
        : '';
    return `<div class="brand"><div class="logo">${icon('head')}</div>${size === 'm' ? '' : '<span>Discord</span>'}</div>
      ${ch && size !== 'm' ? `<div class="crumb">${esc(ch.guildName || '')}${ch.guildName ? ' › ' : ''}${esc(ch.name)}</div>` : ''}
      ${isDemo() && innerWidth > 640 ? '<span class="chip">Sample data</span>' : ''}
      <div class="spacer"></div>${tabs}
      ${props.showPing !== false && ch && ping != null && innerWidth > 700 ? `<span class="chip ${ping < 80 ? 'good' : ping > 180 ? 'bad' : ''}">${icon('wifi')}${esc(ping)} ms</span>` : ''}
      <button class="iconbtn ${ui.chatView === 'inbox' ? 'on' : ''}" data-act="inbox" title="Messages">${icon('bell')}${unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
      <button class="iconbtn" data-act="voiceSheet" title="Voice settings">${icon('sliders')}</button>`;
  });
}

function railSection(st) {
  const guilds = st.guilds || [];
  const inVoice = st.voice && st.voice.channel && st.voice.channel.guildId;
  const unread = (st.notifications && st.notifications.unread) || 0;
  const sig = JSON.stringify([guilds.map((g) => g.id + g.icon), ui.rail, inVoice, unread]);
  section('rail', sig, () => `<div class="rail scroll">
      <button class="gi sys ${ui.rail === 'fav' ? 'on' : ''}" data-act="rail" data-a="${attr({ id: 'fav' })}" title="Favourites">${icon('star')}</button>
      <button class="gi sys ${ui.rail === 'inbox' ? 'on' : ''}" data-act="rail" data-a="${attr({ id: 'inbox' })}" title="Messages">${icon('chat')}${unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
      <div class="sep"></div>
      ${guilds.map((g) => `<button class="gi ${ui.rail === g.id ? 'on' : ''}" data-act="rail" data-a="${attr({ id: g.id })}" title="${esc(g.name)}">
        ${safeImg(g.icon) ? `<img src="${esc(g.icon)}" alt="" loading="lazy">` : `<span class="txt">${esc(g.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3))}</span>`}
        ${inVoice === g.id ? '<span class="live"></span>' : ''}</button>`).join('')}
    </div>`);
}

function channelRow(ch, st, guild) {
  const cur = st.voice && st.voice.channel && st.voice.channel.id === ch.id;
  const fav = { id: ch.id, name: ch.name, kind: ch.kind, guildId: guild && guild.id, guildName: guild && guild.name };
  const textOn = st.text && st.text.channel && st.text.channel.id === ch.id;
  if (ch.kind === 'voice') {
    const members = cur ? st.voice.members : (ch.members || []);
    return `<div class="ch ${cur ? 'in on' : ''}" data-act="join" data-a="${attr({ id: ch.id })}">
        ${icon('speaker')}<span class="nm">${esc(ch.name)}</span>
        <span class="star ${isFav(ch.id) ? 'on' : ''}" data-act="star" data-a="${attr(fav)}">${icon(isFav(ch.id) ? 'starOn' : 'star')}</span>
        <span class="join">${cur ? 'Here' : 'Join'}</span></div>
      ${members.slice(0, 12).map((m) => `<div class="vm" data-uid="${esc(m.id)}">${avatar(m)}<span class="nm">${esc(m.name)}</span>${m.deaf ? icon('headOff') : m.mute ? icon('micOff') : ''}</div>`).join('')}
      ${members.length > 12 ? `<div class="vm"><span class="nm">+${members.length - 12} more</span></div>` : ''}`;
  }
  return `<button class="ch ${textOn ? 'on' : ''}" data-act="text" data-a="${attr({ id: ch.id })}">${icon('hash')}<span class="nm">${esc(ch.name)}</span>
      <span class="star ${isFav(ch.id) ? 'on' : ''}" data-act="star" data-a="${attr(fav)}">${icon(isFav(ch.id) ? 'starOn' : 'star')}</span></button>`;
}

function navSection(st) {
  const guilds = st.guilds || [];
  let sel = ui.rail;
  if (!sel) sel = ui.rail = (st.voice && st.voice.channel && st.voice.channel.guildId) || (guilds[0] && guilds[0].id) || 'fav';
  if (props.showRail === false || sizeClass().size === 'm' || sizeClass().size === 'v') {
    // No rail: the list starts with a server picker.
  }
  const data = ui.chan[sel];
  const voiceSig = st.voice && st.voice.channel ? st.voice.members.map((m) => m.id + (m.mute ? 'm' : '') + (m.deaf ? 'd' : '')).join() : '';
  const sig = JSON.stringify([sel, data && data.at, data && data.loading, ui.favs.length, ui.favs.map((f) => f.id).join(), voiceSig, st.voice && st.voice.channel && st.voice.channel.id, st.text && st.text.channel && st.text.channel.id, guilds.length, st.notifications && st.notifications.items.length, props.showRail, sizeClass().size]);
  section('nav', sig, () => {
    const railless = props.showRail === false || ['m', 'v'].includes(sizeClass().size);
    const picker = railless ? `<div class="quick" style="justify-content:flex-start;padding:.6em .7em .1em">
        <button data-act="rail" data-a="${attr({ id: 'fav' })}" style="${sel === 'fav' ? 'background:var(--acc);color:#fff' : ''}">${icon('star')}Favourites</button>
        ${guilds.map((g) => `<button data-act="rail" data-a="${attr({ id: g.id })}" style="${sel === g.id ? 'background:var(--acc);color:#fff' : ''}">${esc(g.name)}</button>`).join('')}</div>` : '';
    if (sel === 'fav') {
      return `${picker}<div class="kick">Favourites</div><div class="scroll">${ui.favs.length
        ? ui.favs.map((f) => channelRow({ id: f.id, name: f.name, kind: f.kind, members: [] }, st, { id: f.guildId, name: f.guildName })).join('')
        : '<div class="note">Tap the star next to a channel to keep it here.</div>'}</div>`;
    }
    if (sel === 'inbox') return `${picker}<div class="kick">Messages</div>${inboxList(st)}`;
    const g = guilds.find((x) => x.id === sel);
    if (!data) { setTimeout(() => loadChannels(sel), 0); }
    const list = (data && data.list) || [];
    const voice = list.filter((c) => c.kind === 'voice');
    const text = list.filter((c) => c.kind !== 'voice');
    return `${picker}<div class="pane-head"><span class="grow">${esc(g ? g.name : '')}</span>${data && data.loading ? '<span class="spin"></span>' : ''}</div>
      <div class="scroll">
        ${data && data.error ? `<div class="note err">${esc(data.error)}</div>` : ''}
        ${voice.length ? `<div class="kick">Voice</div>${voice.map((c) => channelRow(c, st, g)).join('')}` : ''}
        ${text.length ? `<div class="kick">Text</div>${text.map((c) => channelRow(c, st, g)).join('')}` : ''}
        ${!list.length && data && !data.loading && !data.error ? '<div class="note">No channels you can see here.</div>' : ''}
      </div>`;
  });
}

function participants(st) {
  const v = st.voice;
  return v.members.slice().sort((a, b) => (b.isMe - a.isMe) || a.name.localeCompare(b.name));
}

function stageSection(st) {
  const v = st.voice || {};
  const ch = v.channel;
  const me = selfFlags(st);
  const members = ch ? participants(st) : [];
  const n = members.length;
  const membersSig = members.map((m) => [m.id, m.name, m.mute, m.deaf, m.localMute, m.volume, m.video, m.stream, safeImg(m.avatar)].join(':')).join('|');
  const sig = JSON.stringify([ch && ch.id, ch && ch.name, membersSig, me, v.locked, ui.armLeave > Date.now(), props.showTimer, props.showUnavailable, props.cardStyle, props.showBar, ui.favs.length, innerWidth, innerHeight]);
  const bar = VIEW() !== 'voice' || props.showBar;
  section('stage', sig, () => {
    if (!ch) {
      const favVoice = ui.favs.filter((f) => f.kind === 'voice').slice(0, 8);
      return `<div class="idle"><div class="ring">${icon('head')}</div>
        <div><div class="big" style="font-weight:800;font-size:1.15em">Not in a voice channel</div>
        <div class="note" style="padding:.3em 0 0">Pick a channel to join${favVoice.length ? ', or tap a favourite' : ' from the list'}.</div></div>
        ${favVoice.length ? `<div class="quick">${favVoice.map((f) => `<button data-act="join" data-a="${attr({ id: f.id })}">${icon('speaker')}${esc(f.name)}</button>`).join('')}</div>` : ''}
      </div>${bar ? controlBar(st, me, false) : ''}`;
    }
    // Avatar size: the largest that fits every card in the room's area.
    const pane = app.querySelector('[data-sec="stage"]');
    const base = parseFloat(getComputedStyle(document.body).fontSize) || 16;
    const W = (pane ? pane.clientWidth : innerWidth) / base - 1.6;
    const H = (pane ? pane.clientHeight : innerHeight) / base - (v.locked ? 1.9 : 0) - (bar ? 7.6 : 3.4);
    let pav = 2.2;
    for (let cols = 1; cols <= Math.max(1, n); cols++) {
      const rows = Math.ceil(Math.max(1, n) / cols);
      const fit = Math.min(W / cols - 0.7 - 2.6, H / rows - 0.7 - 3.4);
      if (fit > pav) pav = fit;
    }
    pav = Math.min(props.cardStyle === 'list' ? 2.2 : 9, pav);
    return `<div class="pane-head">${icon('speaker')}<span class="grow">${esc(ch.name)}</span>
        <span class="sub">${n} ${n === 1 ? 'person' : 'people'}</span>
        ${props.showTimer !== false && v.joinedAt ? `<span class="timer" data-since="${v.joinedAt}">${dur(Date.now() - v.joinedAt)}</span>` : ''}</div>
      ${v.locked ? `<div class="lockmsg">${icon('lock')}Voice settings are controlled by another app, so mute, deafen and volumes are read-only.</div>` : ''}
      <div class="room" style="--pav:${pav.toFixed(2)}em">${members.map((m) => `
        <button class="p ${m.isMe ? 'me' : ''}" data-uid="${esc(m.id)}" data-act="user" data-a="${attr({ id: m.id })}" style="width:${(pav + 2.6).toFixed(2)}em">
          ${avatar(m)}
          <span class="flags">${m.deaf ? `<span class="flag">${icon('headOff')}</span>` : m.mute ? `<span class="flag">${icon('micOff')}</span>` : ''}${m.localMute && !m.isMe ? `<span class="flag grey">${icon('volume')}</span>` : ''}${m.stream ? `<span class="flag blue">${icon('live')}</span>` : ''}${m.video ? `<span class="flag blue">${icon('video')}</span>` : ''}</span>
          <span class="nm">${esc(m.name)}</span>
          ${!m.isMe && m.volume !== 100 ? `<span class="vol">${m.volume}%</span>` : ''}
        </button>`).join('')}</div>
      ${bar ? controlBar(st, me, true) : ''}`;
  });
}

function controlBar(st, me, inCall) {
  const na = props.showUnavailable
    ? ['cam', 'screen', 'sound'].map((k) => `<button class="cb na" data-act="na" data-a="${attr({ what: { cam: 'Camera', screen: 'Screen share', sound: 'Soundboard' }[k] })}" title="Not available">${icon(k)}<svg class="lockb ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">${window.ICONS.lock}</svg></button>`).join('')
    : '';
  const armed = ui.armLeave > Date.now();
  return `<div class="bar">
    <button class="cb ${me.mute ? 'active' : ''}" data-act="mute" title="Mute">${icon(me.mute ? 'micOff' : 'mic')}<span class="lbl">${me.mute ? 'Unmute' : 'Mute'}</span></button>
    <button class="cb ${me.deaf ? 'active' : ''}" data-act="deaf" title="Deafen">${icon(me.deaf ? 'headOff' : 'head')}<span class="lbl">${me.deaf ? 'Undeafen' : 'Deafen'}</span></button>
    ${na}
    <button class="cb" data-act="voiceSheet" title="Voice settings">${icon('sliders')}</button>
    ${inCall ? `<button class="cb end ${armed ? 'arm' : ''}" data-act="leave" title="Leave">${icon('hang')}${armed ? '<span class="lbl">Tap again</span>' : ''}</button>` : ''}
  </div>`;
}

function inboxList(st) {
  const items = (st.notifications && st.notifications.items) || [];
  const show = props.showMessageText !== false;
  if (!items.length) return '<div class="empty"><div>No new messages since EdgeLine connected.<br><span style="font-size:.85em">Mentions and DMs that Discord notifies you about show up here.</span></div></div>';
  return `<div class="scroll">${items.map((n) => `<button class="n" data-act="openNote" data-a="${attr({ ch: n.channelId })}">${avatar(n)}
    <div class="body"><div class="t"><span>${esc(n.title)}</span><time>${esc(ago(n.time))}</time></div>
    <div class="b ${show ? '' : 'hidden-text'}">${esc(n.body)}</div></div></button>`).join('')}</div>`;
}

function chatSection(st) {
  const previous = app.querySelector('[data-sec="chat"] [data-stick]');
  const stick = !previous || previous.scrollHeight - previous.scrollTop - previous.clientHeight < 16
    || ui.lastTextChannel !== st.text?.channel?.id;
  const offset = previous?.scrollTop || 0;
  ui.lastTextChannel = st.text?.channel?.id;
  const t = st.text || {};
  const items = (st.notifications && st.notifications.items) || [];
  const msgs = t.messages || [];
  const view = ui.chatView === 'inbox' || !t.channel ? 'inbox' : 'channel';
  const sig = JSON.stringify([view, t.channel && t.channel.id, msgs.length, msgs.length && msgs[msgs.length - 1].id, msgs.length && msgs[msgs.length - 1].content, items.length, items[0] && items[0].id, props.showMessageText, Math.floor(Date.now() / 60000)]);
  section('chat', sig, () => {
    const head = `<div class="pane-head">${view === 'inbox' ? `${icon('bell')}<span class="grow">Messages</span><span class="sub">from Discord notifications</span>`
      : `${icon('hash')}<span class="grow">${esc(t.channel.name)}</span><span class="sub">${esc(t.channel.guildName || '')}</span>
         <button class="iconbtn" data-act="openText" data-a="${attr({ ch: t.channel.id })}" title="Open in Discord">${icon('open')}</button>`}
      ${t.channel ? `<div class="seg"><button class="${view === 'channel' ? 'on' : ''}" data-act="chatView" data-a="${attr({ v: 'channel' })}">#</button><button class="${view === 'inbox' ? 'on' : ''}" data-act="chatView" data-a="${attr({ v: 'inbox' })}">${icon('bell')}</button></div>` : ''}</div>`;
    if (view === 'inbox' && VIEW() === 'chat' && !t.channel) return `<div class="empty"><div>${icon('hash')}<br>Pick a channel above to read it here, live.</div></div>`;
    if (view === 'inbox') return head + inboxList(st);
    const show = props.showMessageText !== false;
    let prev = null;
    const me = st.user && (st.user.name || '').toLowerCase();
    const rows = msgs.map((m) => {
      const cont = prev && prev.authorId === m.authorId && Date.parse(m.time) - Date.parse(prev.time) < 5 * 60000;
      prev = m;
      const mention = m.mentions || (me && new RegExp(`@${me.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(m.content || ''));
      return `<div class="m ${cont ? 'cont' : ''} ${mention ? 'mention' : ''}">${avatar(m)}<div class="body">
        <div class="who"><b style="${m.color ? `color:${esc(m.color)}` : ''}">${esc(m.author)}</b><time>${esc(clock(m.time))}</time></div>
        <div class="txt ${show ? '' : 'hidden-text'}">${md(m.content)}</div>
        ${m.attachments || m.embeds ? `<div class="att">${m.attachments ? `${m.attachments} attachment${m.attachments > 1 ? 's' : ''}` : ''}${m.attachments && m.embeds ? ' · ' : ''}${m.embeds ? `${m.embeds} embed${m.embeds > 1 ? 's' : ''}` : ''}</div>` : ''}
      </div></div>`;
    }).join('');
    return `${head}<div class="scroll" data-stick="1"><div class="msgs">${rows || '<div class="note">No recent messages.</div>'}</div></div>
      <div class="compose">${icon('lock')}Reading only: Discord does not let other apps send messages.</div>`;
  });
  const sc = app.querySelector('[data-sec="chat"] [data-stick]');
  if (sc) sc.scrollTop = stick ? sc.scrollHeight : offset;
}

function miniSection(st) {
  const v = st.voice || {};
  const ch = v.channel;
  const me = selfFlags(st);
  const members = ch ? participants(st) : [];
  const sig = JSON.stringify([ch && ch.id, ch && ch.name, members.map((m) => m.id + safeImg(m.avatar)).join(), me, ui.armLeave > Date.now(), (st.notifications || {}).unread]);
  section('mini', sig, () => `
    <div class="who">${ch ? members.slice(0, 6).map((m) => avatar(m, '') .replace('class="av"', `class="av" data-uid="${esc(m.id)}"`)).join('') : `<div class="av" style="display:grid;place-items:center;color:var(--text3)">${icon('head')}</div>`}
      <div class="meta"><b>${ch ? esc(ch.name) : 'Not in voice'}</b><span>${ch ? `${members.length} in call${props.showTimer !== false && v.joinedAt ? ` · <span class="timer" data-since="${v.joinedAt}">${dur(Date.now() - v.joinedAt)}</span>` : ''}` : esc((st.user && st.user.name) || '')}</span></div></div>
    <button class="cb ${me.mute ? 'active' : ''}" data-act="mute">${icon(me.mute ? 'micOff' : 'mic')}</button>
    <button class="cb ${me.deaf ? 'active' : ''}" data-act="deaf">${icon(me.deaf ? 'headOff' : 'head')}</button>
    ${ch ? `<button class="cb end ${ui.armLeave > Date.now() ? 'arm' : ''}" data-act="leave">${icon('hang')}</button>` : ''}`);
}

// ------------------------------------------------------------------ the smaller widgets

function callHead(st, extra = '') {
  const v = st.voice || {};
  const ch = v.channel;
  if (!ch) return `<div class="pane-head">${icon('speaker')}<span class="grow">Not in a voice channel</span>${extra}</div>`;
  return `<div class="pane-head">${icon('speaker')}<span class="grow">${esc(ch.name)}</span>
    ${ch.guildName && innerWidth > 420 ? `<span class="sub">${esc(ch.guildName)}</span>` : ''}
    ${props.showTimer !== false && v.joinedAt ? `<span class="timer" data-since="${v.joinedAt}">${dur(Date.now() - v.joinedAt)}</span>` : ''}${extra}</div>`;
}

function idleBlock(st, sub) {
  const favVoice = ui.favs.filter((f) => f.kind === 'voice').slice(0, 6);
  return `<div class="idle"><div class="ring">${icon('head')}</div>
    <div><div class="big" style="font-weight:800;font-size:1.1em">Not in a voice channel</div>
    <div class="note" style="padding:.3em 0 0">${esc(sub)}</div></div>
    ${favVoice.length ? `<div class="quick">${favVoice.map((f) => `<button data-act="join" data-a="${attr({ id: f.id })}">${icon('speaker')}${esc(f.name)}</button>`).join('')}</div>` : ''}</div>`;
}

// Now speaking: whoever talks, big; the last voice heard when it is quiet.
function spotSection(st) {
  const v = st.voice || {};
  const ch = v.channel;
  const members = ch ? participants(st) : [];
  const talking = new Set(st.speaking || []);
  const now = members.filter((m) => talking.has(m.id) && !m.mute && !m.deaf).slice(0, 3);
  if (now.length) ui.lastSpk = { id: now[0].id, at: Date.now() };
  const last = !now.length && ui.lastSpk ? members.find((m) => m.id === ui.lastSpk.id) : null;
  const quietFor = last ? Math.floor((Date.now() - ui.lastSpk.at) / 1000) : 0;
  const strip = props.spotStrip !== false && innerHeight > 200;
  const sig = JSON.stringify([ch && ch.id, ch && ch.name, now.map((m) => m.id), last && last.id, last && Math.min(60, Math.floor(quietFor / 10)),
    members.map((m) => [m.id, m.mute, m.deaf, safeImg(m.avatar)].join(':')).join('|'), strip, props.showTimer, innerWidth, innerHeight]);
  section('spot', sig, () => {
    if (!ch) return idleBlock(st, 'The person talking shows here, big.');
    const base = parseFloat(getComputedStyle(document.body).fontSize) || 16;
    const W = innerWidth / base - 1.6;
    const H = innerHeight / base - (strip ? 7.4 : 4.4);
    const n = Math.max(1, now.length);
    const size = Math.max(2.4, Math.min(H - 2.4, W / n - 2.2, 11));
    const person = (m, on) => `<div class="spot-p ${on ? 'on' : 'past'}" data-uid="${esc(m.id)}" style="--sz:${size.toFixed(2)}em">
        ${avatar(m)}<div class="spot-name">${esc(m.name)}${on ? '<span class="eq"><i></i><i></i><i></i><i></i></span>' : ''}</div>
        ${on ? '' : `<div class="spot-sub">${quietFor < 5 ? 'just now' : quietFor < 60 ? `${quietFor} s ago` : `${Math.floor(quietFor / 60)} min ago`}</div>`}</div>`;
    const body = now.length
      ? `<div class="spot-now n${now.length}">${now.map((m) => person(m, true)).join('')}</div>`
      : last
        ? `<div class="spot-now quiet">${person(last, false)}</div>`
        : `<div class="spot-now quiet"><div class="spot-q">${icon('mic')}<span>Quiet in here</span></div></div>`;
    return `${callHead(st, `<span class="sub">${members.length} ${members.length === 1 ? 'person' : 'people'}</span>`)}${body}
      ${strip ? `<div class="spot-strip">${members.map((m) => `<span class="spot-mini" data-uid="${esc(m.id)}" title="${esc(m.name)}">${avatar(m)}</span>`).join('')}</div>` : ''}`;
  });
}

// Voice controls: big buttons, and the sliders of the voice settings sheet.
function controlsSection(st) {
  const a = document.activeElement;
  if (a && app.contains(a) && a.type === 'range') return;     // dragging: keep the slider
  const v = st.voice || {};
  const ch = v.channel;
  const s = v.settings || {};
  const me = selfFlags(st);
  const ping = v.connection && v.connection.ping;
  const armed = ui.armLeave > Date.now();
  const wide = innerWidth > innerHeight * 1.7 && innerWidth > 520;
  const sliders = props.ctlSliders !== false && (wide ? innerHeight > 110 : innerHeight > 230);
  const sig = JSON.stringify([ch && ch.id, ch && ch.name, me, s.inputVolume, s.outputVolume, s.noiseSuppression, v.locked, armed, props.showPing !== false && ping, sliders, wide, props.showTimer, innerWidth, innerHeight]);
  section('controls', sig, () => {
    const btn = (act, on, ic, label, cls = '') => `<button class="big ${on ? 'active' : ''} ${cls}" data-act="${act}" ${v.locked ? 'disabled' : ''}>${icon(ic)}<span>${label}</span></button>`;
    return `<div class="ctl ${wide ? 'wide' : ''}">
      <div class="ctl-head"><span class="dot ${ch ? 'on' : ''}"></span><b>${ch ? esc(ch.name) : 'Not in a call'}</b>
        ${ch && v.joinedAt && props.showTimer !== false ? `<span class="timer" data-since="${v.joinedAt}">${dur(Date.now() - v.joinedAt)}</span>` : ''}
        <span class="spacer"></span>
        ${props.showPing !== false && ch && ping != null ? `<span class="chip ${ping < 80 ? 'good' : ping > 180 ? 'bad' : ''}">${icon('wifi')}${esc(ping)} ms</span>` : ''}</div>
      ${v.locked ? `<div class="lockmsg">${icon('lock')}Another app controls voice settings right now.</div>` : ''}
      <div class="ctl-body">
        <div class="ctl-btns">
          ${btn('mute', me.mute, me.mute ? 'micOff' : 'mic', me.mute ? 'Unmute' : 'Mute')}
          ${btn('deaf', me.deaf, me.deaf ? 'headOff' : 'head', me.deaf ? 'Undeafen' : 'Deafen')}
          ${ch ? `<button class="big end ${armed ? 'arm' : ''}" data-act="leave">${icon('hang')}<span>${armed ? 'Tap again' : 'Leave'}</span></button>` : ''}
        </div>
        ${sliders ? `<div class="ctl-sl">
          <div class="row"><label>${icon('mic')}Mic</label><input type="range" min="0" max="100" step="1" value="${s.inputVolume ?? 100}" data-k="inVol" ${v.locked ? 'disabled' : ''}><span class="val">${s.inputVolume ?? '–'}%</span></div>
          <div class="row"><label>${icon('volume')}Output</label><input type="range" min="0" max="200" step="1" value="${s.outputVolume ?? 100}" data-k="outVol" ${v.locked ? 'disabled' : ''}><span class="val">${s.outputVolume ?? '–'}%</span></div>
          <div class="row"><label>${icon('sliders')}Noise suppression</label><button class="tog ${s.noiseSuppression ? 'on' : ''}" data-act="noise" data-a="${attr({ on: !s.noiseSuppression })}"></button>
            <span class="spacer"></span><button class="iconbtn" data-act="voiceSheet" title="Devices and more">${icon('gear')}</button></div>
        </div>` : ''}
      </div></div>`;
  });
}

// Quick join: voice channels as tiles with who is inside.
function joinSection(st) {
  const guilds = st.guilds || [];
  const v = st.voice || {};
  const cur = v.channel && v.channel.id;
  if (!ui.rail || ui.rail === 'inbox') ui.rail = (v.channel && v.channel.guildId) || (ui.favs.some((f) => f.kind === 'voice') ? 'fav' : (guilds[0] && guilds[0].id)) || 'fav';
  const sel = ui.rail;
  const data = ui.chan[sel];
  if (sel !== 'fav' && !data) setTimeout(() => loadChannels(sel), 0);
  const list = sel === 'fav'
    ? ui.favs.filter((f) => f.kind === 'voice').map((f) => ({ id: f.id, name: f.name, kind: 'voice', members: [], guildName: f.guildName }))
    : ((data && data.list) || []).filter((c) => c.kind === 'voice');
  const g = guilds.find((x) => x.id === sel);
  const sig = JSON.stringify([sel, data && data.at, data && data.loading, data && data.error, ui.favs.map((f) => f.id).join(), cur,
    cur ? v.members.map((m) => m.id).join() : '', guilds.map((x) => x.id).join(), ui.armLeave > Date.now(), innerWidth]);
  section('join', sig, () => {
    const armed = ui.armLeave > Date.now();
    const tile = (c) => {
      const here = c.id === cur;
      const who = here ? participants(st) : (c.members || []);
      const fav = { id: c.id, name: c.name, kind: 'voice', guildId: c.guildId || (g && g.id), guildName: c.guildName || (g && g.name) };
      return `<button class="jt ${here ? 'on' : ''}" data-act="join" data-a="${attr({ id: c.id })}">
        <div class="jt-top">${icon('speaker')}<b>${esc(c.name)}</b>
          <span class="star ${isFav(c.id) ? 'on' : ''}" data-act="star" data-a="${attr(fav)}">${icon(isFav(c.id) ? 'starOn' : 'star')}</span></div>
        <div class="jt-who">${who.slice(0, 5).map((m) => `<span data-uid="${esc(m.id)}">${avatar(m)}</span>`).join('')}${who.length > 5 ? `<span class="more">+${who.length - 5}</span>` : ''}</div>
        <div class="jt-foot">${here ? `${icon('check')}You are here` : who.length ? `${who.length} inside · Join` : sel === 'fav' ? 'Join' : 'Empty · Join'}</div></button>`;
    };
    return `<div class="pane-head">${icon('speaker')}<span class="grow">${sel === 'fav' ? 'Favourite channels' : esc(g ? g.name : 'Voice channels')}</span>
        ${data && data.loading ? '<span class="spin"></span>' : ''}
        ${cur ? `<button class="chipbtn end ${armed ? 'arm' : ''}" data-act="leave">${icon('hang')}${armed ? 'Tap again' : 'Leave'}</button>` : ''}</div>
      <div class="quick pick">
        <button class="${sel === 'fav' ? 'on' : ''}" data-act="rail" data-a="${attr({ id: 'fav' })}">${icon('star')}Favourites</button>
        ${guilds.map((x) => `<button class="${sel === x.id ? 'on' : ''}" data-act="rail" data-a="${attr({ id: x.id })}">${esc(x.name)}</button>`).join('')}</div>
      <div class="scroll"><div class="jgrid">${list.map(tile).join('')}</div>
        ${data && data.error ? `<div class="note err">${esc(data.error)}</div>` : ''}
        ${!list.length && !(data && data.loading) ? `<div class="note">${sel === 'fav' ? 'Star a voice channel (pick a server above) to keep it here.' : 'No voice channels you can see here.'}</div>` : ''}</div>`;
  });
}

// Messages: the inbox on its own.
function inboxSection(st) {
  const n = st.notifications || { items: [], unread: 0 };
  const sig = JSON.stringify([n.items.length, n.items[0] && n.items[0].id, n.unread, props.showMessageText, Math.floor(Date.now() / 60000)]);
  section('inbox', sig, () => `<div class="pane-head">${icon('bell')}<span class="grow">Messages</span>
      ${n.unread ? `<span class="badge inline">${n.unread > 99 ? '99+' : n.unread} new</span>` : ''}
      ${n.unread ? `<button class="iconbtn" data-act="markRead" title="Mark as read">${icon('check')}</button>` : ''}
      ${n.items.length ? `<button class="iconbtn" data-act="clearNotes" title="Clear the list">${icon('x')}</button>` : ''}</div>
    ${inboxList(st)}`);
}

// Channel view: favourites and servers to pick a text channel from.
function chatPickSection(st) {
  const guilds = st.guilds || [];
  const sel = ui.pickGuild;
  const data = sel && ui.chan[sel];
  if (sel && !data) setTimeout(() => loadChannels(sel), 0);
  const cur = st.text && st.text.channel && st.text.channel.id;
  const chans = sel ? ((data && data.list) || []).filter((c) => c.kind !== 'voice') : ui.favs.filter((f) => f.kind !== 'voice');
  const sig = JSON.stringify([sel, data && data.at, data && data.loading, ui.favs.map((f) => f.id).join(), cur, guilds.map((g) => g.id).join(), innerHeight > 260]);
  section('chatpick', sig, () => `<div class="quick pick">
      <button class="${!sel ? 'on' : ''}" data-act="pickGuild" data-a="${attr({ id: null })}">${icon('star')}Favourites</button>
      ${guilds.map((g) => `<button class="${sel === g.id ? 'on' : ''}" data-act="pickGuild" data-a="${attr({ id: g.id })}">${esc(g.name)}</button>`).join('')}</div>
    ${innerHeight > 260 || !cur ? `<div class="quick pick chans">${chans.map((c) => `<button class="${cur === c.id ? 'on' : ''}" data-act="text" data-a="${attr({ id: c.id, name: c.name })}">${icon('hash')}${esc(c.name)}</button>`).join('')}
      ${!chans.length ? `<span class="note" style="padding:.2em .3em">${sel ? (data && data.loading ? 'Loading…' : 'No text channels here.') : 'Pick a server, or star text channels in the Command Center.'}</span>` : ''}</div>` : ''}`);
}

function setupSection(st, size) {
  const configured = !!(st && st.configured);
  const running = !!(st && st.running);
  const authed = !!(st && st.authenticated);
  const sig = JSON.stringify([configured, running, authed, st && st.authorizing, st && st.error, size, VIEW(), innerWidth, innerHeight]);
  if (VIEW() === 'status' || (VIEW() !== 'full' && (innerHeight < 230 || innerWidth < 360))) size = 's';
  section('setup', sig, () => {
    const steps = [
      [configured, 'Add your Discord app in EdgeLine', 'EdgeLine › Plugins › Discord Command Center › Set up'],
      [running, 'Start the Discord app', 'The desktop app (deb, snap or Flatpak)'],
      [authed, 'Allow EdgeLine inside Discord', 'Discord shows a one-time prompt'],
    ];
    const now = steps.findIndex((s) => !s[0]);
    const err = st && st.error && !/not running/i.test(st.error) ? `<div class="err">${esc(st.error)}</div>` : '';
    const action = configured && running && !authed
      ? (st.authorizing ? '<div class="note" style="padding:0"><span class="spin"></span> Waiting for you to approve in Discord…</div>'
        : '<div><button class="btn pri" data-act="connect">Connect Discord</button></div>')
      : '';
    if (size === 's') {
      const s = steps[now] || steps[2];
      return `<div class="mini" style="width:100%"><div class="brand"><div class="logo">${icon('head')}</div></div><div class="meta" style="flex:1;min-width:0"><b>${esc(s[1])}</b><span style="color:var(--text3);font-size:.8em">${esc(s[2])}</span></div>${configured && running && !authed && !st.authorizing ? '<button class="btn pri" data-act="connect">Connect</button>' : ''}</div>`;
    }
    return `<div class="hero"><div class="logo">${icon('head')}</div><h2>Discord on your panel</h2>
        <p>See who is talking, mute and deafen, set each person's volume, and keep up with channels, through the Discord app on this computer.</p>${err}${action}</div>
      <div class="steps">${steps.map((s, i) => `<div class="step ${s[0] ? 'ok' : i === now ? 'now' : ''}"><span class="dot">${s[0] ? icon('check') : i + 1}</span><div><div>${esc(s[1])}</div><div style="font-size:.8em;color:var(--text3);font-weight:500">${esc(s[2])}</div></div></div>`).join('')}</div>`;
  });
}

// ------------------------------------------------------------------ sheets

function openSheet(kind, id) { ui.sheet = { kind, id }; drawSheet(); }
function closeSheet() { ui.sheet = null; sheetEl.hidden = true; sheetEl.innerHTML = ''; }

function drawSheet() {
  if (!ui.sheet) return;
  const st = S();
  if (!st || !st.voice) { closeSheet(); return; }
  if (document.activeElement && sheetEl.contains(document.activeElement) && document.activeElement.type === 'range') return;
  const s = st.voice.settings || {};
  if (ui.sheet.kind === 'user') {
    const m = st.voice.members.find((x) => x.id === ui.sheet.id);
    if (!m) { closeSheet(); return; }
    if (m.isMe) { ui.sheet = { kind: 'voice' }; drawSheet(); return; }
    sheetEl.innerHTML = `<div class="card"><h3>${avatar(m).replace('class="av"', 'class="av" style="width:2.6em;height:2.6em"')}<span class="grow">${esc(m.name)}</span><button class="iconbtn" data-act="close">${icon('x')}</button></h3>
      <div class="row"><label>Volume</label><input type="range" min="0" max="200" step="5" value="${m.volume}" data-k="userVol" data-id="${esc(m.id)}"><span class="val">${m.volume}%</span></div>
      <div class="row"><label>Mute for me</label><button class="tog ${m.localMute ? 'on' : ''}" data-act="userMute" data-a="${attr({ id: m.id, on: !m.localMute })}"></button><span class="note" style="padding:0">Only you stop hearing them.</span></div>
      <div class="acts"><button class="btn" data-act="userReset" data-a="${attr({ id: m.id })}">Reset to 100%</button><button class="btn pri" data-act="close">Done</button></div></div>`;
  } else {
    const dev = (side) => {
      const list = s[`${side}Devices`] || [];
      if (!list.length) return `<span class="note" style="padding:0">${esc(s[`${side}Device`] || 'Default')}</span>`;
      return `<select data-k="device" data-side="${side}">${list.map((d) => `<option value="${esc(d.id)}" ${d.id === s[`${side}DeviceId`] || d.name === s[`${side}Device`] ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`;
    };
    sheetEl.innerHTML = `<div class="card"><h3>${icon('sliders')}<span class="grow">Voice settings</span><button class="iconbtn" data-act="close">${icon('x')}</button></h3>
      ${st.voice.locked ? `<div class="lockmsg" style="margin:.8em 0 0">${icon('lock')}Another app controls voice settings right now.</div>` : ''}
      <div class="row"><label>Microphone</label>${dev('input')}</div>
      <div class="row"><label>Mic volume</label><input type="range" min="0" max="100" step="1" value="${s.inputVolume ?? 100}" data-k="inVol"><span class="val">${s.inputVolume ?? '–'}%</span></div>
      <div class="row"><label>Output</label>${dev('output')}</div>
      <div class="row"><label>Output volume</label><input type="range" min="0" max="200" step="1" value="${s.outputVolume ?? 100}" data-k="outVol"><span class="val">${s.outputVolume ?? '–'}%</span></div>
      <div class="row"><label>Noise suppression</label><button class="tog ${s.noiseSuppression ? 'on' : ''}" data-act="noise" data-a="${attr({ on: !s.noiseSuppression })}"></button></div>
      <div class="row"><label>Mute</label><button class="tog ${s.mute ? 'on' : ''}" data-act="mute"></button><label style="min-width:0">Deafen</label><button class="tog ${s.deaf ? 'on' : ''}" data-act="deaf"></button></div>
      <div class="acts"><button class="btn pri" data-act="close">Done</button></div></div>`;
  }
  sheetEl.hidden = false;
}

// Volume sliders send at most every 90 ms while dragging, and once at the end.
const pending = {};
function throttled(key, fn) {
  const p = pending[key] || (pending[key] = { t: 0, timer: null, fn: null });
  p.fn = fn;
  const run = () => { p.t = Date.now(); p.timer = null; p.fn(); };
  if (Date.now() - p.t > 90) run();
  else if (!p.timer) p.timer = setTimeout(run, 90);
}

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.type !== 'range') return;
  const v = Number(t.value);
  const out = t.parentElement.querySelector('.val');
  if (out) out.textContent = `${v}%`;
  if (t.dataset.k === 'userVol') throttled(`u${t.dataset.id}`, () => call('discord.user', { userId: t.dataset.id, volume: v }).catch(() => {}));
  if (t.dataset.k === 'inVol') throttled('in', () => call('discord.volume', { input: v }).catch(() => {}));
  if (t.dataset.k === 'outVol') throttled('out', () => call('discord.volume', { output: v }).catch(() => {}));
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.k === 'device') call('discord.device', { side: t.dataset.side, id: t.value }).catch(() => {});
  if (t.type === 'range') { setTimeout(drawSheet, 300); setTimeout(() => { if (document.activeElement === t) t.blur(); render(); }, 400); }
});
sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });

// ------------------------------------------------------------------ taps

function onAct(act, a, el) {
  const st = S();
  switch (act) {
    case 'tab': ui.tab = a.tab; render(); break;
    case 'lower': ui.lowerTab = a.tab; render(); break;
    case 'rail': ui.rail = a.id; if (a.id !== 'fav' && a.id !== 'inbox') loadChannels(a.id); if (sizeClass().size === 'm' && ui.tab !== 'nav') ui.tab = 'nav'; render(); break;
    case 'inbox': {
      ui.chatView = ui.chatView === 'inbox' ? 'channel' : 'inbox';
      const { size } = sizeClass();
      if (size === 'm') ui.tab = 'chat';
      if (size === 'v') ui.lowerTab = 'chat';
      if (ui.chatView === 'inbox' && st.notifications && st.notifications.unread) call('discord.notifications.read').catch(() => {});
      if (!panesFor(size).includes('chat') && ['l', 'xl'].includes(size)) { ui.rail = 'inbox'; }
      render();
      break;
    }
    case 'chatView': ui.chatView = a.v; if (a.v === 'inbox') call('discord.notifications.read').catch(() => {}); render(); break;
    case 'mute': call('discord.mute').catch(() => {}); break;
    case 'deaf': call('discord.deaf').catch(() => {}); break;
    case 'leave':
      if (props.confirmLeave !== false && ui.armLeave < Date.now()) {
        ui.armLeave = Date.now() + 2500; render();
        setTimeout(render, 2600);
        return;
      }
      ui.armLeave = 0;
      call('discord.leave').catch(() => {});
      break;
    case 'join': {
      if (st.voice && st.voice.channel && st.voice.channel.id === a.id) { if (sizeClass().size === 'm') { ui.tab = 'call'; render(); } return; }
      if (st.voice?.channel && (ui.joinTarget !== a.id || ui.joinFrom !== st.voice.channel.id || !(ui.joinUntil > Date.now()))) {
        ui.joinTarget = a.id;
        ui.joinFrom = st.voice.channel.id;
        ui.joinUntil = Date.now() + 3500;
        toast('Tap again to leave this call and switch channels.');
        return;
      }
      ui.joinUntil = 0;
      el.classList.add('busy');
      call('discord.join', { channelId: a.id }).then(() => { if (sizeClass().size === 'm') { ui.tab = 'call'; render(); } }).finally(() => el.classList.remove('busy')).catch(() => {});
      break;
    }
    case 'text': {
      if (props.textTap === 'open' || (st.text && !st.text.available && !isDemo())) {
        call('discord.open', { channelId: a.id }).then(() => toast('Opened in Discord')).catch(() => {});
        return;
      }
      ui.chatView = 'channel';
      if (sizeClass().size === 'm') ui.tab = 'chat';
      if (sizeClass().size === 'v') ui.lowerTab = 'chat';
      if (isDemo()) {
        const ch = Object.values(window.DEMO_CHANNELS).flat().find((c) => c.id === a.id);
        if (ch) st.text.channel = { id: ch.id, name: ch.name, guildName: st.text.channel ? st.text.channel.guildName : '' };
        render();
        return;
      }
      call('discord.read', { channelId: a.id }).catch(() => {});
      break;
    }
    case 'openText': call('discord.open', { channelId: a.ch }).then(() => toast('Opened in Discord')).catch(() => {}); break;
    case 'openNote': if (a.ch) call('discord.open', { channelId: a.ch }).then(() => toast('Opened in Discord')).catch(() => {}); break;
    case 'star': toggleFav(a); break;
    case 'markRead': call('discord.notifications.read').catch(() => {}); break;
    case 'clearNotes': call('discord.notifications.clear').catch(() => {}); break;
    case 'pickGuild': ui.pickGuild = a.id || null; if (a.id) loadChannels(a.id); render(); break;
    case 'user': openSheet('user', a.id); break;
    case 'voiceSheet': openSheet('voice'); break;
    case 'close': closeSheet(); break;
    case 'userMute': call('discord.user', { userId: a.id, mute: a.on }).then(drawSheet).catch(() => {}); break;
    case 'userReset': call('discord.user', { userId: a.id, volume: 100 }).then(drawSheet).catch(() => {}); break;
    case 'noise': call('discord.noise', { on: a.on }).then(() => setTimeout(drawSheet, 200)).catch(() => {}); break;
    case 'na': toast(`${a.what} is not available: Discord does not let other apps do this.`); break;
    case 'connect': call('discord.connect').catch(() => {}); break;
    case 'link': edgeline.openExternal(a.url).catch(() => {}); break;
    default:
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  e.stopPropagation();
  let a = {};
  try { a = el.dataset.a ? JSON.parse(el.dataset.a) : {}; } catch { a = {}; }
  onAct(el.dataset.act, a, el);
  if (sheetEl.contains(el) && !['close'].includes(el.dataset.act)) setTimeout(drawSheet, 120);
});

// ------------------------------------------------------------------ pop-ups

function popups(st) {
  const items = (st && st.notifications && st.notifications.items) || [];
  if (ui.seen === null) { ui.seen = new Set(items.map((n) => n.id)); return; }
  const fresh = items.filter((n) => !ui.seen.has(n.id));
  for (const n of items) ui.seen.add(n.id);
  if (!props.popups || edgeline.isPreview()) return;
  for (const n of fresh.slice(0, 3).reverse()) {
    const t = document.createElement('button');
    t.className = 'toast';
    t.dataset.act = 'openNote';
    t.dataset.a = JSON.stringify({ ch: n.channelId });
    t.innerHTML = `${avatar(n)}<div><b>${esc(n.title)}</b><span class="${props.showMessageText !== false ? '' : 'hidden-text'}">${esc(n.body)}</span></div>`;
    toastsEl.appendChild(t);
    while (toastsEl.children.length > 3) toastsEl.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, (Number(props.popupSeconds) || 7) * 1000);
  }
}

// ------------------------------------------------------------------ drawing

function applySpeaking(st) {
  const on = new Set((st && st.speaking) || []);
  for (const el of app.querySelectorAll('[data-uid]')) {
    const want = on.has(el.dataset.uid);
    if (el.classList.contains('speaking') !== want) el.classList.toggle('speaking', want);
  }
}

let raf = 0;
function render() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; draw(); });
}

function draw() {
  applyLook();
  const st = S();
  const { size, setup } = shell();
  if (setup) { setupSection(st, size); return; }
  const view = VIEW();
  if (view !== 'full') {
    if (view === 'voice') stageSection(st);
    else if (view === 'speaker') spotSection(st);
    else if (view === 'controls') controlsSection(st);
    else if (view === 'channels') joinSection(st);
    else if (view === 'messages') inboxSection(st);
    else if (view === 'chat') { chatPickSection(st); chatSection(st); }
    else if (view === 'status') miniSection(st);
    applySpeaking(st);
    if (ui.sheet) drawSheet();
    return;
  }
  if (size === 's') miniSection(st);
  else {
    topSection(st, size);
    if (app.querySelector('[data-sec="rail"]')) railSection(st);
    if (app.querySelector('[data-sec="nav"]')) navSection(st);
    if (app.querySelector('[data-sec="stage"]')) stageSection(st);
    if (app.querySelector('[data-sec="chat"]')) chatSection(st);
  }
  applySpeaking(st);
  if (ui.sheet) drawSheet();
}

setInterval(() => {
  for (const t of app.querySelectorAll('.timer[data-since]')) t.textContent = dur(Date.now() - Number(t.dataset.since));
  if (VIEW() === 'speaker' && app.querySelector('.spot-p.past')) render();
  // Voice occupancy of the listed server goes stale; refresh it now and then.
  const sel = ui.rail;
  if (sel && ui.chan[sel] && Date.now() - ui.chan[sel].at > 20000 && app.querySelector('[data-sec="nav"]') && edgeline.visible() !== false) loadChannels(sel, true);
}, 1000);

// The sample call talks, so the look can be judged with rings moving.
setInterval(() => {
  if (!isDemo() || !demo || !demo.voice.channel) return;
  const ids = demo.voice.members.filter((m) => !m.mute && !m.isMe).map((m) => m.id);
  demo.speaking = ids.filter(() => Math.random() < 0.35);
  applySpeaking(demo);
  if (VIEW() === 'speaker') render();
}, 900);

addEventListener('resize', () => { layoutKey = ''; render(); });

edgeline.ready(async () => {
  try { ui.favs = (await edgeline.storage.get('favs')) || []; } catch { ui.favs = []; }
  edgeline.onProps((p) => { props = p || {}; layoutKey = ''; render(); });
  edgeline.onSlot(() => { layoutKey = ''; render(); });
  edgeline.subscribe('discord', (d) => {
    const before = live;
    live = d;
    if (!d?.authenticated || !d.voice?.channel || d.voice.channel.id !== before?.voice?.channel?.id) ui.lastSpk = null;
    if (!isDemo()) popups(d);
    // Speaking-only changes skip the full pass.
    if (before?.voice?.members && d?.voice?.members && before.authenticated === d.authenticated && JSON.stringify({ ...before, speaking: 0, at: 0, voice: { ...before.voice, members: before.voice.members.map((m) => ({ ...m, speaking: 0 })) } })
      === JSON.stringify({ ...d, speaking: 0, at: 0, voice: { ...d.voice, members: d.voice.members.map((m) => ({ ...m, speaking: 0 })) } })) {
      applySpeaking(d);
      if (VIEW() === 'speaker') render();
      return;
    }
    render();
  });
  render();
});
