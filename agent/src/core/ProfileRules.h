// edgeline: which picture profile the focused app asks for.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// AppRules says which rule matches a window; this remembers what a rule
// replaced, so leaving the app can put it back.
#pragma once

#include "core/RulesStore.h"

#include <functional>

namespace xen {

class ProfileRules {
public:
    // `exists`: is there a profile with this name?
    explicit ProfileRules(std::function<bool(const QString&)> exists) : m_exists(std::move(exists)) {}

    [[nodiscard]] const rules::Config& config() const { return m_cfg; }
    // Switching rules off also forgets what a rule replaced.
    void setConfig(const rules::Config& cfg);
    void forget();

    // The focus moved to `win` while `active` is the running profile. Returns
    // the profile to apply now, or nothing to leave the panel as it is.
    QString focus(const WindowInfo& win, const QString& active);

    // The profile a rule put on, empty when none did.
    [[nodiscard]] QString applied() const { return m_applied; }

private:
    std::function<bool(const QString&)> m_exists;
    rules::Config m_cfg;
    QString m_before;    // the profile from before a rule took over
    QString m_applied;
};

} // namespace xen
