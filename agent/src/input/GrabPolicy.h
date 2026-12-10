// edgeline: when to take and release the exclusive touch grab.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pure state machine (design.md "Grab transitions"):
// - Grab is immediate. Contacts already down at that moment are "foreign":
//   the compositor saw them begin, so they are never delivered to the stage,
//   and are forgotten when they lift.
// - Ungrab waits until every contact has lifted, so the compositor never sees
//   a touch begin halfway through, with a 2 s safety timeout.
#pragma once

#include <cstdint>
#include <set>
#include <vector>

namespace xen::input {

class GrabPolicy {
public:
    enum class Action { None, Grab, Ungrab };

    explicit GrabPolicy(int64_t ungrabTimeoutMs = 2000) : m_timeoutMs(ungrabTimeoutMs) {}

    // The owner changed its mind. activeIds: contacts down right now.
    Action request(bool wantGrab, const std::vector<int>& activeIds, int64_t nowMs);
    // A contact ended; activeCount is what remains down.
    Action onContactEnd(int id, int activeCount, int64_t nowMs);
    // Periodic check for the ungrab timeout.
    Action onTick(int64_t nowMs);
    // The device went away or was reopened: a fresh fd is not grabbed.
    void deviceReset();

    [[nodiscard]] bool grabbed() const { return m_grabbed; }
    [[nodiscard]] bool wanted() const { return m_want; }
    [[nodiscard]] bool ungrabPending() const { return m_pendingSince >= 0; }
    [[nodiscard]] bool isForeign(int id) const { return m_foreign.count(id) != 0; }
    // After deviceReset(), with the device open again: grab if wanted.
    Action restore(const std::vector<int>& activeIds, int64_t nowMs);

private:
    int64_t m_timeoutMs;
    bool m_want = false;
    bool m_grabbed = false;
    int64_t m_pendingSince = -1;
    std::set<int> m_foreign;
};

} // namespace xen::input
