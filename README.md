# Cadence

**One task at a time.** A free, open-source, local-first focus timer — and a small stack of cubes that shows the work you actually did.

> **Status: design / mockup.** V1 is not built yet. The spec and an interactive mockup live in this repo: [`SPEC.md`](SPEC.md) and [`mockup.html`](mockup.html).

![Cadence mockup](docs/screenshot.png)

## What it is

Cadence runs the Pomodoro rhythm (focus, short break, long break every N sessions) with four things a kitchen timer does not do:

- **Flow overflow (optional)** — when the timer hits zero the session is saved, then the clock keeps counting (`+02:14`) until you decide to take the break. Overflow minutes count, and are drawn as paler cubes.
- **Cubes** — every completed pomodoro drops one cube in the colour of the task's project, at the bottom of the day card. Overflow adds pale cubes of the same colour. **Arrange** sorts them by completion into GitHub-style rows.
- **Trophies (Hall of fame)** — **51 pixel drawings in 6 collections** (Garden, Pets, Night sky, Desk, Small wins, Hero), collected one pixel at a time: pin a drawing, every finished pomodoro spends its cube to light the next pixel (any colour fills any pixel) and the trophy unlocks at 100 %. Cubes are consumed, so you choose what you collect — from 11 cubes for the Sprout up to 538 for the Panda. Optional: a **Cubes & pixel-art trophies** switch in Settings hides the whole layer.
- **Scorecard** — a 1200×630 PNG generated in the browser with your cubes, streak, trophies and `#Cadencers`. Download it, post it — nothing is uploaded.

## Principles

- **Free** — no paid tier, no trial.
- **Open source** — MIT licence.
- **Local-first** — everything lives in your browser (IndexedDB). No account, no server, no telemetry, no ads.
- **Yours** — full export (JSON, CSV).
- **One screen, keyboard first** — `Space` start/pause, `1`/`2`/`3` focus and breaks, `T` new task, `S` settings, `A` arrange the cubes, `D` dark mode, `?` for the full list.

## How it works (V1)

1. Add a task and give it a project — each project has a colour from the 16-colour palette.
2. Estimate the task in pomodoros; Cadence shows the estimated finish time for the day.
3. Start. Focus. When the timer rings, the session is recorded and a cube drops.
4. Take the break, repeat; after N sessions, a long break.
5. Watch the pile grow, arrange it, unlock trophies, share your scorecard.

## Roadmap

- **V1 — installable PWA**: timer, tasks, projects & colours, cubes, stats, trophies, scorecard, export. Installable from the browser on macOS, Linux and phones.
- **V2 — Tauri shell** (same front-end): menu-bar icon, global shortcut, exact timing when hidden, native notifications, autostart, and app/site blocking on desktop.
- **Later (idea)** — optional sync (WebDAV), a public Cadencers page built only from scorecards people choose to publish.

Out of scope for V1: accounts, cloud sync, mobile push, app stores.

## Design documents

- [`SPEC.md`](SPEC.md) — the specification: decisions, entities, workflows, acceptance criteria.
- [`mockup.html`](mockup.html) — a standalone, interactive mockup: open it in a browser, no build needed.

## Development

Not started. The proposal is vanilla TypeScript + Vite, no UI framework and no runtime dependency; service worker for offline; IndexedDB for storage. Open decisions (stack, UI language, repo layout) are tracked in `SPEC.md` §2.

## Contributing

Issues and ideas are welcome once V1 exists. Keep the project's principles in mind: free, local-first, no tracking.

## Credits and trademarks

- "Pomodoro" and "Pomodoro Technique" are trademarks of Francesco Cirillo. Cadence is not affiliated with or endorsed by him.
- Cadence is an independent project; the people stacking cubes are the **Cadencers**.
- The small trophy drawings are derived from [Noto Emoji](https://github.com/googlefonts/noto-emoji) (Apache License 2.0, Google) and rendered into the Cadence 16-colour palette; Cat, Dog and Sprout are original. See [`CREDITS.md`](CREDITS.md).

## Licence

MIT — see [`LICENSE`](LICENSE).
