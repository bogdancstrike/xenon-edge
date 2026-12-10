// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/NvmlGpu.h"

#include <dlfcn.h>

namespace xen {
namespace {

using nvmlReturn_t = int;
using nvmlDevice_t = void*;
constexpr nvmlReturn_t NVML_SUCCESS = 0;
constexpr unsigned NVML_TEMPERATURE_GPU = 0;
constexpr unsigned NVML_CLOCK_GRAPHICS = 0;
constexpr unsigned NVML_CLOCK_MEM = 2;

struct nvmlUtilization_t {
    unsigned gpu;
    unsigned memory;
};
struct nvmlMemory_t {
    unsigned long long total;
    unsigned long long free;
    unsigned long long used;
};
// v2 splits out memory the driver reserves; "used" then matches what
// nvidia-smi prints (v1 counts the reservation as used).
struct nvmlMemory_v2_t {
    unsigned version;
    unsigned long long total;
    unsigned long long reserved;
    unsigned long long free;
    unsigned long long used;
};
constexpr unsigned kNvmlMemoryV2 = unsigned(sizeof(nvmlMemory_v2_t)) | (2u << 24);

} // namespace

struct Nvml::Fns {
    nvmlReturn_t (*init)() = nullptr;
    nvmlReturn_t (*shutdown)() = nullptr;
    nvmlReturn_t (*count)(unsigned*) = nullptr;
    nvmlReturn_t (*handle)(unsigned, nvmlDevice_t*) = nullptr;
    nvmlReturn_t (*uuid)(nvmlDevice_t, char*, unsigned) = nullptr;
    nvmlReturn_t (*name)(nvmlDevice_t, char*, unsigned) = nullptr;
    nvmlReturn_t (*temp)(nvmlDevice_t, unsigned, unsigned*) = nullptr;
    nvmlReturn_t (*util)(nvmlDevice_t, nvmlUtilization_t*) = nullptr;
    nvmlReturn_t (*mem)(nvmlDevice_t, nvmlMemory_t*) = nullptr;
    nvmlReturn_t (*mem2)(nvmlDevice_t, nvmlMemory_v2_t*) = nullptr;
    nvmlReturn_t (*power)(nvmlDevice_t, unsigned*) = nullptr;
    nvmlReturn_t (*clock)(nvmlDevice_t, unsigned, unsigned*) = nullptr;
    nvmlReturn_t (*fan)(nvmlDevice_t, unsigned*) = nullptr;
    const char* (*errorString)(nvmlReturn_t) = nullptr;
};

Nvml& Nvml::instance()
{
    static Nvml n;
    return n;
}

Nvml::~Nvml()
{
    if (m_ok && m_fn && m_fn->shutdown)
        m_fn->shutdown();
    delete m_fn;
    // The library is intentionally not dlclose()d: NVML keeps threads around
    // and unloading it under them at exit has crashed other programs.
}

bool Nvml::load()
{
    m_lib = dlopen("libnvidia-ml.so.1", RTLD_NOW | RTLD_LOCAL);
    if (!m_lib) {
        m_error = QStringLiteral("libnvidia-ml.so.1 not found (no NVIDIA driver)");
        return false;
    }
    m_fn = new Fns;
    auto sym = [this](const char* n) { return dlsym(m_lib, n); };
    // Plain C function pointers; the cast is the documented dlsym idiom.
#define XEN_NVML(field, name) m_fn->field = reinterpret_cast<decltype(m_fn->field)>(sym(name))
    XEN_NVML(init, "nvmlInit_v2");
    XEN_NVML(shutdown, "nvmlShutdown");
    XEN_NVML(count, "nvmlDeviceGetCount_v2");
    XEN_NVML(handle, "nvmlDeviceGetHandleByIndex_v2");
    XEN_NVML(uuid, "nvmlDeviceGetUUID");
    XEN_NVML(name, "nvmlDeviceGetName");
    XEN_NVML(temp, "nvmlDeviceGetTemperature");
    XEN_NVML(util, "nvmlDeviceGetUtilizationRates");
    XEN_NVML(mem, "nvmlDeviceGetMemoryInfo");
    XEN_NVML(mem2, "nvmlDeviceGetMemoryInfo_v2");
    XEN_NVML(power, "nvmlDeviceGetPowerUsage");
    XEN_NVML(clock, "nvmlDeviceGetClockInfo");
    XEN_NVML(fan, "nvmlDeviceGetFanSpeed");
    XEN_NVML(errorString, "nvmlErrorString");
#undef XEN_NVML
    if (!m_fn->init || !m_fn->count || !m_fn->handle) {
        m_error = QStringLiteral("libnvidia-ml.so.1 lacks the v2 entry points");
        return false;
    }
    const nvmlReturn_t rc = m_fn->init();
    if (rc != NVML_SUCCESS) {
        m_error = QStringLiteral("nvmlInit failed: %1")
                      .arg(m_fn->errorString ? QString::fromUtf8(m_fn->errorString(rc))
                                             : QString::number(rc));
        return false;
    }
    unsigned n = 0;
    if (m_fn->count(&n) != NVML_SUCCESS || n == 0) {
        m_error = QStringLiteral("NVML reports no NVIDIA GPU");
        m_fn->shutdown();
        return false;
    }
    return true;
}

bool Nvml::available()
{
    if (!m_tried) {
        m_tried = true;
        m_ok = load();
    }
    return m_ok;
}

QList<GpuInfo> Nvml::read()
{
    QList<GpuInfo> out;
    if (!available())
        return out;
    unsigned n = 0;
    if (m_fn->count(&n) != NVML_SUCCESS)
        return out;
    for (unsigned i = 0; i < n; ++i) {
        nvmlDevice_t dev = nullptr;
        if (m_fn->handle(i, &dev) != NVML_SUCCESS)
            continue;
        GpuInfo g;
        g.source = QStringLiteral("nvml");
        char buf[96] = {};
        if (m_fn->uuid && m_fn->uuid(dev, buf, sizeof buf) == NVML_SUCCESS)
            g.id = QString::fromLatin1(buf);
        else
            g.id = QStringLiteral("nvidia-%1").arg(i);
        if (m_fn->name && m_fn->name(dev, buf, sizeof buf) == NVML_SUCCESS)
            g.name = QString::fromUtf8(buf);
        unsigned v = 0;
        if (m_fn->temp && m_fn->temp(dev, NVML_TEMPERATURE_GPU, &v) == NVML_SUCCESS)
            g.tempC = v;
        nvmlUtilization_t u{};
        if (m_fn->util && m_fn->util(dev, &u) == NVML_SUCCESS)
            g.utilPct = u.gpu;
        // MiB granularity, like nvidia-smi, so the two agree to the unit.
        auto toGiB = [](unsigned long long bytes) { return double(bytes / (1024ull * 1024ull)) / 1024.0; };
        nvmlMemory_v2_t m2{};
        m2.version = kNvmlMemoryV2;
        nvmlMemory_t m{};
        if (m_fn->mem2 && m_fn->mem2(dev, &m2) == NVML_SUCCESS) {
            g.memUsedGiB = toGiB(m2.used);
            g.memTotalGiB = toGiB(m2.total);
        } else if (m_fn->mem && m_fn->mem(dev, &m) == NVML_SUCCESS) {
            g.memUsedGiB = toGiB(m.used);
            g.memTotalGiB = toGiB(m.total);
        }
        if (m_fn->power && m_fn->power(dev, &v) == NVML_SUCCESS)
            g.powerW = double(v) / 1000.0;
        if (m_fn->clock && m_fn->clock(dev, NVML_CLOCK_GRAPHICS, &v) == NVML_SUCCESS)
            g.clockMHz = v;
        if (m_fn->clock && m_fn->clock(dev, NVML_CLOCK_MEM, &v) == NVML_SUCCESS)
            g.memClockMHz = v;
        if (m_fn->fan && m_fn->fan(dev, &v) == NVML_SUCCESS)
            g.fanPct = v;
        out.append(g);
    }
    return out;
}

} // namespace xen
