// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/ProfileRules.h"

namespace xen {

void ProfileRules::setConfig(const rules::Config& cfg)
{
    m_cfg = cfg;
    if (!cfg.enabled)
        forget();
}

void ProfileRules::forget()
{
    m_before.clear();
    m_applied.clear();
}

QString ProfileRules::focus(const WindowInfo& win, const QString& active)
{
    if (!m_cfg.enabled)
        return {};
    const RuleMatch m = evaluateRules(win, m_cfg.rules, m_cfg.fallbackProfile.toStdString());
    QString target = QString::fromStdString(m.profile);
    if (target.isEmpty()) {
        // Nothing matched and no fallback. Put back whatever was active before
        // a rule last took over, if asked to, and otherwise leave it alone.
        if (!m_cfg.restoreOnUnfocus || m_applied.isEmpty() || m_before.isEmpty())
            return {};
        target = m_before;
        forget();
    } else if (m.matched && m_applied.isEmpty()) {
        m_before = active;
    }
    // Already there: do not churn the panel.
    if (target == active || !m_exists(target))
        return {};
    m_applied = m.matched ? target : QString();
    return target;
}

} // namespace xen
