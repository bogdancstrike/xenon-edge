// Xenon-Edge: interface language (English by default, Romanian).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The interface is written in English. With another language chosen, text on
// screen is swapped for its translation as it appears: every text node and the
// title, placeholder and aria-label attributes, matched on the whole English
// text (exact strings), or by a pattern for text with numbers or names in it.
// Anything without a translation stays English. Switching back restores the
// English each node had. Dates and times that widgets format with the default
// locale follow the language too.
(function (root) {
  const I18N = root.I18N = root.I18N || {};
  const DICTS = { ro: () => root.I18N_RO };
  const LOCALES = { en: undefined, ro: 'ro-RO' };
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const SKIP = 'script,style,code,pre,textarea,.mono,.no-i18n,[contenteditable]';

  I18N.LANGS = [['en', 'English'], ['ro', 'Română']];
  I18N.lang = 'en';
  let strings = null;   // English -> translation, for the language in use
  let patterns = [];    // [RegExp, replacement]
  let observer = null;

  // The translation of one piece of text, or null when there is none.
  function lookup(text) {
    if (!strings) return null;
    const key = text.replace(/\s+/g, ' ').trim();
    if (!key || !/[A-Za-z]/.test(key)) return null;
    let out = Object.prototype.hasOwnProperty.call(strings, key) ? strings[key] : null;
    if (out == null) {
      for (const [re, rep] of patterns) {
        if (re.test(key)) { out = key.replace(re, rep); break; }
      }
    }
    if (out == null) return null;
    // Keep the spacing around the text as it was.
    const lead = /^\s*/.exec(text)[0];
    const trail = /\s*$/.exec(text)[0];
    return lead + out + trail;
  }
  I18N.t = function t(text) { return lookup(String(text)) ?? String(text); };

  function doText(node) {
    const p = node.parentElement;
    if (!p || p.closest(SKIP)) return;
    // A node keeps its English (node.__en) so switching back can restore it.
    if (node.__done === node.data) return;
    const en = node.__done !== undefined && node.__en !== undefined && node.data === node.__done ? node.__en : node.data;
    node.__en = en;
    const tr = lookup(en);
    const next = tr ?? en;
    node.__done = next;
    if (node.data !== next) node.data = next;
  }
  function doAttrs(el) {
    if (el.closest && el.closest(SKIP)) return;
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a);
      const key = `__en_${a}`;
      const done = `__done_${a}`;
      if (el[done] === v) continue;
      el[key] = v;
      const tr = lookup(v);
      el[done] = tr ?? v;
      if (tr != null && tr !== v) el.setAttribute(a, tr);
    }
  }
  function walk(rootEl) {
    if (!rootEl) return;
    if (rootEl.nodeType === 3) { doText(rootEl); return; }
    if (rootEl.nodeType !== 1 && rootEl.nodeType !== 11) return;
    if (rootEl.nodeType === 1) doAttrs(rootEl);
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) (n.nodeType === 3 ? doText(n) : doAttrs(n));
  }
  // Back to English: every node that was changed gets its English again.
  function restore(rootEl) {
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        if (n.__en !== undefined && n.data === n.__done) n.data = n.__en;
        n.__done = undefined;
      } else {
        for (const a of ATTRS) {
          if (n[`__en_${a}`] !== undefined && n.getAttribute(a) === n[`__done_${a}`]) n.setAttribute(a, n[`__en_${a}`]);
          n[`__done_${a}`] = undefined;
        }
      }
    }
  }

  function observe() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver((list) => {
      if (!strings) return;
      for (const m of list) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else for (const n of m.addedNodes) walk(n);
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // Dates and times formatted with the default locale follow the language.
  const D = Date.prototype;
  for (const fn of ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']) {
    const orig = D[fn];
    if (orig.__i18n) continue;
    const wrapped = function (locale, opts) {
      const dflt = locale === undefined || (Array.isArray(locale) && !locale.length);
      return orig.call(this, dflt && LOCALES[I18N.lang] ? LOCALES[I18N.lang] : locale, opts);
    };
    wrapped.__i18n = true;
    D[fn] = wrapped;
  }
  I18N.locale = () => LOCALES[I18N.lang] || undefined;

  // Sets the language ('en' or 'ro'); unknown ones mean English.
  // Previews in frames (the page editor, thumbnails) switch with this window.
  function frames(lang) {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    for (const f of document.querySelectorAll('iframe')) {
      try { if (f.contentWindow && f.contentWindow.I18N) f.contentWindow.I18N.setLang(lang); } catch { /* sandboxed plugin */ }
    }
  }
  I18N.setLang = function setLang(lang) {
    const next = DICTS[lang] && DICTS[lang]() ? lang : 'en';
    frames(next);
    if (next === I18N.lang && (next === 'en' || strings)) return;
    I18N.lang = next;
    document.documentElement.lang = next;
    if (next === 'en') {
      strings = null; patterns = [];
      if (document.body) restore(document.body);
      return;
    }
    const d = DICTS[next]();
    strings = d.strings || {};
    patterns = (d.patterns || []).map(([re, rep]) => [re instanceof RegExp ? re : new RegExp(re), rep]);
    observe();
    if (document.body) walk(document.body);
    else document.addEventListener('DOMContentLoaded', () => walk(document.body), { once: true });
  };
})(typeof window !== 'undefined' ? window : globalThis);
