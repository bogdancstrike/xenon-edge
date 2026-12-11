// EdgeLine: account setup for plugins that need a login or a key (Spotify,
// Slack, YouTube Music's desktop app, Discord). The same card appears in the
// widget's settings in the Dashboard editor and in the plugin's card on the
// Plugins page. Keys go to the main process, which keeps them in the keyring;
// the page only ever learns "set" or "not set".
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

(function () {
  const svc = {
    spotify: { cfg: null, st: null, id: '', msg: '', bad: false, busy: false, open: false, sum: '' },
    slack: { cfg: null, st: null, token: '', msg: '', bad: false, busy: false, open: false, sum: '' },
    ytm: { open: false },
  };
  const summary = (st) => (st ? JSON.stringify([st.configured, st.authenticated, st.authorizing, st.error, st.user && st.user.name, st.premium, st.team]) : '');

  function refresh() {
    // Typing in one of these fields must not be interrupted by a redraw.
    const a = document.activeElement;
    if (a && a.closest && a.closest('.svc-card') && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
    if (typeof pvBump === 'function') pvBump();
    if (typeof edBump === 'function') edBump();
    if (typeof render === 'function') render();
  }
  function load(name) {
    api.serviceConfig(name).then((c) => { svc[name].cfg = c; if (c && name === 'spotify') svc.spotify.id = svc.spotify.id || c.clientId || ''; refresh(); }).catch(() => {});
    api.serviceState(name).then((s) => { svc[name].st = s; svc[name].sum = summary(s); refresh(); }).catch(() => {});
  }
  ['spotify', 'slack'].forEach(load);
  api.onProviderTopic((m) => {
    if (!m || !svc[m.topic] || !('sum' in svc[m.topic])) return;
    const s = svc[m.topic];
    s.st = m.data;
    const sum = summary(m.data);
    if (sum !== s.sum) { s.sum = sum; refresh(); }
  });

  const say = (name, msg, bad) => { svc[name].msg = msg; svc[name].bad = !!bad; refresh(); };
  const chip = (ok, text, warn) => el('span', { class: `dc-chip ${ok ? 'ok' : warn ? 'warn' : 'bad'}` },
    el('i', { class: `fa-solid ${ok ? 'fa-circle-check' : warn ? 'fa-circle-half-stroke' : 'fa-circle-xmark'}` }), text);
  const link = (url, text) => el('a', { href: '#', onclick: (e) => { e.preventDefault(); api.openExternal(url); } }, text);
  const copyBtn = (name, text, label) => el('button', { class: 'btn btn-small', onclick: () => { navigator.clipboard.writeText(text); say(name, `${label} copied.`); } },
    icon('fa-regular fa-copy', 'margin-right:6px'), 'Copy');
  async function act(name, action, okMsg) {
    svc[name].busy = true;
    refresh();
    const r = await api.serviceAct(name, action, {});
    svc[name].busy = false;
    if (!r || !r.ok) say(name, (r && r.error) || 'Failed', true);
    else if (okMsg) say(name, okMsg);
    else refresh();
  }
  function card(name, title, chips, form, btnLabel) {
    const s = svc[name];
    return el('div', { class: 'pv-discord svc-card' },
      el('div', { class: 'dc-row' }, el('div', { class: 'pv-sub-title' }, title), el('div', { class: 'dc-status' }, ...chips), el('div', { class: 'ed-spacer' }),
        el('button', { class: `btn btn-small${s.open ? '' : ' btn-accent'}`, onclick: () => { s.open = !s.open; refresh(); } },
          icon('fa-solid fa-gear', 'margin-right:6px'), s.open ? 'Close' : (btnLabel || 'Set up'))),
      s.st && s.st.error && s.st.authenticated ? el('div', { class: 'pv-msg bad' }, s.st.error) : null,
      s.msg ? el('div', { class: `pv-msg${s.bad ? ' bad' : ''}` }, s.msg) : null,
      s.open ? form : null);
  }

  // ------------------------------------------------------------ Spotify

  function spotifyCard() {
    const s = svc.spotify;
    const cfg = s.cfg || {};
    const st = s.st || {};
    const redirect = cfg.redirectUri || 'http://127.0.0.1:43821/callback';
    const chips = [
      chip(true, 'Playback: no setup'),
      chip(!!st.authenticated, st.authenticated ? `Account: ${(st.user && st.user.name) || 'connected'}${st.premium === false ? ' (Free)' : st.premium ? ' (Premium)' : ''}`
        : st.authorizing ? 'Waiting for you in the browser' : cfg.clientId ? 'Account not connected' : 'Account: optional', st.authorizing || !cfg.clientId),
    ];
    const form = el('div', { class: 'dc-form' },
      el('div', { class: 'pv-muted' }, 'Play, pause, skip, seek, shuffle, repeat and volume already work with the Spotify app or open.spotify.com. Connecting your account adds liking songs, your queue, your playlists and choosing the device that plays.'),
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'Open the ', link('https://developer.spotify.com/dashboard', 'Spotify Developer Dashboard'), ', log in and press ', el('b', {}, 'Create app'), '. Any name will do.'),
        el('li', {}, 'As the ', el('b', {}, 'Redirect URI'), ' enter ', el('code', {}, redirect), ' ', copyBtn('spotify', redirect, 'Redirect URI'), ' and tick ', el('b', {}, 'Web API'), '. Save.'),
        el('li', {}, 'In the app\'s ', el('b', {}, 'Settings'), ' copy the ', el('b', {}, 'Client ID'), ' and paste it below. No secret is needed.'),
        el('li', {}, 'Press ', el('b', {}, 'Connect'), ' and allow access in the browser tab that opens.')),
      el('div', { class: 'dc-fields' },
        el('label', {}, 'Client ID', el('input', { class: 'input', value: s.id, placeholder: '32 characters', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { s.id = e.target.value; } }))),
      el('div', { class: 'pv-actions' },
        el('button', { class: 'btn btn-small btn-accent', disabled: s.busy || null, onclick: async () => {
          s.busy = true;
          say('spotify', 'Saving…');
          const r = await api.serviceSetup('spotify', { clientId: s.id.trim() });
          s.busy = false;
          if (!r || !r.ok) { say('spotify', (r && r.error) || 'Could not save', true); return; }
          s.cfg = r.value;
          say('spotify', 'Saved. Now press Connect.');
        } }, icon('fa-solid fa-key', 'margin-right:6px'), 'Save'),
        el('button', { class: 'btn btn-small', disabled: !cfg.clientId || st.authenticated || s.busy || null,
          onclick: () => act('spotify', 'spotify.login', 'Connected. Your likes, queue and playlists now show on the tile.') },
        icon('fa-brands fa-spotify', 'margin-right:6px'), st.authorizing ? 'Waiting…' : 'Connect'),
        st.authenticated ? el('button', { class: 'btn btn-small danger', onclick: () => act('spotify', 'spotify.logout', 'Disconnected. The saved Spotify login was removed.') }, 'Disconnect') : null),
      el('div', { class: 'pv-muted' }, 'Spotify lets apps start playlists, skip in the queue and move playback only for Premium accounts. Liking songs works on Free.'));
    return card('spotify', 'Spotify account', chips, form, cfg.clientId ? 'Account' : 'Connect account');
  }

  // ------------------------------------------------------------ Slack

  function slackCard() {
    const s = svc.slack;
    const cfg = s.cfg || {};
    const st = s.st || {};
    const manifest = cfg.manifest || '';
    const chips = [
      chip(!!st.authenticated, st.authenticated ? `${(st.user && st.user.name) || 'Connected'}${st.team ? ` in ${st.team}` : ''}`
        : cfg.tokenSet ? 'Token saved, not answering' : 'Needs a Slack token', !!cfg.tokenSet),
    ];
    const form = el('div', { class: 'dc-form' },
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'Open ', link('https://api.slack.com/apps?new_app=1', 'api.slack.com/apps'), ', choose ', el('b', {}, 'Create New App › From a manifest'), ' and pick your workspace.'),
        el('li', {}, 'Paste this manifest ', copyBtn('slack', manifest, 'Manifest'), ' and press ', el('b', {}, 'Create'), '.'),
        el('li', {}, 'Press ', el('b', {}, 'Install to Workspace'), ' and ', el('b', {}, 'Allow'), '. Some workspaces need an admin to approve this.'),
        el('li', {}, 'Under ', el('b', {}, 'OAuth & Permissions'), ' copy the ', el('b', {}, 'User OAuth Token'), ' (it starts with ', el('code', {}, 'xoxp-'), ') and paste it below.')),
      el('details', { class: 'svc-manifest' }, el('summary', {}, 'Show the manifest'), el('pre', {}, manifest)),
      el('div', { class: 'dc-fields' },
        el('label', {}, 'User OAuth Token', el('input', { class: 'input', type: 'password', value: s.token, autocomplete: 'off',
          placeholder: cfg.tokenSet ? 'Saved. Paste a new one to replace it' : 'xoxp-…', oninput: (e) => { s.token = e.target.value; } }))),
      el('div', { class: 'pv-actions' },
        el('button', { class: 'btn btn-small btn-accent', disabled: s.busy || null, onclick: async () => {
          if (!s.token.trim()) { say('slack', 'Paste the token first.', true); return; }
          s.busy = true;
          say('slack', 'Checking the token with Slack…');
          const r = await api.serviceSetup('slack', { token: s.token.trim() });
          s.busy = false;
          if (!r || !r.ok) { say('slack', (r && r.error) || 'Could not save', true); return; }
          s.cfg = r.value;
          s.token = '';
          say('slack', 'Connected. The token is kept in your keyring.');
        } }, icon('fa-brands fa-slack', 'margin-right:6px'), 'Save and connect'),
        cfg.tokenSet ? el('button', { class: 'btn btn-small danger', onclick: async () => {
          const r = await api.serviceSetup('slack', { token: '' });
          if (r && r.ok) { s.cfg = r.value; say('slack', 'Disconnected. The token was removed.'); }
        } }, 'Disconnect') : null),
      el('div', { class: 'pv-muted' }, 'The token stays on this computer, encrypted in your keyring. To revoke it, remove the app at api.slack.com/apps.'));
    return card('slack', 'Slack connection', chips, form, cfg.tokenSet ? 'Connection' : 'Set up');
  }

  // ------------------------------------------------------------ YouTube Music

  function ytmCard() {
    const form = el('div', { class: 'dc-form' },
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'Install the ', link('https://github.com/pear-devs/pear-desktop', 'YouTube Music desktop app (Pear Desktop)'), ' and sign in.'),
        el('li', {}, 'In the app open ', el('b', {}, 'Plugins'), ' and turn on ', el('b', {}, 'API Server'), ' (port 26538, the default).'),
        el('li', {}, 'Tap ', el('b', {}, 'Connect to the app'), ' on the tile and choose ', el('b', {}, 'Allow'), ' in the app\'s dialog.')),
      el('div', { class: 'pv-muted' }, 'Then the tile shows like and dislike and the queue, and a tap plays any song in it. A browser tab on music.youtube.com gets play, skip, seek and volume.'));
    return card('ytm', 'YouTube Music', [chip(true, 'No setup needed to play')], form, 'Like and queue');
  }

  window.ServiceSetup = {
    cardFor(pluginId) {
      switch (String(pluginId || '').replace(/^plugin:/, '')) {
        case 'dev.edgeline.spotify': return spotifyCard();
        case 'dev.edgeline.slack': return slackCard();
        case 'dev.edgeline.ytmusic': return ytmCard();
        case 'dev.edgeline.discord': return typeof pvDiscord === 'function' ? pvDiscord() : null;
        default: return null;
      }
    },
  };
}());
