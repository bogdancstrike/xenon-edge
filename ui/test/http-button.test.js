'use strict';
const assert = require('assert');
const H = require('../http-button');
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`  ${name}`); };
(async () => {
  await t('validate', () => {
    assert.match(H.validate({ url: 'ftp://x' }).error, /http/);
    assert.match(H.validate({ url: 'nope' }).error, /full address/);
    assert.match(H.validate({ url: 'https://u:p@x.y/' }).error, /credentials/);
    assert.match(H.validate({ url: 'https://x.y', method: 'TRACE' }).error, /not allowed/);
    assert.match(H.validate({ url: 'https://x.y', method: 'POST', body: 'a'.repeat(70000) }).error, /64 KB/);
    const v = H.validate({ url: 'http://192.168.1.5/relay?on=1', method: 'post', body: '{"a":1}', timeout: 99 });
    assert.deepStrictEqual([v.method, v.url, v.body, v.timeout], ['POST', 'http://192.168.1.5/relay?on=1', '{"a":1}', 30]);
    assert.strictEqual(H.validate({ url: 'https://x.y', method: 'GET', body: 'ignored' }).body, '');
  });
  await t('headers', () => {
    const h = H.parseHeaders('Authorization: Bearer abc\nHost: evil\nbad header: x\nX-Ok:  1 \n\nnocolon\nX-Inj: a\rb');
    assert.deepStrictEqual(h, { Authorization: 'Bearer abc', 'X-Ok': '1' });
  });
  await t('needs approval; approval covers method + url', async () => {
    let called = 0;
    const fetchImpl = async () => { called++; return { status: 204, statusText: 'No Content', text: async () => '' }; };
    const spec = { url: 'https://hooks.example/x', method: 'POST', body: '{}' };
    const r1 = await H.send(spec, { approved: new Set(), fetchImpl });
    assert.ok(r1.needsApproval && !called);
    const ok = new Set([H.approvalKey(H.validate(spec))]);
    const r2 = await H.send(spec, { approved: ok, fetchImpl });
    assert.deepStrictEqual([r2.ok, r2.status, called], [true, 204, 1]);
    const r3 = await H.send({ ...spec, method: 'DELETE' }, { approved: ok, fetchImpl });
    assert.ok(r3.needsApproval);
  });
  await t('content type, errors and timeout', async () => {
    let seen;
    const spec = { url: 'https://a.b/', method: 'POST', body: '{"x":1}' };
    const approved = new Set([H.approvalKey(H.validate(spec))]);
    await H.send(spec, { approved, fetchImpl: async (u, o) => { seen = o; return { status: 500, statusText: 'Oops', text: async () => 'bad' }; } });
    assert.strictEqual(seen.headers['Content-Type'], 'application/json');
    const r = await H.send(spec, { approved, fetchImpl: async () => { const e = new Error('x'); e.cause = { code: 'ECONNREFUSED' }; throw e; } });
    assert.match(r.error, /ECONNREFUSED/);
    const slow = { ...spec, timeout: 2 };
    const r2 = await H.send(slow, { approved, fetchImpl: (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => { const e = new Error('a'); e.name = 'AbortError'; rej(e); })) });
    assert.match(r2.error, /No answer in 2 s/);
    const r3 = await H.send(spec, { approved, fetchImpl: async () => ({ status: 500, statusText: 'Oops', text: async () => 'x'.repeat(5000) }) });
    assert.deepStrictEqual([r3.ok, r3.text.length], [false, 2000]);
  });
  console.log(`http-button: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
