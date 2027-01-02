#!/usr/bin/env bash
# Builds a release APK. The one place the build command lives.
# Usage: tools/build/build_apk.sh [entry-file]   (no entry file = lib/main.dart, the earlier app)
# OFFICE_API_BASE in the environment = the address this app talks to (https://...); left out, the address in app/lib/core/config.dart.
# --android-skip-build-dependency-validation: Flutter's stable channel moves its minimum Kotlin faster than our manifest patch; the flag is Flutter's own bypass for that.
set -euo pipefail
cd "$(dirname "$0")/../../app"
# Android lint crashes in a plugin on the current Flutter; see skip_lint_vital.gradle
mkdir -p "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d"
cp ../tools/build/skip_lint_vital.gradle "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d/"
flutter --version
flutter pub get
args=(--release --android-skip-build-dependency-validation)
if [ -n "${1:-}" ]; then args+=(-t "$1"); fi
if [ -n "${OFFICE_API_BASE:-}" ]; then args+=("--dart-define=OFFICE_API_BASE=$OFFICE_API_BASE"); fi
flutter build apk "${args[@]}"
