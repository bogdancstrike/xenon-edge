// SPDX-License-Identifier: GPL-3.0-or-later
#include "input/EvdevTouch.h"

#include "linux/UdevMonitor.h"

#include <QSocketNotifier>

#include <libevdev/libevdev.h>
#include <libudev.h>

#include <algorithm>
#include <cerrno>
#include <cstring>
#include <ctime>
#include <fcntl.h>
#include <linux/input.h>
#include <sys/ioctl.h>
#include <unistd.h>

namespace xen {

namespace {
constexpr const char* kVendor = "27c0";
constexpr const char* kProduct = "0859";

bool hasMtSlots(const char* devnode)
{
    const int fd = ::open(devnode, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
        return false;
    unsigned long abs[(ABS_MAX + 8 * sizeof(long)) / (8 * sizeof(long))] = {};
    const bool ok = ::ioctl(fd, EVIOCGBIT(EV_ABS, sizeof abs), abs) >= 0;
    ::close(fd);
    auto bit = [&](int b) { return (abs[b / (8 * sizeof(long))] >> (b % (8 * sizeof(long)))) & 1UL; };
    return ok && bit(ABS_MT_SLOT) && bit(ABS_MT_TRACKING_ID);
}
} // namespace

EvdevTouch::EvdevTouch(QObject* parent)
    : QObject(parent)
{
    m_tick.setInterval(250);
    connect(&m_tick, &QTimer::timeout, this, [this] {
        apply(m_policy.onTick(monoMs()));
        if (!m_policy.ungrabPending())
            m_tick.stop();
    });
}

EvdevTouch::~EvdevTouch()
{
    closeDevice(false);
}

qint64 EvdevTouch::monoMs()
{
    timespec ts{};
    ::clock_gettime(CLOCK_MONOTONIC, &ts);
    return qint64(ts.tv_sec) * 1000 + ts.tv_nsec / 1000000;
}

QString EvdevTouch::findDevice(QString* whyNot)
{
    // Tests: EDGELINE_TOUCH_DEVICE=/dev/input/eventN, or name:<device name> to
    // follow a virtual panel across re-creation (the node number changes).
    const QByteArray forced = qgetenv("EDGELINE_TOUCH_DEVICE");
    QByteArray byName;
    if (forced.startsWith("name:"))
        byName = forced.mid(5);
    else if (!forced.isEmpty())
        return QString::fromLocal8Bit(forced);

    udev* u = udev_new();
    if (!u) {
        if (whyNot) *whyNot = QStringLiteral("udev is not available");
        return {};
    }
    QString found;
    bool sawController = false;
    udev_enumerate* en = udev_enumerate_new(u);
    udev_enumerate_add_match_subsystem(en, "input");
    if (byName.isEmpty())
        udev_enumerate_add_match_property(en, "ID_INPUT_TOUCHSCREEN", "1");
    udev_enumerate_scan_devices(en);
    udev_list_entry* e = nullptr;
    udev_list_entry_foreach(e, udev_enumerate_get_list_entry(en)) {
        udev_device* d = udev_device_new_from_syspath(u, udev_list_entry_get_name(e));
        if (!d)
            continue;
        const char* node = udev_device_get_devnode(d);
        if (!byName.isEmpty()) {
            udev_device* parent = udev_device_get_parent_with_subsystem_devtype(d, "input", nullptr);
            const char* name = parent ? udev_device_get_sysattr_value(parent, "name") : nullptr;
            if (node && name && byName == name && std::strncmp(udev_device_get_sysname(d), "event", 5) == 0
                && hasMtSlots(node))
                found = QString::fromUtf8(node);
            udev_device_unref(d);
            if (!found.isEmpty())
                break;
            continue;
        }
        udev_device* usb = udev_device_get_parent_with_subsystem_devtype(d, "usb", "usb_device");
        const char* vid = usb ? udev_device_get_sysattr_value(usb, "idVendor") : nullptr;
        const char* pid = usb ? udev_device_get_sysattr_value(usb, "idProduct") : nullptr;
        if (node && vid && pid && std::strcmp(vid, kVendor) == 0 && std::strcmp(pid, kProduct) == 0
            && std::strncmp(udev_device_get_sysname(d), "event", 5) == 0) {
            sawController = true;
            if (hasMtSlots(node))
                found = QString::fromUtf8(node);
            else if (::access(node, R_OK) != 0 && whyNot)
                *whyNot = QStringLiteral("no permission to read %1 (is the EdgeLine udev rule installed?)")
                              .arg(QString::fromUtf8(node));
        }
        udev_device_unref(d);
        if (!found.isEmpty())
            break;
    }
    udev_enumerate_unref(en);
    udev_unref(u);
    if (found.isEmpty() && whyNot && whyNot->isEmpty())
        *whyNot = sawController ? QStringLiteral("the touch controller has no multitouch node")
                                : QStringLiteral("the Edge's touch controller (27c0:0859) is not connected");
    return found;
}

void EvdevTouch::start()
{
    if (m_started)
        return;
    m_started = true;
    m_udev = new UdevMonitor({ QStringLiteral("input") }, this);
    connect(m_udev, &UdevMonitor::deviceEvent, this,
            [this](const QString& action, const QString&, const QString& devnode, const QString&) {
                onHotplug(action, devnode);
            });
    QString why;
    const QString path = findDevice(&why);
    if (path.isEmpty())
        m_error = why;
    else
        openDevice(path);
    emit stateChanged();
}

void EvdevTouch::stop()
{
    closeDevice(true);
    delete m_udev;
    m_udev = nullptr;
    m_started = false;
}

bool EvdevTouch::openDevice(const QString& path)
{
    closeDevice(true);
    const int fd = ::open(path.toLocal8Bit().constData(), O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) {
        m_error = QStringLiteral("cannot open %1: %2").arg(path, QString::fromLocal8Bit(std::strerror(errno)));
        return false;
    }
    // Frame times on CLOCK_MONOTONIC: immune to wall-clock changes, comparable
    // with the agent's own monotonic clock.
    int clk = CLOCK_MONOTONIC;
    ::ioctl(fd, EVIOCSCLOCKID, &clk);
    libevdev* dev = nullptr;
    if (libevdev_new_from_fd(fd, &dev) < 0) {
        ::close(fd);
        m_error = QStringLiteral("libevdev could not read %1").arg(path);
        return false;
    }
    const input_absinfo* ax = libevdev_get_abs_info(dev, ABS_MT_POSITION_X);
    const input_absinfo* ay = libevdev_get_abs_info(dev, ABS_MT_POSITION_Y);
    if (!ax || !ay || !libevdev_has_event_code(dev, EV_ABS, ABS_MT_SLOT)) {
        libevdev_free(dev);
        ::close(fd);
        m_error = QStringLiteral("%1 is not a multitouch device").arg(path);
        return false;
    }
    m_fd = fd;
    m_dev = dev;
    m_path = path;
    m_name = QString::fromUtf8(libevdev_get_name(dev));
    m_error.clear();
    const int nSlots = libevdev_get_num_slots(dev);
    m_decoder = std::make_unique<input::MtDecoder>(input::AxisRange{ ax->minimum, ax->maximum },
                                                   input::AxisRange{ ay->minimum, ay->maximum },
                                                   nSlots > 0 ? nSlots : input::MtDecoder::kMaxSlots);
    m_policy.deviceReset();
    std::vector<int> downAtOpen;
    for (int sl = 0; sl < (nSlots > 0 ? nSlots : 0); ++sl) {
        const int id = m_decoder->seedSlot(sl, libevdev_get_slot_value(dev, unsigned(sl), ABS_MT_TRACKING_ID),
                                           libevdev_get_slot_value(dev, unsigned(sl), ABS_MT_POSITION_X),
                                           libevdev_get_slot_value(dev, unsigned(sl), ABS_MT_POSITION_Y));
        if (id > 0)
            downAtOpen.push_back(id);
    }
    m_notifier = new QSocketNotifier(fd, QSocketNotifier::Read, this);
    connect(m_notifier, &QSocketNotifier::activated, this, &EvdevTouch::onReadable);
    // Contacts already down began before we were watching: foreign, like
    // those down when a grab starts.
    apply(m_policy.restore(downAtOpen, monoMs()));
    emit stateChanged();
    return true;
}

void EvdevTouch::closeDevice(bool emitEnds)
{
    if (m_decoder && emitEnds)
        deliver(m_decoder->cancelAll(monoMs() * 1000));
    delete m_notifier;
    m_notifier = nullptr;
    if (m_dev) {
        libevdev_free(m_dev);
        m_dev = nullptr;
    }
    if (m_fd >= 0) {
        ::close(m_fd);   // also drops any grab
        m_fd = -1;
    }
    m_decoder.reset();
    m_policy.deviceReset();
}

void EvdevTouch::onReadable()
{
    if (!m_dev)
        return;
    input_event ev{};
    int flag = LIBEVDEV_READ_FLAG_NORMAL;
    for (;;) {
        const int rc = libevdev_next_event(m_dev, flag, &ev);
        if (rc == LIBEVDEV_READ_STATUS_SYNC) {
            // SYN_DROPPED: libevdev now replays the deltas that bring every
            // slot up to date (lifted contacts get tracking id -1), which the
            // decoder turns into ends and begins like any other frame.
            flag = LIBEVDEV_READ_FLAG_SYNC;
        } else if (rc == -EAGAIN) {
            if (flag == LIBEVDEV_READ_FLAG_SYNC) {
                flag = LIBEVDEV_READ_FLAG_NORMAL;
                continue;
            }
            return;
        } else if (rc != LIBEVDEV_READ_STATUS_SUCCESS) {
            // -ENODEV: unplugged. udev will report it too; close now so the
            // notifier does not spin on a dead fd.
            m_error = QStringLiteral("the touch device went away");
            closeDevice(true);
            emit stateChanged();
            return;
        }
        const qint64 tUs = qint64(ev.input_event_sec) * 1000000 + ev.input_event_usec;
        auto out = m_decoder->feed(ev.type, ev.code, ev.value, tUs);
        if (!out.empty()) {
            ++m_frames;
            deliver(out);
        }
    }
}

void EvdevTouch::deliver(const std::vector<input::ContactEvent>& evs)
{
    for (const auto& e : evs) {
        const bool end = e.phase == input::Phase::End;
        const bool foreign = m_policy.isForeign(e.id);
        if (end)
            apply(m_policy.onContactEnd(e.id, m_decoder ? m_decoder->activeCount() : 0, monoMs()));
        // A contact the compositor saw begin is not ours to deliver.
        if (foreign)
            continue;
        const double x = m_cal[0] * e.nx + m_cal[1] * e.ny + m_cal[2];
        const double y = m_cal[3] * e.nx + m_cal[4] * e.ny + m_cal[5];
        const double cx = std::clamp(x, 0.0, 1.0), cy = std::clamp(y, 0.0, 1.0);
        m_last = QJsonObject{ { QStringLiteral("id"), e.id }, { QStringLiteral("nx"), cx },
                              { QStringLiteral("ny"), cy }, { QStringLiteral("tUs"), double(e.tUs) } };
        emit contact(e.id, int(e.phase), cx, cy, e.tUs);
    }
}

void EvdevTouch::setOwned(bool owned)
{
    std::vector<int> ids = m_decoder ? m_decoder->activeIds() : std::vector<int>{};
    apply(m_policy.request(owned, ids, monoMs()));
    // With no device open nothing is grabbed, whatever is wanted; the wish is
    // kept and applied when the panel appears (restore() in openDevice).
    if (!m_dev && m_policy.grabbed())
        m_policy.deviceReset();
    if (m_policy.ungrabPending())
        m_tick.start();
    emit stateChanged();
}

void EvdevTouch::apply(input::GrabPolicy::Action a)
{
    if (a == input::GrabPolicy::Action::None || !m_dev)
        return;
    const bool grab = a == input::GrabPolicy::Action::Grab;
    if (libevdev_grab(m_dev, grab ? LIBEVDEV_GRAB : LIBEVDEV_UNGRAB) < 0) {
        m_error = grab ? QStringLiteral("could not grab the touch device (another program holds it?)")
                       : QStringLiteral("could not release the touch grab");
        if (grab)
            m_policy.deviceReset();   // record the truth: not grabbed
    }
    emit stateChanged();
}

void EvdevTouch::onHotplug(const QString& action, const QString& devnode)
{
    if (action == QLatin1String("remove")) {
        if (!m_path.isEmpty() && devnode == m_path && m_fd >= 0) {
            m_error = QStringLiteral("the touch device was unplugged");
            closeDevice(true);
            emit stateChanged();
        }
        return;
    }
    if (action != QLatin1String("add") && action != QLatin1String("change"))
        return;
    if (m_fd >= 0)
        return;
    // Let udev finish applying the uaccess ACL before opening.
    QTimer::singleShot(300, this, [this] {
        if (m_fd >= 0)
            return;
        QString why;
        const QString path = findDevice(&why);
        if (!path.isEmpty())
            openDevice(path);
        else
            m_error = why;
        emit stateChanged();
    });
}

void EvdevTouch::setCalibration(const std::array<double, 9>& m)
{
    m_cal = m;
    emit stateChanged();
}

QJsonObject EvdevTouch::state() const
{
    return QJsonObject{
        { QStringLiteral("available"), m_fd >= 0 },
        { QStringLiteral("node"), m_path },
        { QStringLiteral("name"), m_name },
        { QStringLiteral("owned"), m_policy.wanted() },
        { QStringLiteral("grabbed"), m_policy.grabbed() },
        { QStringLiteral("ungrabPending"), m_policy.ungrabPending() },
        { QStringLiteral("contacts"), m_decoder ? m_decoder->activeCount() : 0 },
        { QStringLiteral("frames"), double(m_frames) },
        { QStringLiteral("lastContact"), m_last },
        { QStringLiteral("error"), m_error },
    };
}

} // namespace xen
