// SPDX-License-Identifier: GPL-3.0-or-later
// Store only the parts of a page transaction that changed. Match pages,
// profiles and tiles by ID so an unrelated reorder cannot retarget an edit.
(function (root) {
  'use strict';
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;
  const ids = (a) => a.map((v) => v.id);
  const keyed = (a) => Array.isArray(a) && a.every((v) => record(v) && typeof v.id === 'string') && new Set(ids(a)).size === a.length;
  const index = (a) => Object.fromEntries(a.map((v) => [v.id, v]));
  function delta(from, to) {
    if (from === to) return null;
    if (record(from) && record(to)) {
      const fields = [];
      for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
        const d = delta(own(from, k), own(to, k));
        if (d) fields.push([k, d]);
      }
      return fields.length ? { fields } : null;
    }
    if (keyed(from) && keyed(to)) {
      const members = delta(index(from), index(to));
      const order = deltaStrings(ids(from), ids(to));
      return members || order ? { members, order } : null;
    }
    return deltaStrings(from, to);
  }
  function deltaStrings(from, to) {
    return JSON.stringify(from) === JSON.stringify(to) ? null : { from, to };
  }
  function apply(current, change, undo = false) {
    if (!change) return current;
    const conflict = () => { throw new Error('This item was changed elsewhere. Your other edits are safe.'); };
    if (change.fields) {
      if (!record(current)) conflict();
      const out = { ...current };
      for (const [key, d] of change.fields) {
        const value = apply(own(current, key), d, undo);
        if (value === undefined) delete out[key];
        else Object.defineProperty(out, key, { value, writable: true, enumerable: true, configurable: true });
      }
      return out;
    }
    if ('members' in change) {
      if (!keyed(current)) conflict();
      const members = apply(index(current), change.members, undo);
      return apply(ids(current), change.order, undo).map((id) => members[id]);
    }
    const expected = undo ? change.to : change.from;
    if (delta(current, expected)) conflict();
    return structuredClone(undo ? change.from : change.to);
  }
  root.PageHistory = { delta, apply };
})(globalThis);
