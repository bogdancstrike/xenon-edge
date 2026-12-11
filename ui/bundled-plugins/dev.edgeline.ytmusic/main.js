// YouTube Music: the tile. Playback is the kit player over MPRIS (a browser
// tab on music.youtube.com or the desktop app). When the desktop app's API
// Server plugin is on, like/dislike and the queue come from it; with a Google
// account signed in (Plugins page), like/dislike and your playlists come from
// YouTube itself, in the browser too.
'use strict';

const LOGO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M10.2 9.2v5.6l4.6-2.8z" fill="#fff"/></svg>';
const API = 'http://127.0.0.1:26538';
const APP_RE = /^(youtube-?music|youtubemusic|pear(-?desktop)?|ytmd(esktop)?|com\.github\.th_ch)/i;
const yt = { reachable: false, authed: false, like: null, queue: [], queueIdx: [], busy: false, asked: false };
// The Google account (the "youtube" provider): its state, and the rating of the
// song playing (looked up once per song).
const gy = { st: null, key: '', rating: null, err: '' };
const accountOn = () => !!(gy.st && gy.st.authenticated);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function pick(players, props) {
  const src = props.source || 'auto';
  const best = EdgeMediaPlayer.best;
  if (src !== 'browser') {
    const app = best(players, (p) => APP_RE.test(p.player));
    if (app || src === 'app') return app;
  }
  const tab = best(players, (p) => /music\.youtube\.com/i.test(p.url || ''));
  if (tab) return tab;
  // Many browsers do not publish the page address; a browser tab that is
  // clearly something else (YouTube videos, Spotify, …) is left out.
  if (props.anyBrowser === false) return null;
  return best(players, (p) => EdgeMediaPlayer.BROWSERS.test(p.player) && !(p.url && !/music\.youtube\.com/i.test(p.url)));
}

const mp = EdgeMediaPlayer.mount({
  el: document.getElementById('app'),
  brand: { name: 'YouTube Music', color: '#ff0033', gradient: ['#5c0a17', '#0f0f0f'], logo: LOGO },
  pick,
  emptyTitle: 'YouTube Music is not playing',
  emptyHint: 'Play something on music.youtube.com in your browser, or in the YouTube Music desktop app.',
  demo: { title: 'Golden Hour Loop', artist: 'Sora Vale', album: 'Coastlines' },
  extras() {
    const cur = mp && mp.current();
    if (cur && cur.demo) {
      return { like: 'like', canDislike: true, queue: [{ title: 'Paper Lanterns', artist: 'Mira Okafor' }, { title: 'Night Bus', artist: 'Tallow & Pine' }, { title: 'Undertow', artist: 'Lumen' }] };
    }
    const lists = accountOn() ? gy.st.playlists || [] : [];
    if (apiOn()) {
      return {
        like: yt.like, canDislike: true, queue: yt.queue, lists, listsTitle: 'Your playlists',
        note: !yt.authed && yt.reachable ? 'Approve Xenon-Edge in the YouTube Music app to see the queue and like songs.' : '',
      };
    }
    if (accountOn()) return { like: gy.rating || 'none', canDislike: true, lists, listsTitle: 'Your playlists', note: gy.err };
    return {};
  },
  onExtra(kind, i) {
    const cur = mp.current();
    if (cur && cur.demo) return;
    if (kind === 'lists') return edgeline.call('youtube.openList', { index: i }).catch((e) => edgeline.toast(e.message || String(e)));
    if ((kind === 'like' || kind === 'dislike') && !apiOn() && accountOn()) {
      // A second tap on the same thumb takes the rating back.
      const want = gy.rating === kind ? 'none' : kind;
      const before = gy.rating;
      gy.rating = want; mp.refresh();
      return edgeline.call('youtube.rate', { rating: want }).catch((e) => { gy.rating = before; mp.refresh(); edgeline.toast(e.message || String(e)); });
    }
    if (kind === 'like') return post('/api/v1/like').then(refreshExtras);
    if (kind === 'dislike') return post('/api/v1/dislike').then(refreshExtras);
    if (kind === 'queue') return send('PATCH', '/api/v1/queue', { index: yt.queueIdx[i] }).then(refreshExtras);
    return null;
  },
});

const apiOn = () => mp && mp.props().useApi !== false && yt.reachable && yt.authed;

// ------------------------------------------------------------ the app's API

async function send(method, p, body) {
  const init = { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined };
  if (yt.authed) init.secret = 'ytm';
  const r = await edgeline.fetch(API + p, init);
  if (r.status === 401 || r.status === 403) { yt.authed = false; throw new Error('the YouTube Music app has not approved Xenon-Edge'); }
  if (r.status >= 400) throw new Error(`YouTube Music said ${r.status}`);
  return r.status === 204 || !r.body ? null : JSON.parse(r.body);
}
const post = (p, body) => send('POST', p, body).catch((e) => edgeline.toast(e.message || String(e)));

async function connect() {
  // Asks the app for a key: with "Authorize at first" the app shows a dialog.
  yt.busy = true; syncChip();
  try {
    const r = await edgeline.fetch(`${API}/auth/xenon-edge`, { method: 'POST' });
    if (r.status === 200) {
      const tok = JSON.parse(r.body).accessToken;
      await edgeline.secrets.set('ytm', tok);
      yt.authed = true;
      edgeline.toast('Connected to the YouTube Music app');
    } else {
      edgeline.toast('The YouTube Music app said no');
    }
  } catch (e) { edgeline.toast(e.message || String(e)); }
  yt.busy = false;
  refreshExtras();
}

function queueRows(raw) {
  const items = (raw && raw.items) || [];
  const rows = items.map((it, index) => {
    const r = it.playlistPanelVideoRenderer || (it.playlistPanelVideoWrapperRenderer && it.playlistPanelVideoWrapperRenderer.primaryRenderer
      && it.playlistPanelVideoWrapperRenderer.primaryRenderer.playlistPanelVideoRenderer);
    if (!r) return null;
    const text = (t) => (t && t.runs ? t.runs.map((x) => x.text).join('') : (t && t.simpleText) || '');
    const thumbs = (r.thumbnail && r.thumbnail.thumbnails) || [];
    return { index, selected: !!r.selected, title: text(r.title), artist: text(r.shortBylineText), art: (thumbs[0] || {}).url || '' };
  }).filter(Boolean);
  const at = rows.findIndex((r) => r.selected);
  return rows.slice(at + 1, at + 13);
}

async function refreshExtras() {
  const props = mp.props();
  if (props.useApi === false) { yt.reachable = false; syncChip(); mp.refresh(); return; }
  try {
    if (!yt.asked) { yt.asked = true; yt.authed = await edgeline.secrets.has('ytm'); }
    const like = await send('GET', '/api/v1/like-state');
    yt.reachable = true;
    yt.like = like && like.state === 'LIKE' ? 'like' : like && like.state === 'DISLIKE' ? 'dislike' : 'none';
    const q = queueRows(await send('GET', '/api/v1/queue').catch(() => null));
    yt.queue = q.map(({ title, artist, art }) => ({ title, artist, art }));
    yt.queueIdx = q.map((r) => r.index);
  } catch (e) {
    // Off, not installed, or not approved yet: the tile works without it.
    yt.reachable = !/fetch failed|ECONNREFUSED|not allowed|abort/i.test(String(e.message)) && yt.reachable;
    if (/approved/.test(String(e.message))) yt.reachable = true;
    yt.like = null; yt.queue = [];
  }
  syncChip();
  syncAccount();
  mp.refresh();
}

// With the account on and no desktop app API, look up the song once.
function syncAccount() {
  const cur = mp.current();
  if (!accountOn() || apiOn() || !cur || cur.demo || !cur.title) return;
  const key = `${cur.artist || ''}|${cur.title}`;
  if (key === gy.key) return;
  gy.key = key; gy.rating = null; gy.err = '';
  edgeline.call('youtube.track', { title: cur.title, artist: cur.artist || '', url: cur.url || '' })
    .then((r) => { if (gy.key === key) { gy.rating = (r && r.rating) || null; mp.refresh(); } })
    .catch((e) => { if (gy.key === key) { gy.err = e.message || String(e); mp.refresh(); } });
}

// "Connect" chip, shown when the app's API answers but has not approved us.
const chip = document.createElement('button');
chip.className = 'ym-chip';
chip.hidden = true;
document.body.appendChild(chip);
chip.addEventListener('click', () => { if (!yt.busy) connect(); });
function syncChip() {
  const big = window.innerHeight >= 170 && window.innerWidth >= 420;
  chip.hidden = !(big && mp.props().useApi !== false && yt.reachable && !yt.authed && !(mp.current() || {}).demo);
  chip.innerHTML = yt.busy ? '<b></b>Waiting for the app…' : '<b></b>Connect to the app';
}

edgeline.ready(() => {
  edgeline.subscribe('youtube', (s) => { const was = accountOn(); gy.st = s; if (!was && accountOn()) gy.key = ''; syncAccount(); mp.refresh(); });
  refreshExtras();
  setInterval(() => { if (edgeline.visible() !== false) refreshExtras(); }, 4000);
  edgeline.onProps(() => refreshExtras());
});
window.addEventListener('resize', syncChip);
