// SPDX-License-Identifier: GPL-3.0-or-later
#include "integrations/DBusUtil.h"
#include "integrations/Integrations.h"

#include <QDBusObjectPath>
#include <QJsonArray>
#include <QRegularExpression>

#include <limits>

namespace xen {
namespace {

const QString S = QStringLiteral("org.freedesktop.systemd1");
const QString P = QStringLiteral("/org/freedesktop/systemd1");
const QString MGR = QStringLiteral("org.freedesktop.systemd1.Manager");
constexpr int kMaxPerScope = 120;

struct Unit {
    QString name, description, load, active, sub, path;
};

QList<Unit> listUnits(const QDBusConnection& bus)
{
    QList<Unit> out;
    const QDBusMessage r = dbx::call(bus, S, P, MGR, QStringLiteral("ListUnits"), {}, 3000);
    if (r.type() != QDBusMessage::ReplyMessage || r.arguments().isEmpty())
        return out;
    // a(ssssssouso)
    const QDBusArgument arg = r.arguments().first().value<QDBusArgument>();
    arg.beginArray();
    while (!arg.atEnd()) {
        Unit u;
        QString following, jobType;
        QDBusObjectPath unitPath, jobPath;
        uint jobId = 0;
        arg.beginStructure();
        arg >> u.name >> u.description >> u.load >> u.active >> u.sub >> following >> unitPath >> jobId >> jobType >> jobPath;
        arg.endStructure();
        u.path = unitPath.path();
        out.append(u);
    }
    arg.endArray();
    return out;
}

QJsonArray scope(const QDBusConnection& bus, const QString& name, int* failed, int* running)
{
    QList<QJsonObject> rows;
    for (const Unit& u : listUnits(bus)) {
        if (!u.name.endsWith(QLatin1String(".service")) || u.load != QLatin1String("loaded"))
            continue;
        const bool isFailed = u.active == QLatin1String("failed");
        const bool isUp = u.active == QLatin1String("active") || u.active == QLatin1String("activating")
            || u.active == QLatin1String("reloading");
        if (!isFailed && !isUp)
            continue;
        if (isFailed) ++*failed;
        if (u.sub == QLatin1String("running")) ++*running;
        QJsonObject j{ { QStringLiteral("name"), u.name },
                       { QStringLiteral("description"), u.description },
                       { QStringLiteral("active"), u.active },
                       { QStringLiteral("sub"), u.sub },
                       { QStringLiteral("scope"), name } };
        if (u.sub == QLatin1String("running")) {
            const QVariantMap s = dbx::getAll(bus, S, u.path, QStringLiteral("org.freedesktop.systemd1.Service"));
            const qulonglong mem = s.value(QStringLiteral("MemoryCurrent")).toULongLong();
            if (mem != std::numeric_limits<qulonglong>::max() && mem > 0)
                j.insert(QStringLiteral("memory"), double(mem));
            if (const uint pid = s.value(QStringLiteral("MainPID")).toUInt())
                j.insert(QStringLiteral("pid"), int(pid));
            const qulonglong cpu = s.value(QStringLiteral("CPUUsageNSec")).toULongLong();
            if (cpu != std::numeric_limits<qulonglong>::max())
                j.insert(QStringLiteral("cpuNs"), double(cpu));
        }
        rows.append(j);
    }
    // Failed first, then the heaviest.
    std::sort(rows.begin(), rows.end(), [](const QJsonObject& a, const QJsonObject& b) {
        const bool fa = a.value(QStringLiteral("active")).toString() == QLatin1String("failed");
        const bool fb = b.value(QStringLiteral("active")).toString() == QLatin1String("failed");
        if (fa != fb) return fa;
        return a.value(QStringLiteral("memory")).toDouble() > b.value(QStringLiteral("memory")).toDouble();
    });
    QJsonArray out;
    for (int i = 0; i < rows.size() && i < kMaxPerScope; ++i)
        out.append(rows.at(i));
    return out;
}

} // namespace

bool ServicesIntegration::validUnitName(const QString& name)
{
    static const QRegularExpression re(QStringLiteral("^[A-Za-z0-9:_.@\\\\-]{1,200}\\.service$"));
    return re.match(name).hasMatch();
}

ServicesIntegration::ServicesIntegration(QThreadPool* pool, QObject* parent)
    : Integration(QStringLiteral("services"), pool, parent) {}

QStringList ServicesIntegration::actions() const { return { QStringLiteral("control") }; }

QJsonObject ServicesIntegration::read()
{
    QJsonObject o;
    int failed = 0, running = 0;
    const QDBusConnection sys = QDBusConnection::systemBus();
    const QDBusConnection user = QDBusConnection::sessionBus();
    const bool haveSys = dbx::running(sys, S);
    const bool haveUser = dbx::running(user, S);
    o.insert(QStringLiteral("available"), haveSys || haveUser);
    if (!haveSys && !haveUser) {
        o.insert(QStringLiteral("reason"), QStringLiteral("systemd is not running"));
        return o;
    }
    o.insert(QStringLiteral("system"), haveSys ? scope(sys, QStringLiteral("system"), &failed, &running) : QJsonArray());
    o.insert(QStringLiteral("user"), haveUser ? scope(user, QStringLiteral("user"), &failed, &running) : QJsonArray());
    o.insert(QStringLiteral("failed"), failed);
    o.insert(QStringLiteral("running"), running);
    if (haveSys)
        o.insert(QStringLiteral("systemState"), dbx::get(sys, S, P, MGR, QStringLiteral("SystemState")).toString());
    return o;
}

bool ServicesIntegration::act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e)
{
    if (a != QLatin1String("control")) {
        e = QStringLiteral("unknown action");
        return false;
    }
    const QString name = p.value(QStringLiteral("name")).toString();
    const QString what = p.value(QStringLiteral("action")).toString();
    const bool system = p.value(QStringLiteral("scope")).toString() == QLatin1String("system");
    if (!validUnitName(name)) {
        e = QStringLiteral("'name' must be a .service unit");
        return false;
    }
    QString method;
    if (what == QLatin1String("start")) method = QStringLiteral("StartUnit");
    else if (what == QLatin1String("stop")) method = QStringLiteral("StopUnit");
    else if (what == QLatin1String("restart")) method = QStringLiteral("RestartUnit");
    else { e = QStringLiteral("'action' must be start, stop or restart"); return false; }
    // System units go through polkit, which may ask for a password.
    const QDBusMessage m = dbx::call(system ? QDBusConnection::systemBus() : QDBusConnection::sessionBus(), S, P, MGR, method,
                                     { name, QStringLiteral("replace") }, dbx::kActionTimeoutMs, system);
    e = dbx::errorOf(m);
    if (e.isEmpty())
        r.insert(QStringLiteral("job"), m.arguments().isEmpty() ? QString() : dbx::toPath(m.arguments().first()));
    return e.isEmpty();
}

} // namespace xen
