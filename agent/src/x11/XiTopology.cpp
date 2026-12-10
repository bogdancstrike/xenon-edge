// SPDX-License-Identifier: GPL-3.0-or-later
#include "x11/XiTopology.h"

#include <QSocketNotifier>

#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/extensions/XInput2.h>

#include <cstring>

namespace xen {

XiTopology& XiTopology::instance()
{
    static XiTopology* t = new XiTopology();
    return *t;
}

bool XiTopology::open()
{
    Display* dpy = XOpenDisplay(nullptr);
    if (!dpy)
        return false;
    int ev = 0, err = 0;
    if (!XQueryExtension(dpy, "XInputExtension", &m_opcode, &ev, &err)) {
        XCloseDisplay(dpy);
        return false;
    }
    int major = 2, minor = 2;
    if (XIQueryVersion(dpy, &major, &minor) != Success) {
        XCloseDisplay(dpy);
        return false;
    }
    unsigned char mask[XIMaskLen(XI_LASTEVENT)] = {};
    XISetMask(mask, XI_HierarchyChanged);
    XISetMask(mask, XI_DeviceChanged);
    XIEventMask em{ XIAllDevices, int(sizeof mask), mask };
    XISelectEvents(dpy, DefaultRootWindow(dpy), &em, 1);
    XFlush(dpy);
    m_dpy = dpy;
    m_notifier = new QSocketNotifier(ConnectionNumber(dpy), QSocketNotifier::Read, this);
    connect(m_notifier, &QSocketNotifier::activated, this, &XiTopology::onEvents);
    return true;
}

bool XiTopology::available()
{
    if (!m_tried) {
        m_tried = true;
        open();
    }
    return m_dpy != nullptr;
}

void XiTopology::onEvents()
{
    auto* dpy = static_cast<Display*>(m_dpy);
    // Drain everything already read into Xlib's queue too, not only what is
    // waiting on the socket (the B6 lesson).
    while (XPending(dpy) > 0) {
        XEvent e;
        XNextEvent(dpy, &e);
        if (e.type == GenericEvent && e.xcookie.extension == m_opcode)
            m_valid = false;
    }
}

void XiTopology::reload()
{
    auto* dpy = static_cast<Display*>(m_dpy);
    m_cache.clear();
    int n = 0;
    XIDeviceInfo* info = XIQueryDevice(dpy, XIAllDevices, &n);
    const Atom enabledAtom = XInternAtom(dpy, "Device Enabled", True);
    for (int i = 0; i < n; ++i) {
        XiDevice d;
        d.id = info[i].deviceid;
        d.name = QString::fromUtf8(info[i].name);
        switch (info[i].use) {
        case XIMasterPointer: d.use = XiDevice::Use::MasterPointer; break;
        case XIMasterKeyboard: d.use = XiDevice::Use::MasterKeyboard; break;
        case XISlavePointer: d.use = XiDevice::Use::SlavePointer; break;
        case XISlaveKeyboard: d.use = XiDevice::Use::SlaveKeyboard; break;
        default: d.use = XiDevice::Use::Floating; break;
        }
        d.attachment = d.use == XiDevice::Use::Floating ? -1 : info[i].attachment;
        d.enabled = info[i].enabled;
        if (enabledAtom != None) {
            Atom type = None;
            int format = 0;
            unsigned long items = 0, after = 0;
            unsigned char* data = nullptr;
            if (XIGetProperty(dpy, d.id, enabledAtom, 0, 1, False, XA_INTEGER, &type, &format,
                              &items, &after, &data) == Success && data) {
                if (items == 1 && format == 8)
                    d.enabled = data[0] != 0;
                XFree(data);
            }
        }
        m_cache.append(d);
    }
    XIFreeDeviceInfo(info);
    m_valid = true;
}

QList<XiDevice> XiTopology::devices()
{
    if (!available())
        return {};
    onEvents();
    if (!m_valid)
        reload();
    return m_cache;
}

QList<double> XiTopology::matrix(int deviceId)
{
    if (!available())
        return {};
    auto* dpy = static_cast<Display*>(m_dpy);
    const Atom prop = XInternAtom(dpy, "Coordinate Transformation Matrix", True);
    const Atom floatAtom = XInternAtom(dpy, "FLOAT", True);
    if (prop == None || floatAtom == None)
        return {};
    Atom type = None;
    int format = 0;
    unsigned long items = 0, after = 0;
    unsigned char* data = nullptr;
    QList<double> out;
    if (XIGetProperty(dpy, deviceId, prop, 0, 9, False, floatAtom, &type, &format, &items,
                      &after, &data) == Success && data) {
        if (type == floatAtom && format == 32 && items == 9) {
            const auto* f = reinterpret_cast<const float*>(data);
            for (int i = 0; i < 9; ++i)
                out.append(double(f[i]));
        }
        XFree(data);
    }
    return out;
}

} // namespace xen
