# Codenotch worker (vendored)

The Python worker from [codenotch-ubuntu](https://github.com/bogdancstrike/codenotch-ubuntu)
(MIT, see `LICENSE`), copied unchanged. EdgeLine's Codenotch plugin runs the installed worker
(`/usr/lib/codenotch/codenotch-worker`, from the codenotch .deb) when there is one, so the GNOME
extension and the panel share one backend, one settings file and one cache. This copy is the
fallback for machines without the extension. Refresh it with `tools/vendor-codenotch.sh`.
