#!/usr/bin/env bash
# Builds home-voice.apk (no Gradle), from Git Bash on Windows:
#   ANDROID_TOOLS=/c/path KEYSTORE_PASS=... ./build.sh
# ANDROID_TOOLS holds jdk-17.0.21.1+2/ and sdk/ (build-tools 35.0.0, platform android-35), and the signing key.
set -euo pipefail
cd "$(dirname "$0")"
T="${ANDROID_TOOLS:-$HOME/android-tools}"
export KEYSTORE_PASS
: "${KEYSTORE_PASS:?set it to the password of your signing key}"
export JAVA_HOME="$(cygpath -w "$T/jdk-17.0.21.1+2")"
J="$T/jdk-17.0.21.1+2/bin"
B="$T/sdk/build-tools/35.0.0"
SDKJAR="$(cygpath -w "$T/sdk/platforms/android-35/android.jar")"
# The signing key must stay the same, or the phone refuses updates.
KEY="$T/home-voice.keystore"
[ -f "$KEY" ] || "$J/keytool" -genkeypair -keystore "$(cygpath -w "$KEY")" -storepass "$KEYSTORE_PASS" -keypass "$KEYSTORE_PASS" \
  -alias k -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Home Voice"

rm -rf build && mkdir -p build/classes build/dex
"$B/aapt2.exe" compile --dir res -o build/res.zip
"$B/aapt2.exe" link -o build/unsigned.apk --manifest AndroidManifest.xml -I "$SDKJAR" build/res.zip \
  --min-sdk-version 26 --target-sdk-version 34 --version-code 4 --version-name 4.0
"$J/javac" -nowarn --release 11 -classpath "$SDKJAR" -d build/classes src/com/homevoice/app/*.java
"$J/java" -cp "$(cygpath -w "$B/lib/d8.jar")" com.android.tools.r8.D8 --min-api 26 --lib "$SDKJAR" \
  --output build/dex $(find build/classes -name '*.class')
python -c "import zipfile; zipfile.ZipFile('build/unsigned.apk','a',zipfile.ZIP_DEFLATED).write('build/dex/classes.dex','classes.dex')"
"$B/zipalign.exe" -f 4 build/unsigned.apk build/aligned.apk
"$J/java" -jar "$(cygpath -w "$B/lib/apksigner.jar")" sign --ks "$(cygpath -w "$KEY")" --ks-pass env:KEYSTORE_PASS \
  --out home-voice.apk build/aligned.apk
"$J/java" -jar "$(cygpath -w "$B/lib/apksigner.jar")" verify home-voice.apk
ls -l home-voice.apk
