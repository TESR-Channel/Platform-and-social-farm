#!/bin/sh
# สร้าง public/vendor/webadb.js ใหม่ (ไลบรารีให้เบราว์เซอร์คุยกับมือถือผ่าน USB + จอสด scrcpy) — รันเฉพาะตอนจะอัปเกรดไลบรารี
# เวอร์ชัน scrcpy-server ต้องตรงกับ AdbScrcpyOptionsLatest (ตอนนี้ 3.3.3) → public/vendor/scrcpy-server
set -e
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/vendor"
TMP=$(mktemp -d); cp "$(dirname "$0")/webadb-entry.js" "$TMP/entry.js"; cd "$TMP"
npm init -y >/dev/null
npm i @yume-chan/adb@2.6.4 @yume-chan/adb-daemon-webusb@2.3.2 @yume-chan/adb-credential-web@2.1.0 \
  @yume-chan/scrcpy@2.3.0 @yume-chan/adb-scrcpy@2.3.2 @yume-chan/scrcpy-decoder-webcodecs@2.5.3 esbuild --silent
npx esbuild entry.js --bundle --format=esm --minify --target=es2022 --outfile=out.js --legal-comments=eof
{ echo "/*! Tango ADB + scrcpy client (ya-webadb) by Simon Chan — MIT License — https://github.com/yume-chan/ya-webadb */"; cat out.js; } > "$OUT/webadb.js"
SCRCPY=3.3.3
curl -fsSL -o "$OUT/scrcpy-server" "https://github.com/Genymobile/scrcpy/releases/download/v$SCRCPY/scrcpy-server-v$SCRCPY"
echo "$SCRCPY" > "$OUT/scrcpy-server.version"
