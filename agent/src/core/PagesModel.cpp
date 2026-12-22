// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/PagesModel.h"

#include "core/Pages.h"
#include "core/PagesStore.h"

#include <QJsonArray>

namespace xen {

void PagesModel::load() { m_doc = pages::load(); }

QJsonObject PagesModel::snapshot() const
{
    QJsonObject o = m_doc;
    o.insert(QStringLiteral("rev"), m_rev);
    return o;
}

void PagesModel::announce()
{
    ++m_rev;
    m_changed(snapshot());
}

bool PagesModel::commit(const QJsonObject& doc, QString* error)
{
    QJsonObject n = pages::normalise(doc);
    n.remove(QStringLiteral("rev"));
    if (!pages::validate(n, error) || !pages::save(n, error))
        return false;
    m_doc = n;
    announce();
    return true;
}

bool PagesModel::set(const QJsonObject& doc, std::optional<qint64> baseRev, QString* error)
{
    if (baseRev && *baseRev != m_rev) {
        *error = QStringLiteral("conflict: pages changed since rev %1 (now %2)").arg(*baseRev).arg(m_rev);
        return false;
    }
    if (doc.isEmpty()) {
        *error = QStringLiteral("'doc' is required");
        return false;
    }
    return commit(doc, error);
}

bool PagesModel::restore(const QString& name, const QString& shownModified, QString* error)
{
    if (!shownModified.isEmpty()) {
        for (const pages::Revision& v : pages::revisions())
            if (v.name == name && v.modified.toString(Qt::ISODate) != shownModified) {
                *error = QStringLiteral("changed: %1 is no longer the version that was listed; list them again").arg(name);
                return false;
            }
    }
    // Through the same door as any other change, so the pages it replaces
    // become pages.json.1 and the restore can be undone the same way.
    QJsonObject doc;
    return pages::readRevision(name, &doc, error) && commit(doc, error);
}

bool PagesModel::activate(const QString& id, QString* error)
{
    bool found = false;
    for (const QJsonValue& v : m_doc.value(QStringLiteral("pages")).toArray())
        found |= v.toObject().value(QStringLiteral("id")).toString() == id;
    if (!found) {
        *error = QStringLiteral("no page with id '%1'").arg(id);
        return false;
    }
    if (m_doc.value(QStringLiteral("active")).toString() == id)
        return true;
    if (!pages::saveActive(id, error))
        return false;
    m_doc.insert(QStringLiteral("active"), id);
    announce();
    return true;
}

bool PagesModel::step(int delta, QString* error)
{
    const QStringList list = pages::runningPages(m_doc);
    if (list.isEmpty())
        return true;
    const qsizetype n = list.size();
    const qsizetype cur = list.indexOf(m_doc.value(QStringLiteral("active")).toString());
    return activate(list.at(cur < 0 ? 0 : ((cur + delta) % n + n) % n), error);
}

} // namespace xen
