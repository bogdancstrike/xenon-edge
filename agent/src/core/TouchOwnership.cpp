// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/TouchOwnership.h"

namespace xen {

bool TouchOwnership::request(bool theme, std::uint64_t client)
{
    m_owner = theme ? client : 0;
    if (theme == m_theme)
        return false;
    m_theme = theme;
    if (!theme)
        forgetContacts();
    return true;
}

bool TouchOwnership::clientGone(std::uint64_t client)
{
    return m_theme && client == m_owner && request(false, 0);
}

bool TouchOwnership::ignores(int contact, Phase phase, bool inLockZone, bool owned)
{
    if (owned && phase == Phase::Begin && inLockZone)
        m_ignored.insert(contact);
    if (phase == Phase::End)
        return m_ignored.erase(contact) > 0;
    return m_ignored.count(contact) > 0;
}

} // namespace xen
