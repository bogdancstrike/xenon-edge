// Minimal Prometheus text-format parser.
// Returns Map(name -> [{ labels, value }]).
export function parsePrometheus(text) {
  const out = new Map();
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const m = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{([^}]*)\})?\s+([^\s]+)/.exec(line);
    if (!m) continue;
    const value = Number(m[4]);
    if (!Number.isFinite(value)) continue;
    const labels = {};
    if (m[3]) for (const lm of m[3].matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g)) labels[lm[1]] = lm[2];
    if (!out.has(m[1])) out.set(m[1], []);
    out.get(m[1]).push({ labels, value });
  }
  return out;
}

export function sumMetric(map, name) {
  const rows = map.get(name);
  if (!rows || !rows.length) return null;
  return rows.reduce((a, r) => a + r.value, 0);
}

// First metric name that exists; sum (default) or mean of its series.
export function firstMetric(map, names, sum = false) {
  for (const n of names) {
    const rows = map.get(n);
    if (rows && rows.length) {
      const total = rows.reduce((a, r) => a + r.value, 0);
      return sum ? total : total / rows.length;
    }
  }
  return null;
}

export function labelOf(map, name, label) {
  const rows = map.get(name);
  return rows && rows[0] ? rows[0].labels[label] || null : null;
}
