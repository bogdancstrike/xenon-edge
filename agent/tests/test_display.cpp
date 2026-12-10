// SPDX-License-Identifier: GPL-3.0-or-later
// Edge identity from EDID and compositor data (B10, AC-0.5, task 7.3).
// EDIDs were captured from the reference machine: the Xeneon Edge on DP-2 and
// a 5120x1440 32:9 primary, the exact case resolution guessing gets wrong.
#include "check.h"
#include "core/DisplayIdentity.h"

#include <fstream>
#include <iterator>
#include <string>
#include <vector>

using namespace xen::display;

static std::vector<uint8_t> load(const std::string& path)
{
    std::ifstream f(path, std::ios::binary);
    return { std::istreambuf_iterator<char>(f), std::istreambuf_iterator<char>() };
}

static Monitor mon(const char* conn, const char* vendor, const char* product, int w, int h,
                   bool active = true, bool primary = false)
{
    Monitor m;
    m.connector = conn;
    m.vendor = vendor;
    m.product = product;
    m.widthPx = w;
    m.heightPx = h;
    m.active = active;
    m.primary = primary;
    return m;
}

int main(int argc, char** argv)
{
    const std::string dir = argc > 1 ? argv[1] : "tests/fixtures/displays";

    // Real panel EDID.
    const Edid edge = parseEdid(load(dir + "/xeneon-edge.edid"));
    CHECK(edge.valid);
    CHECK(edge.vendor == "CRX");
    CHECK(edge.productCode == 0xED00);
    CHECK(edge.name == "XENEON EDGE");
    CHECK(edge.serial == "274926345656");
    CHECK(edge.widthPx == 2560);
    CHECK(edge.heightPx == 720);

    const Edid aorus = parseEdid(load(dir + "/aorus-co49dq-5120x1440.edid"));
    CHECK(aorus.valid);
    CHECK(aorus.vendor == "GBT");
    CHECK(aorus.name == "AORUS CO49DQ");
    // Its base block's first detailed timing is 3840x1080 (5120x1440 lives in
    // an extension block): a real 32:9 3840x1080 that is not the Edge.
    CHECK(aorus.widthPx == 3840);
    CHECK(aorus.heightPx == 1080);
    {
        Monitor m;
        m.connector = "DP-3";
        m.vendor = aorus.vendor;
        m.product = aorus.name;
        m.productCode = aorus.productCode;
        m.widthPx = aorus.widthPx;
        m.heightPx = aorus.heightPx;
        m.active = true;
        CHECK(!isEdge(m));
        CHECK(findEdge({ m }) == -1);   // AC-0.5 with real EDID data
    }

    // Corrupt input is rejected, not misread.
    std::vector<uint8_t> broken = load(dir + "/xeneon-edge.edid");
    broken[20] ^= 0xFF;
    CHECK(!parseEdid(broken).valid);
    CHECK(!parseEdid({}).valid);

    // The reference desk: Edge on DP-2 beside a 32:9 primary.
    {
        std::vector<Monitor> m{ mon("DP-3", "GBT", "AORUS CO49DQ", 5120, 1440, true, true),
                                mon("DP-2", "CRX", "XENEON EDGE", 2560, 720) };
        CHECK(findEdge(m) == 1);
    }
    // AC-0.5: a 3840x1080 secondary, no Edge -> nothing is the Edge.
    {
        std::vector<Monitor> m{ mon("DP-1", "DEL", "U2723QE", 3840, 2160, true, true),
                                mon("HDMI-A-1", "SAM", "C49RG9x", 3840, 1080) };
        CHECK(findEdge(m) == -1);
    }
    // Even a monitor that is exactly 2560x720 is not the Edge without its identity.
    {
        std::vector<Monitor> m{ mon("DP-1", "ACM", "Bar Display", 2560, 720) };
        CHECK(findEdge(m) == -1);
    }
    // Fractional scaling changes nothing: identity, not size, decides.
    {
        Monitor e = mon("DP-2", "CRX", "XENEON EDGE", 2560, 720);
        e.scale = 1.25;
        e.hasGeometry = true;
        std::vector<Monitor> m{ mon("eDP-1", "BOE", "0x0BCA", 2880, 1800, true, true), e };
        CHECK(findEdge(m) == 1);
    }
    // Name missing but EDID product code present (raw DRM path).
    {
        Monitor e = mon("DP-2", "CRX", "", 2560, 720);
        e.productCode = kEdgeProductCode;
        CHECK(isEdge(e));
        e.vendor = "XYZ";
        CHECK(!isEdge(e));
    }
    // An active Edge wins over a disabled one.
    {
        std::vector<Monitor> m{ mon("DP-1", "CRX", "XENEON EDGE", 2560, 720, false),
                                mon("DP-2", "CRX", "XENEON EDGE", 2560, 720, true) };
        CHECK(findEdge(m) == 1);
    }
    CHECK(connectorFromDrmName("card2-DP-2") == "DP-2");
    CHECK(connectorFromDrmName("card1-HDMI-A-3") == "HDMI-A-3");
    CHECK(connectorFromDrmName("DP-2") == "DP-2");

    return xen::test::report("display");
}
