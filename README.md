# Cadence

**Cadence — focus timer for deep work.** Free, local-first. Turn your focus time into cubes — spend them on pixel-art trophies. Focus blocks with an optional overflow when you're in the flow, a small stack of cubes that shows the work you actually did.

> **Status: V1 built — installable PWA.** No account, no server, no build step: `index.html` + `css/` + `js/` + a service worker. See [`SPEC.md`](SPEC.md) for the decisions and [`mockup.html`](mockup.html) for the design reference.

![Cadence](docs/screenshot.png)

## What it is

Cadence runs the focus rhythm (focus, short break, long break every N sessions) with four things a kitchen timer does not do:

- **Flow overflow (optional)** — when the timer hits zero the session is saved, then the clock keeps counting (`+02:14`) until you decide to take the break. Overflow minutes count, and are drawn as paler cubes. A finished break never overflows: it goes straight to focus.
- **Cubes** — every completed focus block drops one cube in the colour of the task's project, at the bottom of the day card. Overflow adds pale cubes of the same colour. **Arrange** sorts them by completion into GitHub-style rows.
- **Trophies (Hall of fame)** — **51 pixel drawings in 6 collections** (Garden, Pets, Night sky, Desk, Small wins, Hero), collected one pixel at a time: pin a drawing, every finished focus block spends its cube to light the next pixel (any colour fills any pixel) and the trophy unlocks at 100 %. Cubes are consumed, so you choose what you collect — from 11 cubes for the Sprout up to 538 for the Panda. Optional: a **Cubes & pixel-art trophies** switch in Settings hides the whole layer.
- **Scorecard** — two PNGs generated in the browser, nothing uploaded: a **1200×630** card (lifetime focus blocks, hours of focus, best streak, the trophies you unlocked, the one you are collecting, the URL) and a **1080×1920 story** version for TikTok / Shorts / Reels. With no session yet the card shows what Cadence is instead of a wall of zeros.
- **Tagline, welcome band and About** — the pitch *“Turn your focus time into cubes. Spend them on trophies.”* sits under the title, a short welcome band explains the three ideas on the first visit (gone after *Got it* or the first focus block), and **About** (header + footer) covers the author, the other projects, the licence and the Noto Emoji credit.

## Principles

- **Free** — no paid tier, no trial.
- **Open source** — MIT licence.
- **Local-first** — everything lives in your browser (IndexedDB). No account, no server, no telemetry, no ads.
- **Yours** — full export (JSON, CSV) and import.
- **One screen, keyboard first** — `Space` start/pause, `1`/`2`/`3` focus and breaks, `T` new task, `S` settings, `A` arrange the cubes, `D` dark mode, `?` for the full list.

## Layout

Two columns, 50/50: the timer with **Today** beside it (same height), then today's cubes under the timer and the task list under Today. **Hall of fame** and **Settings** take the full width below, Settings with its controls on the left and *Projects & colours* on the right. Everything stacks into one column on narrow screens.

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

After that Cadence runs in its own window with its own icon, offline, and its data stays on the device.

## Community counters (optional, opt-in)

Off by default. *Settings → “Share anonymous counts with the Cadence community”* sends one
small ping per finished focus block to `cadence.happyto.dev`: how many, how long, a random
event id for de-duplication, and a **random device id** so unique Cadencers can be counted
— the server keeps only a keyed hash of it, never the id, never the IP, no task, no project,
no account. The About dialog then shows the community total (“N focus blocks · N h of focus —
N Cadencers — reported by people who chose to share”), read from `GET /v1/summary.json`
with CORS. The API contract and a Cloudflare Worker implementation live in
[`server/`](server/README.md); the live backend is a private Wispr app. Without a server
the app simply queues and stays silent.

## Telegram Mini App and the tip jar

Cadence runs unchanged as a **Telegram Mini App**: give BotFather the URL of the PWA
(`/newapp`) and the page detects Telegram, loads its WebApp SDK on demand, expands to
full height and follows Telegram's dark mode the first time. No extra server is needed —
a Mini App is a web page in Telegram's WebView, and the existing encrypted sync makes it
just another device of the same vault (Join with the 12-character code and the phrase).

The optional **tip jar** pays with **Telegram Stars** (`XTR`, the only currency Telegram
allows for digital goods in bots and Mini Apps). It never gives an advantage, a cube or a
trophy: it is a thank-you. A bot creates the invoice (`POST /v1/tip.json` → `createInvoiceLink`),
the app opens it with `WebApp.openInvoice`, and the bot's webhook (`POST /v1/tg/webhook`)
answers the pre-checkout query and records the payment with a **hashed** supporter id —
never the raw Telegram user id. Totals are shown in the dialog and on the community page.

Server settings (in the backend's `.env`): `CADENCE_TG_TOKEN` (BotFather token) enables
the jar; `CADENCE_TG_HOOK_SECRET` is the secret Telegram sends back in the
`X-Telegram-Bot-Api-Secret-Token` header. Without the token the Support button stays hidden.

## Desktop app (Tauri v2)

`src-tauri/` holds a thin Rust shell around the same static app — no second code base,
system web view, a dozen megabytes. `bash scripts/desktop-dist.sh` copies the app into
`src-tauri/dist`; then `npx --yes @tauri-apps/cli@^2 build` produces the bundles.
GitHub Actions builds macOS (universal: Apple silicon + Intel), Windows and Linux on every push and on
`desktop-v*` tags. See [`src-tauri/README.md`](src-tauri/README.md) for signing notes
(not done yet), how data and sync work from the desktop origin, and the next steps
(tray, notifications, global shortcut).

## Data

Everything is stored locally in IndexedDB (`cadence`: a `meta` document + one row per session), so a year of focus blocks is a few hundred kB. Cadence asks for persistent storage after the first session, shows the usage in *Settings → Data*, and lets you export a JSON backup / CSV session log and import a backup back. Erasing everything is a button there too — nothing leaves the device unless you download it.

## Project layout

```
index.html              one screen: timer, tasks, cubes, hall of fame, stats, settings
css/styles.css          design tokens (paper / warm near-black), 3 accents
js/app.js               state, timers, rendering, IndexedDB storage, export/import
js/trophies.js          the 51 drawings (art is data, not code)
manifest.webmanifest    PWA manifest
sw.js                   service worker: app shell cached, navigations network-first
icons/                  192 / 512 / maskable / apple-touch-icon
mockup.html             the original standalone design mockup (kept for reference)
docs/screenshot.png     screenshot used by this README
SPEC.md                 the spec: decisions, entities, workflows, acceptance criteria
CREDITS.md              Noto Emoji attribution (Apache 2.0) for the trophy art
server/                 optional community counters (Cloudflare Worker + API contract)
src-tauri/              desktop shell (Tauri v2): Cargo project, config, icons, README
scripts/desktop-dist.sh copies the static app into src-tauri/dist before a desktop build
```

## Roadmap

- **V1 — installable PWA** ✅ timer, tasks, projects & colours, cubes, stats, trophies, scorecard, export/import. Installable from the browser on macOS, Linux and phones.
- **V2 — Tauri shell** 🚧 the shell exists (`src-tauri/`, same front-end, CI builds macOS/Windows/Linux); next: menu-bar icon, global shortcut, native notifications, autostart, app/site blocking on desktop.
- **Later (idea)** — optional sync (WebDAV), a public Cadencers page built only from scorecards people choose to publish.

Out of scope for V1: accounts, cloud sync, mobile push, app stores.

## Development notes

- **No build step on purpose**: vanilla ES modules, no framework, no runtime dependency. Serving the folder is the whole deploy, and Tauri can wrap these same files later.
- **Timer correctness**: the countdown is computed from timestamps, never from tick counts, so a hidden tab or a throttled timer cannot drift. The running state is saved too: a reload (or a closed window) resumes the countdown, a paused timer stays paused, and a session that reached zero while the app was closed is recorded and the app lands on the break.
- **Dev hook**: `?speed=60` multiplies the clock (`?speed=600`) so a 25-minute session can be tested in seconds. Off by default.
- **After changing a file**, bump `CACHE` in `sw.js` (`cadence-v1` → `cadence-v2`): static assets are served cache-first, so the browser keeps the old copy until the worker rotates.

## Contributing

Issues and ideas are welcome. Keep the project's principles in mind: free, local-first, no tracking.

## Credits and trademarks

- Cadence is an independent project; the people stacking cubes are the **Cadencers**.
- The small trophy drawings are derived from [Noto Emoji](https://github.com/googlefonts/noto-emoji) (Apache License 2.0, Google) and rendered into the Cadence 16-colour palette; Cat, Dog and Sprout are original. See [`CREDITS.md`](CREDITS.md).

## Licence

MIT — see [`LICENSE`](LICENSE).
