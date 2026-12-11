#!/bin/sh
# Refresh the vendored Codenotch worker and renderer from a codenotch-ubuntu checkout.
set -eu
SRC="${1:-$HOME/workspace/dev/codenotch-ubuntu}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cp "$SRC"/backend/codenotch/*.py "$ROOT/ui/vendor/codenotch-backend/codenotch/"
cp "$SRC/backend/codenotch-worker" "$ROOT/ui/vendor/codenotch-backend/"
cp "$SRC/LICENSE" "$ROOT/ui/vendor/codenotch-backend/LICENSE"
for f in render.js usage.js glyphs.js; do cp "$SRC/extension/$f" "$ROOT/ui/bundled-plugins/dev.edgeline.codenotch/vendor/$f"; done
cp "$SRC/LICENSE" "$ROOT/ui/bundled-plugins/dev.edgeline.codenotch/vendor/LICENSE"
echo "vendored from $SRC ($(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || echo unknown))"
node "$ROOT/tools/bundle-codenotch.js"
