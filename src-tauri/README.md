# Cadence desktop shell (Tauri v2)

The desktop app is the **same static app** as the PWA, wrapped in a thin Rust shell that
uses the system web view (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux).
There is no second code base, no bundler and no framework: `scripts/desktop-dist.sh`
copies `index.html`, `docs.html`, `css/`, `js/` and `icons/` into `src-tauri/dist` and
that folder is what gets bundled.

## Build it

Prerequisites: Rust (stable, 1.77+), Node 20+ for the Tauri CLI, and the usual platform
libraries.

```bash
# from the repository root
bash scripts/desktop-dist.sh                # copies the static app into src-tauri/dist
npx --yes @tauri-apps/cli@^2 dev           # run it during development
npx --yes @tauri-apps/cli@^2 build         # build the bundles into src-tauri/target/release/bundle
```

Linux needs `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf`.
macOS needs the Xcode command line tools. Windows needs the MSVC build tools and the
WebView2 runtime (present on Windows 11, installable on 10).

## Continuous builds

`.github/workflows/desktop.yml` builds three bundles in the matrix — macOS universal
(Apple silicon + Intel), Windows x64 and Linux x64 — and uploads them as workflow artifacts. Tag a commit
`desktop-v0.1.0` to build from a tag. Nothing is published to a release yet.

## In-app updates

The shell embeds `tauri-plugin-updater` (plus `tauri-plugin-process` for the relaunch).
On startup the app reads `https://github.com/happytodev/cadence/releases/latest/download/latest.json`,
compares its `version` with the running one and, in **Settings → Updates**, offers the
release notes and an **Install & restart** button (no installer to download by hand).

- The manifest `latest.json` (darwin-aarch64, darwin-x86_64, windows-x86_64, linux-x86_64)
  is generated at release time by `scripts/release-updater-json.py` from the signed
  artifacts; the release job writes it into the GitHub release of the tag.
- **Linux**: only the AppImage updates itself; the .deb must be reinstalled by hand.
- **Signing of the updates** (different from OS code signing): a minisign key pair.
  The public key is in `tauri.conf.json` (`plugins.updater.pubkey`); the private key
  is the GitHub secret `TAURI_SIGNING_PRIVATE_KEY` (backup kept outside the repo at
  `~/.config/cadence/updater.key`, no password). Losing it means shipping every
  update signed with a new key = users must install one release manually.
- `bundle.createUpdaterArtifacts: true` makes the build emit `.sig` files and the
  macOS `Cadence.app.tar.gz` the updater downloads.

## Signing (OS code signing — not done yet)

- **macOS**: without an Apple Developer ID the app is unsigned and Gatekeeper shows
  “unidentified developer”. Signing + notarisation need a Developer ID Application
  certificate (99 $/year) and these environment variables on the build: `APPLE_CERTIFICATE`,
  `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`,
  `APPLE_TEAM_ID`.
- **Windows**: unsigned installers trigger SmartScreen until they are signed with a
  code-signing certificate.
- **Linux**: nothing to sign (AppImage / .deb are fine as they are).

## Data and sync

The desktop web view has its **own storage origin**, separate from the browser PWA:
on first launch the app is empty. Either **Join** the encrypted vault of the web app
(sync code + secret phrase) or import a JSON backup (*Settings → Data → Import*).

Sync keeps working: the backend allows the Tauri origins (`tauri://localhost`,
`http://tauri.localhost`) in its CORS allow-list. No service worker is registered in the
desktop shell (`window.__TAURI__` is detected and `registerServiceWorker` steps aside).

## Possible next steps

Tray / menu-bar countdown with start–pause, native notifications at the end of a block,
a global shortcut, launch at login, keeping the machine awake during a focus block.
