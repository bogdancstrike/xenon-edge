// Xenon-Edge: switch the panel's page by the app in front.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Rules live in the app prefs (pageRulesOn, pageRulesBack, pageRules). The
// agent's activity tracker reports every focus change ('activity' events,
// current { key, name, wmClass }). When the app in front matches a rule the
// panel moves to that rule's page; when it no longer matches, it goes back to
// the page it was on before, if asked to. A page the user picks by hand while
// a rule holds the panel ends that rule's hold, so the app never fights them.
'use strict';

const norm = (s) => String(s || '').trim().toLowerCase();

// First enabled rule whose text is found in the app's window class, key or
// name. Rules without a page or text never match.
function matchRule(rules, cur) {
  if (!cur || !Array.isArray(rules)) return null;
  const hay = [cur.wmClass, cur.key, cur.name].map(norm).filter(Boolean);
  if (!hay.length) return null;
  for (const r of rules) {
    if (!r || r.on === false || !r.page) continue;
    const want = norm(r.app);
    if (want && hay.some((h) => h === want || h.includes(want))) return r;
  }
  return null;
}

function create({ rpc, prefs, log = () => {}, delayMs = 700, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let active = '';      // the panel's page now
  let pageIds = null;   // pages that exist (null = not known yet)
  let held = null;      // { page, before, rule } while a rule holds the panel
  let pendingCur = null, timer = null;
  let focus = '', manual = '';
  const events = [];
  function record(reason, page) {
    events.unshift({ at: Date.now(), reason, page });
    events.length = Math.min(events.length, 20);
  }
  let last = { app: '', rule: null };

  function noteDoc(doc) {
    if (!doc) return;
    if (Array.isArray(doc.pages)) pageIds = new Set(doc.pages.map((p) => p && p.id).filter(Boolean));
    if (typeof doc.active === 'string') {
      active = doc.active;
      // Picked by hand while a rule held the panel: the rule lets go.
      if (held && active !== held.page) {
        manual = focus;
        held = null;
        record('Manual selection', active);
      }
    }
  }
  const go = (id) => {
    if (!id || id === active || (pageIds && !pageIds.has(id))) return Promise.resolve(false);
    return rpc('pages.activate', { id }).then((doc) => { noteDoc(doc); return true; })
      .catch((e) => { log(`page rules: ${e.message || e}`); return false; });
  };

  async function apply(cur) {
    const p = prefs();
    if (!p.pageRulesOn || p.pageRulesPauseUntil > Date.now()) { held = null; return; }
    if (!cur || cur.locked) return;
    if (!cur.key && !cur.wmClass && !cur.name) return;   // nothing in front: no opinion
    focus = JSON.stringify([cur.key || cur.wmClass || cur.name, cur.sinceMs || 0]);
    if (manual === focus) return;
    manual = '';
    const rule = matchRule((p.pageRules || []).filter(r => r && (!pageIds || pageIds.has(r.page))), cur);
    last = { app: cur.name || cur.wmClass || cur.key || '', rule };
    if (rule) {
      if (held && held.page === rule.page) return;
      const before = held ? held.before : active;
      // Mark the hold before switching, so the 'pages' event that follows
      // is recognised as ours and not taken for the user's own pick.
      held = { page: rule.page, before, rule };
      if (!(await go(rule.page)) && active !== rule.page) held = null;
      else record('App rule', rule.page);
      return;
    }
    if (held) {
      const back = p.pageRulesBack && held.before && held.before !== held.page ? held.before : '';
      held = null;
      if (back && await go(back)) record('Return', back);
    }
  }

  return {
    // An 'activity' event: wait for focus to settle (Alt+Tab passes through
    // several windows), then decide.
    onActivity(snapshot) {
      const cur = snapshot && snapshot.current;
      if (!cur) return;
      pendingCur = cur;
      if (timer) clearTimer(timer);
      timer = setTimer(() => { timer = null; const c = pendingCur; pendingCur = null; apply(c); }, delayMs);
    },
    onPages: noteDoc,
    // Rules changed or were turned off: let go of the panel.
    reset() {
      if (timer) clearTimer(timer);
      timer = null;
      pendingCur = null;
      held = null;
      manual = '';
      last = { app: '', rule: null };
    },
    status() { return { active, manual: !!manual, events: events.slice(), held: held ? { page: held.page, before: held.before, app: held.rule.app } : null, last: { app: last.app, page: last.rule ? last.rule.page : '' } }; },
    _apply: apply,
  };
}

module.exports = { create, matchRule };
