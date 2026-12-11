// edgeline: which monitor is the Xeneon Edge, by its own identity.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Upstream found the Edge by resolution, so a secondary 3840x1080 monitor was
// taken for it (B10), and the 32:9 fallback cannot tell a 5120x1440 primary
// from the panel either. The panel says who it is in its EDID: PNP vendor
// "CRX", product code 0xED00, monitor name "XENEON EDGE" (read from the real
// panel; see docs/HARDWARE.md). GNOME exposes the same strings through
// org.gnome.Mutter.DisplayConfig, which is what Tier 1 uses; elsewhere the
// EDID blobs under /sys/class/drm are parsed directly.
//
// Pure: parsing and matching over plain data, tested with captured fixtures.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace xen::display {

constexpr const char* kEdgeVendor = "CRX";
constexpr uint16_t kEdgeProductCode = 0xED00;
constexpr const char* kEdgeName = "XENEON EDGE";

struct Edid {
    bool valid = false;
    std::string vendor;        // three-letter PNP id, e.g. "CRX"
    uint16_t productCode = 0;
    uint32_t serialNumber = 0;
    std::string name;          // monitor name descriptor (0xFC)
    std::string serial;        // serial string descriptor (0xFF)
    int widthPx = 0;           // preferred (first detailed) timing
    int heightPx = 0;
};

Edid parseEdid(const std::vector<uint8_t>& bytes);

// One physical monitor as the compositor or the kernel describes it.
struct Monitor {
    std::string connector;     // "DP-2"
    std::string vendor;        // "CRX"
    std::string product;       // monitor name, "XENEON EDGE"
    std::string serial;
    uint16_t productCode = 0;  // only known from a raw EDID
    bool active = false;       // part of the current layout
    // Logical placement, when the source knows it (Mutter does, DRM does not).
    bool hasGeometry = false;
    int x = 0, y = 0;
    int widthPx = 0, heightPx = 0;   // current mode, physical pixels
    double scale = 1.0;
    bool primary = false;
    int transform = 0;               // Mutter's monitor transform (0..7)
};

[[nodiscard]] bool isEdge(const Monitor& m);

// Index of the Edge, preferring one in the active layout. -1 when no monitor
// identifies itself as an Edge: resolution is deliberately not consulted.
[[nodiscard]] int findEdge(const std::vector<Monitor>& monitors);

// "card2-DP-2" -> "DP-2"; "card1-HDMI-A-3" -> "HDMI-A-3".
[[nodiscard]] std::string connectorFromDrmName(const std::string& drmName);

} // namespace xen::display
