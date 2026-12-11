#!/bin/bash
# Baut die signierte APK. Aufruf: build.sh <web-app-ordner> <keystore> <passwortdatei> <ausgabe.apk>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WEB="$1"; KS="$2"; PWF="$3"; OUT="$4"
SDK=${ANDROID_HOME:-/opt/android-sdk}; BT=$SDK/build-tools/35.0.0; JAR=$SDK/platforms/android-35/android.jar
B=$(mktemp -d)
mkdir -p "$B/assets/www" "$B/classes" "$B/gen" "$B/dex"
cp -r "$WEB"/. "$B/assets/www/"
rm -f "$B/assets/www/ANLEITUNG.md" "$B/assets/www/README.md" "$B/assets/www/.nojekyll"
rm -rf "$B/assets/www/.git"
cp "$HERE/android-bridge.js" "$B/assets/www/android-bridge.js"
for f in index.html notfall.html; do
  [ -f "$B/assets/www/$f" ] || continue
  python3 - "$B/assets/www/$f" <<'PY'
import sys,re
p=sys.argv[1]; s=open(p,encoding='utf-8').read()
tag='<script src="android-bridge.js"></script>\n'
if 'android-bridge.js' not in s:
    i=s.find('<script'); 
    s = s[:i]+tag+s[i:] if i>=0 else s.replace('</head>',tag+'</head>')
open(p,'w',encoding='utf-8').write(s)
PY
done
$BT/aapt2 compile --dir "$HERE/res" -o "$B/res.zip"
$BT/aapt2 link -o "$B/base.apk" -I "$JAR" --manifest "$HERE/AndroidManifest.xml" \
  --min-sdk-version 26 --target-sdk-version 35 --java "$B/gen" -A "$B/assets" "$B/res.zip" \
  --no-compress-regex '\.(wasm|traineddata|png)$'
javac -nowarn --release 11 -classpath "$JAR" -d "$B/classes" $(find "$HERE/src" "$B/gen" -name '*.java') 2>&1 | grep -v "^warning\|^Note\|Picked up" || true
$BT/d8 --release --min-api 26 --lib "$JAR" --output "$B/dex" $(find "$B/classes" -name '*.class')
cp "$B/base.apk" "$B/unaligned.apk"
(cd "$B/dex" && zip -q -X "$B/unaligned.apk" classes.dex)
$BT/zipalign -f -P 16 4 "$B/unaligned.apk" "$B/aligned.apk"
$BT/apksigner sign --ks "$KS" --ks-pass "file:$PWF" --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out "$OUT" "$B/aligned.apk"
$BT/apksigner verify --print-certs "$OUT" | grep -v "Picked up"
rm -rf "$B"
