// EdgeLine UI: the Auto brightness card (Picture page).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The schedule lives in the agent (AutoBrightness), which keeps running with
// this window closed. The card edits it and draws the day's curve with the
// same rules as core/BrightnessSchedule.cpp: each value holds until the next
// point comes near, then ramps linearly into it over rampMin minutes.
'use strict';

function abParse(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return -1;
  const h = +m[1], mi = +m[2];
  return h <= 23 && mi <= 59 ? h * 60 + mi : -1;
}

function abFormat(minute) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

// Mirrors brightness::percentAt. points: [{time:"HH:MM", percent}].
function abPercentAt(points, rampMin, minute) {
  const day = 1440;
  const wrap = (m) => ((m % day) + day) % day;
  const byMin = new Map();
  for (const p of points) {
    const m = abParse(p.time);
    if (m >= 0) byMin.set(m, Math.min(100, Math.max(0, p.percent | 0)));
  }
  const pts = [...byMin.entries()].sort((a, b) => a[0] - b[0]);
  if (!pts.length) return -1;
  if (pts.length === 1) return pts[0][1];
  minute = wrap(minute);
  let cur = pts.length - 1;
  pts.forEach(([m], i) => { if (m <= minute) cur = i; });
  const nxt = (cur + 1) % pts.length;
  const gap = wrap(pts[nxt][0] - pts[cur][0]);
  const ramp = Math.min(Math.max(0, Math.min(240, rampMin | 0)), gap);
  const since = wrap(minute - pts[cur][0]);
  const start = gap - ramp;
  if (ramp <= 0 || since < start) return pts[cur][1];
  return Math.round(pts[cur][1] + ((since - start) / ramp) * (pts[nxt][1] - pts[cur][1]));
}

function abDuration(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

if (typeof document !== 'undefined') {
  // eslint-disable-next-line no-var
  var abUi = { draft: null, error: '' };

  const abSend = async (patch) => {
    abUi.error = '';
    try {
      state.autoBrightness = await api.call('autoBrightness.set', patch);
      abUi.draft = null;
    } catch (err) {
      abUi.error = err.message || String(err);
    }
    render();
  };

  const abCurve = (points, rampMin) => {
    const NS = 'http://www.w3.org/2000/svg';
    const W = 280, H = 56;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 14}`);
    svg.style.cssText = 'width:100%;height:auto;display:block';
    const xy = (m, p) => [(m / 1440) * W, H - (p / 100) * (H - 4) - 2];
    let d = '';
    for (let m = 0; m <= 1440; m += 10) {
      const [x, y] = xy(m, abPercentAt(points, rampMin, m % 1440));
      d += `${m ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    const area = document.createElementNS(NS, 'path');
    area.setAttribute('d', `${d}L${W},${H}L0,${H}Z`);
    area.style.cssText = 'fill:var(--accent);opacity:.14';
    const line = document.createElementNS(NS, 'path');
    line.setAttribute('d', d);
    line.style.cssText = 'fill:none;stroke:var(--accent);stroke-width:1.6';
    svg.append(area, line);
    // Now marker and hour ticks.
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const [nx, ny] = xy(nowMin, abPercentAt(points, rampMin, nowMin));
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', nx); dot.setAttribute('cy', ny); dot.setAttribute('r', 3.2);
    dot.style.cssText = 'fill:var(--text)';
    svg.append(dot);
    for (const h of [0, 6, 12, 18, 24]) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', Math.min(W - 10, Math.max(0, (h / 24) * W - (h ? 6 : 0))));
      t.setAttribute('y', H + 12);
      t.textContent = String(h).padStart(2, '0');
      t.style.cssText = 'fill:var(--text5);font-size:9px;font-family:var(--mono, monospace)';
      svg.append(t);
    }
    return svg;
  };

  // eslint-disable-next-line no-var, no-unused-vars
  var autoBrightnessCard = () => {
    const ab = state.autoBrightness;
    const shell = (...kids) => el('div', { class: 'card', style: 'padding:var(--card-pad);display:flex;flex-direction:column;gap:10px' },
      el('div', { class: 'card-kicker' }, 'AMBIENT'), ...kids);
    if (!ab) {
      return shell(el('div', { class: 'card-title' }, 'Auto brightness'),
        unavailableNote(state.connected ? 'This agent has no auto brightness; update it.' : 'Waiting for the agent.'));
    }
    const pts = abUi.draft ? abUi.draft.points : ab.points;
    const ramp = abUi.draft ? abUi.draft.rampMin : ab.rampMin;
    const ddcOk = !!(state.ddc && state.ddc.ready);
    const field = 'background:var(--sunken);border:1px solid var(--border2);border-radius:8px;'
      + 'padding:4px 8px;color:var(--text);font-family:inherit;font-size:12.5px;outline:none';
    const editDraft = (fn) => {
      if (!abUi.draft) abUi.draft = { points: ab.points.map((p) => ({ ...p })), rampMin: ab.rampMin };
      fn(abUi.draft);
    };
    const commit = () => {
      const d = abUi.draft;
      if (!d) return;
      if (d.points.some((p) => abParse(p.time) < 0)) { abUi.error = 'Each time must be HH:MM.'; render(); return; }
      abSend({ points: d.points, rampMin: d.rampMin });
    };

    let status;
    if (!ab.enabled) status = 'Off. The backlight stays where you set it.';
    else if (ab.paused) {
      const until = ab.pausedUntil ? new Date(ab.pausedUntil) : null;
      status = `Paused: you changed the brightness. Resumes at ${until ? abFormat(until.getHours() * 60 + until.getMinutes()) : 'the next point'}.`;
    } else status = `Now ${ab.targetPercent} % · next point in ${abDuration(ab.nextPointInMin)}`;

    return shell(
      el('div', { style: 'display:flex;align-items:center;gap:10px' },
        el('div', { class: 'card-title' }, 'Auto brightness'),
        el('div', { class: 'card-sub', style: 'margin-left:auto' }, 'by time of day'),
        el('button', {
          class: `toggle${ab.enabled ? ' on' : ''}`,
          disabled: !state.connected,
          title: ab.enabled ? 'Turn auto brightness off' : 'Follow the schedule below',
          onclick: () => abSend({ enabled: !ab.enabled }),
        }, el('div', { class: 'knob' }))),
      el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' },
        el('div', { style: 'font-size:12.5px;color:var(--text3)' }, status),
        ab.enabled && ab.paused
          ? el('button', { class: 'chip', style: 'padding:3px 11px;font-size:12px', onclick: async () => {
              try { state.autoBrightness = await api.call('autoBrightness.resume'); } catch { /* shown next event */ }
              render();
            } }, 'Resume now')
          : null,
        ab.enabled && !ddcOk ? unavailableNote('No panel on DDC: nothing is written until it is back.') : null),
      abCurve(pts, ramp),
      el('div', { style: 'display:flex;flex-direction:column;gap:6px' },
        ...pts.map((p, i) => el('div', { style: 'display:grid;grid-template-columns:78px 1fr 40px 22px;align-items:center;gap:10px' },
          // Text, not type=time: Chromium formats that with the OS locale's
          // 12-hour clock, and in a narrow field the AM/PM was cut off.
          el('input', {
            type: 'text', value: p.time, maxlength: '5', spellcheck: 'false', class: 'mono',
            style: `${field};width:100%;text-align:center`, title: 'From this time (24-hour HH:MM)',
            onchange: (e) => {
              const v = e.target.value.trim().replace(/^(\d):/, '0$1:');
              if (abParse(v) < 0) { abUi.error = 'Use a 24-hour time such as 07:30.'; render(); return; }
              editDraft((d) => { d.points[i].time = v; }); commit();
            },
          }),
          el('input', {
            type: 'range', min: '0', max: '100', value: String(p.percent), style: 'width:100%',
            title: 'Backlight at that time',
            oninput: (e) => { e.target.parentNode.children[2].textContent = `${e.target.value}%`; },
            onchange: (e) => { editDraft((d) => { d.points[i].percent = Number(e.target.value); }); commit(); },
          }),
          el('div', { class: 'mono', style: 'font-size:12px;color:var(--text3);text-align:right' }, `${p.percent}%`),
          el('button', {
            class: 'chip', style: 'padding:0;width:22px;height:22px;border-radius:11px;font-size:11px',
            title: 'Remove this point', disabled: pts.length <= 1,
            onclick: () => { editDraft((d) => { d.points.splice(i, 1); }); commit(); },
          }, '×')))),
      el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' },
        el('button', {
          class: 'chip', style: 'padding:4px 12px;font-size:12px', disabled: pts.length >= 24,
          onclick: () => {
            editDraft((d) => {
              // Halfway between the last point and the first of the next day.
              const ms = d.points.map((x) => abParse(x.time)).filter((m) => m >= 0).sort((a, b) => a - b);
              const last = ms.length ? ms[ms.length - 1] : 720;
              const next = ms.length ? ms[0] + 1440 : 1440;
              const m = Math.round((last + next) / 2 / 15) * 15 % 1440;
              d.points.push({ time: abFormat(m), percent: abPercentAt(d.points, d.rampMin, m) });
            });
            commit();
          },
        }, '+ Add point'),
        el('div', { style: 'margin-left:auto;font-size:12px;color:var(--text4)' }, 'Fade'),
        el('select', {
          style: field,
          title: 'How long each change fades in before its time',
          onchange: (e) => { editDraft((d) => { d.rampMin = Number(e.target.value); }); commit(); },
        }, ...[0, 15, 30, 60, 90].map((m) => el('option', { value: String(m), selected: m === ramp ? 'selected' : null },
          m ? `${m} min` : 'instant'))),
        el('button', {
          class: 'chip', style: 'padding:4px 12px;font-size:12px',
          title: 'Restore the default schedule',
          onclick: () => abSend({ rampMin: 30, points: [
            { time: '07:00', percent: 80 }, { time: '18:00', percent: 60 },
            { time: '21:00', percent: 35 }, { time: '23:00', percent: 15 }] }),
        }, 'Default')),
      el('div', { style: 'font-size:11.5px;color:var(--text5)' },
        'Moving the Backlight slider pauses the schedule until its next point.'),
      abUi.error ? el('div', { class: 'banner error' }, abUi.error) : null);
  };
}

if (typeof module !== 'undefined') module.exports = { abParse, abFormat, abPercentAt, abDuration };
