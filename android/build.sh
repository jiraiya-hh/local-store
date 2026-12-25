#!/bin/sh
# Builds out/local-store.apk with open-source tools only (no Android Studio, no NDK).
# The program is one static file, so it needs nothing from the device.
set -eu
cd "$(dirname "$0")/.."
T=${ANDROID_OPEN_TOOLS:-$HOME/.local/share/android-open-tools}
KEY=${LOCAL_STORE_KEY:-$HOME/.local/share/local-store-key/release.keystore}
export RUSTUP_HOME="$T/rustup" CARGO_HOME="$T/cargo" PATH="$T/cargo/bin:$PATH"
ROOT=$(ls -d "$T"/dl/android-all-*.jar)
# The Android classes come without the java.* ones; those are taken from the JDK.
rm -rf out; mkdir -p out/classes out/dex out/apk/lib/arm64-v8a out/apk/lib/armeabi-v7a out/bin

for pair in aarch64-linux-musl:aarch64 arm-linux-musleabihf:armv7; do
	printf '#!/bin/sh\nfor a do shift; case $a in --target=*) ;; *) set -- "$@" "$a";; esac; done\nexec "%s" cc -target %s "$@"\n' \
		"$T/zig/ziglang/zig" "${pair%%:*}" > "out/bin/cc-${pair##*:}"
done
printf '#!/bin/sh\nexec "%s" ar "$@"\n' "$T/zig/ziglang/zig" > out/bin/ar
chmod +x out/bin/*
export CC_aarch64_unknown_linux_musl="$PWD/out/bin/cc-aarch64" AR_aarch64_unknown_linux_musl="$PWD/out/bin/ar"
export CC_armv7_unknown_linux_musleabihf="$PWD/out/bin/cc-armv7" AR_armv7_unknown_linux_musleabihf="$PWD/out/bin/ar"
export CFLAGS_aarch64_unknown_linux_musl="-mno-outline-atomics -fno-sanitize=all"
export CFLAGS_armv7_unknown_linux_musleabihf="-fno-sanitize=all"
# 16 KB pages: newer Android devices refuse smaller ones. The name of the home folder stays out of the program.
export RUSTFLAGS="-Clinker=rust-lld -Clinker-flavor=ld.lld -Clink-self-contained=yes -Clink-arg=-zmax-page-size=16384 --remap-path-prefix=$HOME=home"
cargo build --release -j4 --target aarch64-unknown-linux-musl --target armv7-unknown-linux-musleabihf
cp target/aarch64-unknown-linux-musl/release/local-store out/apk/lib/arm64-v8a/libstore.so
cp target/armv7-unknown-linux-musleabihf/release/local-store out/apk/lib/armeabi-v7a/libstore.so

if grep -aq "$HOME" out/apk/lib/*/libstore.so; then echo "The program names the home folder."; exit 1; fi
python3 android/licences.py "$T"

java android/JavaBase.java out/java-base.jar
"$T/aapt2/aapt2" compile --dir android/res -o out/res.zip
"$T/aapt2/aapt2" link -I "$ROOT" --manifest android/AndroidManifest.xml --java out/gen -o out/base.apk out/res.zip
java -jar "$T"/dl/ecj-*.jar -8 -proc:none -bootclasspath "out/java-base.jar:$ROOT" -d out/classes android/java out/gen
java -cp "$T"/dl/r8-*.jar com.android.tools.r8.D8 --release --min-api 26 --lib out/java-base.jar --lib "$ROOT" --output out/dex $(find out/classes -name '*.class')
python3 android/pack.py out/base.apk out/dex/classes.dex out/apk out/unsigned.apk

# The key says that an update comes from the same maker. Made once; its password is a file beside it.
if [ ! -f "$KEY" ]; then
	(umask 077; mkdir -p "$(dirname "$KEY")"; head -c 24 /dev/urandom | base64 > "$KEY.password"
	keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -storepass:file "$KEY.password" -alias store \
		-keyalg RSA -keysize 3072 -validity 10950 -dname "CN=Local Store")
fi
java -cp "$T"/dl/apksig-*.jar android/Sign.java "$KEY" out/unsigned.apk out/local-store.apk
ls -l out/local-store.apk
