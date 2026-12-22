// edgeline: the pages as they are now, and every way they change.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Holds the document and its revision over PagesStore. Whatever changes the
// pages comes through here: it is checked, written, counted and announced,
// in that order, so a refused or failed change leaves all of them alone.
#pragma once

#include <QJsonObject>
#include <QString>

#include <functional>
#include <optional>

namespace xen {

class PagesModel {
public:
    // `changed` runs after every change, with the snapshot() to send out.
    explicit PagesModel(std::function<void(const QJsonObject&)> changed) : m_changed(std::move(changed)) {}

    void load();
    // The document with its revision in "rev".
    [[nodiscard]] QJsonObject snapshot() const;

    // A whole document. With baseRev, a writer that started from an older
    // version is refused instead of silently undoing someone else's edit; it
    // re-reads and re-applies its change.
    bool set(const QJsonObject& doc, std::optional<qint64> baseRev, QString* error);
    // Brings an earlier copy back (a name from pages::revisions()). The copies
    // rotate with every save: a caller that says which one it was shown, by
    // its time, is refused if that name now holds another.
    bool restore(const QString& name, const QString& shownModified, QString* error);

    // Switching is not an edit, but the revision counts it: a writer that read
    // the pages before the switch would otherwise switch them back.
    bool activate(const QString& id, QString* error);
    // To the next (+1) or previous (-1) page of the running profile, around
    // the ends. From a page outside the profile: to its first page.
    bool step(int delta, QString* error);

private:
    bool commit(const QJsonObject& doc, QString* error);
    void announce();

    std::function<void(const QJsonObject&)> m_changed;
    QJsonObject m_doc;
    qint64 m_rev = 1;
};

} // namespace xen
