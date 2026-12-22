// edgeline: who the panel's touch belongs to.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// In "theme" mode the panel's own interface gets touch; in "desktop" mode the
// desktop does. The client that asked for theme mode owns it, and when that
// client goes away touch goes back, or nothing on the panel would react.
// Pure: the caller grabs or lets go when a call says the mode changed.
#pragma once

#include <cstdint>
#include <set>

namespace xen {

class TouchOwnership {
public:
    [[nodiscard]] bool theme() const { return m_theme; }
    [[nodiscard]] const char* mode() const { return m_theme ? "theme" : "desktop"; }

    // Both return true when the mode changed. Asking for theme mode while it
    // is on hands it to the new client.
    bool request(bool theme, std::uint64_t client);
    bool clientGone(std::uint64_t client);

    enum class Phase { Begin, Update, End };
    // Is this contact to be ignored? Judged on where it STARTED: a palm that
    // lands in the lock zone and slides out is still the palm to ignore.
    // Only a contact that begins while the agent owns touch can be.
    bool ignores(int contact, Phase phase, bool inLockZone, bool owned);
    void forgetContacts() { m_ignored.clear(); }

private:
    bool m_theme = false;
    std::uint64_t m_owner = 0;
    std::set<int> m_ignored;
};

} // namespace xen
