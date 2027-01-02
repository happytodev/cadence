# Cadence

**Cadence — focus timer for deep work.** Free, local-first. Turn your focus time into cubes — spend them on pixel-art trophies. Focus blocks with an optional overflow when you're in the flow, a small stack of cubes that shows the work you actually did.

> **Status: running in four places, one code base** — an installable PWA at <https://happytodev.github.io/cadence/>, a **Telegram Mini App** (same page, inside Telegram), a **Tauri v2 desktop shell** (macOS / Windows / Linux, unsigned CI builds) and an optional **end-to-end encrypted sync** between them. No account, no ads, no tracking; everything that leaves a device is opt-in and described below.

![Cadence](docs/screenshot.png)

## What it is

Cadence runs the focus rhythm (focus, short break, long break every N sessions) and adds what a kitchen timer does not:

- **Flow overflow (optional)** — when the timer hits zero the session is saved, then the clock keeps counting (`+02:14`) until you decide to take the break. Overflow minutes count, and are drawn as paler cubes. A finished break never overflows: it goes straight to focus.
- **Tasks, projects and estimates** — estimate a task in focus blocks, colour it by project, and see what it actually cost: blocks done inside the plan, **`+N over plan`** when it ran long, and the history of every change to the plan.
- **Cubes** — every completed focus block drops one cube in the colour of the task's project, at the bottom of the day card. Overflow adds pale cubes of the same colour. **Arrange** sorts them by completion into GitHub-style rows.
- **Trophies (Hall of fame)** — **51 pixel drawings in 6 collections** (Garden, Pets, Night sky, Desk, Small wins, Hero), collected one pixel at a time: pin a drawing, every finished focus block spends its cube to light the next pixel (any colour fills any pixel) and the trophy unlocks at 100 %. Cubes are consumed, so you choose what you collect — from 11 cubes for the Sprout up to 538 for the Panda. Optional: a **Cubes & pixel-art trophies** switch in Settings hides the whole layer.
- **Scorecard** — two PNGs generated in the browser, nothing uploaded: a **1200×630** card (focus blocks, hours of focus, best streak, the trophies you unlocked, the one you are collecting) and a **1080×1920 story** version for TikTok / Shorts / Reels. With no session yet the card shows what Cadence is instead of a wall of zeros. Optionally publish the card at `cadence.happyto.dev/c/<id>` (QR on the card opens that page).
- **Activity** — focus blocks, hours, streak and a breakdown by project or task over day / week / month / year.
- **Three languages** — English, Français, Polski; everything translated, including the About dialog.
- **One screen, keyboard first** — `Space` start/pause, `1`/`2`/`3` focus and breaks, `T` new task, `S` settings, `A` arrange the cubes, `D` dark mode, `?` for the full list.

## Principles

- **Free** — no paid tier, no trial.
- **Open source** — MIT licence.
- **Local-first** — everything lives in your browser (IndexedDB), the app works offline, and no account is ever created.
- **Opt-in only** — community counters, publishing a card, sync and the tip jar each wait for an explicit decision; with all of them off nothing leaves the device.
- **Yours** — full export (JSON, CSV) and a validated import.

## Run it

**Hosted copy: <https://happytodev.github.io/cadence/>** — open it and install it, nothing to run locally. (GitHub Pages serves the static files: each visitor's data stays in their own browser.)

Or run it from the repo — no toolchain, no dependency, no build step.

```sh
cd cadence
python3 -m http.server 8137
# then open http://localhost:8137
```

A service worker needs `http(s)` (not `file://`), so use the local server or the hosted copy.

### Install it on your machine

- **Chrome / Edge (macOS, Windows, Linux, Android)** — the install button inside *Settings → Data → Install Cadence* when the browser offers it, or the install icon in the address bar, or ⋮ → *Install app*.
- **Safari (macOS, iOS)** — *File → Add to Dock* (macOS 14+), or *Share → Add to Home Screen* on iPhone/iPad.
- **Telegram** — open the bot [@cadence_focus_bot](https://t.me/cadence_focus_bot) and press **Open Cadence**: a Mini App with its own button, full height, following Telegram's theme.

After that Cadence runs in its own window with its own icon, offline, and its data stays on the device.

## Sync between devices (optional, end-to-end encrypted)

*Settings → Sync*: one device presses **Create code** (12 characters), the others **Join** with the same code and the **same secret phrase** of at least 8 characters.

- The phrase never leaves the device: **PBKDF2-SHA256, 300 000 iterations** → **AES-GCM 256**, random 12-byte IV per snapshot (gzip flag in front). The server stores one opaque blob per code (the code itself is only kept as a keyed hash) with an optimistic version: a stale write answers 409 with the current snapshot, which the app merges (tasks, projects, sessions, trophy progress, the pinned quest, deletions).
- The derived AES key is a **non-extractable `CryptoKey`** kept in IndexedDB (`keys` store); localStorage holds only the code and the last sync time.
- The leader tab is the only one that syncs (Web Locks); a second tab stays read-only until the leader goes away. A tab opened with `?speed=` never syncs.

## Community counters (optional, opt-in)

Off by default. *Settings → “Share anonymous counts with the Cadence community”* sends one
small ping per finished focus block to `cadence.happyto.dev`: how many, how long, a random
event id for de-duplication, and a **random device id** so unique Cadencers can be counted
— the server keeps only a keyed hash of it, never the id, never the IP, no task, no project,
no account. The About dialog then shows the community total (“N focus blocks · N h of focus —
N Cadencers — reported by people who chose to share”), read from `GET /v1/summary.json`
with CORS. The API contract and a Cloudflare Worker reference implementation live in
[`server/`](server/README.md); the live backend is a private Wispr app (`cadence.happyto.dev`).
Without a server the app simply queues and stays silent.

## Telegram Mini App and the tip jar

Cadence runs unchanged as a **Telegram Mini App**: give BotFather the URL of the PWA
(`/newapp`) and the page detects Telegram, loads its WebApp SDK on demand, expands to
full height and follows Telegram's dark mode the first time. No extra server is needed —
a Mini App is a web page in Telegram's WebView, and the existing encrypted sync makes it
just another device of the same vault (Join with the 12-character code and the phrase).
Writing `/start` to the bot answers with a short text and an **Open Cadence** button.

The optional **tip jar** pays with **Telegram Stars** (`XTR`, the only currency Telegram
allows for digital goods in bots and Mini Apps). It never gives an advantage, a cube or a
trophy: it is a thank-you. A bot creates the invoice (`POST /v1/tip.json` → `createInvoiceLink`),
the app opens it with `WebApp.openInvoice`, and the bot's webhook (`POST /v1/tg/webhook`)
answers the pre-checkout query and records the payment with a **hashed** supporter id —
never the raw Telegram user id. Totals are shown in the dialog and on the community page.
Other ways to help (Revolut, Ko-fi) come from the server's environment and are simply links.

Server settings (in the backend's `.env`): `CADENCE_TG_TOKEN` (BotFather token) enables
the jar; `CADENCE_TG_HOOK_SECRET` is the secret Telegram sends back in the
`X-Telegram-Bot-Api-Secret-Token` header — if the token is set without a secret the webhook
refuses every update (503). Without the token the Support button stays hidden.

## Desktop app (Tauri v2)

`src-tauri/` holds a thin Rust shell around the same static app — no second code base,
system web view, ~5 MB on macOS and 77 MB on Linux (AppImage + deb). `bash scripts/desktop-dist.sh`
copies the app into `src-tauri/dist`; then `npx --yes @tauri-apps/cli@^2 build` produces the bundles.

GitHub Actions builds macOS (universal: Apple silicon + Intel), Windows (MSI + NSIS) and Linux
on a `desktop-v*` tag or on demand (*Actions → Desktop (Tauri) → Run workflow*); the bundles are
uploaded as **workflow artifacts** (a real release job is the next step). **The bundles are
unsigned** — macOS Gatekeeper warns until a Developer ID signs and notarises them, Windows
SmartScreen until a code-signing certificate is added; both are documented in
[`src-tauri/README.md`](src-tauri/README.md) with the signing environment variables and the
data/sync notes for the desktop origin.

## Data

Everything is stored locally in IndexedDB (`cadence`, schema v3: a `meta` document, one row per
session, an `outbox` for pending community pings and the `keys` store for the non-extractable sync
key), so a year of focus blocks is a few hundred kB. Cadence asks for persistent storage after the
first session, shows the usage in *Settings → Data*, and lets you export a JSON backup / CSV session
log and import a backup back (validated field by field: ids, colours, counts, settings, profile).
Erasing everything is a button there too — nothing leaves the device unless you choose to send it.

## Project layout

```
index.html              one screen: timer, tasks, cubes, hall of fame, activity, settings
docs.html               the documentation page (in-app docs link)
css/styles.css          design tokens (paper / warm near-black), 16 accents
js/app.js               state, timers, rendering, IndexedDB storage, sync, scorecard, export/import
js/i18n.js              English source + Français, Polski
js/qrcode.js            tiny QR encoder for the scorecard (no dependency)
js/trophies.js          the 51 drawings (art is data, not code)
manifest.webmanifest    PWA manifest
sw.js                   service worker: app shell cached, navigations network-first
icons/                  192 / 512 / maskable / apple-touch-icon
mockup.html             the original standalone design mockup (kept for reference)
docs/screenshot.png     screenshot used by this README
SPEC.md                 the spec: decisions, entities, workflows, acceptance criteria
CREDITS.md              Noto Emoji attribution (Apache 2.0) for the trophy art
server/                 API contract + Cloudflare Worker reference (live backend is private)
src-tauri/              desktop shell (Tauri v2): Cargo project, config, icons, README
scripts/desktop-dist.sh copies the static app into src-tauri/dist before a desktop build
.github/workflows/      Pages deploy is automatic; desktop.yml builds the Tauri bundles
```

The backend (community counters, card pages, encrypted vaults, Telegram webhook) is a private
Wispr app: `POST /v1/ping`, `GET /v1/summary.json`, `GET /v1/rank.json`, `POST /v1/sync.json`,
`POST /v1/card.json`, `GET /c/<id>`, `POST /v1/tip.json`, `GET /v1/tips.json`,
`POST /v1/tg/webhook`. It keeps only keyed hashes, refuses non-JSON bodies, and was audited
through an OWASP pass on 2026-12-30.

## Roadmap

- **V1 — installable PWA** ✅ timer, tasks, projects & colours, cubes, activity, 51 trophies, scorecard, export/import, FR/PL.
- **V2 — Tauri shell** ✅ same front-end, CI builds macOS/Windows/Linux (unsigned); next: signing (Apple Developer ID + notarisation, Windows certificate), a real release job on `desktop-v*`, menu-bar icon, global shortcut, native notifications.
- **Done since** — Telegram Mini App + Stars tip jar, end-to-end encrypted sync, i18n, the online card page and this documentation.
- **Later** — iOS/iPadOS (Tauri v2, needs a Mac + Apple account), desktop app/site blocking.

Out of scope: accounts, ads, telemetry, cloud lock-in.

## Development notes

- **No build step on purpose**: vanilla ES modules, no framework, no runtime dependency. Serving the folder is the whole deploy, and Tauri wraps these same files.
- **Timer correctness**: the countdown is computed from timestamps, never from tick counts, so a hidden tab or a throttled timer cannot drift. The running state is saved too: a reload (or a closed window) resumes the countdown, a paused timer stays paused, and a session that reached zero while the app was closed is recorded and the app lands on the break.
- **Dev hook**: `?speed=60` multiplies the clock (`?speed=600`) so a 25-minute session can be tested in seconds. Off by default, and such a tab shows a yellow banner and never syncs.
- **After changing a file**, bump `CACHE` in `sw.js` (`cadence-v1.3.1` → `cadence-v1.3.2`) and `APP_VERSION` in `js/app.js`: static assets are served cache-first, so the browser keeps the old copy until the worker rotates.
- **Copy/titling** lives in one grid: *focus timer for deep work* (category), *cadence — one task at a time* (name), *Free, local-first. Turn your focus time into cubes — spend them on pixel-art trophies.* (tagline), plus the description paragraph. Keep the Telegram bot profile, the `<title>`, the manifest, the Tauri bundle and this file saying the same words.

## Contributing

Issues and ideas are welcome. Keep the project's principles in mind: free, local-first, no tracking.

## Credits and trademarks

- Cadence is an independent project; the people stacking cubes are the **Cadencers**.
- The small trophy drawings are derived from [Noto Emoji](https://github.com/googlefonts/noto-emoji) (Apache License 2.0, Google) and rendered into the Cadence 16-colour palette; Cat, Dog and Sprout are original. See [`CREDITS.md`](CREDITS.md).
- "Pomodoro" is a trademark of Francesco Cirillo and is deliberately not used in this project (the app speaks of *focus blocks*).

## Licence

MIT — see [`LICENSE`](LICENSE).
