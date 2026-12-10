// edgeline: a fixed-memory latency histogram for the event-loop lag probe.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// HDR-style: buckets are linear inside each power of two, so the relative
// error of a percentile is bounded (about 1/kSubBuckets) at every magnitude,
// from 10 microseconds to minutes, in a few kilobytes and with no allocation
// per sample. Pure, so percentiles can be checked against exact inputs.
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>

namespace xen {

class LagHistogram {
public:
    static constexpr int kSubBits = 5;                 // 32 linear steps per octave
    static constexpr int kSubBuckets = 1 << kSubBits;
    static constexpr int kOctaves = 40;                // covers up to ~2^44 us

    void record(int64_t micros);
    void reset();

    [[nodiscard]] uint64_t count() const { return m_count; }
    [[nodiscard]] int64_t max() const { return m_max; }
    // Upper bound of the bucket holding the p-th percentile (0 < p <= 100),
    // never above the true maximum. 0 with no samples.
    [[nodiscard]] int64_t percentile(double p) const;

private:
    static int bucketOf(int64_t v);
    static int64_t bucketUpper(int b);

    std::array<uint64_t, std::size_t(kOctaves) * kSubBuckets> m_buckets{};
    uint64_t m_count = 0;
    int64_t m_max = 0;
};

} // namespace xen
