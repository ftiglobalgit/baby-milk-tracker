# Baby Milk Tracker

A simple, offline Android app for parents to track how much milk a baby drinks each day, plus a diaper counter.

## Features

- **Log feedings**: time + amount in ml (quick buttons for 30, 60, 90, 120, 150, 180 ml). Tap an entry to edit or delete it.
- **Daily total**: each day runs from 00:00 to 24:00 (phone's local time). Browse previous days with the arrows.
- **Breastfeeding**: log "ti mẹ" feedings with left / right side (old imported entries may have no side).
- **Sleep log**: "Fell asleep" / "Woke up" buttons or start and end times; daily sleep hours (split at midnight) and a sleep chart.
- **Language**: English or Tiếng Việt (Settings). Settings > About shows the app version.
- **Diaper counter**: log Pee, Poop, or Both (Both counts once for each). Daily pee and poop counts are shown separately.
- **Google Sheet sync** (optional): share the log between phones through your own Google Sheet, one tab per month (`12_2026`), with daily totals, a Keep-style note per day and a chart. Setup: [docs/google-sheet-setup.md](docs/google-sheet-setup.md).
- **iPhone / web version**: opening the Sheet's web app URL in Safari gives the same tracker (Add to Home Screen). Source: `apps-script/page.html`, embedded into `Code.gs` with `python3 tools/embed_page.py`.
- **Import from Google Keep**: send a Keep note to the app (or paste it) to import old entries like `2h40 20ml + bỉm tè`.
- **Progress charts**: bar chart of ml per day for the last 7, 14, 30 or 90 days, with the average line, and a pee/poop chart per day.
- **Offline-first**: all data is stored on the phone (Room / SQLite) and works without internet; sync catches up when online.

## Tech

Kotlin, Jetpack Compose (Material 3), Room. minSdk 26 (Android 8.0), targetSdk 35.

## Install the prebuilt APK

Download `app-release.apk` from the Releases page (or the file shared with you), open it on the phone and allow "Install unknown apps" when asked.

## Build it yourself

Requirements: JDK 17+ and the Android SDK (easiest: install Android Studio).

**Android Studio**: File > Open > select this folder, wait for Gradle sync, then Run (or Build > Build APK(s)).

**Command line**:

```bash
# point Gradle at your SDK (Android Studio does this automatically)
echo "sdk.dir=$HOME/Android/Sdk" > local.properties

./gradlew testDebugUnitTest   # unit tests
./gradlew assembleRelease     # APK at app/build/outputs/apk/release/app-release.apk
./gradlew installDebug        # install on a connected phone with USB debugging on
```

Builds are signed with the key in `keystore/` so a new APK installs over the old one without losing data. To publish on Google Play, add your own signing config in `app/build.gradle.kts`.

## Project layout

```
app/src/main/java/com/babytracker/milk/
  data/       Room entities, DAOs, database, daily aggregation (00:00 to 24:00),
              Keep note parser, Google Sheet sync
apps-script/Code.gs   script to paste into the Google Sheet (see docs/google-sheet-setup.md)
  ui/         Compose screens: Day view, Progress charts, dialogs, ViewModel
```

## Publishing an update

The app's **Settings > About > Check for updates** reads [`dist/version.json`](dist/version.json) on `main`.
To publish: bump `versionCode` and `versionName` in `app/build.gradle.kts`, run `./gradlew assembleRelease`,
copy `app/build/outputs/apk/release/app-release.apk` to `dist/BabyMilkTracker.apk`, update `dist/version.json`, and push.
