// The requests behind the web feeds (feed-http.js), with a made-up network.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { client } = require('../feed-http');

let asked = [];
let answer;
globalThis.fetch = async (url, o) => {
  asked.push({ url, headers: o.headers });
  assert.ok(o.signal instanceof AbortSignal, 'every request has a time limit');
  if (answer === 'hang') return new Promise((_r, no) => { const keep = setTimeout(() => {}, 5000); o.signal.addEventListener('abort', () => { clearTimeout(keep); no(o.signal.reason); }); });
  const { status = 200, body = '{}', type = 'application/json' } = answer;
  return new Response(body, { status, headers: { 'content-type': type } });
};
const http = client({ headers: { Accept: 'x/y' }, ms: 50 });
const png = { body: Buffer.from('picture'), type: 'image/png; charset=x' };

(async () => {
  answer = { body: '{"a":1}' };
  assert.deepEqual(await http.getJson('https://a.example/'), { a: 1 });
  assert.deepEqual(asked[0].headers, { 'User-Agent': 'Xenon-Edge dashboard', Accept: 'x/y' });

  answer = 'hang';
  await assert.rejects(http.getJson('https://a.example/'), { name: 'TimeoutError' });

  for (const [status, who, says] of [[429, 'ESPN', /^rate limited by ESPN; it will retry later$/], [403, '', /rate limited by the service/],
    [404, '', /^not found$/], [404, 'DEV', /DEV has nothing under that name/], [401, '', /needs a sign-in/], [500, 'DEV', /^DEV answered 500$/]]) {
    answer = { status };
    await assert.rejects(http.getJson('https://a.example/', { who }), (e) => says.test(e.message) && e.status === status && e.notFound === (status === 404));
  }

  answer = { body: 'x'.repeat(20), type: 'text/xml' };
  assert.equal((await http.getText('https://a.example/')).length, 20);
  await assert.rejects(http.getText('https://a.example/', { max: 10 }), /more than the widget reads/);

  answer = png;
  assert.equal(await http.inlineImage('https://a.example/p.png'), `data:image/png;base64,${png.body.toString('base64')}`);
  asked = [];
  for (const url of ['', undefined, 'http://a.example/p.png', 'file:///etc/passwd', 'javascript:1']) assert.equal(await http.inlineImage(url), '');
  assert.equal(await http.inlineImage('https://b.example/p.png', { allow: (u) => u.includes('a.example') }), '');
  assert.equal(asked.length, 0, 'an address that may not be asked is not');
  assert.equal(await http.inlineImage('https://a.example/p.png', { max: 3 }), '');
  answer = { ...png, type: 'text/html' };
  assert.equal(await http.inlineImage('https://a.example/p.png'), '');
  await assert.rejects(http.inlineImage('https://a.example/p.png', { must: true }), /not a usable image/);

  answer = { body: JSON.stringify({ results: [{ name: 'Lisbon', latitude: 1, longitude: 2 }] }) };
  asked = [];
  assert.equal((await http.geocode('Lisbon')).name, 'Lisbon');
  assert.equal((await http.geocode(' lisbon ')).name, 'Lisbon');
  assert.equal(asked.length, 1, 'a city is looked up once');
  answer = { body: '{}' };
  await assert.rejects(http.geocode('Nowhere'), /no place called “Nowhere”/);

  // What a feed file still asks by itself has a time limit too.
  for (const f of fs.readdirSync(path.join(__dirname, '..')).filter((n) => /^feeds.*\.js$/.test(n))) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    for (const m of src.matchAll(/\bfetch\(/g)) assert.match(src.slice(m.index, m.index + 260), /signal:/, `${f}: a request without a time limit`);
    assert.doesNotMatch(src, /async function (getJson|inlineImage)\b/, `${f}: use feed-http.js`);
  }
  console.log('feed-http: passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
