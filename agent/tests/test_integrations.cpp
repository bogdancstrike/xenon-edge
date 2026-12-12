// SPDX-License-Identifier: GPL-3.0-or-later
// The parts of the integration layer that are pure: PipeWire's dump, lpstat
// output and the unit-name check that guards services.control.
#include "check.h"
#include "integrations/Integrations.h"

#include <QJsonArray>

using xen::AudioIntegration;
using xen::PrintersIntegration;
using xen::ServicesIntegration;
using xen::WindowsIntegration;

int main()
{
    // ---- pw-dump
    const QByteArray dump = R"([
      {"id": 30, "type": "PipeWire:Interface:Metadata", "props": {"metadata.name": "default"},
       "metadata": [{"subject": 0, "key": "default.audio.sink", "type": "Spa:String:JSON", "value": {"name": "alsa_output.usb"}},
                    {"subject": 0, "key": "default.audio.source", "type": "Spa:String:JSON", "value": {"name": "alsa_input.mic"}}]},
      {"id": 51, "type": "PipeWire:Interface:Node", "info": {"props": {"media.class": "Audio/Sink", "node.name": "alsa_output.usb", "node.description": "USB Headset"},
        "params": {"Props": [{"channelVolumes": [0.125, 0.125], "mute": false}]}}},
      {"id": 52, "type": "PipeWire:Interface:Node", "info": {"props": {"media.class": "Audio/Sink", "node.name": "alsa_output.hdmi", "node.description": "HDMI"},
        "params": {"Props": [{"channelVolumes": [1.0, 1.0], "mute": true}]}}},
      {"id": 60, "type": "PipeWire:Interface:Node", "info": {"props": {"media.class": "Audio/Source", "node.name": "alsa_input.mic", "node.description": "Mic"},
        "params": {"Props": [{"channelVolumes": [0.729], "mute": false}]}}},
      {"id": 70, "type": "PipeWire:Interface:Node", "info": {"props": {"media.class": "Stream/Output/Audio", "application.name": "Firefox", "media.name": "Video"},
        "params": {"Props": [{"channelVolumes": [0.216, 0.216], "mute": false}]}}},
      {"id": 80, "type": "PipeWire:Interface:Node", "info": {"props": {"media.class": "Video/Source", "node.name": "cam"}}}
    ])";
    const QJsonObject a = AudioIntegration::parsePwDump(dump);
    CHECK(a.value(QStringLiteral("available")).toBool());
    CHECK(a.value(QStringLiteral("sinks")).toArray().size() == 2);
    CHECK(a.value(QStringLiteral("sources")).toArray().size() == 1);
    CHECK(a.value(QStringLiteral("streams")).toArray().size() == 1);
    // 0.125 linear is 50 % on wpctl's cubic scale.
    CHECK(a.value(QStringLiteral("output")).toObject().value(QStringLiteral("volume")).toInt() == 50);
    CHECK(a.value(QStringLiteral("output")).toObject().value(QStringLiteral("name")).toString() == QLatin1String("USB Headset"));
    CHECK(a.value(QStringLiteral("input")).toObject().value(QStringLiteral("volume")).toInt() == 90);
    const QJsonObject hdmi = a.value(QStringLiteral("sinks")).toArray().at(1).toObject();
    CHECK(hdmi.value(QStringLiteral("muted")).toBool());
    CHECK(!hdmi.value(QStringLiteral("default")).toBool());
    const QJsonObject ff = a.value(QStringLiteral("streams")).toArray().first().toObject();
    CHECK(ff.value(QStringLiteral("app")).toString() == QLatin1String("Firefox"));
    CHECK(ff.value(QStringLiteral("volume")).toInt() == 60);
    CHECK(ff.value(QStringLiteral("kind")).toString() == QLatin1String("playback"));
    CHECK(!AudioIntegration::parsePwDump("not json").value(QStringLiteral("available")).toBool());

    // ---- lpstat
    const QString lp =
        "printer Office_Laser is idle.  enabled since Thu 10 Dec 2026 09:00:00\n"
        "printer Label_Printer disabled since Thu 10 Dec 2026 08:00:00 -\n"
        "\tUnplugged or turned off\n"
        "printer Photo now printing Photo-42.  enabled since Thu 10 Dec 2026 10:00:00\n"
        "system default destination: Office_Laser\n";
    const QJsonObject pr = PrintersIntegration::parseLpstat(lp, "Photo-42 user 1024 Thu\nPhoto-43 user 2048 Thu\n");
    const QJsonArray list = pr.value(QStringLiteral("printers")).toArray();
    CHECK(list.size() == 3);
    CHECK(list.at(0).toObject().value(QStringLiteral("state")).toString() == QLatin1String("idle"));
    CHECK(list.at(0).toObject().value(QStringLiteral("default")).toBool());
    CHECK(list.at(1).toObject().value(QStringLiteral("state")).toString() == QLatin1String("disabled"));
    CHECK(list.at(1).toObject().value(QStringLiteral("message")).toString() == QLatin1String("Unplugged or turned off"));
    CHECK(list.at(2).toObject().value(QStringLiteral("state")).toString() == QLatin1String("printing"));
    CHECK(list.at(2).toObject().value(QStringLiteral("job")).toString() == QLatin1String("Photo-42"));
    CHECK(pr.value(QStringLiteral("jobs")).toInt() == 2);
    CHECK(PrintersIntegration::parseLpstat({}, {}).value(QStringLiteral("printers")).toArray().isEmpty());

    // ---- unit names
    CHECK(ServicesIntegration::validUnitName(QStringLiteral("docker.service")));
    CHECK(ServicesIntegration::validUnitName(QStringLiteral("getty@tty1.service")));
    CHECK(!ServicesIntegration::validUnitName(QStringLiteral("multi-user.target")));
    CHECK(!ServicesIntegration::validUnitName(QStringLiteral("x.service; reboot")));
    CHECK(!ServicesIntegration::validUnitName(QStringLiteral("a/b.service")));
    CHECK(!ServicesIntegration::validUnitName(QStringLiteral("")));
    // Windows: the companion's lists shaped, bad ids dropped, long text cut.
    {
        QVariantMap w1{ { "id", qlonglong(7) }, { "title", QString(400, QLatin1Char('x')) }, { "appId", "org.gnome.Nautilus.desktop" },
                        { "app", "Files" }, { "monitor", qlonglong(1) }, { "screen", "DP-2" }, { "minimized", false },
                        { "maximized", true }, { "focused", true } };
        QVariantMap bad{ { "id", qlonglong(0) }, { "title", "ghost" } };
        QVariantMap huge{ { "id", qlonglong(1) << 40 }, { "title", "too big" } };
        QVariantMap s1{ { "index", qlonglong(0) }, { "connector", "DP-1" }, { "name", "AORUS" }, { "primary", true } };
        const QJsonObject o = WindowsIntegration::shape({ w1, bad, huge }, { s1 });
        CHECK(o.value(QStringLiteral("available")).toBool());
        const QJsonArray ws = o.value(QStringLiteral("windows")).toArray();
        CHECK(ws.size() == 1);
        const QJsonObject w = ws.first().toObject();
        CHECK(w.value(QStringLiteral("id")).toDouble() == 7 && w.value(QStringLiteral("title")).toString().size() == 300);
        CHECK(w.value(QStringLiteral("screen")).toString() == QStringLiteral("DP-2") && w.value(QStringLiteral("maximized")).toBool());
        CHECK(o.value(QStringLiteral("screens")).toArray().first().toObject().value(QStringLiteral("name")).toString() == QStringLiteral("AORUS"));
        QList<QVariantMap> many;
        for (int i = 1; i <= 90; i++) many.append(QVariantMap{ { "id", qlonglong(i) } });
        CHECK(WindowsIntegration::shape(many, {}).value(QStringLiteral("windows")).toArray().size() == 60);
    }
    return xen::test::report("integrations");
}
