// SPDX-License-Identifier: GPL-3.0-or-later
#include "input/GrabPolicy.h"

namespace xen::input {

GrabPolicy::Action GrabPolicy::request(bool wantGrab, const std::vector<int>& activeIds, int64_t nowMs)
{
    m_want = wantGrab;
    if (wantGrab) {
        m_pendingSince = -1;   // a pending ungrab is cancelled
        if (m_grabbed)
            return Action::None;
        m_grabbed = true;
        m_foreign.insert(activeIds.begin(), activeIds.end());
        return Action::Grab;
    }
    if (!m_grabbed)
        return Action::None;
    if (activeIds.empty()) {
        m_grabbed = false;
        m_pendingSince = -1;
        return Action::Ungrab;
    }
    if (m_pendingSince < 0)
        m_pendingSince = nowMs;
    return Action::None;
}

GrabPolicy::Action GrabPolicy::onContactEnd(int id, int activeCount, int64_t nowMs)
{
    (void)nowMs;
    m_foreign.erase(id);
    if (m_pendingSince >= 0 && activeCount == 0) {
        m_pendingSince = -1;
        m_grabbed = false;
        return Action::Ungrab;
    }
    return Action::None;
}

GrabPolicy::Action GrabPolicy::onTick(int64_t nowMs)
{
    if (m_pendingSince >= 0 && nowMs - m_pendingSince >= m_timeoutMs) {
        m_pendingSince = -1;
        m_grabbed = false;
        return Action::Ungrab;
    }
    return Action::None;
}

void GrabPolicy::deviceReset()
{
    m_grabbed = false;
    m_pendingSince = -1;
    m_foreign.clear();
}

GrabPolicy::Action GrabPolicy::restore(const std::vector<int>& activeIds, int64_t nowMs)
{
    if (!m_want)
        return Action::None;
    return request(true, activeIds, nowMs);
}

} // namespace xen::input
