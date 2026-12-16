#!/usr/bin/env bash
# Makes the native Android folder when the repo does not hold one, then applies our manifest patch.
# The one place this is done: Codemagic and the GitHub Android check both call it.
# Usage: tools/build/android_scaffold.sh <project-name>   (the project name decides the app id: za.co.websitehub.<project-name>)
set -euo pipefail
name="${1:?usage: android_scaffold.sh <project-name>}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root/app"
if [ -d android ]; then echo "android/ already present, skipping"; exit 0; fi
keep="$(mktemp -d)"
cp pubspec.yaml lib/main.dart "$keep/"
flutter create --platforms=android --org za.co.websitehub --project-name "$name" .
cp "$keep/pubspec.yaml" pubspec.yaml
cp "$keep/main.dart" lib/main.dart
python3 "$root/patch_android_manifest.py"
