// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/Subscriptions.h"

#include <algorithm>

namespace xen {

void Subscriptions::subscribe(const std::string& topic, Client c, int intervalMs)
{
    m_topics[topic][c] = intervalMs;
}

bool Subscriptions::unsubscribe(const std::string& topic, Client c)
{
    auto it = m_topics.find(topic);
    if (it == m_topics.end())
        return false;
    const bool had = it->second.erase(c) > 0;
    if (it->second.empty())
        m_topics.erase(it);
    return had;
}

std::map<std::string, bool> Subscriptions::dropClient(Client c)
{
    std::map<std::string, bool> affected;
    for (auto it = m_topics.begin(); it != m_topics.end();) {
        if (it->second.erase(c) > 0)
            affected[it->first] = true;
        if (it->second.empty())
            it = m_topics.erase(it);
        else
            ++it;
    }
    return affected;
}

bool Subscriptions::active(const std::string& topic) const
{
    return subscribers(topic) > 0;
}

int Subscriptions::subscribers(const std::string& topic) const
{
    const auto it = m_topics.find(topic);
    return it == m_topics.end() ? 0 : int(it->second.size());
}

bool Subscriptions::isSubscribed(const std::string& topic, Client c) const
{
    const auto it = m_topics.find(topic);
    return it != m_topics.end() && it->second.count(c) > 0;
}

int Subscriptions::interval(const std::string& topic, int lo, int hi, int fallback) const
{
    int best = 0;
    const auto it = m_topics.find(topic);
    if (it != m_topics.end())
        for (const auto& [client, ms] : it->second)
            if (ms > 0 && (best == 0 || ms < best))
                best = ms;
    return std::clamp(best > 0 ? best : fallback, lo, hi);
}

} // namespace xen
