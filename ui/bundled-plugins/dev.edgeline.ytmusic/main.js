// YouTube Music: the tile. Playback is the kit player over MPRIS (a browser
// tab on music.youtube.com or the desktop app). When the desktop app's API
// Server plugin is on, like/dislike and the queue come from it; with a Google
// account signed in (Plugins page), like/dislike and your playlists come from
// YouTube itself, in the browser too. The plugin's other widgets (props.view:
// now, bar, queue, lists) are drawn by views.js from the same data; the full
// tile (no view) is the kit player.
'use strict';

const LOGO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M10.2 9.2v5.6l4.6-2.8z" fill="#fff"/></svg>';
const API = 'http://127.0.0.1:26538';
const APP_RE = /^(youtube-?music|youtubemusic|pear(-?desktop)?|ytmd(esktop)?|com\.github\.th_ch)/i;
const yt = { reachable: false, authed: false, like: null, queue: [], queueIdx: [], busy: false, asked: false };
// The Google account (the "youtube" provider): its state, and the rating of the
// song playing (looked up once per song).
const gy = { st: null, key: '', rating: null, err: '' };
const accountOn = () => !!(gy.st && gy.st.authenticated);
const VIEW = () => (edgeline.props() || {}).view || 'full';
let mp = null;        // the kit player (full tile) or the views (other widgets)
const art = (i) => (window.EdgeViews ? window.EdgeViews.sampleArt(i) : '');

// Sample data for previews and the "Sample track" setting.
function sample() {
  const queue = [['Paper Lanterns', 'Mira Okafor'], ['Night Bus', 'Tallow & Pine'], ['Undertow', 'Lumen'], ['Copper Sky', 'Ines Calder'],
    ['Saltwater', 'The Low Hums'], ['Afterimage', 'Nova Reyes'], ['Field Notes', 'Harbor Lights'], ['Wildflower Radio', 'June Avery']]
    .map(([title, artist], i) => ({ title, artist, art: art(i + 2) }));
  const lists = [['Liked music', '342 songs'], ['Sunday Morning', '41 songs'], ['Focus Flow', '88 songs'], ['Throwbacks', '120 songs'],
    ['Gym Energy', '57 songs'], ['Rainy Day', '33 songs'], ['Indie Finds', '64 songs'], ['Late Night Jazz', '29 songs']]
    .map(([title, sub], i) => ({ title, sub, art: art(i + 5) }));
  return { like: 'like', canDislike: true, queue, lists, listsTitle: 'Your playlists', listsOpen: true };
}

// What the views say when the queue or the playlists cannot be shown.
function hints() {
  const props = mp ? mp.props() : {};
  let queue = 'Nothing is lined up after this song.';
  if (props.useApi === false) queue = 'Turn on "Use the desktop app\'s API" in this widget\'s settings to see the queue.';
  else if (yt.reachable && !yt.authed) queue = 'Approve Xenon-Edge in the YouTube Music app to see the queue.';
  else if (!yt.reachable) queue = 'The queue comes from the YouTube Music desktop app: turn on its API Server plugin.';
  let lists = 'No playlists in your account yet.';
  if (accountOn()) lists = gy.st.error || lists;
  else if (gy.st && gy.st.authorizing) lists = 'Finish signing in with Google in your browser.';
  else lists = 'Sign in with Google on the Plugins page to see your playlists.';
  return { queue, lists };
}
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

const config = {
  brand: { name: 'YouTube Music', color: '#ff0033', gradient: ['#5c0a17', '#0f0f0f'], logo: LOGO },
  pick,
  emptyTitle: 'YouTube Music is not playing',
  emptyHint: 'Play something on music.youtube.com in your browser, or in the YouTube Music desktop app.',
  demo: { title: 'Golden Hour Loop', artist: 'Sora Vale', album: 'Coastlines' },
  extras() {
    const cur = mp && mp.current();
    if (cur && cur.demo) return sample();
    const out = baseExtras();
    if (VIEW() === 'full') return out;
    // The views also say why something is missing, and offer the app's
    // "Connect" where it helps; playlists open in YouTube Music.
    const lists = accountOn() ? gy.st.playlists || [] : [];
    const connect = mp && mp.props().useApi !== false && yt.reachable && !yt.authed
      ? { label: yt.busy ? 'Waiting for the app…' : 'Connect to the app', busy: yt.busy } : null;
    return Object.assign({ lists, listsTitle: 'Your playlists' }, out, { listsOpen: true, hint: hints(), connect, note: VIEW() === 'lists' ? '' : out.note });
  },
  onExtra(kind, i) {
    const cur = mp.current();
    if (kind === 'connect') { if (!yt.busy && !(cur && cur.demo)) connect(); return null; }
    if (cur && cur.demo) return null;
    if (kind === 'lists') return edgeline.call('youtube.openList', { index: i }).catch((e) => edgeline.toast(e.message || String(e)));
    if ((kind === 'like' || kind === 'dislike') && !apiOn() && accountOn()) {
      // A second tap on the same thumb takes the rating back.
      const want = gy.rating === kind ? 'none' : kind;
      const key = `${cur?.artist || ''}|${cur?.title}|${cur?.url || ''}`;
      const match = gy.match;
      if (gy.key !== key || !match?.id) { edgeline.toast('Waiting for the current video'); syncAccount(); return null; }
      if (match.searched && (gy.confirm?.rating !== want || gy.confirm?.id !== match.id || !(gy.confirm.until > Date.now()))) {
        gy.confirm = { id: match.id, rating: want, until: Date.now() + 5000 };
        edgeline.toast(`Search match ${match.id}. Tap again to confirm this rating.`);
        return null;
      }
      gy.confirm = null;
      const before = gy.rating;
      gy.rating = want; mp.refresh();
      return edgeline.call('youtube.rate', { rating: want, id: match.id, confirmed: match.searched }).catch((e) => { if (gy.key === key) gy.rating = before; mp.refresh(); edgeline.toast(e.message || String(e)); });
    }
    if (kind === 'like') return post('/api/v1/like').then(refreshExtras);
    if (kind === 'dislike') return post('/api/v1/dislike').then(refreshExtras);
    if (kind === 'queue') {
      return send('PATCH', '/api/v1/queue', { index: yt.queueIdx[i] }).then(refreshExtras)
        .catch((e) => edgeline.toast(e.message || String(e)));
    }
    return null;
  },
};

// The account extras as the full tile has always shown them.
function baseExtras() {
  const lists = accountOn() ? gy.st.playlists || [] : [];
  if (apiOn()) {
    return {
      like: yt.like, canDislike: true, queue: yt.queue, lists, listsTitle: 'Your playlists',
      note: !yt.authed && yt.reachable ? 'Approve Xenon-Edge in the YouTube Music app to see the queue and like songs.' : '',
    };
  }
  if (accountOn()) return { like: gy.rating || 'none', canDislike: true, lists, listsTitle: 'Your playlists', note: gy.err };
  return {};
}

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
  if (mp) mp.refresh();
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
  if (!mp) return;
  const props = mp.props();
  // The playlists widget needs nothing from the app.
  if (VIEW() === 'lists') { mp.refresh(); return; }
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
  // The queue and playlists widgets show no rating: no need to search for it.
  if (VIEW() === 'queue' || VIEW() === 'lists') return;
  if (!accountOn() || apiOn() || !cur || cur.demo || !cur.title) return;
  const key = `${cur.artist || ''}|${cur.title}|${cur.url || ''}`;
  if (key === gy.key) return;
  gy.key = key; gy.match = null; gy.confirm = null; gy.rating = null; gy.err = '';
  edgeline.call('youtube.track', { title: cur.title, artist: cur.artist || '', url: cur.url || '' })
    .then((r) => { if (gy.key === key) { gy.match = r; gy.rating = (r && r.rating) || null; mp.refresh(); } })
    .catch((e) => { if (gy.key === key) { gy.err = e.message || String(e); mp.refresh(); } });
}

// "Connect" chip, shown when the app's API answers but has not approved us.
const chip = document.createElement('button');
chip.className = 'ym-chip';
chip.hidden = true;
document.body.appendChild(chip);
chip.addEventListener('click', () => { if (!yt.busy) connect(); });
function syncChip() {
  if (!mp) return;
  const big = window.innerHeight >= 170 && window.innerWidth >= 420;
  const where = VIEW() === 'full' || VIEW() === 'now';   // the queue widget has its own button
  chip.hidden = !(where && big && mp.props().useApi !== false && yt.reachable && !yt.authed && !(mp.current() || {}).demo);
  chip.innerHTML = yt.busy ? '<b></b>Waiting for the app…' : '<b></b>Connect to the app';
}

edgeline.ready(() => {
  const full = VIEW() === 'full';
  const opts = Object.assign({ el: document.getElementById('app') }, config);
  mp = full ? EdgeMediaPlayer.mount(opts) : EdgeViews.mount(opts);
  mp.refresh();
  edgeline.subscribe('youtube', (s) => { const was = accountOn(); gy.st = s; if (!was && accountOn()) gy.key = ''; syncAccount(); mp.refresh(); });
  refreshExtras();
  setInterval(() => { if (edgeline.visible() !== false) refreshExtras(); }, 4000);
  edgeline.onProps(() => {
    // A tile turned into another kind of widget: start over as that one.
    if ((VIEW() === 'full') !== full) { location.reload(); return; }
    refreshExtras();
  });
});
window.addEventListener('resize', syncChip);
