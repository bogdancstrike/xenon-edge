// A stand-in for the browser's document, enough to run the control window's
// page code under Node: real nodes with parents and siblings, attributes,
// listeners that bubble, keyboard focus, and a small selector engine. The
// widget rig (widget-rig.js) draws tiles and reads their text; this one is for
// tests that care which element is which after a redraw.
//
//   const { document, window, el } = require('./helpers/fake-dom')();
//
// Like the app's content security policy, it refuses a style attribute set as
// text (setAttribute('style', …)); the style object is allowed.
'use strict';

const camel = (s) => s.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const REFLECT = ['id', 'title', 'type', 'href', 'src', 'placeholder', 'name', 'role', 'lang'];

module.exports = function fakeDom() {
  // Every write, and (live*) the ones made to nodes that are in the document:
  // those are what a browser has to restyle and lay out again.
  const counts = { textWrites: 0, attrWrites: 0, inserts: 0, removes: 0, liveWrites: 0, liveNodes: 0 };
  const size = (n) => 1 + (n.childNodes || []).reduce((a, k) => a + size(k), 0);
  let document = null;

  class Node {
    constructor(type, name) { this.nodeType = type; this.nodeName = name; this.parentNode = null; this.childNodes = []; }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
    get previousSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) - 1] || null; }
    get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
    get isConnected() { for (let n = this; n; n = n.parentNode) if (n === document.documentElement) return true; return false; }
    contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
    remove() {
      const p = this.parentNode;
      if (!p) return;
      p.childNodes.splice(p.childNodes.indexOf(this), 1);
      this.parentNode = null;
      counts.removes++;
      if (p.isConnected) { counts.liveWrites++; counts.liveNodes += size(this); }
      // Like a browser: focus leaves an element that leaves the document.
      if (document.activeElement && (document.activeElement === this || this.contains(document.activeElement))) document.activeElement = document.body;
    }
    _adopt(k) {
      if (typeof k === 'string' || typeof k === 'number') k = new Text(String(k));
      // A node that is moved leaves its place first; like a browser, that
      // takes keyboard focus off it.
      if (k.parentNode) { k.remove(); counts.removes--; }
      k.parentNode = this;
      counts.inserts++;
      if (this.isConnected) { counts.liveWrites++; counts.liveNodes += size(k); }
      return k;
    }
    append(...kids) { for (const k of kids) if (k !== null && k !== undefined) this.childNodes.push(this._adopt(k)); }
    appendChild(k) { this.append(k); return k; }
    prepend(...kids) { let at = 0; for (const k of kids) if (k !== null && k !== undefined) this.childNodes.splice(at++, 0, this._adopt(k)); }
    insertBefore(k, ref) {
      const n = this._adopt(k);
      const i = ref ? this.childNodes.indexOf(ref) : -1;
      if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
      return n;
    }
    replaceChildren(...kids) { for (const c of [...this.childNodes]) c.remove(); this.append(...kids); }
    replaceWith(n) { const p = this.parentNode; if (!p) return; p.insertBefore(n, this); this.remove(); }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { if (this.nodeType === 3) { this.nodeValue = v; return; } this.replaceChildren(); if (v !== '' && v !== null && v !== undefined) this.append(String(v)); }
    walk(fn) { for (const c of this.childNodes) { fn(c); c.walk(fn); } }
  }

  class Text extends Node {
    constructor(data) { super(3, '#text'); this._data = data; }
    get data() { return this._data; }
    set data(v) { this._data = String(v); counts.textWrites++; if (this.isConnected) { counts.liveWrites++; counts.liveNodes++; } }
    get nodeValue() { return this._data; }
    set nodeValue(v) { this.data = v; }
  }

  function makeStyle(owner) {
    const st = { _props: new Map() };
    const text = () => [...st._props].map(([k, v]) => `${k}: ${v};`).join(' ');
    const sync = () => { if (st._props.size) owner._attrs.set('style', text()); else owner._attrs.delete('style'); };
    Object.defineProperty(st, 'cssText', {
      get: text,
      set(v) {
        st._props.clear();
        for (const part of String(v || '').split(';')) {
          const i = part.indexOf(':');
          if (i > 0) st._props.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
        }
        counts.attrWrites++;
        if (owner.isConnected) { counts.liveWrites++; counts.liveNodes++; }
        sync();
      },
    });
    st.setProperty = (k, v) => { st._props.set(k, String(v)); sync(); };
    st.getPropertyValue = (k) => st._props.get(k) || '';
    st.removeProperty = (k) => { st._props.delete(k); sync(); };
    return new Proxy(st, {
      get(t, k) { if (k in t || typeof k === 'symbol') return t[k]; return t._props.get(kebab(String(k))) || ''; },
      set(t, k, v) { if (k === 'cssText') { t.cssText = v; return true; } t.setProperty(kebab(String(k)), v); return true; },
    });
  }

  // ---- selectors: tag, #id, .class, [attr], [attr="v"], compounds, descendants, lists
  function parseCompound(s) {
    const c = { tag: '', id: '', classes: [], attrs: [] };
    s.replace(/\[([\w-]+)(?:([~^$*]?=)"?([^"\]]*)"?)?\]|#([\w-]+)|\.([\w-]+)|^([a-zA-Z][\w-]*|\*)/g, (_m, an, op, av, id, cls, tag) => {
      if (an) c.attrs.push([an, op || '', av]);
      else if (id) c.id = id;
      else if (cls) c.classes.push(cls);
      else if (tag && tag !== '*') c.tag = tag.toUpperCase();
      return '';
    });
    return c;
  }
  function matchCompound(e, c) {
    if (e.nodeType !== 1) return false;
    if (c.tag && e.tagName !== c.tag) return false;
    if (c.id && e.getAttribute('id') !== c.id) return false;
    for (const k of c.classes) if (!e.classList.contains(k)) return false;
    for (const [n, op, v] of c.attrs) {
      const have = e.getAttribute(n);
      if (have === null) return false;
      if (op === '=' && have !== v) return false;
      if (op === '*=' && !have.includes(v)) return false;
      if (op === '^=' && !have.startsWith(v)) return false;
    }
    return true;
  }
  function matches(e, sel) {
    return sel.split(',').some((one) => {
      const parts = one.trim().split(/\s*>\s*|\s+/).filter(Boolean).map(parseCompound);
      let n = e;
      if (!matchCompound(n, parts[parts.length - 1])) return false;
      for (let i = parts.length - 2; i >= 0; i--) {
        do { n = n.parentNode; } while (n && !(n.nodeType === 1 && matchCompound(n, parts[i])));
        if (!n) return false;
      }
      return true;
    });
  }

  class Element extends Node {
    constructor(tag) {
      super(1, String(tag).toUpperCase());
      this.tagName = this.nodeName;
      this._attrs = new Map();
      this._listeners = {};
      this.style = makeStyle(this);
      this.tabIndex = -1;
      const self = this;
      this.dataset = new Proxy({}, {
        get: (_t, k) => (typeof k === 'string' ? (self._attrs.has(`data-${kebab(k)}`) ? self._attrs.get(`data-${kebab(k)}`) : undefined) : undefined),
        set: (_t, k, v) => { self.setAttribute(`data-${kebab(k)}`, v); return true; },
        ownKeys: () => [...self._attrs.keys()].filter((k) => k.startsWith('data-')).map((k) => camel(k.slice(5))),
        getOwnPropertyDescriptor: (_t, k) => ({ enumerable: true, configurable: true, value: self._attrs.get(`data-${kebab(String(k))}`) }),
      });
    }
    get attributes() { return [...this._attrs].map(([name, value]) => ({ name, value })); }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    hasAttribute(k) { return this._attrs.has(k); }
    setAttribute(k, v) {
      if (k === 'style') throw new Error('Refused to apply inline style: setAttribute("style") is blocked by the content security policy');
      this._attrs.set(k, String(v));
      counts.attrWrites++;
      if (this.isConnected) { counts.liveWrites++; counts.liveNodes++; }
    }
    removeAttribute(k) { if (k === 'style') this.style.cssText = ''; this._attrs.delete(k); counts.attrWrites++; if (this.isConnected) { counts.liveWrites++; counts.liveNodes++; } }
    get className() { return this._attrs.get('class') || ''; }
    set className(v) { this._attrs.set('class', String(v)); }
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      const write = (l) => { if (l.join(' ') !== self.className) self.setAttribute('class', l.join(' ')); };
      return {
        add(...c) { write([...new Set([...list(), ...c])]); },
        remove(...c) { write(list().filter((x) => !c.includes(x))); },
        toggle(c, on) { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) { if (want) this.add(c); else this.remove(c); } return want; },
        contains(c) { return list().includes(c); },
      };
    }
    // Form state: the attribute until the person (or a script) changes it.
    get value() {
      if (this._value !== undefined) return this._value;
      if (this.tagName === 'SELECT') { const o = this._options()[this.selectedIndex]; return o ? (o.getAttribute('value') ?? o.textContent) : ''; }
      return this._attrs.get('value') || '';
    }
    set value(v) { this._value = String(v); }
    get checked() { return this._checked !== undefined ? this._checked : this._attrs.has('checked'); }
    set checked(v) { this._checked = !!v; }
    _options() { const out = []; this.walk((n) => { if (n.nodeType === 1 && n.tagName === 'OPTION') out.push(n); }); return out; }
    get selectedIndex() {
      if (this._selected !== undefined) return this._selected;
      const i = this._options().findIndex((o) => o.hasAttribute('selected'));
      return i < 0 ? 0 : i;
    }
    set selectedIndex(v) { this._selected = Number(v); }
    get disabled() { return this._attrs.has('disabled'); }
    set disabled(v) { if (v) this._attrs.set('disabled', ''); else this._attrs.delete('disabled'); }
    get open() { return this._attrs.has('open'); }
    get innerHTML() { return this._html || ''; }
    set innerHTML(v) { this._html = String(v); }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get childElementCount() { return this.children.length; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
    get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
    get offsetParent() { return this.isConnected ? this.parentNode : null; }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      let stopped = false;
      ev.stopPropagation = () => { stopped = true; };
      ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
      for (let n = this; n && !stopped; n = n.parentNode) {
        if (!n._listeners) continue;
        ev.currentTarget = n;
        for (const fn of [...(n._listeners[ev.type] || [])]) fn.call(n, ev);
        if (ev.bubbles === false) break;
      }
      return !ev.defaultPrevented;
    }
    click() { if (!this.disabled) this.dispatchEvent({ type: 'click', detail: 1 }); }
    focus() { if (this.isConnected && !this.disabled) document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = document.body; }
    matches(sel) { return matches(this, sel); }
    closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; this.walk((n) => { if (n.nodeType === 1 && matches(n, sel)) out.push(n); }); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20, x: 0, y: 0 }; }
    scrollIntoView() {}
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
    showModal() {}
    close() {}
  }
  for (const k of REFLECT) {
    Object.defineProperty(Element.prototype, k, {
      get() { return this._attrs.get(k) || ''; },
      set(v) { this.setAttribute(k, v); },
    });
  }

  const html = new Element('html');
  const head = new Element('head');
  const body = new Element('body');
  document = {
    nodeType: 9, documentElement: html, head, body, activeElement: body, hidden: false,
    createElement: (t) => new Element(t),
    createElementNS: (_ns, t) => new Element(t),
    createTextNode: (t) => new Text(String(t)),
    getElementById: (id) => html.querySelector(`#${id}`),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener() {}, removeEventListener() {},
    styleSheets: [],
  };
  html.childNodes.push(head, body); head.parentNode = html; body.parentNode = html;

  // The app's own element builder, for tests that build trees by hand.
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'style') n.style.cssText = v; else n.setAttribute(k, v);
    }
    n.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return n;
  }

  const unref = (t) => { if (t && t.unref) t.unref(); return t; };
  const window = {
    document, console, Date, Math, JSON, Promise, Intl, URL, URLSearchParams, Map, Set, Object, Array, Number, String, RegExp, Error,
    setTimeout: (f, ms) => unref(setTimeout(f, ms)), clearTimeout,
    setInterval: (f, ms) => unref(setInterval(f, ms)), clearInterval,
    queueMicrotask, requestAnimationFrame: (f) => unref(setTimeout(f, 0)),
    performance: { now: () => Number(process.hrtime.bigint() / 1000n) / 1000 },
    localStorage: (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })(),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => false, alert() {},
    innerWidth: 1400, innerHeight: 900,
    addEventListener() {}, removeEventListener() {},
    navigator: { userAgent: 'node' },
  };
  window.window = window; window.globalThis = window;
  return { document, window, el, counts, Element, Text };
};
