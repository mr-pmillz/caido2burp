#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mvn --batch-mode --no-transfer-progress -f burp/pom.xml clean verify
if [ "$#" -gt 0 ]; then
  java -cp burp/target/classes:burp/target/test-classes caido2burp.Check "$@"
fi
mkdir -p dist
cp burp/target/caido-import.jar dist/caido-import.jar
