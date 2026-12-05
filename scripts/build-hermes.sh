#!/bin/sh
set -eu

version=260318099.0.8
sha256=2ae13b286699a3a132fd84e516f26ce34121a40b4be4262bc92258f1628b7b7a
intl=2.3.0
intl_sha256=4b5346908de27502a6a600525fe8a294db9d17eb75d9a38682fb51f43db8e3d5
root=$(cd "$(dirname "$0")/.." && pwd -P)
compiler=$(node -p 'require(process.argv[1]).devDependencies["hermes-compiler"]' "$root/package.json")
if [ "$compiler" != "$version" ]; then
  echo "hermes-compiler is $compiler, but scripts/build-hermes.sh pins Hermes $version. Update the version and SHA-256 in this script together." >&2
  exit 1
fi

output="$root/Hermes"
stamp="$output/version"
if [ -d "$output/hermesvm.xcframework" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$version formatjs-intl $intl" ]; then
  echo "Hermes $version with FormatJS Intl $intl is already at $output"
  exit 0
fi

name="hermes-ios-$version-hermes-ios-release.tar.gz"
url="https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/$version/$name"
work="$root/.build/hermes-$version"
rm -rf "$work"
mkdir -p "$work"
curl -fsSL -o "$work/$name" "$url"
if [ "$(shasum -a 256 "$work/$name" | cut -d ' ' -f 1)" != "$sha256" ]; then
  echo "The Hermes $version download from Maven Central doesn't match its pinned SHA-256." >&2
  exit 1
fi
tar -xzf "$work/$name" -C "$work"
destroot="$work/destroot"
universal="$destroot/Library/Frameworks/universal/hermesvm.xcframework"

staging="$work/Hermes"
framework="$staging/hermesvm.xcframework"
mkdir -p "$framework"
plist="$framework/Info.plist"
cp "$universal/Info.plist" "$plist"
count=$(/usr/libexec/PlistBuddy -c "Print :AvailableLibraries" "$plist" | grep -c LibraryIdentifier)
index=$((count - 1))
while [ "$index" -ge 0 ]; do
  identifier=$(/usr/libexec/PlistBuddy -c "Print :AvailableLibraries:$index:LibraryIdentifier" "$plist")
  case "$identifier" in
    ios-* | xros-*) cp -R "$universal/$identifier" "$framework/" ;;
    *) /usr/libexec/PlistBuddy -c "Delete :AvailableLibraries:$index" "$plist" ;;
  esac
  index=$((index - 1))
done

macos=macos-arm64_x86_64
mkdir -p "$framework/$macos"
cp -R "$destroot/Library/Frameworks/macosx/hermesvm.framework" "$framework/$macos/"
/usr/libexec/PlistBuddy \
  -c "Add :AvailableLibraries:0 dict" \
  -c "Add :AvailableLibraries:0:BinaryPath string hermesvm.framework/Versions/1/hermesvm" \
  -c "Add :AvailableLibraries:0:LibraryIdentifier string $macos" \
  -c "Add :AvailableLibraries:0:LibraryPath string hermesvm.framework" \
  -c "Add :AvailableLibraries:0:SupportedArchitectures array" \
  -c "Add :AvailableLibraries:0:SupportedArchitectures:0 string arm64" \
  -c "Add :AvailableLibraries:0:SupportedArchitectures:1 string x86_64" \
  -c "Add :AvailableLibraries:0:SupportedPlatform string macos" \
  "$plist"

headers="$work/headers"
mkdir -p "$headers/hermes/Public" "$headers/jsi"
cp "$destroot/include/hermes/hermes.h" "$headers/hermes/"
cp "$destroot/include/hermes/Public/"*.h "$headers/hermes/Public/"
cp "$destroot/include/jsi/"*.h "$headers/jsi/"
find "$headers" -name '*.h' -exec sed -i '' -E 's,#([[:space:]]*)include ([<"])(hermes|jsi)/,#\1include \2hermesvm/\3/,' {} +

for slice in "$framework"/*/hermesvm.framework; do
  if [ -d "$slice/Versions/1" ]; then
    cp -R "$headers" "$slice/Versions/1/Headers"
    ln -s Versions/Current/Headers "$slice/Headers"
  else
    cp -R "$headers" "$slice/Headers"
  fi
done

intl_name=formatjs-hermes-intl-apple.tar.gz
intl_url="https://github.com/formatjs/formatjs/releases/download/formatjs-hermes-intl_v$intl/$intl_name"
curl -fsSL -o "$work/$intl_name" "$intl_url"
if [ "$(shasum -a 256 "$work/$intl_name" | cut -d ' ' -f 1)" != "$intl_sha256" ]; then
  echo "The FormatJS Intl $intl download from GitHub doesn't match its pinned SHA-256." >&2
  exit 1
fi
sdk="$work/formatjs-intl"
mkdir -p "$sdk"
tar -xmzf "$work/$intl_name" -C "$sdk"
libraries="$work/formatjs-libraries"
mkdir -p "$libraries/ios" "$libraries/simulator" "$libraries/macos"
library=libformatjs_intl_hermes.a
cp "$sdk/lib/aarch64-apple-ios/$library" "$libraries/ios/$library"
lipo -create "$sdk/lib/aarch64-apple-ios-sim/$library" "$sdk/lib/x86_64-apple-ios/$library" -output "$libraries/simulator/$library"
lipo -create "$sdk/lib/aarch64-apple-darwin/$library" "$sdk/lib/x86_64-apple-darwin/$library" -output "$libraries/macos/$library"
xcodebuild -create-xcframework \
  -library "$libraries/ios/$library" \
  -library "$libraries/simulator/$library" \
  -library "$libraries/macos/$library" \
  -output "$staging/FormatJSIntlCore.xcframework" > /dev/null
adapter="$staging/FormatJSIntl"
mkdir -p "$adapter/src"
cp -R "$sdk/include" "$adapter/include"
for file in "$sdk/src/"*.cpp "$sdk/src/"*.inc; do
  case "$(basename "$file")" in
    temporal.*) ;;
    *) cp "$file" "$adapter/src/" ;;
  esac
done
find "$adapter" \( -name '*.h' -o -name '*.cpp' -o -name '*.inc' \) -exec sed -i '' -E 's,#([[:space:]]*)include ([<"])jsi/,#\1include \2hermesvm/jsi/,' {} +
cp "$sdk/LICENSE.md" "$adapter/LICENSE.md"
cp "$sdk/THIRD_PARTY_NOTICES.html" "$adapter/THIRD_PARTY_NOTICES.html"

echo "$version formatjs-intl $intl" > "$staging/version"
rm -rf "$output"
mv "$staging" "$output"
rm -rf "$work"
echo "Assembled Hermes $version from Maven Central and FormatJS Intl $intl from GitHub at $output"
