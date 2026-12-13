// Spotify: the tile. Playback is the kit player over MPRIS (works with the
// Spotify app or open.spotify.com, no login). With the account connected on
// the Plugins page, the "spotify" topic adds like, queue, playlists, devices.
// The plugin's other widgets (props.view: now, bar, queue, lists) are drawn by
// views.js from the same data; the full tile (no view) is the kit player.
'use strict';

const LOGO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><path d="M6.6 9.4c3.7-1.1 8-.8 11.2 1.1M7.3 12.4c3.1-.9 6.6-.6 9.3 1M8 15.2c2.4-.6 5.1-.4 7.2.7" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" opacity=".85"/></svg>';
const DEV_ICON = {
  Computer: '<svg viewBox="0 0 24 24"><path d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5zM8 19h8v1.5H8z"/></svg>',
  Smartphone: '<svg viewBox="0 0 24 24"><path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h7A1.5 1.5 0 0 1 17 3.5v17a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20.5zm4 15h2v1.2h-2z"/></svg>',
  Speaker: '<svg viewBox="0 0 24 24"><path d="M6 3.5A1.5 1.5 0 0 1 7.5 2h9A1.5 1.5 0 0 1 18 3.5v17a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20.5zM12 9.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
};
let sp = null;
let lastErr = '';
let mp = null;        // the kit player (full tile) or the views (other widgets)

const VIEW = () => (edgeline.props() || {}).view || 'full';
const accountOn = (props) => props.webApi !== false && sp && sp.authenticated;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const art = (i) => (window.EdgeViews ? window.EdgeViews.sampleArt(i) : '');

// Sample data for previews and the "Sample track" setting.
function sample() {
  const queue = [['Paper Planes in June', 'Lila Hart'], ['Cascade', 'Orbital Bloom'], ['Glass Harbour', 'Mono Lake'], ['Static Hearts', 'The Vantage'],
    ['Low Tide', 'Juniper Fields'], ['Signal Fire', 'Aster & Co'], ['Neon Rain', 'Kai Morrow'], ['Slow Orbit', 'Velvet Static']]
    .map(([title, artist], i) => ({ title, artist, art: art(i + 1) }));
  const lists = [['Late Night Drive', '48 songs'], ['Deep Focus', '120 songs'], ['Liked Songs', '812 songs'], ['Morning Coffee', '36 songs'],
    ['Workout Mix', '64 songs'], ['Chill Vibes', '90 songs'], ['Road Trip', '75 songs'], ['Discover Weekly', '30 songs']]
    .map(([title, sub], i) => ({ title, sub, art: art(i + 3) }));
  return { like: 'like', queue, lists, listsTitle: 'Playlists' };
}

const config = {
  brand: { name: 'Spotify', color: '#1db954', gradient: ['#1e5a38', '#0b0e0c'], logo: LOGO },
  pick: (players) => EdgeMediaPlayer.best(players, (p) => /^spotify/i.test(p.player) || /open\.spotify\.com/i.test(p.url || '')),
  emptyTitle: 'Spotify is not playing',
  emptyHint: 'Start the Spotify app (or open.spotify.com in your browser) and play something.',
  demo: { title: 'Midnight Drive', artist: 'Neon Coast', album: 'Afterglow' },
  extras() {
    const props = mp ? mp.props() : {};
    const cur = mp && mp.current();
    if (cur && cur.demo) return sample();
    const full = VIEW() === 'full';
    if (!accountOn(props)) {
      if (full) return {};
      const why = sp && sp.authorizing ? 'Finish signing in to Spotify in your browser.'
        : props.webApi === false ? 'Turn on "Use my Spotify account" in this widget\'s settings.'
          : 'Connect your Spotify account on the Plugins page.';
      return { hint: { queue: `${why} Then what plays next shows here.`, lists: `${why} Then your playlists show here.` } };
    }
    const pane = full ? props.pane || 'both' : 'both';
    return {
      like: sp.liked === null || sp.liked === undefined ? undefined : (sp.liked ? 'like' : 'none'),
      queue: pane === 'both' || pane === 'queue' ? sp.queue : [],
      lists: pane === 'both' || pane === 'lists' ? sp.playlists : [],
      listsTitle: 'Playlists',
      note: sp.premium === false ? 'Spotify lets only Premium accounts start playlists or skip in the queue from here.' : '',
      hint: { queue: sp.error || (!sp.device ? 'Choose a Spotify playback device.' : sp.queueAvailable === false ? 'Queue access unavailable.' : 'Nothing is lined up after this song.'), lists: sp.error || 'No playlists in your library yet.' },
    };
  },
  // Above the title in "Now playing": where Spotify is playing (tap to move it).
  kicker() {
    const props = mp ? mp.props() : {};
    return accountOn(props) && sp.device && sp.device.name ? `Playing on ${sp.device.name}` : '';
  },
  onExtra(kind, i) {
    const cur = mp.current();
    if (kind === 'kicker') { if (accountOn(mp.props()) && !(cur && cur.demo)) openDevices(); return; }
    if (cur && cur.demo) return;
    const action = { like: 'spotify.like', queue: 'spotify.playQueue', lists: 'spotify.playList' }[kind];
    if (!action) return;
    edgeline.call(action, { index: i }).catch((e) => edgeline.toast(e.message || String(e)));
  },
};

// The device chip (top right of the full tile) and its sheet.
const devBtn = document.createElement('button');
devBtn.className = 'sp-devbtn';
devBtn.hidden = true;
document.body.appendChild(devBtn);
const sheet = document.getElementById('sheet');

function syncDevice() {
  if (!mp) return;
  const big = window.innerHeight >= 170 && window.innerWidth >= 420;
  const props = mp.props();
  const show = VIEW() === 'full' && big && accountOn(props) && props.showBrand !== false;
  devBtn.hidden = !show;
  if (show) devBtn.innerHTML = (DEV_ICON[sp.device?.type] || DEV_ICON.Computer) + esc(sp.device?.name || 'Choose device');
}
async function openDevices() {
  sheet.hidden = false;
  sheet.innerHTML = '<div class="sp-sheet"><h3>Play on</h3><div class="sp-list">Looking for devices…</div><button class="sp-close">Close</button></div>';
  try {
    const list = await edgeline.call('spotify.devices', {});
    sheet.querySelector('.sp-list').innerHTML = (list || []).map((d) =>
      `<button class="sp-dev${d.active ? ' on' : ''}" data-id="${esc(d.id)}">${DEV_ICON[d.type] || DEV_ICON.Computer}${esc(d.name)}</button>`).join('') ||
      'No devices. Open Spotify somewhere first.';
  } catch (e) { sheet.querySelector('.sp-list').textContent = e.message || String(e); }
}
devBtn.addEventListener('click', openDevices);
sheet.addEventListener('click', (e) => {
  const d = e.target.closest('.sp-dev');
  if (d) {
    edgeline.call('spotify.transfer', { id: d.getAttribute('data-id') }).catch((err) => edgeline.toast(err.message || String(err)));
    sheet.hidden = true;
    return;
  }
  if (e.target.closest('.sp-close') || e.target === sheet) sheet.hidden = true;
});

edgeline.ready(() => {
  const full = VIEW() === 'full';
  const opts = Object.assign({ el: document.getElementById('app') }, config);
  mp = full ? EdgeMediaPlayer.mount(opts) : EdgeViews.mount(opts);
  mp.refresh();
  edgeline.subscribe('spotify', (s) => {
    sp = s || null;
    if (sp && sp.error && sp.error !== lastErr && accountOn(mp.props()) && VIEW() !== 'lists') edgeline.toast(sp.error);
    lastErr = (sp && sp.error) || '';
    mp.refresh();
    syncDevice();
  });
  edgeline.onProps(() => {
    // A tile turned into another kind of widget: start over as that one.
    if ((VIEW() === 'full') !== full) { location.reload(); return; }
    syncDevice();
  });
});
window.addEventListener('resize', syncDevice);
