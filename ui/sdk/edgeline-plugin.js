#!/usr/bin/env node
// edgeline-plugin: create, check, pack, install and live-develop plugins.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Installed as /usr/bin/edgeline-plugin, which runs this file with the
// Electron binary in Node mode, so nothing else needs installing.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSource, analyse, scanUsage } = require('../plugin-host/registry');
const { writeZip, safeName } = require('../plugin-host/zip');

const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
const PLUGINS = process.env.EDGELINE_PLUGINS_DIR || path.join(dataHome, 'edgeline', 'plugins');

const USAGE = `edgeline-plugin: make plugins for the EdgeLine panel

  edgeline-plugin new <folder> [--name "My Plugin"] [--id com.me.plugin]
      Start a plugin from the template (manifest.json, index.html, main.js, style.css).
  edgeline-plugin dev <folder>     Link the folder into EdgeLine; every save reloads its tiles.
  edgeline-plugin dev --off <id>   Remove that link.
  edgeline-plugin validate <folder|package>
      Check the manifest, the files it names, and bridge calls the permissions do not cover.
  edgeline-plugin pack <folder> [out.edgeplugin]
  edgeline-plugin install <folder|package>
      Copy into ~/.local/share/edgeline/plugins. Grant its permissions in EdgeLine > Plugins.
  edgeline-plugin list

Docs: EdgeLine > Documentation > Plugins.`;

function die(msg) { console.error(`edgeline-plugin: ${msg}`); process.exit(1); }

function check(src) {
  const res = analyse(readSource(src), path.basename(src));
  const usage = res.manifest ? scanUsage(res.files, res.manifest) : [];
  return { ...res, usage };
}

function report(src) {
  const r = check(src);
  if (r.manifest) console.log(`${r.manifest.name} ${r.manifest.version} (${r.manifest.id}, ${r.manifest.kind === 'icue' ? 'iCUE widget' : 'EdgeLine plugin'})`);
  for (const e of r.errors) console.log(`  error: ${e}`);
  for (const w of r.warnings) console.log(`  warning: ${w}`);
  for (const u of r.usage) console.log(`  missing permission: ${u.file}:${u.line}: ${u.message}`);
  if (r.manifest) {
    console.log(`  ${r.files.length} files, ${r.manifest.props.length} settings, sizes ${r.manifest.size.min.join('x')} to ${r.manifest.size.max.join('x')}`);
    for (const p of r.manifest.permissions) console.log(`  asks to: ${p.label}${p.available ? '' : ' (not available yet)'}`);
  }
  return r;
}

const TEMPLATE = {
  'manifest.json': (id, name) => `${JSON.stringify({
    id, name, version: '0.1.0', api: '1', author: os.userInfo().username, license: 'MIT',
    description: 'A new EdgeLine plugin.', category: 'tools', entry: 'index.html', icon: 'icon.svg',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'label', label: 'Label', type: 'text', default: 'CPU' },
      { key: 'warnAt', label: 'Warn above', type: 'range', min: 50, max: 100, step: 5, unit: '%', default: 85 },
    ],
    permissions: [{ type: 'topic', name: 'sensors' }],
  }, null, 2)}\n`,
  'index.html': () => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="edgeline-plugin://kit/edgeline.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="el-kicker" id="label">CPU</div>
  <div class="el-value" id="value">--</div>
  <script src="main.js"></script>
</body>
</html>
`,
  'style.css': () => `body { display: flex; flex-direction: column; justify-content: center; padding: 20px 24px; gap: 6px; }
.hot { color: #ff4d4f; }
`,
  'main.js': () => `// window.edgeline is the whole API: props, live data, storage, and more.
'use strict';

let props = {};
const value = document.getElementById('value');

edgeline.onProps((p) => {
  props = p;
  document.getElementById('label').textContent = p.label;
});

edgeline.subscribe('sensors', (s) => {
  const pct = Math.round(s.cpuLoadPct);
  value.textContent = \`\${pct}%\`;
  value.classList.toggle('hot', pct >= props.warnAt);
});
`,
  'icon.svg': () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="6" y="6" width="36" height="36" rx="10" fill="#ff5b1e"/><path d="M15 30l6-8 5 5 7-11" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>\n',
};

function cmdNew(args) {
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) die('usage: edgeline-plugin new <folder>');
  const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : ''; };
  const base = path.basename(path.resolve(dir)).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'plugin';
  const id = opt('id') || `local.${os.userInfo().username.toLowerCase().replace(/[^a-z0-9]/g, '') || 'me'}.${base}`;
  const name = opt('name') || base.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) die(`${dir} is not empty`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, make] of Object.entries(TEMPLATE)) fs.writeFileSync(path.join(dir, f), make(id, name));
  console.log(`Created ${name} (${id}) in ${dir}.\nNext: edgeline-plugin dev ${dir}   then add it to a page from the Dashboard's widget list.`);
}

function cmdDev(args) {
  if (args[0] === '--off') {
    const id = args[1];
    const link = path.join(PLUGINS, id || '');
    if (!id || !fs.lstatSync(link, { throwIfNoEntry: false }) || !fs.lstatSync(link).isSymbolicLink()) die(`no dev link for ${id}`);
    fs.unlinkSync(link);
    console.log(`Removed the dev link for ${id}.`);
    return;
  }
  const dir = path.resolve(args[0] || '.');
  const r = report(dir);
  if (!r.manifest || r.errors.length) die('fix the errors first');
  fs.mkdirSync(PLUGINS, { recursive: true });
  const link = path.join(PLUGINS, r.manifest.id);
  const st = fs.lstatSync(link, { throwIfNoEntry: false });
  if (st && !st.isSymbolicLink()) die(`${r.manifest.id} is installed as a copy; remove it in EdgeLine > Plugins first`);
  if (st) fs.unlinkSync(link);
  fs.symlinkSync(dir, link);
  console.log(`\nLinked. EdgeLine reloads its tiles whenever a file in ${dir} changes.
Allow its permissions once in EdgeLine > Plugins, then add it to a page.
Stop with: edgeline-plugin dev --off ${r.manifest.id}`);
}

function cmdPack(args) {
  const dir = path.resolve(args[0] || '.');
  const r = report(dir);
  if (!r.manifest || r.errors.length) die('not packed: fix the errors first');
  const out = args[1] || `${r.manifest.id}-${r.manifest.version}.edgeplugin`;
  const buf = writeZip(r.files.map((f) => ({ name: f.name, data: f.data })));
  fs.writeFileSync(out, buf);
  console.log(`Wrote ${out} (${(buf.length / 1024).toFixed(1)} KB)`);
}

function cmdInstall(args) {
  const src = path.resolve(args[0] || '.');
  const r = report(src);
  if (!r.manifest || r.errors.length) die('not installed: fix the errors first');
  const final = path.join(PLUGINS, r.manifest.id);
  const tmp = path.join(PLUGINS, `.${r.manifest.id}.cli.tmp`);
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const f of r.files) {
    const n = safeName(f.name);
    if (!n) continue;
    fs.mkdirSync(path.dirname(path.join(tmp, n)), { recursive: true });
    fs.writeFileSync(path.join(tmp, n), f.data);
  }
  fs.rmSync(final, { recursive: true, force: true });
  fs.renameSync(tmp, final);
  console.log(`Installed into ${final}.\nOpen EdgeLine > Plugins to allow its permissions (none are granted from the command line).`);
}

function cmdList() {
  let any = false;
  for (const d of fs.existsSync(PLUGINS) ? fs.readdirSync(PLUGINS) : []) {
    if (d.startsWith('.')) continue;
    try {
      const r = analyse(readSource(path.join(PLUGINS, d)), d);
      if (!r.manifest) continue;
      any = true;
      const link = fs.lstatSync(path.join(PLUGINS, d)).isSymbolicLink();
      console.log(`${r.manifest.id}  ${r.manifest.version}  ${r.manifest.name}${link ? '  (dev link)' : ''}`);
    } catch { /* skip */ }
  }
  if (!any) console.log('No plugins installed in', PLUGINS);
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  switch (cmd) {
    case 'new': cmdNew(rest); break;
    case 'dev': cmdDev(rest); break;
    case 'validate': { const r = report(path.resolve(rest[0] || '.')); process.exit(r.errors.length || r.usage.length ? 1 : 0); break; }
    case 'pack': cmdPack(rest); break;
    case 'install': cmdInstall(rest); break;
    case 'list': cmdList(); break;
    default: console.log(USAGE); process.exit(cmd && cmd !== 'help' && cmd !== '--help' ? 1 : 0);
  }
} catch (e) { die(e.message); }
