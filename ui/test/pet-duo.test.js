// Pets: the duo's scenes and relationship, the new moves, touch gestures,
// what the pet costs while it stands about, and reduced motion. Driven
// through a small fake DOM with a controlled clock and seeded randomness.
// Run: node test/pet-duo.test.js
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

// ------------------------------------------------------------ fake world
let clock = 0;
let rafs = [];
let timers = [];
let frames = 0;       // animation frames asked for
let seed = 11;
Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const RealDate = Date;
const T0 = new RealDate(2026, 5, 10, 14, 0, 0).getTime();   // a weekday afternoon
// The engine asks the time both ways, Date.now() and new Date(). Both follow
// this clock. With only Date.now() faked, what a pet does at lunch time (an
// extra roll of the dice between 12 and 1) depended on when the suite ran:
// it passed all morning and failed at noon.
global.Date = class extends RealDate {
  constructor(...args) { if (args.length) super(...args); else super(T0 + clock); }
  static now() { return T0 + clock; }
};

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
  // A layer with no size of its own fills its parent, as "inset: 0" does.
  getBoundingClientRect() { let e = this; while (e && !e._w && e.parent) e = e.parent; return { left: 0, top: 0, width: e._w, height: e._h }; }
  all(cls) { const out = []; const walk = (e) => { if (e.classList.contains(cls)) out.push(e); e.children.forEach(walk); }; walk(this); return out; }
}

global.document = { createElement: (t) => new El(t) };
global.window = global;
global.performance = { now: () => clock };
global.requestAnimationFrame = (f) => { frames++; rafs.push(f); return rafs.length; };
global.cancelAnimationFrame = () => {};
global.ResizeObserver = class { observe() {} disconnect() {} };
global.setTimeout = (f, ms) => { timers.push({ at: clock + (ms || 0), f }); return timers.length; };
global.clearTimeout = () => {};
global.setInterval = (f, ms) => { const t = { every: ms, at: clock + ms, f }; timers.push(t); return t; };
global.clearInterval = (t) => { if (t) t.dead = true; };

const R = path.join(__dirname, '..', 'renderer');
for (const f of ['pet-wardrobe.js', 'pet-characters.js', 'pet-people.js', 'pet-memory.js', 'pet-chats.js', 'pet-combos.js', 'pet-engine.js']) require(path.join(R, f));
const P = global.EdgePet;
const E = global.EdgePetEngine;
const CSS = fs.readFileSync(path.join(R, 'pet.css'), 'utf8');
const COMBOS_SRC = fs.readFileSync(path.join(R, 'pet-combos.js'), 'utf8');

function tick(step) {
  clock += step;
  const due = timers.filter((t) => t.at <= clock && !t.dead);
  timers = timers.filter((t) => t.at > clock && !t.dead);
  for (const t of due) { t.f(); if (t.every && !t.dead) { t.at = clock + t.every; timers.push(t); } }
  const fs2 = rafs; rafs = [];
  fs2.forEach((f) => f(clock));
}
function advance(ms, step = 16) { const end = clock + ms; while (clock < end) tick(step); }
// The same, letting promises (a scene is an async function) move on between ticks.
async function run(ms, step = 16, until) {
  const end = clock + ms;
  while (clock < end) {
    tick(step);
    for (let i = 0; i < 6; i++) await null;
    if (until && until()) return true;
  }
  return false;
}

const BASE = { nightSleep: false, chatty: 100, reactMusic: true, reactHeat: true };
function reset() { clock = 1000; rafs = []; timers = []; frames = 0; }
function solo(cfg, opts = {}) {
  reset();
  const stage = new El('div'); stage._w = 2048; stage._h = 576;
  const told = [];
  const pet = E.create({ stage, config: { ...BASE, ...cfg }, onAct: (k, w) => told.push(`${k}:${w}`), ...opts });
  const wrap = stage.all('pet-wrap')[0];
  const svg = () => wrap.children[0].children[0];
  const centre = () => { const w = pet.where(); return [w.x, 576 - Math.max(4, 576 * 0.02) - w.y - w.size / 2]; };
  return { stage, pet, wrap, svg, centre, told };
}
function duo(opts = {}) {
  reset();
  const stage = new El('div'); stage._w = 2048; stage._h = 576;
  const done = [];
  const cast = P.createCast(stage, { ...BASE, combo: 'photoshoot', size: 110 }, { director: true, directorGaps: { minGap: 9e8, maxGap: 9e8 }, ...opts });
  const [a, b] = cast.engines();
  const acts = [new Set(), new Set()];
  const watch = () => cast.engines().forEach((e, i) => acts[i].add(e.where().act));
  return { stage, cast, a, b, acts, watch, done, dir: cast.director() };
}
// Play one scene to its end; returns what both did on the way.
async function play(d, name, limit = 90000) {
  d.acts.forEach((s) => s.clear());
  const seen = { props: new Set(), bothUp: false, tiff: false, close: 1e9 };
  const p = d.dir.scene(name);
  let over = false; p.then(() => { over = true; });
  await run(limit, 16, () => {
    d.watch();
    const wa = d.a.where(), wb = d.b.where();
    if (wa.airborne && wb.airborne && wa.y > 5 && wb.y > 5) seen.bothUp = true;
    if (d.cast.memory().tiff('photoshoot')) seen.tiff = true;
    seen.close = Math.min(seen.close, Math.abs(wa.x - wb.x) / wa.size);
    for (const n of d.stage.all('pfx-prop')) String(n.className).split(' ').forEach((c) => seen.props.add(c));
    for (const e of [wa, wb]) assert.ok(e.x >= e.size * 0.2 - e.size && e.x <= e.W + e.size, `${name}: stays about the panel (x ${e.x})`);
    return over;
  });
  assert.ok(over, `${name} comes to an end`);
  return seen;
}

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ------------------------------------------------------------------ moves
const NEW_MOVES = { bog: ['drone', 'deploy', 'standup'], mia: ['pirouette', 'jete', 'smilecheck'] };
const NEW_POSES = ['nuzzle', 'headpat', 'tickle', 'tumble', 'pilot', 'cheer', 'facepalm', 'backstretch', 'pirouette', 'arabesque', 'jete', 'mirror',
  'highfive', 'hug', 'lean', 'stargaze', 'nod', 'fan', 'huff', 'count', 'give', 'dip', 'hold', 'slowdance', 'slowdance2'];

test('every move a character lists is a known move, and Bog and Mia have their own new ones', () => {
  for (const id of P.ORDER) for (const m of P.CHARACTERS[id].moves) assert.ok(P.MOVES.includes(m), `${id}: ${m} is a known move`);
  for (const [id, list] of Object.entries(NEW_MOVES)) for (const m of list) assert.ok(P.CHARACTERS[id].moves.includes(m), `${id} has ${m}`);
  // Not reskins of each other: what is new for one is not given to the other.
  for (const m of NEW_MOVES.bog) assert.ok(!P.CHARACTERS.mia.moves.includes(m), `Mia does not ${m}`);
  for (const m of NEW_MOVES.mia) assert.ok(!P.CHARACTERS.bog.moves.includes(m), `Bog does not ${m}`);
});

test('every new pose is drawn: the stylesheet has rules for it', () => {
  for (const p of NEW_POSES) assert.ok(new RegExp(`\\.pet(\\.[a-z-]+)*\\.a-${p}[ .]`).test(CSS), `pet.css animates a-${p}`);
  for (const p of ['pfx-drone', 'pfx-rocket', 'pfx-mirror', 'pfx-gift', 'pfx-present', 'pfx-stars', 'pfx-shooting', 'pfx-wire', 'pfx-dust', 'pet-ground']) assert.ok(CSS.includes(`.${p} `), `pet.css draws ${p}`);
});

test('Bog flies his drone, ships (or rolls back) and stretches; each has a beginning, a middle and an end', () => {
  const s = solo({ character: 'bog' });
  advance(3000);
  const acts = (move, ms) => { const seen = []; s.pet.command('move', move); const end = clock + ms; while (clock < end) { tick(16); const a = s.pet.where().act; if (seen[seen.length - 1] !== a) seen.push(a); } return seen; };
  let seen = acts('drone', 6500);
  assert.deepStrictEqual(seen.slice(0, 3), ['crouch', 'pilot', 'happy'], `drone: a dip, the flight, a smile (${seen})`);
  assert.ok(s.stage.all('pfx-drone').length === 0, 'the drone is put away afterwards');
  let ok = 0, failed = 0;
  for (let i = 0; i < 12; i++) {
    seen = acts('deploy', 9000);
    assert.strictEqual(seen[0], 'code', 'a deploy starts at the keyboard');
    assert.ok(seen.includes('salute'), 'he salutes the rocket');
    if (seen.includes('cheer')) ok++;
    if (seen.includes('facepalm')) { failed++; assert.ok(seen.indexOf('code', 1) > seen.indexOf('facepalm'), 'after a failed deploy he goes back to the keyboard'); }
  }
  assert.ok(ok > 0 && failed > 0, `deploys both work and fail (${ok} ok, ${failed} failed)`);
  seen = acts('standup', 5000);
  assert.deepStrictEqual(seen.slice(0, 3), ['backstretch', 'stretch', 'happy']);
});

test('Mia turns a pirouette, leaps a grand jeté that leaves the floor, and checks her smile', () => {
  const s = solo({ character: 'mia' });
  advance(3000);
  s.pet.command('move', 'pirouette');
  const seen = [];
  for (let i = 0; i < 400; i++) { tick(16); const a = s.pet.where().act; if (seen[seen.length - 1] !== a) seen.push(a); }
  assert.deepStrictEqual(seen.slice(0, 4), ['crouch', 'pirouette', 'arabesque', 'bow'], `plié, turn, arabesque, bow (${seen})`);
  advance(2000);
  // The leap: anticipation (steps and a dip), a long time in the air, a held landing.
  const x0 = s.pet.where().x;
  s.pet.command('move', 'jete');
  let air = 0, top = 0; const order = [];
  for (let i = 0; i < 400; i++) { tick(16); const w = s.pet.where(); if (order[order.length - 1] !== w.act) order.push(w.act); if (w.airborne && w.act === 'jete') { air += 16; top = Math.max(top, w.y); } }
  assert.ok(order.indexOf('crouch') > -1 && order.indexOf('crouch') < order.indexOf('jete'), `she dips before the leap (${order})`);
  assert.ok(order.indexOf('arabesque') > order.indexOf('jete'), 'she holds the landing');
  assert.ok(air >= 450 && air <= 900, `the leap hangs in the air (${air} ms)`);
  assert.ok(top > s.pet.where().size * 0.3, `and clears the floor (${top.toFixed(0)} px)`);
  assert.ok(Math.abs(s.pet.where().x - x0) > s.pet.where().size, 'and travels');
  advance(2500);
  // Near the right edge she leaps the other way instead of into the wall.
  s.pet.command('walk', 2048 - 80); advance(9000);
  s.pet.command('move', 'jete'); advance(5000);
  const w = s.pet.where();
  assert.ok(w.x > w.size * 0.4 && w.x < 2048 - w.size * 0.4, `stays on the panel after a leap by the edge (x ${w.x.toFixed(0)})`);
  s.pet.command('move', 'smilecheck'); advance(600);
  assert.strictEqual(s.pet.where().act, 'mirror');
  assert.strictEqual(s.stage.all('pfx-mirror').length, 1, 'the mirror is in her hand');
  advance(4500);
  assert.strictEqual(s.stage.all('pfx-mirror').length, 0, 'and put away');
});

test('a move just played is less likely to be picked again', () => {
  const mem = P.createMemory(null);
  const w0 = mem.damp('move:drone', 10);
  mem.played('move:drone');
  assert.ok(mem.damp('move:drone', 10) < w0 * 0.5, 'the last move is damped');
  assert.strictEqual(mem.damp('move:code', 10), 10, 'others are not');
  // In the engine: over many specials no move comes twice in a row.
  const s = solo({ character: 'bog' });
  advance(3000);
  const moves = [];
  for (let i = 0; i < 60; i++) { s.told.length = 0; s.pet.command('direct', true); advance(200); s.pet.command('move'); const m = s.told.find((t) => t.startsWith('move:')); if (m) moves.push(m.slice(5)); advance(11000); }
  let twice = 0; for (let i = 1; i < moves.length; i++) if (moves[i] === moves[i - 1]) twice++;
  assert.strictEqual(moves.length, 60, 'a move each time it is asked for one');
  assert.ok(new Set(moves).size >= 8, `it uses its whole range (${new Set(moves).size} different moves)`);
  assert.ok(twice <= 2, `hardly ever the same move twice running (${twice} of ${moves.length})`);
});

// ------------------------------------------------------------------ scenes
test('every scene a duo lists can be staged, and what scenes call for exists', () => {
  const d = duo();
  const known = d.dir.allScenes();
  for (const c of P.COMBOS) for (const k of Object.keys(c.scenes)) assert.ok(known.includes(k), `${c.id}: scene ${k} exists`);
  for (const k of ['highfive', 'slowdance', 'hideseek', 'gift', 'quarrel', 'makeup', 'stargaze', 'headphones', 'comfort']) assert.ok(P.COMBO_BY_ID.photoshoot.scenes[k] > 0, `Bog and Mia play ${k}`);
  // Moves named in the scenes and reactions are real moves; poses are real poses.
  const moves = new Set();
  for (const m of COMBOS_SRC.matchAll(/move\((?:a|b|o|seeker|hider|giver|getter|first|other), '([a-z]+)'\)/g)) moves.add(m[1]);
  for (const m of COMBOS_SRC.matchAll(/command\('move', '([a-z]+)'\)/g)) moves.add(m[1]);
  for (const m of COMBOS_SRC.matchAll(/own\((?:a|b), \[([^\]]+)\]\)/g)) m[1].split(',').forEach((x) => moves.add(x.trim().replace(/'/g, '')));
  assert.ok(moves.size > 15);
  for (const m of moves) assert.ok(P.MOVES.includes(m), `scenes use the move ${m}, which exists`);
  const poses = new Set();
  for (const m of COMBOS_SRC.matchAll(/act\([a-z]+, '([a-z0-9]+)'/g)) poses.add(m[1]);
  for (const m of COMBOS_SRC.matchAll(/command\('act', \{ name: '([a-z0-9]+)'/g)) poses.add(m[1]);
  for (const m of COMBOS_SRC.matchAll(/pose: '([a-z0-9]+)'/g)) poses.add(m[1]);
  assert.ok(poses.size > 10);
  for (const p of poses) {
    d.a.command('direct', true); d.a.command('act', { name: p, ms: 400 });
    assert.strictEqual(d.a.where().act, p, `the pose ${p} is one the engine knows`);
    advance(500);
  }
  // Lines: every set is a list of [who, text] with a speaker the scene can resolve.
  for (const c of P.COMBOS) for (const [k, sets] of Object.entries(c.lines || {})) {
    assert.ok(Array.isArray(sets) && sets.length, `${c.id}.${k} has lines`);
    for (const set of sets) for (const [who, text] of set) { assert.ok(/^[ABSHGRP]$/.test(who), `${c.id}.${k}: speaker ${who}`); assert.ok(typeof text === 'string' && text.length > 0 && text.length <= 60, `${c.id}.${k}: "${text}" fits a bubble`); }
  }
});

test('the new scenes play from start to end and do what they say', async () => {
  const d = duo();
  await run(4000);
  const bond = () => d.cast.memory().bond('photoshoot');
  let b0 = bond();
  let s = await play(d, 'highfive');
  assert.ok(s.bothUp, 'high five: both are off the floor at once');
  assert.ok(s.close < 1, `and close enough for the hands to meet (${s.close.toFixed(2)} sizes)`);
  assert.ok(d.acts[0].has('highfive') && d.acts[1].has('highfive'));
  assert.ok(bond() > b0, 'a high five brings them closer');

  s = await play(d, 'slowdance');
  assert.ok(d.acts[0].has('slowdance') && d.acts[1].has('slowdance2'), 'they sway together');
  assert.ok(d.acts[1].has('dip') && d.acts[0].has('hold'), 'she is dipped and he holds her');
  assert.ok(s.close < 0.7, `they dance close (${s.close.toFixed(2)})`);

  b0 = bond();
  s = await play(d, 'gift');
  assert.ok(s.props.has('pfx-gift') && s.props.has('pfx-present'), 'a box is set down and opened');
  assert.ok((d.acts[0].has('give') && d.acts[1].has('count')) || (d.acts[1].has('give') && d.acts[0].has('count')), 'one gives, the other waits with eyes shut');
  assert.ok(d.acts[0].has('hug') && d.acts[1].has('hug'), 'it ends in a hug');
  assert.ok(bond() >= b0 + 5, 'a gift counts for a lot');
  assert.strictEqual(d.stage.all('pfx-gift').length, 0, 'the box is cleared away');

  s = await play(d, 'hideseek');
  assert.ok((d.acts[0].has('count') && d.acts[1].has('hiding')) || (d.acts[1].has('count') && d.acts[0].has('hiding')), 'one counts, the other hides');

  s = await play(d, 'stargaze');
  assert.ok(d.acts[0].has('stargaze') && d.acts[1].has('stargaze'), 'both look up');
  assert.ok(d.acts[0].has('lean') || d.acts[1].has('lean'), 'a head on a shoulder');
  assert.ok(s.props.has('pfx-stars') && s.props.has('pfx-shooting'), 'stars, and one that falls');

  s = await play(d, 'headphones');
  assert.ok(d.acts[0].has('nod') && d.acts[1].has('nod'), 'both nod along');
  assert.ok(s.props.has('pfx-wire'), 'one pair of earbuds between them');

  s = await play(d, 'comfort');
  assert.ok((d.acts[0].has('fan') && d.acts[1].has('sweat')) || (d.acts[1].has('fan') && d.acts[0].has('sweat')), 'one is too hot, the other fans them');

  for (const e of [d.a, d.b]) assert.strictEqual(e.where().directed, false, 'the pets are their own again after a scene');
});

test('a quarrel costs them, making up gives more back, and a tiff changes what they do', async () => {
  const d = duo();
  await run(4000);
  const mem = d.cast.memory();
  const b0 = mem.bond('photoshoot');
  const s = await play(d, 'quarrel', 120000);
  assert.ok(s.tiff, 'while it lasts they are not speaking');
  assert.ok(d.acts[0].has('huff') && d.acts[1].has('huff'), 'backs turned, arms crossed');
  assert.ok(d.acts[0].has('hug') && d.acts[1].has('hug'), 'it ends in a hug');
  assert.strictEqual(mem.tiff('photoshoot'), false, 'made up');
  assert.ok(mem.bond('photoshoot') > b0, `and a little closer than before (${b0} -> ${mem.bond('photoshoot')})`);

  // A quarrel that is cut short leaves them not speaking.
  mem.setTiff('photoshoot', true);
  const w = P.sceneWeights(P.COMBO_BY_ID.photoshoot, d.dir.context());
  const best = Object.entries(w).sort((x, y) => y[1] - x[1])[0][0];
  assert.strictEqual(best, 'makeup', 'the likeliest next scene is making up');
  assert.strictEqual(w.quarrel, 0, 'they do not quarrel twice');
  let made = 0; for (let i = 0; i < 200; i++) if (d.dir.choose() === 'makeup') made++;
  assert.ok(made > 120, `making up is picked most of the time (${made}/200)`);
  // Meanwhile one's show gets no applause from the other.
  d.b.command('line', ''); d.a.command('line', '');
  await run(4000);
  const bubble = () => d.stage.all('pet-bubble').map((x) => (x.classList.contains('show') ? x.textContent : '')).join('|');
  d.a.command('move', 'flex');
  await run(3500);
  assert.ok(!/Show-off|Strong|muscles/i.test(bubble()), `no compliment during a tiff (${bubble()})`);
  assert.strictEqual(d.cast.relationship().tiff, true);
  await play(d, 'makeup');
  assert.strictEqual(d.cast.relationship().tiff, false);
});

test('scenes are picked for a reason: night, music, heat; and the relationship is saved', async () => {
  const d = duo();
  await run(3000);
  const combo = P.COMBO_BY_ID.photoshoot;
  const ctx = (o) => ({ ...d.dir.context(), ...o });
  assert.strictEqual(P.sceneWeights(combo, ctx({ hour: 14 })).stargaze, 0, 'no stargazing in the afternoon');
  assert.ok(P.sceneWeights(combo, ctx({ hour: 23 })).stargaze > 0, 'stargazing at night');
  assert.strictEqual(d.dir.context().playing, false);
  assert.strictEqual(P.sceneWeights(combo, d.dir.context()).headphones, 0, 'no shared headphones in silence');
  d.cast.signal('playing', true); d.cast.signal('track', 'A song');
  assert.strictEqual(d.dir.context().playing, true, 'the director hears the music');
  assert.ok(P.sceneWeights(combo, d.dir.context()).headphones > 0);
  assert.strictEqual(P.sceneWeights(combo, d.dir.context()).comfort, 0, 'nobody needs comforting on a cool machine');
  d.cast.signal('temp', 96);
  assert.strictEqual(d.dir.context().hot, true);
  assert.ok(P.sceneWeights(combo, d.dir.context()).comfort > 0, 'a hot machine brings comfort up');
  // What they just played is unlikely to come straight back.
  const before = P.sceneWeights(combo, ctx({ hour: 14 })).photo;
  d.cast.memory().played('scene:photo');
  assert.ok(P.sceneWeights(combo, ctx({ hour: 14 })).photo < before * 0.5);
  // The relationship rides along in the saved state and comes back.
  d.cast.memory().addBond('photoshoot', 20);
  const saved = JSON.parse(JSON.stringify(d.cast.state()));
  assert.ok(saved.stats.mem && saved.stats.mem.bond && saved.stats.mem.bond.photoshoot > 0, 'the memory is part of what is saved');
  const again = duo({ state: saved });
  assert.strictEqual(again.cast.memory().bond('photoshoot'), d.cast.memory().bond('photoshoot'));
  assert.strictEqual(again.cast.relationship().name, P.bondName(again.cast.memory().bond('photoshoot')));
});

test('they notice each other: a glance when the other does something, a word for a move', async () => {
  const d = duo();
  await run(5000);
  d.a.command('direct', true); d.b.command('direct', false);   // the first stands still, so only this glance is seen
  const svgB = d.stage.all('pet-wrap')[1].children[0].children[0];
  d.b.command('glance', d.a.where().x); await run(100);
  const lx0 = svgB.style.getPropertyValue('--lx');
  assert.ok(Math.abs(Number(lx0)) > 1, `a glance moves the eyes (${lx0})`);
  assert.ok(Math.abs(Number(svgB.style.getPropertyValue('--tx'))) > 0.5, 'and turns the head with them');
  await run(2500);
  assert.strictEqual(Number(svgB.style.getPropertyValue('--lx')), 0, 'then looks ahead again');
  // The table of reactions, on two stand-ins: what one does, the other answers.
  const stand = (x) => { const log = []; return { log, where: () => ({ x, size: 110, directed: false, asleep: false, hidden: false, held: false, airborne: false, outfit: '' }), command: (...c) => log.push(c) }; };
  const answer = (rel, i, kind, what) => {
    const pair = [stand(600), stand(900)];
    P.reactions(pair, ['bog', 'mia'], () => false, () => rel)(i, kind, what);
    advance(6000);
    return pair[1 - i].log;
  };
  const lines = (log) => log.filter((c) => c[0] === 'line').map((c) => c[1]).join('|');
  let log = answer({ bond: 60, tiff: false }, 0, 'move', 'drone');
  assert.ok(log.some((c) => c[0] === 'glance'), 'Mia looks over when Bog starts something');
  assert.ok(/drone|hair|good side/i.test(lines(log)), `and has a word about the drone (${lines(log)})`);
  log = answer({ bond: 60, tiff: false }, 1, 'move', 'pirouette');
  assert.ok(log.some((c) => (c[0] === 'move' && c[1] === 'snap') || (c[0] === 'act' && c[1].name === 'cheer')), 'Bog photographs or cheers her pirouette');
  log = answer({ bond: 60, tiff: false }, 0, 'touch', 'headpat');
  assert.ok(/too|turn|me/i.test(lines(log)) && log.some((c) => c[0] === 'walk'), `you pat one, the other comes over for the same (${lines(log)})`);
  // Thrown: a gasp at once, and when they are close, a check afterwards.
  log = answer({ bond: 80, tiff: false }, 0, 'act', 'fall');
  assert.ok(/okay|broken|look at you/i.test(lines(log)), `close: "are you okay?" (${lines(log)})`);
  log = answer({ bond: 20, tiff: false }, 0, 'act', 'fall');
  assert.ok(!/okay|broken|look at you/i.test(lines(log)), 'distant: only the gasp');
  // Not speaking: a look at most, never applause.
  log = answer({ bond: 60, tiff: true }, 1, 'move', 'pirouette');
  assert.ok(!log.some((c) => c[0] === 'move' || c[0] === 'act' || c[0] === 'emote'), 'during a tiff there is no applause');
});

// ------------------------------------------------------------------ touch
test('six gestures, six reactions, each remembered', () => {
  const s = solo({ character: 'mochi', grumpy: 0 });
  advance(2500);
  const mem = s.pet.memory();
  const at = () => s.centre();
  // tap
  let [x, y] = at();
  s.pet.touchStart(x, y); advance(60); s.pet.touchEnd(); advance(100);
  assert.strictEqual(s.pet.where().act, 'surprised', 'a tap is a poke');
  assert.strictEqual(mem.counts().tap, 1);
  advance(2500);
  // double tap
  [x, y] = at(); s.told.length = 0;
  s.pet.touchStart(x, y); advance(50); s.pet.touchEnd(); advance(120);
  s.pet.touchStart(x, y); advance(50); s.pet.touchEnd(); advance(50);
  assert.ok(s.told.some((t) => t.startsWith('special:')), `a double tap is the special move (${s.told})`);
  assert.strictEqual(mem.counts().double, 1);
  advance(12000);
  // hold
  [x, y] = at();
  s.pet.touchStart(x, y); advance(700);
  assert.strictEqual(s.pet.where().act, 'nuzzle', 'a finger held on it: it leans in');
  advance(3000);
  assert.strictEqual(s.pet.where().act, 'nuzzle', 'and stays for as long as you hold');
  const pets0 = s.pet.state().stats.pets;
  s.pet.touchEnd(); advance(100);
  assert.strictEqual(s.pet.where().act, 'love');
  assert.strictEqual(s.pet.state().stats.pets, pets0 + 1);
  assert.strictEqual(mem.counts().hold, 1);
  advance(3000);
  // rubbing the head: a pat, and it is not picked up
  const size = s.pet.where().size;
  [x, y] = at();
  const rub = (yy) => { s.pet.touchStart(x, yy); let px = x; for (let i = 0; i < 40; i++) { const nx = x + (i % 2 ? 1 : -1) * size * 0.22; s.pet.touchMove(nx, yy, nx - px, 0); px = nx; advance(30, 30); } s.pet.touchEnd(); };
  rub(y - size * 0.25);
  assert.strictEqual(s.pet.where().act, 'headpat', 'a rub over the head is a pat');
  assert.ok(mem.counts().headpat >= 1);
  assert.strictEqual(mem.counts().carry || 0, 0, 'rubbing does not pick it up');
  advance(4000);
  // rubbing lower down tickles
  [x, y] = at();
  s.pet.touchStart(x, y + size * 0.3); let px = x;
  for (let i = 0; i < 14; i++) { const nx = x + (i % 2 ? 1 : -1) * size * 0.22; s.pet.touchMove(nx, y + size * 0.3, nx - px, 0); px = nx; advance(30, 30); }
  assert.strictEqual(s.pet.where().act, 'tickle', 'a rub over the tummy tickles');
  s.pet.touchEnd();
  assert.ok(mem.counts().tickle >= 1);
  advance(4000);
  // a straight pull picks it up; set down gently it is not a throw
  [x, y] = at();
  const throws0 = s.pet.state().stats.throws;
  s.pet.touchStart(x, y); for (let i = 1; i <= 10; i++) { s.pet.touchMove(x + i * 8, y - i * 12, 8, -12); advance(16); }
  assert.strictEqual(s.pet.where().held, true, 'a pull picks it up');
  advance(600); s.pet.touchMove(x + 80, y - 120, 0, 0); advance(300);
  s.pet.touchEnd(); advance(1500);
  assert.strictEqual(s.pet.state().stats.throws, throws0, 'put down gently: not a throw');
  assert.strictEqual(mem.counts().carry, 1);
  advance(3000);
  // a fling is a throw: it tumbles and lands on the panel
  [x, y] = at();
  s.pet.touchStart(x, y); for (let i = 1; i <= 6; i++) { s.pet.touchMove(x + i * 50, y - i * 20, 50, -20); advance(16); }
  s.pet.touchEnd(); advance(32);
  assert.strictEqual(s.svg().dataset.act, 'tumble', 'flung: head over heels');
  advance(4000);
  assert.strictEqual(s.pet.state().stats.throws, throws0 + 1);
  assert.strictEqual(mem.counts().fling, 1);
  const w = s.pet.where();
  assert.ok(!w.airborne && w.x > 0 && w.x < 2048, 'it comes down on the panel');
  // With "throwable" off a pull never lifts it.
  const t = solo({ character: 'mochi', throwable: false });
  advance(2500);
  [x, y] = t.centre();
  t.pet.touchStart(x, y); for (let i = 1; i <= 10; i++) { t.pet.touchMove(x + i * 8, y - i * 12, 8, -12); advance(16); }
  assert.strictEqual(t.pet.where().held, false);
  t.pet.touchEnd();
});

test('it remembers what you do: a favourite, a greeting after a long gap, and going easy after rough handling', () => {
  let t = new Date(2026, 5, 10, 9, 0, 0).getTime();
  const mem = P.createMemory(null, () => t);
  assert.strictEqual(mem.note('headpat').greeting.key, 'first', 'the very first touch is a first meeting');
  for (let i = 0; i < 14; i++) { t += 60000; mem.note('headpat'); }
  t += 60000; mem.note('treat');
  assert.strictEqual(mem.favourite(), 'headpat');
  t += 5 * 3600000;
  const r = mem.note('tap');
  assert.ok(r.visit && r.greeting, 'back after hours: a new visit with a greeting');
  for (const line of r.greeting.lines) assert.ok(!/\d{1,2}:\d{2}|\b(Monday|morning|evening|name)\b/.test(line), `a greeting states nothing it cannot know (${line})`);
  // In the engine the greeting is said aloud, and only once per visit.
  clock = 0;
  const s = solo({ character: 'mochi' }, { memory: mem });
  advance(3000);
  let [x, y] = s.centre();
  t += 3 * 3600000;
  s.pet.touchStart(x, y); advance(40); s.pet.touchEnd();
  advance(1200);
  const bubble = s.stage.all('pet-bubble')[0];
  assert.ok(bubble.classList.contains('show') && bubble.textContent.length > 0, 'it greets you');
  // Thrown about: it says so the next time it is lifted.
  for (let i = 0; i < 25; i++) { t += 30000; mem.note('fling'); }
  assert.strictEqual(mem.roughHandled(), true);
});

// ------------------------------------------------------------- cost, motion
test('standing about costs nothing: no animation frames, a few timers, and it rests when nobody is there', () => {
  const s = solo({ character: 'mia' });
  advance(4000);
  s.pet.command('direct', true);          // nothing to do: stand still
  for (let i = 0; i < 40 && s.pet.where().act !== 'idle'; i++) advance(1000);
  advance(3000);
  assert.strictEqual(s.pet.where().act, 'idle');
  assert.strictEqual(s.wrap.classList.contains('moving'), false, 'no layer is kept for a pet that is not moving');
  const ck = s.pet.clock();
  let fired = 0, f0 = ck.frames, s0 = ck.steps;
  const t0 = clock;
  while (clock < t0 + 30000) { const before = timers.length; tick(16); fired += Math.max(0, before - timers.length); }
  assert.strictEqual(frames, 0, 'requestAnimationFrame is never asked for');
  assert.strictEqual(ck.frames - f0, 0, `not one step of motion in 30 s of standing still (${ck.frames - f0})`);
  assert.ok(ck.steps - s0 <= 60 && fired <= 120, `and only a handful of timer wake-ups (${fired} timers, ${ck.steps - s0} looks, in 30 s)`);
  assert.strictEqual(ck.rate, 0, 'the clock is stopped');
  // On its own, unattended: it still walks about now and then, but in
  // between it rests, with one breath every few seconds.
  s.pet.command('direct', false);
  let rest = 0, breaths = 0, was = false, total = 0;
  f0 = ck.frames;
  const t1 = clock;
  while (clock < t1 + 240000) {
    tick(16); total++;
    const c = s.svg().classList;
    if (c.contains('rest')) rest++;
    const b = c.contains('breath'); if (b && !was) breaths++; was = b;
  }
  assert.ok(rest > total * 0.3, `unattended it rests a good part of the time (${Math.round(rest / total * 100)}%)`);
  assert.ok(breaths >= 3, `taking a breath now and then (${breaths})`);
  assert.ok(ck.frames - f0 < 240 * 15 * 0.6, `it moves itself only part of the time (${ck.frames - f0} steps in 240 s)`);
  // You are back: it stops resting at once.
  const [x, y] = s.centre();
  s.pet.pointer(x + 300, y); advance(50);
  assert.strictEqual(s.svg().classList.contains('rest'), false, 'the cursor on the panel wakes the idle loops');
  // Walking takes frames, and stops taking them when it arrives.
  s.pet.command('direct', true); s.pet.command('walk', 300);
  f0 = ck.frames; advance(1000);
  assert.ok(ck.frames - f0 >= 11 && ck.frames - f0 <= 16, `a walk is stepped about ${E.RATES.move} times a second, not 60 (${ck.frames - f0})`);
  assert.strictEqual(s.wrap.classList.contains('moving'), true);
  advance(20000); f0 = ck.frames; advance(5000);
  assert.strictEqual(ck.frames - f0, 0, 'and not at all once it has arrived');
  assert.strictEqual(frames, 0, 'still no requestAnimationFrame');
});

test('paused (hidden window, panel off): nothing runs at all, and it picks up where it was', async () => {
  const d = duo();
  await run(3000);
  d.cast.pause(true);
  const ck = d.cast.clock();
  const s0 = ck.steps;
  const x0 = d.a.where().x;
  for (let i = 0; i < 4000; i++) tick(16);
  assert.strictEqual(ck.steps - s0, 0, 'the clock does not step while paused');
  assert.strictEqual(d.a.where().x, x0, 'nobody moves');
  assert.ok(d.stage.children.every((layer) => layer.classList.contains('paused')), 'the stylesheet is told to hold every animation');
  assert.ok(/\.pet-stage\.paused[^{]*\{\s*animation-play-state:\s*paused/.test(CSS));
  // Timers already set before the pause may still fire, but they do nothing and set no new ones.
  const left = timers.filter((t) => !t.dead).length;
  assert.ok(left <= 3, `nothing is waiting to run (${left} timers left)`);
  d.cast.pause(false);
  d.a.command('walk', x0 + 300);
  await run(600);
  assert.ok(ck.steps - s0 > 5 && d.a.where().x !== x0, 'resumed');
});

test('reduced motion: poses and words stay, decoration goes', () => {
  const s = solo({ character: 'mia' }, { calm: true });
  advance(4000);
  assert.ok(s.stage.classList.contains('calm'));
  s.pet.command('direct', true);
  for (let i = 0; i < 40 && s.pet.where().act !== 'idle'; i++) advance(1000);   // let it finish what it was doing
  advance(500);
  assert.ok(s.svg().classList.contains('rest'), 'the idle loops are off even with you there');
  assert.strictEqual(s.svg().classList.contains('breath'), false, 'and no breaths');
  const fx = s.stage.all('pet-fx')[0];
  s.pet.command('pet'); advance(300);
  assert.strictEqual(fx.children.filter((c) => c.classList.contains('pfx')).length, 0, 'no hearts, sparks or dust');
  assert.strictEqual(s.pet.where().act, 'love', 'the reaction itself still happens');
  s.pet.command('line', 'Hello'); advance(50);
  assert.ok(s.stage.all('pet-bubble')[0].classList.contains('show'), 'it still speaks');
  s.pet.command('walk', 400); advance(6000);
  assert.ok(Math.abs(s.pet.where().x - 400) < 10, 'and still walks where it is going');
  assert.ok(/\.pet-stage\.calm[^{]*\{\s*transition:\s*none/.test(CSS), 'the stylesheet drops the eased poses');
  s.pet.setCalm(false); advance(100);
  s.pet.pointer(500, 300); advance(100);
  assert.strictEqual(s.svg().classList.contains('rest'), false, 'turned off again, it comes back to life');
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log(`ok - ${name}`); }
  global.Date = RealDate;
  console.log(`pet duo: ${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
