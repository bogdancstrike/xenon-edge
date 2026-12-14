// Xenon-Edge: the Dashboard editor's saved state.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The editor has no Save button: each change goes to the agent as it is
// made, and the page on screen is always the last one the agent accepted.
// This keeps count of the writes on their way and remembers the one that
// failed, so one indicator can say which of three things is true: saved,
// being saved, or not saved (with the change kept for a retry). It also says
// whether the page is the one the panel shows. No DOM and no clock of its own:
// the caller passes the time in, so a Node test can drive it.
(function (root) {
  'use strict';

  // minBusyMs: "Saving…" stays up at least this long, so a write that takes
  // a few milliseconds can still be seen to have happened.
  function create({ minBusyMs = 450 } = {}) {
    let pending = 0;
    let busySince = -Infinity;
    let failed = null;   // { error, job }
    return {
      // A write was queued.
      begin(now) { if (!pending) busySince = now; pending += 1; },
      // A write finished. ok: the agent took it. error: why it did not. With
      // neither, the write was dropped (the editor moved on) and nothing is
      // owed to the user.
      end(now, { ok = false, error = '', job = null } = {}) {
        pending = Math.max(0, pending - 1);
        if (ok) failed = null;
        else if (error) failed = { error: String(error), job };
        return this.phase(now);
      },
      // 'saving' | 'failed' | 'saved'. A failure shows at once; a success
      // waits out the rest of minBusyMs.
      phase(now) {
        if (pending > 0) return 'saving';
        if (failed) return 'failed';
        return now - busySince < minBusyMs ? 'saving' : 'saved';
      },
      // Milliseconds until phase() changes by time alone; 0 when it will not.
      settleIn(now) {
        if (pending > 0 || failed) return 0;
        return Math.max(0, Math.ceil(minBusyMs - (now - busySince)));
      },
      get error() { return failed ? failed.error : ''; },
      get pending() { return pending; },
      // The failed write, handed over for a retry (the failure is cleared;
      // the retry reports its own result).
      takeFailed() { const f = failed; failed = null; return f ? f.job : null; },
      dismiss() { failed = null; },
    };
  }

  // What the indicator shows: an icon and words, never colour alone.
  //   phase: from the machine; error: its message
  //   connected: the agent is there; live: the page edited is the panel's
  //   page; panelOn: the dashboard is showing on the panel
  function describe({ phase, error = '', connected = true, live = false, panelOn = false } = {}) {
    if (phase === 'failed') {
      return { kind: 'failed', icon: 'fa-solid fa-triangle-exclamation', text: `Not saved: ${error || 'unknown error'}`, retry: true,
        title: 'The last change did not reach the agent, so the page is as it was before it. Retry sends it again.' };
    }
    if (!connected) {
      return { kind: 'offline', icon: 'fa-solid fa-plug-circle-xmark', text: 'Agent offline', retry: false,
        title: 'The agent is not running, so changes cannot be saved. It reconnects by itself.' };
    }
    if (phase === 'saving') {
      return { kind: 'saving', icon: 'fa-solid fa-circle-notch fa-spin', text: 'Saving…', retry: false, title: 'Sending the change to the agent.' };
    }
    if (live && panelOn) {
      return { kind: 'live', icon: 'fa-solid fa-circle-check', text: 'Saved · on the panel', retry: false,
        title: 'Every change is saved as you make it. This page is on the panel now.' };
    }
    if (live) {
      return { kind: 'saved', icon: 'fa-solid fa-circle-check', text: 'Saved · panel is off', retry: false,
        title: 'Every change is saved as you make it. This is the panel\'s page; turn the dashboard on to see it.' };
    }
    return { kind: 'saved', icon: 'fa-regular fa-circle-check', text: 'Saved · not on the panel', retry: false,
      title: 'Every change is saved as you make it. The panel shows another page; Show on panel puts this one there.' };
  }

  root.EditorSave = { create, describe };
})(typeof window !== 'undefined' ? window : globalThis);
