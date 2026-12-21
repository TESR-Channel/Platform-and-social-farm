#!/bin/sh
# สร้าง public/vendor/webadb.js ใหม่ (ไลบรารีให้เบราว์เซอร์คุยกับมือถือผ่าน USB) — รันเฉพาะตอนจะอัปเกรดไลบรารี
set -e
TMP=$(mktemp -d); cp "$(dirname "$0")/webadb-entry.js" "$TMP/entry.js"; cd "$TMP"
npm init -y >/dev/null
npm i @yume-chan/adb@2.6.4 @yume-chan/adb-daemon-webusb@2.3.2 @yume-chan/adb-credential-web@2.1.0 esbuild --silent
npx esbuild entry.js --bundle --format=esm --minify --target=es2022 --outfile=out.js --legal-comments=eof
{ echo "/*! Tango ADB (ya-webadb) by Simon Chan — MIT License — https://github.com/yume-chan/ya-webadb */"; cat out.js; } > "$OLDPWD/public/vendor/webadb.js"
