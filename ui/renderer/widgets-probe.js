// Xenon-Edge widgets (widgets-probe). SPDX-License-Identifier: GPL-3.0-or-later
//
// Your own data on a tile. API value: one number (or word) from any JSON or
// plain-text address, with a label, a unit, warning lines and a sparkline of
// what it read since the panel started. API list: rows from a JSON array.
// Prometheus: a PromQL query as a big value with its history, and every
// series when the query returns several. The address may be on this
// computer or the home network (Home Assistant, Grafana, a NAS, a router, a
// homelab); feeds-probe.js reads it, with any token from the tile's Headers.
// Previews show sample values marked SAMPLE.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, head, state } = K;
  const put = (parent, child) => { parent.append(child); return child; };

  const EVERY = { key: 'every', label: 'Refresh every', type: 'select', default: '30',
    options: [['10', '10 seconds'], ['30', '30 seconds'], ['60', 'Minute'], ['300', '5 minutes'], ['900', '15 minutes'], ['3600', 'Hour']] };
  const HEADERS = { key: 'headers', label: 'Headers, one "Name: value" per line (e.g. Authorization: Bearer …). Sent only to this address.', type: 'textarea', default: '' };
  const DECIMALS = { key: 'decimals', label: 'Decimals', type: 'select', default: 'auto', options: [['auto', 'Automatic'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']] };
  const LINES = [
    { key: 'op', label: 'Warn when the value is', type: 'select', default: 'above', options: [['above', 'Above the lines'], ['below', 'Below the lines']] },
    { key: 'warn', label: 'Warning line (empty for none)', type: 'text', default: '' },
    { key: 'hot', label: 'Critical line (empty for none)', type: 'text', default: '' },
  ];

  const num = (v) => (String(v).trim() === '' ? NaN : Number(v));
  function fmt(v, decimals) {
    if (typeof v !== 'number') return String(v);
    if (decimals !== 'auto') return v.toLocaleString(undefined, { minimumFractionDigits: Number(decimals), maximumFractionDigits: Number(decimals) });
    const a = Math.abs(v);
    if (a >= 1e9) return `${(v / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
    if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
    if (a >= 1e4) return Math.round(v).toLocaleString();
    return String(Math.round(v * (a >= 100 ? 10 : a >= 1 ? 100 : 1000)) / (a >= 100 ? 10 : a >= 1 ? 100 : 1000));
  }
  function tone(v, p) {
    if (typeof v !== 'number') return '';
    const below = p.op === 'below';
    const past = (line) => Number.isFinite(line) && (below ? v < line : v > line);
    if (past(num(p.hot))) return 'hot';
    if (past(num(p.warn))) return 'warn';
    return '';
  }
  // The last values this tile read (kept while the panel runs), one per answer.
  function remember(id, f) {
    const s = state(`probe:${id}`, { vals: [], at: 0 });
    if (f && f.ok && f.at && f.at !== s.at && typeof f.value === 'number') {
      s.at = f.at;
      s.vals.push(f.value);
      if (s.vals.length > 120) s.vals.shift();
    }
    return s.vals;
  }
  const ttl = (p) => Math.max(10, Number(p.every) || 30);
  const sampleTag = () => h('span', 'pb-sample', 'SAMPLE');
  function setup(c, what, how) {
    c.classList.add('pb-setup');
    add(c, add(h('div', 'pb-setup-in'), h('i', 'fa-solid fa-plug-circle-plus pb-setup-ic'), h('div', 'pb-setup-t', what), h('div', 'pb-setup-s', how)));
  }
  function sparkline(c, vals, cls) {
    if (vals.length < 2) return;
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = hi - lo || 1;
    put(c, h('div', `pb-spark${cls ? ` ${cls}` : ''}`)).append(K.spark(vals.map((v) => ((v - lo) / span) * 90 + 5), 'pb', 100, true));
  }

  // ------------------------------------------------------------ API value

  W.define({
    id: 'api-value', name: 'API value', category: 'dev', icon: 'fa-solid fa-code',
    desc: 'One number or word from any JSON or text address (Home Assistant, a NAS, a homelab, a public API), with lines that turn it amber or red.',
    size: { min: [2, 1], def: [4, 2], max: [10, 6] },
    props: [
      { key: 'url', label: 'Address (https://…, or http:// on this computer or your network)', type: 'text', default: '' },
      { key: 'path', label: 'Path to the value in the JSON (e.g. data.temp, items[0].price, list.length); empty for plain text', type: 'text', default: '' },
      { key: 'regex', label: 'For plain text: a pattern whose first group is the value (optional)', type: 'text', default: '' },
      { key: 'label', label: 'Label', type: 'text', default: '' },
      { key: 'unit', label: 'Unit (shown after the value)', type: 'text', default: '' },
      DECIMALS, ...LINES, EVERY, HEADERS,
      { key: 'graph', label: 'Show a sparkline', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const p = ctx.props;
      const { preview, tile } = ctx;
      c.classList.add('w-api-value');
      let f;
      let sample = false;
      if (!String(p.url || '').trim()) {
        if (!preview) return setup(c, 'Show a value from any API', 'Add an address and a path in this tile\'s settings: a JSON field, or a number in a plain-text page.');
        sample = true;
      }
      if (!sample) {
        f = ctx.extra && ctx.extra.feed ? ctx.extra.feed('probe_value', { url: p.url, path: p.path, regex: p.regex, headers: p.headers, _ttlSec: ttl(p) }) : null;
        if (!f && preview) sample = true;
        else if (!f) return K.skeleton(c, 2);
        else if (!f.ok) { if (!preview) return K.failed(c, p.label || 'API value', f.error, ctx.extra.feedRetry ? () => ctx.extra.feedRetry('probe_value', { url: p.url, path: p.path, regex: p.regex, headers: p.headers, _ttlSec: ttl(p) }) : null); sample = true; }
      }
      if (sample) f = { ok: true, kind: 'number', value: 21.7, host: 'home.lan', at: 0, ms: 38 };
      const vals = sample ? [20.1, 20.4, 20.9, 21.3, 21.1, 21.6, 22.2, 21.9, 21.4, 21.7] : remember(tile.id, f);
      const v = f.kind === 'bool' ? (f.value ? 'Yes' : 'No') : f.value;
      const t = tone(f.value, p);
      if (t) c.classList.add(`pb-${t}`);
      const top = put(c, head(p.label || 'API value', null));
      if (sample) top.append(sampleTag());
      else top.append(h('span', 'meta', f.host || ''));
      const big = put(c, h('div', `pb-big${f.kind === 'text' ? ' text' : ''}`));
      const txt = `${typeof v === 'number' ? fmt(v, p.decimals) : v}`;
      const line = put(big, h('span', 'pb-line'));
      put(line, h('span', 'pb-v', txt));
      if (p.unit && f.kind === 'number') put(line, h('span', 'pb-u', ` ${String(p.unit).slice(0, 12)}`));
      K.fitText(big, `${txt}${p.unit ? ` ${p.unit}` : ''}`, tile, { max: 400, cw: 0.56, lh: 1.05, fill: 0.9, minusH: p.graph && f.kind === 'number' && vals.length > 1 ? 40 : 0 });
      const H = tile.px ? tile.px.height : tile.h * 54;
      if (f.kind === 'number' && vals.length > 1 && H > 110) {
        const prev = vals[vals.length - 2];
        const d = f.value - prev;
        if (d) put(c, h('div', `pb-delta ${d > 0 ? 'up' : 'down'}`, `${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d), p.decimals)}${p.unit ? ` ${p.unit}` : ''} since the last reading`));
      }
      if (p.graph && f.kind === 'number' && H > 150) sparkline(c, vals, t);
    },
  });

  // ------------------------------------------------------------ API list

  W.define({
    id: 'api-list', name: 'API list', category: 'dev', icon: 'fa-solid fa-table-list',
    desc: 'Rows from a JSON list at any address: pick the list and up to four fields per row (open issues, devices, jobs, prices).',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'url', label: 'Address (https://…, or http:// on this computer or your network)', type: 'text', default: '' },
      { key: 'path', label: 'Path to the list in the JSON (e.g. data.items); empty if the answer is the list', type: 'text', default: '' },
      { key: 'fields', label: 'Fields per row, comma separated (e.g. name, state, user.login); empty picks the first three', type: 'text', default: '' },
      { key: 'label', label: 'Label', type: 'text', default: '' },
      EVERY, HEADERS,
    ],
    render(c, ctx) {
      const p = ctx.props;
      const { preview, tile } = ctx;
      c.classList.add('w-api-list');
      let f;
      let sample = false;
      const params = { url: p.url, path: p.path, fields: p.fields, headers: p.headers, _ttlSec: ttl(p) };
      if (!String(p.url || '').trim()) {
        if (!preview) return setup(c, 'Rows from any API', 'Add an address, the path to a list and the fields to show in this tile\'s settings.');
        sample = true;
      } else {
        f = ctx.extra && ctx.extra.feed ? ctx.extra.feed('probe_list', params) : null;
        if (!f && preview) sample = true;
        else if (!f) return K.skeleton(c, 4);
        else if (!f.ok) { if (!preview) return K.failed(c, p.label || 'API list', f.error, ctx.extra.feedRetry ? () => ctx.extra.feedRetry('probe_list', params) : null); sample = true; }
      }
      if (sample) {
        f = { ok: true, fields: ['name', 'state', 'updated'], total: 7, host: 'ci.lan', rows: [
          ['api-gateway', 'passing', '2 min ago'], ['billing', 'failing', '9 min ago'], ['web', 'passing', '14 min ago'], ['search', 'running', 'now'],
          ['auth', 'passing', '1 h ago'], ['mailer', 'passing', '3 h ago'], ['etl', 'queued', '—']] };
      }
      const top = put(c, head(p.label || 'API list', null));
      top.append(sample ? sampleTag() : h('span', 'meta', `${f.total} item${f.total === 1 ? '' : 's'}`));
      if (!f.rows.length) { put(c, h('div', 'pb-empty', 'The list is empty')); return; }
      const H = tile.px ? tile.px.height : tile.h * 54;
      const showHead = H > 170 && f.fields.length > 1;
      const fit = Math.max(1, Math.floor((H - (showHead ? 90 : 62)) / 34));
      const rows = f.rows.slice(0, fit);
      const tbl = put(c, h('div', `pb-table cols-${f.fields.length}`));
      tbl.style.setProperty('--cols', String(f.fields.length));
      tbl.style.setProperty('--n', String(rows.length + (showHead ? 1 : 0)));
      if (showHead) { const hr = put(tbl, h('div', 'pb-tr pb-th')); for (const name of f.fields) put(hr, h('span', null, name)); }
      const good = /^(ok|up|pass(ed|ing)?|success(ful)?|healthy|online|running|active|true|open)$/i;
      const bad = /^(fail(ed|ing|ure)?|error|down|offline|critical|unhealthy|false|closed|dead)$/i;
      for (const r of rows) {
        const tr = put(tbl, h('div', 'pb-tr'));
        r.forEach((cell, i) => { const sp = put(tr, h('span', i === 0 ? 'first' : null, cell || '—')); if (i && good.test(cell)) sp.classList.add('good'); if (i && bad.test(cell)) sp.classList.add('bad'); });
      }
      if (f.rows.length > rows.length && H > 120) put(c, h('div', 'pb-more', `+${f.total - rows.length} more`));
    },
  });

  // ------------------------------------------------------------ Prometheus

  W.define({
    id: 'prom-value', name: 'Prometheus', category: 'dev', icon: 'fa-solid fa-fire',
    desc: 'A PromQL query from your Prometheus (or VictoriaMetrics, Thanos, Mimir) as a big value with its history; several series become a ranked list.',
    size: { min: [3, 1], def: [5, 2], max: [16, 6] },
    props: [
      { key: 'server', label: 'Server address (e.g. http://192.168.1.10:9090)', type: 'text', default: '' },
      { key: 'query', label: 'PromQL query (e.g. 100 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))*100)', type: 'textarea', default: '' },
      { key: 'label', label: 'Label', type: 'text', default: '' },
      { key: 'unit', label: 'Unit', type: 'text', default: '' },
      { key: 'minutes', label: 'History', type: 'select', default: '60', options: [['0', 'None'], ['15', '15 minutes'], ['60', 'Hour'], ['360', '6 hours'], ['1440', 'Day']] },
      DECIMALS, ...LINES, EVERY, HEADERS,
    ],
    render(c, ctx) {
      const p = ctx.props;
      const { preview, tile } = ctx;
      c.classList.add('w-prom-value');
      let f;
      let sample = false;
      const params = { server: p.server, query: p.query, minutes: p.minutes, headers: p.headers, _ttlSec: ttl(p) };
      if (!String(p.server || '').trim() || !String(p.query || '').trim()) {
        if (!preview) return setup(c, 'Graph a Prometheus query', 'Add your server\'s address and a PromQL query in this tile\'s settings.');
        sample = true;
      } else {
        f = ctx.extra && ctx.extra.feed ? ctx.extra.feed('probe_prom', params) : null;
        if (!f && preview) sample = true;
        else if (!f) return K.skeleton(c, 2);
        else if (!f.ok) { if (!preview) return K.failed(c, p.label || 'Prometheus', f.error, ctx.extra.feedRetry ? () => ctx.extra.feedRetry('probe_prom', params) : null); sample = true; }
      }
      if (sample) {
        f = { ok: true, host: 'prometheus.lan:9090', total: 4, series: [
          { label: 'node_load1 {instance=nas:9100}', value: 1.84 }, { label: 'node_load1 {instance=pi:9100}', value: 0.42 },
          { label: 'node_load1 {instance=router:9100}', value: 0.11 }, { label: 'node_load1 {instance=desk:9100}', value: 2.6 }],
          history: [1.1, 1.3, 1.2, 1.6, 2.0, 1.9, 1.7, 1.5, 1.8, 2.1, 1.9, 1.84] };
      }
      const top = put(c, head(p.label || 'Prometheus', null));
      top.append(sample ? sampleTag() : h('span', 'meta', f.host));
      if (!f.series.length) { put(c, h('div', 'pb-empty', 'The query returned no data')); return; }
      const H = tile.px ? tile.px.height : tile.h * 54;
      const W0 = tile.px ? tile.px.width : tile.w * 77;
      const main = f.series[0];
      const t = tone(main.value, p);
      if (t) c.classList.add(`pb-${t}`);
      const many = f.series.length > 1;
      const listRoom = many && (W0 > 520 || H > 260);
      const body = put(c, h('div', `pb-prom${listRoom ? ' with-list' : ''}${W0 > 520 && listRoom ? ' side' : ''}`));
      const left = put(body, h('div', 'pb-prom-main'));
      const big = put(left, h('div', 'pb-big'));
      const txt = fmt(main.value, p.decimals);
      const line = put(big, h('span', 'pb-line'));
      put(line, h('span', 'pb-v', txt));
      if (p.unit) put(line, h('span', 'pb-u', ` ${String(p.unit).slice(0, 12)}`));
      if (many && H > 120) put(left, h('div', 'pb-series', main.label));
      K.fitText(big, `${txt}${p.unit ? ` ${p.unit}` : ''}`, tile, { max: 400, cw: 0.56, lh: 1.05, fill: listRoom ? 0.45 : 0.85, minusH: (f.history || []).length > 1 ? 40 : 0 });
      if ((f.history || []).length > 1 && H > 150) sparkline(left, f.history, t);
      if (listRoom) {
        const rows = f.series.slice(1);
        const fit = Math.max(1, Math.floor((W0 > 520 ? H - 70 : H * 0.45) / 32));
        const l = put(body, h('div', 'pb-plist'));
        l.style.setProperty('--n', String(Math.min(fit, rows.length)));
        const top1 = Math.max(...f.series.map((s) => Math.abs(s.value))) || 1;
        for (const s of rows.slice(0, fit)) {
          const r = put(l, h('div', `pb-pr${tone(s.value, p) ? ` ${tone(s.value, p)}` : ''}`));
          put(r, h('span', 'l', s.label));
          put(r, h('span', 'v', `${fmt(s.value, p.decimals)}${p.unit ? ` ${p.unit}` : ''}`));
          const bar = put(r, h('i', 'b'));
          bar.style.width = `${Math.max(2, (Math.abs(s.value) / top1) * 100).toFixed(1)}%`;
        }
      }
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
