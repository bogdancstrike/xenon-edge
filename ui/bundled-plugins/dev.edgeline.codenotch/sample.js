// Codenotch plugin: sample data, so looks can be tried (and screenshots taken)
// without anyone's real accounts. Times are relative to now.
// SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  window.CN_SAMPLE = function () {
    const now = Date.now() / 1000;
    const win = (id, label, fraction, hours, seconds) => ({ id, label, fraction, resetsAt: now + hours * 3600, windowSeconds: seconds });
    const auto = (on, minutes) => ({ available: true, on, via: 'resume', next: on ? now + minutes * 60 : null });
    return {
      version: 'sample', generatedAt: now, ready: true, sample: true, alerts: [],
      settings: {
        widgets: ['clock', 'date', 'weather', 'cpu', 'memory'], clock24: true, clockSeconds: false, dateStyle: 'medium',
        textContrast: 'high', weatherUnits: 'metric', weatherPlace: 'Sample city', watchThreshold: 70, criticalThreshold: 90,
        bandStyle: 'smooth', weeklyRing: 'off', quotaDisplay: 'used', forecast: false, ringOrder: 'manual', providerOrder: [],
        pollSeconds: 150, disabled: ['cursor', 'grok'],
      },
      widgets: {
        weather: { temp: 21, feels: 20, humidity: 48, wind: 9, high: 24, low: 13, sunrise: '07:05', sunset: '18:52', code: 2, text: 'Partly cloudy', symbol: 'partly', unit: 'C', windUnit: 'km/h', place: 'Sample city', status: 'ok', message: '' },
        system: { cpu: 0.23, mem: 0.41, memTotal: 32, memFree: 18.9, disk: 0.52, diskTotal: 1000, diskFree: 480 },
        cpu: { cpu: 0.23 }, memory: { mem: 0.41, memTotal: 32, memFree: 18.9 },
      },
      providers: [
        { id: 'claude', name: 'Claude', kind: 'claude', glyph: 'claude', enabled: true, detected: true, status: 'ok',
          windows: [win('session', 'Current session', 0.38, 2.6, 18000), win('weekly_all', 'All models', 0.61, 52, 604800), win('weekly_scoped', 'Opus', 0.74, 52, 604800)],
          sessions: [
            { name: 'Refactor the billing worker', detail: 'api-server', state: 'busy', since: now - 1260, key: 'claude#sample-1', autoContinue: auto(true, 14) },
            { name: 'Write release notes', detail: 'docs', state: 'waiting', since: now - 300, key: 'claude#sample-2', autoContinue: auto(false) },
          ] },
        { id: 'codex', name: 'Codex', kind: 'codex', glyph: 'openai', enabled: true, detected: true, status: 'ok',
          windows: [win('primary', '5-hour limit', 0.83, 1.2, 18000), win('secondary', 'Weekly limit', 0.47, 90, 604800)],
          sessions: [{ name: 'Fix flaky upload test', detail: 'web', state: 'busy', since: now - 610, key: 'codex#sample-3', autoContinue: auto(false) }] },
        { id: 'gemini', name: 'Antigravity', kind: 'gemini', glyph: 'antigravity', enabled: true, detected: true, status: 'ok',
          windows: [win('gemini-weekly', 'Gemini (Weekly limit)', 0.12, 120, 604800)], sessions: [] },
        { id: 'copilot', name: 'GitHub Copilot', kind: 'copilot', glyph: 'copilot', enabled: true, detected: true, status: 'stale', updatedAt: now - 1500,
          message: 'Could not reach GitHub. Showing the last reading.', windows: [win('premium', 'Premium requests', 0.95, 300, 2592000)], sessions: [] },
        { id: 'cursor', name: 'Cursor', kind: 'cursor', glyph: 'cursor', enabled: false, detected: false, status: 'disabled', windows: [], sessions: [],
          message: 'Disconnected here. The owning tool remains signed in.' },
        { id: 'grok', name: 'Grok', kind: 'grok', glyph: 'grok', enabled: false, detected: false, status: 'disabled', windows: [], sessions: [],
          message: 'Disconnected here. The owning tool remains signed in.' },
      ],
    };
  };
})();
