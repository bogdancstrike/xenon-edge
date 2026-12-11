// EdgeLine: Discord setup, inside the Discord plugin's card on the Plugins page.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The user's own Discord application is the key to Discord's local RPC. Its
// client ID is kept in plain settings, the client secret only in the keyring
// (Electron safeStorage); the page never gets either back except "is set".
'use strict';

const DISCORD_PLUGIN = 'dev.edgeline.discord';
const dc = { cfg: null, st: null, open: false, id: '', secret: '', redirect: '', msg: '', bad: false, busy: false, summary: '' };

function dcSummary(st) {
  if (!st) return '';
  return JSON.stringify([st.running, st.authenticated, st.authorizing, st.error, st.user && st.user.name, (st.scopes || []).join(' '), st.configured]);
}
// One line for the Discord plugin's card.
function dcStatus() {
  const st = dc.st || {};
  const cfg = dc.cfg || {};
  if (st.authenticated) return { text: `Connected${st.user && st.user.name ? ` as ${st.user.name}` : ''}`, state: 'ok' };
  if (!(cfg.clientId && cfg.secretSet)) return { text: 'Not set up yet: needs your Discord app', state: 'warn' };
  if (st.running === false) return { text: 'Discord is not running', state: 'warn' };
  return { text: 'Not connected', state: 'warn' };
}
function dcRefresh() {
  // Typing in a field must not be interrupted by a redraw.
  const a = document.activeElement;
  if (a && a.closest && a.closest('.pv-discord') && a.tagName === 'INPUT') return;
  pvBump();
  render();
}
api.discordConfig().then((c) => { dc.cfg = c; if (c) { dc.id = c.clientId || ''; dc.redirect = c.redirectUri || ''; } dcRefresh(); }).catch(() => {});
api.providerState('discord').then((s) => { dc.st = s; dc.summary = dcSummary(s); dcRefresh(); }).catch(() => {});
api.onProviderTopic((m) => {
  if (!m || m.topic !== 'discord') return;
  dc.st = m.data;
  const s = dcSummary(m.data);
  if (s !== dc.summary) {
    dc.summary = s;
    api.discordConfig().then((c) => { if (c) dc.cfg = c; dcRefresh(); }).catch(() => dcRefresh());
  }
});

function dcSay(msg, bad) { if (msg && window.UI) UI.toast(msg, { kind: bad ? 'error' : 'ok' }); dc.msg = bad ? msg : ''; dc.bad = !!bad; dcRefresh(); }

async function dcSave() {
  dc.busy = true; dcSay('Saving…');
  const r = await api.discordSetup({ clientId: dc.id.trim(), clientSecret: dc.secret.trim() || undefined, redirectUri: dc.redirect.trim() || undefined });
  dc.busy = false;
  if (!r || !r.ok) { dcSay((r && r.error) || 'Could not save', true); return; }
  dc.cfg = r.value;
  dc.secret = '';
  dcSay('Saved. Start Discord if it is not running, then press Connect.');
}
async function dcAct(action, okMsg) {
  const r = await api.discordAct(action, {});
  if (!r || !r.ok) dcSay((r && r.error) || 'Failed', true);
  else if (okMsg) dcSay(okMsg);
}

function dcChip(ok, text, warn) {
  return el('span', { class: `dc-chip ${ok ? 'ok' : warn ? 'warn' : 'bad'}` }, el('i', { class: `fa-solid ${ok ? 'fa-circle-check' : warn ? 'fa-circle-half-stroke' : 'fa-circle-xmark'}` }), text);
}

function pvDiscord() {
  const st = dc.st || {};
  const cfg = dc.cfg || {};
  const redirect = dc.redirect || cfg.redirectUri || 'http://localhost:47850/api/discord/callback';
  const status = el('div', { class: 'dc-status' },
    dcChip(!!cfg.clientId && !!cfg.secretSet, cfg.clientId ? (cfg.secretSet ? 'App set' : 'Secret missing') : 'No app yet', !!cfg.clientId),
    dcChip(!!st.running, st.running ? 'Discord running' : 'Discord not running'),
    dcChip(!!st.authenticated, st.authenticated ? `Connected as ${(st.user && st.user.name) || '?'}` : st.authorizing ? 'Waiting for approval in Discord' : 'Not connected', st.authorizing));
  const input = (key, attrs) => el('input', {
    class: 'input', value: dc[key], ...attrs,
    oninput: (e) => { dc[key] = e.target.value; },
  });
  const form = dc.open ? el('div', { class: 'dc-form' },
    el('ol', { class: 'dc-steps' },
      el('li', {}, 'Open the ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); api.openExternal('https://discord.com/developers/applications'); } }, 'Discord Developer Portal'),
        ' and create an application (or pick yours). Copy its ', el('b', {}, 'Application ID'), '.'),
      el('li', {}, 'Under ', el('b', {}, 'OAuth2 › Redirects'), ' add ', el('code', {}, redirect), ' ',
        el('button', { class: 'btn btn-small', onclick: () => { navigator.clipboard.writeText(redirect); dcSay('Redirect copied.'); } }, 'Copy')),
      el('li', {}, 'On the same page press ', el('b', {}, 'Reset Secret'), ' and paste the ', el('b', {}, 'Client Secret'), ' below. It goes into your keyring, never into a file in plain text.'),
      el('li', {}, 'Discord only lets the app\'s owner and its ', el('b', {}, 'App Testers'), ' use it this way. Add your account there if the app is someone else\'s.')),
    el('div', { class: 'dc-fields' },
      el('label', {}, 'Application (client) ID', input('id', { placeholder: '123456789012345678', inputmode: 'numeric' })),
      el('label', {}, 'Client secret', input('secret', { type: 'password', placeholder: cfg.secretSet ? 'Saved. Paste a new one to replace it' : 'Paste the client secret', autocomplete: 'off' })),
      el('label', {}, 'Redirect URI', input('redirect', { placeholder: redirect }))),
    el('div', { class: 'pv-actions' },
      el('button', { class: 'btn btn-small btn-accent', disabled: dc.busy || null, onclick: dcSave }, icon('fa-solid fa-key', 'margin-right:6px'), 'Save'),
      el('button', { class: 'btn btn-small', disabled: !(cfg.clientId && cfg.secretSet) || st.authenticated || null, onclick: () => dcAct('discord.connect', 'Approve the request that just opened inside Discord.') },
        icon('fa-solid fa-plug', 'margin-right:6px'), 'Connect Discord'),
      st.authenticated ? el('button', { class: 'btn btn-small danger', onclick: () => dcAct('discord.logout', 'Disconnected. The saved Discord login was removed.') }, 'Disconnect') : null),
    st.authenticated ? el('div', { class: 'pv-muted' }, `Granted: ${(st.scopes || []).join(', ') || 'nothing'}. `,
      (st.scopes || []).includes('messages.read') ? 'Channels can be read on the panel.' : 'Without messages.read, tapping a text channel opens it in Discord instead.') : null,
    el('div', { class: 'pv-muted' }, 'Not available through Discord\'s local RPC, so not offered: sending messages, camera, screen share, soundboard and your friends list.')) : null;
  return el('div', { class: 'pv-discord' },
    el('div', { class: 'dc-row' }, el('div', { class: 'pv-sub-title' }, 'Discord connection'), status, el('div', { class: 'ed-spacer' }),
      el('button', { class: `btn btn-small${dc.open ? '' : ' btn-accent'}`, onclick: () => { dc.open = !dc.open; dcRefresh(); } },
        icon('fa-solid fa-gear', 'margin-right:6px'), dc.open ? 'Close' : 'Set up')),
    st.error && !/not running/i.test(st.error) ? el('div', { class: 'pv-msg bad' }, st.error) : null,
    dc.msg ? el('div', { class: `pv-msg${dc.bad ? ' bad' : ''}` }, dc.msg) : null,
    form);
}
