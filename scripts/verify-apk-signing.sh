#!/usr/bin/env bash
# Fails unless app-debug.apk is signed with the keystore at ANDROID_KEYSTORE_PATH.
set -euo pipefail

if [ -z "${ANDROID_KEYSTORE_PATH:-}" ]; then
  echo "::error::The ANDROID_DEBUG_KEYSTORE secret is not set, so this APK would not install over the previous one."
  exit 1
fi

apk=app/android/app/build/outputs/apk/debug/app-debug.apk
apksigner="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner"
expected=$(keytool -exportcert -alias androiddebugkey -keystore "$ANDROID_KEYSTORE_PATH" -storepass android | sha256sum | cut -d' ' -f1)
actual=$("$apksigner" verify --print-certs "$apk" | sed -n 's/.*certificate SHA-256 digest: //p' | sort -u)

echo "APK signing certificate SHA-256: $actual"
if [ "$expected" != "$actual" ]; then
  echo "::error::The APK is signed with $actual instead of the shared key $expected."
  exit 1
fi
