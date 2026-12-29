# Focus timer — V1 spec

- Working title: **cadence** (name open — see D-01)
- Status: draft for review · 2026-12-26
- Owner: Fred
- Mockup: `mockup.html` (same folder, standalone, opens in a browser)
- Format: installable PWA (V1) → optional Tauri shell (V2)

## 1. What it is

A free, open-source, local-first focus timer built around the focus rhythm:
one task at a time, configurable focus/break cycles, a soft overflow when you are
in the flow, a small task list with focus block estimates, and simple local stats.
No account, no server, no ads, no telemetry.

## 2. Decisions

| id | question | state | answer |
|----|----------|-------|--------|
| D-01 | Product name | **open** | shortlist: Cadence, Sillage, Ember — check availability first; "focus block" is a registered trademark, keep it out of the name |
| D-02 | Delivery format | answered | installable PWA for V1; Tauri shell later only if demand is confirmed |
| D-03 | V1 scope | answered | timer + tasks + stats; no app/site blocking, no sync |
| D-04 | Licence | answered | MIT |
| D-05 | Data model | answered | local-first: IndexedDB only, no account, no backend, full export |
| D-06 | Front-end stack | answered | **no build step**: vanilla ES modules (`js/app.js`, `js/trophies.js`), plain CSS, no framework, no runtime dependency, no bundler — serving the folder is the deploy, and Tauri can wrap the same files |
| D-07 | UI language | answered | English UI only in V1, no i18n framework; strings live inline in `index.html` / `js/app.js` |
| D-08 | Repository | answered | GitHub `happytodev/cadence`, public from the first commit (see D-23) |
| D-09 | Projects | answered | a task belongs to one project or none; each project has a colour; tasks without a project use the default colour |
| D-10 | Cubes | answered | one cube per completed focus session, coloured by its project; overflow is counted and drawn as cubes in the same colour, paler |
| D-11 | Cube layout | answered | by default cubes pile up loosely at the bottom of the day card; "Arrange" sorts them in completion order into GitHub-style rows |
| D-12 | Overflow accounting | answered | overflow minutes belong to the session that reached zero, count in the day's minutes, appear in stats/export and as pale cubes |
| D-13 | Overflow toggle | answered | "Overflow after focus (flow mode)" can be switched off in settings; off = a finished focus session goes straight to the break and the clock through the tray of cubes |
| D-14 | Projects management | answered | projects live in Settings: add (name + palette colour), rename, recolour, delete; a deleted project's tasks fall back to "No project" |
| D-15 | Break end | answered | a break ending always goes straight to focus (auto-start if enabled) — overflow never applies to a break |
| D-16 | Cube hover | answered | hovering a cube shows its real time: the focus duration (25 min by default) for a focus block cube, the actual minutes for an overflow cube, plus the task name |
| D-17 | Cube pile | answered | cubes are simulated (gravity, collisions, small rotations) and land anywhere in the drop tray; the tray is ~420 px wide on desktop so a day's cubes pile up instead of lining the floor |
| D-18 | Trophies | answered | a trophy is a pixel drawing in palette colours on a **64×64 canvas** (4096 cells); the drawing does not have to fill it — its value is the number of drawn cells. Sprout 11 cubes, Cat 336 (24×22 hand-drawn), Dog 353 (26×25 chibi sitting dog sampled cell-by-cell from a drawn reference: Ink 248, Ochre 36, Bone 65, Rose 4, with eyes/nose/tongue redrawn by hand). It unlocks only when every colour of the drawing is covered (see D-22). Hall of fame fits each art in a 330×280 px stage (cell = min(byWidth, byHeight), gap = cell/14) and locked pixels keep 88 % of their colour |
| D-19 | Cadencers / scorecard | answered | a locally-generated 1200×630 scorecard (cubes, streak, trophies, #Cadencers) downloadable as PNG — no upload, no tracking; a public page comes later if demand exists |
| D-20 | Name | answered | the product is **Cadence**, the community is its **Cadencers** |
| D-21 | Palette | answered | 16 colours for projects (and pixel art), not 8: 8 hues + 8 tones (Ink, Smoke, Bone, Cocoa, Sand, Sage, Sky, Violet…) so drawings can be shaded; custom colours snap to the nearest palette entry |
| D-22 | Trophy filling | answered | **one cube = one pixel, any colour fills any pixel.** A finished focus block drops one cube; a pinned drawing consumes it and lights up its next pixel (reading order). The trophy unlocks at 100 % filled. Filled pixels are full colour, unfilled ones are a **ghost** (26 % of the colour mixed into the panel + a 70 % inset ring) so progress is obvious while the drawing still reads; each trophy shows a progress bar plus `n/need cubes · %`. The old per-colour gate is dropped — it forced users to run projects of every colour; a « true colours » bonus variant (pixel filled with its exact colour) is parked for later |
| D-23 | Repository | answered | public repo `github.com/happytodev/cadence` (created 2026-12-26), MIT, topics focus-timer/focus block/pwa/local-first |
| D-24 | Cubes are spent | answered | cubes are a **stock, not a lifetime threshold**: filling a pixel consumes the cube, so 353 cubes = either the Cat or the Dog, not both. Balance = lifetime cubes − cubes spent. This is the motivation: choosing what you collect has a cost |
| D-25 | Choosing the drawing | answered | the user **pins a quest** (the drawing being collected); pinning pours the whole unspent balance into it, every new cube keeps filling it, unpinning keeps the cubes for later. Nothing is random; no order is imposed, the three drawings are just a suggested ladder (11 → 336 → 353) |
| D-26 | Gamification off | answered | Settings has a **Cubes & pixel-art trophies** switch. Off: the Today's cubes card and the Hall of fame card (and the scorecard button) are hidden, sessions still record normally — the pixel art is an opt-in layer, never a requirement |
| D-27 | Trophy set V1 | answered | **51 trophies in 6 collections** — Garden (11), Pets (10), Night sky (8), Desk (8), Small wins (8), Hero (6). Price = number of pixels, from 11 (Sprout) to 538 (Panda), median 117. The 48 small/medium ones are derived from **Noto Emoji (Apache 2.0, Google)** rendered at 512 px, flattened to the 16-colour palette (CIELAB nearest, k-means 4-6 clusters, alpha mask, cocoa outline); Cat, Dog and Sprout are bespoke. The Hall of fame filters by collection and shows `n/m collected` per collection |

| D-28 | Storage layout (V1) | answered | IndexedDB database `cadence`: object store `meta` (key `state`: settings, projects, tasks, quest, filled, cycle, arrangement, ui) + object store `sessions` (keyPath `id`, one row per session). `save()` is debounced 120 ms, writes the meta document plus only the sessions whose JSON changed, and is flushed on `pagehide` / tab hide. `navigator.storage.persist()` is requested after the first session; usage and persistence state are shown in Settings → Data |
| D-29 | Dev hook | answered | `?speed=60` multiplies the timer clock (and `?speed=600`) so a 25-minute session can be exercised in seconds. Never on by default, not exposed in the UI |

| D-30 | Scorecard V1 | answered | two locally-drawn PNGs, never uploaded: **1200×630** (lifetime focus blocks, hours, best streak, `collecting since`, 3 biggest unlocked trophies with `n of 51 trophies collected`, pinned-quest bar, URL, date, `#Cadencers`) and **1080×1920 story** for short video, with the footer kept above 87 % of the height (platform UI). Trophies are scaled per drawing to fit a box (`fitCell`) so a 4-row Sprout and a 26-row Cat look like a set. With zero sessions the card shows the pitch and the URL instead of zeros |
| D-31 | Tagline, welcome band, About | answered | header tagline **“Turn your focus time into cubes. Spend them on trophies.”** (one line, 26 rem); a welcome band appears while the install is empty (`ui.welcome` false and no session) and disappears on *Got it* or the first saved focus block; an **About** dialog (header button + footer link) gives what Cadence is, the author (Frédéric Blanc / happytodev, happyto.dev), four other projects (Blogr, Phage, Typhoon, Filament Social Networks), licence, Noto Emoji credit and the focus block trademark line. English only, no invented links |

| D-32 | Screen layout (V1) | answered | one two-column grid, 50/50: **timer | Today** on the first row (grid stretch → the Today card is as tall as the timer), **Today's cubes | Tasks** on the second, then **Hall of fame** and **Settings** full width. Settings is a full-width block under the Hall of fame, opened from its summary (or `S`), with two columns: timer/behaviour controls + accent + data on the left, **Projects & colours** on the right. Below 880 px everything stacks in one column: timer, Today, cubes, Tasks, Hall of fame, Settings. Alternate order (Tasks above Today) is a one-line change of `grid-template-areas` |

| D-33 | Screen layout, second pass | answered | Tasks sits above Today: `timer | tasks` then `cubes | stats`, so the Today card is no longer stretched against the timer but the pairs still share a height (timer 434 = tasks 434, cubes = stats 317). Today carries a lifetime line under the bars: `29 focus blocks since December 2026 · 12 h focused` (or “Your first focus block starts the count — everything stays on this device.” when empty). Settings keeps its full-width two-column block under the Hall of fame |
| D-34 | Community counters | answered | **opt-in** (`settings.shareCounts`, off by default, `#setShare`), sent to `https://cadence.happyto.dev`. A finished focus block queues `{v, event, focus blocks, minutes, overflowMinutes, device}` in the IndexedDB `outbox` store (7-day TTL, removed on 2xx/409) and POSTs it to `/v1/ping`; failures are silent, retried at boot / on `online` / on the next focus block. `device` is a random UUID created once in the browser (`S.deviceId`) — unique Cadencers are counted server-side as `HMAC-SHA256(device, CADENCE_PEPPER)`, the raw id and the IP are never stored. `GET /v1/summary.json` (CORS, max-age 300) returns `{focus blocks, hours, cadencers, today, updatedAt}` and feeds `#communityLine` in About. Backend: Wispr app in the **private** repo `cadence-wispr` (routes, SQLite, 60 pings/min per IP, `php8.6 bin/wispr db:migrate`, smoke tests); a Cloudflare Worker reference + the contract live in `server/` |

| D-35 | Timer survives a reload | answered | the running state lives in `S.runtime` (meta): `{mode, status, endsAt|remainingMs|overflowMs, elapsedMs, cycle, overflowSessionId}` written on start / pause / overflow / setMode. On boot `restoreRuntime()` recomputes from timestamps: still running → resume; already ended → record the completed session (dated `endsAt`), cycle + 1, move to the break (auto-start follows prefs); paused → restore the remainder; overflow → resume counting from the saved value (time away is never credited as focus) |
| D-36 | Scale | answered | after a 14-inch laptop report, the Type scale was tightened: clock `clamp(52px, 8.2vw, 92px)` (was 64→112), card padding 18 (was 22), shell gap 14 and max-width 1060, header h1 26px, and the two-column layout now holds down to 760 px (was 880) |

| D-40 | Focus block range | answered | the Focus setting is **15–30 minutes** (`#setFocus` min/max, clamped at boot for older saved values); the community counter accepts the same range — a 2-minute or 45-minute session is answered `counted:false, reason:"ignored"` and counts nothing, and a ping is always worth **one** focus block whatever the client claims. Rationale: the literature studies 12/3 and 24/6 blocks (no study proves 25 optimal), so 15–30 keeps the app inside the studied band. |
| D-41 | Hardening `/v1/ping` | answered | (1) CORS allow-list (`https://happytodev.github.io` + local dev origins) with `Vary: Origin` instead of `*`; (2) strict payload checks (`v=1`, event `[A-Za-z0-9_-]{8,64}`, minutes 15–30, focus blocks ≥ 1), body capped at 2 KB (`413`); (3) plausibility budgets: same device ≥ 13 min apart, ≤ 24 focus blocks/day/device, ≤ 240/day/address (address kept only as a per-day HMAC bucket), burst 30/min → `429`; (4) refusals answer `200 {ok:true, counted:false, reason}` so the outbox drops them instead of retrying; (5) security headers on the HTML (CSP, `nosniff`, `no-referrer`). Migration `002_harden_pings.php` adds `devices.last_count_at`, `device_days`, `ip_days`. |

| D-42 | Focus blocks counted in 25-minute equivalents | answered | an accepted session (15–30 min) adds its minutes to a per-sender stock (`carry` table, keyed by the device hash, or the hashed address when a ping has none); every full **25 minutes = 1 focus block**, the remainder waits for the next session. Four 15-minute sessions = **2 focus blocks + 10 min held**; a 30-minute session = 1 focus block + 5 held. The stock is internal and **never exposed** by `/v1/summary.json` or the pages — only whole focus blocks are shown. `minutes`/`hours` keep the real duration; `focus blocks` in the request is ignored. The daily caps count sessions (24/day/device, 240/day/address). Migration `003_carry.php`. |

| D-43 | Daily budgets counted in minutes, not sessions | answered | answer to “10 h a day of 15-minute focus blocks”: the old 24-session cap cut a heavy user at 6 h. Budgets are now **960 focus minutes/day/device** (16 h, raised from 12 h on request — 64 × 15-minute blocks fit) and **3600 minutes/day/address** (60 h, an office), stored in `device_days.minutes` / `ip_days.minutes` (migration `004_daily_minutes.php`). A 10 h day of 15-minute blocks gives 40 accepted sessions → **24 focus blocks** (600 / 25). These caps only limit what the backend counts: the app's timer, cubes and local history are untouched. |
| D-44 | About section on the community page | answered | the page on `cadence.happyto.dev` now carries an **About** block mirroring the app's dialog: the one-line pitch, what Cadence is (free, MIT, local-first, only opt-in counters shared), the author (Frédéric Blanc, happyto.dev / @happytodev), the five other projects (Wispr, Blogr, Phage, GiftKeepr, Framework Heroes) and the fine print (source link, Noto Emoji Apache 2.0 credit, “focus block” trademark, no cookies/analytics/accounts). |

| D-45 | Cubes card: periods + square physics | answered | the card keeps the title **Cubes** and gains period chips — **Today / This month / This year / All time** (counts on each chip, `S.ui.cubePeriod` persisted, chips driven by `renderPeriods()`). The pile now simulates **axis-aligned squares, not discs**: hero/no discs with a 17.2 px contact means two cubes side by side leave no gap, so a falling cube lands on their top instead of wedging between them; landing with the centre past the edge tips the cube so it slips beside the one below and falls to the floor; the horizontal start comes from the cube id (deterministic scatter); resting cubes are **never rotated** (the old ±15° `r` is gone); the tray is as wide as the heap needs (~3 rows) and centred, and the simulation stops when the tray is full (newest kept, `latest N shown` in the summary). |

| D-46 | Timer column + collapse | answered | option A from the mockup: the timer card shows a **column of cubes beside the clock** (10 for focus = 2.5 min each, 5 for the short break = 1 min, 5 for the long break = 3 min), filling from the bottom (`renderTimeFill()`), coloured by mode — brick focus, teal short break, plum long break. When the block ends **the column collapses** (top cube first, staggered fall with spin, `collapseTimeFill()`, 0.72 s, `prefers-reduced-motion` respected) and on a focus end **the top cube is the one that flies to the Cubes tray** — the tray animation starts from the top cube's rect instead of the clock. Overflow: the column stays full during the flow, collapses when leaving it (`leaveOverflow`, releasing the overflow cube if one drops). Hidden when the gamification switch is off. |

| D-47 | Time split by task, time views, finished tasks | answered | (a) a focus block now tracks **which task got which slice**: `focusParts` + `partMs` accumulate while the timer runs, `switchFocusTask()` closes the slice when the task changes, `takeFocusParts()` turns them into `session.parts` (`taskId, taskTitle, projectId, seconds`); the block keeps one cube and its colour/title/estimate from the dominant task, the cube tooltip lists the split (`14 min Tâche A · 11 min Tâche B`) and the estimate is spent on the dominant task. (b) The Today card gains **Time by project / by task** with chips Day / Week / Month and a Projects / Tasks switch (`renderTimeViews()`, `S.ui.timeTab`, `S.ui.timeRange`, calendar week starting Monday, parts counted per slice). (c) Finished tasks leave the open list into a collapsible **Done (n)** group with a *Clear done* button. |
| D-48 | Cube pile: stable and knocking | answered | cubes are now simulated **oldest first** (the pile that is there never moves when a new cube arrives; the tray widens ten cubes at a time instead of every cube), a newcomer that lands on a cube sitting at the edge of its own support (`edgeLoad > HALF - 3`) **knocks it over** — that cube and everything resting on it are removed and dropped again (max 24 knocks) — and any cube whose final position changed is animated from its previous spot to the new one (`lastPilePos` + WAAPI, 420 ms) so a settle reads as a fall, not a jump. |

| D-49 | Task form picks a project (and can create one) | answered | the add-task form carries a **project picker** (`#taskProject`, chips-styled select with the project colour on the left border) listing every project plus “＋ New project…”. Picking the last one reveals `#taskProjectNew` (full width, auto-focused); on submit a name that does not exist yet is created on the spot with the **first palette colour nobody uses** (`p…` id), a name that already exists is reused, and the new task is filed under it. The picker keeps the last choice (`newTaskProject`). |
| D-50 | Cube tooltip date | answered | the tooltip stamps the day as **YYYY/MM/DD** (`2026/12/28`) instead of YY/MM/DD. |

| D-51b | Done tasks can be unchecked | answered | the task click/change handlers (`onTaskClick`, `onTaskProjectChange`) are bound to both `#taskList` and `#taskDone`, so a task sent to the Done group by mistake comes back to the open list when its tick is clicked (its estimate, project and colour controls work there too). |
| D-51 | Task form palette, dots help, scorecard identity | answered | (a) choosing “＋ New project…” in the add-task form also shows the **16-colour palette** (`#taskPalette`), preselected on the first colour nobody uses; the picked colour is the new project's. (b) an **(i)** next to the cycle dots explains them on hover/focus (`.info-tip` + `.info-bubble`). (c) scorecard: right-hand block moved inside a 1118 px content edge (the trophies count and the quest bar were sitting on the frame), optional **nickname** (`S.profile.name`, under the tagline), optional **avatar** (shrunk to 160 px, round, bottom-right in landscape / top-right in the story), optional **Cadencer number** from the new `POST /v1/rank.json` (asked only on click, only when sharing is on). |

| D-52 | Slice threshold, cube colours, Working-on strip | answered | (a) a slice under **60 s** is not a task of its own: `takeFocusParts` folds it into the dominant task so the block keeps its full length. (b) each cube of the fill column (`FILL_CUBES[focus] = 10`, 2.5 min each) takes the colour of the project that held **most** of its slice (`fillCubeColors`, no half-and-half cubes); pauses keep teal/plum. (c) the `Working on` block becomes the **tinted strip** (variant A): left border + light tint in the project colour, project chip, pips = focus blocks spent (filled) / left (ghost) / **over plan** (`--fluo` #ff3b2f, glow), text '2 of 2 done · +1 over plan'; `task.spent` counts finished blocks so the pips know the total. |

| D-53 | Attribution fixes: task added mid-focus, slices survive a reload, modes locked, legacy repair | answered | (a) a task added from the form (or promoted after Clear done) goes through `switchFocusTask()`, so `partTaskId` and the open slice follow; a focus started with no task no longer records its block on “No project” while borrowing the task's title. (b) `recordFocus` only takes `pid` from the dominant part when that part's task exists. (c) `focusParts`, `partMs`, `partTaskId` travel in `S.runtime` (written on switch, pause, mode change and every ~4 s of focus) and `restoreRuntime()` restores them, so a reload mid-block keeps each task's share and the cube colours already filled. (d) `switchMode()` ignores clicks while `status !== 'idle'` and the `.mode` buttons are disabled with a tooltip while a block runs or is paused. (e) `repairOrphanProjects()` (run in `hydrate`) gives a session sitting on “No project” the project of its task when that title owns exactly one project. |

| D-54 | The forecast is a time budget | answered | a finished block hands its seconds to **each task it touched** (`chargeTaskTime`); a task banks `bankMs` and every full `S.settings.focus` minutes consumes one **planned** focus block (`estimate--`, `spent++`, then `over++` past the plan). A task planned 2 × 25 min is therefore done after exactly 50 min of real work, even spread across blocks: 12.5 min (half a block) + 25 min = 37.5 → 1 done, 12.5 banked. The strip shows the bank on the next pip (`b.off.is-part`, `--b` = fraction) and in the text (`13 min in`). Partial blocks stay excluded (no cube, no bank). |

| D-55 | Buddy the mascot + 720 px shell | answered | Buddy (prototype option B: cube, arms, feet, sprout, blush; eyelids closed in break) lives in the timer card next to `#stateLine` (`.state-row`, `.mascot-wrap[data-gamif]`, 46 px), coloured by `--accent`; `renderTimer()` sets `mascot.m-idle` (bob + blink), `m-focus` (narrow eyes + sway), `m-break` (lids, zz, breathe), `m-done` (3 hops + sparkles, during overflow); hidden under 640 px and when gamification is off; animations off with `prefers-reduced-motion`. Layout: `.top`, `.welcome` and `.shell` all capped at **720 px** (half of a 1440 screen), grid keeps 2 columns down to **640 px**, clock `clamp(44px, 5.2vw, 58px)`, `.clock-tag` max 78 px so it never collides with the digits. |
| D-56 | Updates land on the first reload | answered | the service worker fetches with `cache: 'no-cache'` (HTTP revalidation) so a new deploy is never masked by the browser's HTTP cache; `APP_VERSION` in `app.js` is printed in the footer `#appVer` so the running build can be checked at a glance (bump it with `CACHE`). |

| D-60 | One live instance at a time | answered | the installed app and a browser tab share the same IndexedDB, so both running the timer recorded every focus twice. `leadership()` asks for the Web Lock `cadence-leader` (`ifAvailable`) before `restoreRuntime()`; the holder runs as before, the other window calls `becomeFollower()`: banner `#followerBar` (« Another Cadence window is active… read-only »), timer/tasks inert (CSS + `follower` guards in `save`/`saveNow`/`switchMode`/shortcuts), a 500 ms display tick driven by `S.runtime.endsAt`, `syncFollower()` re-reads meta + sessions on `BroadcastChannel('cadence-sync')` messages (posted after each `saveNow`), on window focus and on visibilitychange. Closing the leader lets the follower reload into the leader role. |
| D-59 | The strip counts the running block live | answered | `renderNowPips` adds `task.bankMs` + the slices of the running/paused focus that belong to the task (`focusParts` + `partMs` when `partTaskId` matches) and derives `consumed = floor(live / focusMs)`, `spent = task.spent + consumed`, `left = estimate − consumed`, `over` past the plan and the partial pip from `live % focusMs`. The stored task is still charged only at block end (`chargeTaskTime`), so the pips and the `N min in` text move in real time (25 min reached mid-block → the pip flips to a filled one and the count drops), and a Reset (partial) takes the live part back without touching the task. |
| D-58 | Square cubes, readable mascot, fluid width, two-line add form | answered | (a) the cube bar segments are **18×18 squares** (`flex: 0 0 auto`) so they read as cubes, not rectangles; the majority rule stays (the cube in progress can change colour while the new task holds more of its slice). (b) the mascot uses fixed brick colours (#a63d28 body, #7d2a1a outline, ink eyes) — following `--accent` made it a dark violet blob on the violet accent. (c) `.shell`, `.top` and `.welcome` are fluid again (`max-width: 1060px`), clock `clamp(46px, 5.2vw, 80px)`; at ≤ 860px the add-task form wraps: the title field takes a full line, the project picker + Add share the next one. |
| D-57 | Horizontal cube bar, neutral idle cubes | answered | `#timeFill` moved under `.clock-row` and drawn as a **horizontal** bar of 10 segments (`flex-direction: row`, `i { flex: 1 1 0; height: 13px }`, fill via `scaleX` from the left) — it frees ~150 px of card height. A cube whose slice has not started is **neutral** (`is-idle`, grey ghost, no colour from the active project): before, every not-yet-started cube took the active project's colour, so clicking another task made the whole bar look recoloured; the only cube that can still change colour is the one being filled, and only while the new task holds more of its slice. |

| D-61 | End-to-end encrypted sync between devices | answered | `POST /v1/sync.json` (`op: get` / `op: put`, optimistic `baseVersion`, 409 returns the current row, blob ≤ 900 000 base64 chars, code only stored as HMAC, `vaults(code_hash, blob, version, updated_at)` migration `005_vaults.php`). Client: a **sync code** (12 chars, A-Z minus confusables, shown XXXX-XXXX-XXXX) + a **secret phrase** (≥ 8 chars) → PBKDF2-SHA256 300 000 iterations, salt = SHA-256('cadence-sync:'+code) → AES-GCM 256 with a random IV per push, gzip when `CompressionStream` exists (flag byte + IV + ciphertext, base64). Key material (never the phrase) is kept in `localStorage['cadence.sync']` = `{code, raw, version, lastSync}`. Merge: sessions union by id (richer overflow wins), tasks/projects by `updatedAt` (newer wins) with tombstones `S.deleted.{tasks,projects}` written when a task is cleared or a project deleted, `filled` per trophy = max, quest = local else remote, settings stay local per device. `syncNow()` pulls, merges, applies when the remote adds something, pushes only when the merged state differs from the remote, retries once on 409. Triggers: boot, after a focus block (+1.5 s), every 5 min while connected, *Sync now*. Verified end to end across three fresh browser profiles against the production vault. |

| D-62 | Working-on strip can't overflow, docs page | answered | (a) `.now-side` is a wrapping flex row (chip + count side by side, wrapping as one block under the title), `.now-count` / `.pips` wrap, and `renderNowPips` caps the pips at 12 (8 spent + 4 over + the rest of the ghosts) because 12 pips plus a long text (`5 of 10 done · 5 left · 12 min in · +2 over plan`) ran past the card edge. (b) `docs.html` (English, same palette) documents the app, the forecast, the cubes, privacy, the sync (create/join, what syncs, merge, encryption, recovery) and is linked from the header (`Docs`), the footer and the SW asset list. |

| D-63 | UI languages: English source, French and Polish shipped | answered | `js/i18n.js` holds `LANGS` (en, fr, pl), `TEXT` (English string → translation, ~190 entries per language, looked up on the **decoded** text so HTML entities like `&amp;` must be written as `&`), `RULES` (regex for counted strings: `N of M done`, `N left`, `+N over plan`, `X min in`, `Done (n)`, `N × M min · finish ~ HH:MM`, `N focus blocks · …`, `N of M trophies collected`) and `translateDom(lang)` (text nodes + `placeholder`/`aria-label`/`title`, re-run at the end of `render()` when `lang !== 'en'`; idempotent, so switching back is a reload). `S.settings.lang` (empty = `detectLang()` from `navigator.languages`), select `#setLang` filled from `LANGS`, change → `save(); flushSave(); location.reload()`. Missing key = English fallback. English stays the source: no keys, no build step. |

| D-64 | Published scorecard + QR code | answered | `POST /v1/card.json` (body `{image: 'data:image/png;base64,…'}` ≤ 1.2 MB, PNG magic checked) stores the PNG in `cards(id, png, created_at, delete_hash)` (migration `006_cards.php`) and answers `{id, url, deleteToken}`; `POST /v1/card-delete.json` with `{id, token}` removes it (token only stored as HMAC); `GET /c/<id>.png` serves the image and `GET /c/<id>` the HTML page with `og:image`/`og:url`/`twitter:card` (handled directly in `public/index.php`, 404 page otherwise). In the app: `#sharePublish` uploads `drawScorecard('landscape')`, stores `S.profile.cardUrl` (+ `localStorage['cadence.card'] = {id, token}`), `#shareOnline` shows the link, `#shareDelete` unpublishes; `drawQr(ctx, url, RX-204, 496, 78)` draws the QR with the vendored `js/qrcode.js` (MIT, Kazuhiko Arase, loaded as a classic script before the module). The story card has no QR. |

## 3. Goals (V1)

- Start a focus session in one action; keyboard-first on desktop (Space, 1/2/3).
- Never drift: the countdown is computed from timestamps, not from tick counts.
- Respect flow: when the timer hits zero the session is saved and an overflow
  phase keeps counting until the user decides to break or stop.
- Save partial sessions (a 12-minute focus is 12 minutes of focus).
- One task at a time, with a focus block estimate per task and an estimated finish
  time for the day.
- Day/week stats that fit on one screen and stay honest: no gamification, no
  fake numbers.
- Works offline, reloads cleanly, exports everything (JSON, CSV).

## 4. Non-goals (V1)

- App / website blocking (platform-specific, V2 at the earliest, inside a Tauri shell).
- Multi-device sync, accounts, teams, cloud.
- Mobile push reminders (iOS needs a push server for alarms when the screen is off).
- Store distribution, mobile app stores.

## 5. Entities (IndexedDB)

### Colour palette (16, fixed)

teal `#2f7d6b` · ochre `#c08a2e` · plum `#8a5a8f` · blue `#3f6fa8` ·
brick `#b5523f` · olive `#5f8a3a` · rose `#a35d7a` · smoke `#8b8578` (default) ·
steel `#3e92be` · cocoa `#77552e` · sand `#cfaa7f` · ink `#302f2d` ·
bone `#e4ddcd` · sage `#9cc598` · sky `#7eb0db` · violet `#513ab9`

Measured with CIEDE2000: closest pair = plum/rose at 10.6 (was already in the
original 8); all other pairs ≥ 11.4. Light and dark themes both handled (a thin
inset rim keeps Ink/Bone cubes readable).

```
Project { id, name, color, isDefault? }             // colour from the palette
Task    { id, title, estimate (1..12 focus blocks), done, projectId|null, createdAt, order }
Session { id, taskId|null, projectId, mode: focus|short|long, startedAt, endedAt,
          minutes, overflowMin, partial: bool, outcome: completed|partial|abandoned }
Prefs   { focusMin 25, shortMin 5, longMin 15, cycles 4,
          autoStartBreak false, autoStartFocus false, soundOn true,
          theme light|dark, accent, cubesArranged false }
DayStat { date, minutes, sessions }   // derived from Session, cached
```

## 6. Workflows

- **WF-01 Start / pause / resume** a focus session on the active task.
- **WF-02 Session completes** — timer reaches zero → session recorded as
  `completed`, cycle counter +1, notification + sound, enter overflow.
- **WF-03 Overflow** — time keeps counting up (`+MM:SS`), the extra minutes are
  added to the session; two exits: take the break, or stop.
- **WF-04 Partial session** — stopping or switching mid-session records
  `partial` with `focusedSeconds` (ignored under 5 seconds).
- **WF-05 Break flow** — after N focus sessions the break is long; a completed
  long break resets the cycle. Auto-start follows prefs.
- **WF-06 Tasks & estimate** — add, check, pick active task, adjust estimate;
  `finish ≈ now + Σ(estimate × focus) + breaks`.
- **WF-07 Stats** — today's focused minutes, sessions, streak; 7-day bars.
- **WF-08 Export** — JSON (full) and CSV (sessions).
- **WF-09 Keyboard** — Space start/pause, 1/2/3 modes, T new task, S settings,
  A arrange cubes, D dark/light, `?` shortcut sheet; ignored while typing.
- **WF-10 Persistence** — survives reload and offline; all writes local.
- **WF-11 Projects & colours** — every task carries a project (or none = default
  colour); the active task's project colours the session it records.
- **WF-12 Cubes** — a completed focus session drops one cube in its project colour
  at the bottom of the day card; overflow minutes add pale cubes of the same
  colour (one per full 25-minute block with its real duration, the remainder as
  a partial cube); cubes fall into a tray with a simple 2-D physics settle
  (gravity, bounce, collisions, slight rotation) and stay where they land until
  **Arrange** sorts them by completion order into GitHub-style rows (and
  **Scatter** puts them back).
- **WF-13 Projects** — create, rename, recolour and delete projects from
  Settings; the task list and the cube legend follow immediately.
- **WF-14 Tooltip** — hovering a cube shows project, real duration and task.
- **WF-15 Timer chain** — focus ends → overflow (if enabled) or break; a break
  ends → focus (auto-start if enabled). No overflow ever on a break.
- **WF-16 Trophies** — each drawing is a grid of palette colours; a trophy
  unlocks when, for EVERY colour, the user's lifetime focus block cubes of that
  colour reach the pixel count of that colour. Progress fills per colour.

## 7. Acceptance criteria

- **A-01** Given a 25-minute focus session started at T, when 10 minutes pass the
  clock shows 15:00 ± 1 s, including when the tab was hidden.
- **A-02** Given a session that reaches zero, then the session is saved with
  outcome `completed` and the cycle dot count increases by one.
- **A-03** Given the timer passed zero, when the user keeps working, then the
  clock counts up from 0 and the extra minutes are added on exit.
- **A-04** Given a session stopped after 12 minutes, then a `partial` session of
  12 minutes is recorded and today's minutes include it.
- **A-05** Given 4 completed focus sessions, then the next break is long; after
  the long break the cycle is 0.
- **A-06** Given two open tasks with estimates 2 and 1, then the finish estimate
  equals 3 focus blocks + 2 short breaks from now.
- **A-07** Given a reload during a running session, then tasks, prefs and
  history are intact and the countdown **picks up where it was** (timestamp-based); a paused
  session reopens paused, and a session that reached zero while the app was closed is
  recorded and the app lands on the break.
- **A-08** Given the app is offline, then the page loads and the timer runs.
- **A-09** Given the user clicks Export, then a JSON file containing every
  session and task downloads, with no network call.
- **A-10** Given focus is set to 50, then the next idle focus clock shows 50:00.
- **A-11** Given 12 minutes of overflow after a focus session, then the day's
  minutes include the 12, the session stores `overflowMin: 12`, and the cube
  field shows one pale cube in the task's project colour.
- **A-12** Given a task with no project, then its cubes use the default colour.
- **A-13** Given 17 completed sessions today, then "Arrange" shows 17 cubes in
  completion order, left to right, wrapping every 12 cubes; "Scatter" returns
  them to the pile.
- **A-14** Given the user presses `?`, then a sheet lists every shortcut; T, S,
  A and D trigger their actions and do nothing while a text field or a select
  has focus.
- **A-15** Given a completed session, then its cube appears at the bottom of the
  page with a drop animation (skipped under prefers-reduced-motion).
- **A-16** Given a break reaches zero with auto-start focus on, then the focus
  timer starts at once — the app never enters overflow from a break.
- **A-17** Given overflow is disabled in settings, then a focus session that
  reaches zero records its cube and moves to the break instead of overflowing.
- **A-18** Given a project is added in Settings with a colour, then it appears in
  every task's project select, in the legend and can be picked for new sessions.
- **A-19** Given the pointer hovers a cube, then the tooltip shows the project and
  the cube's own duration (25 min for a classic focus block, the real minutes for
  an overflow cube).
- **A-20** Given a drawing that needs 4 Ink pixels and 2 Brick pixels, then with
  4 Ink cubes and 1 Brick cube the trophy stays locked and shows Brick 1/2.
- **A-21** Given a project colour chosen by the user, then it snaps to one of the
  16 palette colours, so cube counting by colour stays exact.

## 8. Screens & states

- One main screen: timer card (modes, clock, state line, cycle dots, controls,
  current task + its project), tasks card (title, estimate stepper, project
  select, check), side column (today stats + 7-day bars, settings), and a
  full-width **Today's cubes** card (pile / arranged rows + project legend with
  today's count per project).
- Timer states: `idle`, `running`, `paused`, `overflow`.
- Light (paper) and dark (warm near-black) themes, both first-class; three accent
  options (brick, forest, violet).
- Empty state for the task list and for a day with no cubes; no other empty
  screen in V1.

## 9. Platform constraints (the traps)

### Local storage budget

- **localStorage: 5 MiB per origin** (10 MiB total Web Storage, half sessionStorage). It is
  fine for a small settings blob; the session log belongs in IndexedDB.
- **IndexedDB quota (2026 figures, MDN "Storage quotas and eviction criteria"):**
  - Chromium (Chrome, Edge): up to **60 % of total disk** per origin, persistent or not
  - Firefox: best-effort = min(**10 % of disk**, **10 GiB** per site group); persistent
    = up to 50 % of disk, capped at 8 TiB
  - Safari / WebKit (macOS 14+, iOS 17+): about **60 % of disk** for a browser or an
    installed web app, about 15 % for an embedded WKWebView; older Safari asked above 1 GiB
- **How big our data is:** a session is ~150–200 bytes of JSON. 10 focus blocks a day for
  10 years ≈ 36 500 sessions ≈ 6–7 MB — four orders of magnitude under any quota.
  Trophies and pixel art are static data in the bundle, not user rows.
- **Eviction is the real risk, not size:** best-effort storage can be evicted under
  storage pressure (LRU), and Safari proactively evicts origins unused for 7 days. So:
  call `navigator.storage.persist()` after the first session, show
  `navigator.storage.estimate()` in Settings, and keep JSON/CSV export + import as the
  backup path. Wrap writes in try/catch for `QuotaExceededError`.

### Other traps

- **Background throttling** — Chrome may wake a hidden tab once a minute. All
  timing is timestamp-based; an optional ambient sound keeps the page in the
  "playing audio" class, which is exempt from intensive throttling.
- **Notifications** — browser Notification API when granted; on iOS web push
  only works for an installed PWA (16.4+) and needs a push server for alarms with
  the screen off. V1 targets desktop browsers; the limit is documented, not hidden.
- **Install** — Chrome/Edge on macOS, Linux and Android; Safari "Add to Home
  Screen" on iOS (opens as a web app by default since iOS 26). No store.
- **Offline** — service worker cache, app shell only.

## 10. After V1 (only if demand)

- **V2 — Tauri shell** around the same front-end: tray/menu bar, global
  shortcut, exact timing when hidden, native notifications, autostart.
- **V2 — blocking** (apps/sites), first on desktop inside the Tauri shell.
- **Later** — optional sync (WebDAV), never mandatory.

### Ideas parked (not committed)

- **Public Cadencers page / leaderboard** — opt-in only, built from user-published
  scorecards; no accounts, no tracking before V1 ships.
- **More trophies** — each new drawing is a new threshold; the art is data, not code.

## 11. Open questions to close before coding

1. D-01 name (shortlist + availability check)
2. D-06 stack (vanilla TS + Vite, or no build step at all?)
3. D-07 UI language (English only, or FR/EN from day one?)
4. D-08 repository location and visibility
