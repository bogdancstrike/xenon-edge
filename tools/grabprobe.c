// SPDX-License-Identifier: GPL-3.0-or-later
// Try EVIOCGRAB on a node: prints "free" (and releases) or "busy".
#include <fcntl.h>
#include <linux/input.h>
#include <stdio.h>
#include <sys/ioctl.h>
#include <unistd.h>
#include <errno.h>
int main(int c, char** v) {
  int fd = open(v[1], O_RDONLY | O_NONBLOCK);
  if (fd < 0) { perror("open"); return 2; }
  if (ioctl(fd, EVIOCGRAB, 1) == 0) { ioctl(fd, EVIOCGRAB, 0); puts("free"); return 0; }
  puts(errno == EBUSY ? "busy" : "error"); return 1;
}
