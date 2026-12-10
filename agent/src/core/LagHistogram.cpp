// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/LagHistogram.h"

#include <algorithm>
#include <cmath>

namespace xen {

int LagHistogram::bucketOf(int64_t v)
{
    if (v < kSubBuckets)
        return int(std::max<int64_t>(v, 0));
    // For v in [2^k, 2^(k+1)) with k >= kSubBits: octave k - kSubBits + 1,
    // split into kSubBuckets equal steps of width 2^(octave-1).
    const int msb = 63 - __builtin_clzll(uint64_t(v));
    const int octave = msb - kSubBits + 1;
    const int sub = int((uint64_t(v) >> (octave - 1)) & (kSubBuckets - 1));
    const int b = octave * kSubBuckets + sub;
    return std::min(b, kOctaves * kSubBuckets - 1);
}

int64_t LagHistogram::bucketUpper(int b)
{
    const int octave = b / kSubBuckets;
    const int sub = b % kSubBuckets;
    if (octave == 0)
        return sub;
    // The bucket spans [(kSubBuckets + sub) << (octave-1), +width).
    const int64_t base = int64_t(kSubBuckets + sub) << (octave - 1);
    const int64_t width = int64_t(1) << (octave - 1);
    return base + width - 1;
}

void LagHistogram::record(int64_t micros)
{
    if (micros < 0)
        micros = 0;
    ++m_buckets[size_t(bucketOf(micros))];
    ++m_count;
    m_max = std::max(m_max, micros);
}

void LagHistogram::reset()
{
    m_buckets.fill(0);
    m_count = 0;
    m_max = 0;
}

int64_t LagHistogram::percentile(double p) const
{
    if (m_count == 0)
        return 0;
    p = std::clamp(p, 0.0, 100.0);
    const auto rank = uint64_t(std::ceil(p / 100.0 * double(m_count)));
    const uint64_t target = std::max<uint64_t>(rank, 1);
    uint64_t seen = 0;
    for (size_t b = 0; b < m_buckets.size(); ++b) {
        seen += m_buckets[b];
        if (seen >= target)
            return std::min(bucketUpper(int(b)), m_max);
    }
    return m_max;
}

} // namespace xen
