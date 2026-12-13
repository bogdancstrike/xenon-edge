// System Pulse: an example EdgeLine plugin. Everything it needs comes from
// window.edgeline: settings (props), live data (subscribe) and its own storage.
'use strict';

const rings = document.getElementById('rings');
const spark = document.getElementById('spark');
const C = 2 * Math.PI * 42;
let props = {};
let history = [];
let last = null;

function ring(id, label) {
  const d = document.createElement('div');
  d.className = 'ring';
  d.id = id;
  d.innerHTML = `<svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="42" fill="none" stroke-width="9"/>
    <circle class="bar" cx="50" cy="50" r="42" fill="none" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><div class="val"><b>--</b><span>${label}</span></div>`;
  return d;
}

function layout() {
  rings.replaceChildren(ring('cpu', 'CPU'), ...(props.showGpu ? [ring('gpu', 'GPU')] : []), ring('ram', 'RAM'));
  document.getElementById('title').textContent = props.title || '';
  document.body.classList.toggle('no-history', !props.history);
  if (last) draw(last);
}

function setRing(id, pct) {
  const r = document.getElementById(id);
  if (!r) return;
  const ok = typeof pct === 'number' && pct >= 0;
  const bar = r.querySelector('.bar');
  bar.style.stroke = props.ringColor || 'var(--edgeline-accent)';
  bar.style.strokeDashoffset = String(C * (1 - (ok ? Math.min(100, pct) : 0) / 100));
  bar.classList.toggle('hot', ok && pct >= (props.warnAt || 85));
  r.querySelector('b').textContent = ok ? `${Math.round(pct)}%` : '--';
}

function drawSpark() {
  const w = 300;
  const h = 40;
  spark.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (history.length < 2) { spark.innerHTML = ''; return; }
  const step = w / 59;
  const pts = history.map((v, i) => Number.isFinite(v) && v >= 0
    ? `${(i * step).toFixed(1)},${(h - (v / 100) * (h - 2) - 1).toFixed(1)}` : '').join('|');
  const color = props.ringColor || 'var(--edgeline-accent)';
  spark.replaceChildren();
  for (const segment of pts.split(/\|{2,}/)) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', segment.replaceAll('|', ' '));
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', '1.6');
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    spark.append(line);
  }
}

function draw(s) {
  last = s;
  setRing('cpu', s.cpuLoadPct);
  setRing('gpu', s.gpuOk ? s.gpuUtilPct : -1);
  setRing('ram', s.ramPct);
  document.getElementById('host').textContent = [s.hostName, props.showGpu && (s.gpuName || 'GPU unavailable')].filter(Boolean).join(' · ');
}

edgeline.ready(async () => {
  // Keep the last minute across restarts (per tile).
  history = (await edgeline.storage.get('history').catch(() => null)) || [];
  edgeline.onProps((p) => { props = p; layout(); drawSpark(); });
  edgeline.subscribe('sensors', (s) => {
    draw(s);
    history.push(Number.isFinite(s.cpuLoadPct) && s.cpuLoadPct >= 0 ? s.cpuLoadPct : null);
    if (history.length > 60) history.shift();
    drawSpark();
  });
  setInterval(() => edgeline.storage.set('history', history).catch(() => {}), 15000);
});
