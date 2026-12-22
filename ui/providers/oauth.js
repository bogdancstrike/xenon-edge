// EdgeLine: browser sign-in for the account services (Spotify, Slack, Google
// for YouTube Music). OAuth 2.0 authorization code with PKCE (RFC 7636) and a
// loopback redirect (RFC 8252): the system browser opens the service's own
// sign-in page, the service sends the browser back to a one-shot server on
// this computer, and the code is exchanged for tokens here. No password ever
// passes through Xenon-Edge, and no client secret is needed where the service
// supports public clients.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { replaceFile } = require('../settings-file');

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function pkce() {
  const verifier = b64url(crypto.randomBytes(48));
  return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), method: 'S256' };
}
const newState = () => b64url(crypto.randomBytes(16));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The page the browser lands on after the service sends it back.
function landing(brand, ok, detail) {
  const color = ok ? (brand.color || '#2bc48a') : '#ff5b5b';
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Xenon-Edge</title>' +
    '<body style="font:17px system-ui,sans-serif;background:#111318;color:#eef0f4;display:grid;place-items:center;min-height:100vh;margin:0">' +
    '<div style="text-align:center;max-width:460px;padding:24px">' +
    `<div style="width:84px;height:84px;margin:0 auto 18px;border-radius:50%;display:grid;place-items:center;font-size:44px;background:${color}22;color:${color};border:2px solid ${color}">${ok ? '✓' : '✕'}</div>` +
    `<h2 style="margin:0 0 8px;font-weight:600">${ok ? `${esc(brand.name)} is connected` : `${esc(brand.name)} did not connect`}</h2>` +
    `<p style="margin:0;color:#a8adb8">${ok ? 'You can close this tab and go back to Xenon-Edge.' : esc(detail || 'Try again from Xenon-Edge.')}</p>` +
    '</div><script>setTimeout(function(){try{window.close()}catch(e){}},2500)</script>';
}

// Runs one sign-in: starts the loopback server, opens the browser at the URL
// authUrl(redirectUri) builds, and resolves with { code, redirectUri } once the
// service sends the browser back with the right state. `host` is the name the
// service expects in the redirect ('127.0.0.1' or 'localhost'); `port` 0 picks
// a free one (services that allow any loopback port), else it must be free.
function loopback({ host = '127.0.0.1', port = 0, pathname = '/callback', state, authUrl, openExternal, brand = { name: 'The service' },
  timeoutMs = 5 * 60 * 1000, onListening } = {}) {
  const servers = [];
  let timer = null;
  let finished = false;
  const close = () => {
    clearTimeout(timer);
    for (const s of servers) { try { s.close(); if (s.closeAllConnections) s.closeAllConnections(); } catch { /* closed */ } }
  };
  const promise = new Promise((resolve, reject) => {
    const done = (err, val) => { if (finished) return; finished = true; close(); if (err) reject(err); else resolve(val); };
    timer = setTimeout(() => done(new Error(`no answer from ${brand.name} within ${Math.round(timeoutMs / 60000)} minutes`)), timeoutMs);
    const handler = (redirectUri) => (req, res) => {
      const u = new URL(req.url, redirectUri);
      if (u.pathname !== pathname) { res.writeHead(404, { Connection: 'close' }); res.end(); return; }
      const err = u.searchParams.get('error');
      const ok = !err && u.searchParams.get('state') === state && !!u.searchParams.get('code');
      const why = err === 'access_denied' ? 'You chose not to allow access.' : err ? `${brand.name} said: ${err}` : 'The answer did not match this sign-in.';
      // No keep-alive: a later sign-in must reach its own server, not this one.
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close', 'Cache-Control': 'no-store' });
      res.end(landing(brand, ok, why));
      if (ok) done(null, { code: u.searchParams.get('code'), redirectUri });
      else done(new Error(err === 'access_denied' ? 'access was not allowed' : err ? `${brand.name}: ${err}` : 'the sign-in answer did not match (state)'));
    };
    const main = http.createServer();
    servers.push(main);
    main.on('error', (e) => done(e.code === 'EADDRINUSE' ? new Error(`port ${port} is busy; close what uses it and try again`) : e));
    main.listen(port, '127.0.0.1', () => {
      const actual = main.address().port;
      const redirectUri = `http://${host}:${actual}${pathname}`;
      main.on('request', handler(redirectUri));
      // "localhost" may resolve to ::1 first in the browser: answer there too.
      if (host === 'localhost') {
        const six = http.createServer(handler(redirectUri));
        six.on('error', () => {});
        six.listen(actual, '::1');
        servers.push(six);
      }
      if (onListening) onListening(redirectUri);
      openExternal(authUrl(redirectUri));
    });
  });
  return { promise, cancel: () => { if (!finished) { finished = true; close(); } } };
}

// Posts a form to a token endpoint and returns the JSON answer (or throws with
// the service's own description).
async function postForm(fetchImpl, url, form, what) {
  const r = await fetchImpl(url, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) {
    const e = new Error(j.error_description || (j.error && String(j.error).replace(/_/g, ' ')) || `${what} answered ${r.status}`);
    e.code = j.error || `http_${r.status}`;
    throw e;
  }
  return j;
}

// Tokens kept encrypted with Electron safeStorage (the desktop keyring).
class TokenFile {
  constructor(file, safe, what) { this.file = file; this.safe = safe; this.what = what; }
  read() {
    try {
      const raw = fs.readFileSync(this.file);
      const text = this.safe && this.safe.isEncryptionAvailable() ? this.safe.decryptString(raw) : '';
      return text ? JSON.parse(text) : null;
    } catch { return null; }
  }
  write(tok) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    if (!tok) { try { fs.unlinkSync(this.file); } catch { /* gone */ } return; }
    if (!this.safe || !this.safe.isEncryptionAvailable()) throw new Error(`no keyring to keep the ${this.what} sign-in in`);
    replaceFile(this.file, this.safe.encryptString(JSON.stringify(tok)));
  }
}

// The app registrations Xenon-Edge ships with (oauth-clients.json next to the
// app; empty values mean "none built in"). A user's own app, saved on the
// Plugins page, always wins.
let builtIn = null;
function builtInClients(file) {
  if (builtIn && !file) return builtIn;
  try { builtIn = JSON.parse(fs.readFileSync(file || path.join(__dirname, '..', 'oauth-clients.json'), 'utf8')); } catch { builtIn = {}; }
  return builtIn;
}
function builtInClient(service, file) {
  const c = builtInClients(file)[service] || {};
  return { clientId: String(c.clientId || '').trim(), clientSecret: String(c.clientSecret || '').trim() };
}

module.exports = { pkce, newState, loopback, postForm, TokenFile, builtInClient, landing, b64url };
