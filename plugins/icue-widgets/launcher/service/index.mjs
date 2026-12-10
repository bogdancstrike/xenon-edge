// Smart Launcher & Macro Deck - companion service.
// Executes ONLY actions defined in launcher/deck.json, addressed by button id.
import { readFileSync, writeFileSync, existsSync, statSync, lstatSync, watch, mkdirSync } from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const TYPES = new Set(['app', 'url', 'folder', 'powershell', 'bash', 'python', 'cmd', 'keys', 'text', 'workspace', 'multi']);
const SCRIPT_TYPES = new Set(['powershell', 'bash', 'python', 'cmd']);
const GIT_BASH = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function expand(p) {
  if (p == null) return p;
  return String(p)
    .replace(/%([^%]+)%/g, (m, k) => (process.env[k] !== undefined ? process.env[k] : m))
    .replace(/^~(?=[\\/]|$)/, os.homedir());
}

function pathExists(p) {
  if (!p) return false;
  try { statSync(p); return true; } catch {}
  try { lstatSync(p); return true; } catch {} // app execution aliases (WindowsApps\wt.exe)
  return false;
}

function tail(text, max) {
  const s = String(text || '').replace(/\r/g, '').trimEnd();
  return s.length > max ? '...' + s.slice(-max) : s;
}

function lastLine(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

// ------------------------------------------------------------------ validation
function validateAction(a, where, errors, depth = 0) {
  if (!a || typeof a !== 'object') { errors.push(`${where}: action must be an object`); return; }
  if (a.ref) {
    if (depth === 0) errors.push(`${where}: "ref" is only allowed inside workspace/multi steps`);
    return;
  }
  if (!TYPES.has(a.type)) { errors.push(`${where}: unknown action type "${a.type}"`); return; }
  const need = (k) => { if (typeof a[k] !== 'string' || !a[k].trim()) errors.push(`${where}: "${a.type}" action needs "${k}"`); };
  switch (a.type) {
    case 'app': case 'folder': need('path'); break;
    case 'url': need('url'); if (a.url && !/^[a-z][a-z0-9+.-]*:/i.test(a.url)) errors.push(`${where}: url must include a scheme (https://, ms-settings:, steam://...)`); break;
    case 'keys': need('keys'); break;
    case 'text': if (typeof a.text !== 'string') errors.push(`${where}: "text" action needs "text"`); break;
    case 'workspace': case 'multi':
      if (depth > 2) { errors.push(`${where}: workspaces nested too deeply`); break; }
      if (!Array.isArray(a.steps) || !a.steps.length) { errors.push(`${where}: "${a.type}" needs a non-empty "steps" array`); break; }
      a.steps.forEach((s, i) => validateAction(s, `${where}.steps[${i}]`, errors, depth + 1));
      break;
    default: // scripts
      if (!a.script && !a.file) errors.push(`${where}: "${a.type}" action needs "script" or "file"`);
  }
  if (a.args !== undefined && !Array.isArray(a.args)) errors.push(`${where}: "args" must be an array of strings`);
}

function validateDeck(deck) {
  const errors = [];
  if (!deck || !Array.isArray(deck.pages)) return ['deck.json must contain a "pages" array'];
  const ids = new Set();
  deck.pages.forEach((page, pi) => {
    const pw = `pages[${pi}]`;
    if (!page.name) errors.push(`${pw}: page needs a "name"`);
    if (!Array.isArray(page.buttons)) { errors.push(`${pw}: page needs a "buttons" array`); return; }
    page.buttons.forEach((b, bi) => {
      const bw = `${page.name || pw} / ${b && b.label ? b.label : `buttons[${bi}]`}`;
      if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(b.id)) { errors.push(`${bw}: button needs an "id" (letters, digits, - _ .)`); return; }
      if (ids.has(b.id)) errors.push(`${bw}: duplicate button id "${b.id}"`);
      ids.add(b.id);
      validateAction(b.action, bw, errors);
    });
  });
  // refs must point at existing buttons
  const checkRefs = (a, where) => {
    if (!a || !Array.isArray(a.steps)) return;
    a.steps.forEach((s, i) => {
      if (s && s.ref && !ids.has(s.ref)) errors.push(`${where}: step ${i + 1} refers to unknown button "${s.ref}"`);
      checkRefs(s, where);
    });
  };
  deck.pages.forEach((p) => (p.buttons || []).forEach((b) => checkRefs(b && b.action, `${p.name} / ${b && b.label}`)));
  return errors;
}

// Build the user's first deck.json from the default, dropping apps that are not installed.
function personalizeDefault(deck) {
  const available = (a) => (a.type === 'app' || a.type === 'folder') ? pathExists(expand(a.path)) : true;
  const removed = new Set();
  for (const page of deck.pages) {
    page.buttons = page.buttons.filter((b) => {
      const ok = b.action.type === 'workspace' || b.action.type === 'multi' ? true : available(b.action);
      if (!ok) removed.add(b.id);
      return ok;
    });
  }
  for (const page of deck.pages) {
    page.buttons = page.buttons.filter((b) => {
      if (!Array.isArray(b.action.steps)) return true;
      b.action.steps = b.action.steps.filter((s) => (s.ref ? !removed.has(s.ref) : available(s)));
      return b.action.steps.length > 0;
    });
  }
  deck.pages = deck.pages.filter((p) => p.buttons.length);
  return deck;
}

// ------------------------------------------------------------------ service
export default async function register(ctx) {
  ctx.defaults({
    scriptTimeoutMs: 120000, // hidden scripts are killed after this
    waitMs: 12000,           // POST /run waits this long before answering "running"
    python: 'python',
    bashPath: '',
    maxRuns: 40,
  });
  const conf = () => ctx.config;

  const deckPath = path.join(ctx.pluginDir, 'deck.json');
  const defaultPath = path.join(ctx.pluginDir, 'deck.default.json');
  mkdirSync(ctx.dataDir, { recursive: true });

  if (!existsSync(deckPath)) {
    try {
      const deck = personalizeDefault(JSON.parse(readFileSync(defaultPath, 'utf8')));
      writeFileSync(deckPath, JSON.stringify(deck, null, 2));
      ctx.log.info('created deck.json from deck.default.json');
    } catch (e) {
      ctx.log.error('could not create deck.json: ' + e.message);
    }
  }

  let deck = { pages: [] };
  let buttons = new Map();
  let errors = [];
  let deckHash = '';
  let loadedAt = 0;

  function loadDeck() {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(deckPath, 'utf8'));
    } catch (e) {
      errors = [`deck.json: ${e.message}`];
      ctx.log.warn(errors[0]);
      return;
    }
    const errs = validateDeck(parsed);
    errors = errs;
    if (errs.length && !Array.isArray(parsed.pages)) return;
    // Keep valid buttons usable even if some entries are broken.
    deck = parsed;
    buttons = new Map();
    // Only buttons that validate on their own are runnable; first one wins on duplicate ids.
    for (const page of deck.pages) {
      page.buttons = (page.buttons || []).filter((b) => {
        if (!b || typeof b.id !== 'string' || buttons.has(b.id)) return false;
        const own = [];
        validateAction(b.action, b.id, own);
        if (own.length) return false;
        buttons.set(b.id, b);
        return true;
      });
    }
    deckHash = createHash('sha1').update(JSON.stringify(deck)).digest('hex').slice(0, 12);
    loadedAt = Date.now();
    if (errs.length) ctx.log.warn(`deck.json has ${errs.length} problem(s): ${errs[0]}`);
    else ctx.log.info(`deck loaded: ${deck.pages.length} pages, ${buttons.size} buttons`);
    preloadIcons();
  }

  // hot reload (watch the folder: editors often save via rename)
  let reloadTimer = null;
  let watcher = null;
  try {
    watcher = watch(ctx.pluginDir, (ev, file) => {
      if (file && file.toLowerCase() !== 'deck.json') return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(loadDeck, 250);
    });
  } catch (e) { ctx.log.warn('fs.watch unavailable: ' + e.message); }

  // ---------------------------------------------------------------- icons
  const iconCache = new Map(); // path -> dataURL | null
  function iconPathFor(b) {
    if (b.iconFrom) return expand(b.iconFrom);
    if (!b.icon && b.action && b.action.type === 'app') return expand(b.action.path);
    return null;
  }
  async function loadIcon(p) {
    if (!p || iconCache.has(p)) return iconCache.get(p) || null;
    if (!ctx.helper.ready) return null; // try again later
    try {
      const data = await ctx.helper.call('icon.file', { path: p, size: 96 }, 5000);
      iconCache.set(p, data || null);
      return data || null;
    } catch {
      iconCache.set(p, null);
      return null;
    }
  }
  let iconTimer = null;
  function preloadIcons() {
    clearTimeout(iconTimer);
    const pending = [...buttons.values()].map(iconPathFor).filter((p) => p && !iconCache.has(p));
    if (!pending.length) return;
    if (!ctx.helper.ready) { iconTimer = setTimeout(preloadIcons, 1500); return; }
    Promise.all(pending.map(loadIcon)).catch(() => {});
  }

  // ---------------------------------------------------------------- execution
  function resolveFile(file) {
    const p = expand(file);
    return path.isAbsolute(p) ? p : path.join(ctx.pluginDir, p);
  }

  function tempScript(ext, content, bom) {
    const file = path.join(ctx.dataDir, `run-${randomBytes(4).toString('hex')}${ext}`);
    writeFileSync(file, (bom ? '\ufeff' : '') + content);
    return file;
  }

  function findBash() {
    if (conf().bashPath && pathExists(conf().bashPath)) return { kind: 'bash', exe: conf().bashPath };
    for (const p of GIT_BASH) if (pathExists(p)) return { kind: 'bash', exe: p };
    const wsl = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'wsl.exe');
    if (pathExists(wsl)) return { kind: 'wsl', exe: wsl };
    return null;
  }

  const toWsl = (p) => p.replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`).replace(/\\/g, '/');

  // -> { exe, args, cleanup? }
  function scriptCommand(a) {
    const args = (a.args || []).map(String);
    let file = a.file ? resolveFile(a.file) : null;
    if (file && !existsSync(file)) throw new Error(`script not found: ${file}`);
    switch (a.type) {
      case 'powershell': {
        if (!file) file = tempScript('.ps1', a.script, true);
        const exe = a.pwsh ? 'pwsh.exe' : 'powershell.exe';
        return { exe, args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...(a.terminal ? ['-NoExit'] : []), '-File', file, ...args], temp: !a.file && file };
      }
      case 'python': {
        if (!file) file = tempScript('.py', a.script, false);
        return { exe: conf().python || 'python', args: ['-X', 'utf8', file, ...args], temp: !a.file && file };
      }
      case 'cmd': {
        if (!file) file = tempScript('.cmd', a.script.replace(/\r?\n/g, '\r\n'), false);
        return { exe: 'cmd.exe', args: ['/d', '/c', file, ...args], temp: !a.file && file };
      }
      case 'bash': {
        const bash = findBash();
        if (!bash) throw new Error('no bash found (install Git for Windows or WSL)');
        if (!file) file = tempScript('.sh', a.script.replace(/\r\n/g, '\n'), false);
        if (bash.kind === 'wsl') return { exe: bash.exe, args: ['-e', 'bash', toWsl(file), ...args], temp: !a.file && file };
        return { exe: bash.exe, args: [file.replace(/\\/g, '/'), ...args], temp: !a.file && file };
      }
      default: throw new Error('not a script action');
    }
  }

  function killTree(pid) {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
  }

  function removeLater(file) {
    if (!file) return;
    setTimeout(() => { import('node:fs').then((fs) => fs.unlink(file, () => {})); }, 60000);
  }

  function runHidden(cmd, a, env) {
    return new Promise((resolve) => {
      const started = Date.now();
      let out = '';
      let child;
      try {
        child = spawn(cmd.exe, cmd.args, {
          cwd: a.cwd ? expand(a.cwd) : ctx.pluginDir, windowsHide: true, env: { ...process.env, ...env, PYTHONIOENCODING: 'utf-8' },
        });
      } catch (e) {
        return resolve({ ok: false, exitCode: null, output: e.message });
      }
      const max = 64 * 1024;
      const onData = (d) => { out += d.toString('utf8'); if (out.length > max) out = out.slice(-max); };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      const timeoutMs = Number(a.timeoutMs) || conf().scriptTimeoutMs;
      const timer = setTimeout(() => { out += `\n[killed after ${Math.round(timeoutMs / 1000)}s timeout]`; killTree(child.pid); }, timeoutMs);
      child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, exitCode: null, output: `${cmd.exe}: ${e.message}`, durationMs: Date.now() - started }); });
      child.on('close', (code) => {
        clearTimeout(timer);
        removeLater(cmd.temp);
        resolve({ ok: code === 0, exitCode: code, output: out, durationMs: Date.now() - started });
      });
    });
  }

  function spawnDetached(exe, args, opts = {}) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn(exe, args, { cwd: opts.cwd, detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: !!opts.verbatim, env: opts.env });
      } catch (e) {
        return resolve({ ok: false, output: e.message });
      }
      child.once('error', (e) => resolve({ ok: false, output: `${path.basename(exe)}: ${e.message}` }));
      child.once('spawn', () => { child.unref(); resolve({ ok: true, output: opts.message || `Launched ${path.basename(exe)}` }); });
    });
  }

  function runInTerminal(cmd, a, label, env) {
    const cwd = a.cwd ? expand(a.cwd) : ctx.pluginDir;
    removeLater(cmd.temp);
    if (a.type === 'powershell') return spawnDetached(cmd.exe, cmd.args, { cwd, env: { ...process.env, ...env }, message: `${label} opened in a terminal` });
    // cmd /k keeps the window open after the script ends
    const q = (s) => (/[\s&()^|<>"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const line = `/d /k "title ${label.replace(/["&|<>^]/g, '')} & ${[cmd.exe, ...cmd.args].map(q).join(' ')}"`;
    return spawnDetached('cmd.exe', [line], { cwd, verbatim: true, env: { ...process.env, ...env }, message: `${label} opened in a terminal` });
  }

  function focusRunning(exePath) {
    const name = path.basename(exePath, path.extname(exePath)).replace(/'/g, "''");
    const ps = `$p = Get-Process -Name '${name}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; ` +
      `if ($p) { (New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null; 'focused' } else { 'none' }`;
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 6000 }, (err, out) => resolve(!err && /focused/.test(out)));
    });
  }

  async function runAction(a, b, depth = 0) {
    if (a.ref) {
      const target = buttons.get(a.ref);
      if (!target) return { ok: false, output: `unknown button "${a.ref}"` };
      if (depth > 3) return { ok: false, output: 'workspace nesting too deep' };
      return runAction(target.action, target, depth + 1);
    }
    const label = (b && b.label) || a.type;
    const env = { XENON_BUTTON_ID: (b && b.id) || '', XENON_DECK_DIR: ctx.pluginDir };
    switch (a.type) {
      case 'app': {
        const exe = expand(a.path);
        if (!pathExists(exe)) return { ok: false, output: `not found: ${exe}` };
        if (a.focusIfRunning && await focusRunning(exe)) return { ok: true, output: `${label} focused` };
        const cwd = a.cwd ? expand(a.cwd) : path.dirname(exe);
        if (/\.exe$/i.test(exe)) return spawnDetached(exe, (a.args || []).map((s) => expand(String(s))), { cwd, message: `${label} launched` });
        return spawnDetached('explorer.exe', [exe], { message: `${label} opened` });
      }
      case 'url':
        return spawnDetached('rundll32.exe', ['url.dll,FileProtocolHandler', a.url], { message: `Opened ${a.url.replace(/^https?:\/\//, '').slice(0, 48)}` });
      case 'folder': {
        const dir = expand(a.path);
        if (!pathExists(dir)) return { ok: false, output: `not found: ${dir}` };
        return spawnDetached('explorer.exe', [dir], { message: `Opened ${path.basename(dir) || dir}` });
      }
      case 'keys':
        await ctx.helper.call('keys.send', { keys: a.keys });
        return { ok: true, output: a.keys };
      case 'text':
        await ctx.helper.call('keys.type', { text: a.text });
        return { ok: true, output: `Typed ${a.text.length} characters` };
      case 'workspace': {
        const results = [];
        for (const step of a.steps) {
          if (step.delayMs) await sleep(Math.min(Number(step.delayMs) || 0, 30000));
          try { results.push(await runAction(step, step.ref ? buttons.get(step.ref) : b, depth + 1)); }
          catch (e) { results.push({ ok: false, output: e.message }); }
        }
        const okCount = results.filter((r) => r.ok).length;
        const failed = results.filter((r) => !r.ok).map((r) => lastLine(r.output));
        return { ok: okCount === results.length, output: `${label}: ${okCount}/${results.length} started` + (failed.length ? ` - ${failed[0]}` : '') };
      }
      case 'multi': {
        const results = await Promise.all(a.steps.map(async (step) => {
          if (step.delayMs) await sleep(Math.min(Number(step.delayMs) || 0, 30000));
          try { return await runAction(step, step.ref ? buttons.get(step.ref) : b, depth + 1); }
          catch (e) { return { ok: false, output: e.message }; }
        }));
        const okCount = results.filter((r) => r.ok).length;
        return { ok: okCount === results.length, output: `${label}: ${okCount}/${results.length} done` };
      }
      default: {
        if (!SCRIPT_TYPES.has(a.type)) return { ok: false, output: `unsupported action "${a.type}"` };
        const cmd = scriptCommand(a);
        if (a.terminal) return runInTerminal(cmd, a, label, env);
        return runHidden(cmd, a, env);
      }
    }
  }

  // ---------------------------------------------------------------- run registry
  const runs = []; // newest first
  const running = new Map(); // buttonId -> run

  function publicRun(r, full) {
    return {
      runId: r.runId, id: r.id, label: r.label, type: r.type, startedAt: r.startedAt, durationMs: r.durationMs,
      running: r.running, ok: r.ok, exitCode: r.exitCode, message: r.message,
      output: full ? tail(r.output, 4000) : tail(r.output, 600),
    };
  }

  function startRun(b) {
    const run = {
      runId: randomBytes(6).toString('hex'), id: b.id, label: b.label || b.id, type: b.action.type,
      startedAt: Date.now(), running: true, ok: null, exitCode: null, output: '', message: '',
    };
    runs.unshift(run);
    if (runs.length > conf().maxRuns) runs.length = conf().maxRuns;
    running.set(b.id, run);
    run.promise = (async () => {
      let r;
      try { r = await runAction(b.action, b); }
      catch (e) { r = { ok: false, output: e.message }; }
      run.running = false;
      run.ok = !!r.ok;
      run.exitCode = r.exitCode === undefined ? null : r.exitCode;
      run.output = r.output || '';
      run.durationMs = r.durationMs || (Date.now() - run.startedAt);
      run.message = lastLine(r.output) || (r.ok ? `${run.label} done` : `${run.label} failed`);
      running.delete(b.id);
      ctx.log.info(`run ${b.id} (${b.action.type}) -> ${run.ok ? 'ok' : 'failed'}${run.exitCode != null ? ` exit ${run.exitCode}` : ''} in ${run.durationMs}ms`);
      return run;
    })();
    return run;
  }

  // ---------------------------------------------------------------- endpoints
  function publicButton(b) {
    const a = b.action || {};
    const iconPath = iconPathFor(b);
    const isScript = SCRIPT_TYPES.has(a.type);
    return {
      id: b.id,
      label: b.label || b.id,
      subtitle: b.subtitle || '',
      icon: b.icon || (isScript ? 'code' : a.type === 'url' ? 'globe' : a.type === 'folder' ? 'folder' : a.type === 'keys' ? 'keyboard' : a.type === 'workspace' || a.type === 'multi' ? 'layers' : a.type === 'text' ? 'message' : 'app'),
      iconData: iconPath ? iconCache.get(iconPath) || null : null,
      color: typeof b.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(b.color) ? b.color : null,
      type: a.type,
      terminal: !!a.terminal,
      confirm: b.confirm === true ? true : b.confirm === false ? false : null,
      running: running.has(b.id),
    };
  }

  ctx.get('/deck', async () => {
    preloadIcons();
    const pages = deck.pages.map((p, i) => ({
      id: p.id || `page${i + 1}`,
      name: p.name || `Page ${i + 1}`,
      icon: p.icon || 'app',
      buttons: (p.buttons || []).filter((b) => b && b.id && b.action).map(publicButton),
    }));
    const iconsLoaded = [...iconCache.values()].filter(Boolean).length;
    return { version: `${deckHash}.${iconsLoaded}`, pages, errors, loadedAt };
  });

  ctx.get('/icon/:id', async (req, res, { params }) => {
    const b = buttons.get(params.id);
    if (!b) throw Object.assign(new Error('unknown button'), { status: 404 });
    const data = await loadIcon(iconPathFor(b));
    if (!data) throw Object.assign(new Error('no icon for this button'), { status: 404 });
    return { __raw: true, type: 'image/png', data: Buffer.from(data.split(',')[1], 'base64'), cache: 'max-age=600' };
  });

  ctx.post('/run', async (req, res, { body }) => {
    const id = body && typeof body.id === 'string' ? body.id : '';
    const b = buttons.get(id);
    if (!b) throw Object.assign(new Error(`no button "${id}" in deck.json`), { status: 404 });
    const existing = running.get(id);
    if (existing && !b.allowParallel) return { ...publicRun(existing), alreadyRunning: true };
    const run = startRun(b);
    const wait = Math.max(500, Math.min(Number(conf().waitMs) || 12000, 60000));
    await Promise.race([run.promise, sleep(wait)]);
    return publicRun(run, true);
  });

  ctx.get('/runs', async (req, res, { query }) => {
    const since = Number(query.get('since')) || 0;
    return { runs: runs.filter((r) => r.startedAt >= since || r.running).slice(0, 20).map((r) => publicRun(r)) };
  });

  ctx.get('/runs/:runId', async (req, res, { params }) => {
    const r = runs.find((x) => x.runId === params.runId);
    if (!r) throw Object.assign(new Error('unknown run'), { status: 404 });
    return publicRun(r, true);
  });

  ctx.post('/reload', async () => { loadDeck(); return { ok: errors.length === 0, errors, message: errors.length ? `${errors.length} problem(s) in deck.json` : 'Deck reloaded' }; });

  ctx.setStatus(() => ({
    ok: errors.length === 0 && buttons.size > 0,
    deck: deckPath,
    pages: deck.pages.length,
    buttons: buttons.size,
    errors: errors.length ? errors.slice(0, 6) : 'none',
    lastRun: runs[0] ? `${runs[0].label} - ${runs[0].running ? 'running' : runs[0].ok ? 'ok' : 'failed'}` : 'none',
    setup: `Edit <code>${deckPath}</code> to change pages and buttons - changes hot-reload. See <code>launcher\\README.md</code> for every action type.`,
    actions: [{ label: 'Reload deck', path: '/api/launcher/reload' }],
  }));

  loadDeck();
  return { stop() { try { watcher && watcher.close(); } catch {} } };
}
