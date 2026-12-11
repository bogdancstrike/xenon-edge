// Plugin host: package reading, manifests, iCUE translation, install, serving
// and the main-process permission checks.
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readZip, writeZip, safeName } = require('../plugin-host/zip');
const M = require('../plugin-host/manifest');
process.env.EDGELINE_NO_WATCH = '1';
const { createRegistry } = require('../plugin-host/registry');

let n = 0;
const ok = (name, fn) => { fn(); n++; };
const FIX = path.join(__dirname, 'fixtures');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeline-plugins-'));

ok('zip round trip', () => {
  const z = writeZip([{ name: 'a.txt', data: 'hello' }, { name: 'd/b.bin', data: Buffer.alloc(5000, 7) }]);
  const out = readZip(z);
  assert.deepStrictEqual(out.map((f) => f.name), ['a.txt', 'd/b.bin']);
  assert.strictEqual(out[0].data.toString(), 'hello');
  assert.strictEqual(out[1].data.length, 5000);
});

ok('unsafe names are refused', () => {
  for (const bad of ['../x', '/etc/passwd', 'a/../../b', 'C:/x', 'a\0b']) assert.strictEqual(safeName(bad), null, bad);
  assert.strictEqual(safeName('a\\b/./c'), 'a/b/c');
  const z = writeZip([{ name: 'ok', data: 'x' }]);
  const evil = Buffer.from(z.toString('latin1').replace(/ok/g, '..'), 'latin1');
  assert.throws(() => readZip(evil), /unsafe path/);
});

ok('manifest validation', () => {
  const good = M.validate({ id: 'com.example.a', name: 'A', version: '1.0.0', permissions: [{ type: 'topic', name: 'sensors' }, { type: 'url', domain: 'api.example.com' }] });
  assert.deepStrictEqual(good.errors, []);
  assert.strictEqual(good.manifest.permissions[1].key, 'url:api.example.com');
  const bad = M.validate({ id: 'Bad Id', name: '', version: 'x', permissions: [{ type: 'topic', name: 'passwords' }, { type: 'warp' }], props: [{ key: '_x' }] });
  assert.ok(bad.errors.length >= 5, bad.errors.join('\n'));
  const na = M.validate({ id: 'com.example.b', name: 'B', version: '1.0.0', permissions: [{ type: 'exec', command: 'some-command' }] });
  assert.strictEqual(na.manifest.permissions[0].available, false);
  assert.ok(na.warnings.some((w) => /not available/.test(w)));
  assert.deepStrictEqual(M.validate({ id: 'com.e.c', name: 'C', version: '1.0.0', slots: { landscape: ['M', 'L'] } }).manifest.size.def, [8, 3]);
});

ok('iCUE notifications widget: provider and permission', () => {
  const d = path.join(FIX, 'icue-notes');
  const conv = M.fromIcue(JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')), fs.readFileSync(path.join(d, 'index.html'), 'utf8'), null);
  assert.strictEqual(conv.supported, true);
  const prov = conv.manifest.icue.providers[0];
  assert.deepStrictEqual([prov.id, prov.ok], ['notificationsprovider', true]);
  assert.ok(conv.manifest.permissions.some((p) => p.type === 'topic' && p.name === 'notifications'));
});

ok('iCUE shim: Notificationsprovider counts and signals', () => {
  const vm = require('vm');
  const subs = {};
  let readyCb = null;
  const win = {
    location: { search: '' },
    __edgelineBoot: { tile: 't1', providers: [{ id: 'notificationsprovider', ok: true }], props: [] },
    edgeline: {
      ready: (cb) => { readyCb = cb; }, props: () => ({}), onProps: () => {}, isPreview: () => false,
      subscribe: (t, cb) => { subs[t] = cb; return () => {}; }, call: async () => true,
      storage: { set: async () => true },
    },
    setTimeout: (f) => f(), clearTimeout: () => {}, console, URLSearchParams,
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'plugin-kit', 'icue-shim.js'), 'utf8'), win);
  const log = [];
  win.pluginNotificationsproviderEvents = { onInitialized: () => {
    const p = win.plugins.Notificationsprovider;
    p.asyncResponse.connect((id, v) => log.push(`${id}:${v}`));
    p.notificationCountChanged.connect(() => { log.push('changed'); p.getNotificationCount(2); });
    p.getNotificationCount(1);
  } };
  assert.strictEqual(win.pluginNotificationsprovider_initialized, false);
  readyCb();
  subs.notifications([{ id: 1 }, { id: 2 }]);
  assert.strictEqual(win.pluginNotificationsprovider_initialized, true);
  subs.notifications([{ id: 1 }, { id: 2 }]);
  subs.notifications([{ id: 1 }, { id: 2 }, { id: 3 }]);
  assert.deepStrictEqual(log, ['1:2', 'changed', '2:3']);
});

ok('iCUE widget becomes a plugin', () => {
  const d = path.join(FIX, 'icue-mini');
  const html = fs.readFileSync(path.join(d, 'index.html'), 'utf8');
  const conv = M.fromIcue(JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')), html,
    JSON.parse(fs.readFileSync(path.join(d, 'translation.json'), 'utf8')));
  assert.strictEqual(conv.supported, true);
  const m = conv.manifest;
  assert.strictEqual(m.name, 'Mini Stats');
  const byKey = Object.fromEntries(m.props.map((p) => [p.key, p]));
  assert.deepStrictEqual(byKey.unit.options, [['c', 'Celsius'], ['f', 'Fahrenheit']]);
  assert.strictEqual(byKey.unit.label, 'Temperature unit');
  assert.strictEqual(byKey.unit.group, 'Mini Stats');
  assert.strictEqual(byKey.limit.type, 'range');
  assert.strictEqual(byKey.limit.max, 100);
  assert.strictEqual(byKey.accent.default, '#00AAFF');
  assert.strictEqual(byKey.glow.default, true);
  assert.strictEqual(byKey.sensor.type, 'sensor');
  assert.match(byKey.sensor.expr, /getDefaultSensorIdBlock/);
  const prov = Object.fromEntries(m.icue.providers.map((p) => [p.id, p.ok]));
  assert.deepStrictEqual(prov, { sensorsdataprovider: true, fpsprovider: false });
  assert.ok(m.permissions.some((p) => p.type === 'url' && p.port === 47851));
});

const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(`enc:${s}`),
  decryptString: (b) => b.toString().slice(4),
};
process.env.EDGELINE_PLUGINS_DIR = path.join(tmp, 'plugins');
const changes = [];
const reg = createRegistry({
  userData: path.join(tmp, 'user'), kitDir: path.join(__dirname, '..', 'plugin-kit'),
  bundledDir: path.join(__dirname, '..', 'bundled-plugins'), safeStorage,
  onChange: () => changes.push(1), confirmOpen: async () => false, openExternal: async () => {},
  providers: { discord: { reads: ['discord.state'], act: async (a) => `ran ${a}` } },
});

ok('bundled example is listed with its grants', () => {
  const ex = reg.list().find((p) => p.id === 'dev.edgeline.example-pulse');
  assert.ok(ex, 'example plugin listed');
  assert.ok(ex.bundled && ex.enabled);
  assert.ok(ex.grants['topic:sensors']);
});

ok('install an iCUE widget from a zip, with chosen grants', () => {
  const d = path.join(FIX, 'icue-mini');
  const files = [];
  const walk = (dir, rel) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r); else files.push({ name: r, data: fs.readFileSync(path.join(dir, e.name)) });
  });
  walk(d, '');
  const pkg = path.join(tmp, 'mini.icuewidget');
  fs.writeFileSync(pkg, writeZip(files));
  const info = reg.inspect(pkg);
  assert.deepStrictEqual(info.errors, []);
  assert.ok(info.token);
  assert.strictEqual(info.manifest.kind, 'icue');
  const keys = info.manifest.permissions.map((p) => p.key);
  assert.ok(keys.includes('url:localhost:47851') && keys.includes('topic:sensors'));
  const v = reg.install(info.token, ['topic:sensors', 'not:declared']);
  assert.deepStrictEqual(Object.keys(v.grants), ['topic:sensors']);
  assert.ok(changes.length >= 1);
  assert.throws(() => reg.install(info.token, []), /expired/);
});

ok('serving: CSP, injection, translation, traversal', () => {
  const r = reg.serve('edgeline-plugin://com.example.icuemini/index.html?tile=t9&p=%7B%7D');
  assert.strictEqual(r.status, 200);
  const csp = r.headers['Content-Security-Policy'];
  assert.match(csp, /connect-src 'none'/, 'url permission not granted, so no network');
  assert.match(csp, /frame-src 'none'/);
  const html = r.body.toString();
  assert.match(html, /__edgelineBoot=.*"tile":"t9"/);
  assert.ok(html.indexOf('kit/bridge.js') < html.indexOf('kit/icue-shim.js'));
  assert.match(html, /<title>Mini Stats<\/title>/);
  assert.match(html, /<h1 id="t">Mini Stats<\/h1>/);
  assert.strictEqual(reg.serve('edgeline-plugin://com.example.icuemini/../../etc/passwd').status, 404);
  assert.strictEqual(reg.serve('edgeline-plugin://com.example.icuemini/%2e%2e/%2e%2e/etc/passwd').status, 404);
  assert.strictEqual(reg.serve('edgeline-plugin://nope/index.html').status, 404);
  assert.strictEqual(reg.serve('edgeline-plugin://kit/bridge.js').status, 200);
  assert.strictEqual(reg.serve('edgeline-plugin://com.example.icuemini/.edgeline-manifest.json').status, 404);
  // a symlink inside a plugin that points out of it
  const dir = path.join(process.env.EDGELINE_PLUGINS_DIR, 'com.example.icuemini');
  fs.symlinkSync('/etc/hostname', path.join(dir, 'leak.txt'));
  assert.strictEqual(reg.serve('edgeline-plugin://com.example.icuemini/leak.txt').status, 403);
  assert.ok(reg.logs('com.example.icuemini').some((l) => l.level === 'violation'));
  reg.setGrant('com.example.icuemini', 'url:localhost:47851', true);
  assert.match(reg.serve('edgeline-plugin://com.example.icuemini/index.html').headers['Content-Security-Policy'], /connect-src http:\/\/localhost:47851/);
});

(async () => {
  const id = 'com.example.icuemini';
  assert.strictEqual(await reg.rpc(id, 't1', 'storage', { op: 'set', key: 'a', value: { x: 1 } }), true);
  assert.deepStrictEqual(await reg.rpc(id, 't1', 'storage', { op: 'get', key: 'a' }), { x: 1 });
  assert.strictEqual(await reg.rpc(id, 't2', 'storage', { op: 'get', key: 'a' }), undefined, 'per tile');
  await assert.rejects(reg.rpc(id, 't1', 'storage', { op: 'set', key: 'big', value: 'x'.repeat(1100000) }), /storage is full/);
  // the boot data carries the tile's storage
  assert.match(reg.serve(`edgeline-plugin://${id}/index.html?tile=t1`).body.toString(), /"storage":\{"a":\{"x":1\}\}/);
  // provider actions need the provider's grants
  await assert.rejects(reg.rpc(id, 't1', 'provider', { action: 'discord.mute' }), /not allowed/);
  await assert.rejects(reg.rpc(id, 't1', 'provider', { action: 'discord.state' }), /not allowed/);
  await assert.rejects(reg.rpc(id, 't1', 'provider', { action: 'constructor.x' }), /unknown action/);
  assert.strictEqual(await reg.rpc('dev.edgeline.discord', 't1', 'provider', { action: 'discord.mute' }), 'ran discord.mute', 'bundled Discord plugin has its grants');
  await assert.rejects(reg.rpc(id, 't1', 'fetch', { url: 'https://example.com/' }), /not allowed/);
  await assert.rejects(reg.rpc(id, 't1', 'fetch', { url: 'file:///etc/passwd' }), /not allowed/);
  await assert.rejects(reg.rpc(id, 't1', 'secret', { op: 'set', name: 'token', value: 's3cret' }), /not allowed/);
  await assert.rejects(reg.rpc(id, 't1', 'secret', { op: 'get', name: 'token' }), /not allowed/);
  assert.strictEqual(await reg.rpc(id, 't1', 'open', { url: 'https://example.com' }), false, 'user said no');
  await assert.rejects(reg.rpc(id, 't1', 'open', { url: 'file:///etc' }), /only web/);
  // revoke takes effect on the next request
  reg.setGrant(id, 'url:localhost:47851', false);
  await assert.rejects(reg.rpc(id, 't1', 'fetch', { url: 'http://localhost:47851/x' }), /not allowed/);
  // turned off: nothing is served or answered
  reg.setEnabled(id, false);
  assert.strictEqual(reg.serve(`edgeline-plugin://${id}/index.html`).status, 403);
  await assert.rejects(reg.rpc(id, 't1', 'storage', { op: 'get' }), /turned off/);
  reg.setEnabled(id, true);
  // pack a folder and import the .edgeplugin
  const out = path.join(tmp, 'pulse.edgeplugin');
  reg.pack(path.join(__dirname, '..', 'bundled-plugins', 'dev.edgeline.example-pulse'), out);
  const info = reg.inspect(out);
  assert.deepStrictEqual(info.errors, []);
  assert.ok(info.existing && info.existing.bundled);
  reg.install(info.token, ['topic:sensors']);
  assert.strictEqual(reg.list().find((p) => p.id === 'dev.edgeline.example-pulse').bundled, false, 'user copy overrides the example');
  reg.uninstall('dev.edgeline.example-pulse');
  assert.strictEqual(reg.list().find((p) => p.id === 'dev.edgeline.example-pulse').bundled, true, 'example comes back');
  assert.throws(() => reg.uninstall('dev.edgeline.example-pulse'), /cannot be removed|can be turned off/);
  reg.uninstall(id);
  assert.ok(!reg.list().some((p) => p.id === id));
  n += 3;

  // A bundled plugin that gains a permission in an update gets it; one the
  // user turned off stays off.
  {
    const bdir = path.join(tmp, 'bundled2');
    const pdir = path.join(bdir, 'dev.edgeline.example-pulse');
    fs.cpSync(path.join(__dirname, '..', 'bundled-plugins', 'dev.edgeline.example-pulse'), pdir, { recursive: true });
    const make = () => createRegistry({ userData: path.join(tmp, 'user2'), kitDir: path.join(__dirname, '..', 'plugin-kit'), bundledDir: bdir, safeStorage,
      providers: { spotify: { reads: ['spotify.state'], act: async () => 1 } } });
    const r1 = make();
    const first = r1.list().find((p) => p.id === 'dev.edgeline.example-pulse');
    assert.ok(first.grants['topic:sensors']);
    r1.setGrant('dev.edgeline.example-pulse', 'topic:sensors', false);
    const mf = path.join(pdir, 'manifest.json');
    const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    m.permissions.push({ type: 'topic', name: 'spotify' });
    fs.writeFileSync(mf, JSON.stringify(m));
    const after = make().list().find((p) => p.id === 'dev.edgeline.example-pulse');
    assert.strictEqual(!!after.grants['topic:spotify'], true, 'new permission of an updated bundled plugin is granted');
    assert.strictEqual(!!after.grants['topic:sensors'], false, 'one the user turned off stays off');
    n++;
  }
  // The desktop integrations: topic:system.<domain> reads, action:system.<domain>.control changes.
  {
    const bdir = path.join(tmp, 'bundled3');
    const pdir = path.join(bdir, 'dev.test.system');
    fs.mkdirSync(pdir, { recursive: true });
    fs.writeFileSync(path.join(pdir, 'index.html'), '<!doctype html><p>x</p>');
    fs.writeFileSync(path.join(pdir, 'manifest.json'), JSON.stringify({
      id: 'dev.test.system', name: 'System test', version: '1.0.0', entry: 'index.html',
      permissions: [{ type: 'topic', name: 'system.network' }, { type: 'action', name: 'system.network.control' }, { type: 'topic', name: 'system.power' }, { type: 'action', name: 'system.session.control' }],
    }));
    const calls = [];
    const r = createRegistry({ userData: path.join(tmp, 'user3'), kitDir: path.join(__dirname, '..', 'plugin-kit'), bundledDir: bdir, safeStorage,
      agent: async (method, params) => { calls.push([method, params]); return { method }; }, confirmAction: async (_n, action) => action === 'suspend' });
    const id = 'dev.test.system';
    assert.ok(r.list().find((p) => p.id === id).grants['action:system.network.control'], 'bundled: granted');
    assert.deepStrictEqual(await r.rpc(id, 't', 'system', { domain: 'network' }), { method: 'network.getStatus' });
    await r.rpc(id, 't', 'system', { domain: 'network', action: 'setWifiEnabled', params: { enabled: false } });
    assert.deepStrictEqual(calls[1], ['network.setWifiEnabled', { enabled: false }]);
    await r.rpc(id, 't', 'system', { domain: 'power' });
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'power', action: 'setProfile' }), /not allowed/, 'power read only');
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'session', action: 'powerOff' }), /cancelled/, 'power off asks first; declined');
    await r.rpc(id, 't', 'system', { domain: 'session', action: 'suspend' });
    await r.rpc(id, 't', 'system', { domain: 'session', action: 'lock' });
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'desktop', action: 'setDnd' }), /not allowed/, 'desktop not declared');
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'shell', action: 'run' }), /unknown system request/);
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'network', action: 'a.b' }), /unknown system request/);
    r.setGrant(id, 'action:system.network.control', false);
    await assert.rejects(r.rpc(id, 't', 'system', { domain: 'network', action: 'disconnect' }), /not allowed/, 'revoked');
    assert.strictEqual(calls.length, 5, 'refused or cancelled requests never reach the agent');
    assert.ok(M.validate({ id: 'com.e.s', name: 'S', version: '1.0.0', permissions: [{ type: 'topic', name: 'system.bluetooth' }] }).errors.length === 0);
    assert.ok(M.validate({ id: 'com.e.s', name: 'S', version: '1.0.0', permissions: [{ type: 'topic', name: 'system.kernel' }] }).errors.length === 1);
    const { scanUsage } = require('../plugin-host/registry');
    const man = M.validate({ id: 'com.e.s', name: 'S', version: '1.0.0', permissions: [{ type: 'topic', name: 'system.network' }] }).manifest;
    const src = [{ name: 'main.js', data: Buffer.from('edgeline.system.network.watch(f);\nedgeline.system.network.setWifiEnabled({});\nedgeline.system.audio.status();') }];
    const found = scanUsage(src, man).map((x) => x.line).sort();
    assert.deepStrictEqual(found, [2, 3], 'validate flags the undeclared control and read');
    n++;
  }
  // One plugin, several widgets: ids checked, settings filtered to known keys.
  {
    const base = { id: 'dev.example.multi', name: 'Multi', version: '1.0.0', api: '1', entry: 'index.html',
      props: [{ key: 'theme', type: 'select', options: [['a', 'A'], ['b', 'B']] }, { key: 'big', type: 'bool' }] };
    const ok = M.validate({ ...base, widgets: [
      { id: 'mini', name: 'Multi · Mini', size: { min: [2, 1], def: [3, 1], max: [6, 2] }, props: ['theme', 'nope'], defaults: { big: true, nope: 1 } },
      { id: 'wide', name: 'Multi · Wide' },
    ] });
    assert.deepStrictEqual(ok.errors, []);
    assert.deepStrictEqual(ok.manifest.widgets.map((w) => w.id), ['mini', 'wide']);
    assert.deepStrictEqual(ok.manifest.widgets[0].props, ['theme']);
    assert.deepStrictEqual(ok.manifest.widgets[0].defaults, { big: true });
    assert.deepStrictEqual(ok.manifest.widgets[0].size.def, [3, 1]);
    assert.deepStrictEqual(ok.manifest.widgets[1].size, ok.manifest.size, 'a widget without a size takes the plugin\'s');
    assert.ok(M.validate({ ...base, widgets: [{ id: 'Bad Id' }] }).errors.length);
    assert.ok(M.validate({ ...base, widgets: [{ id: 'x' }, { id: 'x' }] }).errors.length);
    assert.ok(M.validate({ ...base, widgets: 'x' }).errors.length);
    assert.deepStrictEqual(M.validate(base).manifest.widgets, []);
    n++;
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`plugin-host: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
