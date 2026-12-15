#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
api="${MONTOYA_JAR:-$work/api.jar}"
if [ ! -f "$api" ]; then
  api="$work/api.jar"
  curl -fsSL https://repo.maven.apache.org/maven2/net/portswigger/burp/extensions/montoya-api/2025.12/montoya-api-2025.12.jar -o "$api"
fi
printf '%s  %s\n' 23aa3277fa262e166a2e9961e8f086f6e487de85d5ec755219deb8520853f0ed "$api" | sha256sum -c -
javac -encoding UTF-8 --release 17 -cp "$api" -d "$work/classes" burp/src/*.java
mkdir -p dist
jar --create --file dist/caido-import.jar -C "$work/classes" .
if [ "$#" -gt 0 ]; then
  javac --release 17 -cp "$work/classes" -d "$work/classes" burp/test/Check.java
  java -cp "$work/classes" caido2burp.Check "$@"
fi
