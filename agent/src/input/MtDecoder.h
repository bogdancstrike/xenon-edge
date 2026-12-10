// edgeline: Linux multitouch protocol Type B, decoded into contact events.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pure: fed (type, code, value, time) tuples exactly as they come from evdev
// (or from libevdev's SYN_DROPPED resync, which emits the deltas needed to
// bring slot state up to date), it produces begin/update/end events per
// contact on each SYN_REPORT. No device, no Qt, so it is tested with exact
// event sequences.
//
// Contact ids are the kernel's tracking ids, made unique across the life of
// the decoder (the kernel reuses them), so a consumer can key on them.
#pragma once

#include <array>
#include <cstdint>
#include <vector>

namespace xen::input {

enum class Phase { Begin, Update, End };

struct ContactEvent {
    int id = 0;          // unique for the decoder's lifetime
    int slot = 0;
    Phase phase = Phase::Update;
    double nx = 0, ny = 0;   // 0..1 across the axis range, before calibration
    int64_t tUs = 0;     // kernel event time (CLOCK_MONOTONIC) of the frame
};

struct AxisRange {
    int min = 0, max = 1;
};

class MtDecoder {
public:
    static constexpr int kMaxSlots = 16;

    MtDecoder(AxisRange x, AxisRange y, int slots = kMaxSlots);

    // One input_event. Returns the contact events completed by it (non-empty
    // only on SYN_REPORT).
    std::vector<ContactEvent> feed(uint16_t type, uint16_t code, int32_t value, int64_t tUs);

    // The device's state at open (libevdev knows it): the kernel only sends
    // ABS values that changed, so a touch landing where the slot's last one
    // was carries no position. Returns the new contact's id when the slot is
    // already down (a contact that began before we were watching), else 0.
    int seedSlot(int slot, int trackingId, int x, int y);

    // Ends every active contact (device gone, grab handed over). Returns the
    // end events.
    std::vector<ContactEvent> cancelAll(int64_t tUs);

    [[nodiscard]] int activeCount() const;
    // Unique ids of the contacts currently down.
    [[nodiscard]] std::vector<int> activeIds() const;

private:
    struct Slot {
        int trackingId = -1;   // kernel's, -1 = empty
        int id = 0;            // ours
        int x = 0, y = 0;
        bool active = false;   // delivered a Begin and not yet an End
        bool dirty = false;
    };
    [[nodiscard]] double nx(int x) const;
    [[nodiscard]] double ny(int y) const;

    AxisRange m_x, m_y;
    int m_slots;
    int m_cur = 0;
    int m_nextId = 1;
    std::array<Slot, kMaxSlots> m_slot{};
};

} // namespace xen::input
