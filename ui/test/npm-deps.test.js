// packaging/npm-deps.sh: the step of the installer that downloads the
// interface's packages and Electron. It must get through a network that
// re-signs HTTPS when the system trusts that network's authority, and when a
// download fails it must name the cause instead of leaving a stack trace.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { spawnSync, spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const HELPER = path.join(ROOT, 'packaging', 'npm-deps.sh');
const SHARED = path.join(ROOT, 'packaging', 'system-ca.sh');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeline-npmdeps-'));
let passed = 0;

// A project with a lock file, and an "npm" that does what the case says.
const ui = path.join(tmp, 'ui');
fs.mkdirSync(ui);
fs.writeFileSync(path.join(ui, 'package-lock.json'), '{}');
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const calls = path.join(tmp, 'calls');
const seen = path.join(tmp, 'seen-env');
fs.writeFileSync(path.join(bin, 'npm'), `#!/usr/bin/env bash
echo "$*" >> "${calls}"
printf '%s' "\${NODE_EXTRA_CA_CERTS-<unset>}" > "${seen}"
n=$(wc -l < "${calls}")
if [ -n "\${FAKE_SCRIPT:-}" ]; then exec node -e "$FAKE_SCRIPT"; fi
if [ "$n" -ge "\${FAKE_OK_FROM:-99}" ]; then echo "added 1 package"; exit 0; fi
[ -n "\${FAKE_OUT:-}" ] && echo "$FAKE_OUT" >&2
exit "\${FAKE_EXIT:-0}"
`, { mode: 0o755 });

function run(env = {}) {
  fs.writeFileSync(calls, '');
  const base = { ...process.env, PATH: `${bin}:${process.env.PATH}`, EDGELINE_CA_BUNDLES: '/nonexistent/none.crt' };
  delete base.NODE_EXTRA_CA_CERTS;
  for (const k of ['https_proxy', 'HTTPS_PROXY', 'http_proxy', 'HTTP_PROXY']) delete base[k];
  const r = spawnSync('bash', [HELPER, ui], { env: { ...base, ...env }, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, ''), calls: fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean),
    ca: fs.existsSync(seen) ? fs.readFileSync(seen, 'utf8') : null };
}
const test = (name, fn) => { fn(); passed++; };
const bundle = path.join(tmp, 'system.crt');
fs.writeFileSync(bundle, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');
const empty = path.join(tmp, 'empty.crt');
fs.writeFileSync(empty, '');

test('it runs npm ci once, quietly, and passes success through', () => {
  const r = run({ FAKE_OK_FROM: '1' });
  assert.strictEqual(r.code, 0);
  assert.deepStrictEqual(r.calls, ['ci --no-audit --no-fund --loglevel=error']);
  assert.doesNotMatch(r.out, /error:/);
});

test('Node is told to trust the system\'s certificates: the first bundle that exists and is not empty', () => {
  assert.strictEqual(run({ FAKE_OK_FROM: '1', EDGELINE_CA_BUNDLES: `/nonexistent/a.crt ${empty} ${bundle} /nonexistent/b.crt` }).ca, bundle);
  assert.strictEqual(run({ FAKE_OK_FROM: '1' }).ca, '<unset>', 'none found: nothing is set');
});

test('a certificate file the user named is left alone', () => {
  const mine = path.join(tmp, 'mine.pem');
  fs.writeFileSync(mine, 'x');
  assert.strictEqual(run({ FAKE_OK_FROM: '1', NODE_EXTRA_CA_CERTS: mine, EDGELINE_CA_BUNDLES: bundle }).ca, mine);
});

test('the default list names where Debian, Fedora, openSUSE and Alpine keep theirs', () => {
  const src = fs.readFileSync(SHARED, 'utf8');
  for (const f of ['/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt', '/etc/ssl/ca-bundle.pem', '/etc/ssl/cert.pem']) assert.ok(src.includes(f), f);
});

const CERT_ERRORS = [
  'RequestError: unable to get local issuer certificate',                       // the report this was written for
  'RequestError: unable to verify the first certificate; if the root CA is installed locally, try running Node.js with --use-system-ca',
  'Error: self-signed certificate in certificate chain',
  'npm error code SELF_SIGNED_CERT_IN_CHAIN',
  'npm error code UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
];
test('a certificate that cannot be verified is named as that, with what to do', () => {
  for (const line of CERT_ERRORS) {
    const r = run({ FAKE_EXIT: '1', FAKE_OUT: `npm error command sh -c node install.js\nnpm error ${line}\nnpm error     at ClientRequest.<anonymous>`, EDGELINE_CA_BUNDLES: bundle });
    assert.strictEqual(r.code, 1, line);
    assert.strictEqual(r.calls.length, 1, 'not retried: asking again changes nothing');
    assert.match(r.out, /error: Node could not verify the certificate of a server it downloads from\./, line);
    assert.match(r.out, /company proxy, or VPN or antivirus software/);
    assert.ok(r.out.includes(`The system's certificates (${bundle}) were tried too`), 'says the system store was tried');
    assert.match(r.out, /sudo update-ca-certificates/);
    assert.match(r.out, /NODE_EXTRA_CA_CERTS=\/path\/to\/your-authority\.pem \.\/install\.sh/);
    assert.ok(r.out.includes(line), 'npm\'s own message is still shown');
  }
});

test('it never offers to turn certificate checks off', () => {
  const src = [HELPER, SHARED, path.join(ROOT, 'install.sh'), path.join(ROOT, 'packaging', 'deb', 'build.sh'), path.join(ROOT, 'packaging', 'appimage', 'build.sh')]
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(src, /NODE_TLS_REJECT_UNAUTHORIZED|strict-ssl|--insecure|rejectUnauthorized/);
  const r = run({ FAKE_EXIT: '1', FAKE_OUT: CERT_ERRORS[0] });
  assert.match(r.out, /Turning certificate\s+checks off is not offered here/);
});

test('with the user\'s own certificate file set, the message says that one did not cover it', () => {
  const mine = path.join(tmp, 'mine.pem');
  const r = run({ FAKE_EXIT: '1', FAKE_OUT: CERT_ERRORS[0], NODE_EXTRA_CA_CERTS: mine });
  assert.ok(r.out.includes(`NODE_EXTRA_CA_CERTS is set to ${mine} and that did not cover it.`));
  assert.doesNotMatch(r.out, /were tried too/);
});

test('an interrupted download is tried once more, and that is enough when it then works', () => {
  for (const line of ['npm error code ECONNRESET', 'RequestError: socket hang up', 'npm error network timeout at: https://registry.npmjs.org/x']) {
    const r = run({ FAKE_EXIT: '1', FAKE_OUT: line, FAKE_OK_FROM: '2' });
    assert.strictEqual(r.code, 0, line);
    assert.strictEqual(r.calls.length, 2);
    assert.match(r.out, /the download was interrupted; trying once more/);
    assert.doesNotMatch(r.out, /^error:/m);
  }
});

test('a connection that stays down: two tries, then said plainly, with the proxy hint that applies', () => {
  let r = run({ FAKE_EXIT: '1', FAKE_OUT: 'npm error code ETIMEDOUT' });
  assert.strictEqual(r.code, 1);
  assert.strictEqual(r.calls.length, 2, 'once more and no further');
  assert.match(r.out, /error: a download did not get through\./);
  assert.match(r.out, /registry\.npmjs\.org and Electron from github\.com/);
  assert.match(r.out, /Behind a proxy, set https_proxy first/);
  r = run({ FAKE_EXIT: '1', FAKE_OUT: 'npm error code ENOTFOUND', https_proxy: 'http://proxy.example:3128' });
  assert.strictEqual(r.calls.length, 1, 'a name that does not resolve is not retried');
  assert.match(r.out, /A proxy is set in the environment \(http:\/\/proxy\.example:3128\)/);
});

test('files npm cannot write, a full disk, a wrong clock, and anything else', () => {
  let r = run({ FAKE_EXIT: '243', FAKE_OUT: 'npm error code EACCES\nnpm error syscall mkdir' });
  assert.strictEqual(r.code, 243, 'npm\'s exit code is passed on');
  assert.match(r.out, /Do not run the installer with sudo/);
  assert.match(r.out, /sudo chown -R/);
  r = run({ FAKE_EXIT: '1', FAKE_OUT: 'npm error code ENOSPC' });
  assert.match(r.out, /error: the disk is full\./);
  r = run({ FAKE_EXIT: '1', FAKE_OUT: 'Error: certificate has expired' });
  assert.match(r.out, /refused as expired or not yet valid/);
  assert.match(r.out, /This computer's clock reads:/);
  r = run({ FAKE_EXIT: '7', FAKE_OUT: 'npm error something nobody has seen before' });
  assert.strictEqual(r.code, 7);
  assert.match(r.out, /error: npm ci failed \(exit 7\)\. Its message is above\./);
  assert.ok(r.out.includes('something nobody has seen before'));
});

test('the installer goes through it, and stops when it fails', () => {
  const sh = fs.readFileSync(path.join(ROOT, 'install.sh'), 'utf8');
  assert.match(sh, /bash "\$ROOT\/packaging\/npm-deps\.sh" "\$ROOT\/ui" \|\| exit \$\?/);
  assert.doesNotMatch(sh, /^\s*\(cd "\$ROOT\/ui" && npm ci/m, 'no bare npm ci left beside it');
  assert.strictEqual(spawnSync('bash', ['-n', HELPER]).status, 0);
  assert.strictEqual(spawnSync('bash', ['-n', SHARED]).status, 0);
  // Both package builds download through Node as well, and trust the same store.
  for (const f of ['deb', 'appimage']) {
    const b = fs.readFileSync(path.join(ROOT, 'packaging', f, 'build.sh'), 'utf8');
    assert.match(b, /\. "\$ROOT\/packaging\/system-ca\.sh"\nedgeline_trust_system_cas\n/, f);
  }
  // Sourced twice in one run (the installer, then a build), the first choice stands.
  const twice = spawnSync('bash', ['-c', `. "${SHARED}"; EDGELINE_CA_BUNDLES="${bundle}"; edgeline_trust_system_cas; EDGELINE_CA_BUNDLES=/nonexistent; edgeline_trust_system_cas; printf '%s|%s' "$NODE_EXTRA_CA_CERTS" "$EDGELINE_CA_NOTE"`],
    { encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.strictEqual(twice.stdout, `${bundle}|${bundle}`);
  assert.strictEqual(spawnSync('bash', [HELPER, path.join(tmp, 'nowhere')], { encoding: 'utf8' }).status, 2, 'a directory with no lock file is refused');
});

// The real thing, end to end: a server whose certificate comes from a private
// authority, as on a network that re-signs HTTPS. Node refuses it; with that
// authority in "the system's" bundle the helper's child gets through. Needs
// the openssl command to make the certificates; skipped where there is none.
async function realTls() {
  if (spawnSync('openssl', ['version']).status !== 0) { console.log('npm-deps: openssl not found, the live TLS case is skipped'); return; }
  const pki = path.join(tmp, 'pki');
  fs.mkdirSync(pki);
  const ossl = (...a) => { const r = spawnSync('openssl', a, { cwd: pki, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr); };
  ossl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/O=Test/CN=Test Inspection CA');
  ossl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'srv.key', '-out', 'srv.csr', '-subj', '/CN=localhost');
  fs.writeFileSync(path.join(pki, 'ext.cnf'), 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\n');
  ossl('x509', '-req', '-in', 'srv.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'srv.pem', '-days', '2', '-extfile', 'ext.cnf');
  const server = https.createServer({ key: fs.readFileSync(path.join(pki, 'srv.key')), cert: fs.readFileSync(path.join(pki, 'srv.pem')) }, (req, res) => res.end('electron'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  // What Electron's install script does, reduced to the request that failed.
  const script = `require('https').get('https://localhost:${port}/', (r) => { r.resume(); r.on('end', () => process.exit(0)); }).on('error', (e) => { console.error('RequestError: ' + e.message); process.exit(1); });`;
  const go = (env) => new Promise((resolve) => {
    fs.writeFileSync(calls, '');
    const base = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_SCRIPT: script };
    delete base.NODE_EXTRA_CA_CERTS;
    const c = spawn('bash', [HELPER, ui], { env: { ...base, ...env } });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => resolve({ code, out }));
  });
  try {
    const without = await go({ EDGELINE_CA_BUNDLES: '/nonexistent/none.crt' });
    assert.strictEqual(without.code, 1, 'Node refuses an authority it does not know');
    assert.match(without.out, /unable to (verify the first certificate|get local issuer certificate)/);
    assert.match(without.out.replace(/\x1b\[[0-9;]*m/g, ''), /error: Node could not verify the certificate/);
    const withCa = await go({ EDGELINE_CA_BUNDLES: path.join(pki, 'ca.pem') });
    assert.strictEqual(withCa.code, 0, 'with the authority in the bundle the download goes through: ' + withCa.out);
    passed++;
  } finally {
    server.close();
  }
}

realTls().then(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`npm-deps: ${passed} passed`);
}).catch((e) => { console.error(e); process.exit(1); });
