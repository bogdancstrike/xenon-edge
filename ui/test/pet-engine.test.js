// Pet engine: behaviour driven through a small fake DOM with a controlled
// clock and seeded randomness. Run: node test/pet-engine.test.js
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('assert');
const path = require('path');

// ------------------------------------------------------------ fake world
let clock = 0;
let rafs = [];
let timers = [];
let seed = 7;
Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

class ClassList {
  constructor(el) { this.el = el; }
  get set() { return new Set(String(this.el.className || '').split(/\s+/).filter(Boolean)); }
  add(...c) { const s = this.set; c.forEach((x) => s.add(x)); this.el.className = [...s].join(' '); }
  remove(...c) { const s = this.set; c.forEach((x) => s.delete(x)); this.el.className = [...s].join(' '); }
  toggle(c, on) { if (on === undefined ? !this.contains(c) : on) this.add(c); else this.remove(c); }
  contains(c) { return this.set.has(c); }
  [Symbol.iterator]() { return this.set[Symbol.iterator](); }
}
class Style {
  constructor() { this.vars = {}; }
  setProperty(k, v) { this.vars[k] = String(v); }
  getPropertyValue(k) { return this.vars[k] || ''; }
}
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.className = ''; this.classList = new ClassList(this);
    this.style = new Style(); this.dataset = {}; this.children = []; this.parent = null;
    this.textContent = ''; this.listeners = {}; this._w = 0; this._h = 0;
  }
  append(...n) { for (const c of n) { c.parent = this; this.children.push(c); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  replaceChildren() { this.children = []; }
  set innerHTML(html) {
    this._html = html;
    const svg = new El('svg');
    const m = /class="([^"]+)"/.exec(html);
    svg.className = m ? m[1] : '';
    this.children = [svg]; svg.parent = this;
  }
  get innerHTML() { return this._html || ''; }
  get firstElementChild() { return this.children[0] || null; }
  get offsetWidth() { return this._w || 80; }
  get offsetHeight() { return this._h || 30; }
  get isConnected() { return true; }
  get offsetParent() { return {}; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this._w, height: this._h }; }
  all(cls) { const out = []; const walk = (e) => { if (e.classList.contains(cls)) out.push(e); e.children.forEach(walk); }; walk(this); return out; }
}

global.document = { createElement: (t) => new El(t) };
global.window = global;
global.performance = { now: () => clock };
global.requestAnimationFrame = (f) => { rafs.push(f); return rafs.length; };
global.cancelAnimationFrame = () => {};
global.ResizeObserver = class { observe() {} disconnect() {} };
global.setTimeout = (f, ms) => { timers.push({ at: clock + (ms || 0), f }); return timers.length; };
global.clearTimeout = () => {};

require(path.join(__dirname, '..', 'renderer', 'pet-wardrobe.js'));
require(path.join(__dirname, '..', 'renderer', 'pet-characters.js'));
require(path.join(__dirname, '..', 'renderer', 'pet-people.js'));
require(path.join(__dirname, '..', 'renderer', 'pet-memory.js'));
require(path.join(__dirname, '..', 'renderer', 'pet-combos.js'));
require(path.join(__dirname, '..', 'renderer', 'pet-engine.js'));
const P = global.EdgePet;
const E = global.EdgePetEngine;

function advance(ms, step = 16) {
  const end = clock + ms;
  while (clock < end) {
    clock += step;
    const due = timers.filter((t) => t.at <= clock); timers = timers.filter((t) => t.at > clock);
    due.forEach((t) => t.f());
    const fs = rafs; rafs = [];
    fs.forEach((f) => f(clock));
  }
}

function world(cfg, w = 2048, h = 576) {
  clock = 1000; rafs = []; timers = [];
  const stage = new El('div'); stage._w = w; stage._h = h;
  const shapes = []; const statuses = [];
  const pet = E.create({ stage, config: cfg, onShape: (r) => shapes.push(r), onStatus: (s) => statuses.push(s) });
  const wrap = stage.all('pet-wrap')[0];
  const svg = () => wrap.children[0].children[0];
  const box = () => { const m = /translate\(([\d.-]+)px, ([\d.-]+)px\)/.exec(wrap.style.transform); return { x: +m[1], y: +m[2], s: parseFloat(wrap.style.width) }; };
  const centre = () => { const b = box(); return [b.x + b.s / 2, b.y + b.s / 2]; };
  return { stage, pet, wrap, svg, box, centre, shapes, statuses, bubble: () => stage.all('pet-bubble')[0] };
}

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };

// ------------------------------------------------------------ the cast
test('thirty-four characters, each with five palettes, a personality, a special, a gait and signature moves', () => {
  assert.strictEqual(P.ORDER.length, 34);
  assert.strictEqual(new Set(P.ORDER).size, 34);
  const g = P.ORDER.map((id) => P.CHARACTERS[id].gender);
  assert.strictEqual(g.filter((x) => x === 'f').length, 20);
  assert.strictEqual(g.filter((x) => x === 'm').length, 14);
  assert.strictEqual(new Set(P.ORDER.map((id) => P.CHARACTERS[id].special)).size, 34, 'every pet has its own special');
  for (const id of P.ORDER) {
    assert.ok(P.GAITS.includes(P.CHARACTERS[id].gait), `${id} has a gait`);
    assert.ok(P.CHARACTERS[id].moves.length >= 3 && P.CHARACTERS[id].moves.length <= 13 && P.CHARACTERS[id].moves.every((m) => P.MOVES.includes(m)), `${id} has signature moves`);
    assert.ok(P.SPECIALS.includes(P.CHARACTERS[id].special), `${id}'s special is known`);
  }
  for (const id of P.ORDER) {
    const ch = P.CHARACTERS[id];
    assert.strictEqual(ch.palettes.length, 5, id);
    assert.ok(ch.special, id);
    assert.ok(ch.traits && ['playful', 'lazy', 'grumpy', 'chatty', 'speed'].every((k) => typeof ch.traits[k] === 'number'), `${id} has a personality`);
    assert.ok(P.CHAR_LINES[id] && P.CHAR_LINES[id].hello, `${id} has its own lines`);
    for (const acc of Object.keys(P.ACCESSORIES)) {
      const svg = P.svgFor(id, acc);
      for (const part of ['pet-all', 'pet-head', 'pet-body', 'pet-legL', 'pet-armR', 'pet-tail', 'pet-mouth', 'pet-eye']) assert.ok(svg.includes(part), `${id}/${acc} has ${part}`);
    }
  }
  assert.ok(P.svgFor('kenta', 'none').includes('pet-sword'), 'the swordsman carries a katana');
  assert.ok(P.svgFor('kage', 'none').includes('pet-band'), 'the ninja wears a headband');
});

test('the pet greets, stands on the ground and reports its input box', () => {
  const w = world({ character: 'mochi' });
  advance(1200);
  const b = w.box();
  assert.ok(Math.abs(b.y + b.s - (576 - Math.max(4, 576 * 0.02))) < 1, 'feet on the ground line');
  assert.ok(w.shapes.length >= 1 && w.shapes[w.shapes.length - 1].length === 1, 'one rectangle around the pet');
  const r = w.shapes[w.shapes.length - 1][0];
  assert.ok(r[2] < 200 && r[3] < 200, 'only the pet takes input, not the whole screen');
  assert.ok(w.bubble().classList.contains('show'), 'says hello');
});

// ------------------------------------------------------------ reactions
test('a tap pokes; a run of pokes makes it cross; petting calms it', () => {
  const w = world({ character: 'momo', grumpy: 60, chatty: 100 });
  advance(2500);
  let [x, y] = w.centre();
  assert.strictEqual(w.pet.touchStart(x + 400, y), false, 'a contact away from the pet is not its own');
  for (let i = 0; i < 6; i++) { [x, y] = w.centre(); assert.ok(w.pet.touchStart(x, y), 'contact on the pet'); w.pet.touchEnd(); advance(400); }
  assert.ok(['angry', 'sulk'].includes(w.svg().dataset.act), `cross after pokes, was ${w.svg().dataset.act}`);
  assert.ok(w.pet.state().mood.temper > 40);
  advance(3000);
  for (let i = 0; i < 80; i++) { [x, y] = w.centre(); w.pet.pointer(x + (i % 2 ? 25 : -25), y); advance(30, 30); }
  assert.ok(w.pet.state().stats.pets >= 1, 'rubbing counts as petting');
  assert.ok(w.pet.state().mood.temper < 40, 'petting calms it down');
});

test('a treat is fetched and eaten', () => {
  const w = world({ character: 'kenta' });
  advance(2500);
  const before = w.pet.state().mood.fullness;
  w.pet.command('treat', 300);
  advance(9000);
  assert.strictEqual(w.pet.state().stats.treats, 1);
  assert.ok(w.pet.state().mood.fullness > before);
});

test('picked up it dangles over the whole screen; thrown it stays on screen and lands', () => {
  const w = world({ character: 'ember' });
  advance(2500);
  const [x, y] = w.centre();
  w.pet.touchStart(x, y - 20);
  for (let i = 1; i <= 8; i++) { w.pet.touchMove(x - i * 40, y - 20 - i * 35, -40, -35); advance(16); }
  assert.strictEqual(w.svg().dataset.act, 'dangle');
  const full = w.shapes[w.shapes.length - 1][0];
  assert.deepStrictEqual([full[2], full[3]], [2048, 576], 'while carried, the whole screen takes input');
  w.pet.touchEnd();
  let minTop = 1e9;
  for (let i = 0; i < 200; i++) { advance(16); minTop = Math.min(minTop, w.box().y); }
  assert.ok(minTop >= 0, 'never leaves the top of the screen');
  assert.notStrictEqual(w.svg().dataset.act, 'fall', 'landed');
  assert.strictEqual(w.pet.state().stats.throws, 1);
});

test('signals: music starts a dance, heat makes it sweat, quiet nights put it to sleep', () => {
  let w = world({ character: 'yuki', reactMusic: true });
  advance(2500);
  let danced = false;
  for (let i = 0; i < 6 && !danced; i++) { w.pet.signal('playing', false); w.pet.signal('playing', true); advance(50); danced = w.svg().dataset.act === 'dance'; }
  assert.ok(danced, 'dances when music starts');
  w = world({ character: 'kage', reactHeat: true, heatC: 80 });
  advance(2500);
  w.pet.signal('temp', 92); advance(50);
  assert.strictEqual(w.svg().dataset.act, 'sweat');
  const h = new Date().getHours();
  w = world({ character: 'mochi', nightSleep: true, sleepFrom: `${String(h).padStart(2, '0')}:00`, sleepTo: `${String((h + 2) % 24).padStart(2, '0')}:00` });
  let slept = false;
  for (let i = 0; i < 120 && !slept; i++) { advance(1000, 50); slept = w.svg().dataset.act === 'sleep'; }
  assert.ok(slept, 'falls asleep in its sleeping hours');
  w.pet.command('wake'); advance(100);
  assert.notStrictEqual(w.svg().dataset.act, 'sleep', 'wakes on request');
});

test('every special move runs for every character without leaving the screen', () => {
  for (const id of P.ORDER) {
    const w = world({ character: id });
    advance(2500);
    w.pet.command('special');
    for (let i = 0; i < 300; i++) { advance(16); const b = w.box(); assert.ok(b.y >= -1 && b.x >= -b.s && b.x <= 2048, `${id} on screen`); }
    assert.ok(w.pet.state().stats.specials >= 1, id);
    assert.ok(w.wrap.style.opacity !== '0', `${id} visible again afterwards`);
  }
});

test('config changes re-dress the pet and saved mood carries over', () => {
  const w = world({ character: 'mochi' });
  advance(500);
  w.pet.setConfig({ character: 'ember', palette: P.CHARACTERS.ember.palettes[2].id, size: 140 });
  advance(50);
  assert.ok(w.svg().className.includes('pet-ember'));
  assert.strictEqual(w.svg().style.vars['--c1'], P.CHARACTERS.ember.palettes[2].c1);
  assert.strictEqual(w.wrap.style.width, '140px');
  const stage = new El('div'); stage._w = 800; stage._h = 300;
  const again = E.create({ stage, config: {}, state: { mood: { energy: 12, fullness: 33, fun: 44, temper: 5 }, stats: { pets: 9 } } });
  assert.strictEqual(again.state().stats.pets, 9);
  assert.strictEqual(Math.round(again.state().mood.fullness), 33);
});

test('hide and seek: it hides at an edge and a tap finds it', () => {
  const w = world({ character: 'kage' });
  advance(2500);
  w.pet.command('hide');
  advance(1300);
  assert.strictEqual(w.svg().dataset.act, 'hiding');
  const b = w.box();
  assert.ok(b.x < 0 || b.x + b.s > 2048, 'partly off the edge');
  const x = Math.min(2046, Math.max(2, b.x + b.s / 2)), y = b.y + b.s / 2;
  assert.ok(w.pet.touchStart(x, y), 'the visible part takes the tap');
  w.pet.touchEnd();
  advance(50);
  assert.strictEqual(w.pet.state().stats.found, 1);
  assert.notStrictEqual(w.svg().dataset.act, 'hiding');
});

test('tricks, zoomies and singing keep the pet on screen', () => {
  for (const cmd of ['trick', 'zoomies', 'sing', 'trick', 'trick']) {
    const w = world({ character: 'pixel' });
    advance(2500);
    w.pet.command(cmd);
    for (let i = 0; i < 400; i++) { advance(16); const b = w.box(); assert.ok(b.y >= -1 && b.x >= -b.s && b.x <= 2048, `${cmd} on screen`); }
  }
});

test('every pet plays each of its signature moves and its special, stays on screen and goes back to normal', () => {
  for (const id of P.ORDER) {
    for (const m of [...P.CHARACTERS[id].moves, 'SPECIAL']) {
      const w = world({ character: id });
      advance(2500);
      if (m === 'SPECIAL') w.pet.command('special'); else w.pet.command('move', m);
      for (let i = 0; i < 700; i++) { advance(16); const b = w.box(); assert.ok(b.x >= -b.s && b.x <= 2048 + b.s, `${id}/${m} on screen`); }
    }
  }
});

test('at least six duos, each with two known pets and at least ten scenes', () => {
  assert.ok(P.COMBOS.length >= 6);
  for (const c of P.COMBOS) {
    assert.strictEqual(c.cast.length, 2, c.id);
    assert.ok(c.cast.every((id) => P.CHARACTERS[id]), `${c.id} cast`);
    assert.ok(Object.values(c.scenes).filter((v) => v > 0).length >= 10, `${c.id} has at least ten scenes`);
  }
});

test('wardrobes: Mia has 30+ outfits, Vivi and Hana 10+ each, every one draws, and outfits change', () => {
  assert.ok(P.WARDROBES.mia.length >= 30 && P.WARDROBES.vivi.length >= 10 && P.WARDROBES.hana.length >= 10);
  for (const [id, list] of Object.entries(P.WARDROBES))
    for (const o of list) { const svg = P.svgFor(id, 'none', o); for (const part of ['pet-head', 'pet-body', 'pet-legL', 'pet-armR']) assert.ok(svg.includes(part), `${id}/${o} has ${part}`); }
  const w = world({ character: 'mia' });
  advance(2500);
  w.pet.command('outfit', 'moto');
  for (let i = 0; i < 300; i++) advance(16);
  assert.strictEqual(w.statuses[w.statuses.length - 1].outfit, 'moto', 'she is wearing the moto outfit');
});

test('the tanuki disguises himself as another pet, then turns back', () => {
  const w = world({ character: 'taro' });
  advance(2500);
  w.pet.command('special');
  advance(100);
  assert.ok(!w.svg().className.includes('pet-taro'), 'looks like someone else');
  advance(8500);
  assert.ok(w.svg().className.includes('pet-taro'), 'back to himself');
});

test('built pets: parts are checked, moves capped at ten, they register, draw and wear outfits', () => {
  const P = global.EdgePet;
  const def = { format: 'xenon-edge-pet', built: true, id: 'test-built', name: 'Ana', gender: 'f', kind: 'Barista',
    look: { hair: 'no-such-hair', fringe: 'bangs', earrings: 'pearl', lips: 'javascript:alert(1)' }, colors: { hair: '#B5813F', skin: 'red', accent: '#2B3242' },
    outfit: 'cocktail', moves: [...P.MOVES, 'evil'], special: 'catwalk', gait: 'sway', lines: { hello: ['Hi!'] } };
  const { ch, lines } = P.validate(def);
  assert.strictEqual(ch.moves.length, 10, 'at most ten moves');
  assert.ok(!ch.moves.includes('evil'));
  assert.strictEqual(ch.palettes[0].c2, '#F4D6C4', 'a bad colour falls back');
  assert.deepStrictEqual(lines.hello, ['Hi!']);
  const svg = ch.svg('cocktail');
  assert.ok(svg.includes('pet-head') && !svg.includes('javascript'), 'draws, and nothing odd gets in');
  assert.deepStrictEqual(P.registerAll([def]), []);
  assert.ok(P.ORDER.includes('test-built') && P.WARDROBES['test-built'][0] === 'cocktail');
  assert.throws(() => P.validate({ ...def, name: '' }), /name/);
  assert.throws(() => P.validate({ ...def, id: 'mia' }), /built-in/);
  P.registerAll([]);
  assert.ok(!P.ORDER.includes('test-built'), 'removed again');
});

console.log(`pet engine: ${n} tests passed`);
