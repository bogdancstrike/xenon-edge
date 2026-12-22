// Xenon-Edge: a signed-in account at a service (Spotify, Slack, Google).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// What every account needs, once: its settings and encrypted tokens, signing
// in through the browser, renewing, polling while a tile watches, a time
// limit on every request, and silence for as long as the service asks after
// a 429. A provider extends Account and says only what its service is like:
//
//   signIn()          the browser part, through browser({ … }); returns tokens
//   renew(tok)        new tokens for old; `lost` matches the error codes that
//                     mean the sign-in is gone for good
//   revoke(tok)       tells the service on sign-out (optional)
//   welcome()         after a sign-in: who is this (optional)
//   update(full)      one poll: reads the service into this.st
//   reset()           this.st as it is with nobody signed in
//
// and calls the service with request(). Tokens are { access, refresh, expires }.
'use strict';

const path = require('path');
const { EventEmitter } = require('events');
const oauth = require('./oauth');
const { settingsFile } = require('../settings-file');

const LIMIT_MS = 15000;
const SLOW_S = 30;       // after a 429 that does not say how long

// Retry-After: seconds, or a date.
function waitMs(header, now) {
  const s = Number(header);
  if (header && Number.isFinite(s)) return Math.max(0, s) * 1000;
  const at = Date.parse(header || '');
  return Number.isFinite(at) ? Math.max(0, at - now) : SLOW_S * 1000;
}

class Account extends EventEmitter {
  constructor({ dataDir, safeStorage, log, fetchImpl, openExternal, now, builtIn, limitMs }, { name, client, everyMs, config, state, lost }) {
    super();
    Object.assign(this, { service: name, everyMs, lost, defaults: config, limitMs: limitMs || LIMIT_MS });
    this.builtIn = builtIn || oauth.builtInClient(client);
    this.log = log || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.openExternal = openExternal || (() => {});
    this.now = now || Date.now;
    this.settings = settingsFile(path.join(dataDir, 'config.json'));
    this.tokens = new oauth.TokenFile(path.join(dataDir, 'token.bin'), safeStorage, name);
    this.cfg = { ...config, ...this.settings.read({}) };
    this.tok = this.readTok();
    this.st = { configured: false, authenticated: false, authorizing: false, error: '', user: null, ...state };
    this.pending = null;     // the sign-in in the browser
    this.attempt = 0;        // counts sign-ins and what ends them
    this.renewing = null;
    this.quietUntil = 0;
    this.timer = null;
    this.polling = false;
  }

  // ------------------------------------------------------------ storage

  readTok() { return this.tokens.read(); }
  saveTok() { this.tokens.write(this.tok); }
  saveCfg() { this.settings.write(this.cfg); }
  // The user's own app wins over the one Xenon-Edge ships with.
  client() { return this.cfg.clientId ? this.cfg : this.builtIn; }
  expiresIn(seconds, early = 60) { return this.now() + (seconds || 3600) * 1000 - early * 1000; }
  snapshot() { return JSON.parse(JSON.stringify(this.st)); }
  emitState() { this.emit('state', this.snapshot()); }
  // Nobody is signed in any more.
  forget() {
    this.endSignIn();
    this.tok = null;
    this.saveTok();
    this.reset();
  }

  // ------------------------------------------------------------ sign-in

  // Opens the service's own page and waits for its answer. url({ redirect_uri,
  // state, code_challenge, code_challenge_method }) → the page's address.
  // → { code, redirect_uri, code_verifier }, or null when it was cancelled.
  async browser({ url, color, ...where }) {
    const { verifier, challenge, method } = oauth.pkce();
    const state = oauth.newState();
    const run = oauth.loopback({
      ...where, state, openExternal: this.openExternal, brand: { name: this.service, color },
      authUrl: (redirect_uri) => url({ redirect_uri, state, code_challenge: challenge, code_challenge_method: method }),
    });
    const cancelled = new Promise((resolve) => { this.pending = { cancel() { run.cancel(); resolve(null); } }; });
    const got = await Promise.race([run.promise, cancelled]);
    return got && { code: got.code, redirect_uri: got.redirectUri, code_verifier: verifier };
  }
  // Ends a sign-in that is still going on; its late answer is ignored.
  endSignIn() {
    this.attempt++;
    if (this.pending) this.pending.cancel();
    this.pending = null;
    this.st.authorizing = false;
  }
  // true when signed in, false when it was cancelled or overtaken.
  async login() {
    if (!this.client().clientId) throw new Error(this.noClient);
    this.endSignIn();
    const mine = this.attempt;
    this.st.authorizing = true;
    this.st.error = '';
    this.emitState();
    let tok;
    try {
      tok = await this.signIn();
    } catch (e) {
      if (mine === this.attempt) throw e;
    } finally {
      if (mine === this.attempt) { this.pending = null; this.st.authorizing = false; this.emitState(); }
    }
    if (mine !== this.attempt || !tok) return false;
    this.reset();
    this.tok = tok;
    this.saveTok();
    this.st.configured = true;
    this.st.authenticated = true;
    this.quietUntil = 0;
    await this.welcome();
    this.emitState();
    this.kick();
    return true;
  }
  cancelLogin() { this.endSignIn(); this.emitState(); return true; }
  async logout() {
    const t = this.tok;
    this.forget();
    this.emitState();
    // Tell the service too, so the sign-in ends everywhere (best effort).
    if (t && this.revoke) await this.revoke(t).catch(() => {});
    return true;
  }
  welcome() {}

  // Access tokens that are about to run out are renewed first. One renewal at
  // a time: some services take a refresh token only once.
  async fresh(force = false) {
    const t = this.tok;
    if (!t) throw new Error(`${this.service} is not connected`);
    if (!t.refresh || !(force || !t.access || (t.expires && this.now() >= t.expires))) return;
    if (!this.renewing) {
      this.renewing = this.renew(t).then((next) => {
        if (this.tok !== t) throw new Error(`${this.service} is not connected`);   // signed out meanwhile
        this.tok = { ...t, ...next };
        this.saveTok();
      }, (e) => {
        if (this.tok === t && this.lost.test(String(e.code))) {
          this.forget();
          this.emitState();
          throw new Error(`the ${this.service} sign-in ran out or was removed: sign in again`);
        }
        throw e;
      }).finally(() => { this.renewing = null; });
    }
    await this.renewing;
  }

  // ------------------------------------------------------------ requests

  // fetch with a time limit that covers reading the answer too.
  send(url, init = {}) {
    const stop = new AbortController();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const e = new Error(`${this.service} did not answer in time`);
        stop.abort(e);
        reject(e);
      }, this.limitMs);
      this.fetch(url, { ...init, signal: stop.signal }).then((r) => { if (timer.unref) timer.unref(); resolve(r); },
        (e) => { clearTimeout(timer); reject(e); });
    });
  }
  // The same, silent while the service has asked for quiet.
  async request(url, init) {
    const slow = () => new Error(`${this.service} asked to slow down`);
    if (this.now() < this.quietUntil) throw slow();
    const r = await this.send(url, init);
    if (r.status !== 429) return r;
    const header = r.headers && r.headers.get ? r.headers.get('retry-after') : '';
    this.quietUntil = Math.max(this.quietUntil, this.now() + waitMs(header, this.now()));
    throw slow();
  }
  // A form to a token endpoint. A sign-in is asked for by hand: it goes out.
  form(url, fields) {
    const ask = fields.grant_type === 'refresh_token' ? this.request : this.send;
    return oauth.postForm(ask.bind(this), url, fields, this.service);
  }

  // ------------------------------------------------------------ polling

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll(), this.everyMs);
    if (this.timer.unref) this.timer.unref();
    this.kick();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  kick() { setTimeout(() => this.poll(), 50); }
  ready() { return this.st.authenticated; }
  async poll(full) {
    if (!this.ready() || this.polling || this.now() < this.quietUntil) return;
    this.polling = true;
    const mine = this.attempt;
    try {
      await this.update(full);
      this.st.error = '';
    } catch (e) {
      this.st.error = String(e.message || e);
    } finally {
      this.polling = false;
      // Signed out while it was reading: none of it is to be shown.
      if (mine !== this.attempt && !this.tok) this.reset();
      this.emitState();
    }
  }
}

module.exports = { Account };
