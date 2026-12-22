#!/usr/bin/env bash
# One command: generate Android + Web platforms, patch them, install deps, check, test and build.
# Usage:  ./setup.sh            (API defaults to production)
#         API_BASE=http://127.0.0.1:8000/api/v1 ./setup.sh
set -euo pipefail
cd "$(dirname "$0")"
API_BASE="${API_BASE:-https://api-salahslot.avinertech.cloud/api/v1}"

step() { printf '\n\033[1;36m▶ %s\033[0m\n' "$1"; }

step "Flutter version"
flutter --version

step "Generate android/ and web/ (existing lib/ and test/ are kept)"
flutter create . --project-name salahslot --org com.avinertech --platforms android,web

step "Patch Android: internet + location permission, app name, minSdk 23, https links"
MANIFEST=android/app/src/main/AndroidManifest.xml
grep -q 'android.permission.INTERNET' "$MANIFEST" || \
  sed -i 's#<application#<uses-permission android:name="android.permission.INTERNET"/>\n    <application#' "$MANIFEST"
sed -i 's#android:label="[^"]*"#android:label="SalahSlot"#' "$MANIFEST"
grep -q 'ACCESS_COARSE_LOCATION' "$MANIFEST" || \
  sed -i 's#<application#<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>\n    <application#' "$MANIFEST"
# Deep link salahslot://auth (return from Google/GitHub/Microsoft sign-in); let app_links handle it, not Flutter's router
grep -q 'android:scheme="salahslot"' "$MANIFEST" || \
  sed -i 's#</activity>#    <intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="salahslot" android:host="auth"/></intent-filter>\n            <meta-data android:name="flutter_deeplinking_enabled" android:value="false"/>\n        </activity>#' "$MANIFEST"
# url_launcher on Android 11+: declare that we open https links
grep -q 'android.intent.action.VIEW' "$MANIFEST" || \
  sed -i 's#</manifest>#    <queries><intent><action android:name="android.intent.action.VIEW"/><data android:scheme="https"/></intent></queries>\n</manifest>#' "$MANIFEST"
for G in android/app/build.gradle.kts android/app/build.gradle; do
  [[ -f "$G" ]] || continue
  sed -i -E 's/minSdk = flutter\.minSdkVersion/minSdk = 23/; s/minSdkVersion flutter\.minSdkVersion/minSdkVersion 23/' "$G"
done

step "Patch Web: title and app name"
sed -i 's#<title>.*</title>#<title>SalahSlot</title>#' web/index.html
sed -i 's#content="A new Flutter project."#content="Meeting planner that respects prayer times across time zones."#' web/index.html
sed -i -E 's/"(name|short_name)": "[^"]*"/"\1": "SalahSlot"/; s/"description": "[^"]*"/"description": "Meeting planner that respects prayer times"/; s/"theme_color": "[^"]*"/"theme_color": "#0F3D3E"/; s/"background_color": "[^"]*"/"background_color": "#F6F3EC"/' web/manifest.json

step "Dependencies"
flutter pub get

step "Analyze (errors fail the build; warnings are shown)"
flutter analyze --no-fatal-infos --no-fatal-warnings

step "Tests"
flutter test

step "Build web  →  build/web"
flutter build web --release --dart-define=API_BASE="$API_BASE"

step "Build Android APK  →  build/app/outputs/flutter-apk/app-release.apk"
flutter build apk --release --dart-define=API_BASE="$API_BASE"

printf '\n\033[1;32m✓ All done.\033[0m\n'
echo "  Run on Chrome:   flutter run -d chrome --web-port 5000 --dart-define=API_BASE=http://127.0.0.1:8000/api/v1"
echo "  Run on Android:  flutter run --dart-define=API_BASE=http://10.0.2.2:8000/api/v1"
