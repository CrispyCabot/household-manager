#!/usr/bin/env bash
# Fails unless app-release.aab is signed with the upload key at ANDROID_UPLOAD_KEYSTORE_PATH.
set -euo pipefail

aab=app/android/app/build/outputs/bundle/release/app-release.aab
expected=$(keytool -exportcert -alias upload -keystore "$ANDROID_UPLOAD_KEYSTORE_PATH" -storepass "$ANDROID_UPLOAD_KEYSTORE_PASSWORD" | sha256sum | cut -d' ' -f1)
if ! actual=$(keytool -printcert -jarfile "$aab" -rfc | openssl x509 -outform der | sha256sum | cut -d' ' -f1); then
  echo "::error::The bundle is not signed."
  exit 1
fi

echo "Bundle signing certificate SHA-256: $actual"
if [ "$expected" != "$actual" ]; then
  echo "::error::The bundle is signed with $actual instead of the upload key $expected."
  exit 1
fi
