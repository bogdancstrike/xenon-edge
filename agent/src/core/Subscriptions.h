// edgeline: who is subscribed to which stream, per connection.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream had global stream switches: one client calling sensors.stream false
// stopped the panel's own feed (B8). Here every connection holds its own
// subscription with the interval it asked for; a stream runs while anyone is
// subscribed, at the fastest interval anyone asked for, and a connection that
// goes away takes its subscriptions with it. Pure, so the rules are tested
// without sockets.
#pragma once

#include <cstdint>
#include <map>
#include <string>

namespace xen {

class Subscriptions {
public:
    using Client = uint64_t;

    // Adds or updates. intervalMs <= 0 means "no preference".
    void subscribe(const std::string& topic, Client c, int intervalMs = 0);
    // Returns true if the client was subscribed.
    bool unsubscribe(const std::string& topic, Client c);
    // Drops every subscription the client holds. Returns the topics affected.
    std::map<std::string, bool> dropClient(Client c);

    [[nodiscard]] bool active(const std::string& topic) const;
    [[nodiscard]] int subscribers(const std::string& topic) const;
    [[nodiscard]] bool isSubscribed(const std::string& topic, Client c) const;

    // The minimum requested interval, clamped to [lo, hi]. `fallback` (also
    // clamped) when nobody stated a preference or nobody is subscribed.
    [[nodiscard]] int interval(const std::string& topic, int lo, int hi, int fallback) const;

private:
    std::map<std::string, std::map<Client, int>> m_topics;
};

} // namespace xen
