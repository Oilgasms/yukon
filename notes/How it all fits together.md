---
title: How it all fits together
tags: [yukon, growup, launcher, systems]
updated: 2026-12-30
repos: [Oilgasms/yukon, Oilgasms/growup-blocker]
---

# How it all fits together

Everything I've built falls into **two repos**, a handful of **Google Sheets**, and some **Apps Scripts** in my Google account that connect them.

- **Yukon** (`Oilgasms/yukon`) is the **pixel town**: a 3D island that grows from what I actually do (workouts, runs, Bible, books, films, music). It's a website, and it's also the "Yukon town" artifact on claude.ai.
- **Grow Up** (`Oilgasms/growup-blocker`) started as a Reels blocker and grew into **my whole phone**. It's a receipt-style Android launcher, plus the **computer page** the phone serves to a laptop, plus the Apps Scripts, the Morning Paper and a Windows Reddit blocker.

The two repos hardly ever talk to each other directly. They meet in **three places**:
1. **The Google Sheets**, mainly the workout sheet. They're the source of truth for workouts, Bible readings and finished books.
2. **The relay script**, which is how the phone gets data out to the world: the mixtape and phone runs.
3. **Yukon's `data/` folder** on GitHub. The phone reads it back for the Almanac and the Diary.

> [!tip] The one-sentence version
> I do things → the phone and the sheets record them → GitHub copies everything into `yukon/data/` twice a day → the town rebuilds itself from that, and the phone reads the summary back.

---

## 1. The big picture

```mermaid
flowchart LR
  subgraph Me["What I do"]
    lift[Lift / ride / run]
    read[Read Bible / books]
    watch[Watch films]
    listen[Play music & podcasts]
    eat[Log food]
  end

  subgraph Phone["Phone: Grow Up launcher"]
    L[Launcher pages<br/>TODAY · LISTEN · APPS]
    CP[Computer page<br/>TextsServer :8765]
    MX[Mixtape / Albums]
    OT[OpenTracks runs → StravaUp]
    DI[Diary · Books · Log]
  end

  subgraph Google["My Google account"]
    WS[(Workout sheet<br/>Fit-ter by 30)]
    BS[(Bible sheet<br/>M'Cheyne)]
    BK[(Book Tracker)]
    RELAY{{relay.gs}}
    WAPP{{workout web app}}
    BAPP{{Bible reading add-on}}
    BOOKS{{books.gs}}
    PAPER{{Morning Paper}}
  end

  subgraph Outside["Outside services"]
    STRAVA[Strava]
    LB[Letterboxd]
    CRONO[Cronometer]
    WX[Open-Meteo / NOAA]
  end

  subgraph GitHub["GitHub: yukon repo"]
    ACT[[update.yml<br/>twice a day]]
    DATA[(data/)]
    TOWN[Town website<br/>+ claude.ai artifact]
    ALM[(almanac.json)]
  end

  lift --> WS
  lift --> OT --> STRAVA
  read --> BS
  read --> DI --> BOOKS --> BK
  watch --> LB
  listen --> MX
  eat --> CRONO

  L <--> WAPP <--> WS
  L <--> BAPP <--> BS
  CP <--> RELAY
  RELAY <--> WS
  RELAY <--> BS
  MX --> RELAY
  OT --> RELAY

  ACT --> WS & BS & BK & STRAVA & LB & CRONO & WX & RELAY
  ACT --> DATA --> TOWN
  DATA --> ALM --> L
  DATA --> DI
  PAPER --> L
```

---

## 2. The pieces at a glance

| Piece | Lives in | Runs on | Job |
|---|---|---|---|
| **Town** (`index.html`, `town.js`, `parser.js`) | yukon | browser (GitHub Pages / claude.ai) | Draws the island from my data |
| **Updater** (`scripts/update.mjs`) | yukon | GitHub Actions, ~6:15 am & pm | Copies every source into `data/` |
| **Almanac digest** (`scripts/almanac.mjs`) | yukon | GitHub Actions, after the updater | Writes `data/almanac.json` for the phone |
| **`site.js`** | yukon | browser | Fakes the claude.ai connectors from `data/` |
| **Launcher** (`launcher/src/...`, ~130 Java files) | growup-blocker | phone | The home screen and nearly every app |
| **Computer page** (`launcher/assets/texts/index.html`) | growup-blocker | phone serves it, laptop shows it | Texts, notes, lists, LOG, DIARY... on a big screen |
| **relay.gs** | growup-blocker → my Google account | Apps Script | Computer page from anywhere; sheet reads and writes; mixtape and runs mailbox |
| **Workout** (`google/Workout.gs`) | → Google | Apps Script | Today's workout page + TODAY blurb |
| **Bible** (`google/Bible.gs`) | → Google | Apps Script | Today's M'Cheyne page + blurb |
| **books.gs** | → Google | Apps Script | Adds finished books to the Book Tracker |
| **Morning Paper** (`paper/`) | → Google (and a GitHub workflow) | Apps Script / Python | One daily email; headlines on TODAY |
| **Grow Up blocker** (`src/com/growup/`) | growup-blocker | phone | Kicks me out of Reels / Facebook |
| **Windows blocker** (`windows/`) | growup-blocker | PC | Hard Reddit (+ adult) block, 24 h unlock delay |

---

## 3. The Google Sheets: the backbone

Three sheets hold the things I fill in by hand. Everything else reads them.

| Sheet | ID ends | What's in it | Who writes | Who reads |
|---|---|---|---|---|
| **Fit(ter) by 30**, tab *Phase 3: Getting Serious* | `…gAHbHho` | One row per day | me (by hand), the **LOG** tab via the relay, Claude when it plans weeks | workout web app, relay, updater → town & almanac |
| **Bible** (M'Cheyne) | `…0hl5XuA` | Four readings a day, ticked | me, the **LOG** tab via the relay | Bible add-on, relay, updater (`bible_ticks.js`) |
| **Book Tracker** | `…MGSq_guTE` | Date Completed, Title, Author, Pages, Rating, Cover URL, Review | `books.gs` (when I finish a book on the phone or computer) | updater (`books.xlsx`, mouse lines, covers) |

**The workout sheet's columns:** Date · Day · bike · Morning · Lunch · Evening · Notes · Drinks · Weight · Eating Habits · Resting HR · Neck · Waist · Chest · LBicep · RBicep · LLeg · RLeg · Shoulders

- **Morning / Lunch / Evening** hold the session name ("UPPER: CHEST BACK…"). **Notes** holds the lifts, one per line, written `1A. Lift: sets.reps.weight`.
- **Cell fill colour means something:** green `#34a853` = done, yellow `#fbbc04` = rest, red `#ea4335` = missed. The town and the almanac both read those colours.
- `parser.js` turns these rows into **town-building events**. It finds the muscle group from the words (chest/bench → chest, squat → legs, posterior chain → post…) and the cardio type (run, commute, xc ski, swim…).

> [!important] Precedence
> There's **no second copy** of the workout. The phone's WORKOUT page reads the sheet (through the workout web app, refreshed every ≤ 20 min), and the LOG tab writes the sheet (through the relay). Whatever is in the sheet is the truth.

The sheets must stay shared as **"Anyone with the link can view"**. The updater downloads them as `.xlsx` without logging in.

---

## 4. Yukon: the town

### 4.1 Two ways to open it
- **GitHub Pages website**: `index.html` loads `site.js`, which sets `SITE_MODE` and answers the town's "Google Drive" and "Strava" calls from the files in `data/`. It also hides the buttons for changing sources.
- **claude.ai artifact** ("Yukon town"): the same page, but `window.claude` exists, so it can call the real connectors. After a yukon change, I push and then update the artifact with the new files.

### 4.2 The twice-daily update (`.github/workflows/update.yml`)

Cron is `17 1,13 * * *` UTC, about **6:15 am and 6:15 pm** in Whitehorse. **Run workflow** on the Actions tab does it now.

`scripts/update.mjs` runs each step **independently**. If one fails, the others still save, and the old file stays. What happened goes in `data/status.json`.

| Step | Source | Writes | Notes |
|---|---|---|---|
| Google Sheets | the 3 sheets as xlsx | `workouts.xlsx`, `bible.xlsx`, `books.xlsx` | needs link sharing |
| Strava | Strava API since 2026-06-22 | `strava.json` (+ elevation profiles) | refresh token kept **encrypted** in `state/strava-token` |
| Phone runs | relay (`MIXTAPE_URL` + `&runs=1`) | merged into `strava.json`, copy in `phone-runs.json` | a run that also reached Strava (start within 10 min) counts once |
| Mixtape | relay's read-only mixtape link | `music.js` | the week's top 10 + covers → **Slow Pour** record corner |
| Letterboxd | public RSS for `oilgasms` | `films.js` | adds new films, keeps old ones |
| Book lines | Book Tracker CSV + **Claude API** | `booklines.js` | 5 things the mice say about each finished book; hand-written ones are kept |
| Covers | book covers + film posters | `data/covers/*`, `covers.js` | saved locally so the 3D town can texture them |
| Weather | Open-Meteo now | `weather.js` | |
| Commute weather | Open-Meteo archive + forecast | `commute_wx.js` | temp at ~7:30 am and 5 pm every day |
| Bible ticks | Bible sheet (gviz CSV) | `bible_ticks.js` | |
| Aurora | NOAA Kp forecast | `aurora.js` | northern lights over the town on real aurora nights |
| Cronometer | signs in like the web app | `nutrition.json` | no public API; GWT codes read fresh each run |

Then `scripts/almanac.mjs` reads all of that with the same `parser.js` and writes **`data/almanac.json`**. That's a small digest of lifts (any done 5+ times), runs, rides, the commute and its temperature, sports, weight, Bible, books, films and active days. **No food data.**

### 4.3 The town itself
- `town.js` (~24k lines, Three.js) is the floating island. Every workout **falls from the sky** and lands in the district for its type: gym buildings by muscle group, run paths, the ski hill, courts and rinks for sports, the church for Bible reading, the library and Slow Pour for books, films and music.
- There are **palettes** for day and dusk, and seasons override a few colours. Snow, aurora and weather come from the data files.
- Features built over time: **Time Machine** (timelapse play button), **Almanac overlay** with a comparisons tab, **elevation sparklines** on hover, the **Hall of Records** trophy shelf, **zone-based ambient sound**, the **Slow Pour record shelf**, a cozier **church**, and **mice** who talk about the books I've finished.

---

## 5. Grow Up: the phone

### 5.1 The rules (from `launcher/DESIGN.md`)
A home screen **printed like a thermal receipt**, built for an **e-ink screen and a d-pad**:
1. One page, one job.
2. Ink on paper: black, one grey, colour only where it means something.
3. Still unless I act. The e-ink animations (`Anim.java`) are a few clean steps, not slides.
4. Same key, same meaning: OK goes in, **hold** refreshes a live line or deletes something I made, and every page shows what's above and below it.
5. Printed, not glowing: no app icons. The **8-bit raccoon** (`Raccoon.java`) is the one picture. It wears a toque below zero and a nightcap after bedtime.
6. Anything I do daily is one press away.
7. HOME, NOW PLAYING and LISTEN each fit exactly one screen.

It's built with **plain `javac --release 8`** (`build.sh`, no Gradle) and signed with `growup.keystore`. Keep that key, or updates won't install over the old app. CI **"Build APK"** runs on every push to `main`.

### 5.2 Layout
- `LauncherActivity` (~6k lines) has the pages **NEAR · WEATHER · HOME · LISTEN · APPS**.
- `World.java` / `Rooms.java` / `Room.java` is the **overworld**: the launcher as a map of **25 rooms**, HOME in the middle, each room one screen. The d-pad walks between them.
- **HOME:** the time (flip clock), my message apps with a `*` when unread, birthdays, daylight, the aurora knock, "1 year ago today" (`OnThisDay`), the check-in nudge.
- **TODAY:** the daily practice: **workout, bible, french, chess**. Each has a one-line blurb (`Brief.java`) and a streak (`Streaks.java`).
- **LISTEN / NOW PLAYING:** Spotify or AntennaPod controls (`Media.java`), the cover printed in thermal dots (`NowPlaying.print`, Floyd–Steinberg), lyrics from lrclib (`Lyrics.java`).
- **APPS → TOOLS:** small receipt pages built on `ToolActivity` (Bible, Passes, Memo, Chess, Tuner, Notes, Groceries, Watchlist, Words, Records, NatureBoy, Sounds, Church year…).

### 5.3 How each part of my life gets onto the phone

| Thing | Class(es) | Source | Where it goes next |
|---|---|---|---|
| **Workout** | `ReaderActivity`, `Brief` | workout web app (`url_workout`), prefetched daily | sheet is the truth; LOG writes it |
| **Bible** | `BibleActivity`, `BibleAudio`, `reading.gs` | WEB Bible bundled offline (`assets/bible/*.gz`), M'Cheyne plan, Henson's audio from eBible.org | ticks → Bible sheet (LOG/check-in) |
| **Books** | `Books`, `ReadingActivity`, `BookTracker` | look-ups + my own entries, kept in prefs | finished → `books.gs` → Book Tracker → town |
| **Films** | `Letterboxd`, `LbFeed`, `Films` | my watchlist + friends' public RSS | I log on Letterboxd → town's `films.js` → Diary |
| **Music** | `Mixtape`, `Albums`, `Records`, `RecordFinder` | every song played (from the media notification), records I log by hand | weekly top 10 → relay → town's Slow Pour; Diary |
| **Podcasts** | `PodWatch`, `PodRecent`, `Podcasts`, `PodcastActivity` | AntennaPod's session and media browser | heard episodes → Diary |
| **Runs** | `StravaUp`, `StravaActivity` | OpenTracks GPX exports in a folder | uploaded to Strava; also sent to relay → town |
| **French** | `FrenchActivity`, `FrenchShows`, `FrenchAudio` | `assets/french/lessons.txt`, podcasts via Apple's directory | spaced repeats, hours counted on the phone |
| **Habits** | `Checkin`, `CheckinActivity`, `Habits` | asks about yesterday (up to a week back) | habit log; writes the sheets |
| **News** | `Brief` | Morning Paper web app | top 3 headlines on TODAY |
| **Sports** | `Hockey`, `F1` | NHL public API, Jolpica | live lines (hold to refresh) |
| **Mount Sima** | `SimaActivity` | the hill's own site and camera | |
| **Weather / sky** | `Weather`, `SkyWatch`, `Moon`, `Daylight`, `SunArc` | Open-Meteo, NOAA Kp; moon and sun worked out offline | |

### 5.4 Being the phone itself
The launcher replaces most stock apps: texts (`Sms*`), calls as a **1990s desk phone** (`DeskPhone*`, `InCallActivity`, `CallService`, `Voicemail`'s MESSAGE WAITING lamp), contacts, calendar, clock with real alarms (`Clock`, `RingActivity`), the charging clock / screen saver (`ClockDream`, `Nightstand`), a live wallpaper, photos printed in dots, the PDF reader, maps and a directory from OpenStreetMap (`Directory`, `MiniMap`, `Route`), and the `?` box (`Ask`, `Lookup`) for maths, currency, Wikipedia and films.

**Quiet modes:** `Focus` (Do Not Disturb for N minutes), `Sabbath` (Saturday sunset to Sunday sunset only lets messages and calls through), `ScreenTime`.

---

## 6. The computer page

The phone **serves a web page** (`TextsServer`, port **8765**) so the laptop can use it like a desk.

```mermaid
sequenceDiagram
  participant PC as Laptop browser
  participant R as relay.gs (my Google)
  participant P as Phone (TextsServer / Relay.java)
  participant S as Sheets

  Note over PC,P: Same Wi-Fi: PC → http://phone:8765 directly (6-digit code, cookie)
  PC->>R: Anywhere else: request (google.script.run)
  P->>R: checks in every few seconds while the page is on
  R-->>P: here's what the computer asked
  P->>P: Desk.route / TextsServer.route answer it
  P->>R: answer
  R-->>PC: answer (nothing kept > 2 min)
  P->>R: LOG: "sheet op" (day / week / save / books)
  R->>S: reads/writes as me
```

- **On the home Wi-Fi** the laptop talks straight to the phone. Nothing goes through an outside server.
- **Anywhere else** it goes through **relay.gs**. The computer leaves a request in the script's cache, the phone picks it up, answers with the same code, and the answer goes back. Pictures (`<img src="/api/…">`) work through the relay too.
- `Desk.route` handles every `/api/*` JSON call. `TextsServer.route` handles the binary ones (pictures, photos, the diary images, runs as GPX, backups).

**Tabs:** TEXTS · NOTES · SEND (drop files and words to the phone) · LISTS · READ & WATCH · FRANÇAIS · **SHEETS** (the log) · **DIARY** · CALENDAR · FROM PHONE

- **SHEETS** (the log; called LOG in the code) has a day navigator and four panes:
  - **WORKOUT:** a real spreadsheet grid of the week (arrows, Tab, Enter, Delete, Alt+0–3 for colours), plus a LIFT HELPER.
  - **BIBLE:** the four readings, which save themselves.
  - **BOOKS:** "on page __ of N", with covers.
  - **ESSAY · NOTE:** add an essay link (the phone pulls og:image, title and author) or a note, on any date.
- **DIARY** is a big colour month calendar printed like a till receipt:
  - **Films** come from yukon's `films.js` and `covers.js`.
  - **Finished books** come from the reading list.
  - **Books I'm reading** run as **coloured bars** from the day I started to the day I finished, so I don't have to log every day.
  - **Music:** whole albums (5+ songs off one album) or else the song on repeat.
  - Also podcasts, essays and notes.
  - Hovering a day **bursts** its best things. Clicking a day prints **THE DAY'S TAKE** receipt.

> [!warning] The relay link is a key
> The link that ends in `&relay=1` (or has `t=`) **controls my phone**. Keep it private. Running `setupRelay` again makes a new one and kills the old. The same goes for `setupMixtape`. **Don't re-run either** unless I mean to replace the link.

---

## 7. The Apps Script (one project)

Since Jan 2027 it's **one** Apps Script project: the M'Cheyne one attached to the BIBLE TRACKER sheet, with the files from growup-blocker's `google/` folder (`Main.gs` routes each request by its token). It's deployed once as a **web app** ("Execute as: Me", "Anyone"); every link is that one URL plus its own secret token. `showLinks` logs and emails them all. The links live **only on the phone** (APPS → setup), never in the repos. People who get the M'Cheyne email are rows on the sheet's **Readers** tab.

| File | Setup function | Link pasted into | Ops |
|---|---|---|---|
| `Relay.gs` | `setupRelay` (link), `setupLog` (sheet access), `setupMixtape` (read-only link) | phone: texts on computer → relay link; the mixtape link → yukon secret `MIXTAPE_URL` | relay calls; `v=sheet` ops **books, book, day, week, save**; mixtape in; runs in |
| `Workout.gs` | `setupWorkoutListen` | phone setup → Workout | today's page; `&v=brief` |
| `Bible.gs` (M'Cheyne emails + pages) | `setupListen`, `setupDailyTrigger` | phone setup → Bible reading (`&v=read`) | `&v=read`, `&v=brief` |
| `Books.gs` | `setupBooks` | phone setup → Book tracker | add a row; list rows |
| `Paper.gs` | `setup` | phone setup → News brief | sends the daily email; the web app shows it |

> [!note] After changing any script
> Paste the new code → **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The link stays the same.

---

## 8. Walk-throughs: one thing, end to end

### A workout
1. Claude or I write the plan in the sheet (session in **Morning**, lifts in **Notes**).
2. The phone's TODAY → **WORKOUT** opens the workout web app, which reads today's row.
3. I train, then fill in weights in **LOG → WORKOUT** on the laptop, or in the sheet. The relay writes the cells and the green fill.
4. At ~6:15 the updater downloads `workouts.xlsx`, `parser.js` turns the row into an event, and a building **falls into the town**.
5. `almanac.mjs` adds it to `almanac.json`, and the phone's **ALMANAC** charts it.

### A song
1. Spotify plays → `NotifService` sees the media session → `Mixtape.seen()` logs title, artist, album and a small cover.
2. `Albums` decides if I heard a **whole album** (70% of the songs at 70% each).
3. Once a day the phone sends the week's **top 10** to the relay.
4. The updater reads it with `MIXTAPE_URL` → `music.js` → the **Slow Pour** record corner.
5. The computer page's **DIARY** shows the day's album or song with covers (iTunes art, cached on the phone).

### A film
Log it on **Letterboxd** → updater reads the RSS → `films.js` + poster in `data/covers/` → the town, then the phone's **Diary** reads `films.js` from GitHub (6-hour cache) → it's on that day's receipt, and `OnThisDay` mentions it a year later.

### A book
1. Add it on the phone (look-up ☆ or typed) or on the computer.
2. Start it and the bar starts in the Diary. Optionally note pages ("on page __").
3. Mark it finished with stars and a review → `books.gs` adds the row to the **Book Tracker**.
4. The updater fetches the cover, and **Claude writes 5 mouse lines** about it → the mice in town talk about it.

### A run
1. Record in **OpenTracks** → a GPX lands in the export folder.
2. Back on the home screen, `StravaUp` uploads it to **Strava**, and the summary plus an elevation profile go to the relay.
3. The updater pulls Strava *and* the relay's phone runs, then merges them, counting a run once.
4. A path appears in town, with an elevation sparkline on hover.

### A podcast
AntennaPod plays → `PodWatch` follows it even with the screen off → an episode heard → `Diary.heardPodcast` logs it for the day with the show's art → DIARY.

### An essay
LOG → **ESSAY · NOTE** → paste the link → the phone fetches the page (og:image, og:title, author) → saved for that date → DIARY (♥ favourites get their own receipt). `Essays.java` nudges me on weekends about ones I saved for later.

---

## 9. The blockers

- **Grow Up (Android, the original app)** is `src/com/growup/BlockerService`, an accessibility service. It watches only Facebook's apps, and when Messenger shows Reels it throws me out with a retro **GROW UP LOSER** box (`RetroPopupView`). It has **inspector mode** to tune its trigger words, and no internet permission.
- **Grow Up for Windows** (`windows/`, a release zip) blocks Reddit through the hosts file and browser policies, turns off the browsers' own DNS, and sets Cloudflare for Families + SafeSearch. A SYSTEM task restores anything removed within 5 minutes. **Request unlock** waits 24 h before removing it all. Tested by the *Test Windows blocker* workflow.

---

## 10. Automation: what runs by itself

| Where | Workflow / trigger | When | Does |
|---|---|---|---|
| yukon | `update.yml` | 6:15 am / pm Whitehorse + manual | update.mjs → almanac.mjs → commit `data/` → Pages |
| growup-blocker | `build.yml` (Build APK) | every push to main | builds and signs `GrowUp.apk`, zips Windows |
| growup-blocker | `paper.yml` (Morning Paper) | on changes to `paper/` + manual (its daily cron is switched off: the Apps Script sends it now) | builds the Python paper without sending; tests the Apps Script with a harness |
| growup-blocker | `nature.yml` | when the NatureBoy source list changes + manual | fetches NatureBoy photos and bird calls from Wikimedia (B&W) |
| growup-blocker | `test-windows.yml` | on changes to `windows/` + manual | tests the Windows blocker |
| Google | Morning Paper trigger | every morning (hour set in its CONFIG) | emails the paper |
| Phone | background | while in use / hourly | relay check-ins, SkyWatch aurora knock, StravaUp, prefetches |

---

## 11. Secrets and links (where, never what)

| Secret | Lives in |
|---|---|
| `STRAVA_CLIENT_ID` / `_SECRET` / `_CODE` | yukon repo secrets (token then encrypted in `state/`) |
| `MIXTAPE_URL` | yukon repo secret (read-only, safe-ish) |
| `CRONOMETER_USERNAME` / `_PASSWORD` | yukon repo secrets only |
| `ANTHROPIC_API_KEY` | yukon repo secret (mouse lines) |
| Relay, workout, Bible, books, paper links | **phone only** (setup); never in a repo |
| Spotify Client ID, Strava app (phone side) | typed into the phone |
| `NLT_API_KEY`, `TOKEN`s, `*_TOKEN` | Apps Script **Script Properties** |
| `growup.keystore` | the repo (it signs the APK; keep it) |

---

## 12. When something looks wrong

- **Town didn't update?** Check `data/status.json`, which shows each step's result, then the Actions tab. One failed source never blocks the others.
- **"Is it shared as Anyone with the link?"** A sheet's sharing changed.
- **Strava stopped?** The refresh token in `state/` may need a new `STRAVA_CODE`.
- **Cronometer stale?** Its web app changed. The GWT codes are re-read each run, so check the log.
- **Computer page won't load away from home?** Is the page switched on (TEXTS ON COMPUTER)? Is the phone online? Was relay.gs redeployed as a **new version**?
- **LOG can't read the sheet?** Run `setupLog` once in the relay project, then redeploy.
- **Music empty in the Diary?** Check that Notification access is still on (`NotifService`). Mixtape needs it.
- **APK won't install over the old one?** It was signed with a different key. Use `growup.keystore`.

---

## 13. Glossary

- **M'Cheyne:** the four-readings-a-day Bible plan.
- **Slow Pour:** the town's café / record corner.
- **Receipt style:** the shared look of the launcher, computer page, workout page and diary: mono type, dashed rules, dotted leaders, ink on paper.
- **Relay:** my Apps Script that carries messages between the laptop and the phone, and holds the mixtape and runs for the town.
- **Almanac:** the town's charts, printed on the phone.
- **Burst:** the DIARY hover that pops a day's best things out of its square.
