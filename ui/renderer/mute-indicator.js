// Xenon-Edge panel: the microphone-muted indicator. While the default
// microphone is muted the panel says so on every page: a red pill at the top
// ('pill'), or a banner across the panel ('full'). Muting flashes a big
// MUTED for a moment either way. Tapping the indicator unmutes.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  let mode = 'pill', muted = false, name = '', el = null, flashEl = null, flashTimer = 0, known = false, busy = false;

  function build() {
    if (el) return;
    el = document.createElement('button');
    el.id = 'mute-indicator';
    el.type = 'button';
    el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy || !root.edgeline) return;
      busy = true;
      el.classList.add('working');
      root.edgeline.call('audio.setMute', { target: 'input', muted: false })
        .catch(() => {}).then(() => { busy = false; el.classList.remove('working'); });
    });
    flashEl = document.createElement('div');
    flashEl.id = 'mute-flash';
    flashEl.setAttribute('aria-hidden', 'true');
    document.body.append(el, flashEl);
  }
  function draw() {
    build();
    const on = mode !== 'off' && muted;
    el.className = `mi-${mode}${on ? ' show' : ''}`;
    el.replaceChildren();
    const ic = document.createElement('i'); ic.className = 'fa-solid fa-microphone-slash'; ic.setAttribute('aria-hidden', 'true');
    const t = document.createElement('b'); t.textContent = 'Microphone muted';
    el.append(ic, t);
    if (mode === 'full' && name) { const s = document.createElement('span'); s.textContent = name; el.append(s); }
    const tap = document.createElement('em'); tap.textContent = 'Tap to unmute'; el.append(tap);
    el.setAttribute('aria-label', on ? 'Microphone muted. Tap to unmute.' : '');
    el.tabIndex = on ? 0 : -1;
  }
  function flash() {
    if (mode === 'off' || document.body.classList.contains('reduce-motion')) return;
    flashEl.replaceChildren();
    const ic = document.createElement('i'); ic.className = 'fa-solid fa-microphone-slash';
    const t = document.createElement('b'); t.textContent = 'MUTED';
    flashEl.append(ic, t);
    flashEl.classList.remove('show'); void flashEl.offsetWidth; flashEl.classList.add('show');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => flashEl.classList.remove('show'), 1400);
  }

  root.MuteIndicator = {
    // Whether the panel should watch the audio domain for us.
    wants: () => mode !== 'off',
    setMode(m) { const was = mode; mode = ['off', 'pill', 'full'].includes(m) ? m : 'pill'; draw(); return was !== mode; },
    update(audio) {
      const input = audio && audio.input;
      if (!input || !input.id) { if (muted) { muted = false; draw(); } return; }
      const now = !!input.muted;
      name = input.name || '';
      // The first state seen is not a change: no flash at start-up.
      if (known && now && !muted) { build(); flash(); }
      known = true;
      if (now !== muted) { muted = now; draw(); } else if (mode === 'full') draw();
    },
    _state: () => ({ mode, muted, name }),
  };
})(window);
