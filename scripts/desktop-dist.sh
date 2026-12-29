#!/usr/bin/env bash
# Copies the static PWA into src-tauri/dist, the folder the desktop shell bundles.
# The app stays a single code base: no build step, no bundler — a copy and nothing else.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/src-tauri/dist"

rm -rf "$out"
mkdir -p "$out"

for f in index.html docs.html manifest.webmanifest; do
  cp "$root/$f" "$out/$f"
done

cp -r "$root/css" "$root/js" "$root/icons" "$out/"
# the desktop shell needs no service worker: ship a stub so the registered name exists but does nothing
printf '// the desktop shell registers no service worker\n' > "$out/sw.js"

echo "desktop dist ready: $out"
