#!/usr/bin/env python3
"""Build latest.json, the manifest the in-app updater (tauri-plugin-updater) reads.

Usage: release-updater-json.py OUT_DIR VERSION TAG NOTES_FILE REPO

Looks in OUT_DIR for the bundles produced with bundle.createUpdaterArtifacts:
  macOS   Cadence.app.tar.gz (+ .sig)        -> darwin-aarch64 / darwin-x86_64
  Windows *-setup.exe (+ .sig)               -> windows-x86_64 (NSIS, installMode passive)
  Linux   *.AppImage (+ .sig)                -> linux-x86_64
URLs point at the GitHub release assets of TAG. Fails loudly when a platform or a
signature is missing: a manifest with a missing entry would silently stop updates
for that OS.
"""
import glob
import json
import os
import sys
import urllib.parse
from datetime import datetime, timezone


def one(pattern):
    hits = sorted(glob.glob(os.path.join(out, pattern)))
    if not hits:
        sys.exit("release-updater-json: missing " + pattern + " in " + out)
    return hits[0]


def sig_for(path):
    sig_path = path + ".sig"
    if not os.path.exists(sig_path):
        sys.exit("release-updater-json: missing signature " + os.path.basename(sig_path))
    with open(sig_path, "r", encoding="utf-8") as fh:
        sig = fh.read().strip()
    if not sig:
        sys.exit("release-updater-json: empty signature " + os.path.basename(sig_path))
    return sig


def url_for(path):
    return "https://github.com/{}/releases/download/{}/{}".format(repo, tag, urllib.parse.quote(os.path.basename(path)))


out, version, tag, notes_file, repo = sys.argv[1:6]
app_tgz = one("*.app.tar.gz")
exe = one("*-setup.exe")
appimage = one("*.AppImage")

with open(notes_file, "r", encoding="utf-8") as fh:
    notes = fh.read().strip()

manifest = {
    "version": version,
    "notes": notes,
    "pub_date": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "platforms": {
        "darwin-aarch64": {"signature": sig_for(app_tgz), "url": url_for(app_tgz)},
        "darwin-x86_64": {"signature": sig_for(app_tgz), "url": url_for(app_tgz)},
        "windows-x86_64": {"signature": sig_for(exe), "url": url_for(exe)},
        "linux-x86_64": {"signature": sig_for(appimage), "url": url_for(appimage)},
    },
}
target = os.path.join(out, "latest.json")
with open(target, "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print("wrote", target, "for", version, "->", ", ".join(manifest["platforms"]))
