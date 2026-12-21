# SalahSlot (Flutter)

Android and iOS version of SalahSlot. Works fully offline: prayer times come from `adhan` and time zones from the bundled `timezone` database. Same logic as the web app (`../src/engine.js` ↔ `lib/engine/engine.dart`).

## First run (Android + Web)

```bash
cd /var/www/html/salahslot/mobile
./setup.sh
```

It generates the `android/` and `web/` folders, patches them (internet permission, name, minSdk 23), installs packages, analyzes, tests, and builds both the web build and the APK. It needs Flutter 3.38 or newer, the Android SDK and Java 17 (`flutter doctor` shows what's missing).

Local API instead of production: `API_BASE=http://127.0.0.1:8000/api/v1 ./setup.sh`

## Structure

```
lib/data/cities.dart      53 cities (generated from the web app)
lib/engine/engine.dart    scheduling logic, pure Dart, unit tested
lib/state/app_state.dart  ChangeNotifier + shared_preferences
lib/ui/                   home screen, member editor, slot sheet
test/engine_test.dart
```

## Release

```bash
# Android (Play Store needs an App Bundle)
keytool -genkey -v -keystore ~/salahslot.jks -keyalg RSA -keysize 2048 -validity 10000 -alias salahslot
# set up android/key.properties + signingConfigs (see flutter.dev/deployment/android)
flutter build appbundle --release

# iOS (needs a Mac + Apple Developer account)
flutter build ipa --release
```

App icon: add `flutter_launcher_icons` and point it at a 1024px version of `../public/favicon.svg`.

## Next ideas
- .ics export with `share_plus` + `path_provider`
- Share a team by deep link that opens the web app's `#hash` format
- Home-screen widget: "next good meeting slot"
