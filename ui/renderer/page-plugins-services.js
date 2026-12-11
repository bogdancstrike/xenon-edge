// EdgeLine: account sign-in for plugins (Spotify, Slack, YouTube Music with
// Google, Discord): one "Sign in with …" button that opens the browser, and
// the user's own app registration for builds without one built in. The same card appears in the
// widget's settings in the Dashboard editor and in the plugin's card on the
// Plugins page. Keys go to the main process, which keeps them in the keyring;
// the page only ever learns "set" or "not set".
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

(function () {
  const svc = {
    spotify: { cfg: null, st: null, id: '', msg: '', bad: false, busy: false, open: false, own: false, sum: '' },
    slack: { cfg: null, st: null, id: '', token: '', msg: '', bad: false, busy: false, open: false, own: false, sum: '' },
    youtube: { cfg: null, st: null, id: '', secret: '', msg: '', bad: false, busy: false, open: false, own: false, sum: '' },
    ytm: { open: false },
  };
  const BRAND = {
    spotify: { name: 'Spotify', color: '#1db954', ink: '#06140b', icon: 'fa-brands fa-spotify' },
    slack: { name: 'Slack', color: '#4a154b', ink: '#ffffff', icon: 'fa-brands fa-slack' },
    youtube: { name: 'Google', color: '#ffffff', ink: '#1f1f1f', icon: 'fa-brands fa-google' },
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
    api.serviceConfig(name).then((c) => {
      const s = svc[name];
      s.cfg = c;
      if (c && !s.id) s.id = c.clientId || '';
      refresh();
    }).catch(() => {});
    api.serviceState(name).then((st) => { svc[name].st = st; svc[name].sum = summary(st); refresh(); }).catch(() => {});
  }
  ['spotify', 'slack', 'youtube'].forEach(load);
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
    if (/login$/.test(action)) say(name, `Your browser is open on ${BRAND[name].name}'s sign-in page. Allow access there; this updates by itself.`);
    else refresh();
    const r = await api.serviceAct(name, action, {});
    svc[name].busy = false;
    if (!r || !r.ok) say(name, /access was not allowed/.test((r && r.error) || '') ? 'Sign-in cancelled in the browser.' : (r && r.error) || 'Failed', true);
    else if (okMsg) say(name, okMsg);
    else { svc[name].msg = ''; refresh(); }
  }
  async function saveOwn(name, cfg, okMsg) {
    const s = svc[name];
    s.busy = true;
    say(name, 'Saving…');
    const r = await api.serviceSetup(name, cfg);
    s.busy = false;
    if (!r || !r.ok) { say(name, (r && r.error) || 'Could not save', true); return false; }
    s.cfg = r.value;
    say(name, okMsg);
    return true;
  }

  // The account row every service shares: who is signed in, or one big
  // "Sign in with …" button that opens the browser.
  function accountRow(name, signedInText) {
    const s = svc[name];
    const cfg = s.cfg || {};
    const st = s.st || {};
    const b = BRAND[name];
    if (st.authenticated) {
      const who = (st.user && st.user.name) || 'your account';
      const av = st.user && st.user.avatar && /^(https:|edgeline-plugin:)/.test(st.user.avatar) ? el('img', { class: 'svc-avatar', src: st.user.avatar, alt: '' }) : el('span', { class: 'svc-avatar letter', style: `--b:${b.color};--i:${b.ink}` }, who.slice(0, 1).toUpperCase());
      return el('div', { class: 'svc-account' }, av,
        el('div', { class: 'svc-who' }, el('b', {}, who), el('span', {}, signedInText(st))),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'btn btn-small danger', disabled: s.busy || null, onclick: () => act(name, `${name}.logout`, `Signed out. The saved ${b.name} sign-in was removed from this computer.`) },
          icon('fa-solid fa-right-from-bracket', 'margin-right:6px'), 'Sign out'));
    }
    if (st.authorizing) {
      return el('div', { class: 'svc-account' },
        el('span', { class: 'svc-spin' }), el('div', { class: 'svc-who' }, el('b', {}, 'Waiting for you in the browser'), el('span', {}, `Sign in to ${b.name} and press Allow.`)),
        el('div', { class: 'ed-spacer' }),
        el('button', { class: 'btn btn-small', onclick: () => act(name, `${name}.cancelLogin`) }, 'Cancel'));
    }
    if (!cfg.ready) {
      return el('div', { class: 'svc-account' },
        el('button', { class: 'btn btn-small', 'aria-expanded': s.own ? 'true' : 'false', onclick: () => { s.own = !s.own; refresh(); } },
          el('i', { class: s.own ? 'fa-solid fa-chevron-up' : 'fa-solid fa-gear', style: 'margin-right:6px' }), s.own ? 'Hide setup' : 'Set up sign-in'),
        el('div', { class: 'svc-who' }, el('span', {}, `Sign-in needs your own ${b.name} app: a few minutes, once.`)));
    }
    return el('div', { class: 'svc-account' },
      el('button', { class: 'svc-signin', style: `--b:${b.color};--i:${b.ink}`, disabled: s.busy || null,
        title: cfg.ready ? `Opens ${b.name}'s sign-in page in your browser` : 'Add your own app below first',
        onclick: () => act(name, `${name}.login`, `Signed in to ${b.name}.`) },
      el('i', { class: b.icon }), `Sign in with ${b.name}`),
      el('div', { class: 'svc-who' }, el('span', {}, cfg.ready
        ? 'Opens your browser. Your password stays with ' + b.name + '; Xenon-Edge keeps only the sign-in, encrypted in your keyring.'
        : `This build has no ${b.name} app built in. Add your own once (below), then sign in.`)));
  }

  function card(name, title, chips, body, own) {
    const s = svc[name];
    const cfg = s.cfg || {};
    const st = s.st || {};
    return el('div', { class: 'pv-discord svc-card' },
      el('div', { class: 'dc-row' }, el('div', { class: 'pv-sub-title' }, title), el('div', { class: 'dc-status' }, ...chips)),
      accountRow(name, body.signedIn),
      st.error && st.authenticated ? el('div', { class: 'pv-msg bad' }, st.error) : null,
      s.msg ? el('div', { class: `pv-msg${s.bad ? ' bad' : ''}` }, s.msg) : null,
      body.note ? el('div', { class: 'pv-muted' }, body.note) : null,
      ...(body.extra || []),
      !cfg.ready && !s.own ? null : el('details', { class: 'svc-own', open: s.own || null, ontoggle: (e) => { s.own = e.target.open; } },
        el('summary', {}, cfg.clientId ? `Using your own ${BRAND[name].name} app` : `Use your own ${BRAND[name].name} app${cfg.builtIn ? ' (optional)' : ''}`),
        own));
  }

  // ------------------------------------------------------------ Spotify

  function spotifyCard() {
    const s = svc.spotify;
    const cfg = s.cfg || {};
    const st = s.st || {};
    const redirect = cfg.redirectUri || 'http://127.0.0.1:43821/callback';
    const own = el('div', { class: 'dc-form' },
      el('div', { class: 'pv-muted' }, 'Spotify limits each developer app to five listed users, and its owner needs Premium. Your own app keeps you clear of that.'),
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'Open the ', link('https://developer.spotify.com/dashboard/create', 'Spotify Developer Dashboard'), ' and create an app. Any name will do.'),
        el('li', {}, 'As the ', el('b', {}, 'Redirect URI'), ' enter ', el('code', {}, redirect), ' ', copyBtn('spotify', redirect, 'Redirect URI'), ' and tick ', el('b', {}, 'Web API'), '. Save.'),
        el('li', {}, 'Copy the app\'s ', el('b', {}, 'Client ID'), ' here and press Save. No secret is needed. Then press ', el('b', {}, 'Sign in with Spotify'), '.')),
      el('div', { class: 'dc-fields' },
        el('label', {}, 'Client ID', el('input', { class: 'input', value: s.id, placeholder: cfg.builtIn ? 'Empty: use the built-in app' : '32 characters', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { s.id = e.target.value; } }))),
      el('div', { class: 'pv-actions' },
        el('button', { class: 'btn btn-small btn-accent', disabled: s.busy || null, onclick: () => saveOwn('spotify', { clientId: s.id.trim() }, s.id.trim() ? 'Saved. Now sign in.' : 'Back to the built-in app.') },
          icon('fa-solid fa-floppy-disk', 'margin-right:6px'), 'Save')));
    const chips = [chip(true, 'Playback: no setup'),
      chip(!!st.authenticated, st.authenticated ? `Account${st.premium === false ? ' (Free)' : st.premium ? ' (Premium)' : ''}` : 'Account: optional', !st.authenticated)];
    return card('spotify', 'Spotify account', chips, {
      signedIn: (x) => `Likes, your queue, playlists and devices${x.premium === false ? ' · Free: playlists and skipping need Premium' : ''}`,
      note: st.authenticated ? '' : 'Play, pause, skip, seek, shuffle, repeat and volume already work. Signing in adds liking songs, your queue, your playlists and choosing the device that plays.',
    }, own);
  }

  // ------------------------------------------------------------ Slack

  function slackCard() {
    const s = svc.slack;
    const cfg = s.cfg || {};
    const st = s.st || {};
    const own = el('div', { class: 'dc-form' },
      el('ol', { class: 'dc-steps' },
        el('li', {}, el('button', { class: 'btn btn-small btn-accent', onclick: () => api.openExternal(cfg.createUrl || 'https://api.slack.com/apps?new_app=1') },
          icon('fa-brands fa-slack', 'margin-right:6px'), 'Create the Slack app'), ' opens Slack with everything filled in: pick your workspace and press ', el('b', {}, 'Create'), '.'),
        el('li', {}, 'On the app\'s ', el('b', {}, 'Basic Information'), ' page copy the ', el('b', {}, 'Client ID'), ' (App Credentials) here and press Save.'),
        el('li', {}, 'Press ', el('b', {}, 'Sign in with Slack'), '. Some workspaces need an admin to approve new apps.')),
      el('div', { class: 'dc-fields' },
        el('label', {}, 'Client ID', el('input', { class: 'input', value: s.id, placeholder: cfg.builtIn ? 'Empty: use the built-in app' : '1234567890.1234567890', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { s.id = e.target.value; } }))),
      el('div', { class: 'pv-actions' },
        el('button', { class: 'btn btn-small btn-accent', disabled: s.busy || null, onclick: () => saveOwn('slack', { clientId: s.id.trim() }, s.id.trim() ? 'Saved. Now sign in.' : 'Back to the built-in app.') },
          icon('fa-solid fa-floppy-disk', 'margin-right:6px'), 'Save')),
      el('details', { class: 'svc-manifest' }, el('summary', {}, 'The app manifest (what the app may do)'), el('pre', {}, cfg.manifest || ''), copyBtn('slack', cfg.manifest || '', 'Manifest')),
      el('details', { class: 'svc-manifest' }, el('summary', {}, 'Or paste a User OAuth Token instead'),
        el('div', { class: 'pv-muted' }, 'For an app made the old way: its User OAuth Token (xoxp-…) from OAuth & Permissions. It does not renew itself.'),
        el('div', { class: 'dc-fields' },
          el('label', {}, 'User OAuth Token', el('input', { class: 'input', type: 'password', value: s.token, autocomplete: 'off', placeholder: 'xoxp-…', oninput: (e) => { s.token = e.target.value; } }))),
        el('button', { class: 'btn btn-small', disabled: s.busy || null, onclick: async () => {
          if (!s.token.trim()) { say('slack', 'Paste the token first.', true); return; }
          if (await saveOwn('slack', { token: s.token.trim() }, 'Connected with the pasted token.')) s.token = '';
        } }, 'Use this token')));
    const chips = [chip(!!st.authenticated, st.authenticated ? (st.team || 'Connected') : 'Not signed in', !st.authenticated)];
    return card('slack', 'Slack account', chips, {
      signedIn: (x) => `${x.team ? `${x.team} · ` : ''}status, presence, mentions and DMs${cfg.kind === 'pasted' ? ' (pasted token)' : ''}`,
      note: st.authenticated ? '' : 'Signing in lets the tile set your status, go away or active, pause notifications and show your mentions and unread messages.',
    }, own);
  }

  // ------------------------------------------------------------ YouTube Music

  function youtubeCard() {
    const s = svc.youtube;
    const cfg = s.cfg || {};
    const st = s.st || {};
    const own = el('div', { class: 'dc-form' },
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'In the ', link('https://console.cloud.google.com/projectcreate', 'Google Cloud console'), ' make a project, then turn on the ', link('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3'), '.'),
        el('li', {}, 'Under ', link('https://console.cloud.google.com/auth/overview', 'Google Auth Platform'), ' set it up as ', el('b', {}, 'External'), ', add yourself as a test user (or publish it), then under ', el('b', {}, 'Clients'), ' create a client of type ', el('b', {}, 'Desktop app'), '.'),
        el('li', {}, 'Copy its ', el('b', {}, 'Client ID'), ' and ', el('b', {}, 'Client secret'), ' here and press Save. Google treats a desktop app\'s secret as public, so it is kept as plain settings.')),
      el('div', { class: 'dc-fields' },
        el('label', {}, 'Client ID', el('input', { class: 'input', value: s.id, placeholder: cfg.builtIn ? 'Empty: use the built-in app' : '…apps.googleusercontent.com', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { s.id = e.target.value; } })),
        el('label', {}, 'Client secret', el('input', { class: 'input', type: 'password', value: s.secret, placeholder: cfg.secretSet ? 'Saved' : 'GOCSPX-…', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { s.secret = e.target.value; } }))),
      el('div', { class: 'pv-actions' },
        el('button', { class: 'btn btn-small btn-accent', disabled: s.busy || null, onclick: async () => {
          const c = { clientId: s.id.trim() };
          if (s.secret.trim()) c.clientSecret = s.secret.trim();
          if (await saveOwn('youtube', c, s.id.trim() ? 'Saved. Now sign in.' : 'Back to the built-in app.')) s.secret = '';
        } }, icon('fa-solid fa-floppy-disk', 'margin-right:6px'), 'Save')),
      el('div', { class: 'pv-muted' }, 'While the app is in Testing, Google signs you out after 7 days; publishing it (no review needed for your own use) keeps you signed in.'));
    const app = svc.ytm;
    const desktop = el('details', { class: 'svc-own', open: app.open || null, ontoggle: (e) => { app.open = e.target.open; } },
      el('summary', {}, 'The YouTube Music desktop app: the queue too'),
      el('ol', { class: 'dc-steps' },
        el('li', {}, 'Install the ', link('https://github.com/pear-devs/pear-desktop', 'YouTube Music desktop app (Pear Desktop)'), ' and sign in.'),
        el('li', {}, 'In the app open ', el('b', {}, 'Plugins'), ' and turn on ', el('b', {}, 'API Server'), ' (port 26538, the default).'),
        el('li', {}, 'Tap ', el('b', {}, 'Connect to the app'), ' on the tile and choose ', el('b', {}, 'Allow'), ' in the app\'s dialog.')),
      el('div', { class: 'pv-muted' }, 'Then the tile also shows what plays next, and a tap jumps to any song in it.'));
    const chips = [chip(true, 'Playback: no setup'), chip(!!st.authenticated, st.authenticated ? 'Google account' : 'Account: optional', !st.authenticated)];
    return card('youtube', 'YouTube Music account', chips, {
      signedIn: () => 'Like and dislike songs, your playlists, in the browser and the app',
      note: st.authenticated ? '' : 'Play, pause, skip, seek and volume already work with music.youtube.com or the desktop app. Signing in with Google adds liking and disliking songs and your playlists.',
      extra: [desktop],
    }, own);
  }

  // One line for the plugin's card: { text, state: 'ok' | 'warn' | 'off' }.
  function statusOf(name, optional) {
    const st = svc[name].st || {};
    const cfg = svc[name].cfg || {};
    const b = BRAND[name];
    if (st.authenticated) return { text: `Signed in${st.user && st.user.name ? ` as ${st.user.name}` : ''}`, state: 'ok' };
    if (st.authorizing) return { text: 'Signing in…', state: 'warn' };
    if (cfg.ready) return { text: `Not signed in to ${b.name}${optional ? ' (optional)' : ''}`, state: optional ? 'off' : 'warn' };
    return { text: optional ? 'Works without an account; sign-in not set up' : 'Sign-in not set up yet', state: optional ? 'off' : 'warn' };
  }

  window.ServiceSetup = {
    statusFor(pluginId) {
      switch (String(pluginId || '').replace(/^plugin:/, '').replace(/#.*$/, '')) {
        case 'dev.edgeline.spotify': return statusOf('spotify', true);
        case 'dev.edgeline.slack': return statusOf('slack', false);
        case 'dev.edgeline.ytmusic': return statusOf('youtube', true);
        case 'dev.edgeline.discord': return typeof dcStatus === 'function' ? dcStatus() : null;
        default: return null;
      }
    },
    cardFor(pluginId) {
      switch (String(pluginId || '').replace(/^plugin:/, '').replace(/#.*$/, '')) {
        case 'dev.edgeline.spotify': return spotifyCard();
        case 'dev.edgeline.slack': return slackCard();
        case 'dev.edgeline.ytmusic': return youtubeCard();
        case 'dev.edgeline.discord': return typeof pvDiscord === 'function' ? pvDiscord() : null;
        default: return null;
      }
    },
  };
}());
