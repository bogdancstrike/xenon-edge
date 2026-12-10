// EdgeLine UI: double-click a slider's knob to put it back to its default.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Any <input type=range data-default="N"> takes part. Only a double-click on
// the knob itself counts: a double-click elsewhere on the track keeps its
// normal meaning (jump there). The reset goes through the slider's own
// `input` and `change` handlers, so it is written to the panel exactly as a
// drag to that value would be.
'use strict';

// Chromium draws a 16 px knob (styles.css) whose centre travels from
// left + r to right - r as the value goes from min to max.
const SLIDER_THUMB_PX = 16;
const SLIDER_HIT_SLOP_PX = 4;

function sliderThumbCenter(left, width, min, max, value, thumbPx = SLIDER_THUMB_PX) {
  const span = max - min;
  const frac = span > 0 ? Math.min(1, Math.max(0, (value - min) / span)) : 0;
  return left + thumbPx / 2 + frac * (width - thumbPx);
}

function sliderThumbHit(clientX, left, width, min, max, value,
                        thumbPx = SLIDER_THUMB_PX, slop = SLIDER_HIT_SLOP_PX) {
  return Math.abs(clientX - sliderThumbCenter(left, width, min, max, value, thumbPx))
    <= thumbPx / 2 + slop;
}

// Clamps to [min, max] and rounds to the slider's step, as the input would.
function sliderDefaultValue(def, min, max, step = 1) {
  const s = step > 0 ? step : 1;
  const v = Math.round((Math.min(max, Math.max(min, def)) - min) / s) * s + min;
  return Number(v.toFixed(6));
}

if (typeof document !== 'undefined') {
  // The first press of a double-click on the track makes the knob jump under
  // the pointer, so by dblclick time it is always "on the knob". Judge by where
  // the knob was when that first press began.
  let firstPress = null;
  document.addEventListener('mousedown', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'range' && e.detail <= 1)
      firstPress = { input: t, value: Number(t.value) };
  }, true);
  document.addEventListener('dblclick', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'range' || input.disabled) return;
    if (input.dataset.default === undefined || input.dataset.default === '') return;
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const r = input.getBoundingClientRect();
    const before = firstPress && firstPress.input === input ? firstPress.value : Number(input.value);
    if (!sliderThumbHit(e.clientX, r.left, r.width, min, max, before)) return;
    const target = sliderDefaultValue(Number(input.dataset.default), min, max, Number(input.step || 1));
    e.preventDefault();
    if (Number(input.value) === target) return;
    input.value = String(target);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

if (typeof module !== 'undefined')
  module.exports = { sliderThumbCenter, sliderThumbHit, sliderDefaultValue, SLIDER_THUMB_PX };
