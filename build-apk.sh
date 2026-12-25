#!/bin/bash
# Builds the signed APK without Gradle or the Android SDK, from Ubuntu packages:
#   apt install aapt apksigner zipalign dalvik-exchange openjdk-21-jdk-headless
# Usage: ./build-apk.sh path/to/android.jar   (platform 34, needs keystore.properties)
set -euo pipefail
cd "$(dirname "$0")"; SDK=$1; M=app/src/main; O=build/manual; rm -rf $O; mkdir -p $O/{cls,gen}
. <(sed 's/ *= */=/' keystore.properties)
VC=$(grep -oP 'versionCode \K\d+' app/build.gradle); VN=$(grep -oP "versionName '\K[^']+" app/build.gradle)
sed 's/<manifest /<manifest package="com.cdvasu.chillar" /' $M/AndroidManifest.xml > $O/AndroidManifest.xml
aapt2 compile --dir $M/res -o $O/res.zip
aapt2 link -o $O/base.apk -I "$SDK" --manifest $O/AndroidManifest.xml -A $M/assets --java $O/gen \
  --min-sdk-version 26 --target-sdk-version 34 --version-code $VC --version-name $VN $O/res.zip
javac -nowarn -Xlint:-options --release 8 -cp "$SDK" -d $O/cls $(find $M/java $O/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$O/classes.dex $O/cls
(cd $O && zip -q base.apk classes.dex)
zipalign -f 4 $O/base.apk $O/aligned.apk
apksigner sign --ks "$storeFile" --ks-pass "pass:$storePassword" --key-pass "pass:$keyPassword" --ks-key-alias "$keyAlias" \
  --min-sdk-version 26 --out build/chillar-$VN.apk $O/aligned.apk
apksigner verify --min-sdk-version 26 --print-certs build/chillar-$VN.apk
