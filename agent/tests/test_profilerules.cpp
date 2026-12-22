// SPDX-License-Identifier: GPL-3.0-or-later
// Which picture profile an app asks for, and what comes back afterwards.
#include "check.h"
#include "core/ProfileRules.h"

using namespace xen;

static WindowInfo app(const char* name) { return { name, name, "", {}, true }; }
static AppRule rule(const char* name, const char* profile) { return { name, name, MatchOn::WmClass, profile, true }; }

int main()
{
    ProfileRules r([](const QString& n) { return n != QLatin1String("Gone"); });
    rules::Config cfg;
    cfg.rules = { rule("blender", "Work"), rule("game", "Game"), rule("old", "Gone") };
    QString active = "Day";
    const auto focus = [&](const char* name) {
        const QString p = r.focus(app(name), active);
        if (!p.isEmpty()) active = p;
        return p;
    };

    r.setConfig(cfg);
    CHECK(focus("blender").isEmpty());   // rules are off
    cfg.enabled = true;
    r.setConfig(cfg);

    // AC-8.8.3: from an app with a rule to one without.
    CHECK(focus("blender") == "Work" && r.applied() == "Work");
    CHECK(focus("editor") == "Day" && r.applied().isEmpty());
    CHECK(focus("editor").isEmpty());    // once

    // From rule to rule: what comes back is from before the first.
    CHECK(focus("blender") == "Work");
    CHECK(focus("blender").isEmpty());   // already there
    CHECK(focus("game") == "Game");
    CHECK(focus("editor") == "Day");

    // The app wants what is on already: nothing to do, nothing to put back.
    active = "Work";
    CHECK(focus("blender").isEmpty() && focus("editor").isEmpty() && active == "Work");
    // A rule whose profile was deleted leaves the panel alone.
    CHECK(focus("old").isEmpty() && focus("editor").isEmpty());

    // Without "restore", the rule's picture stays.
    active = "Day";
    cfg.restoreOnUnfocus = false;
    r.setConfig(cfg);
    CHECK(focus("game") == "Game" && focus("editor").isEmpty() && active == "Game");
    cfg.restoreOnUnfocus = true;
    r.forget();

    // A fallback wins over going back.
    cfg.fallbackProfile = "Base";
    r.setConfig(cfg);
    CHECK(focus("blender") == "Work" && focus("editor") == "Base" && r.applied().isEmpty());

    // Switching rules off forgets what they replaced.
    cfg.fallbackProfile.clear();
    r.setConfig(cfg);
    focus("game");
    cfg.enabled = false;
    r.setConfig(cfg);
    CHECK(r.applied().isEmpty());
    cfg.enabled = true;
    r.setConfig(cfg);
    CHECK(focus("editor").isEmpty() && active == "Game");
    return xen::test::report("profilerules");
}
