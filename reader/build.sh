#!/bin/bash
# Builds the reader app into reader/out. Needs Java 17+, node 24 and the Android SDK in ANDROID_HOME.
# READER_KEYSTORE and READER_PASS sign with a lasting key. Without them a throwaway key is made, and the next build
# can then only be installed after removing this one.
set -euo pipefail
cd "$(dirname "$0")"
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
JAR=$(ls -d "$ANDROID_HOME"/platforms/android-35/android.jar)
rm -rf out && mkdir -p out/{test,assets}

javac -encoding UTF-8 -d out/test src/com/madinahotel/reader/{Piece,Order,Parser,Mask}.java test/ParserTest.java
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp out/test com.madinahotel.reader.ParserTest

# Words that may stay readable in a report: the apps' own and those of the menu.
cp words.txt out/assets/words.txt
node -e "import('../src/lib/menu.ts').then((m) => console.log([...new Set(m.seedMenu().flatMap((d) => (d.name + ' ' + d.category).toLowerCase().match(/[a-z]+/g)))].join(' ')))" >> out/assets/words.txt

KEY=${READER_KEYSTORE:-out/test.keystore}
export READER_PASS=${READER_PASS:-android}
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass:env READER_PASS -alias reader -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Madina Order Reader" 2>/dev/null

# pack <name> <source folder> <extra aapt2 options>
pack() {
  local name=$1 from=$2; shift 2
  mkdir -p out/$name/{res,gen,classes,dex}
  local res=()
  if [ -d "$from/res" ]; then "$TOOLS/aapt2" compile --dir "$from/res" -o out/$name/res.zip; res=(out/$name/res.zip); fi
  "$TOOLS/aapt2" link -I "$JAR" --manifest "$from/AndroidManifest.xml" --java out/$name/gen -o out/$name/raw.apk "$@" "${res[@]}"
  javac -encoding UTF-8 --release 17 -Xlint:-options -cp "$JAR" -d out/$name/classes $(find "$from/src" out/$name/gen -name '*.java')
  "$TOOLS/d8" --release --min-api 24 --lib "$JAR" --output out/$name/dex $(find out/$name/classes -name '*.class')
  (cd out/$name/dex && zip -q ../raw.apk classes.dex)
  "$TOOLS/zipalign" -f 4 out/$name/raw.apk out/$name/aligned.apk
  "$TOOLS/apksigner" sign --ks "$KEY" --ks-pass env:READER_PASS --out out/$name.apk out/$name/aligned.apk
}
pack reader . --version-code 1 --version-name "test 1" -A out/assets
if [ "${1:-}" = with-fakes ]; then
  pack fake-swiggy fake --rename-manifest-package in.swiggy.partnerapp
  pack fake-zomato fake --rename-manifest-package com.application.services.partner
fi
"$TOOLS/apksigner" verify out/reader.apk
"$TOOLS/aapt2" dump badging out/reader.apk | grep -E "^package|permission|^sdk|^target"
ls -la out/*.apk
