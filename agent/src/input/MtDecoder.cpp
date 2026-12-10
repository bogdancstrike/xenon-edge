// SPDX-License-Identifier: GPL-3.0-or-later
#include "input/MtDecoder.h"

#include <algorithm>

namespace xen::input {

namespace {
// linux/input-event-codes.h, repeated so this file needs no kernel headers.
constexpr uint16_t EV_SYN_ = 0x00, EV_ABS_ = 0x03;
constexpr uint16_t SYN_REPORT_ = 0;
constexpr uint16_t ABS_MT_SLOT_ = 0x2f, ABS_MT_POSITION_X_ = 0x35, ABS_MT_POSITION_Y_ = 0x36,
                   ABS_MT_TRACKING_ID_ = 0x39;
} // namespace

MtDecoder::MtDecoder(AxisRange x, AxisRange y, int slots)
    : m_x(x), m_y(y), m_slots(std::clamp(slots, 1, kMaxSlots))
{
    if (m_x.max <= m_x.min) m_x.max = m_x.min + 1;
    if (m_y.max <= m_y.min) m_y.max = m_y.min + 1;
}

double MtDecoder::nx(int x) const
{
    return std::clamp(double(x - m_x.min) / double(m_x.max - m_x.min), 0.0, 1.0);
}

double MtDecoder::ny(int y) const
{
    return std::clamp(double(y - m_y.min) / double(m_y.max - m_y.min), 0.0, 1.0);
}

std::vector<ContactEvent> MtDecoder::feed(uint16_t type, uint16_t code, int32_t value, int64_t tUs)
{
    std::vector<ContactEvent> out;
    if (type == EV_ABS_) {
        switch (code) {
        case ABS_MT_SLOT_:
            m_cur = (value >= 0 && value < m_slots) ? value : -1;
            break;
        case ABS_MT_TRACKING_ID_:
            if (m_cur >= 0) {
                Slot& s = m_slot[size_t(m_cur)];
                s.trackingId = value;
                s.dirty = true;
            }
            break;
        case ABS_MT_POSITION_X_:
            if (m_cur >= 0) { m_slot[size_t(m_cur)].x = value; m_slot[size_t(m_cur)].dirty = true; }
            break;
        case ABS_MT_POSITION_Y_:
            if (m_cur >= 0) { m_slot[size_t(m_cur)].y = value; m_slot[size_t(m_cur)].dirty = true; }
            break;
        default:
            break;
        }
        return out;
    }
    if (type != EV_SYN_ || code != SYN_REPORT_)
        return out;

    for (int i = 0; i < m_slots; ++i) {
        Slot& s = m_slot[size_t(i)];
        if (!s.dirty)
            continue;
        s.dirty = false;
        const bool down = s.trackingId >= 0;
        if (down && !s.active) {
            s.active = true;
            s.id = m_nextId++;
            out.push_back({ s.id, i, Phase::Begin, nx(s.x), ny(s.y), tUs });
        } else if (down && s.active) {
            out.push_back({ s.id, i, Phase::Update, nx(s.x), ny(s.y), tUs });
        } else if (!down && s.active) {
            s.active = false;
            out.push_back({ s.id, i, Phase::End, nx(s.x), ny(s.y), tUs });
        }
    }
    return out;
}

int MtDecoder::seedSlot(int slot, int trackingId, int x, int y)
{
    if (slot < 0 || slot >= m_slots)
        return 0;
    Slot& s = m_slot[size_t(slot)];
    s.x = x;
    s.y = y;
    s.trackingId = trackingId;
    s.dirty = false;
    s.active = trackingId >= 0;
    s.id = s.active ? m_nextId++ : 0;
    return s.id;
}

std::vector<ContactEvent> MtDecoder::cancelAll(int64_t tUs)
{
    std::vector<ContactEvent> out;
    for (int i = 0; i < m_slots; ++i) {
        Slot& s = m_slot[size_t(i)];
        if (s.active)
            out.push_back({ s.id, i, Phase::End, nx(s.x), ny(s.y), tUs });
        s = Slot{};
    }
    return out;
}

int MtDecoder::activeCount() const
{
    return int(std::count_if(m_slot.begin(), m_slot.begin() + m_slots, [](const Slot& s) { return s.active; }));
}

std::vector<int> MtDecoder::activeIds() const
{
    std::vector<int> ids;
    for (int i = 0; i < m_slots; ++i)
        if (m_slot[size_t(i)].active)
            ids.push_back(m_slot[size_t(i)].id);
    return ids;
}

} // namespace xen::input
