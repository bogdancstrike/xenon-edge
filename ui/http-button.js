// Xenon-Edge: HTTP request buttons (main process).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A panel button can send one HTTP request the user wrote: a webhook, a
// smart plug, a home server, a CI trigger. The request runs here, never in a
// page. Each method + URL must be approved once in the Xenon-Edge window, so
// a page imported from someone else cannot send requests on its own.
'use strict';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
const MAX_BODY = 64 * 1024;
const MAX_HEADERS = 20;
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'keep-alive', 'proxy-authorization', 'proxy-connection']);

// "Name: value" per line; blank lines and lines without a colon are skipped.
function parseHeaders(text) {
  const out = {};
  let n = 0;
  for (const line of String(text || '').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim();
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/.test(k) || BLOCKED_HEADERS.has(k.toLowerCase()) || /[\r\n\0]/.test(v) || v.length > 2048) continue;
    if (++n > MAX_HEADERS) break;
    out[k] = v;
  }
  return out;
}

// A request spec as the widget stores it, checked and normalised, or an error.
function validate(spec) {
  const s = spec || {};
  const method = String(s.method || 'GET').toUpperCase();
  if (!METHODS.includes(method)) return { error: `Method ${method} is not allowed` };
  let url;
  try { url = new URL(String(s.url || '').trim()); } catch { return { error: 'Enter a full address, starting with http:// or https://' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Only http:// and https:// addresses' };
  if (url.username || url.password) return { error: 'Put credentials in a header, not in the address' };
  const body = method === 'GET' || method === 'HEAD' ? '' : String(s.body || '');
  if (Buffer.byteLength(body) > MAX_BODY) return { error: 'The body is larger than 64 KB' };
  const timeout = Math.min(30, Math.max(2, Math.round(Number(s.timeout) || 10)));
  return { method, url: url.href, headers: parseHeaders(s.headers), body, timeout };
}

// What an approval covers: the method and the address (headers and body may
// change without asking again; they are the user's own).
const approvalKey = (v) => `http:${v.method} ${v.url}`;

// Sends the request; resolves to { ok, status, statusText, ms, text } and
// never rejects. `fetchImpl` is injectable for tests.
async function send(spec, { approved, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const v = validate(spec);
  if (v.error) return { ok: false, error: v.error };
  if (!approved || !approved.has(approvalKey(v))) return { ok: false, needsApproval: true, error: 'Allow this request in Xenon-Edge first (Dashboard › Widget settings)' };
  const ctl = new AbortController();
  const t0 = now();
  const timer = setTimeout(() => ctl.abort(), v.timeout * 1000);
  try {
    const headers = { 'User-Agent': 'Xenon-Edge', ...v.headers };
    if (v.body && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = /^\s*[[{]/.test(v.body) ? 'application/json' : 'text/plain; charset=utf-8';
    }
    const res = await fetchImpl(v.url, { method: v.method, headers, body: v.body || undefined, signal: ctl.signal, redirect: 'follow' });
    let text = '';
    if (v.method !== 'HEAD') { try { text = (await res.text()).slice(0, 2000); } catch { text = ''; } }
    return { ok: res.status >= 200 && res.status < 400, status: res.status, statusText: res.statusText || '', ms: now() - t0, text };
  } catch (err) {
    const aborted = err && err.name === 'AbortError';
    return { ok: false, error: aborted ? `No answer in ${v.timeout} s` : `Could not connect: ${(err && err.cause && err.cause.code) || (err && err.message) || 'error'}`, ms: now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { METHODS, validate, parseHeaders, approvalKey, send };
