// edgeline: SIGINT/SIGTERM delivered to the event loop.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream called RpcServer::stop() and QCoreApplication::quit() inside the
// signal handler (B1): neither is async-signal-safe. Here the handler only
// write()s one byte to a pipe, which is; a QSocketNotifier on the read end
// turns that into an ordinary signal on the loop. A self-pipe rather than
// signalfd, because signalfd needs the signals blocked, and a blocked mask is
// inherited by every child (ddcutil, providers), which could then not be
// stopped with SIGTERM.
#pragma once

#include <QObject>

class QSocketNotifier;

namespace xen {

class UnixSignals : public QObject {
    Q_OBJECT
public:
    explicit UnixSignals(QObject* parent = nullptr);
    ~UnixSignals() override;

    // Installs handlers for SIGINT and SIGTERM. False if the pipe failed.
    bool install();

signals:
    void received(int signo);

private:
    void drain();
    QSocketNotifier* m_notifier = nullptr;
};

} // namespace xen
