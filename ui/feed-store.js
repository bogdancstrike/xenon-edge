// Xenon-Edge: when a web feed is fresh, and what is shown when it is not.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The one place that decides. A tile asks by feed name and parameters and is
// told the answer to show plus how it stands, in _feed:
//   at      when the last good answer came (0: never)
//   failed  the latest attempt did not work
//   stale   ms after `at` from which the tile says how old it is
//   next    ms until asking again can bring something new
// A failed refresh keeps the last good answer and is tried again after a
// minute: an offline start must not leave a tile showing an error for its
// feed's whole refresh time (12 h for some). { fresh: true } ("Try again")
// asks the source whatever is stored. Tiles asking for the same thing at the
// same moment share one request.
'use strict';
const RETRY_MS = 60 * 1000;
const KEEP = 200;

// sources: { name: async (params) => answer }; ttlMin: { name: minutes }.
function create({ sources, ttlMin, now = () => Date.now() }) {
  const entries = new Map();   // key -> { good, at, tried, error, pending }

  // A tile may set its own refresh time (_ttlSec, at least 5 s).
  const ttlOf = (name, p) => (p._ttlSec >= 5 ? Math.min(86400, p._ttlSec) * 1000 : (ttlMin[name] || 30) * 60 * 1000);

  function answer(e, ttl) {
    const wait = e.error ? Math.min(ttl, RETRY_MS) : ttl;
    const _feed = { at: e.at, failed: !!e.error, stale: ttl * 2 + RETRY_MS, next: Math.max(250, e.tried + wait - now()) };
    return e.good ? { ...e.good, _feed } : { ok: false, error: e.error, _feed };
  }

  async function ask(e, name, p) {
    try {
      e.good = { ok: true, at: now(), ...(await sources[name](p)) };
      e.at = now();
      e.error = '';
    } catch (err) {
      e.error = err.name === 'TimeoutError' ? 'the service did not answer' : err.message || 'the service did not answer';
    }
    e.tried = now();
    e.pending = null;
  }

  async function get(name, params, { fresh = false } = {}) {
    if (!Object.hasOwn(sources, name)) return { ok: false, error: 'unknown feed' };
    const p = params && typeof params === 'object' ? params : {};
    const key = `${name}|${JSON.stringify(p)}`.slice(0, 4000);
    const ttl = ttlOf(name, p);
    const e = entries.get(key) || { good: null, at: 0, tried: -Infinity, error: '', pending: null };
    // Used last goes last, so the first is the one to drop.
    entries.delete(key);
    entries.set(key, e);
    if (entries.size > KEEP) entries.delete(entries.keys().next().value);
    if (!e.pending && (fresh || now() - e.tried >= (e.error ? Math.min(ttl, RETRY_MS) : ttl))) e.pending = ask(e, name, p);
    if (e.pending) await e.pending;
    return answer(e, ttl);
  }
  return { get };
}

module.exports = { create };
