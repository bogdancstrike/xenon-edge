// edgeline: NVIDIA telemetry through NVML, loaded at runtime.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream forked nvidia-smi every second. NVML is the library nvidia-smi is
// built on; it ships with the driver (libnvidia-ml.so.1), so it is dlopen()ed
// rather than linked: a machine without an NVIDIA driver still runs the agent,
// and the package does not depend on any driver version. Only the handful of
// entry points used here are declared, with the ABI from nvml.h.
#pragma once

#include "core/Gpus.h"

#include <QList>
#include <QString>

namespace xen {

class Nvml {
public:
    static Nvml& instance();

    // Loads and initialises on first call. False if the library or a GPU is
    // missing; error() says which.
    bool available();
    [[nodiscard]] QString error() const { return m_error; }

    // One entry per GPU, source "nvml". Empty if unavailable.
    QList<GpuInfo> read();

private:
    Nvml() = default;
    ~Nvml();
    bool load();

    void* m_lib = nullptr;
    bool m_tried = false;
    bool m_ok = false;
    QString m_error;
    struct Fns;
    Fns* m_fn = nullptr;
};

} // namespace xen
