cmake_minimum_required(VERSION 3.22)
set(UI_MANIFEST "${CMAKE_CURRENT_SOURCE_DIR}/../ui/package.json")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${UI_MANIFEST}")
file(READ "${UI_MANIFEST}" UI_JSON)
string(JSON UI_VERSION GET "${UI_JSON}" version)
string(REGEX MATCH "^[0-9]+[.][0-9]+[.][0-9]+" VERSION_CORE "${UI_VERSION}")
project(edgeline-agent VERSION ${VERSION_CORE} LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)

# The UI is Electron now, so nothing here links Qt Widgets or Gui. Keeping
# Core and Network only is what lets the package drop libqt6widgets6.
find_package(Qt6 REQUIRED COMPONENTS Core Network DBus)
find_package(PkgConfig REQUIRED)

# Strict warnings for our own code (kept warning-clean; not applied to Qt moc).
add_compile_options(-Wall -Wextra -Wpedantic)

# Drop the old cached default. The UI manifest also supplies prerelease tags.
if(EDGELINE_VERSION_STRING STREQUAL "0.8.0")
    unset(EDGELINE_VERSION_STRING CACHE)
endif()
if(NOT EDGELINE_VERSION_STRING)
    set(EDGELINE_VERSION_STRING "${UI_VERSION}")
endif()
add_compile_definitions(EDGELINE_VERSION="${EDGELINE_VERSION_STRING}")

# Releases carry a codename, as the design's Updates card shows. Kept beside the
# version so the two cannot drift.
set(EDGELINE_CODENAME "Touch & Modes" CACHE STRING "Codename for this release")
add_compile_definitions(EDGELINE_CODENAME="${EDGELINE_CODENAME}")

# Where the update check looks. A fork should point this at its own repo rather
# than silently telling its users to install someone else's releases.
if(EDGELINE_UPDATE_REPO STREQUAL "aabdelghani/corsair-xeneon-edge-linux")
    unset(EDGELINE_UPDATE_REPO CACHE)
endif()
set(EDGELINE_UPDATE_REPO "bogdancstrike/xenon-edge" CACHE STRING
    "GitHub owner/repo the update check queries")
add_compile_definitions(EDGELINE_UPDATE_REPO="${EDGELINE_UPDATE_REPO}")

pkg_check_modules(HIDAPI REQUIRED IMPORTED_TARGET hidapi-hidraw)
pkg_check_modules(X11XI REQUIRED IMPORTED_TARGET x11 xi)
# Notifications are method calls addressed to the notification daemon, so
# reading them needs a bus monitor, and a bus monitor needs libdbus: QtDBus has
# no message filter to attach one to. See core/NotificationWatcher.h.
pkg_check_modules(DBUS1 REQUIRED IMPORTED_TARGET dbus-1)
pkg_check_modules(UDEV REQUIRED IMPORTED_TARGET libudev)
pkg_check_modules(EVDEV REQUIRED IMPORTED_TARGET libevdev)

# --- proto: pure protocol framing, no deps, unit-testable ---
add_library(edgeline_proto STATIC
    src/proto/BragiFrame.cpp
)
target_include_directories(edgeline_proto PUBLIC src)

# --- pure logic: no Qt, no X11, no processes. The parts worth testing hardest.
add_library(edgeline_logic STATIC
    src/core/AppRules.cpp
    src/core/Calibration.cpp
    src/core/ColorProfiles.cpp
    src/core/DdcCapabilities.cpp
    src/input/GrabPolicy.cpp
    src/input/MtDecoder.cpp
    src/core/BrightnessSchedule.cpp
    src/core/DisplayIdentity.cpp
    src/core/Gestures.cpp
    src/core/LagHistogram.cpp
    src/core/Subscriptions.cpp
    src/core/TouchOwnership.cpp
    src/core/XinputParse.cpp
)
target_include_directories(edgeline_logic PUBLIC src)

# --- transport: hidapi-hidraw only ---
add_library(edgeline_transport STATIC
    src/transport/HidEnumerator.cpp
    src/transport/HidRecon.cpp
    src/transport/HidTransport.cpp
)
target_link_libraries(edgeline_transport PUBLIC edgeline_proto PkgConfig::HIDAPI)

# --- core: device logic behind a Qt event loop ---
add_library(edgeline_core STATIC
    src/core/Pages.cpp
    src/core/PagesStore.cpp
    src/core/PagesModel.cpp
    src/core/ProfileRules.cpp
    src/core/SystemExtras.cpp
    src/core/AmdGpu.cpp
    src/core/AppSettings.cpp
    src/core/Colormgr.cpp
    src/core/DdcClient.cpp
    src/core/EdgeDevice.cpp
    src/core/EdgeLocator.cpp
    src/core/Gpus.cpp
    src/core/MprisWatcher.cpp
    src/core/NotificationWatcher.cpp
    src/core/NvmlGpu.cpp
    src/core/PerfProbe.cpp
    src/core/Profiles.cpp
    src/core/RulesStore.cpp
    src/core/TouchConfig.cpp
    src/core/SensorSource.cpp
    src/core/Spawn.cpp
    src/core/ToolInfo.cpp
    src/core/TouchControl.cpp
    src/core/TouchReplay.cpp
    src/core/UnixSignals.cpp
    src/core/UpdateChecker.cpp
    src/core/WriteGate.cpp
    src/ipc/RpcClient.cpp
    src/ipc/RpcServer.cpp
    src/x11/FocusWatcher.cpp
    src/x11/TouchEventSource.cpp
    src/x11/TouchProbe.cpp
    src/x11/XiTopology.cpp
    src/linux/UdevMonitor.cpp
    src/input/EvdevTouch.cpp
    # Linux desktop integrations over D-Bus (SystemHub): see src/integrations/
    src/integrations/Integrations.h
    src/integrations/DBusUtil.cpp
    src/integrations/Integration.cpp
    src/integrations/SystemHub.cpp
    src/core/ActivityTracker.cpp
    src/core/EnergyLedger.cpp
    src/core/PointerFence.cpp
    src/integrations/NetworkIntegration.cpp
    src/integrations/PowerIntegration.cpp
    src/integrations/BluetoothIntegration.cpp
    src/integrations/AudioIntegration.cpp
    src/integrations/ServicesIntegration.cpp
    src/integrations/StorageIntegration.cpp
    src/integrations/SessionIntegration.cpp
    src/integrations/DesktopIntegration.cpp
    src/integrations/PrintersIntegration.cpp
    src/integrations/WindowsIntegration.cpp
)
target_link_libraries(edgeline_core
    PUBLIC edgeline_transport edgeline_logic Qt6::Core Qt6::Network Qt6::DBus
           PkgConfig::X11XI PkgConfig::DBUS1 PkgConfig::UDEV PkgConfig::EVDEV ${CMAKE_DL_LIBS})

# --- the headless agent: owns every device, speaks JSON on a socket ---
add_executable(edgeline-agent
    src/agent/main.cpp
    src/agent/Api.cpp
    src/agent/ApiDisplayMethods.cpp
    src/agent/ApiProfiles.cpp
    src/agent/ApiSensorMethods.cpp
    src/agent/ApiSnapshots.cpp
    src/agent/ApiTouchMethods.cpp
    src/agent/DBusService.cpp
    src/agent/AutoBrightness.cpp
    src/agent/EnergyRecorder.cpp
)
target_link_libraries(edgeline-agent PRIVATE edgeline_core)

# --- the CLI ---
add_executable(edgeline src/cli/main.cpp src/cli/TouchTools.cpp)
target_include_directories(edgeline PRIVATE src)
target_link_libraries(edgeline PRIVATE edgeline_core)

# --- tests ---
enable_testing()

add_executable(edgeline_proto_tests tests/test_proto.cpp)
target_link_libraries(edgeline_proto_tests PRIVATE edgeline_proto)
target_include_directories(edgeline_proto_tests PRIVATE tests)
add_test(NAME proto COMMAND edgeline_proto_tests)

add_executable(edgeline_version_tests tests/test_version.cpp)
target_link_libraries(edgeline_version_tests PRIVATE edgeline_core)
target_include_directories(edgeline_version_tests PRIVATE tests)
# The expected version is handed in, so a stale cache cannot ship a binary
# whose version disagrees with the package around it.
add_test(NAME version COMMAND edgeline_version_tests ${EDGELINE_VERSION_STRING})

add_executable(edgeline_calibration_tests tests/test_calibration.cpp)
target_link_libraries(edgeline_calibration_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_calibration_tests PRIVATE tests)
add_test(NAME calibration COMMAND edgeline_calibration_tests)

add_executable(edgeline_amdgpu_tests tests/test_amdgpu.cpp)
target_link_libraries(edgeline_amdgpu_tests PRIVATE edgeline_core)
target_include_directories(edgeline_amdgpu_tests PRIVATE tests)
add_test(NAME amdgpu COMMAND edgeline_amdgpu_tests)

add_executable(edgeline_gpus_tests tests/test_gpus.cpp)
target_link_libraries(edgeline_gpus_tests PRIVATE edgeline_core)
target_include_directories(edgeline_gpus_tests PRIVATE tests)
add_test(NAME gpus COMMAND edgeline_gpus_tests)

add_executable(edgeline_touchconfig_tests tests/test_touchconfig.cpp)
target_link_libraries(edgeline_touchconfig_tests PRIVATE edgeline_core)
target_include_directories(edgeline_touchconfig_tests PRIVATE tests)
add_test(NAME touchconfig COMMAND edgeline_touchconfig_tests)

add_executable(edgeline_gesture_tests tests/test_gestures.cpp)
target_link_libraries(edgeline_gesture_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_gesture_tests PRIVATE tests)
add_test(NAME gestures COMMAND edgeline_gesture_tests)

add_executable(edgeline_xinput_tests tests/test_xinput.cpp)
target_link_libraries(edgeline_xinput_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_xinput_tests PRIVATE tests)
add_test(NAME xinput COMMAND edgeline_xinput_tests)

add_executable(edgeline_rules_tests tests/test_rules.cpp)
target_link_libraries(edgeline_rules_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_rules_tests PRIVATE tests)
add_test(NAME rules COMMAND edgeline_rules_tests)

add_executable(edgeline_colord_tests tests/test_colord.cpp)
target_link_libraries(edgeline_colord_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_colord_tests PRIVATE tests)
# Reads colormgr output captured from this machine.
add_test(NAME colord
         COMMAND edgeline_colord_tests
                 ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/colormgr-display-devices.txt)

add_executable(edgeline_colormgr_tests tests/test_colormgr.cpp)
target_link_libraries(edgeline_colormgr_tests PRIVATE edgeline_core)
target_include_directories(edgeline_colormgr_tests PRIVATE tests)
# Runs readColorDevices against a stand-in colormgr that answers from the
# captured fixtures, in German unless the message locale is pinned.
add_test(NAME colormgr
         COMMAND edgeline_colormgr_tests
                 ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/fake-colormgr)

add_executable(edgeline_ddcclient_tests tests/test_ddcclient.cpp)
target_link_libraries(edgeline_ddcclient_tests PRIVATE edgeline_core)
target_include_directories(edgeline_ddcclient_tests PRIVATE tests)
# Runs DdcClient against a stand-in ddcutil that answers the way the Edge does.
add_test(NAME ddcclient
         COMMAND edgeline_ddcclient_tests
                 ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/fake-ddcutil)

add_executable(edgeline_capabilities_tests tests/test_capabilities.cpp)
target_link_libraries(edgeline_capabilities_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_capabilities_tests PRIVATE tests)
# Reads a capability string captured from the real panel.
add_test(NAME capabilities
         COMMAND edgeline_capabilities_tests
                 ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/xeneon-edge-capabilities.txt)

add_executable(edgeline_cli_tests tests/test_cli.cpp)
target_link_libraries(edgeline_cli_tests PRIVATE edgeline_core)
target_include_directories(edgeline_cli_tests PRIVATE tests)
# Runs the real CLI binary against an in-process RpcServer on a temp socket.
add_test(NAME cli COMMAND edgeline_cli_tests $<TARGET_FILE:edgeline>)

# --- EdgeLine Next M0 (harden-agent-runtime) ---
add_executable(edgeline_laghistogram_tests tests/test_laghistogram.cpp)
target_link_libraries(edgeline_laghistogram_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_laghistogram_tests PRIVATE tests)
add_test(NAME laghistogram COMMAND edgeline_laghistogram_tests)

add_executable(edgeline_subscriptions_tests tests/test_subscriptions.cpp)
target_link_libraries(edgeline_subscriptions_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_subscriptions_tests PRIVATE tests)
add_test(NAME subscriptions COMMAND edgeline_subscriptions_tests)

add_executable(edgeline_display_tests tests/test_display.cpp)
target_link_libraries(edgeline_display_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_display_tests PRIVATE tests)
add_test(NAME display COMMAND edgeline_display_tests
         ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/displays)

add_executable(edgeline_replay_tests tests/test_replay.cpp)
target_link_libraries(edgeline_replay_tests PRIVATE edgeline_core)
target_include_directories(edgeline_replay_tests PRIVATE tests)
add_test(NAME replay COMMAND edgeline_replay_tests
         ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/touch)

# Agent-level acceptance tests: a real agent, a fake ddcutil, private dirs.
find_package(Python3 COMPONENTS Interpreter)
if(Python3_Interpreter_FOUND)
    set(_m0 ${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/test_m0_agent.py)
    set(_fake ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/fake-ddcutil)
    add_test(NAME m0_subscriptions COMMAND ${Python3_EXECUTABLE} ${_m0} $<TARGET_FILE:edgeline-agent> ${_fake} subscriptions)
    add_test(NAME m0_spawns COMMAND ${Python3_EXECUTABLE} ${_m0} $<TARGET_FILE:edgeline-agent> ${_fake} spawns)
    # The long ones are labelled so `ctest -LE slow` stays quick.
    add_test(NAME m0_lag COMMAND ${Python3_EXECUTABLE} ${_m0} $<TARGET_FILE:edgeline-agent> ${_fake} lag)
    add_test(NAME m0_soak COMMAND ${Python3_EXECUTABLE} ${_m0} $<TARGET_FILE:edgeline-agent> ${_fake} soak)
    add_test(NAME m2_pages COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/test_m2_pages.py $<TARGET_FILE:edgeline-agent> ${_fake})
    set_tests_properties(m0_lag m0_soak PROPERTIES LABELS slow TIMEOUT 300)
endif()

add_executable(edgeline_mpris_tests tests/test_mpris.cpp)
target_link_libraries(edgeline_mpris_tests PRIVATE edgeline_core)
target_include_directories(edgeline_mpris_tests PRIVATE tests)
add_test(NAME mpris COMMAND edgeline_mpris_tests)

add_executable(edgeline_brightness_tests tests/test_brightness_schedule.cpp)
target_link_libraries(edgeline_brightness_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_brightness_tests PRIVATE tests)
add_test(NAME brightness-schedule COMMAND edgeline_brightness_tests)

add_executable(edgeline_mtdecoder_tests tests/test_mtdecoder.cpp)
target_link_libraries(edgeline_mtdecoder_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_mtdecoder_tests PRIVATE tests)
add_test(NAME mtdecoder COMMAND edgeline_mtdecoder_tests)

add_executable(edgeline_touchrotate_tests tests/test_touchrotate.cpp)
target_link_libraries(edgeline_touchrotate_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_touchrotate_tests PRIVATE tests)
add_test(NAME touchrotate COMMAND edgeline_touchrotate_tests)

add_executable(edgeline_grabpolicy_tests tests/test_grabpolicy.cpp)
target_link_libraries(edgeline_grabpolicy_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_grabpolicy_tests PRIVATE tests)
add_test(NAME grabpolicy COMMAND edgeline_grabpolicy_tests)

add_executable(edgeline_touchownership_tests tests/test_touchownership.cpp)
target_link_libraries(edgeline_touchownership_tests PRIVATE edgeline_logic)
target_include_directories(edgeline_touchownership_tests PRIVATE tests)
add_test(NAME touchownership COMMAND edgeline_touchownership_tests)

add_executable(edgeline_profilerules_tests tests/test_profilerules.cpp)
target_link_libraries(edgeline_profilerules_tests PRIVATE edgeline_core)
target_include_directories(edgeline_profilerules_tests PRIVATE tests)
add_test(NAME profilerules COMMAND edgeline_profilerules_tests)

add_executable(edgeline_pagesmodel_tests tests/test_pagesmodel.cpp)
target_link_libraries(edgeline_pagesmodel_tests PRIVATE edgeline_core)
target_include_directories(edgeline_pagesmodel_tests PRIVATE tests)
add_test(NAME pagesmodel COMMAND edgeline_pagesmodel_tests)

add_executable(edgeline_pages_tests tests/test_pages.cpp)
target_link_libraries(edgeline_pages_tests PRIVATE edgeline_core)
target_include_directories(edgeline_pages_tests PRIVATE tests)
add_test(NAME pages COMMAND edgeline_pages_tests)

add_executable(edgeline_pages_store_tests tests/test_pages_store.cpp)
target_link_libraries(edgeline_pages_store_tests PRIVATE edgeline_core)
target_include_directories(edgeline_pages_store_tests PRIVATE tests)
add_test(NAME pages-store COMMAND edgeline_pages_store_tests)

add_executable(edgeline_notifications_tests tests/test_notifications.cpp)
target_link_libraries(edgeline_notifications_tests PRIVATE edgeline_core)
target_include_directories(edgeline_notifications_tests PRIVATE tests)
add_test(NAME notifications COMMAND edgeline_notifications_tests)

add_executable(edgeline_integrations_tests tests/test_integrations.cpp)
target_link_libraries(edgeline_integrations_tests PRIVATE edgeline_core)
target_include_directories(edgeline_integrations_tests PRIVATE tests)
add_test(NAME integrations COMMAND edgeline_integrations_tests)

add_executable(edgeline_activity_tests tests/test_activity.cpp)
target_link_libraries(edgeline_activity_tests PRIVATE edgeline_core)
target_include_directories(edgeline_activity_tests PRIVATE tests)
add_test(NAME activity COMMAND edgeline_activity_tests)

add_executable(edgeline_energy_tests tests/test_energy.cpp)
target_link_libraries(edgeline_energy_tests PRIVATE edgeline_core)
target_include_directories(edgeline_energy_tests PRIVATE tests)
add_test(NAME energy COMMAND edgeline_energy_tests)

# The API stays divided by job: no catch-all file, no method registered twice.
# Reads the sources only, so it is skipped where there is no Python (the
# AppImage's build container) instead of failing there.
if(Python3_Interpreter_FOUND)
    add_test(NAME api-parts COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tests/test_api_parts.py)
endif()

add_executable(edgeline_extras_tests tests/test_system_extras.cpp)
target_link_libraries(edgeline_extras_tests PRIVATE edgeline_core)
target_include_directories(edgeline_extras_tests PRIVATE tests)
add_test(NAME system-extras COMMAND edgeline_extras_tests)

# Virtual panel for the M1 integration tests (needs /dev/uinput; run with sudo).
add_executable(fake_edge_touch tests/tools/fake_edge_touch.c)
target_link_libraries(fake_edge_touch PRIVATE PkgConfig::EVDEV)
# Needs a virtual panel started as root (see docs/TESTING-TOUCH.md); skipped otherwise.
add_test(NAME m1_touch COMMAND python3 ${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/test_m1_touch.py)
set_tests_properties(m1_touch PROPERTIES LABELS "uinput" SKIP_RETURN_CODE 77 TIMEOUT 120
    ENVIRONMENT "EDGELINE_AGENT=${CMAKE_CURRENT_BINARY_DIR}/edgeline-agent")
