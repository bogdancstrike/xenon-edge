// SPDX-License-Identifier: GPL-3.0-or-later
// Multitouch Type B decoding: begin/update/end, two fingers, slot reuse,
// tracking-id reuse, a resync that ends a lifted contact, cancelAll.
#include "check.h"
#include "input/MtDecoder.h"

using namespace xen::input;

namespace {
constexpr uint16_t SYN = 0, ABS = 3;
constexpr uint16_t SLOT = 0x2f, PX = 0x35, PY = 0x36, TID = 0x39;
}

int main()
{
    MtDecoder d({ 0, 16383 }, { 0, 9599 }, 15);
    int64_t t = 1000;

    // One finger down at the centre.
    d.feed(ABS, SLOT, 0, t); d.feed(ABS, TID, 7, t); d.feed(ABS, PX, 8191, t); d.feed(ABS, PY, 4799, t);
    auto ev = d.feed(SYN, 0, 0, t);
    CHECK(ev.size() == 1);
    CHECK(ev[0].phase == Phase::Begin);
    CHECK(ev[0].id == 1);
    CHECK(ev[0].tUs == 1000);
    CHECK(ev[0].nx > 0.499 && ev[0].nx < 0.501);
    CHECK(ev[0].ny > 0.499 && ev[0].ny < 0.501);

    // Second finger in slot 1; first one moves. One frame, two events.
    t += 8000;
    d.feed(ABS, PX, 9000, t);
    d.feed(ABS, SLOT, 1, t); d.feed(ABS, TID, 8, t); d.feed(ABS, PX, 100, t); d.feed(ABS, PY, 9599, t);
    ev = d.feed(SYN, 0, 0, t);
    CHECK(ev.size() == 2);
    CHECK(ev[0].phase == Phase::Update && ev[0].id == 1 && ev[0].slot == 0);
    CHECK(ev[1].phase == Phase::Begin && ev[1].id == 2 && ev[1].slot == 1);
    CHECK(ev[1].ny == 1.0);
    CHECK(d.activeCount() == 2);

    // No change in a frame: nothing emitted.
    CHECK(d.feed(SYN, 0, 0, t + 1).empty());

    // Slot 0 lifts.
    t += 8000;
    d.feed(ABS, SLOT, 0, t); d.feed(ABS, TID, -1, t);
    ev = d.feed(SYN, 0, 0, t);
    CHECK(ev.size() == 1 && ev[0].phase == Phase::End && ev[0].id == 1);

    // Slot 0 reused by a new touch with the same kernel tracking id: a new contact id.
    t += 8000;
    d.feed(ABS, TID, 7, t); d.feed(ABS, PX, 50, t); d.feed(ABS, PY, 50, t);
    ev = d.feed(SYN, 0, 0, t);
    CHECK(ev.size() == 1 && ev[0].phase == Phase::Begin && ev[0].id == 3);

    // Resync after SYN_DROPPED: libevdev reports slot 1 lifted while dropped.
    t += 30000;
    d.feed(ABS, SLOT, 1, t); d.feed(ABS, TID, -1, t);
    ev = d.feed(SYN, 0, 0, t);
    CHECK(ev.size() == 1 && ev[0].phase == Phase::End && ev[0].id == 2);
    CHECK(d.activeCount() == 1);

    // Out-of-range slot is ignored rather than corrupting state.
    d.feed(ABS, SLOT, 40, t); d.feed(ABS, TID, 99, t);
    CHECK(d.feed(SYN, 0, 0, t).empty());

    // cancelAll ends what is down.
    ev = d.cancelAll(t + 1);
    CHECK(ev.size() == 1 && ev[0].id == 3 && ev[0].phase == Phase::End);
    CHECK(d.activeCount() == 0);

    // Ten simultaneous contacts get ten distinct ids.
    MtDecoder ten({ 0, 100 }, { 0, 100 }, 15);
    for (int s = 0; s < 10; ++s) {
        ten.feed(ABS, SLOT, s, 0); ten.feed(ABS, TID, 100 + s, 0);
        ten.feed(ABS, PX, s * 10, 0); ten.feed(ABS, PY, 50, 0);
    }
    ev = ten.feed(SYN, 0, 0, 0);
    CHECK(ev.size() == 10);
    CHECK(ten.activeIds().size() == 10);

    // Seeded at open: a new touch at the slot's old position carries no X/Y
    // (the kernel drops unchanged values) and must still land there.
    MtDecoder seeded({ 0, 16383 }, { 0, 9599 }, 15);
    CHECK(seeded.seedSlot(0, -1, 8191, 4799) == 0);
    seeded.feed(ABS, SLOT, 0, 5); seeded.feed(ABS, TID, 12, 5);
    ev = seeded.feed(SYN, 0, 0, 5);
    CHECK(ev.size() == 1 && ev[0].nx > 0.49 && ev[0].nx < 0.51 && ev[0].ny > 0.49);
    // A slot already down at open becomes an active contact with an id.
    MtDecoder down({ 0, 100 }, { 0, 100 }, 15);
    const int id = down.seedSlot(2, 40, 10, 10);
    CHECK(id > 0 && down.activeCount() == 1);
    down.feed(ABS, SLOT, 2, 9); down.feed(ABS, TID, -1, 9);
    ev = down.feed(SYN, 0, 0, 9);
    CHECK(ev.size() == 1 && ev[0].phase == Phase::End && ev[0].id == id);

    return xen::test::report("mtdecoder");
}
