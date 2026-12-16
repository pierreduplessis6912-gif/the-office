#!/usr/bin/env bash
# Builds a release APK. The one place the build command lives.
# Usage: tools/build/build_apk.sh [entry-file]   (no entry file = lib/main.dart, the earlier app)
# --android-skip-build-dependency-validation: Flutter's stable channel moves its minimum Kotlin faster than our manifest patch; the flag is Flutter's own bypass for that.
set -euo pipefail
cd "$(dirname "$0")/../../app"
# Android lint crashes in a plugin on the current Flutter; see skip_lint_vital.gradle
mkdir -p "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d"
cp ../tools/build/skip_lint_vital.gradle "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d/"
flutter --version
flutter pub get
if [ -n "${1:-}" ]; then
  flutter build apk --release --android-skip-build-dependency-validation -t "$1"
else
  flutter build apk --release --android-skip-build-dependency-validation
fi
