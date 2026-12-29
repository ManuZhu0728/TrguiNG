#!/bin/bash

set -e

# Encode the EE revision in the numeric patch field used by desktop installers.
VERSION=$(jq -er '
    .revision as $r |
    if ($r < 1 or $r > 99 or $r != ($r | floor)) then error("EE revision must be 1–99") end |
    .upstreamVersion | split(".") | .[2] = ((.[2] | tonumber) * 100 + $r | tostring) | join(".")
' ee-version.json)

function backup_file {
    if [ -f "$1.bkp" ]; then
        rm "$1.bkp"
    fi;
    if [ -f "$1" ]; then
        cp "$1" "$1.bkp"
    fi;
}

backup_file package.json
jq ".version = \"$VERSION\"" package.json.bkp > package.json

backup_file package-lock.json
jq ".version = \"$VERSION\" | .packages.\"\".version = \"$VERSION\"" package-lock.json.bkp > package-lock.json

cd src-tauri

backup_file tauri.conf.json
jq ".version = \"$VERSION\"" tauri.conf.json.bkp > tauri.conf.json

backup_file Cargo.toml
sed -i -E "s/^version = \"[0-9]+\\.[0-9]+\\.[0-9]+\"\$/version = \"$VERSION\"/g" Cargo.toml

backup_file Cargo.lock
sed -i '/^name = "trguing"$/ { n; s/^version = .*/version = "'"$VERSION"'"/; }' Cargo.lock
