#!/bin/sh
# Monta o APK do widget sem Gradle (SDK em ~/Android/sdk). Uso: sh build.sh  -> mesa-widget.apk
# Mudou o app? Somar 1 em VERSION antes: o tablet de quem atualizar a Mesa vê "Atualização do app".
set -e
cd "$(dirname "$0")"
export PATH="$(ls -d "/c/Program Files/Java/jdk-21"* | head -1)/bin:$PATH"
SDK="$HOME/Android/sdk"; BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-35/android.jar"
KS="$HOME/Android/mesa-widget.jks"
rm -rf out && mkdir -p out/gen out/classes out/dex
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass mesamesa -keypass mesamesa -alias mesa -keyalg RSA -validity 10000 -dname "CN=Mesa" >/dev/null
"$BT/aapt2" compile --dir res -o out/res.zip
"$BT/aapt2" link out/res.zip -I "$JAR" -A assets --manifest AndroidManifest.xml --java out/gen --min-sdk-version 31 --target-sdk-version 35 --version-code "$(cat VERSION)" --version-name "$(cat VERSION)" -o out/base.apk
# erro de compilação para tudo (antes passava e o APK velho ia junto)
javac -source 17 -target 17 -cp "$JAR" -d out/classes $(find src out/gen -name '*.java') 2> out/javac.txt || { cat out/javac.txt; exit 1; }
"$BT/d8.bat" --min-api 31 --lib "$JAR" --output out/dex $(find out/classes -name '*.class')
cp out/base.apk out/unsigned.apk
python -c "import zipfile;zipfile.ZipFile('out/unsigned.apk','a').write('out/dex/classes.dex','classes.dex')"
"$BT/zipalign.exe" -f 4 out/unsigned.apk out/aligned.apk
"$BT/apksigner.bat" sign --ks "$KS" --ks-pass pass:mesamesa --out out/mesa-widget.apk out/aligned.apk
cp out/mesa-widget.apk mesa-widget.apk  # o servidor entrega este (/app/mesa.apk); sobe junto no git
echo "ok: out/mesa-widget.apk (versão $(cat VERSION))"
