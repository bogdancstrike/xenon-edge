// Media & Audio Control Center service: per-app mixer, master/mic, device switching,
// live peak levels and a loopback spectrum for the visualizer (all via the native helper).

export default function register(ctx) {
  const { helper, log } = ctx;
  const cfg = ctx.defaults({
    levelsFps: 15,
    spectrumFps: 30,
    spectrumBands: 48,
  });

  // ---------------------------------------------------------------- icon cache (keyed by exe path)
  const iconByPath = new Map(); // path -> Buffer | null
  const pathByPid = new Map(); // pid -> path

  async function iconFor(pid) {
    const p = pathByPid.get(pid);
    if (p && iconByPath.has(p)) return iconByPath.get(p);
    let dataUrl = null;
    try { dataUrl = await helper.call('icon.pid', { pid, size: 64 }); } catch {}
    const buf = dataUrl ? Buffer.from(String(dataUrl).split(',')[1] || '', 'base64') : null;
    if (p) iconByPath.set(p, buf);
    return buf;
  }

  // ---------------------------------------------------------------- state
  let lastState = null;
  let lastStateAt = 0;

  // Merge helper sessions by process name (Chrome/Discord spawn many audio PIDs).
  function shapeState(raw) {
    const groups = new Map();
    for (const s of raw.sessions || []) {
      if (/^xenonhelper$/i.test(s.process || '')) continue; // our own loopback capture session
      if (s.path) pathByPid.set(s.pid, s.path);
      if (!s.name) s.name = s.process || `PID ${s.pid}`;
      const key = s.pid === 0 ? 'system' : (s.process || s.name || String(s.pid)).toLowerCase();
      let g = groups.get(key);
      if (!g) {
        g = {
          key, name: s.name, process: s.process, pids: [], pid: s.pid,
          volume: s.volume, muted: s.muted, peak: 0, active: false, system: s.pid === 0,
        };
        groups.set(key, g);
      }
      g.pids.push(s.pid);
      g.peak = Math.max(g.peak, s.peak || 0);
      if (s.active) { g.active = true; g.pid = s.pid; g.volume = s.volume; g.muted = s.muted; }
    }
    const apps = [...groups.values()].map((g) => ({
      ...g,
      icon: g.system ? null : `/api/media-audio/icon/${g.pid}`,
    }));
    apps.sort((a, b) => (b.active - a.active) || (b.peak - a.peak) || a.name.localeCompare(b.name));
    return {
      output: raw.output, input: raw.input,
      outputs: raw.outputs || [], inputs: raw.inputs || [],
      apps,
      updatedAt: Date.now(),
    };
  }

  async function getState(force) {
    if (!force && lastState && Date.now() - lastStateAt < 400) return lastState;
    const raw = await helper.call('audio.state');
    lastState = shapeState(raw);
    lastStateAt = Date.now();
    return lastState;
  }

  function pidsFor(pid) {
    const app = lastState?.apps.find((a) => a.pids.includes(pid));
    return app ? app.pids : [pid];
  }

  // ---------------------------------------------------------------- throttled writers
  // Rapid slider drags are coalesced: at most one helper write in flight per target,
  // the latest requested value always wins.
  const writers = new Map();
  function coalesce(key, fn) {
    let w = writers.get(key);
    if (!w) { w = { busy: false, next: null }; writers.set(key, w); }
    return new Promise((resolve, reject) => {
      w.next = { fn, resolve, reject };
      if (!w.busy) drain(w);
    });
  }
  async function drain(w) {
    w.busy = true;
    while (w.next) {
      const job = w.next; w.next = null;
      try { job.resolve(await job.fn()); } catch (e) { job.reject(e); }
    }
    w.busy = false;
  }

  function clampVol(v) {
    if (v === undefined || v === null) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) throw Object.assign(new Error('volume must be a number'), { status: 400 });
    return Math.max(0, Math.min(100, Math.round(n)));
  }
  function bool(v) { return v === undefined || v === null ? undefined : !!v; }

  // ---------------------------------------------------------------- routes
  ctx.get('/state', async (req, res, { query }) => getState(query.get('fresh') === '1'));

  ctx.get('/icon/:pid', async (req, res, { params }) => {
    const pid = Number(params.pid);
    if (!Number.isInteger(pid) || pid <= 0) throw Object.assign(new Error('bad pid'), { status: 400 });
    const buf = await iconFor(pid);
    if (!buf || !buf.length) throw Object.assign(new Error('no icon'), { status: 404 });
    return { __raw: true, type: 'image/png', data: buf, cache: 'max-age=86400' };
  });

  // { pid, volume?, muted? } - applies to every PID of the same app
  ctx.post('/app', async (req, res, { body }) => {
    const pid = Number(body.pid);
    if (!Number.isInteger(pid) || pid < 0) throw Object.assign(new Error('pid required'), { status: 400 });
    const volume = clampVol(body.volume), muted = bool(body.muted);
    if (volume === undefined && muted === undefined) throw Object.assign(new Error('volume or muted required'), { status: 400 });
    if (!lastState) await getState(true);
    const pids = pidsFor(pid);
    await coalesce('app:' + pids[0], async () => {
      for (const p of pids) {
        try { await helper.call('audio.setSession', { pid: p, volume, muted }); } catch (e) { log.debug(`setSession ${p}: ${e.message}`); }
      }
    });
    lastStateAt = 0;
    return { ok: true, pids };
  });

  // { flow: 'output'|'input', volume?, muted? }
  ctx.post('/endpoint', async (req, res, { body }) => {
    const flow = body.flow === 'input' ? 'input' : 'output';
    const volume = clampVol(body.volume), muted = bool(body.muted);
    if (volume === undefined && muted === undefined) throw Object.assign(new Error('volume or muted required'), { status: 400 });
    await coalesce('ep:' + flow, () => helper.call('audio.setEndpoint', { flow, volume, muted }));
    lastStateAt = 0;
    return { ok: true };
  });

  // { deviceId }
  ctx.post('/default', async (req, res, { body }) => {
    const id = String(body.deviceId || '');
    const st = await getState(true);
    const known = [...st.outputs, ...st.inputs].find((d) => d.id === id);
    if (!known) throw Object.assign(new Error('unknown device'), { status: 404 });
    await helper.call('audio.setDefault', { deviceId: id });
    lastStateAt = 0;
    return { ok: true, device: known.name };
  });

  // { key: 'playpause' | 'next' | 'prev' } - fallback transport via media keys when the
  // iCUE Media plugin is unavailable.
  const MEDIA_KEYS = { playpause: 'playpause', next: 'nexttrack', prev: 'prevtrack', stop: 'mediastop' };
  ctx.post('/media-key', async (req, res, { body }) => {
    const k = MEDIA_KEYS[String(body.key || '')];
    if (!k) throw Object.assign(new Error('key must be playpause, next, prev or stop'), { status: 400 });
    await helper.call('keys.send', { keys: k });
    return { ok: true };
  });

  // ---------------------------------------------------------------- SSE: levels (~15 fps)
  const levelClients = new Set();
  let levelTimer = null;
  let levelBusy = false;
  function levelTick() {
    if (levelBusy || !levelClients.size || !helper.ready) return;
    levelBusy = true;
    helper.call('audio.levels', {}, 2000).then((lv) => {
      // collapse per-pid peaks into per-app groups using the last state
      const byPid = new Map((lv.sessions || []).map((s) => [s.pid, s.peak]));
      const apps = {};
      if (lastState) {
        for (const a of lastState.apps) {
          let p = 0;
          for (const pid of a.pids) p = Math.max(p, byPid.get(pid) || 0);
          apps[a.key] = Math.round(p * 1000) / 1000;
        }
      }
      const frame = { output: lv.output || 0, input: lv.input || 0, apps };
      for (const s of levelClients) s.send('levels', frame);
    }).catch(() => {}).finally(() => { levelBusy = false; });
  }
  ctx.stream('/levels', (s) => {
    levelClients.add(s);
    if (!lastState) getState(true).catch(() => {});
    if (!levelTimer) levelTimer = setInterval(levelTick, Math.round(1000 / Math.max(5, Math.min(30, cfg.levelsFps))));
    return () => {
      levelClients.delete(s);
      if (!levelClients.size) { clearInterval(levelTimer); levelTimer = null; }
    };
  });

  // ---------------------------------------------------------------- SSE: spectrum (ref-counted helper capture)
  const specClients = new Set();
  helper.on('spectrum', (msg) => {
    if (!specClients.size) return;
    const frame = { bands: msg.bands, peak: msg.peak };
    for (const s of specClients) s.send('spectrum', frame);
  });
  ctx.stream('/spectrum', (s, query) => {
    specClients.add(s);
    if (specClients.size === 1) {
      const bands = Math.max(8, Math.min(128, Number(query.get('bands')) || cfg.spectrumBands));
      helper.startSpectrum(bands, cfg.spectrumFps).catch((e) => log.warn('spectrum start failed: ' + e.message));
    }
    return () => {
      specClients.delete(s);
      if (!specClients.size) helper.stopSpectrum().catch(() => {});
    };
  });

  ctx.setStatus(async () => {
    const out = { ok: helper.ready, 'native helper': helper.ready, 'visualizer clients': specClients.size };
    try {
      const st = await getState();
      out['output device'] = st.output?.name || '-';
      out['input device'] = st.input?.name || '-';
      out['audio apps'] = st.apps.length;
    } catch (e) { out.ok = false; out.error = e.message; }
    if (!helper.ready) out.setup = 'The native helper (companion/native/XenonHelper.exe) is not running. Check companion/data/companion.log.';
    return out;
  });

  return {
    stop() { clearInterval(levelTimer); if (specClients.size) helper.stopSpectrum().catch(() => {}); },
  };
}
