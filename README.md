# Cadence

**One task at a time.** A free, open-source, local-first focus timer — and a small stack of cubes that shows the work you actually did.

> **Status: V1 built — installable PWA.** No account, no server, no build step: `index.html` + `css/` + `js/` + a service worker. See [`SPEC.md`](SPEC.md) for the decisions and [`mockup.html`](mockup.html) for the design reference.

![Cadence](docs/screenshot.png)

## What it is

Cadence runs the Pomodoro rhythm (focus, short break, long break every N sessions) with four things a kitchen timer does not do:

- **Flow overflow (optional)** — when the timer hits zero the session is saved, then the clock keeps counting (`+02:14`) until you decide to take the break. Overflow minutes count, and are drawn as paler cubes. A finished break never overflows: it goes straight to focus.
- **Cubes** — every completed pomodoro drops one cube in the colour of the task's project, at the bottom of the day card. Overflow adds pale cubes of the same colour. **Arrange** sorts them by completion into GitHub-style rows.
- **Trophies (Hall of fame)** — **51 pixel drawings in 6 collections** (Garden, Pets, Night sky, Desk, Small wins, Hero), collected one pixel at a time: pin a drawing, every finished pomodoro spends its cube to light the next pixel (any colour fills any pixel) and the trophy unlocks at 100 %. Cubes are consumed, so you choose what you collect — from 11 cubes for the Sprout up to 538 for the Panda. Optional: a **Cubes & pixel-art trophies** switch in Settings hides the whole layer.
- **Scorecard** — two PNGs generated in the browser, nothing uploaded: a **1200×630** card (lifetime pomodoros, hours of focus, best streak, the trophies you unlocked, the one you are collecting, the URL) and a **1080×1920 story** version for TikTok / Shorts / Reels. With no session yet the card shows what Cadence is instead of a wall of zeros.
- **Tagline, welcome band and About** — the pitch *“One task, one pomodoro, one cube. Your work, visible.”* sits under the title, a short welcome band explains the three ideas on the first visit (gone after *Got it* or the first pomodoro), and **About** (header + footer) covers the author, the other projects, the licence and the Noto Emoji credit.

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
small ping per finished pomodoro to `cadence.happyto.dev`: how many, how long, a random
event id for de-duplication, and a **random device id** so unique Cadencers can be counted
— the server keeps only a keyed hash of it, never the id, never the IP, no task, no project,
no account. The About dialog then shows the community total (“N pomodoros · N h of focus —
N Cadencers — reported by people who chose to share”), read from `GET /v1/summary.json`
with CORS. The API contract and a Cloudflare Worker implementation live in
[`server/`](server/README.md); the live backend is a private Wispr app. Without a server
the app simply queues and stays silent.

## Data

Everything is stored locally in IndexedDB (`cadence`: a `meta` document + one row per session), so a year of pomodoros is a few hundred kB. Cadence asks for persistent storage after the first session, shows the usage in *Settings → Data*, and lets you export a JSON backup / CSV session log and import a backup back. Erasing everything is a button there too — nothing leaves the device unless you download it.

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
```

## Roadmap

- **V1 — installable PWA** ✅ timer, tasks, projects & colours, cubes, stats, trophies, scorecard, export/import. Installable from the browser on macOS, Linux and phones.
- **V2 — Tauri shell** (same front-end): menu-bar icon, global shortcut, exact timing when hidden, native notifications, autostart, and app/site blocking on desktop.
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

- "Pomodoro" and "Pomodoro Technique" are trademarks of Francesco Cirillo. Cadence is not affiliated with or endorsed by him.
- Cadence is an independent project; the people stacking cubes are the **Cadencers**.
- The small trophy drawings are derived from [Noto Emoji](https://github.com/googlefonts/noto-emoji) (Apache License 2.0, Google) and rendered into the Cadence 16-colour palette; Cat, Dog and Sprout are original. See [`CREDITS.md`](CREDITS.md).

## Licence

MIT — see [`LICENSE`](LICENSE).
