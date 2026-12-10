// edgeline: external tools' paths and versions, resolved once.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream ran `which` and `<tool> --version` synchronously on every state.all
// and system.info (B2): several processes and up to seconds of a frozen loop
// per call. Paths now come from a PATH lookup in-process (no spawn); versions
// are asked once, asynchronously, at startup, and every snapshot reads the
// cache. An unknown version is an empty string until the answer arrives.
#pragma once

#include <QHash>
#include <QObject>
#include <QString>

namespace xen {

class ToolInfo : public QObject {
    Q_OBJECT
public:
    static ToolInfo& instance();

    // Resolve paths now and start the version queries. Idempotent.
    void start();

    [[nodiscard]] QString path(const QString& tool) const { return m_paths.value(tool); }
    [[nodiscard]] QString version(const QString& tool) const { return m_versions.value(tool); }
    [[nodiscard]] bool ready() const { return m_pending == 0 && m_started; }

    // "ddcutil 2.2.1" style output -> "2.2.1". Exposed for tests.
    static QString parseVersion(const QString& output);

signals:
    void changed();

private:
    ToolInfo() = default;
    QHash<QString, QString> m_paths;
    QHash<QString, QString> m_versions;
    int m_pending = 0;
    bool m_started = false;
};

} // namespace xen
