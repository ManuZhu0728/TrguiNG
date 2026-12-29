#!/bin/bash
set -e

version=$(jq -r .gitVersion src/build/version.json)
cd dist
archive="trguing-web-$version.zip"
temp=$(mktemp -d .pack-web.XXXXXXXX)
trap 'rm -rf "$temp"' EXIT
zip -q -9 -r "$temp/$archive" ./* -x 'create*' '*.map' '*flag-icons*' 'trguing-web-*.zip'
mv "$temp/$archive" "$archive"
echo "dist/$archive"
