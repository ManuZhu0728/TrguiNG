#!/bin/bash
set -e

version=$(jq -r .gitVersion src/build/version.json)
cd dist
zip -q -9 -r "trguing-web-$version.zip" ./* -x 'create*' '*.map' '*flag-icons*'
echo "dist/trguing-web-$version.zip"
