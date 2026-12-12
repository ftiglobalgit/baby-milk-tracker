# Baby Milk Tracker

A simple, offline Android app for parents to track how much milk a baby drinks each day, plus a diaper counter.

## Features

- **Log feedings**: time + amount in ml (quick buttons for 30, 60, 90, 120, 150, 180 ml). Tap an entry to edit or delete it.
- **Daily total**: each day runs from 00:00 to 24:00 (phone's local time). Browse previous days with the arrows.
- **Diaper counter**: log Pee, Poop, or Both (Both counts once for each). Daily pee and poop counts are shown separately.
- **Progress charts**: bar chart of ml per day for the last 7, 14, 30 or 90 days, with the average line, and a pee/poop chart per day.
- **Offline-first**: all data is stored on the phone (Room / SQLite). No account, no internet.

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

The release build is signed with the local debug key so it installs directly. To publish on Google Play, add your own signing config in `app/build.gradle.kts`.

## Project layout

```
app/src/main/java/com/babytracker/milk/
  data/       Room entities, DAOs, database, daily aggregation (00:00 to 24:00)
  ui/         Compose screens: Day view, Progress charts, dialogs, ViewModel
```
