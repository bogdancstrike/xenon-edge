// Claude API list prices in USD per million tokens (Anthropic first-party rates, Nov 2026).
// cacheWrite5m = 1.25x input, cacheWrite1h = 2x input. Cache-read rates follow the published
// per-model numbers where they differ from the usual 0.1x. Override any entry in config.json
// under "ai-agents" -> "pricing"; keys are model-id prefixes (longest match wins).
function p(input, output, cacheRead) {
  return { input, output, cacheWrite5m: input * 1.25, cacheWrite1h: input * 2, cacheRead: cacheRead ?? input * 0.1 };
}

export const DEFAULT_PRICING = {
  'claude-fable-5-2': p(8, 40, 0.2),
  'claude-mythos-5-2': p(8, 40, 0.2),
  'claude-fable-5-1': p(10, 50),
  'claude-mythos-5-1': p(10, 50),
  'claude-fable-5': p(10, 50),
  'claude-opus-5-5': p(4, 20, 0.2),
  'claude-opus-5': p(5, 25),
  'claude-opus-4-8': p(5, 25),
  'claude-opus-4-7': p(5, 25),
  'claude-opus-4-6': p(5, 25),
  'claude-opus-4-5': p(5, 25),
  'claude-opus-4-1': p(15, 75),
  'claude-opus-4': p(15, 75),
  'claude-sonnet-5-5': p(2, 10, 0.1),
  'claude-sonnet-5': p(2, 10),
  'claude-sonnet-4-6': p(3, 15),
  'claude-sonnet-4-5': p(3, 15),
  'claude-sonnet-4': p(3, 15),
  'claude-haiku-5-5': p(0.1, 0.5),
  'claude-haiku-4-5': p(1, 5),
  'claude-3-5-haiku': p(0.8, 4),
  default: p(4, 20, 0.2),
};

const cache = new Map();
function lookup(pricing, model) {
  const id = String(model || '').toLowerCase().replace(/^(us\.|global\.|eu\.)?anthropic\./, '').replace(/@.*$/, '');
  const ck = id + '|' + Object.keys(pricing).length;
  if (cache.has(ck)) return cache.get(ck);
  let best = null, bestLen = -1;
  for (const k of Object.keys(pricing)) {
    if (k !== 'default' && id.startsWith(k) && k.length > bestLen) { best = pricing[k]; bestLen = k.length; }
  }
  const out = best || pricing.default || DEFAULT_PRICING.default;
  cache.set(ck, out);
  return out;
}

// t = { input, output, cacheWrite, cacheRead, cw1h (portion of cacheWrite at 1h TTL, or null) }
export function claudePrice(pricing, model, t) {
  const pr = lookup(pricing || DEFAULT_PRICING, model);
  const cw1h = t.cw1h == null ? 0 : Math.min(t.cw1h, t.cacheWrite);
  const cw5m = t.cacheWrite - cw1h;
  return (t.input * pr.input + t.output * pr.output + cw5m * pr.cacheWrite5m + cw1h * pr.cacheWrite1h + t.cacheRead * pr.cacheRead) / 1e6;
}
