// SPDX-License-Identifier: GPL-3.0-or-later
#include "core/DisplayIdentity.h"

#include <algorithm>
#include <cctype>

namespace xen::display {
namespace {

std::string upper(std::string s)
{
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return char(std::toupper(c)); });
    return s;
}

std::string trimDescriptor(const uint8_t* p)
{
    // 13 bytes of text, terminated by 0x0A and padded with spaces.
    std::string s;
    for (int i = 0; i < 13; ++i) {
        const char c = char(p[i]);
        if (c == '\n' || c == '\0')
            break;
        s.push_back(c);
    }
    while (!s.empty() && (s.back() == ' ' || s.back() == '\r'))
        s.pop_back();
    return s;
}

} // namespace

Edid parseEdid(const std::vector<uint8_t>& b)
{
    Edid e;
    static const uint8_t kHeader[8] = { 0x00, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x00 };
    if (b.size() < 128 || !std::equal(kHeader, kHeader + 8, b.begin()))
        return e;
    uint8_t sum = 0;
    for (size_t i = 0; i < 128; ++i)
        sum = uint8_t(sum + b[i]);
    if (sum != 0)
        return e;

    // Manufacturer id: big-endian, three 5-bit letters, 'A' = 1.
    const uint16_t m = uint16_t((b[8] << 8) | b[9]);
    e.vendor.push_back(char('A' - 1 + ((m >> 10) & 0x1F)));
    e.vendor.push_back(char('A' - 1 + ((m >> 5) & 0x1F)));
    e.vendor.push_back(char('A' - 1 + (m & 0x1F)));
    e.productCode = uint16_t(b[10] | (b[11] << 8));
    e.serialNumber = uint32_t(b[12] | (b[13] << 8) | (b[14] << 16) | (uint32_t(b[15]) << 24));

    for (int d = 0; d < 4; ++d) {
        const uint8_t* p = b.data() + 54 + d * 18;
        if (p[0] == 0 && p[1] == 0) {
            if (p[3] == 0xFC)
                e.name = trimDescriptor(p + 5);
            else if (p[3] == 0xFF)
                e.serial = trimDescriptor(p + 5);
        } else if (e.widthPx == 0) {
            e.widthPx = p[2] | ((p[4] & 0xF0) << 4);
            e.heightPx = p[5] | ((p[7] & 0xF0) << 4);
        }
    }
    e.valid = true;
    return e;
}

bool isEdge(const Monitor& m)
{
    if (upper(m.vendor) != kEdgeVendor)
        return false;
    if (upper(m.product).find(kEdgeName) != std::string::npos)
        return true;
    return m.productCode == kEdgeProductCode;
}

int findEdge(const std::vector<Monitor>& monitors)
{
    int fallback = -1;
    for (size_t i = 0; i < monitors.size(); ++i) {
        if (!isEdge(monitors[i]))
            continue;
        if (monitors[i].active)
            return int(i);
        if (fallback < 0)
            fallback = int(i);
    }
    return fallback;
}

std::string connectorFromDrmName(const std::string& drmName)
{
    const auto dash = drmName.find('-');
    if (drmName.rfind("card", 0) == 0 && dash != std::string::npos)
        return drmName.substr(dash + 1);
    return drmName;
}

} // namespace xen::display
