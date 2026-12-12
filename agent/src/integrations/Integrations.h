// edgeline: the integrations SystemHub serves. See Integration.h for the rules
// read() and act() live by.
// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

#include "integrations/Integration.h"

#include <QByteArray>

namespace xen {

// NetworkManager (system bus): Wi-Fi, Ethernet, VPN.
class NetworkIntegration : public Integration {
    Q_OBJECT
public:
    NetworkIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// UPower (batteries, peripherals) and power-profiles-daemon (system bus).
class PowerIntegration : public Integration {
    Q_OBJECT
public:
    PowerIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// BlueZ (system bus).
class BluetoothIntegration : public Integration {
    Q_OBJECT
public:
    BluetoothIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// PipeWire through WirePlumber. WirePlumber has no D-Bus API for volumes,
// so this reads pw-dump's JSON and changes things with wpctl, both on the
// worker thread. Polled while watched.
class AudioIntegration : public Integration {
    Q_OBJECT
public:
    AudioIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    int pollMs() const override { return 1500; }
    // Pure, for tests: pw-dump's JSON to the audio state.
    static QJsonObject parsePwDump(const QByteArray& json);
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// systemd (user and system managers).
class ServicesIntegration : public Integration {
    Q_OBJECT
public:
    ServicesIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    int pollMs() const override { return 5000; }
    static bool validUnitName(const QString& name);
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// UDisks2 (system bus): drives, volumes, mount, unmount, eject.
class StorageIntegration : public Integration {
    Q_OBJECT
public:
    StorageIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// logind (system bus), hostname1, and the desktop's session manager.
class SessionIntegration : public Integration {
    Q_OBJECT
public:
    SessionIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// GNOME only: Do Not Disturb, Night Light, dark style. Settings through
// gsettings (dconf has no read API on the bus), live state from
// gnome-settings-daemon's Color interface; other desktops read as unavailable.
class DesktopIntegration : public Integration {
    Q_OBJECT
public:
    DesktopIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// Open windows, through the Xenon-Edge Companion shell extension (version 3):
// the list with titles, apps and screens, and focus / minimise / maximise /
// restore / snap / move to a screen / close on one.
class WindowsIntegration : public Integration {
    Q_OBJECT
public:
    WindowsIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override;
    void listen() override;
    // Pure, for tests: the companion's lists to the state.
    static QJsonObject shape(const QList<QVariantMap>& windows, const QList<QVariantMap>& screens);
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// CUPS. Its D-Bus side only announces events to subscribers, so status comes
// from lpstat, polled while watched.
class PrintersIntegration : public Integration {
    Q_OBJECT
public:
    PrintersIntegration(QThreadPool* pool, QObject* parent);
    QStringList actions() const override { return {}; }
    int pollMs() const override { return 15000; }
    // Pure, for tests: `LANG=C lpstat -p -d` and `lpstat -o` to the state.
    static QJsonObject parseLpstat(const QString& printers, const QString& jobs);
protected:
    QJsonObject read() override;
    bool act(const QString& a, const QJsonObject& p, QJsonObject& r, QString& e) override;
};

// Run a program on the worker thread with a timeout: {ok, stdout}.
bool runTool(const QString& program, const QStringList& args, QByteArray* out, QString* error, int timeoutMs = 4000);

} // namespace xen
