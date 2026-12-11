// Xenon-Edge Pet: life around the desk. The pet as a desk buddy (water,
// stretch, eye breaks, Pomodoro) and the moments of the day and the year
// (greetings, weekends, holidays, its birthday, days together).
// Runs in the pet window; `cast` is the running cast (one pet or a duo).
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const P = root.EdgePet = root.EdgePet || {};
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const MIN = 60000;

  P.BUDDY_DEFAULTS = { water: 0, stretch: 0, eyes: 0, pomodoro: false, work: 25, rest: 5, moments: true, quietStart: 22, quietEnd: 8 };

  const LINES = {
    water: ['Water break! 💧', 'Sip sip! Drink some water 💧', 'Hydrate, human! 💧', 'Your glass is lonely 💧'],
    stretch: ['Stretch time! 🙆', 'Stand up and stretch with me!', 'Shoulders down, back straight 🧘', 'Roll your neck… slowly… 🙆'],
    eyes: ['Look far away for 20 seconds 👀', 'Eye break! Blink a few times 👀', 'Rest your eyes a moment 👀'],
    focus: ['Focus time! I\'ll be quiet 🤫', 'Let\'s get it done 💪', 'Deep work mode 🎧'],
    rest: ['Break time! Get up, move a bit ☕', 'Pomodoro done! Stretch 🙆', 'Good work! Five minutes off ☕'],
    back: ['Back to it! 💪', 'Break\'s over, let\'s go!', 'Ready? Focus! 🎯'],
  };
  const FX = { water: 'e:💧', stretch: 'e:🙆', eyes: 'e:👀', focus: 'e:🎯', rest: 'e:☕', back: 'e:💪' };
  const EMOTE = { water: 'happy', stretch: 'dance', eyes: 'look', focus: 'sit', rest: 'happy', back: 'happy' };

  P.createLife = function createLife(cast, getCfg, opts = {}) {
    let timers = {}, pomo = null, stopped = false, tick = 0;
    const now = () => Date.now();
    const cfg = () => ({ ...P.BUDDY_DEFAULTS, ...((getCfg() || {}).buddy || {}) });
    const awake = () => cast.engines().filter((e) => { const w = e.where(); return !w.asleep && !w.hidden && !w.held; });
    const quiet = () => { const c = cfg(), h = new Date().getHours(); return c.quietStart > c.quietEnd ? (h >= c.quietStart || h < c.quietEnd) : (h >= c.quietStart && h < c.quietEnd); };
    function announce(kind, text, o = {}) {
      const list = awake();
      const e = list.length ? pick(list) : cast.engines()[0];
      if (!e) return;
      if (e.where().asleep) e.command('wake');
      setTimeout(() => {
        e.command('emote', o.emote || EMOTE[kind] || 'happy');
        e.command('line', text || pick(LINES[kind] || ['!']));
        if (o.fx !== false) e.command('fx', { kind: o.fx || FX[kind] || 'e:✨', n: o.n || 3, gap: 160, fy: 0.1 });
      }, e.where().asleep ? 1600 : 0);
      if (opts.onEvent) opts.onEvent(kind, text);
    }
    P.lifeAnnounce = announce;

    // ---- desk buddy reminders
    function schedule() {
      const c = cfg();
      for (const k of ['water', 'stretch', 'eyes']) {
        const every = Math.max(0, Number(c[k]) || 0);
        if (!every) { delete timers[k]; continue; }
        if (!timers[k] || timers[k].every !== every) timers[k] = { every, at: now() + every * MIN };
      }
      if (c.pomodoro && !pomo) { pomo = { phase: 'work', at: now() + c.work * MIN }; announce('focus'); }
      if (!c.pomodoro) pomo = null;
    }
    function check() {
      if (stopped) return;
      const c = cfg(), t = now();
      for (const [k, r] of Object.entries(timers)) {
        if (t >= r.at) { r.at = t + r.every * MIN; if (!quiet()) announce(k); }
      }
      if (pomo && t >= pomo.at) {
        if (pomo.phase === 'work') { pomo = { phase: 'rest', at: t + c.rest * MIN }; announce('rest', null, { n: 5 }); }
        else { pomo = { phase: 'work', at: t + c.work * MIN }; announce('back'); }
      }
      if (c.moments && ++tick % 6 === 0) moments();
    }

    // ---- moments of the day and the year (each once per day)
    const seen = (key) => {
      const day = new Date().toDateString();
      let store = {};
      try { store = JSON.parse(localStorage.getItem('pet-moments') || '{}'); } catch { store = {}; }
      if (store[key] === day) return true;
      store[key] = day;
      try { localStorage.setItem('pet-moments', JSON.stringify(store)); } catch { /* full */ }
      return false;
    };
    function moments() {
      const d = new Date(), h = d.getHours(), m = d.getMinutes(), mo = d.getMonth() + 1, day = d.getDate(), wd = d.getDay();
      const once = (key, kind, text, o) => { if (!seen(key)) announce(kind, text, o); };
      if (h >= 6 && h < 11) once('morning', 'hello', pick(['Good morning! ☀️', 'Morning! Coffee first? ☕', 'Rise and shine ☀️']), { fx: 'e:☀️', emote: 'happy' });
      if (h >= 12 && h < 14) once('lunch', 'hello', pick(['Lunch time! 🍜', 'Did you eat? 🥪', 'Food break! 🍕']), { fx: 'e:🍜' });
      if (h >= 1 && h < 4 && !quiet()) once('late', 'hello', pick(['It\'s really late… bed? 🌙', 'Go to sleep, I\'ll guard the desk 🌙']), { fx: 'e:🌙', emote: 'look' });
      if (wd === 5 && h >= 17) once('weekend', 'hello', pick(['Weekend!! 🎉', 'It\'s Friday! 🎉', 'Freedom! Weekend! 🎉']), { fx: 'e:🎉', n: 6, emote: 'dance' });
      if (wd === 1 && h >= 8 && h < 12) once('monday', 'hello', pick(['Monday… we got this 💪', 'New week, new bugs 🐛']), { fx: 'e:💪' });
      if (mo === 12 && day >= 24 && day <= 26) once('xmas', 'hello', 'Merry Christmas! 🎄', { fx: 'e:🎄', n: 6, emote: 'dance' });
      if (mo === 12 && day >= 1 && day <= 31 && m % 20 === 0) announce('snow', 'Snow! ❄️', { fx: 'e:❄️', n: 10, emote: 'look' });
      if (mo === 12 && day === 31 && h === 23 && m >= 59) once('nye', 'hello', 'Ten… nine… eight… 🎆', { fx: 'e:🎆', n: 6 });
      if (mo === 1 && day === 1 && h < 2) once('newyear', 'hello', 'HAPPY NEW YEAR! 🎆🥂', { fx: 'e:🎆', n: 10, emote: 'dance' });
      if (mo === 10 && day === 31) once('halloween', 'hello', 'Boo! 🎃', { fx: 'e:🎃', n: 5, emote: 'surprised' });
      if (mo === 2 && day === 14) once('valentine', 'hello', 'Happy Valentine\'s! ❤️', { fx: 'heart', n: 8, emote: 'love' });
      if (mo === 3 && day === 1) once('martisor', 'hello', 'Happy Mărțișor! 🌸', { fx: 'e:🌸', n: 6, emote: 'happy' });
      const st = cast.state ? cast.state() : null;
      const born = st && st.stats && st.stats.born;
      if (born) {
        const b = new Date(born), days = Math.floor((now() - born) / 86400000);
        if (days >= 365 && b.getMonth() + 1 === mo && b.getDate() === day) once('birthday', 'hello', `It's my birthday! ${Math.floor(days / 365)} year${days >= 730 ? 's' : ''} together 🎂`, { fx: 'e:🎂', n: 6, emote: 'dance' });
        for (const n of [7, 30, 100, 200, 500, 1000]) if (days === n) once(`days${n}`, 'hello', `We've been together ${n} days! 🥳`, { fx: 'e:🥳', n: 6, emote: 'love' });
      }
    }

    schedule();
    const iv = setInterval(check, 10000);
    return {
      configure: schedule,
      pomodoro: () => (pomo ? { phase: pomo.phase, left: Math.max(0, pomo.at - now()) } : null),
      test: (kind) => announce(kind),
      stop() { stopped = true; clearInterval(iv); },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
