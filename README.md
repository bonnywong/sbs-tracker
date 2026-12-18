# SBS Tracker

An installable, offline training log for the **SBS Hypertrophy Template** (21 weeks, 4 days) and the
**SBS Novice Hypertrophy** program, with gym and home (Innodigym P1 Plus) exercise variants.
Manual logging only. All data stays on the device.

Rebuilt from the single-file tracker kept in `reference/index.html`, which is also the reference
the tests compare against.

## Requirements

- Node 20 or newer
- A GitHub account for hosting (free GitHub Pages)

## Develop

```
npm install
npm run dev        # local dev server
npm test           # 87 tests
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build (service worker included)
```

Other scripts:

- `npm run images` downloads the exercise demo photos and cues from
  [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain) into `public/img`.
  They are already downloaded; run it again only after adding exercises.
- `npm run icons` redraws the app icons.

## Deploy to GitHub Pages

One-time setup:

1. Create an empty repository on GitHub (any name).
2. In this folder:
   ```
   git add -A
   git commit -m "SBS Tracker"
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
3. Run `npm run deploy` once, then on GitHub open **Settings → Pages** and choose
   **Deploy from a branch → gh-pages → / (root)**.

After that, every release is one command:

```
npm run deploy
```

It runs the tests, builds, and pushes `dist/` to the `gh-pages` branch. The site is at
`https://<you>.github.io/<repo>/`. The build uses relative paths, so the repository name does not matter.

## Install on Android

1. Open the site in Chrome on the phone.
2. Menu (⋮) → **Install app** (or **Add to Home screen**).
3. Open it once while online; after that it works fully offline, demo photos included.
4. For rest alerts: **Setup → Gym & timer → Turn on rest notifications** and allow them.

Updates install themselves the next time the app is opened online.

## Moving your data from the old tracker

In the old tracker: **Setup → Copy backup**. In this app: **Setup → Your data**, paste into the box and
tap **Restore from text** (or use **Import backup file**). Both old backup shapes are accepted.
Sessions already logged keep the exact exercises they were logged with; the new Gym/Home defaults only
apply to sessions without data. **Undo last import/reset** brings back what was there before.

Export regularly with **Export backup (JSON)**. Clearing the browser's site data deletes the log.

## How it is organised

```
reference/index.html   the original app (source of truth for the ported rules)
src/data/program.ts    SBS and novice tables, lifts and their gym/home variants
src/data/lib.ts        accessory library, home defaults, focus-preset targets
src/core/logic.ts      pure functions: TM chain, novice cycle, double progression, volume, plates, CSV, migrate
src/core/presets.ts    focus presets: auto-fill and "Suggest"
src/store.ts           IndexedDB persistence
src/timer.ts           rest timer (beep, vibration, notification)
src/ui/                views and event handling
public/sw-timer.js     notification code loaded into the service worker
tests/parity.test.ts   random old backups run through the original code and the port; results must match
tests/features.test.ts the rules as plain examples, plus variants, calibration, cables and presets
```

### Rules that were ported unchanged

- TM: reps on the last set vs target → adjustment table; failed set −5%; "didn't do" holds;
  third skip in a row −5%; deload weeks (7/14/21) never change the TM.
- Run N+1 starts from run N's final TMs.
- Novice set/rep/weight cycle, e1RM (Epley), accessory double progression, sets per muscle
  (direct 1, indirect 0.5, flag under 10), plates and warm-ups, 7-day body-weight average, CSV format.

### What is new

- **Location per day** (Gym/Home). Default: day 1 and 3 gym, day 2 and 4 home. A Home day uses the home
  variant of each exercise. Toggle a single session on the day itself.
- **Swap** on every exercise: for this session only, or permanently.
- **Each variant has its own TM or load history.** A week spent on another variant holds the TM.
- **Calibration week**: the first time a variant without a TM is used, the week is run by feel
  (about 2 reps in reserve, last set to failure) and TM = 0.9 × e1RM of that last set, used from the
  next week. It does not start on a deload week.
- **Cables**: loads are the total of both cables, shown with the per-side figure. One fixed resistance
  mode per exercise, with a warning before changing it mid-run. A warning appears when a prescription
  needs more than 45 kg per side. Rounding follows the cable step (Setup → Cables).
- **Accessory focus presets** with weekly target ranges per muscle, auto-fill (2–4 per day, fitted to
  each day's location) and a **Suggest** button with three ranked alternatives.

## Known limits

- **Rest notifications with the screen off are best effort.** A web app cannot schedule a notification
  for a future time. The app keeps itself alive with a silent audio tone during the rest and asks the
  service worker to notify, which works for normal rest lengths on most phones, but Android battery
  saving can still pause it. Excluding Chrome (or the installed app) from battery optimisation helps.
- **No sync.** The log lives in one browser on one device. Use the JSON export to move it.
- Cable variants reuse the demo photos of the closest free-weight movement.
