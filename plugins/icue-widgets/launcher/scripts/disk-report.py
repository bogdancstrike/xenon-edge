"""Xenon Edge Macro Deck example: free space on every fixed drive.

The last line printed is shown as the toast on the Xeneon Edge.
"""
import os
import shutil
import string


def drives():
    for letter in string.ascii_uppercase:
        root = f"{letter}:\\"
        if os.path.exists(root):
            try:
                yield letter, shutil.disk_usage(root)
            except OSError:
                pass  # empty card reader, locked BitLocker volume, ...


summary = []
for letter, usage in drives():
    free_gb = usage.free / 1024**3
    used_pct = 100 * usage.used / usage.total
    print(f"{letter}:  {free_gb:8.1f} GB free  ({used_pct:4.1f}% used)")
    summary.append(f"{letter}: {free_gb:.0f} GB")

print("Free - " + "  ".join(summary))
