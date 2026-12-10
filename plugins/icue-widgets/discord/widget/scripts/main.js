/* Discord Command Center widget */
(function () {
  var X = window.Xenon;
  var QS = new URLSearchParams(location.search);
  var DEMO = QS.get('demo') === '1';
  var TOKEN = QS.get('token') || '';

  Object.assign(window.XenonIcons, {
    discord: '<path d="M8 6.5c-1.6.3-3 .8-4.2 1.5C2.4 10.6 2 13.2 2.2 15.8 3.9 17 5.6 17.7 7.2 18.2l1-1.6M16 6.5c1.6.3 3 .8 4.2 1.5 1.4 2.6 1.8 5.2 1.6 7.8-1.7 1.2-3.4 1.9-5 2.4l-1-1.6"/><path d="M7 16c3.2 1.4 6.8 1.4 10 0M8.5 6.2c2.3-.6 4.7-.6 7 0"/><circle cx="9" cy="12.5" r="1.4"/><circle cx="15" cy="12.5" r="1.4"/>',
    signal: '<path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  });

  var state = null;
  var speaking = {};
  var ui = {};
  var browse = { guild: null, channels: null, loading: false };
  var activeTab = 'messages';
  var layoutKey = '';

  // ------------------------------------------------------------------ helpers
  function img(path) {
    if (!path) return null;
    if (/^(data:|https?:)/.test(path)) return path;
    return X.companion + path + (TOKEN ? (path.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN) : '');
  }
  function initials(name) {
    var p = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p[1] ? p[1][0] : (p[0] || '')[1] || '')).toUpperCase();
  }
  function hue(name) {
    var h = 0; String(name || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 100; });
    return h;
  }
  function avatarHtml(obj, extra) {
    var url = img(obj.avatar);
    var mix = 30 + (hue(obj.name) % 60);
    var style = url ? 'background-image:url(\'' + url + '\')' :
      'background:linear-gradient(135deg, color-mix(in srgb, var(--accent) ' + mix + '%, var(--accent-2)), color-mix(in srgb, var(--accent-2) 70%, var(--bg)))';
    return '<div class="x-avatar ' + (extra || '') + '" style="' + style + '">' + (url ? '' : '<span>' + X.esc(initials(obj.name)) + '</span>') + '</div>';
  }
  function api(path, body) {
    if (DEMO) return demoAction(path, body);
    return body === undefined ? X.api('/api/discord' + path) : X.post('/api/discord' + path, body);
  }
  function fail(e) { X.toast(e && e.message ? e.message : 'Request failed', 'bad'); }
  function slot() { return X.size.slot; }

  // ------------------------------------------------------------------ panels (built once)
  function buildPanels() {
    // Voice
    ui.voice = X.el('section', 'x-card accent-top panel voice-panel');
    ui.voice.innerHTML =
      '<div class="voice-top">' +
      '  <div class="voice-info">' +
      '    <div class="x-label voice-guild" id="vGuild">Voice</div>' +
      '    <div class="voice-name" id="vName">Not connected</div>' +
      '    <div class="voice-meta" id="vMeta"></div>' +
      '  </div>' +
      '  <div class="voice-controls">' +
      '    <button class="x-btn round ctl" id="btnMute" aria-label="Mute">' + X.icon('mic') + '</button>' +
      '    <button class="x-btn round ctl" id="btnDeaf" aria-label="Deafen">' + X.icon('headphones') + '</button>' +
      '    <button class="x-btn round ctl leave" id="btnLeave" aria-label="Disconnect">' + X.icon('phoneOff') + '</button>' +
      '  </div>' +
      '</div>' +
      '<div class="members" id="vMembers"></div>' +
      '<div class="sliders" id="vSliders">' +
      '  <div class="slider-row"><span class="slider-ico">' + X.icon('mic') + '</span><div class="x-range" id="rIn"></div><span class="num slider-val" id="vIn">--</span></div>' +
      '  <div class="slider-row"><span class="slider-ico">' + X.icon('volume') + '</span><div class="x-range" id="rOut"></div><span class="num slider-val" id="vOut">--</span></div>' +
      '</div>';

    // Messages
    ui.messages = X.el('section', 'x-card panel list-panel');
    ui.messages.innerHTML =
      '<div class="panel-head"><div class="x-label">' + X.icon('message') + ' Messages</div><div class="x-spacer"></div>' +
      '<span class="count-badge" id="mCount" hidden="hidden"></span>' +
      '<button class="x-btn ghost small" id="mClear">' + X.icon('trash') + '</button></div>' +
      '<div class="x-list" id="mList"></div>';

    // Friends
    ui.friends = X.el('section', 'x-card panel list-panel');
    ui.friends.innerHTML =
      '<div class="panel-head"><div class="x-label">' + X.icon('users') + ' Friends online</div><div class="x-spacer"></div><span class="x-sub" id="fCount"></span></div>' +
      '<div class="x-list" id="fList"></div>';

    // Servers
    ui.servers = X.el('section', 'x-card panel list-panel');
    ui.servers.innerHTML =
      '<div class="panel-head"><button class="x-btn ghost small back" id="sBack" hidden="hidden">' + X.icon('back') + '</button>' +
      '<div class="x-label" id="sTitle">' + X.icon('server') + ' Servers</div><div class="x-spacer"></div></div>' +
      '<div class="x-list servers-body" id="sBody"></div>';

    // Tabs host
    ui.tabs = X.el('section', 'x-card panel tabs-panel');
    ui.tabs.innerHTML = '<div class="x-tabs" id="tabBar"></div><div class="tab-body" id="tabBody"></div>';

    X.tap(ui.voice.querySelector('#btnMute'), function () { api('/voice/mute', {}).catch(fail); });
    X.tap(ui.voice.querySelector('#btnDeaf'), function () { api('/voice/deaf', {}).catch(fail); });
    X.tap(ui.voice.querySelector('#btnLeave'), function () {
      if (!state || !state.voice.channel) { showServers(); return; }
      api('/voice/leave', {}).then(function () { X.toast('Disconnected from voice'); }, fail);
    });
    ui.rIn = X.range(ui.voice.querySelector('#rIn'), function (v, final) {
      ui.voice.querySelector('#vIn').textContent = v + '%';
      if (final || v % 5 === 0) api('/voice/settings', { inputVolume: v }).catch(final ? fail : function () {});
    });
    ui.rOut = X.range(ui.voice.querySelector('#rOut'), function (v, final) {
      ui.voice.querySelector('#vOut').textContent = (v * 2) + '%';
      if (final || v % 5 === 0) api('/voice/settings', { outputVolume: v * 2 }).catch(final ? fail : function () {});
    });

    X.tap(ui.messages.querySelector('#mClear'), function () { api('/notifications/clear', {}).catch(fail); });
    X.tap(ui.servers.querySelector('#sBack'), function () { browse.guild = null; browse.channels = null; renderServers(); });
  }

  function showServers() {
    if (ui.tabs.isConnected && ui.tabs.contains(ui.servers) === false && tabList().indexOf('servers') >= 0) {
      activeTab = 'servers'; renderTabs();
    } else if (tabList().indexOf('servers') >= 0) { activeTab = 'servers'; renderTabs(); }
    else X.toast('Make the widget larger to browse servers');
  }

  // ------------------------------------------------------------------ layout
  function tabList() {
    var s = slot();
    var t = [];
    var showM = X.bool('showMessages', true), showF = X.bool('showFriends', true);
    if (s === 'hm' || s === 'vm') { if (showM) t.push('messages'); if (showF) t.push('friends'); t.push('servers'); }
    else if (s === 'hl' || s === 'vl' || s === 'vxl') { if (showF) t.push('friends'); t.push('servers'); }
    return t;
  }

  function applyLayout() {
    var s = slot();
    var showM = X.bool('showMessages', true), showF = X.bool('showFriends', true);
    var key = s + '|' + showM + '|' + showF;
    if (key === layoutKey) return;
    layoutKey = key;
    var L = ui.layout;
    L.innerHTML = '';
    L.className = 'layout layout-' + s;
    var parts = [ui.voice];
    if (s === 'hm' || s === 'vm') parts.push(ui.tabs);
    else if (s === 'hl' || s === 'vl' || s === 'vxl') { if (showM) parts.push(ui.messages); parts.push(ui.tabs); }
    else if (s === 'hxl') { if (showM) parts.push(ui.messages); if (showF) parts.push(ui.friends); parts.push(ui.servers); }
    parts.forEach(function (p) { L.appendChild(p); });
    L.style.setProperty('--cols', String(parts.length));
    var tabs = tabList();
    if (tabs.indexOf(activeTab) < 0) activeTab = tabs[0] || 'messages';
    renderTabs();
  }

  var TAB_META = { messages: ['message', 'Messages'], friends: ['users', 'Friends'], servers: ['server', 'Servers'] };
  function renderTabs() {
    var tabs = tabList();
    var bar = ui.tabs.querySelector('#tabBar'), body = ui.tabs.querySelector('#tabBody');
    bar.innerHTML = '';
    tabs.forEach(function (t) {
      var b = X.el('button', 'x-tab' + (t === activeTab ? ' active' : ''), X.icon(TAB_META[t][0]) + '<span>' + TAB_META[t][1] + '</span>');
      if (t === 'messages' && state && state.notifications.unread) b.innerHTML += '<span class="tab-badge num">' + state.notifications.unread + '</span>';
      X.tap(b, function () { activeTab = t; renderTabs(); if (t === 'messages') markRead(); }, { debounce: 150 });
      bar.appendChild(b);
    });
    if (!tabs.length) return;
    var panel = ui[activeTab];
    if (panel.parentNode !== body) { body.innerHTML = ''; body.appendChild(panel); }
    panel.classList.add('embedded');
  }

  function markRead() {
    if (state && state.notifications.unread) api('/notifications/read', {}).catch(function () {});
  }

  // ------------------------------------------------------------------ rendering
  function render() {
    if (!state) return;
    renderHeader();
    renderAuth();
    renderVoice();
    renderMessages();
    renderFriends();
    if (!browse.guild) renderServers();
    renderTabs();
  }

  function renderHeader() {
    var conn = ui.connChip;
    var cls, label;
    if (!state.pipe) { cls = 'bad'; label = 'Discord offline'; }
    else if (!state.authenticated) { cls = 'warn'; label = state.authorizing ? 'Approve in Discord' : 'Not linked'; }
    else if (state.voice.channel) { cls = 'ok'; label = 'In voice'; }
    else { cls = 'ok'; label = 'Online'; }
    conn.className = 'x-chip ' + cls;
    conn.innerHTML = '<span class="pulse"></span><span>' + label + '</span>';
    var me = ui.meChip;
    if (state.user && !X.size.tall && slot() !== 'hs') {
      me.hidden = false;
      me.innerHTML = avatarHtml(state.user, 'mini') + '<span>' + X.esc(state.user.name) + '</span>';
    } else me.hidden = true;
    var un = state.notifications.unread;
    ui.unreadChip.hidden = !un;
    ui.unreadChip.innerHTML = X.icon('message') + '<span class="num">' + un + '</span><span class="unread-word">unread</span>';
  }

  function renderAuth() {
    var ov = ui.authOverlay;
    var show = !state.pipe || !state.authenticated;
    ov.classList.toggle('show', show);
    if (!show) return;
    var steps = ui.authSteps, scan = ui.authScan;
    if (!state.pipe) {
      ui.authIcon.innerHTML = X.icon('discord');
      ui.authTitle.textContent = 'Discord isn\'t running';
      ui.authText.textContent = 'Start the Discord desktop app on this PC. The widget reconnects automatically.';
      steps.innerHTML = ''; scan.hidden = false;
    } else if (state.authorizing) {
      ui.authIcon.innerHTML = X.icon('shield');
      ui.authTitle.textContent = 'Approve in Discord';
      ui.authText.textContent = 'An authorization prompt is open inside the Discord app. Click Authorize to link Xenon Edge.';
      steps.innerHTML = ''; scan.hidden = false;
    } else {
      ui.authIcon.innerHTML = X.icon('link');
      ui.authTitle.textContent = 'Link your Discord';
      ui.authText.innerHTML = /^(hs|vs)$/.test(slot())
        ? 'Open <code>http://localhost:47850</code> on this PC and press <b>Connect Discord</b>.'
        : X.esc((state.user ? 'Signed in to Discord as ' + state.user.name + '. ' : '') + 'One-time setup on this PC:');
      steps.innerHTML =
        '<li>Open <code>http://localhost:47850</code> in a browser</li>' +
        (state.clientSecretSet ? '' : '<li>Paste your app\'s <b>Client secret</b></li>') +
        '<li>Press <b>Connect Discord</b> and approve in Discord</li>';
      scan.hidden = true;
      if (state.error && state.error !== 'Discord is not running') steps.innerHTML += '<li class="err">' + X.esc(state.error) + '</li>';
    }
  }

  function renderVoice() {
    var v = state.voice, ch = v.channel, s = v.settings || {};
    var $ = function (id) { return ui.voice.querySelector(id); };
    ui.voice.classList.toggle('in-voice', !!ch);
    ui.voice.classList.toggle('compact', X.bool('compactVoice', false) || slot() === 'hs' || slot() === 'vs');
    $('#vGuild').innerHTML = ch ? X.icon('server') + ' ' + X.esc(ch.guildName || 'Voice') : X.icon('volume') + ' Voice';
    $('#vName').textContent = ch ? ch.name : 'Not in a voice channel';
    var meta = [];
    if (ch) {
      meta.push('<span class="x-chip ok"><span class="pulse"></span>' + v.members.length + ' connected</span>');
      if (v.connection && v.connection.ping != null) meta.push('<span class="x-chip">' + X.icon('signal') + '<span class="num">' + Math.round(v.connection.ping) + ' ms</span></span>');
    } else if (state.authenticated) {
      meta.push('<span class="x-sub">Pick a voice channel under Servers to join</span>');
    }
    $('#vMeta').innerHTML = meta.join('');

    var mute = !!s.mute, deaf = !!s.deaf;
    var bm = $('#btnMute'), bd = $('#btnDeaf'), bl = $('#btnLeave');
    bm.className = 'x-btn round ctl' + (mute ? ' danger active' : '');
    bm.innerHTML = X.icon(mute ? 'micOff' : 'mic');
    bd.className = 'x-btn round ctl' + (deaf ? ' danger active' : '');
    bd.innerHTML = X.icon(deaf ? 'headphonesOff' : 'headphones');
    bl.className = 'x-btn round ctl ' + (ch ? 'leave' : 'join');
    bl.innerHTML = X.icon(ch ? 'phoneOff' : 'server');
    bl.setAttribute('aria-label', ch ? 'Disconnect' : 'Browse servers');

    renderMembers();

    if (s.inputVolume != null) { ui.rIn.set(s.inputVolume); $('#vIn').textContent = s.inputVolume + '%'; }
    if (s.outputVolume != null) { ui.rOut.set(Math.round(s.outputVolume / 2)); $('#vOut').textContent = s.outputVolume + '%'; }
    $('#rIn').classList.toggle('muted', mute);
    $('#rOut').classList.toggle('muted', deaf);
  }

  function renderMembers() {
    var box = ui.voice.querySelector('#vMembers');
    var members = (state.voice.members || []).slice().sort(function (a, b) {
      return (b.isMe ? 1 : 0) - (a.isMe ? 1 : 0) || a.name.localeCompare(b.name);
    });
    if (!state.voice.channel) {
      box.innerHTML = '<div class="members-empty">' + X.icon('headphones') + '<span>Mute and deafen work anywhere in Discord.</span></div>';
      return;
    }
    var compact = ui.voice.classList.contains('compact');
    var max = compact ? (X.size.tall ? 5 : 8) : 24;
    var shown = members.slice(0, max);
    box.innerHTML = '';
    box.className = 'members' + (compact ? ' strip' : ' grid');
    shown.forEach(function (m) {
      var el = X.el('div', 'member' + (speaking[m.id] ? ' speaking' : '') + (m.isMe ? ' me' : ''));
      el.dataset.id = m.id;
      var badges = '';
      if (m.deaf) badges = '<span class="mbadge bad">' + X.icon('headphonesOff') + '</span>';
      else if (m.mute || m.localMute) badges = '<span class="mbadge bad">' + X.icon('micOff') + '</span>';
      el.innerHTML = '<div class="avatar-wrap">' + avatarHtml(m) + badges + '</div>' +
        '<div class="mname">' + X.esc(m.name) + '</div>' +
        (m.volume !== 100 && !m.isMe ? '<div class="mvol num">' + m.volume + '%</div>' : '');
      if (!m.isMe) {
        X.longPress(el, function () { openMember(m.id); });
        X.tap(el, function () { if (!compact) openMember(m.id); });
      }
      box.appendChild(el);
    });
    if (members.length > max) box.appendChild(X.el('div', 'member more', '<div class="avatar-wrap"><div class="x-avatar more-av num">+' + (members.length - max) + '</div></div>'));
  }

  function renderMessages() {
    var list = ui.messages.querySelector('#mList');
    var n = state.notifications;
    var cnt = ui.messages.querySelector('#mCount');
    cnt.hidden = !n.unread; cnt.textContent = n.unread;
    if (!n.items.length) {
      list.innerHTML = '<div class="x-empty"><div>' + X.icon('message') + '<div>No new messages</div><div class="x-sub">Discord notifications show up here</div></div></div>';
      return;
    }
    var preview = X.bool('messagePreview', true);
    list.innerHTML = '';
    n.items.forEach(function (m, i) {
      var row = X.el('div', 'x-row selectable msg' + (i < n.unread ? ' unread' : ''));
      row.innerHTML = avatarHtml({ avatar: m.avatar, name: m.author }) +
        '<div class="grow"><div class="msg-top"><span class="msg-title">' + X.esc(m.title) + '</span><span class="msg-time">' + X.esc(X.fmt.ago(m.time)) + '</span></div>' +
        '<div class="msg-body">' + (preview ? X.esc(m.body || '') : '<i>New message</i>') + '</div></div>';
      X.tap(row, function () {
        if (!m.channelId) return;
        api('/text/select', { channelId: m.channelId }).then(function () { X.toast('Opened in Discord', 'ok'); markRead(); }, fail);
      });
      list.appendChild(row);
    });
  }

  var STATUS_LABEL = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', streaming: 'Streaming' };
  function renderFriends() {
    var list = ui.friends.querySelector('#fList'), f = state.friends;
    ui.friends.querySelector('#fCount').textContent = f.available ? (f.online.length + ' / ' + f.total) : '';
    if (!f.available) {
      list.innerHTML = '<div class="x-empty"><div>' + X.icon('users') + '<div>Friends list unavailable</div><div class="x-sub wrap">' + X.esc(f.reason || '') + '</div></div></div>';
      return;
    }
    if (!f.online.length) { list.innerHTML = '<div class="x-empty"><div>' + X.icon('moon') + '<div>Nobody online right now</div></div></div>'; return; }
    list.innerHTML = '';
    f.online.forEach(function (fr) {
      var row = X.el('div', 'x-row friend');
      row.innerHTML = '<div class="avatar-wrap">' + avatarHtml(fr) + '<span class="status-dot st-' + fr.status + '"></span></div>' +
        '<div class="grow"><div class="msg-title">' + X.esc(fr.name) + '</div><div class="x-sub">' + X.esc(fr.activity ? 'Playing ' + fr.activity : (STATUS_LABEL[fr.status] || fr.status)) + '</div></div>';
      list.appendChild(row);
    });
  }

  function renderServers() {
    var body = ui.servers.querySelector('#sBody');
    var back = ui.servers.querySelector('#sBack'), title = ui.servers.querySelector('#sTitle');
    if (!browse.guild) {
      back.hidden = true;
      title.innerHTML = X.icon('server') + ' Servers';
      var guilds = state.guilds || [];
      if (!guilds.length) { body.innerHTML = '<div class="x-empty"><div>' + X.icon('server') + '<div>' + (state.authenticated ? 'No servers' : 'Link Discord to browse servers') + '</div></div></div>'; return; }
      body.className = 'x-list servers-body guilds';
      body.innerHTML = '';
      guilds.forEach(function (g) {
        var el = X.el('button', 'guild');
        var inVoice = state.voice.channel && state.voice.channel.guildId === g.id;
        el.innerHTML = '<div class="guild-icon' + (inVoice ? ' live' : '') + '"' + (g.icon ? ' style="background-image:url(\'' + img(g.icon) + '\')"' : '') + '>' + (g.icon ? '' : X.esc(initials(g.name))) + '</div><div class="guild-name">' + X.esc(g.name) + '</div>';
        X.tap(el, function () { openGuild(g); });
        body.appendChild(el);
      });
      return;
    }
    back.hidden = false;
    title.innerHTML = '<span class="guild-title">' + X.esc(browse.guild.name) + '</span>';
    body.className = 'x-list servers-body channels';
    if (browse.loading) { body.innerHTML = '<div class="x-empty"><div class="x-scan"></div></div>'; return; }
    var chans = browse.channels || [];
    if (!chans.length) { body.innerHTML = '<div class="x-empty">No channels you can see</div>'; return; }
    body.innerHTML = '';
    var voiceCh = chans.filter(function (c) { return c.kind === 'voice'; });
    var textCh = chans.filter(function (c) { return c.kind === 'text'; });
    function section(label, items) {
      if (!items.length) return;
      body.appendChild(X.el('div', 'chan-section x-label', label));
      items.forEach(function (c) {
        var active = state.voice.channel && state.voice.channel.id === c.id;
        var row = X.el('div', 'x-row selectable chan' + (active ? ' selected' : ''));
        row.innerHTML = '<span class="chan-ico">' + X.icon(c.kind === 'voice' ? 'volume' : 'hash') + '</span><span class="grow chan-name">' + X.esc(c.name) + '</span>' +
          (c.kind === 'voice' ? (active ? '<span class="x-chip ok">Connected</span>' : '<span class="chan-action">Join</span>') : '<span class="chan-action">' + X.icon('external') + '</span>');
        X.tap(row, function () {
          if (c.kind === 'voice') {
            if (active) return;
            X.toast('Joining ' + c.name + '...');
            api('/voice/join', { channelId: c.id }).then(function () { X.toast('Joined ' + c.name, 'ok'); }, fail);
          } else {
            api('/text/select', { channelId: c.id }).then(function () { X.toast('Opened #' + c.name + ' in Discord', 'ok'); }, fail);
          }
        });
        body.appendChild(row);
      });
    }
    section('Voice channels', voiceCh);
    section('Text channels', textCh);
  }

  function openGuild(g) {
    browse.guild = g; browse.loading = true; browse.channels = null;
    renderServers();
    api('/channels/' + g.id).then(function (r) { browse.channels = r.channels; }, fail).then(function () { browse.loading = false; renderServers(); });
  }

  // ------------------------------------------------------------------ member popover
  var popUser = null;
  function openMember(id) {
    var m = (state.voice.members || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    popUser = id;
    var pop = ui.pop;
    pop.querySelector('#popAvatar').outerHTML = avatarHtml(m).replace('class="x-avatar ', 'id="popAvatar" class="x-avatar ');
    pop.querySelector('#popName').textContent = m.name;
    pop.querySelector('#popSub').textContent = m.username ? '@' + m.username : '';
    updatePop(m);
    pop.hidden = false;
    requestAnimationFrame(function () { pop.classList.add('show'); });
  }
  function updatePop(m) {
    var pop = ui.pop;
    pop.querySelector('#popVol').textContent = m.volume + '%';
    ui.popRange.set(Math.round(m.volume / 2));
    var b = pop.querySelector('#popMute');
    b.className = 'x-btn' + (m.localMute ? ' danger active' : '');
    b.innerHTML = X.icon(m.localMute ? 'volumeX' : 'volume') + '<span>' + (m.localMute ? 'Unmute' : 'Mute for me') + '</span>';
  }
  function closePop() { ui.pop.classList.remove('show'); setTimeout(function () { ui.pop.hidden = true; }, 200); popUser = null; }

  function initPop() {
    ui.pop = X.$('#memberPop');
    ui.pop.querySelector('#popClose').innerHTML = X.icon('x');
    X.tap(ui.pop.querySelector('#popClose'), closePop);
    ui.pop.addEventListener('pointerdown', function (e) { if (e.target === ui.pop) closePop(); });
    ui.popRange = X.range(ui.pop.querySelector('#popRange'), function (v, final) {
      ui.pop.querySelector('#popVol').textContent = (v * 2) + '%';
      if (popUser && (final || v % 5 === 0)) api('/voice/user', { userId: popUser, volume: v * 2 }).catch(final ? fail : function () {});
    });
    X.tap(ui.pop.querySelector('#popMute'), function () {
      var m = (state.voice.members || []).filter(function (x) { return x.id === popUser; })[0];
      if (m) api('/voice/user', { userId: popUser, mute: !m.localMute }).catch(fail);
    });
    X.tap(ui.pop.querySelector('#popReset'), function () { if (popUser) api('/voice/user', { userId: popUser, volume: 100, mute: false }).catch(fail); });
  }

  // ------------------------------------------------------------------ live updates
  function setState(s) {
    state = s;
    speaking = {};
    (s.speaking || []).forEach(function (id) { speaking[id] = true; });
    render();
    if (popUser) {
      var m = (s.voice.members || []).filter(function (x) { return x.id === popUser; })[0];
      if (m) updatePop(m); else closePop();
    }
  }
  function onSpeaking(ev) {
    if (ev.speaking) speaking[ev.userId] = true; else delete speaking[ev.userId];
    var el = ui.voice.querySelector('.member[data-id="' + ev.userId + '"]');
    if (el) el.classList.toggle('speaking', !!ev.speaking);
  }

  // ------------------------------------------------------------------ demo data (?demo=1)
  function demoState() {
    var members = [
      { id: '1', name: 'bogdan', username: 'bogdan', isMe: true, mute: false, deaf: false, volume: 100 },
      { id: '2', name: 'Nyx', username: 'nyx', mute: false, deaf: false, volume: 100 },
      { id: '3', name: 'Kestrel', username: 'kestrel', mute: true, deaf: false, volume: 80 },
      { id: '4', name: 'Orion Vale', username: 'orion', mute: false, deaf: false, volume: 130 },
      { id: '5', name: 'Mika', username: 'mika', mute: false, deaf: true, volume: 100 },
      { id: '6', name: 'Juniper', username: 'juni', mute: false, deaf: false, volume: 100 },
    ];
    var now = Date.now();
    return {
      pipe: true, authenticated: true, authorizing: false, clientSecretSet: true,
      user: { id: '1', name: 'bogdan', username: 'bogdan' },
      voice: {
        channel: { id: 'v1', name: 'Late Night Ranked', guildId: 'g1', guildName: 'Night Owls' },
        members: members, settings: { mute: false, deaf: false, inputVolume: 82, outputVolume: 110 },
        connection: { state: 'VOICE_CONNECTED', ping: 23 },
      },
      notifications: {
        unread: 3, items: [
          { id: 'm1', channelId: 't1', title: 'Nyx (#general, Night Owls)', author: 'Nyx', body: 'queue up in 5? I have the new map downloaded', time: new Date(now - 60000).toISOString() },
          { id: 'm2', channelId: 't2', title: 'Orion Vale', author: 'Orion Vale', body: 'sent the clip, that last round was insane', time: new Date(now - 7 * 60000).toISOString() },
          { id: 'm3', channelId: 't3', title: 'Kestrel (#builds, Forge)', author: 'Kestrel', body: 'new loadout spreadsheet is pinned', time: new Date(now - 32 * 60000).toISOString() },
          { id: 'm4', channelId: 't4', title: 'Mika', author: 'Mika', body: 'gg everyone', time: new Date(now - 3 * 3600000).toISOString() },
        ],
      },
      friends: {
        available: true, total: 42, online: [
          { id: '2', name: 'Nyx', status: 'online', activity: 'Valorant' },
          { id: '4', name: 'Orion Vale', status: 'online', activity: 'Spotify' },
          { id: '7', name: 'Sable', status: 'dnd', activity: 'Visual Studio Code' },
          { id: '8', name: 'Ember', status: 'idle', activity: null },
          { id: '9', name: 'Vesper', status: 'online', activity: 'Counter-Strike 2' },
        ],
      },
      guilds: [
        { id: 'g1', name: 'Night Owls' }, { id: 'g2', name: 'Forge Builders' }, { id: 'g3', name: 'Pixel Arcade' },
        { id: 'g4', name: 'Synth Lab' }, { id: 'g5', name: 'Homelab' }, { id: 'g6', name: 'Edge Devs' },
      ],
      speaking: ['2'],
    };
  }
  function demoAction(path, body) {
    var s = state;
    if (path === '/voice/mute') s.voice.settings.mute = !s.voice.settings.mute;
    else if (path === '/voice/deaf') s.voice.settings.deaf = !s.voice.settings.deaf;
    else if (path === '/voice/settings') { if (body.inputVolume != null) s.voice.settings.inputVolume = body.inputVolume; if (body.outputVolume != null) s.voice.settings.outputVolume = body.outputVolume; }
    else if (path === '/voice/leave') { s.voice.channel = null; s.voice.members = []; }
    else if (path === '/notifications/clear') { s.notifications = { unread: 0, items: [] }; }
    else if (path === '/notifications/read') { s.notifications.unread = 0; }
    else if (path.indexOf('/channels/') === 0) {
      return new Promise(function (r) { setTimeout(function () { r({ channels: [
        { id: 'c1', name: 'Lobby', kind: 'voice' }, { id: 'v1', name: 'Late Night Ranked', kind: 'voice' }, { id: 'c3', name: 'AFK', kind: 'voice' },
        { id: 'c4', name: 'general', kind: 'text' }, { id: 'c5', name: 'clips', kind: 'text' }, { id: 'c6', name: 'lfg', kind: 'text' },
      ] }); }, 300); });
    }
    else if (path === '/voice/user') {
      var m = s.voice.members.filter(function (x) { return x.id === body.userId; })[0];
      if (m) { if (body.volume != null) m.volume = body.volume; if (body.mute != null) m.localMute = body.mute; }
    }
    setTimeout(function () { setState(s); }, 30);
    return Promise.resolve({ ok: true });
  }

  // ------------------------------------------------------------------ boot
  X.init({ companion: DEMO ? 'none' : 'required', offlineHint: 'Discord controls run through the companion service on this PC.' });
  ui.layout = X.$('#layout');
  ui.connChip = X.$('#connChip');
  ui.meChip = X.$('#meChip');
  ui.unreadChip = X.$('#unreadChip');
  ui.authOverlay = X.$('#authOverlay');
  ui.authIcon = X.$('#authIcon'); ui.authTitle = X.$('#authTitle'); ui.authText = X.$('#authText');
  ui.authSteps = X.$('#authSteps'); ui.authScan = X.$('#authScan');
  buildPanels();
  initPop();
  applyLayout();
  X.onResize(function () { applyLayout(); render(); });
  X.onSettings(function () { applyLayout(); render(); });
  X.tap(ui.unreadChip, function () { if (tabList().indexOf('messages') >= 0) { activeTab = 'messages'; renderTabs(); } markRead(); });

  if (DEMO) {
    setState(demoState());
    // animate speaking indicators for the design preview
    var order = ['2', '4', '6', '2', '1', '4'];
    var i = 0;
    setInterval(function () {
      Object.keys(speaking).forEach(function (id) { onSpeaking({ userId: id, speaking: false }); });
      onSpeaking({ userId: order[i++ % order.length], speaking: true });
      if (i % 3 === 0) onSpeaking({ userId: '6', speaking: true });
    }, 900);
  } else {
    X.stream('/api/discord/events', {
      state: setState,
      speaking: onSpeaking,
      notification: function (n) {
        if (!slot().match(/hs|vs/)) return;
        X.toast(n.author + ': ' + (X.bool('messagePreview', true) ? n.body : 'New message'));
      },
    });
  }
})();
