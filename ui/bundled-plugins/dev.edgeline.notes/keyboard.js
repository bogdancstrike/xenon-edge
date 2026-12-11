// Notes & Tasks: a touch keyboard for the panel, which has no keyboard
// focus of its own. TouchKeys.create({ layout, onKey, onDone, sound })
// returns { el, setLayout(name) }. onKey receives a character, or one of
// 'Backspace', 'Enter', 'ArrowLeft', 'ArrowRight'.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

(function () {
  const LAYOUTS = {
    qwerty: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    qwertz: ['qwertzuiop', 'asdfghjkl', 'yxcvbnm'],
    azerty: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
  };
  const SYMBOLS = ['1234567890', '-/:;()$&@"', '.,?!\'%*+='];
  const SYMBOLS2 = ['[]{}#^_\\|~', '<>€£¥•…«»', '.,?!\'`°§='];
  // Held for a moment, these offer their accented forms (Romanian first).
  const ALTS = {
    a: 'ăâàáäãå', i: 'îíìïı', s: 'șşśš', t: 'țţ', e: 'éèêëę', o: 'óòôöõø', u: 'úùûü',
    c: 'çćč', n: 'ñń', z: 'žźż', l: 'ł', y: 'ÿý', '-': '–—', '.': '…', '?': '¿', '!': '¡',
  };
  const HOLD_MS = 420;

  function create(opts) {
    const o = Object.assign({ layout: 'qwerty', onKey() {}, onDone() {}, sound: false }, opts || {});
    const el = document.createElement('div');
    el.className = 'kbd';
    let page = 'abc';       // abc | sym | sym2
    let shift = 1;          // 0 off, 1 next letter, 2 locked (caps)
    let lastShiftTap = 0;
    let audio = null;

    const click = () => {
      if (!o.sound) return;
      try {
        audio = audio || new AudioContext();
        const g = audio.createGain(); const osc = audio.createOscillator();
        osc.type = 'square'; osc.frequency.value = 1800;
        g.gain.setValueAtTime(0.03, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.03);
        osc.connect(g); g.connect(audio.destination); osc.start(); osc.stop(audio.currentTime + 0.035);
      } catch { /* no audio: fine */ }
    };

    const emit = (k) => {
      click();
      if (k.length === 1 && page === 'abc' && shift) k = k.toUpperCase();
      o.onKey(k);
      if (k.length === 1 && shift === 1 && page === 'abc') { shift = 0; draw(); }
    };

    function key(label, cls, onPress, opt) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'key' + (cls ? ' ' + cls : '');
      b.innerHTML = label;
      let timer = null, popup = null, repeat = null;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('down');
        if (opt && opt.repeat) {
          onPress();
          repeat = setTimeout(function tick() { onPress(); repeat = setTimeout(tick, 70); }, 450);
          return;
        }
        if (opt && opt.alts) {
          timer = setTimeout(() => { timer = null; popup = showAlts(b, opt.alts); }, HOLD_MS);
        }
      });
      const end = (e, cancel) => {
        b.classList.remove('down');
        if (repeat) { clearTimeout(repeat); repeat = null; return; }
        if (opt && opt.repeat) return;
        if (timer) { clearTimeout(timer); timer = null; }
        if (popup) {
          const hit = !cancel && e && document.elementFromPoint(e.clientX, e.clientY);
          const ch = hit && hit.dataset && hit.dataset.alt;
          popup.remove(); popup = null;
          if (ch) { click(); o.onKey(shift && page === 'abc' ? ch.toUpperCase() : ch); if (shift === 1) { shift = 0; draw(); } }
          return;
        }
        if (!cancel) onPress();
      };
      b.addEventListener('pointerup', (e) => end(e, false));
      b.addEventListener('pointerleave', (e) => { if (!popup) { if (timer) { clearTimeout(timer); timer = null; } if (repeat) { clearTimeout(repeat); repeat = null; } b.classList.remove('down'); } });
      b.addEventListener('pointercancel', (e) => end(e, true));
      return b;
    }

    // The accents for a held key, in a strip above it. The finger slides onto
    // one and lifts; the key's own pointerup picks what is under the finger.
    function showAlts(b, alts) {
      const r = b.getBoundingClientRect();
      const p = document.createElement('div');
      p.className = 'kbd-alts';
      for (const ch of alts) {
        const s = document.createElement('span');
        s.dataset.alt = ch;
        s.textContent = shift && page === 'abc' ? ch.toUpperCase() : ch;
        p.append(s);
      }
      document.body.append(p);
      const w = p.offsetWidth;
      p.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
      p.style.top = Math.max(4, r.top - p.offsetHeight - 8) + 'px';
      // Any pointer movement over the strip highlights the letter under it.
      p.addEventListener('pointerover', (e) => { for (const s of p.children) s.classList.toggle('on', s === e.target); });
      document.addEventListener('pointermove', function mv(e) {
        if (!p.isConnected) { document.removeEventListener('pointermove', mv); return; }
        const t = document.elementFromPoint(e.clientX, e.clientY);
        for (const s of p.children) s.classList.toggle('on', s === t);
      });
      return p;
    }

    const svg = (d) => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
    const ICON = {
      back: svg('M21 5H8l-6 7 6 7h13zM17 9l-6 6M11 9l6 6'),
      shift: svg('M12 4l8 8h-4v7H8v-7H4z'),
      caps: svg('M12 4l8 8h-4v4H8v-4H4zM8 20h8'),
      enter: svg('M20 5v7a3 3 0 0 1-3 3H5M9 11l-4 4 4 4'),
      left: svg('M15 18l-6-6 6-6'),
      right: svg('M9 18l6-6-6-6'),
    };

    function draw() {
      el.textContent = '';
      const rows = page === 'abc' ? (LAYOUTS[o.layout] || LAYOUTS.qwerty) : page === 'sym' ? SYMBOLS : SYMBOLS2;
      rows.forEach((chars, i) => {
        const row = document.createElement('div');
        row.className = 'krow';
        if (i === 2) {
          if (page === 'abc') {
            row.append(key(shift === 2 ? ICON.caps : ICON.shift, 'mod wide' + (shift ? ' on' : ''), () => {
              const now = Date.now();
              shift = shift ? (shift === 1 && now - lastShiftTap < 350 ? 2 : 0) : 1;
              lastShiftTap = now;
              draw();
            }));
          } else {
            row.append(key(page === 'sym' ? '#+=' : '123', 'mod wide', () => { page = page === 'sym' ? 'sym2' : 'sym'; draw(); }));
          }
        }
        for (const ch of chars) {
          const shown = page === 'abc' && shift ? ch.toUpperCase() : ch;
          const label = shown.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;');
          row.append(key(label, '', () => emit(ch), ALTS[ch] ? { alts: ALTS[ch] } : null));
        }
        if (i === 2) row.append(key(ICON.back, 'mod wide', () => { click(); o.onKey('Backspace'); }, { repeat: true }));
        el.append(row);
      });
      const last = document.createElement('div');
      last.className = 'krow';
      last.append(
        key(page === 'abc' ? '?123' : 'ABC', 'mod wide', () => { page = page === 'abc' ? 'sym' : 'abc'; draw(); }),
        key(ICON.left, 'mod', () => { click(); o.onKey('ArrowLeft'); }, { repeat: true }),
        key(',', '', () => emit(',')),
        key('space', 'space mod', () => emit(' ')),
        key('.', '', () => emit('.'), { alts: ALTS['.'] }),
        key(ICON.right, 'mod', () => { click(); o.onKey('ArrowRight'); }, { repeat: true }),
        key(ICON.enter, 'mod wide', () => { click(); o.onKey('Enter'); }),
        key('Done', 'done', () => { click(); o.onDone(); }),
      );
      el.append(last);
    }

    draw();
    return {
      el,
      setLayout(name) { if (LAYOUTS[name] && name !== o.layout) { o.layout = name; draw(); } },
      setSound(on) { o.sound = !!on; },
      // Capitalise the next letter (start of a field or sentence).
      autoShift(on) { if (shift !== 2 && !!shift !== !!on) { shift = on ? 1 : 0; draw(); } },
    };
  }

  window.TouchKeys = { create, LAYOUTS, ALTS };
}());
