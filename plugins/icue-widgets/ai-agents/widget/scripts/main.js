// AI Agent Monitor widget
(function () {
  var X = window.Xenon;
  var fmt = X.fmt;
  var QS = new URLSearchParams(location.search);
  var DEMO = QS.get('demo') === '1';
  var API = '/api/ai-agents';

  Object.assign(window.XenonIcons, {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/>',
    branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10"/><path d="M18 10c0 4-6 3-12 7"/>',
    brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1Z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
    agentA: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z"/>',
    agentB: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 10 3 2-3 2"/><path d="M13 15h4"/>',
    agentC: '<path d="M8 6 3 12l5 6"/><path d="m16 6 5 6-5 6"/><path d="m14 4-4 16"/>',
    pending: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  });

  var AGENT_ICON = { claude: 'agentA', codex: 'agentB', opencode: 'agentC' };
  var AGENT_NAME = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
  var TOOL_ICON = {
    Bash: 'terminal', PowerShell: 'terminal', shell: 'terminal', exec_command: 'terminal', local_shell: 'terminal', bash: 'terminal',
    Edit: 'edit', Write: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit', apply_patch: 'edit', edit: 'edit', write: 'edit',
    Read: 'file', read: 'file', Grep: 'search', Glob: 'search', grep: 'search', glob: 'search',
    WebFetch: 'globe', WebSearch: 'globe', Agent: 'bot', Task: 'bot', TodoWrite: 'list', update_plan: 'list',
  };
  function toolIcon(name) {
    if (!name) return 'activity';
    if (TOOL_ICON[name]) return TOOL_ICON[name];
    if (/update_plan$/.test(name)) return 'list';
    if (/browser|navigate|page/i.test(name)) return 'globe';
    if (name.indexOf('mcp__') === 0) return 'plug';
    return 'activity';
  }
  function toolLabel(name) {
    if (!name) return '';
    if (name.indexOf('mcp__') === 0) { var p = name.split('__'); return p[1].replace(/^[0-9a-f-]{20,}$/, 'mcp').replace(/^(claude_|ccd_)/i, '').slice(0, 14); }
    return name;
  }

  var snap = null, snapAt = 0;
  var els = {};
  var rings = {};

  // ================================================================ boot (called at the end, after all vars are initialised)
  function boot() {
  X.init({ companion: DEMO ? 'none' : 'required', offlineHint: 'The AI Agent Monitor reads Claude Code, Codex and OpenCode activity through the companion service.' });
  ['agentsCount', 'agentsOf', 'agentsMini', 'agentsSeg', 'agentsSub', 'blockVal', 'blockCap', 'blockReset', 'blockBurn', 'todayVal', 'todaySub', 'todaySpark',
    'inferLabel', 'inferVal', 'inferUnit', 'inferSub', 'inferSpark', 'inferBar', 'sessions', 'sessionsMeta', 'limits', 'spendBars', 'spendTotal',
    'inferList', 'inferMeta', 'gpuBody', 'gpuMeta', 'hdrChips', 'clock', 'liveDot', 'approval', 'approvalCard', 'apIcon', 'apTitle', 'apSub', 'apCode',
    'apDeny', 'apAllow', 'apMore', 'apCountdown', 'apTimer'].forEach(function (id) { els[id] = document.getElementById(id); });
  rings.block = X.ring(document.getElementById('blockRing'), { stroke: 8 });
  els.apDeny.innerHTML = X.icon('x') + '<span>Deny</span>';
  els.apAllow.innerHTML = X.icon('check') + '<span>Approve</span>';
  els.apIcon.innerHTML = X.icon('shield');

  X.onSettings(function () { applySettings(); render(); });
  X.onResize(function () { render(); });
  applySettings();

  if (DEMO) startDemo();
  else {
    X.stream(API + '/events', { snapshot: function (d) { setSnap(d); } });
  }
  setInterval(function () { tick(); }, 1000);
  X.tap(els.apAllow, function () { decide('allow'); }, { debounce: 600 });
  X.tap(els.apDeny, function () { decide('deny'); }, { debounce: 600 });
  }

  var lastTimeout = null;
  function applySettings() {
    document.body.classList.toggle('hide-infer', !X.bool('showInference', true));
    document.body.classList.toggle('hide-gpu', !X.bool('showGpu', true));
    var t = X.num('approvalTimeout', 25);
    if (!DEMO && t !== lastTimeout) {
      lastTimeout = t;
      X.post(API + '/settings', { approvalTimeout: t }).catch(function () { lastTimeout = null; });
    }
  }

  function setSnap(d) {
    if (!d || !d.sessions) return;
    snap = d; snapAt = Date.now();
    render();
  }

  // time on the companion clock (countdowns stay right even if the PC clocks differ slightly)
  function now() { return snap ? snap.generatedAt + (Date.now() - snapAt) : Date.now(); }

  // ================================================================ render
  function visibleSessions() {
    if (!snap) return [];
    var hideMs = X.num('hideIdleAfter', 60) * 60000, t = now();
    return snap.sessions.filter(function (s) {
      if (s.status === 'working' || s.status === 'approval' || s.status === 'waiting') return true;
      return t - (s.lastActivity || 0) < hideMs;
    });
  }

  function render() {
    if (!snap) return;
    var sessions = visibleSessions();
    renderHeader(sessions);
    renderKpis(sessions);
    if (X.size.slot !== 'hs' && X.size.slot !== 'vs') {
      renderSessions(sessions);
      renderLimits();
      renderInference();
      renderGpu();
    }
    renderApproval();
  }

  function chip(cls, html) { return '<span class="x-chip ' + cls + '">' + html + '</span>'; }

  function renderHeader(sessions) {
    var c = snap.counts, h = '';
    var srcs = [];
    ['claude', 'codex', 'opencode'].forEach(function (a) { if (snap.sources[a]) srcs.push(a); });
    if (snap.approvals.length) h += chip('bad', '<span class="pulse"></span>' + snap.approvals.length + ' approval' + (snap.approvals.length > 1 ? 's' : ''));
    else if (c.working) h += chip('accent', '<span class="pulse"></span>' + c.working + ' working');
    if (X.size.slot !== 'hs' && X.size.slot !== 'vs' && X.size.slot !== 'vm') {
      srcs.forEach(function (a) { h += chip('', X.icon(AGENT_ICON[a]) + AGENT_NAME[a]); });
    }
    els.hdrChips.innerHTML = h;
    els.liveDot.className = 'x-dot ' + (snap.approvals.length ? 'alert' : 'live');
  }

  function renderKpis(sessions) {
    var c = { working: 0, approval: 0, waiting: 0, idle: 0 };
    sessions.forEach(function (s) { if (c[s.status] != null) c[s.status]++; });
    var active = c.working + c.approval + c.waiting;
    els.agentsCount.textContent = active;
    els.agentsOf.textContent = sessions.length > active ? '/ ' + sessions.length : '';
    var order = ['approval', 'working', 'waiting', 'idle'], seg = '';
    order.forEach(function (k) { for (var i = 0; i < c[k]; i++) seg += '<i class="' + k + '"></i>'; });
    if (!sessions.length) seg = '<i></i><i></i><i></i>';
    els.agentsSeg.innerHTML = seg;
    var parts = [];
    if (c.approval) parts.push(c.approval + ' need approval');
    if (c.working) parts.push(c.working + ' working');
    if (c.waiting) parts.push(c.waiting + ' waiting');
    if (c.idle) parts.push(c.idle + ' idle');
    els.agentsSub.textContent = parts.length ? parts.join(' · ') : 'No recent sessions';
    els.agentsMini.innerHTML = sessions.filter(function (s) { return s.status !== 'ended'; }).slice(0, 3).map(function (s) {
      return '<div class="mini-row ' + s.agent + ' st-' + s.status + '"><i></i><span>' + X.esc(s.project || s.title) + '</span><em>' + ({ working: 'working', approval: 'approval', waiting: 'your turn', idle: 'idle' }[s.status] || '') + '</em></div>';
    }).join('');

    // 5h block
    var u = snap.usage.claude, b = u && u.block, showCost = X.bool('showCost', true);
    if (b) {
      var resetIn = Math.max(0, b.end - now());
      var frac = null, color = null;
      if (b.costLimit) frac = b.cost / b.costLimit;
      else if (b.tokenLimit) frac = b.tokens / b.tokenLimit;
      if (frac != null) {
        color = frac > 0.9 ? 'var(--bad)' : frac > 0.7 ? 'var(--warn)' : null;
        els.blockVal.textContent = Math.round(frac * 100) + '%';
        els.blockCap.textContent = fmt.duration(resetIn).replace(/ \d+s$/, '');
      } else {
        frac = (now() - b.start) / (b.end - b.start);
        els.blockVal.textContent = shortDur(resetIn);
        els.blockCap.textContent = 'to reset';
      }
      rings.block.set(frac, color);
      els.blockReset.innerHTML = '<b class="big">' + (showCost ? money(b.cost) : fmt.tokens(b.tokens)) + '</b>';
      els.blockBurn.textContent = showCost ? fmt.tokens(b.tokens) + ' tok · ' + money(b.burnCostPerHour) + '/h' : fmt.tokens(b.burnTokensPerMin) + ' tok/min';
    } else {
      rings.block.set(0);
      els.blockVal.textContent = '--';
      els.blockCap.textContent = '5h block';
      els.blockReset.textContent = 'No active window';
      els.blockBurn.textContent = '';
    }

    // today
    var td = snap.usage.today;
    if (showCost) {
      els.todayVal.textContent = money(td.cost);
      els.todaySub.textContent = fmt.tokens(td.tokens) + ' tokens · 7d ' + fmt.money(u ? u.week.cost : 0);
    } else {
      els.todayVal.textContent = fmt.tokens(td.tokens);
      els.todaySub.textContent = 'tokens today · 7d ' + fmt.tokens(u ? u.week.tokens : 0);
    }
    if (u) X.sparkline(els.todaySpark, u.hourlyCost, { color: 'var(--accent-2)' });

    // inference or GPU
    var inf = X.bool('showInference', true) ? (snap.inference || []).filter(function (i) { return i.online; }) : [];
    var bar = els.inferBar.querySelector('i');
    if (inf.length) {
      var main = inf.slice().sort(function (a, b2) { return (b2.tokensPerSec || 0) - (a.tokensPerSec || 0); })[0];
      els.inferLabel.textContent = main.name + (main.name.toLowerCase() !== main.type ? ' · ' + main.type : ' · tok/s');
      if (main.tokensPerSec != null) { els.inferVal.textContent = fmt.n(main.tokensPerSec, main.tokensPerSec < 10 ? 1 : 0); els.inferUnit.textContent = 'tok/s'; }
      else { els.inferVal.textContent = main.running != null ? main.running : '--'; els.inferUnit.textContent = 'loaded'; }
      var q = [];
      if (main.running != null && main.tokensPerSec != null) q.push(main.running + ' running');
      if (main.waiting) q.push(main.waiting + ' queued');
      if (main.model) q.push(shortModel(main.model));
      els.inferSub.textContent = q.join(' · ') || 'online';
      X.sparkline(els.inferSpark, main.history, { color: 'var(--ok)' });
      els.inferSpark.style.display = '';
      if (main.kvCache != null) { els.inferBar.style.display = ''; setBar(els.inferBar, main.kvCache); }
      else els.inferBar.style.display = 'none';
    } else if (snap.gpu && snap.gpu.length) {
      var g = snap.gpu[0];
      els.inferLabel.textContent = 'GPU memory';
      els.inferVal.textContent = (g.vramUsedMB / 1024).toFixed(1);
      els.inferUnit.textContent = '/ ' + Math.round(g.vramTotalMB / 1024) + ' GB';
      els.inferSub.textContent = g.util + '% load · ' + Math.round(g.temp) + '°C';
      els.inferSpark.style.display = 'none';
      els.inferBar.style.display = '';
      setBar(els.inferBar, g.vramUsedMB / g.vramTotalMB);
    } else {
      els.inferLabel.textContent = 'Inference';
      els.inferVal.textContent = '--'; els.inferUnit.textContent = '';
      els.inferSub.textContent = 'No servers online';
      els.inferSpark.style.display = 'none';
      els.inferBar.style.display = 'none';
    }
    void bar;
  }

  function money(v) { return v == null ? '--' : v >= 100 ? '$' + v.toFixed(0) : v >= 10 ? '$' + v.toFixed(1) : '$' + v.toFixed(2); }
  function setBar(el, frac) {
    var f = Math.max(0, Math.min(1, frac || 0));
    el.querySelector('i').style.width = (f * 100).toFixed(1) + '%';
    el.classList.toggle('warn', f > 0.75 && f <= 0.9);
    el.classList.toggle('bad', f > 0.9);
  }
  function shortDur(ms) {
    var m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    return h ? h + 'h' + String(m % 60).padStart(2, '0') : m + 'm';
  }
  function shortModel(m) {
    return String(m || '').replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-(\d+)$/, ' $1').replace(/^.*\//, '');
  }

  function renderSessions(sessions) {
    var showCost = X.bool('showCost', true);
    var totalTok = 0;
    sessions.forEach(function (s) { totalTok += s.tokens ? s.tokens.total : 0; });
    els.sessionsMeta.textContent = sessions.length ? sessions.length + ' session' + (sessions.length > 1 ? 's' : '') + ' · ' + fmt.tokens(totalTok) + ' tok' : '';
    if (!sessions.length) {
      els.sessions.innerHTML = '<div class="empty">' + X.icon('bot') + '<div>No agent sessions in the last ' + X.num('hideIdleAfter', 60) + ' min</div></div>';
      return;
    }
    var html = sessions.map(function (s) {
      var meta = [];
      if (s.project) meta.push('<span>' + X.esc(s.project) + '</span>');
      if (s.branch && s.branch !== 'HEAD') meta.push('<span>' + X.icon('branch', 'mi') + X.esc(s.branch) + '</span>');
      if (s.model) meta.push('<span class="model">' + X.esc(shortModel(s.model)) + '</span>');
      var stats = '<span><b>' + fmt.tokens(s.tokens ? s.tokens.total : 0) + '</b> tok</span>';
      if (showCost && s.cost != null) stats += '<span><b>' + fmt.money(s.cost) + '</b></span>';
      var status = statusLabel(s);
      var task = '';
      if (s.task) {
        task = '<div class="sess-task' + (s.task.done ? ' done' : '') + '">' + X.icon(toolIcon(s.task.tool)) +
          '<span class="tool">' + X.esc(toolLabel(s.task.tool)) + '</span><span class="txt">' + X.esc(s.task.summary || '') + '</span>' +
          '<span class="ago">' + (s.status === 'working' ? (s.runningTools > 1 ? s.runningTools + ' tools' : '') : fmt.ago(s.lastActivity)) + '</span></div>';
      } else if (s.status !== 'working') {
        task = '<div class="sess-task done">' + X.icon('clock') + '<span class="txt">Last active ' + fmt.ago(s.lastActivity) + '</span></div>';
      }
      var todo = '';
      if (s.todos && s.todos.total) {
        todo = '<div class="sess-todo"><span class="cnt">' + s.todos.done + '/' + s.todos.total + '</span><div class="x-bar"><i style="width:' + (100 * s.todos.done / s.todos.total).toFixed(0) + '%"></i></div>' +
          (s.todos.active ? '<span class="act">' + X.esc(s.todos.active) + '</span>' : '') + '</div>';
      }
      return '<div class="sess ' + s.agent + ' st-' + s.status + '">' +
        '<div class="agent-ico" title="' + AGENT_NAME[s.agent] + '">' + X.icon(AGENT_ICON[s.agent] || 'bot') + '</div>' +
        '<div class="sess-title">' + X.esc(s.title || 'Session') + '</div>' +
        '<div class="sess-status">' + status + '</div>' +
        '<div class="sess-meta">' + meta.join('<span class="sep">•</span>') + '</div>' +
        '<div class="sess-stats">' + stats + '</div>' + task + todo + '</div>';
    }).join('');
    if (html !== els.sessions.__html) { els.sessions.innerHTML = html; els.sessions.__html = html; }
  }

  function statusLabel(s) {
    var map = { working: 'Working', approval: 'Approval', waiting: 'Your turn', idle: 'Idle', ended: 'Ended' };
    var pulse = s.status === 'working' || s.status === 'approval' ? '<span class="pulse"></span>' : '';
    var extra = s.subagents && s.status === 'working' ? ' · ' + s.subagents + X.icon('bot', 'mi') : '';
    void extra;
    return '<span class="x-chip status-pill ' + s.status + '">' + pulse + map[s.status] + '</span>';
  }

  function renderLimits() {
    var u = snap.usage.claude, cx = snap.usage.codex, showCost = X.bool('showCost', true), h = '';
    var t = now();
    if (u && u.block) {
      var b = u.block, frac, proj = null, label, val;
      if (b.costLimit) { frac = b.cost / b.costLimit; proj = b.projectedCost / b.costLimit; val = Math.round(frac * 100) + '<small>%</small>'; label = fmt.money(b.cost) + ' of ' + fmt.money(b.costLimit); }
      else if (b.tokenLimit) { frac = b.tokens / b.tokenLimit; proj = b.projectedTokens / b.tokenLimit; val = Math.round(frac * 100) + '<small>%</small>'; label = fmt.tokens(b.tokens) + ' of ' + fmt.tokens(b.tokenLimit); }
      else { frac = (t - b.start) / (b.end - b.start); val = showCost ? fmt.money(b.cost) : fmt.tokens(b.tokens); label = fmt.tokens(b.tokens) + ' tok · proj. ' + (showCost ? fmt.money(b.projectedCost) : fmt.tokens(b.projectedTokens)); }
      h += limitRow('var(--c-claude)', 'Claude · 5h window', val, frac, proj, label, 'resets ' + fmt.duration(Math.max(0, b.end - t)).replace(/ \d+s$/, ''));
    } else if (u) {
      h += limitRow('var(--c-claude)', 'Claude · 5h window', '--', 0, null, 'No usage in the last 5 hours', '');
    }
    if (u && u.week) {
      var w = u.week, wf = null, wv = showCost ? fmt.money(w.cost) : fmt.tokens(w.tokens), wl = fmt.tokens(w.tokens) + ' tokens';
      if (w.costLimit) { wf = w.cost / w.costLimit; wv = Math.round(wf * 100) + '<small>%</small>'; wl = fmt.money(w.cost) + ' of ' + fmt.money(w.costLimit); }
      else if (w.tokenLimit) { wf = w.tokens / w.tokenLimit; wv = Math.round(wf * 100) + '<small>%</small>'; wl = fmt.tokens(w.tokens) + ' of ' + fmt.tokens(w.tokenLimit); }
      h += limitRow('var(--c-claude)', 'Claude · 7 days', wv, wf, null, wl, '', wf == null);
    }
    if (cx && cx.primary) h += codexRow('Codex · ' + windowName(cx.primary.windowMinutes, '5h'), cx.primary);
    if (cx && cx.secondary) h += codexRow('Codex · ' + windowName(cx.secondary.windowMinutes, 'weekly'), cx.secondary);
    if (!h) h = '<div class="limit-empty">No usage data yet</div>';
    els.limits.innerHTML = h;

    if (u) {
      var max = Math.max.apply(null, u.hourlyCost.concat([0.0001]));
      els.spendBars.innerHTML = u.hourlyCost.map(function (v) {
        return '<i class="' + (v > 0 ? '' : 'zero') + '" style="height:' + Math.max(4, (v / max) * 100).toFixed(0) + '%"></i>';
      }).join('');
      var tot = u.hourlyCost.reduce(function (a, v) { return a + v; }, 0);
      els.spendTotal.textContent = showCost ? fmt.money(tot) : '';
    }
  }
  function windowName(min, fallback) {
    if (!min) return fallback;
    if (min >= 10000) return 'weekly';
    if (min >= 1440) return Math.round(min / 1440) + 'd';
    return Math.round(min / 60) + 'h';
  }
  function codexRow(name, w) {
    var f = (w.usedPercent || 0) / 100;
    return limitRow('var(--c-codex)', name, Math.round(w.usedPercent || 0) + '<small>%</small>', f, null, 'used', w.resetsInMs != null ? 'resets ' + fmt.duration(w.resetsInMs).replace(/ \d+s$/, '') : '');
  }
  function limitRow(color, name, val, frac, proj, left, right, noBar) {
    var f = Math.max(0, Math.min(1, frac || 0));
    var cls = f > 0.9 ? ' bad' : f > 0.75 ? ' warn' : '';
    var bar = noBar ? '' : '<div class="x-bar' + cls + '"><i style="width:' + (f * 100).toFixed(1) + '%"></i>' +
      (proj != null && proj > f ? '<span class="proj" style="left:' + Math.min(100, proj * 100).toFixed(1) + '%"></span>' : '') + '</div>';
    return '<div class="limit" style="--agent:' + color + '"><div class="limit-top"><div class="limit-name"><i></i>' + name + '</div><div class="limit-val">' + val + '</div></div>' +
      bar + '<div class="limit-sub"><span>' + left + '</span><span>' + right + '</span></div></div>';
  }

  function renderInference() {
    var list = snap.inference || [];
    var on = list.filter(function (i) { return i.online; });
    els.inferMeta.textContent = list.length ? on.length + '/' + list.length + ' online' : '';
    if (!list.length) { els.inferList.innerHTML = '<div class="empty">' + X.icon('server') + '<div>No endpoints configured</div></div>'; return; }
    var html = on.map(function (i) {
      var rate = i.tokensPerSec != null ? fmt.n(i.tokensPerSec, i.tokensPerSec < 10 ? 1 : 0) + '<small>tok/s</small>'
        : i.requestsPerMin != null ? fmt.n(i.requestsPerMin, 0) + '<small>req/min</small>'
        : (i.models ? i.models.length + '<small>models</small>' : '<small>online</small>');
      var q = [];
      if (i.running != null) q.push('<b>' + i.running + '</b> run');
      if (i.waiting != null) q.push('<b>' + i.waiting + '</b> wait');
      if (i.spend != null && X.bool('showCost', true)) q.push('<b>' + fmt.money(i.spend) + '</b>');
      var model = i.model ? shortModel(i.model) : (i.models && i.models.length ? i.models.map(function (m) { return m.name; }).join(', ') : '');
      if (i.type === 'ollama' && i.models && i.models.length) model = i.models.map(function (m) { return m.name + (m.vramMB ? ' · ' + (m.vramMB / 1024).toFixed(1) + ' GB' : ''); }).join(', ');
      return '<div class="srv"><div class="srv-name"><span class="dot"></span>' + X.esc(i.name) + '<span class="type">' + i.type + '</span></div>' +
        '<div class="srv-rate">' + rate + '</div><div class="srv-model">' + X.esc(model || 'no model loaded') + '</div><div class="srv-q">' + q.join(' · ') + '</div>' +
        (i.history && i.history.some(function (v) { return v > 0; }) ? '<svg data-h="' + i.name + '"></svg>' : '') +
        (i.kvCache != null ? '<div class="kv"><span>KV cache</span><div class="x-bar' + (i.kvCache > 0.9 ? ' bad' : i.kvCache > 0.75 ? ' warn' : '') + '"><i style="width:' + (i.kvCache * 100).toFixed(0) + '%"></i></div><span class="num">' + Math.round(i.kvCache * 100) + '%</span></div>' : '') +
        '</div>';
    }).join('') + list.filter(function (i) { return !i.online; }).map(function (i) {
      return '<div class="srv off"><div class="srv-name"><span class="dot"></span>' + X.esc(i.name) + '<span class="type">' + i.type + '</span></div><div class="srv-rate">offline</div></div>';
    }).join('');
    els.inferList.innerHTML = html;
    on.forEach(function (i) {
      var svg = els.inferList.querySelector('svg[data-h="' + i.name.replace(/"/g, '') + '"]');
      if (svg) X.sparkline(svg, i.history, { color: 'var(--ok)' });
    });
  }

  var PROC_COLORS = ['var(--accent)', 'var(--accent-2)', 'var(--ok)', 'var(--warn)', 'var(--c-opencode)', 'var(--c-claude)'];
  function renderGpu() {
    var g = snap.gpu && snap.gpu[0];
    if (!g) { els.gpuMeta.textContent = ''; els.gpuBody.innerHTML = '<div class="empty">' + X.icon('gpu') + '<div>No NVIDIA GPU detected</div></div>'; return; }
    els.gpuMeta.textContent = g.util + '% · ' + Math.round(g.temp) + '°C' + (g.power ? ' · ' + Math.round(g.power) + ' W' : '');
    var total = g.vramTotalMB, used = g.vramUsedMB;
    var apps = (g.apps || []).slice(0, 5), known = 0, segs = '', rows = '';
    apps.forEach(function (a, i) {
      known += a.usedMB;
      var c = PROC_COLORS[i % PROC_COLORS.length];
      segs += '<i style="width:' + (100 * a.usedMB / total).toFixed(2) + '%;background:' + c + '"></i>';
      rows += '<div class="gproc"><i style="background:' + c + '"></i><span>' + X.esc(a.name.replace(/\.exe$/i, '')) + '</span><b>' + (a.usedMB / 1024).toFixed(1) + ' GB</b></div>';
    });
    var rest = Math.max(0, used - known);
    segs += '<i style="width:' + (100 * rest / total).toFixed(2) + '%;background:' + (apps.length ? 'color-mix(in srgb, var(--text) 28%, transparent)' : 'linear-gradient(90deg, var(--accent-2), var(--accent))') + '"></i>';
    if (apps.length && rest > 64) rows += '<div class="gproc"><i style="background:color-mix(in srgb, var(--text) 28%, transparent)"></i><span>Other / system</span><b>' + (rest / 1024).toFixed(1) + ' GB</b></div>';
    if (!apps.length) rows = '<div class="gpu-stats"><span>Load <b>' + g.util + '%</b></span><span>Temp <b>' + Math.round(g.temp) + '°</b></span>' + (g.power ? '<span>Power <b>' + Math.round(g.power) + ' W</b></span>' : '') + '</div>';
    els.gpuBody.innerHTML = '<div class="gpu-top"><span class="x-value">' + (used / 1024).toFixed(1) + '</span><span class="of">/ ' + (total / 1024).toFixed(0) + ' GB</span><span class="name">' + X.esc(g.name.replace(/^NVIDIA (GeForce )?/, '')) + '</span></div>' +
      '<div class="vram">' + segs + '</div><div class="gpu-procs">' + rows + '</div>';
  }

  // ================================================================ approvals
  var shownApproval = null, deciding = false;
  function renderApproval() {
    var list = snap.approvals || [];
    var a = list[0];
    if (!a) { els.approval.classList.remove('show'); shownApproval = null; return; }
    if (!shownApproval || shownApproval.id !== a.id) {
      shownApproval = a; deciding = false;
      els.approvalCard.classList.remove('busy');
      els.apTitle.innerHTML = X.esc(a.tool.indexOf('mcp__') === 0 ? toolLabel(a.tool) + ': ' + a.summary : a.summary || a.tool);
      els.apSub.textContent = [AGENT_NAME[a.agent] || 'Agent', a.title, a.project].filter(Boolean).join(' · ');
      els.apCode.textContent = a.detail && a.detail !== a.summary ? a.detail : '';
      els.apIcon.innerHTML = X.icon(toolIcon(a.tool));
      els.approval.classList.add('show');
    }
    els.apMore.textContent = list.length > 1 ? '+' + (list.length - 1) + ' more waiting' : '';
    tickApproval();
  }
  function tickApproval() {
    var a = shownApproval;
    if (!a) return;
    var left = Math.max(0, a.expiresAt - now()), total = Math.max(1, a.expiresAt - a.createdAt);
    els.apCountdown.textContent = Math.ceil(left / 1000) + 's';
    els.apTimer.style.transform = 'scaleX(' + (left / total).toFixed(3) + ')';
  }
  function decide(decision) {
    var a = shownApproval;
    if (!a || deciding) return;
    deciding = true;
    els.approvalCard.classList.add('busy');
    var done = function () {
      X.toast(decision === 'allow' ? 'Approved' : 'Denied', decision === 'allow' ? 'ok' : 'bad');
      snap.approvals = snap.approvals.filter(function (x) { return x.id !== a.id; });
      shownApproval = null;
      render();
    };
    if (DEMO) { setTimeout(function () { demoDecide(a, decision); done(); }, 250); return; }
    X.post(API + '/approval/decide', { id: a.id, decision: decision }).then(done, function (e) {
      deciding = false; els.approvalCard.classList.remove('busy');
      X.toast(/not found/i.test(e && e.message || '') ? 'Request already handled in the terminal' : 'Could not reach companion', 'bad');
      if (/not found/i.test(e && e.message || '')) done();
    });
  }
  // ================================================================ ticking
  function tick() {
    var d = new Date();
    els.clock.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if (!snap) return;
    if (shownApproval) tickApproval();
    if (d.getSeconds() % 5 === 0) render(); // countdowns / relative times
  }

  // ================================================================ demo mode
  var demo = null;
  function startDemo() {
    var t = Date.now(), H = 3600000;
    var hourly = [0, 0, 0, 0, 0, 0, 0.4, 1.8, 3.2, 2.1, 0.6, 0, 0, 1.2, 4.5, 6.1, 3.3, 2.9, 5.2, 7.4, 4.1, 2.2, 3.8, 1.6];
    demo = {
      generatedAt: t,
      sessions: [
        { id: 'd1', agent: 'claude', title: 'Refactor checkout service', project: 'acme/checkout', branch: 'feat/split-payments', model: 'claude-opus-5-5', status: 'approval', lastActivity: t - 20000, task: { tool: 'Bash', summary: 'Run database migration' }, todos: { total: 7, done: 4, active: 'Migrating order tables' }, tokens: { total: 18400000 }, cost: 14.82, subagents: 2, runningTools: 1 },
        { id: 'd2', agent: 'claude', title: 'Edge widget themes', project: 'xenon-edge/plugins', branch: 'main', model: 'claude-sonnet-5-5', status: 'working', lastActivity: t - 4000, task: { tool: 'Edit', summary: 'Edit main.css' }, todos: { total: 9, done: 6, active: 'Polishing session cards' }, tokens: { total: 6200000 }, cost: 3.41, subagents: 0, runningTools: 1 },
        { id: 'd3', agent: 'codex', title: 'Add pagination to orders API', project: 'acme/shop-api', branch: 'main', model: 'gpt-5-codex', status: 'working', lastActivity: t - 9000, task: { tool: 'shell', summary: 'npm test -- orders' }, todos: { total: 3, done: 1, active: 'Add cursor param' }, tokens: { total: 912000 }, cost: null, subagents: 0, runningTools: 0 },
        { id: 'd4', agent: 'opencode', title: 'Fix flaky auth tests', project: 'web/app', branch: null, model: 'qwen3-coder-30b', status: 'waiting', lastActivity: t - 4 * 60000, task: { tool: 'bash', summary: 'pnpm vitest auth', done: true }, todos: null, tokens: { total: 420000 }, cost: 0.12, subagents: 0, runningTools: 0 },
        { id: 'd5', agent: 'claude', title: 'Write release notes', project: 'acme/docs', branch: 'release/4.2', model: 'claude-haiku-5-5', status: 'idle', lastActivity: t - 38 * 60000, task: { tool: 'Write', summary: 'Write CHANGELOG.md', done: true }, todos: { total: 4, done: 4, active: null }, tokens: { total: 210000 }, cost: 0.03, subagents: 0, runningTools: 0 },
      ],
      counts: {},
      usage: {
        claude: {
          block: { start: Math.floor(t / H) * H - 2 * H, end: Math.floor(t / H) * H + 3 * H, tokens: 2870000, cost: 18.26, burnCostPerHour: 7.9, burnTokensPerMin: 21400, projectedCost: 41.5, projectedTokens: 6400000, costLimit: 50, tokenLimit: null },
          today: { tokens: 4100000, cost: 27.4 }, week: { tokens: 21800000, cost: 142.6, costLimit: null, tokenLimit: null }, hourlyCost: hourly,
        },
        codex: { primary: { usedPercent: 37.5, windowMinutes: 300, resetsInMs: 1.6 * H }, secondary: { usedPercent: 12, windowMinutes: 10080, resetsInMs: 3.2 * 24 * H } },
        today: { tokens: 5430000, cost: 27.52 },
      },
      approvals: [],
      inference: [
        { name: 'vLLM', type: 'vllm', online: true, model: 'Qwen/Qwen3-Coder-30B-A3B', running: 3, waiting: 1, kvCache: 0.62, tokensPerSec: 184, history: [] },
        { name: 'Ollama', type: 'ollama', online: true, model: 'llama3.3:8b', models: [{ name: 'llama3.3:8b', vramMB: 5200 }], running: 1, waiting: null, kvCache: null, tokensPerSec: null, history: [] },
        { name: 'LiteLLM', type: 'litellm', online: false, history: [] },
      ],
      gpu: [{ index: 0, name: 'NVIDIA GeForce RTX 4090', util: 87, vramUsedMB: 19800, vramTotalMB: 24564, temp: 71, power: 338, apps: [{ name: 'python.exe', usedMB: 13600 }, { name: 'ollama.exe', usedMB: 5200 }] }],
      sources: { claude: true, codex: true, opencode: true },
    };
    for (var i = 0; i < 40; i++) demo.inference[0].history.push(Math.round(150 + 60 * Math.sin(i / 4) + Math.random() * 30));
    demoApproval();
    demoUpdate();
    setInterval(demoUpdate, 1500);
  }
  function demoApproval() {
    var t = Date.now();
    demo.approvals = [{ id: 'ap' + t, agent: 'claude', sessionId: 'd1', tool: 'Bash', title: 'Refactor checkout service', project: 'acme/checkout', summary: 'Run database migration', detail: 'npx prisma migrate deploy && npm run seed -- --env=staging', createdAt: t, expiresAt: t + 25000 }];
  }
  function demoDecide(a, decision) {
    demo.approvals = [];
    var s = demo.sessions[0];
    s.status = decision === 'allow' ? 'working' : 'waiting';
    setTimeout(function () { s.status = 'approval'; demoApproval(); }, 20000);
  }
  function demoUpdate() {
    var t = Date.now();
    demo.generatedAt = t;
    if (demo.approvals[0] && demo.approvals[0].expiresAt < t) { demo.approvals = []; demo.sessions[0].status = 'waiting'; setTimeout(function () { demo.sessions[0].status = 'approval'; demoApproval(); }, 15000); }
    var inf = demo.inference[0];
    inf.tokensPerSec = Math.round(150 + 60 * Math.sin(t / 4000) + Math.random() * 30);
    inf.history.push(inf.tokensPerSec); if (inf.history.length > 40) inf.history.shift();
    inf.kvCache = Math.min(0.95, Math.max(0.3, inf.kvCache + (Math.random() - 0.5) * 0.04));
    demo.sessions[1].tokens.total += 3000 + Math.round(Math.random() * 4000);
    demo.sessions[1].cost += 0.004;
    demo.usage.claude.block.cost += 0.004; demo.usage.claude.today.cost += 0.004; demo.usage.today.cost += 0.004;
    demo.sessions.forEach(function (s) { if (s.status === 'working') s.lastActivity = t - 2000; });
    var c = { active: 0, working: 0, waiting: 0, approval: 0, idle: 0 };
    demo.sessions.forEach(function (s) { if (c[s.status] != null) c[s.status]++; });
    c.active = c.working + c.waiting + c.approval;
    demo.counts = c;
    setSnap(JSON.parse(JSON.stringify(demo)));
  }
  boot();
})();
