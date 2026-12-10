#!/usr/bin/env node
// Builds every Xenon Edge widget: merges the shared design system into each widget,
// injects the shared Appearance properties, generates translation.json, then validates
// and packages with Corsair's icuewidget CLI into dist/*.icuewidget.
//
//   node build.mjs              build + package all widgets
//   node build.mjs system-stats build one widget
//   node build.mjs --no-package only assemble build/ folders
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const shared = path.join(root, '_shared');
const buildDir = path.join(root, 'build');
const distDir = path.join(root, 'dist');
const args = process.argv.slice(2);
const noPackage = args.includes('--no-package');
const only = args.filter((a) => !a.startsWith('--'));
const ICUE_COMMON = 'C:/Program Files/Corsair/Corsair iCUE5 Software/widgets/com/corsair/common/plugins';

const THEMES = [
  ['midnight', 'Midnight'], ['aurora', 'Aurora'], ['neon', 'Neon'], ['ember', 'Ember'],
  ['matrix', 'Terminal'], ['graphite', 'Graphite'], ['oled', 'OLED Black'], ['frost', 'Frost (light)'],
  ['icue', 'iCUE page colors'],
];

const APPEARANCE_PROPS = [
  `<meta name="x-icue-property" content="theme" data-label="tr('Theme')" data-type="combobox" data-default="'midnight'" data-values="[${THEMES.map(([k, v]) => `{'key':'${k}','value':'${v}'}`).join(',')}]" />`,
  `<meta name="x-icue-property" content="cardStyle" data-label="tr('Card Style')" data-type="tab-buttons" data-default="'glass'" data-values="[{'key':'glass','value':'Glass'},{'key':'solid','value':'Solid'},{'key':'outline','value':'Outline'}]" />`,
  `<meta name="x-icue-property" content="ambient" data-label="tr('Ambient Glow')" data-type="switch" data-default="true" />`,
  `<meta name="x-icue-property" content="useCustomAccent" data-label="tr('Custom Accent')" data-type="switch" data-default="false" />`,
  `<meta name="x-icue-property" content="accentColor" data-label="tr('Accent Color')" data-type="color" data-default="'#38bdf8'" />`,
  `<meta name="x-icue-property" content="textColor" data-label="tr('Text Color')" data-type="color" data-default="'#e8eef9'" />`,
  `<meta name="x-icue-property" content="backgroundColor" data-label="tr('Background')" data-type="color" data-default="'#05070d'" />`,
  `<meta name="x-icue-property" content="transparency" data-label="tr('Transparency')" data-type="slider" data-default="0" data-min="0" data-max="100" data-step="1" data-unit-label="'%'" />`,
];
const APPEARANCE_GROUP = `{ "title": "tr('Appearance')", "properties": ["theme", "cardStyle", "ambient", "useCustomAccent", "accentColor", "textColor", "backgroundColor", "transparency"] }`;

const SHARED_HEAD = [
  '<link rel="stylesheet" href="styles/xenon.css" />',
].join('\n    ');
const SHARED_SCRIPTS = '<script src="scripts/xenon-icons.js"></script>\n  <script src="scripts/xenon.js"></script>';

function widgets() {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, 'widget', 'manifest.json')))
    .map((d) => d.name)
    .filter((n) => !only.length || only.includes(n));
}

function assertAscii(text, where) {
  const head = text.slice(0, text.indexOf('</head>'));
  const bad = head.match(/[^\x09\x0a\x0d\x20-\x7e]/);
  if (bad) throw new Error(`${where}: non-ASCII character in <head>: ${JSON.stringify(bad[0])}`);
}

function build(name) {
  const src = path.join(root, name, 'widget');
  const out = path.join(buildDir, name);
  rmSync(out, { recursive: true, force: true });
  cpSync(src, out, { recursive: true });

  mkdirSync(path.join(out, 'styles'), { recursive: true });
  mkdirSync(path.join(out, 'scripts'), { recursive: true });
  cpSync(path.join(shared, 'xenon.css'), path.join(out, 'styles', 'xenon.css'));
  cpSync(path.join(shared, 'xenon.js'), path.join(out, 'scripts', 'xenon.js'));
  cpSync(path.join(shared, 'xenon-icons.js'), path.join(out, 'scripts', 'xenon-icons.js'));

  const manifest = JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  if ((manifest.required_plugins || []).some((p) => /sensorsdataprovider|mediadataprovider/.test(p))) {
    mkdirSync(path.join(out, 'common', 'plugins'), { recursive: true });
    for (const f of ['IcueWidgetApiWrapper.js', 'SimpleSensorApiWrapper.js', 'SimpleMediaApiWrapper.js']) {
      cpSync(path.join(ICUE_COMMON, f), path.join(out, 'common', 'plugins', f));
    }
  }

  let html = readFileSync(path.join(out, 'index.html'), 'utf8');
  html = html
    .replace('<!-- XENON:HEAD -->', SHARED_HEAD)
    .replace('<!-- XENON:APPEARANCE -->', APPEARANCE_PROPS.join('\n    '))
    .replace('"XENON:APPEARANCE_GROUP"', APPEARANCE_GROUP)
    .replace('<!-- XENON:SCRIPTS -->', SHARED_SCRIPTS);
  if (html.includes('XENON:')) throw new Error(`${name}: unreplaced XENON placeholder`);
  assertAscii(html, name);
  writeFileSync(path.join(out, 'index.html'), html);

  // translation.json: English identity map of every tr('...') key
  const keys = new Set([manifest.name]);
  for (const m of html.matchAll(/tr\('((?:[^'\\]|\\.)*)'\)/g)) keys.add(m[1].replace(/\\'/g, "'"));
  const en = {};
  [...keys].sort().forEach((k) => { en[k] = k; });
  writeFileSync(path.join(out, 'translation.json'), JSON.stringify({ en: { translation: en } }, null, 2));

  if (!noPackage) {
    mkdirSync(distDir, { recursive: true });
    const file = path.join(distDir, `${manifest.id}-${manifest.version}.icuewidget`);
    const cli = process.platform === 'win32' ? 'icuewidget.cmd' : 'icuewidget';
    try {
      const outText = execFileSync(cli, ['package', out, '-o', file], { encoding: 'utf8', shell: true });
      console.log(outText.trim());
    } catch (e) {
      console.error((e.stdout || '') + (e.stderr || ''));
      throw new Error(`${name}: icuewidget package failed`);
    }
  }
  console.log(`built ${name} (${manifest.id} v${manifest.version})`);
}

let failed = 0;
for (const w of widgets()) {
  try { build(w); } catch (e) { failed++; console.error('FAILED ' + e.message); }
}
process.exit(failed ? 1 : 0);
