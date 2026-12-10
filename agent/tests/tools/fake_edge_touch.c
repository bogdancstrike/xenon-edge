// SPDX-License-Identifier: GPL-3.0-or-later
// A virtual Xeneon Edge digitizer over uinput, for tests (M1 task 6.1).
// Same axes as the real panel (X 0..16383, Y 0..9599, 15 slots, direct).
// Needs write access to /dev/uinput (run with sudo).
//
// Prints its event node, then reads commands from stdin, one per line:
//   d <slot> <x> <y>   finger down in slot (new tracking id)
//   m <slot> <x> <y>   move
//   u <slot>           lift
//   s                  SYN_REPORT (end of frame)
//   w <ms>             wait
//   r                  unplug and replug (destroy, wait 500 ms, recreate); prints the new node
//   q                  quit (destroys the device)
#include <libevdev/libevdev-uinput.h>
#include <libevdev/libevdev.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static struct libevdev_uinput* make(struct libevdev* dev)
{
    struct libevdev_uinput* ui = NULL;
    if (libevdev_uinput_create_from_device(dev, LIBEVDEV_UINPUT_OPEN_MANAGED, &ui) < 0)
        return NULL;
    printf("%s\n", libevdev_uinput_get_devnode(ui));
    fflush(stdout);
    return ui;
}

int main(int argc, char** argv)
{
    const char* name = argc > 1 ? argv[1] : "EdgeLine test TouchScreen";
    struct libevdev* dev = libevdev_new();
    libevdev_set_name(dev, name);
    libevdev_set_id_bustype(dev, BUS_USB);
    libevdev_set_id_vendor(dev, 0x27c0);
    libevdev_set_id_product(dev, 0x0859);
    libevdev_enable_property(dev, INPUT_PROP_DIRECT);
    libevdev_enable_event_code(dev, EV_KEY, BTN_TOUCH, NULL);
    struct input_absinfo ax = { .minimum = 0, .maximum = 16383, .resolution = 76 };
    struct input_absinfo ay = { .minimum = 0, .maximum = 9599, .resolution = 106 };
    struct input_absinfo slot = { .minimum = 0, .maximum = 14 };
    struct input_absinfo tid = { .minimum = 0, .maximum = 65535 };
    libevdev_enable_event_code(dev, EV_ABS, ABS_X, &ax);
    libevdev_enable_event_code(dev, EV_ABS, ABS_Y, &ay);
    libevdev_enable_event_code(dev, EV_ABS, ABS_MT_SLOT, &slot);
    libevdev_enable_event_code(dev, EV_ABS, ABS_MT_POSITION_X, &ax);
    libevdev_enable_event_code(dev, EV_ABS, ABS_MT_POSITION_Y, &ay);
    libevdev_enable_event_code(dev, EV_ABS, ABS_MT_TRACKING_ID, &tid);
    struct libevdev_uinput* ui = make(dev);
    if (!ui) {
        perror("uinput");
        return 1;
    }
    char line[128];
    int next = 1;
    while (fgets(line, sizeof line, stdin)) {
        int s = 0, x = 0, y = 0;
        if (sscanf(line, "d %d %d %d", &s, &x, &y) == 3) {
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_SLOT, s);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_TRACKING_ID, next++);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_POSITION_X, x);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_POSITION_Y, y);
            libevdev_uinput_write_event(ui, EV_KEY, BTN_TOUCH, 1);
        } else if (sscanf(line, "m %d %d %d", &s, &x, &y) == 3) {
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_SLOT, s);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_POSITION_X, x);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_POSITION_Y, y);
        } else if (sscanf(line, "u %d", &s) == 1) {
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_SLOT, s);
            libevdev_uinput_write_event(ui, EV_ABS, ABS_MT_TRACKING_ID, -1);
        } else if (line[0] == 's') {
            libevdev_uinput_write_event(ui, EV_SYN, SYN_REPORT, 0);
        } else if (sscanf(line, "w %d", &s) == 1) {
            usleep((useconds_t)s * 1000);
        } else if (line[0] == 'r') {
            libevdev_uinput_destroy(ui);
            usleep(500 * 1000);
            ui = make(dev);
            if (!ui)
                return 1;
        } else if (line[0] == 'q') {
            break;
        }
        printf("ok\n");
        fflush(stdout);
    }
    libevdev_uinput_destroy(ui);
    libevdev_free(dev);
    return 0;
}
